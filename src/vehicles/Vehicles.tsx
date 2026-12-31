/**
 * The fleet, in the scene: parks the vehicles when the zone loads, steps the moving ones
 * with the physics, and draws them all.
 *
 * The work is in three plain modules; this component only wires them to React:
 *   placement.ts        where the vehicles are parked
 *   fleet.ts            how they move and what they hit
 *   view/fleetView.ts   how they are drawn
 *
 * Must be rendered inside <Physics>.
 */
import { useFrame } from '@react-three/fiber'
import { useBeforePhysicsStep, useRapier } from '@react-three/rapier'
import { useGLTF } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import type { Group } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { DRIVING } from '../config/vehicles'
import { clamp } from '../core/math'
import { input } from '../input/input'
import { expose } from '../state/debugHandle'
import { useGame, useQuality, type Quality } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { stepFraction } from '../world/physics/stepFraction'
import { endDriving, pressEnterExit } from './driving'
import { applyVehiclePose } from './view/vehiclePose'
import { Fleet, type Pose, type Vehicle } from './fleet'
import type { Placement } from './placement'
import type { DriveInput } from './sim/vehicleSim'
import { FleetView, type DrawRanges } from './view/fleetView'

/** How far out vehicles are drawn in full, and at all, in metres from the camera. */
const RANGES: Record<Exclude<Quality, 'auto'>, DrawRanges> = {
  high: { near: 170, far: 1100 },
  medium: { near: 130, far: 700 },
  low: { near: 90, far: 380 },
}

/** Seconds between looking again at which vehicles are near the camera. */
const SORT_EVERY = 0.3
/** Seconds between checks for a vehicle within reach, for the "press F" prompt. */
const PROMPT_EVERY = 0.12

/** Knocks and landings softer than this (m/s) are not worth shaking the camera for. */
const MIN_KNOCK = 1.5
const MIN_LANDING = 5

/** Render and simulate the planned parked fleet. */
export function Vehicles({ placements }: { placements: Placement[] }) {
  const { rapier, world } = useRapier()
  const quality = useQuality()
  const root = useRef<Group>(null)
  const live = useRef<{ fleet: Fleet; view: FleetView; featured: Vehicle | null } | null>(null)

  useEffect(() => {
    const parent = root.current
    const fleet = new Fleet(world, rapier, placements)
    // One CC0 compact-car GLB is the hero vehicle; the rest of this large fleet remains instanced.
    const featured = fleet.vehicles.find((vehicle) => vehicle.kind === 'car') ?? null
    const view = new FleetView(fleet, featured?.id ?? -1)
    parent?.add(view.group)
    live.current = { fleet, view, featured }
    expose('fleet', fleet)
    return () => {
      live.current = null
      expose('fleet', undefined)
      endDriving()
      useGame.getState().setNearVehicle(null)
      parent?.remove(view.group)
      view.dispose()
      fleet.dispose()
    }
  }, [world, rapier, placements])

  const drive = useRef<DriveInput>({ throttle: 0, steer: 0, handbrake: false }).current

  useBeforePhysicsStep((physics) => {
    const scene = live.current
    if (!scene) return
    const { fleet } = scene

    if (runtime.enterExit) {
      runtime.enterExit = false
      pressEnterExit(fleet)
    }

    const driven = runtime.driving
    if (driven >= 0) {
      const pedals = input.drive()
      drive.throttle = pedals.throttle
      drive.steer = pedals.steer
      // The jump key is the handbrake at the wheel. Leaving for the menu pulls it too, so
      // the vehicle does not roll on with nobody watching.
      drive.handbrake = input.jumpHeld() || useGame.getState().phase !== 'playing'
    }
    fleet.step(physics.timestep, driven, drive)

    // Knocks and hard landings are felt through the camera.
    const state = fleet.vehicles[driven]?.state
    if (state) {
      if (state.impact > MIN_KNOCK) {
        runtime.vehicle.impact = state.impact
        runtime.vehicle.impactAgo = 0
      }
      if (state.landing > MIN_LANDING) {
        runtime.player.landedAgo = 0
        runtime.player.landingImpact = clamp((state.landing - MIN_LANDING) / 18, 0.2, 1)
      }
    }
  })

  const timers = useRef({ sort: 0, prompt: 0, near: -1 }).current
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }).current

  // Runs after the physics has stepped and before the player and the camera (see GameCanvas).
  useFrame(({ camera }, delta) => {
    const scene = live.current
    if (!scene) return
    const { fleet, view } = scene
    const dt = Math.min(delta, 0.1)

    timers.sort -= delta
    if (timers.sort <= 0 || view.stale) {
      timers.sort = SORT_EVERY
      view.refresh(camera.position.x, camera.position.y, camera.position.z, RANGES[quality])
    }

    const drawn = view.update(stepFraction(), dt, runtime.driving, runtime.night, pose)
    const vehicle = fleet.vehicles[runtime.driving]
    if (drawn && vehicle) {
      // At the wheel, "where the player is" means where the vehicle is.
      const { state } = vehicle
      const airborne = !state.groundedFront && !state.groundedRear
      const v = runtime.vehicle
      v.kind = vehicle.kind
      v.x = drawn.x
      v.y = drawn.y
      v.z = drawn.z
      v.yaw = drawn.yaw
      v.pitch = drawn.pitch
      v.roll = view.rollOf(vehicle.id)
      v.speed = state.speed
      v.airborne = airborne
      v.impactAgo += dt
      const p = runtime.player
      p.x = drawn.x
      p.y = drawn.y
      p.z = drawn.z
      p.yaw = drawn.yaw
      p.speed = Math.hypot(state.vx, state.vz)
      p.verticalSpeed = 0
      p.grounded = !airborne
      p.crouching = false
      p.sprinting = false
      p.landedAgo += dt
    }

    // The "press F" prompt: is there a vehicle within reach?
    timers.prompt -= delta
    if (timers.prompt <= 0) {
      timers.prompt = PROMPT_EVERY
      const game = useGame.getState()
      const p = runtime.player
      const near =
        runtime.driving < 0 && !runtime.ride && game.phase === 'playing'
          ? fleet.nearest(p.x, p.y, p.z, DRIVING.reach)
          : undefined
      const id = near ? near.id : -1
      if (id !== timers.near) {
        timers.near = id
        game.setNearVehicle(near ? { kind: near.kind, name: near.name, label: near.label } : null)
      }
    }
  }, -30)

  return (
    <group ref={root} name="fleet">
      <FeaturedVehicle scene={live} />
    </group>
  )
}

