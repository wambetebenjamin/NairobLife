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
import { Fragment, useEffect, useMemo, useRef } from 'react'
import { Box3, Vector3, type Group } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { DRIVING, VEHICLES, type VehicleKind } from '../config/vehicles'
import { clamp } from '../core/math'
import { input } from '../input/input'
import { expose } from '../state/debugHandle'
import { useGame, useQuality, type Quality } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { stepFraction } from '../world/physics/stepFraction'
import { endDriving, pressEnterExit } from './driving'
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

/** User-supplied models used for distinct nearby fleet vehicles; remaining traffic keeps instanced fallback meshes. */
const DRIVE_MODELS: readonly { kind: VehicleKind; occurrence: number; path: string; companion?: string; modelRotation?: number }[] = [
  { kind: 'car', occurrence: 0, path: '/assets/drive/imported/vehicle_toyota_land_cruiser_a.glb' },
  { kind: 'car', occurrence: 1, path: '/assets/drive/imported/vehicle_toyota_land_cruiser_b.glb' },
  { kind: 'car', occurrence: 2, path: '/assets/drive/imported/vehicle_toyota_hilux.glb' },
  { kind: 'car', occurrence: 3, path: '/assets/drive/imported/vehicle_toyota_hilux_2005.glb' },
  { kind: 'car', occurrence: 4, path: '/assets/drive/imported/car_volkswagen_taos_2025.glb' },
  { kind: 'car', occurrence: 5, path: '/assets/drive/imported/car_bugatti_mistral.glb' },
  { kind: 'car', occurrence: 6, path: '/assets/drive/imported/vehicle_police_pickup.glb', companion: '/assets/drive/imported/character_police_officers_with_motorbike.glb' },
  { kind: 'car', occurrence: 7, path: '/assets/drive/imported/car_sedan_black.glb' },
  { kind: 'car', occurrence: 8, path: '/assets/drive/imported/car_hatchback_white_tuned_spoiler.glb' },
  { kind: 'car', occurrence: 9, path: '/assets/drive/imported/car_coupe_gold_tuned_spoiler.glb' },
  { kind: 'car', occurrence: 10, path: '/assets/drive/imported/car_supercar_purple_roadster.glb' },
  { kind: 'car', occurrence: 11, path: '/assets/drive/imported/car_fastback_grey.glb' },
  { kind: 'car', occurrence: 12, path: '/assets/drive/imported/car_supercar_orange_coupe.glb' },
  { kind: 'car', occurrence: 13, path: '/assets/drive/imported/car_wagon_blue.glb' },
  { kind: 'car', occurrence: 14, path: '/assets/drive/imported/car_white_sedan_detail.glb', modelRotation: -Math.PI / 2 },
  { kind: 'car', occurrence: 15, path: '/assets/drive/imported/car_compact_gray_detail.glb' },
  { kind: 'matatu', occurrence: 0, path: '/assets/drive/imported/vehicle_isuzu_elf_truck_2006.glb' },
  { kind: 'nganya', occurrence: 0, path: '/assets/drive/imported/vehicle_bus_nganya_isuzu_nqr.glb' },
]

/** Render and simulate the planned parked fleet. */
export function Vehicles({ placements }: { placements: Placement[] }) {
  const { rapier, world } = useRapier()
  const quality = useQuality()
  const root = useRef<Group>(null)
  const live = useRef<{ fleet: Fleet; view: FleetView; imported: Vehicle[] } | null>(null)
  const importedModels = useMemo(() => {
    const counts: Record<VehicleKind, number> = { car: 0, boda: 0, matatu: 0, nganya: 0 }
    const selected: { id: number; path: string; kind: VehicleKind; companion?: string; modelRotation?: number }[] = []
    placements.forEach((placement, id) => {
      const occurrence = counts[placement.kind]++
      const model = DRIVE_MODELS.find((entry) => entry.kind === placement.kind && entry.occurrence === occurrence)
      if (model) selected.push({ id, path: model.path, kind: placement.kind, companion: model.companion, modelRotation: model.modelRotation })
    })
    return selected
  }, [placements])

  useEffect(() => {
    const parent = root.current
    const fleet = new Fleet(world, rapier, placements)
    // User-supplied vehicles replace only selected procedural instances. All simulation,
    // collision, entering/exiting, and the procedural fallback fleet remain unchanged.
    const imported = importedModels.map(({ id }) => fleet.vehicles[id]).filter(Boolean)
    const view = new FleetView(fleet, imported.map((vehicle) => vehicle.id))
    parent?.add(view.group)
    live.current = { fleet, view, imported }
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
  }, [world, rapier, placements, importedModels])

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
      {importedModels.map((model) => (
        <Fragment key={model.id}>
          <ImportedVehicle scene={live} vehicleId={model.id} kind={model.kind} path={model.path} modelRotation={model.modelRotation} />
          {model.companion && <ImportedCompanion scene={live} vehicleId={model.id} path={model.companion} />}
        </Fragment>
      ))}
    </group>
  )
}


