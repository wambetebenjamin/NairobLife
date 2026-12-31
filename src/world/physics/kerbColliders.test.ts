/**
 * The kerb is solid.
 *
 * A painted kerb is a picture of an obstacle: the ground underneath a car never changes height at
 * the edge of the street, so a car drives across the pavement as if it were tarmac, and a
 * pedestrian walks through the step. `geometry/kerbs.ts` gives the stone triangles, and this file is
 * the check that they exist as *collision* — that a wheel asking Rapier what the ground is here is
 * told 0.16 m, that the answer arrives at the same place the mesh draws the crown, and that the two
 * things the game does with that answer (an axle climbing, a character controller stepping up) both
 * work on the real stone rather than on a drawing of one.
 *
 * Everything here is the real thing: the baked CBD, the kerb builder, Rapier, the vehicle model the
 * game drives, and the player's own controller settings.
 */
import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { PLAYER } from '../../config/game'
import { VEHICLES } from '../../config/vehicles'
import { loadBakedZone } from '../../testing/zoneFixture'
import { createRapierSurroundings } from '../../vehicles/sim/rapierSurroundings'
import { createVehicleState, stepVehicle } from '../../vehicles/sim/vehicleSim'
import { KERB_HEIGHT, KERB_PROFILE, buildKerbs, type KerbRun } from '../geometry/kerbs'
import { kerbBox, kerbColliders } from './kerbColliders'

/**
 * The files that mount the stones, as text. Geometry nobody adds to the scene is the failure this
 * guards: `buildKerbs` can be right, `kerbColliders` can be right, and the street still has no
 * kerb in it because a mesh was built in a worker and never handed to a <mesh>.
 */
