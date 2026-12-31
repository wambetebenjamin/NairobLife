/**
 * The city's lifts.
 *
 * 2,474 cars is far too many to draw, and all but one are invisible to a player at any
 * moment. So one reusable car and one reusable entrance are drawn, moved to whichever lift is
 * awake, and only that lift's state is stepped. Every other car costs nothing but its entry in
 * the plan.
 *
 * The car and the doorway are in different places, and that is the whole design: the car
 * stands inside the building because buildings are solid colliders you cannot walk through,
 * and the doorway is on the wall because that is the only part of it a player can reach. See
 * `LiftDoor` in `lifts.ts`.
 *
 * The player rides by having their capsule written onto the car's floor each frame.
 * `Player.tsx` skips its own movement while a lift is being ridden, so a moving car and a
 * character controller falling do not fight over the same position.
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BoxGeometry, Color, Group, MeshBasicMaterial, MeshLambertMaterial } from 'three'
import { input } from '../../input/input'
import { useGame } from '../../state/gameStore'
import { runtime } from '../../state/runtime'
import type { LoadedZone } from '../zone/loadZone'
import {
  doorwayInReach,
  floorAt,
  floorLabel,
  goTo,
  initialLiftState,
  planLifts,
  stepLift,
  type LiftState,
} from './lifts'

/** Beyond this a car is not simulated or drawn at all. */
const AWAKE = 90

/**
 * How often the lift prompt is republished to the HUD, in seconds — the same cadence the
 * fleet uses for "press F" (vehicles/Vehicles.tsx). The doorway distance changes every
 * frame; a React store write on every frame to redraw six words is not worth it, and the
 * eye cannot tell 120 ms from 16.
 */
const PROMPT_EVERY = 0.12

/** The call panel's colour before it is scaled up or down. */
const PANEL_COLOUR = new Color('#9fe3ff')

/**
 * How bright the call panel glows, as a colour multiplier. Above 1 is the house idiom for
 * "this blooms": the post chain's bloom threshold sits just over 1, so an ordinary lit colour
 * never glows and a deliberately over-bright one does.
 */
const PANEL_DIM = 0.55
const PANEL_HOT = 2.3

