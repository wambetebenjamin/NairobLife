/** Animated KICC lift replacing the earlier instant-teleport lobby interaction. */
import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, Group, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import {
  KICC_LIFT_STANDING,
  KICC_TOWER,
  LIFT_ROOF as ROOF,
  LIFT_STREET as STREET,
  liftCanBoard,
  liftDestination,
} from './kiccEntry'

/** How far from the cab a player can board. */
const CAB_REACH = 3.2
/** How far from the street doors a player can still call the lift. */
const DOOR_REACH = 4

type Phase =
  | 'AT_GROUND_OUTSIDE'
  | 'ENTERING_GROUND'
  | 'DOOR_CLOSING_UP'
  | 'MOVING_UP'
  | 'EXITING_TOP'
  | 'AT_TOP_OUTSIDE'
  | 'ENTERING_TOP'
  | 'DOOR_CLOSING_DOWN'
  | 'MOVING_DOWN'
  | 'EXITING_GROUND'

type V = [number, number, number]

interface Props {
  /** Lift shaft aligned to the existing KICC tower centre. */
  position?: V
  groundY?: number
  topY?: number
  /**
   * The street-facing doorway the lift answers to. Players are offered the ride there rather
   * than only at the cab, because the shaft is at the tower's core and the doors a person comes
   * in through are on the far side of the foyer.
   */
  doorwayTo?: V
  onCabHeightChange?: (worldY: number, phase: Phase) => void
}

