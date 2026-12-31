/**
 * The player character: a low-poly figure built from boxes and animated with a little
 * trigonometry. No model file, no skeleton, no animation clips, so it costs nothing to
 * download, and every pose below is a few lines you can read and tweak.
 *
 * The figure faces -Z (north at yaw 0). For a limb hanging down from its joint, a
 * positive rotation about X swings it forwards.
 *
 * It stands wherever runtime.player is. On an open vehicle (a boda boda) it sits on the
 * seat and leans with the bike; inside a car or a matatu it is not drawn.
 *
 * TODO(art): swap for a rigged glTF character (with walk/run/idle clips) when the game
 * has an art pass; keep this one as the instant-loading fallback.
 * TODO(customisation): outfits and skin tones chosen from the menu.
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  CircleGeometry,
  Mesh,
  type Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Group,
} from 'three'
import { PLAYER } from '../config/game'
import { VEHICLES } from '../config/vehicles'
import { clamp, damp, lerp } from '../core/math'
import { useGame, useQuality } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { createCharacter, HEIGHTS, STAND, useCharacterSources } from '../assets3d/character'
import { CROUCH_DROP } from './rig'
import { applyVehiclePose } from '../vehicles/view/vehiclePose'

const HIP_HEIGHT = 0.9
const THIGH = 0.42

/** Riding pose: thighs forward along the seat, knees bent, arms out to the bars. */
const RIDE = {
  thigh: 1.22,
  /** Knees apart, to straddle the tank. */
  splay: 0.24,
  knee: -1.5,
  torso: -0.36,
  head: 0.3,
  arm: 1.0,
  armOut: 0.2,
  elbow: 0.42,
}

const COLOURS = {
  skin: '#6b4226',
  hair: '#17110d',
  helmet: '#e8b714',
  // A Harambee Stars-red hoodie over dark jeans and white trainers.
  top: '#ff3b30',
  trim: '#f8fafc',
  legs: '#28527a',
  shoes: '#eeeeee',
  sole: '#2a2a2a',
}