/** An imported GLB driven by an existing fleet vehicle; fit it to that vehicle's collider. */
function ImportedVehicle({
  scene,
  vehicleId,
  kind,
  path,
  modelRotation = 0,
}: {
  scene: React.MutableRefObject<{ fleet: Fleet; view: FleetView; imported: Vehicle[] } | null>
  vehicleId: number
  kind: VehicleKind
  path: string
  modelRotation?: number
}) {
  const { scene: source } = useGLTF(path)
  const model = useMemo(() => {
    const object = clone(source)
    object.rotation.y = modelRotation
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const spec = VEHICLES[kind]
    // GLB vehicle convention here is +Z forward. The former uniform inscribed fit
    // made each model as small as its narrowest axis; trucks and cars consequently
    // occupied only a fraction of their real-world envelope. Normalize all three
    // axes to the simulation's metre-based dimensions so the visible body fills the
    // same footprint as its collision shape.
    const sx = spec.width / Math.max(size.x, 0.01)
    const sy = spec.height / Math.max(size.y, 0.01)
    const sz = spec.length / Math.max(size.z, 0.01)
    object.position.set(-center.x * sx, -bounds.min.y * sy, -center.z * sz)
    object.scale.set(sx, sy, sz)
    object.traverse((node) => {
      if ('isMesh' in node && node.isMesh) {
        node.castShadow = true
        node.receiveShadow = true
      }
    })
    return object
  }, [source, kind, modelRotation])
  const root = useRef<Group>(null)
  const pose = useRef<Pose>({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }).current

  useFrame(() => {
    const active = scene.current
    const vehicle = active?.fleet.vehicles[vehicleId]
    if (!root.current || !active || !vehicle) {
      if (root.current) root.current.visible = false
      return
    }
    active.fleet.pose(vehicle, stepFraction(), pose)
    root.current.visible = true
    root.current.position.set(pose.x, pose.y, pose.z)
    root.current.rotation.set(pose.pitch, pose.yaw + Math.PI, 0, 'YXZ')
  })

  return (
    <group ref={root} name={`drive-import-${kind}-${vehicleId}`}>
      <primitive object={model} />
    </group>
  )
}


/** The supplied police officers and bike are staged beside the matching fleet pickup. */
function ImportedCompanion({
  scene,
  vehicleId,
  path,
}: {
  scene: React.MutableRefObject<{ fleet: Fleet; view: FleetView; imported: Vehicle[] } | null>
  vehicleId: number
  path: string
}) {
  const { scene: source } = useGLTF(path)
  const model = useMemo(() => {
    const object = clone(source)
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const center = bounds.getCenter(new Vector3())
    const scale = 2.6 / Math.max(bounds.max.y - bounds.min.y, 0.01)
    object.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
    object.scale.setScalar(scale)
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
    const vehicle = active?.fleet.vehicles[vehicleId]
    if (!root.current || !active || !vehicle) {
      if (root.current) root.current.visible = false
      return
    }
    active.fleet.pose(vehicle, stepFraction(), pose)
    const offset = 3.2
    root.current.position.set(pose.x + Math.cos(pose.yaw) * offset, pose.y, pose.z - Math.sin(pose.yaw) * offset)
    root.current.rotation.set(0, pose.yaw + Math.PI, 0, 'YXZ')
  })
  return (
    <group ref={root} name={`drive-police-scene-${vehicleId}`}>
      <primitive object={model} />
    </group>
  )
}