function floorTexture(floor: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const context = canvas.getContext('2d')!
  context.fillStyle = '#111820'
  context.fillRect(0, 0, 256, 128)
  context.fillStyle = '#9fe9ff'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = 'bold 88px system-ui'
  context.fillText(floor === 0 ? 'G' : String(floor), 128, 64)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function KiccLiftWithPassenger({
  position = [KICC_TOWER.x, 0, KICC_TOWER.z],
  groundY = 0.15,
  topY = 105.9,
  doorwayTo = [KICC_LIFT_STANDING.x, 0, KICC_LIFT_STANDING.z],
  onCabHeightChange,
}: Props) {
  const [phase, setPhase] = useState<Phase>('AT_GROUND_OUTSIDE')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const [floor, setFloor] = useState(STREET)
  /** Whether a player is standing where the lift can be boarded. The HUD reads `nearLift`. */
  const nearRef = useRef(false)
  /** Where the next ride is going. PageUp/PageDown change it; the cab decides the phase. */
  const [destination, setDestination] = useState(ROOF)
  const destinationRef = useRef(destination)
  destinationRef.current = destination
  const setNearLift = useGame((state) => state.setNearLift)
  const offerRef = useRef<{ floor: number; floors: number; destination: number } | null>(null)
  const cab = useRef<Group>(null)
  const person = useRef<Group>(null)
  const leftDoor = useRef<Mesh>(null)
  const rightDoor = useRef<Mesh>(null)
  const leftLeg = useRef<Group>(null)
  const rightLeg = useRef<Group>(null)
  const leftArm = useRef<Group>(null)
  const rightArm = useRef<Group>(null)

  const mats = useMemo(() => ({
    steel: new MeshStandardMaterial({ color: '#b8c1c9', roughness: 0.28, metalness: 0.82 }),
    floor: new MeshStandardMaterial({ color: '#202a34', roughness: 0.48, metalness: 0.12 }),
    wood: new MeshStandardMaterial({ color: '#66462f', roughness: 0.76 }),
    glass: new MeshStandardMaterial({ color: '#a7dcf0', roughness: 0.16, metalness: 0.18, transparent: true, opacity: 0.28 }),
    led: new MeshStandardMaterial({ color: '#fff1b8', emissive: '#ffe08a', emissiveIntensity: 1.8 }),
    skin: new MeshStandardMaterial({ color: '#6a422b', roughness: 0.72 }),
    jacket: new MeshStandardMaterial({ color: '#273e62', roughness: 0.68 }),
    shirt: new MeshStandardMaterial({ color: '#e8e6df', roughness: 0.7 }),
    trousers: new MeshStandardMaterial({ color: '#202732', roughness: 0.82 }),
    shoes: new MeshStandardMaterial({ color: '#15191d', roughness: 0.62 }),
  }), [])
  const display = useMemo(() => floorTexture(floor), [floor])

  useEffect(() => () => {
    for (const material of Object.values(mats)) material.dispose()
    display.dispose()
  }, [display, mats])

  const finish = useCallback((atTop: boolean) => {
    const y = atTop ? topY : groundY
    const z = position[2] + 3.2
    const x = position[0]
    runtime.player.x = x
    runtime.player.y = y
    runtime.player.z = z
    runtime.player.yaw = 0
    runtime.camera.yaw = 0
    runtime.camera.pitch = 0.15
    runtime.flight = false
    runtime.teleport = { x, y, z, yaw: 0, onTop: false }
    setPhase(atTop ? 'AT_TOP_OUTSIDE' : 'AT_GROUND_OUTSIDE')
    // Standing on the roof, the next ride anybody asks for is the one back down, and the other
    // way round at the street. PageUp/PageDown override this as often as they are pressed.
    setDestination(atTop ? STREET : ROOF)
  }, [groundY, position, topY])

  /**
   * Board and ride to the floor that was asked for.
   *
   * `E` reaches this through the input system (`config/controls.ts` → `runtime.liftButton`), and
   * the pointer can click a call station, so the lift never looks at a key code itself: paused,
   * map open, or menu focused, the key simply does not arrive.
   */
  const board = useCallback(() => {
    if (!nearRef.current || runtime.driving >= 0 || runtime.ride || runtime.flight) return
    const current = phaseRef.current
    const atStreet = current === 'AT_GROUND_OUTSIDE'
    const atRoof = current === 'AT_TOP_OUTSIDE'
    if (!atStreet && !atRoof) return
    // A lift standing on the floor that was asked for has nothing to say.
    if (!liftCanBoard(atStreet ? STREET : ROOF, destinationRef.current)) return
    // Start the walk from wherever the player is: the street call point is by the doors, a good
    // ten metres from the cab, and the figure must be seen to cross the foyer rather than cut.
    const walker = person.current
    if (walker) {
      walker.position.set(
        runtime.player.x - position[0],
        (atStreet ? groundY : topY) + 0.12,
        runtime.player.z - position[2],
      )
    }
    runtime.flight = true
    setPhase(atStreet ? 'ENTERING_GROUND' : 'ENTERING_TOP')
  }, [groundY, position, topY])

  // Unmounting (leaving the zone, a rebuilt world) must not leave the HUD offering a lift.
  useEffect(() => () => setNearLift(null), [setNearLift])

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05)

    // PageUp/PageDown: pick the landing. Between the street and the roof there is nothing to
    // stop at — KICC's floors are sealed concrete, with doors only at these two — so a request
    // is answered with the first landing above or below the one the cab is standing on.
    if (runtime.liftFloor !== 0) {
      const asked = runtime.liftFloor
      runtime.liftFloor = 0
      const at = phaseRef.current === 'AT_GROUND_OUTSIDE' ? STREET : ROOF
      if (phaseRef.current === 'AT_GROUND_OUTSIDE' || phaseRef.current === 'AT_TOP_OUTSIDE') {
        setDestination(liftDestination(at, asked))
      }
    }
    if (runtime.liftButton) {
      runtime.liftButton = false
      board()
    }

    const lift = cab.current
    const passenger = person.current
    if (!lift || !passenger || !leftDoor.current || !rightDoor.current) return

    const active = phase
    const outside = active === 'AT_GROUND_OUTSIDE' || active === 'AT_TOP_OUTSIDE'
    const open = outside || active === 'ENTERING_GROUND' || active === 'EXITING_TOP' || active === 'ENTERING_TOP' || active === 'EXITING_GROUND'
    const doorLeftTarget = open ? -1.48 : -0.62
    const doorRightTarget = open ? 1.48 : 0.62
    leftDoor.current.position.x += (doorLeftTarget - leftDoor.current.position.x) * Math.min(1, dt * 6)
    rightDoor.current.position.x += (doorRightTarget - rightDoor.current.position.x) * Math.min(1, dt * 6)
    const doorsOpen = Math.abs(leftDoor.current.position.x - doorLeftTarget) < 0.07
    const doorsClosed = Math.abs(leftDoor.current.position.x + 0.62) < 0.06

    const walking = active === 'ENTERING_GROUND' || active === 'EXITING_TOP' || active === 'ENTERING_TOP' || active === 'EXITING_GROUND'
    const swing = walking ? Math.sin(clock.elapsedTime * 8.5) * 0.48 : 0
    if (leftLeg.current) leftLeg.current.rotation.x += (swing - leftLeg.current.rotation.x) * Math.min(1, dt * 10)
    if (rightLeg.current) rightLeg.current.rotation.x += (-swing - rightLeg.current.rotation.x) * Math.min(1, dt * 10)
    if (leftArm.current) leftArm.current.rotation.x += (-swing * 0.68 - leftArm.current.rotation.x) * Math.min(1, dt * 10)
    if (rightArm.current) rightArm.current.rotation.x += (swing * 0.68 - rightArm.current.rotation.x) * Math.min(1, dt * 10)

    const stepIntoCab = (next: 'DOOR_CLOSING_UP' | 'DOOR_CLOSING_DOWN') => {
      const dx = -passenger.position.x
      const dz = -0.15 - passenger.position.z
      const distance = Math.hypot(dx, dz)
      if (distance > 0.16) {
        // The figure's own front is +z, so facing the way it walks is atan2(dx, dz).
        passenger.rotation.y = Math.atan2(dx, dz)
        // A stride, then a jog while the foyer is still ahead of them: 1.8 m/s across thirty
        // metres of lobby is a cut-scene nobody waits through.
        const pace = Math.min(4.5, Math.max(1.8, distance * 1.7))
        passenger.position.x += (dx / distance) * pace * dt
        passenger.position.z += (dz / distance) * pace * dt
        return
      }
      passenger.position.x = 0
      passenger.position.z = -0.15
      passenger.rotation.y += (0 - passenger.rotation.y) * Math.min(1, dt * 7)
      if (Math.abs(passenger.rotation.y) < 0.08) {
        passenger.rotation.y = 0
        setPhase(next)
      }
    }

    switch (active) {
      case 'AT_GROUND_OUTSIDE':
        lift.position.y = groundY
        passenger.visible = false
        passenger.position.set(0, groundY + 0.12, 3.2)
        // The panel reads as a destination while the cab waits, which is what it is.
        if (floor !== destination) setFloor(destination)
        break
      case 'ENTERING_GROUND':
        passenger.visible = true
        if (doorsOpen) stepIntoCab('DOOR_CLOSING_UP')
        break
      case 'DOOR_CLOSING_UP':
        if (doorsClosed) setPhase('MOVING_UP')
        break
      case 'MOVING_UP': {
        const difference = topY - lift.position.y
        if (difference > 0.04) {
          lift.position.y += Math.min(Math.min(difference * 1.8 + 2.3, 18) * dt, difference)
          passenger.position.y = lift.position.y + 0.12
          const nextFloor = Math.round(((lift.position.y - groundY) / (topY - groundY)) * 27)
          setFloor((old) => old === nextFloor ? old : nextFloor)
        } else {
          lift.position.y = topY
          passenger.position.y = topY + 0.12
          setFloor(27)
          setPhase('EXITING_TOP')
        }
        break
      }
      case 'EXITING_TOP':
        passenger.visible = true
        if (doorsOpen) {
          passenger.rotation.y = Math.PI
          passenger.position.z += 1.8 * dt
          if (passenger.position.z >= 3.2) finish(true)
        }
        break
      case 'AT_TOP_OUTSIDE':
        lift.position.y = topY
        passenger.position.set(0, topY + 0.12, 3.2)
        passenger.visible = false
        if (floor !== destination) setFloor(destination)
        break
      case 'ENTERING_TOP':
        passenger.visible = true
        if (doorsOpen) stepIntoCab('DOOR_CLOSING_DOWN')
        break
      case 'DOOR_CLOSING_DOWN':
        if (doorsClosed) setPhase('MOVING_DOWN')
        break
      case 'MOVING_DOWN': {
        const difference = lift.position.y - groundY
        if (difference > 0.04) {
          lift.position.y -= Math.min(Math.min(difference * 1.8 + 2.3, 18) * dt, difference)
          passenger.position.y = lift.position.y + 0.12
          const nextFloor = Math.round(((lift.position.y - groundY) / (topY - groundY)) * 27)
          setFloor((old) => old === nextFloor ? old : nextFloor)
        } else {
          lift.position.y = groundY
          passenger.position.y = groundY + 0.12
          setFloor(0)
          setPhase('EXITING_GROUND')
        }
        break
      }
      case 'EXITING_GROUND':
        passenger.visible = true
        if (doorsOpen) {
          passenger.rotation.y = Math.PI
          passenger.position.z += 1.8 * dt
          if (passenger.position.z >= 3.2) finish(false)
        }
        break
    }

    // The passenger mesh represents the player during the cinematic ride; the game's
    // physical capsule and camera follow it, then the player resumes at the exit.
    if (runtime.flight) {
      runtime.player.x = position[0] + passenger.position.x
      runtime.player.y = passenger.position.y
      runtime.player.z = position[2] + passenger.position.z
      runtime.player.yaw = passenger.rotation.y
      runtime.camera.yaw = passenger.rotation.y
      runtime.camera.pitch = 0.1
    }
    onCabHeightChange?.(position[1] + lift.position.y, active)

    const onFloor = active === 'AT_GROUND_OUTSIDE' ? groundY : topY
    const px = position[0]
    const pz = position[2]
    const player = runtime.player
    const atCab = Math.hypot(player.x - px, player.z - pz) < CAB_REACH
    // The street call point is the doorway, so walking up the approach from the pavement offers
    // the ride before the player is anywhere near the shaft. There is no door at the roof.
    const atDoors = active === 'AT_GROUND_OUTSIDE' &&
      Math.hypot(player.x - doorwayTo[0], player.z - doorwayTo[2]) < DOOR_REACH
    const close = outside && runtime.driving < 0 && !runtime.ride && !runtime.flight &&
      (atCab || atDoors) && Math.abs(player.y - onFloor) < 2.4
    nearRef.current = close
    // The HUD prompt is the same fact, with the two numbers a player needs to read off it.
    const offer = close
      ? { floor: Math.round(((lift.position.y - groundY) / (topY - groundY)) * ROOF), floors: ROOF, destination }
      : null
    const shown = offerRef.current
    if (shown?.floor !== offer?.floor || shown?.destination !== offer?.destination) {
      offerRef.current = offer
      setNearLift(offer)
    }
  })

  return (
    <group position={position} name="kicc-panoramic-lift">
      {/* Shaft rails are aligned to the existing KICC tower rather than adding another building. */}
      <mesh position={[-1.52, (topY + 3) / 2, 0]} material={mats.steel}><boxGeometry args={[0.12, topY + 3, 0.12]} /></mesh>
      <mesh position={[1.52, (topY + 3) / 2, 0]} material={mats.steel}><boxGeometry args={[0.12, topY + 3, 0.12]} /></mesh>

      {/* Call stations at the public ground entrance and the rooftop exit. */}
      {[groundY, topY].map((y) => (
        <group key={y} position={[0, y, 0]} onClick={(event) => { event.stopPropagation(); board() }}>
          <mesh position={[-1.48, 1.45, 1.4]} material={mats.steel}><boxGeometry args={[0.16, 2.9, 0.18]} /></mesh>
          <mesh position={[1.48, 1.45, 1.4]} material={mats.steel}><boxGeometry args={[0.16, 2.9, 0.18]} /></mesh>
          <mesh position={[0, 2.85, 1.4]} material={mats.steel}><boxGeometry args={[3.1, 0.16, 0.18]} /></mesh>
          <mesh position={[1.72, 1.32, 1.42]} material={mats.steel}><boxGeometry args={[0.22, 0.55, 0.12]} /></mesh>
          <mesh position={[1.72, 1.32, 1.5]} material={mats.led}><sphereGeometry args={[0.065, 10, 10]} /></mesh>
        </group>
      ))}

      <group ref={cab} position={[0, groundY, 0]} name="moving-lift-cab">
        <mesh position={[0, 0.06, 0]} receiveShadow material={mats.floor}><boxGeometry args={[2.78, 0.14, 2.55]} /></mesh>
        <mesh position={[0, 2.78, 0]} material={mats.steel}><boxGeometry args={[2.78, 0.14, 2.55]} /></mesh>
        <mesh position={[0, 1.42, -1.24]} material={mats.wood}><boxGeometry args={[2.62, 2.6, 0.06]} /></mesh>
        <mesh position={[-1.32, 1.42, 0]} material={mats.glass}><boxGeometry args={[0.06, 2.6, 2.38]} /></mesh>
        <mesh position={[1.32, 1.42, 0]} material={mats.glass}><boxGeometry args={[0.06, 2.6, 2.38]} /></mesh>
        <mesh position={[-1.2, 0.92, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.steel}><cylinderGeometry args={[0.025, 0.025, 2.1, 12]} /></mesh>
        <mesh position={[1.2, 0.92, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.steel}><cylinderGeometry args={[0.025, 0.025, 2.1, 12]} /></mesh>
        <mesh position={[0, 0.92, -1.15]} rotation={[0, 0, Math.PI / 2]} material={mats.steel}><cylinderGeometry args={[0.025, 0.025, 2.2, 12]} /></mesh>
        <mesh position={[-0.68, 2.69, 0]} material={mats.led}><boxGeometry args={[0.38, 0.03, 1.9]} /></mesh>
        <mesh position={[0.68, 2.69, 0]} material={mats.led}><boxGeometry args={[0.38, 0.03, 1.9]} /></mesh>
        <pointLight position={[0, 2.4, 0]} color="#ffe7a1" intensity={3.2} distance={7} />
        <mesh position={[1.23, 1.28, 0.78]} material={mats.steel}><boxGeometry args={[0.07, 0.9, 0.32]} /></mesh>
        {/* Three buttons, because a lift panel has them; only G and 27 have a door behind them.
            TODO(kicc): intermediate floors need landings, doors and walkable slabs before they
            can be more than decoration. */}
        {[ROOF, 14, STREET].map((number, index) => (
          <mesh key={number} position={[1.185, 1.53 - index * 0.18, 0.78]} material={floor === number ? mats.led : mats.glass}>
            <sphereGeometry args={[0.045, 10, 10]} />
          </mesh>
        ))}
        <mesh position={[0, 2.88, 1.32]}>
          <planeGeometry args={[0.6, 0.28]} />
          <meshBasicMaterial map={display} toneMapped={false} />
        </mesh>
        <mesh ref={leftDoor} position={[-1.48, 1.4, 1.23]} material={mats.glass}><boxGeometry args={[1.22, 2.6, 0.06]} /></mesh>
        <mesh ref={rightDoor} position={[1.48, 1.4, 1.23]} material={mats.glass}><boxGeometry args={[1.22, 2.6, 0.06]} /></mesh>
      </group>

      <group ref={person} position={[0, groundY + 0.12, 3.2]}>
        <mesh position={[0, 1.12, 0]} castShadow material={mats.jacket}><boxGeometry args={[0.44, 0.62, 0.24]} /></mesh>
        <mesh position={[0, 1.18, 0.13]} material={mats.shirt}><boxGeometry args={[0.15, 0.4, 0.025]} /></mesh>
        <mesh position={[0, 1.45, 0]} material={mats.skin}><cylinderGeometry args={[0.065, 0.075, 0.12, 12]} /></mesh>
        <mesh position={[0, 1.62, 0]} castShadow material={mats.skin}><sphereGeometry args={[0.14, 14, 12]} /></mesh>
        <group ref={leftArm} position={[-0.3, 1.36, 0]}>
          <mesh position={[0, -0.27, 0]} castShadow material={mats.jacket}><boxGeometry args={[0.13, 0.54, 0.14]} /></mesh>
          <mesh position={[0, -0.56, 0]} material={mats.skin}><sphereGeometry args={[0.06, 10, 10]} /></mesh>
        </group>
        <group ref={rightArm} position={[0.3, 1.36, 0]}>
          <mesh position={[0, -0.27, 0]} castShadow material={mats.jacket}><boxGeometry args={[0.13, 0.54, 0.14]} /></mesh>
          <mesh position={[0, -0.56, 0]} material={mats.skin}><sphereGeometry args={[0.06, 10, 10]} /></mesh>
        </group>
        <group ref={leftLeg} position={[-0.12, 0.78, 0]}>
          <mesh position={[0, -0.34, 0]} castShadow material={mats.trousers}><boxGeometry args={[0.15, 0.68, 0.17]} /></mesh>
          <mesh position={[0, -0.7, 0.04]} material={mats.shoes}><boxGeometry args={[0.17, 0.1, 0.25]} /></mesh>
        </group>
        <group ref={rightLeg} position={[0.12, 0.78, 0]}>
          <mesh position={[0, -0.34, 0]} castShadow material={mats.trousers}><boxGeometry args={[0.15, 0.68, 0.17]} /></mesh>
          <mesh position={[0, -0.7, 0.04]} material={mats.shoes}><boxGeometry args={[0.17, 0.1, 0.25]} /></mesh>
        </group>
      </group>

      {/* The prompt lives in the HUD (ui/Hud.tsx reads `nearLift`), not in a DOM overlay glued
          to the cab: it has to be readable while the player is looking at the doors, and the HUD
          is where every other key hint already is. */}
    </group>
  )
}