/** One imported free compact car follows its real Fleet state; the procedural fallback is
 * hidden for this vehicle only, while collision, controls and headlights remain unchanged. */
function FeaturedVehicle({
  scene,
}: {
  scene: React.MutableRefObject<{ fleet: Fleet; view: FleetView; featured: Vehicle | null } | null>
}) {
  const { scene: source } = useGLTF('/assets/vehicles/cc0-compact-car.glb')
  const model = useMemo(() => {
    const object = clone(source)
    object.traverse((node) => {
      if ('isMesh' in node && node.isMesh) {
        node.castShadow = true
        node.receiveShadow = true
      }
    })
    return object
  }, [source])
  const root = useRef<Group>(null)
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }).current

  useFrame(() => {
    const active = scene.current
    const vehicle = active?.featured
    if (!root.current || !active || !vehicle) {
      if (root.current) root.current.visible = false
      return
    }
    active.fleet.pose(vehicle, stepFraction(), pose)
    root.current.visible = true
    // The mount carries the pose and nothing else, with its scale pinned to (1, 1, 1). Size
    // normalisation for an imported model belongs on the visual group below, never here: this group
    // is what the rider's seat, the headlight aim and the chase camera are measured against, and a
    // scale on it would be inherited by all three. See view/vehiclePose.ts.
    applyVehiclePose(root.current, pose)
  })

  return (
    <group ref={root} name="cc0-featured-car">
      {/* The asset-convention group: the source GLB's nose points +Z, and kaNAIRO's heading zero
          faces -Z, so the model is turned half a revolution *here* rather than added to the mount's
          yaw. That placement is not cosmetic. `YXZ` applies pitch after yaw, so folding the half-turn
          into the mount's yaw (the previous behaviour) also conjugated the pitch into the flipped
          frame and inverted it: on a 200 mm-per-metre rise the hero car put its nose 11 degrees
          *down* while every instanced car of the same model put its nose 11 degrees up. Parked on
          flat ground the two agree to zero, which is why it took getting in to see it.
          See vehiclePose.test.ts > "both vehicle paths turn the same way".

          This group is also where a uniform scale={s} would go if the asset ever needed resizing to
          match VEHICLES.car. It stays (1, 1, 1) today — the GLB is authored in metres and within 4%
          of the spec on length and width — and vehiclePose.test.ts fails if a re-export changes that
          without anyone noticing. */}
      <group name="cc0-featured-car-visual" rotation-y={Math.PI}>
        <primitive object={model} />
      </group>
    </group>
  )
}