export function PlayerModel() {
  const quality = useQuality()
  const firstPerson = useGame((state) => state.settings.cameraMode === 'first')

  const sources = useCharacterSources()
  const man = useMemo(() => createCharacter(sources[0], HEIGHTS[0]), [sources])
  const root = useRef<Group>(null)
  const hips = useRef<Group>(null)
  const torso = useRef<Group>(null)
  const head = useRef<Group>(null)
  const armL = useRef<Group>(null)
  const armR = useRef<Group>(null)
  const foreL = useRef<Group>(null)
  const foreR = useRef<Group>(null)
  const legL = useRef<Group>(null)
  const legR = useRef<Group>(null)
  const shinL = useRef<Group>(null)
  const shinR = useRef<Group>(null)
  const helmet = useRef<Mesh>(null)
  const blob = useRef<Mesh>(null)

  const assets = useMemo(() => {
    const box = new BoxGeometry(1, 1, 1)
    const disc = new CircleGeometry(0.42, 20)
    disc.rotateX(-Math.PI / 2)
    const material = (colour: string) => new MeshLambertMaterial({ color: colour })
    return {
      box,
      disc,
      skin: material(COLOURS.skin),
      hair: material(COLOURS.hair),
      helmet: material(COLOURS.helmet),
      top: material(COLOURS.top),
      trim: material(COLOURS.trim),
      legs: material(COLOURS.legs),
      shoes: material(COLOURS.shoes),
      sole: material(COLOURS.sole),
      blob: new MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    }
  }, [])

  useEffect(
    () => () => {
      for (const asset of Object.values(assets)) asset.dispose()
    },
    [assets],
  )

  // In first person the body must not block the view, but it should still cast a shadow:
  // skip drawing its colour and depth, and the shadow pass carries on regardless.
  // In first person the body must not block the view, but it should still cast a shadow.
  // The materials are copied first, because the pedestrians share the originals.
  useEffect(() => {
    man.root.traverse((node) => {
      if (node instanceof Mesh) node.frustumCulled = false
      if (!(node instanceof Mesh)) return
      const material = (node.userData.own ??= (node.material as Material).clone()) as Material
      node.material = material
      material.colorWrite = !firstPerson
      material.depthWrite = !firstPerson
    })
  }, [man, firstPerson])

  /** Animation state, smoothed between frames. */
  const anim = useRef({ phase: 0, crouch: 0, air: 0, move: 0, run: 0, ride: 0, time: 0 }).current
  const combat = useRef<{ move: 'punch' | 'kick' | null; elapsed: number; hitSent: boolean }>({ move: null, elapsed: 0, hitSent: false })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || useGame.getState().phase !== 'playing' || runtime.driving >= 0 || runtime.ride || runtime.flight) return
      if (event.code === 'KeyJ') combat.current = { move: 'punch', elapsed: 0, hitSent: false }
      if (event.code === 'KeyK') combat.current = { move: 'kick', elapsed: 0, hitSent: false }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useFrame((_, delta) => {
    const p = runtime.player
    const dt = Math.min(delta, 0.05)
    if (!root.current || !hips.current || !torso.current) return

    if (runtime.ride || runtime.flight) {
      root.current.visible = false
      return
    }
    // ---- where the figure is: on its feet, on a saddle, or out of sight inside a cabin
    const vehicle = runtime.driving >= 0 ? runtime.vehicle : null
    const seat = vehicle && VEHICLES[vehicle.kind].openSeat ? VEHICLES[vehicle.kind].seat : null
    if (vehicle && !seat) {
      root.current.visible = false
      anim.ride = 0
      return
    }
    if (vehicle) {
      // Sit square on the bike: turn, tip and lean with it. The same helper the car itself is drawn
      // with, so the rider cannot lean on a different axis from the frame under them — and it pins
      // the rider's root scale to (1, 1, 1), because the limbs below are scaled boxes and would
      // inherit any squash from up here as a stretched arm or a flattened head.
      applyVehiclePose(root.current, vehicle, vehicle.roll)
    } else {
      root.current.position.set(p.x, Math.max(0.05, p.y), p.z)
      root.current.rotation.set(0, p.yaw, 0, 'YXZ')
    }
    // Hide the figure when the third-person camera is squeezed right up against it.
    root.current.visible = firstPerson || runtime.cameraGap > 0.75

    anim.time += dt
    // Getting on and off is quick, but not a cut.
    anim.ride = damp(anim.ride, seat ? 1 : 0, 16, dt)
    const ride = anim.ride
    const onFoot = 1 - ride
    anim.crouch = damp(anim.crouch, p.crouching ? 1 : 0, 14, dt)
    anim.air = damp(anim.air, p.grounded || seat ? 0 : 1, p.grounded ? 16 : 9, dt)
    anim.move = damp(anim.move, seat ? 0 : clamp(p.speed / PLAYER.jogSpeed, 0, 1), 12, dt)
    anim.run = damp(
      anim.run,
      seat ? 0 : clamp((p.speed - PLAYER.jogSpeed) / (PLAYER.sprintSpeed - PLAYER.jogSpeed), 0, 1),
      8,
      dt,
    )
    const { crouch, air, move, run } = anim

    // Stride rate follows speed: about 0.9 strides a second walking, 2.1 sprinting.
    if (!seat && p.grounded && p.speed > 0.2) {
      anim.phase += dt * Math.PI * 2 * (0.55 + 0.18 * p.speed)
    }
    const phase = anim.phase
    const sin = Math.sin(phase)
    const cos = Math.cos(phase)

    // ---- legs: thighs swing opposite each other; a knee bends while its leg comes forward
    const swing = (0.5 + 0.38 * run) * move * (1 - 0.45 * crouch)
    let thighL = swing * sin
    let thighR = -swing * sin
    // Knees flex while each foot swings through; retain a small bend so the legs
    // don't lock straight at the ends of the stride. Blend the bend out when stopped.
    const kneeFlex = 0.65 + 0.5 * run
    let kneeL = -Math.max(0.05, cos * kneeFlex) * move
    let kneeR = -Math.max(0.05, -cos * kneeFlex) * move

    // ---- crouch: sit into the legs
    thighL += 1.0 * crouch
    thighR += 1.0 * crouch
    kneeL -= 1.9 * crouch
    kneeR -= 1.9 * crouch

    // ---- in the air: one knee up, like a hurdler
    thighL = lerp(thighL, 0.75, air)
    thighR = lerp(thighR, -0.25, air)
    kneeL = lerp(kneeL, -1.1, air)
    kneeR = lerp(kneeR, -0.5, air)

    legL.current!.rotation.x = lerp(thighL, RIDE.thigh, ride)
    legR.current!.rotation.x = lerp(thighR, RIDE.thigh, ride)
    legL.current!.rotation.z = -RIDE.splay * ride
    legR.current!.rotation.z = RIDE.splay * ride
    shinL.current!.rotation.x = lerp(kneeL, RIDE.knee, ride)
    shinR.current!.rotation.x = lerp(kneeR, RIDE.knee, ride)

    // ---- hips: bounce twice per stride, drop when crouching; on a saddle, sit on it
    const bounce = Math.abs(sin) * 0.045 * move
    const breathe = Math.sin(anim.time * 1.7) * 0.004 * (1 - move)
    const standing = HIP_HEIGHT - CROUCH_DROP * crouch - THIGH * 0.04 * move + bounce + breathe
    hips.current.position.y = lerp(standing, seat ? seat[0] : standing, ride)
    // The model faces -Z, so "forward of the vehicle's centre" is negative z.
    hips.current.position.z = seat ? -seat[1] * ride : 0

    // ---- torso: lean into a run, fold in a crouch, twist against the legs
    torso.current.rotation.x = lerp(
      -(0.08 * move + 0.14 * run + 0.5 * crouch) + 0.1 * air,
      RIDE.torso,
      ride,
    )
    torso.current.rotation.y = -0.12 * sin * move * onFoot
    head.current!.rotation.x = lerp(
      0.04 * move + 0.14 * run + 0.38 * crouch - 0.1 * air,
      RIDE.head,
      ride,
    )
    if (helmet.current) helmet.current.visible = ride > 0.5

    // ---- arms: swing opposite the legs with bent elbows; thrown up when falling
    const armSwing = (0.45 + 0.55 * run) * move
    const falling = clamp(-p.verticalSpeed / 14, 0, 1) * air
    const reach = 0.25 * crouch
    armL.current!.rotation.x = lerp(lerp(-armSwing * sin + reach, -0.5, air), RIDE.arm, ride)
    armR.current!.rotation.x = lerp(lerp(armSwing * sin + reach, 0.9, air), RIDE.arm, ride)
    const armOut = lerp(0.06 + 0.35 * air + 1.5 * falling, RIDE.armOut, ride)
    armL.current!.rotation.z = -armOut
    armR.current!.rotation.z = armOut
    // This rig's positive forearm angle flexes the elbow toward the chest.
    const elbow = lerp(0.35 * move + 0.8 * run + 0.35 * crouch, RIDE.elbow, ride)
    foreL.current!.rotation.x = elbow + 0.25 * armSwing * Math.max(0, -sin)
    foreR.current!.rotation.x = elbow + 0.25 * armSwing * Math.max(0, sin)

    // Quick upper-body strikes. These are pose-only and never replace the project’s
    // camera-relative movement or collision controller.
    const attack = combat.current
    const duration = attack.move === 'kick' ? 0.62 : 0.42
    const attackPower = attack.move ? Math.sin(Math.PI * clamp(attack.elapsed / duration, 0, 1)) : 0
    if (attack.move) {
      if (!attack.hitSent && attack.elapsed >= (attack.move === 'kick' ? 0.16 : 0.11)) {
        runtime.strike = {
          id: runtime.strike.id + 1,
          kind: attack.move,
          x: p.x,
          z: p.z,
          yaw: p.yaw,
          expiresAt: performance.now() + 180,
        }
        attack.hitSent = true
      }
      attack.elapsed += dt
      if (attack.elapsed >= duration) combat.current = { move: null, elapsed: 0, hitSent: false }
      torso.current.rotation.y += (attack.move === 'punch' ? -0.22 : -0.12) * attackPower
      if (attack.move === 'punch') {
        armR.current!.rotation.x = lerp(armR.current!.rotation.x, -1.75, attackPower)
        foreR.current!.rotation.x = lerp(foreR.current!.rotation.x, 0.24, attackPower)
      } else {
        legR.current!.rotation.x = lerp(legR.current!.rotation.x, 2.15, attackPower)
        shinR.current!.rotation.x = lerp(shinR.current!.rotation.x, 0.55, attackPower)
      }
    }

    // The vehicle brings its own shade.
    if (blob.current) blob.current.visible = p.grounded && !seat

    // Hand the finished pose to the character mesh.
    man.pose(
      {
        ...STAND,
        lean: torso.current.rotation.x,
        twist: torso.current.rotation.y,
        head: head.current?.rotation.x ?? 0,
        armL: armL.current?.rotation.x ?? 0,
        armR: armR.current?.rotation.x ?? 0,
        elbowL: foreL.current?.rotation.x ?? 0,
        elbowR: foreR.current?.rotation.x ?? 0,
        legL: legL.current?.rotation.x ?? 0,
        legR: legR.current?.rotation.x ?? 0,
        kneeL: -(shinL.current?.rotation.x ?? 0),
        kneeR: -(shinR.current?.rotation.x ?? 0),
        splay: legR.current?.rotation.z ?? 0,
      },
      hips.current.position.y - HIP_HEIGHT,
    )
  })

  return (
    <group ref={root}>
      {/* The pose maths above writes to these stand-ins; the uploaded man copies them. */}
      <group ref={hips}>
        <group ref={torso}>
          <group ref={head}>
            <mesh ref={helmet} geometry={assets.box} material={assets.helmet} visible={false} />
          </group>
          <group ref={armL}>
            <group ref={foreL} />
          </group>
          <group ref={armR}>
            <group ref={foreR} />
          </group>
        </group>
        <group ref={legL}>
          <group ref={shinL} />
        </group>
        <group ref={legR}>
          <group ref={shinR} />
        </group>
      </group>
      <primitive object={man.root} />

      {/* With shadow maps off, a soft blob under the feet still pins the figure to the ground. */}
      {quality === 'low' && (
        <mesh
          ref={blob}
          geometry={assets.disc}
          material={assets.blob}
          position-y={0.04}
          renderOrder={3}
        />
      )}
    </group>
  )
}