const SOURCES = import.meta.glob<string>(['../Ground.tsx', '../zone/zoneWorker.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

const zone = loadBakedZone()
const { mesh, runs } = buildKerbs(zone)
const FRAME = 1 / 60

beforeAll(async () => {
  await RAPIER.init()
})

/** The ground plane the game stands on, plus every kerb stone. */
function worldOf(runnable: readonly KerbRun[] = runs): RAPIER.World {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.createCollider(new RAPIER.ColliderDesc(new RAPIER.HalfSpace({ x: 0, y: 1, z: 0 })))
  for (const desc of kerbColliders(RAPIER, runnable)) world.createCollider(desc)
  // Rapier builds its lookup structures during a step; nothing may query before this (see
  // vehicles/sim/rapierSurroundings.ts).
  world.step()
  return world
}

/** Which way is out of the street for this stone, as a unit vector. */
function outward(run: KerbRun): { x: number; z: number } {
  const dx = run.bx - run.ax
  const dz = run.bz - run.az
  const length = Math.hypot(dx, dz) || 1
  return { x: (dz / length) * run.side, z: (-dx / length) * run.side }
}

/** The longest stone in the city: the cleanest place to measure a kerb. */
const longest = runs.reduce((best, run) =>
  Math.hypot(run.bx - run.ax, run.bz - run.az) > Math.hypot(best.bx - best.ax, best.bz - best.az) ? run : best,
)

describe('a kerb as a shape', () => {
  it('is one cuboid per straight, sized from the stone it stands for', () => {
    const descs = kerbColliders(RAPIER, runs)
    expect(descs.length).toBe(runs.length)
    const degenerate = runs.filter((run) => Math.hypot(run.bx - run.ax, run.bz - run.az) < 0.1)
    expect(kerbColliders(RAPIER, degenerate).length).toBe(0)
    const bottom = KERB_PROFILE[0]!.up
    const top = Math.max(...KERB_PROFILE.map((station) => station.up))
    for (const desc of descs.slice(0, 200)) {
      const shape = desc.shape as unknown as { halfExtents: { x: number; y: number; z: number } }
      expect(shape.halfExtents.y).toBeCloseTo((top - bottom) / 2, 6)
      expect(shape.halfExtents.z).toBeCloseTo(0.3, 6)
      expect(shape.halfExtents.x).toBeGreaterThan(0.5)
    }
  })

  it('puts its crown exactly where the mesh draws it', () => {
    let mismatched = 0
    let belowGround = 0
    for (const run of runs) {
      const box = kerbBox(run)
      if (Math.abs(box.y + box.hy - KERB_HEIGHT) > 1e-6) mismatched++
      // Rooted, not resting: a gap under the foot of a kerb is a wheel-width hole in the street.
      if (box.y - box.hy > 0) belowGround++
    }
    expect(mismatched).toBe(0)
    expect(belowGround).toBe(0)
    let highest = -Infinity
    for (let v = 0; v < mesh.positions.length / 3; v++) highest = Math.max(highest, mesh.positions[v * 3 + 1]!)
    expect(highest).toBeCloseTo(KERB_HEIGHT, 3)
  })

  it('centres the box on the band the stone is drawn along', () => {
    const box = kerbBox(longest)
    const out = outward(longest)
    const mid = { x: (longest.ax + longest.bx) / 2, z: (longest.az + longest.bz) / 2 }
    const across = (box.x - mid.x) * out.x + (box.z - mid.z) * out.z
    const centre = KERB_PROFILE[0]!.across + KERB_PROFILE[KERB_PROFILE.length - 1]!.across
    expect(across).toBeCloseTo(centre / 2, 5)
    // Its length is the street's, which is what the yaw then has to align with.
    expect(Math.abs(box.hx - Math.hypot(longest.bx - longest.ax, longest.bz - longest.az) / 2)).toBeLessThan(1e-6)
  })
})

describe('mounting the stones in the game', () => {
  const ground = SOURCES['../Ground.tsx']!
  const worker = SOURCES['../zone/zoneWorker.ts']!

  it('draws the mesh the worker built', () => {
    expect(ground).toContain('zone.geometry.kerbs')
    expect(ground).toContain('<mesh name="kerbs"')
    // Solid and receiving shadow: a kerb that only exists as a picture is the bug, not the fix.
    expect(ground).toContain('kerbColliders(rapier, zone.geometry.kerbRuns)')
  })

  it('builds them once per zone, in the worker, and sends them across', () => {
    expect(worker).toContain('buildKerbs(file)')
    expect(worker).toContain('kerbs: kerbs.mesh')
    expect(worker).toContain('kerbRuns: kerbs.runs')
    // The typed arrays are transferred, not copied, like every other mesh in the payload.
    expect(worker).toContain('for (const mesh of [ground, raised, kerbs.mesh])')
  })
})

describe('what a wheel is told about the edge of the street', () => {
  it('rises by a kerb step between the lane and the crown', () => {
    const world = worldOf([longest])
    const surroundings = createRapierSurroundings(world, RAPIER)
    const box = kerbBox(longest)
    const out = outward(longest)
    const mid = { x: (longest.ax + longest.bx) / 2, z: (longest.az + longest.bz) / 2 }
    void box
    const lane = surroundings.ground(mid.x - out.x * 3, 1.2, mid.z - out.z * 3, 4)
    const crown = surroundings.ground(box.x, 1.2, box.z, 4)
    const paving = surroundings.ground(mid.x + out.x * 3, 1.2, mid.z + out.z * 3, 4)
    expect(lane).toBeCloseTo(0, 2)
    expect(crown).toBeCloseTo(KERB_HEIGHT, 2)
    // Behind the stone the paving is still paint, which is the honest scope of this change.
    expect(paving).toBeCloseTo(0, 2)
    world.free()
  })

  it('is there along the whole length of the stone, and gone at its ends', () => {
    const world = worldOf([longest])
    const surroundings = createRapierSurroundings(world, RAPIER)
    const box = kerbBox(longest)
    let found = 0
    let missed = 0
    const along = { x: longest.bx - longest.ax, z: longest.bz - longest.az }
    const length = Math.hypot(along.x, along.z)
    for (let t = 2; t < length - 2; t += 4) {
      const x = longest.ax + (along.x * t) / length
      const z = longest.az + (along.z * t) / length
      const y = surroundings.ground(x, 1.2, z, 4)
      if (Math.abs(y - KERB_HEIGHT) < 0.02) found++
      else missed++
    }
    expect(missed).toBe(0)
    expect(found).toBeGreaterThan(10)
    // Past the end of the run the street is open again: that is what lets a car turn.
    const beyond = surroundings.ground(longest.bx + (along.x * 3) / length, 1.2, longest.bz + (along.z * 3) / length, 4)
    expect(beyond).toBeLessThan(KERB_HEIGHT / 2)
    void box
    world.free()
  })
})

describe('a car climbs the kerb instead of driving over the pavement', () => {
  /** Roll a car straight at a stone and watch what its axles do. */
  function cross(run: KerbRun, throttle: number, seconds: number) {
    const world = worldOf([run])
    const surroundings = createRapierSurroundings(world, RAPIER)
    const mid = { x: (run.ax + run.bx) / 2, z: (run.az + run.bz) / 2 }
    const out = outward(run)
    const state = createVehicleState(mid.x - out.x * 6, 0, mid.z - out.z * 6, Math.atan2(-out.x, -out.z))
    let axle = 0
    let body = 0
    let sank = 0
    for (let step = 0; step < 60 * seconds; step++) {
      state.yaw = Math.atan2(-out.x, -out.z)
      stepVehicle(state, VEHICLES.car, { throttle, steer: 0, handbrake: false }, surroundings, FRAME)
      axle = Math.max(axle, state.yFront, state.yRear)
      body = Math.max(body, state.y)
      if (state.y < -0.02) sank++
    }
    const across = (state.x - mid.x) * out.x + (state.z - mid.z) * out.z
    const along = (state.x - mid.x) * (run.bx - run.ax) + (state.z - mid.z) * (run.bz - run.az)
    world.free()
    return { axle, body, sank, across, along, state }
  }

  it('lifts an axle onto the crown of the stone', () => {
    const { axle, body, sank } = cross(longest, 0.35, 4)
    // The whole point: a wheel now has something to climb, where it used to have a picture.
    expect(axle).toBeGreaterThan(KERB_HEIGHT - 0.02)
    expect(body).toBeGreaterThan(KERB_HEIGHT / 3)
    // It was lifted over the stone, never dropped through it into the ground.
    expect(sank).toBe(0)
  })

  it('lets the car through, and keeps it on the ground it came back to', () => {
    const { axle, across, state } = cross(longest, 0.8, 3)
    // A 0.16 m kerb is a bump, not a wall: the car ends up on the far side of it.
    expect(across).toBeGreaterThan(1)
    expect(axle).toBeGreaterThan(0.1)
    expect(state.y).toBeGreaterThanOrEqual(0)
    expect(state.y).toBeLessThan(0.2)
  })

  it('is a step the body pitches over rather than a hole it falls in', () => {
    const { axle, body } = cross(longest, 0.2, 6)
    // One axle at a time: the body's own height never reaches the crown, because the stone is
    // narrower than the wheelbase. If it did, the car would be floating, not crossing.
    expect(axle).toBeGreaterThan(KERB_HEIGHT - 0.02)
    expect(body).toBeLessThan(axle)
  })
})

describe('a pedestrian walks up the kerb', () => {
  /** The controller exactly as player/Player.tsx configures it. */
  function walkerAt(world: RAPIER.World, x: number, z: number) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.05, z),
    )
    const shape = world.createCollider(
      RAPIER.ColliderDesc.capsule(PLAYER.height / 2 - PLAYER.radius, PLAYER.radius)
        .setTranslation(0, PLAYER.height / 2, 0)
        .setCollisionGroups(0xffffffff),
      body,
    )
    const ctrl = world.createCharacterController(0.02)
    ctrl.setUp({ x: 0, y: 1, z: 0 })
    ctrl.setSlideEnabled(true)
    ctrl.enableAutostep(PLAYER.stepHeight, 0.15, true)
    ctrl.enableSnapToGround(0.35)
    ctrl.setMaxSlopeClimbAngle((PLAYER.maxSlopeDeg * Math.PI) / 180)
    ctrl.setMinSlopeSlideAngle(((PLAYER.maxSlopeDeg + 5) * Math.PI) / 180)
    return { body, shape, ctrl }
  }

  it('is lifted by the stone, not blocked by it', () => {
    const world = worldOf([longest])
    const mid = { x: (longest.ax + longest.bx) / 2, z: (longest.az + longest.bz) / 2 }
    const out = outward(longest)
    const { body, shape, ctrl } = walkerAt(world, mid.x - out.x * 4, mid.z - out.z * 4)
    for (let step = 0; step < 60 * 5; step++) {
      ctrl.computeColliderMovement(shape, { x: out.x * 0.06, y: 0, z: out.z * 0.06 }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
      const moved = ctrl.computedMovement()
      const at = body.translation()
      body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y, z: at.z + moved.z })
      world.step()
    }
    const at = body.translation()
    expect(at.y).toBeGreaterThan(KERB_HEIGHT * 0.6)
    expect(at.y).toBeLessThan(KERB_HEIGHT + 0.1)
    const across = (at.x - mid.x) * out.x + (at.z - mid.z) * out.z
    expect(across).toBeGreaterThan(0)
    world.free()
  })

  it('walks through the mouth of a junction, where there is no stone', () => {
    const cross = buildKerbs({
      ...zone,
      roads: [
        { k: 'primary', w: 14, p: [-600, 0, 600, 0] },
        { k: 'residential', w: 8, p: [0, -600, 0, 600] },
      ],
    })
    const world = worldOf(cross.runs)
    const { body, shape, ctrl } = walkerAt(world, -1.5, -12)
    for (let step = 0; step < 60 * 4; step++) {
      ctrl.computeColliderMovement(shape, { x: 0, y: 0, z: 0.06 }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
      const moved = ctrl.computedMovement()
      const at = body.translation()
      body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y, z: at.z + moved.z })
      world.step()
    }
    const at = body.translation()
    // Straight over the crossing point: 4 s at a walking pace is most of the way, and the kerbs
    // stand aside for the mouth, so nothing slowed it down or lifted it.
    expect(at.z).toBeGreaterThan(0)
    // Not a metre sideways either: slid along a stone would mean the mouth was blocked.
    expect(Math.abs(at.x + 1.5)).toBeLessThan(0.2)
    expect(at.y).toBeLessThan(0.1)
    world.free()
  })
})