export function Lifts({ zone }: { zone: LoadedZone }) {
  // With the zone's road index, so the doors face a street. Without it they face the longest
  // wall, which is what the shipped plan used to do while the tests measured the indexed one.
  const lifts = useMemo(() => planLifts(zone.file, zone.index), [zone.file, zone.index])
  /** Stepped cars, created on demand: a lift nobody has visited costs only its plan entry. */
  const states = useRef(new Map<number, LiftState>())
  /** The one drawn car. */
  const car = useRef<Group>(null)
  /** The doors, so they can slide. */
  const doors = useRef<Group>(null)
  /** Countdown to the next prompt publish, and the last one sent, so nothing is sent twice. */
  const prompt = useRef({ in: 0, near: null as string | null })

  // A cabin, not a block: three walls and a ceiling, open at the front (+z) so the player
  // can see out and step in. The first version drew a solid 2.2 m box and put the camera
  // inside it, which is a grey screen.
  const carMaterial = useMemo(() => new MeshLambertMaterial({ color: '#b9c2c7' }), [])
  const doorMaterial = useMemo(
    () => new MeshLambertMaterial({ color: '#d7dee2', transparent: true, opacity: 0.72 }),
    [],
  )
  const wallMaterial = useMemo(() => new MeshLambertMaterial({ color: '#8e979d' }), [])
  // The floor of the car is lit, so a rider can see they are standing on something.
  const floorMaterial = useMemo(() => new MeshBasicMaterial({ color: '#6f7a80' }), [])
  const wall = useMemo(() => new BoxGeometry(0.08, 2.4, 2.2), [])
  const back = useMemo(() => new BoxGeometry(2.2, 2.4, 0.08), [])
  const roof = useMemo(() => new BoxGeometry(2.2, 0.08, 2.2), [])
  const floor = useMemo(() => new BoxGeometry(2.16, 0.06, 2.16), [])
  const doorGeometry = useMemo(() => new BoxGeometry(1.0, 2.2, 0.06), [])

  // ---- the entrance, drawn on the building's own wall
  // The car is inside a solid building, so what a player is looking for from the street is the
  // doorway: a frame around the wall it opens in and a panel that says "press here". Local -z
  // is out of the building, so everything sits slightly that way to clear the wall face rather
  // than z-fight with it.
  const entrance = useRef<Group>(null)
  /** The panel's current glow, so it eases rather than snapping as you walk up. */
  const glow = useRef(PANEL_DIM)
  const jamb = useMemo(() => new BoxGeometry(0.18, 2.55, 0.26), [])
  const lintel = useMemo(() => new BoxGeometry(1.78, 0.24, 0.26), [])
  const threshold = useMemo(() => new BoxGeometry(1.5, 0.05, 1.1), [])
  const panel = useMemo(() => new BoxGeometry(0.3, 0.44, 0.1), [])
  const frameMaterial = useMemo(() => new MeshLambertMaterial({ color: '#6d7479' }), [])
  const thresholdMaterial = useMemo(() => new MeshLambertMaterial({ color: '#3a3f42' }), [])
  const panelMaterial = useMemo(() => new MeshBasicMaterial({ color: new Color('#9fe3ff') }), [])

  // None of this was ever freed: the component outlives every frame but not every zone, and
  // changing zone rebuilt all of it and left the old buffers on the GPU.
  useEffect(
    () => () => {
      for (const geometry of [
        wall,
        back,
        roof,
        floor,
        doorGeometry,
        jamb,
        lintel,
        threshold,
        panel,
      ])
        geometry.dispose()
      for (const material of [
        carMaterial,
        doorMaterial,
        wallMaterial,
        floorMaterial,
        frameMaterial,
        thresholdMaterial,
        panelMaterial,
      ])
        material.dispose()
    },
    [
      wall,
      back,
      roof,
      floor,
      doorGeometry,
      jamb,
      lintel,
      threshold,
      panel,
      carMaterial,
      doorMaterial,
      wallMaterial,
      floorMaterial,
      frameMaterial,
      thresholdMaterial,
      panelMaterial,
    ],
  )

  const stateOf = (index: number): LiftState => {
    let state = states.current.get(index)
    if (!state) {
      state = initialLiftState(lifts[index])
      states.current.set(index, state)
    }
    return state
  }

  /**
   * Where the player has to be to use this lift: the doorway on the building's own wall,
   * not the car. See `LiftDoor` — measuring to the car made two thirds of the city's lifts
   * unpressable, because the car stands inside a solid building and the player cannot.
   */
  const doorway = (index: number) => lifts[index].door

  useFrame((_, rawDelta) => {
    if (useGame.getState().phase !== 'playing') return
    const dt = Math.min(rawDelta, 0.05)
    const player = runtime.player

    // ---- the nearest car worth simulating
    // Distance is to the doorway rather than the middle of the car: the player stands on the
    // pavement, and the middle of the car is a metre and a half inside the wall.
    let near = -1
    let nearDistance = Infinity
    for (let i = 0; i < lifts.length; i++) {
      const door = doorway(i)
      const d = Math.hypot(door.x - player.x, door.z - player.z)
      if (d < AWAKE && d < nearDistance) {
        nearDistance = d
        near = i
      }
    }

    // ---- boarding and leaving
    if (runtime.liftButton) {
      runtime.liftButton = false
      const riding = runtime.lift
      if (riding) {
        const lift = lifts[riding.id]
        const state = stateOf(riding.id)
        // You can only get out where the car has stopped and opened.
        if (lift && (state.phase === 'open' || state.phase === 'opening')) {
          const stop = lift.stops[state.at]
          runtime.lift = null
          // Step out onto the pavement in front of the doorway, at an exact height so the
          // floor just arrived at is the floor stood on. Not beside the car: the car is
          // inside the building, and the wall it stands behind is a solid trimesh.
          runtime.teleport = {
            x: lift.door.stand.x,
            z: lift.door.stand.z,
            y: stop.y + 0.05,
            yaw: player.yaw,
            onTop: false,
          }
        }
      } else if (near >= 0 && doorwayInReach(lifts[near], player.x, player.z)) {
        const lift = lifts[near]
        const state = stateOf(near)
        // Call the car to this floor and open it, whether the car was parked here or three
        // floors up: `goTo` treats "already here, idle" as "open the doors", which is what a
        // real lift does and what a rider needs — otherwise stepping in from the pavement
        // closed them on somebody standing in a shaft. `goTo` will not move a car with doors
        // open, so a call from another floor is queued and starts as soon as they shut.
        const here = floorAt(lift, player.y)
        states.current.set(near, goTo(lift, state, here))
        runtime.lift = { id: near, wants: null }
      }
    }

    // ---- riding
    const riding = runtime.lift
    if (riding) {
      const lift = lifts[riding.id]
      if (!lift) {
        runtime.lift = null
      } else {
        // ---- the floor buttons
        // Held, so the rider stops at the floor they chose: the next press moves one floor
        // from wherever the car is now, not from where the last trip ended.
        const pressed = input.liftFloor()
        if (pressed !== 0) {
          const state = stateOf(riding.id)
          const wanted = Math.max(0, Math.min(lift.stops.length - 1, state.at + pressed))
          if (wanted !== riding.wants) riding.wants = wanted
        }
        let state = stateOf(riding.id)
        // A queued floor becomes a call once the doors are shut, so the car never starts
        // moving with somebody half in it.
        if (riding.wants !== null && state.phase === 'idle' && state.doors === 0) {
          const wanted = riding.wants
          states.current.set(riding.id, goTo(lift, state, wanted))
          riding.wants = null
          state = stateOf(riding.id)
        }
        runtime.player.x = lift.x
        runtime.player.z = lift.z
        runtime.player.y = state.y
        runtime.player.verticalSpeed = 0
        runtime.player.grounded = true
      }
    }

    // ---- step and draw the car that matters
    // A rider's own car wins over the nearest doorway, because a rider stands at the car: deep
    // inside a building, 17 m from its own door, and the nearest *doorway* is often a
    // neighbour's. Choosing by doorway alone froze a car mid-shaft with somebody in it.
    const active = riding ? riding.id : near
    if (active >= 0) {
      const lift = lifts[active]
      const before = stateOf(active)
      const after = stepLift(lift, before, dt)
      states.current.set(active, after)
      const shown = car.current
      if (shown) {
        shown.visible = true
        shown.position.set(lift.x, after.y + 1.2, lift.z)
        // The doors face the street, so the whole car is turned with the plan.
        shown.rotation.y = lift.yaw
        if (doors.current) {
          // Two leaves parting to the sides, on the open face of the car.
          for (const [i, child] of doors.current.children.entries()) {
            const side = i === 0 ? -1 : 1
            child.position.x = side * (0.55 + after.doors * 0.55)
          }
        }
      }

      // ---- draw the entrance
      // This is what the player actually sees from the street: the car is inside a solid
      // building, so the frame on the wall and the panel beside it are the whole sign that a
      // lift exists here at all.
      const shownDoor = entrance.current
      if (shownDoor) {
        shownDoor.visible = true
        shownDoor.position.set(lift.door.x, lift.stops[0]?.y ?? lift.base, lift.door.z)
        // The entrance of the car being drawn, which while riding is the rider's own.
        // Flush with the wall the doorway is in, which is nearly but not always the way the
        // car faces.
        shownDoor.rotation.y = lift.door.yaw
        // Brighter when the player is close enough for the key to work, and brighter again at
        // night, so the entrances read as lit doorways after dark.
        const wanted =
          (riding || doorwayInReach(lift, player.x, player.z) ? PANEL_HOT : PANEL_DIM) *
          (1 + runtime.night * 0.6)
        glow.current += (wanted - glow.current) * Math.min(1, dt * 6)
        panelMaterial.color.copy(PANEL_COLOUR).multiplyScalar(glow.current)
      }
    } else if (entrance.current) {
      entrance.current.visible = false
    }

    // ---- the prompt the HUD draws
    if (active >= 0) {
      const lift = lifts[active]
      const state = stateOf(active)
      runtime.liftNear = {
        id: active,
        x: lift.x,
        z: lift.z,
        y: state.y,
        distance: riding ? 0 : Math.hypot(lift.door.x - player.x, lift.door.z - player.z),
        floor: floorLabel(lift, state),
        floors: lift.stops.length - 1,
        phase: state.phase,
      }
    } else if (runtime.liftNear) {
      runtime.liftNear = null
    }

    // ---- the prompt the HUD draws
    // Mirrored out of runtime on a timer rather than read per frame: the HUD is React, and
    // `nearVehicle` next door works exactly this way for the same reason.
    const timers = prompt.current
    timers.in -= dt
    if (timers.in <= 0) {
      timers.in = PROMPT_EVERY
      const riding = runtime.lift
      const atDoor = near >= 0 && doorwayInReach(lifts[near], player.x, player.z)
      const shown = riding ? lifts[riding.id] : atDoor ? lifts[near] : undefined
      if (shown) {
        const state = stateOf(riding ? riding.id : near)
        // A rider is never out of reach of the car they are standing in, however deep inside
        // the building it is; on the street the reach is the doorway's.
        const next = JSON.stringify([
          riding !== null,
          floorLabel(shown, state),
          shown.stops.length - 1,
          state.doors > 0.5,
        ])
        if (next !== timers.near) {
          timers.near = next
          useGame.getState().setNearLift({
            riding: riding !== null,
            floor: floorLabel(shown, state),
            floors: shown.stops.length - 1,
            open: state.doors > 0.5,
          })
        }
      } else if (timers.near !== null) {
        timers.near = null
        useGame.getState().setNearLift(null)
      }
    }
  })

  // Walking away, pausing, or unmounting the zone must not leave a prompt on screen.
  useEffect(
    () => () => {
      prompt.current.near = null
      useGame.getState().setNearLift(null)
    },
    [],
  )

  return (
    <group name="lifts">
      <group ref={car} visible={false}>
        <mesh geometry={floor} material={floorMaterial} position={[0, -1.17, 0]} />
        <mesh geometry={roof} material={carMaterial} position={[0, 1.2, 0]} />
        <mesh geometry={back} material={wallMaterial} position={[0, 0, -1.06]} />
        <mesh geometry={wall} material={wallMaterial} position={[-1.1, 0, 0]} />
        <mesh geometry={wall} material={wallMaterial} position={[1.1, 0, 0]} />
        <group ref={doors}>
          <mesh geometry={doorGeometry} material={doorMaterial} position={[-0.55, 0, 1.08]} />
          <mesh geometry={doorGeometry} material={doorMaterial} position={[0.55, 0, 1.08]} />
        </group>
      </group>

      {/* The entrance on the wall face: the same one-group-reused trick as the car, and the
          only part of a lift a player standing on the pavement can see. */}
      <group ref={entrance} visible={false}>
        <mesh geometry={jamb} material={frameMaterial} position={[-0.8, 1.28, -0.14]} />
        <mesh geometry={jamb} material={frameMaterial} position={[0.8, 1.28, -0.14]} />
        <mesh geometry={lintel} material={frameMaterial} position={[0, 2.67, -0.14]} />
        <mesh geometry={threshold} material={thresholdMaterial} position={[0, 0.03, -0.72]} />
        <mesh geometry={panel} material={panelMaterial} position={[1.16, 1.4, -0.22]} />
      </group>
    </group>
  )
}
