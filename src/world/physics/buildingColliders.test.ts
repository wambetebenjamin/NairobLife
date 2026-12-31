/**
 * Buildings are solid.
 *
 * The playtest report said cars and the player walk into a facade and carry straight on out the
 * other side. Two things cause that, and neither is visible in a screenshot:
 *
 *   - the collider can be missing or displaced — a chunk that never gets mounted, or a shape
 *     built from coordinates other than the ones the mesh is drawn in;
 *   - a facade is a *shell*. It has no inside, so "push away from the nearest surface" cannot
 *     tell a car outside a wall from one that has crossed it, and a car that clips a corner is
 *     pushed deeper into the building instead of back out.
 *
 * This file measures the triangles a building is drawn from and asks the physics world where the
 * building is, then tries to get inside one three ways: head-on, at a corner, and on foot.
 * Everything is the real thing — the baked zone, the facade geometry builder, Rapier, and the
 * vehicle model the game drives.
 */
import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { PLAYER } from '../../config/game'
import { VEHICLES } from '../../config/vehicles'
import { loadBakedZone } from '../../testing/zoneFixture'
import { createRapierSurroundings } from '../../vehicles/sim/rapierSurroundings'
import { createVehicleState, stepVehicle } from '../../vehicles/sim/vehicleSim'
import { cooperativeHouseCollider, cooperativeHouseSite } from '../cooperativeHouse'
import { buildBuildingMesh, type BuildingMesh } from '../geometry/buildings'
import { createBuildingWalls } from './buildingWalls'
import { buildingColliders } from './buildingColliders'
import { PLAYER_GROUPS } from './groups'
import type { BuildingChunk } from '../zone/protocol'
import type { ZoneBuilding } from '../zone/format'
import { ZoneIndex } from '../zone/zoneIndex'

const GO = { throttle: 1, steer: 0, handbrake: false }
const FRAME = 1 / 60

const file = loadBakedZone()
const index = new ZoneIndex(file)
const walls = createBuildingWalls(index)

beforeAll(async () => {
  await RAPIER.init()
})

interface Bounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

function boundsOf(mesh: BuildingMesh): Bounds {
  const b: Bounds = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  }
  for (let i = 0; i < mesh.positions.length; i += 3) {
    b.minX = Math.min(b.minX, mesh.positions[i])
    b.maxX = Math.max(b.maxX, mesh.positions[i])
    b.minY = Math.min(b.minY, mesh.positions[i + 1])
    b.maxY = Math.max(b.maxY, mesh.positions[i + 1])
    b.minZ = Math.min(b.minZ, mesh.positions[i + 2])
    b.maxZ = Math.max(b.maxZ, mesh.positions[i + 2])
  }
  return b
}

/**
 * One wall of the drawn mesh: a point on it and the direction it faces. A footprint is rarely
 * square on the compass, so the tests aim along the wall's own normal rather than an axis.
 */
function southFacingWall(mesh: BuildingMesh) {
  let best: { x: number; z: number; nx: number; nz: number } | undefined
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => {
      const i = mesh.indices[t + k] * 3
      return [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]
    })
    const ux = v[1][0] - v[0][0]
    const uy = v[1][1] - v[0][1]
    const uz = v[1][2] - v[0][2]
    const wx = v[2][0] - v[0][0]
    const wy = v[2][1] - v[0][1]
    const wz = v[2][2] - v[0][2]
    const nx = uy * wz - uz * wy
    const ny = uz * wx - ux * wz
    const nz = ux * wy - uy * wx
    if (Math.abs(ny) > 0.2 * Math.hypot(nx, ny, nz)) continue // not a wall
    if (nz <= 0) continue // not facing south
    const cx = (v[0][0] + v[1][0] + v[2][0]) / 3
    const cz = (v[0][2] + v[1][2] + v[2][2]) / 3
    const len = Math.hypot(nx, nz)
    if (!best || cz + nz / len * 6 > best.z + best.nz / Math.hypot(best.nx, best.nz) * 6)
      best = { x: cx, z: cz, nx: nx / len, nz: nz / len }
  }
  if (!best) throw new Error('the mesh has no south-facing wall to aim at')
  return best
}

/** A building the extrusion draws as a plain block, alone in a clearing. */
function plainIsolatedBlock() {
  const q = file.q
  const ring = (b: ZoneBuilding) => {
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    for (let i = 0; i < b.p.length; i += 2) {
      minX = Math.min(minX, b.p[i] / q)
      maxX = Math.max(maxX, b.p[i] / q)
      minZ = Math.min(minZ, b.p[i + 1] / q)
      maxZ = Math.max(maxZ, b.p[i + 1] / q)
    }
    return { minX, maxX, minZ, maxZ }
  }

  for (const b of file.buildings) {
    // Unnamed (so no hand-built landmark model replaces it), on the ground, tall enough that a
    // car cannot get over it, and a simple ring.
    if (b.n || (b.b ?? 0) > 0.5 || b.h < 8 || b.p.length < 8 || b.p.length > 12) continue
    const mesh = buildBuildingMesh([b], q)
    const drawn = boundsOf(mesh)
    const foot = ring(b)
    const plain =
      Math.abs(drawn.maxY - b.h) < 0.05 &&
      Math.abs(drawn.minY) < 0.01 &&
      Math.abs(drawn.minX - foot.minX) < 0.05 &&
      Math.abs(drawn.maxX - foot.maxX) < 0.05 &&
      Math.abs(drawn.minZ - foot.minZ) < 0.05 &&
      Math.abs(drawn.maxZ - foot.maxZ) < 0.05 &&
      drawn.maxX - drawn.minX >= 8 &&
      drawn.maxZ - drawn.minZ >= 8
    if (!plain) continue
    if (
      file.buildings.some((other) => {
        if (other === b) return false
        const o = ring(other)
        return (
          o.maxX + 14 > foot.minX &&
          o.minX - 14 < foot.maxX &&
          o.maxZ + 14 > foot.minZ &&
          o.minZ - 14 < foot.maxZ
        )
      })
    )
      continue

    return { building: b, mesh, drawn, face: southFacingWall(mesh) }
  }
  throw new Error('the baked zone has no plain isolated block to test against')
}

const target = plainIsolatedBlock()
const { building, mesh, drawn, face } = target
const chunk: BuildingChunk = { cx: 0, cz: 0, buildings: 1, mesh }
/** The vertex sticking furthest south: a corner, not a wall, which is where a shell leaks. */
const protrudingCorner = (() => {
  let best = { x: 0, z: -Infinity }
  for (let i = 0; i < mesh.positions.length; i += 3) {
    if (mesh.positions[i + 2] > best.z) best = { x: mesh.positions[i], z: mesh.positions[i + 2] }
  }
  return best
})()
const centre = { x: (drawn.minX + drawn.maxX) / 2, z: (drawn.minZ + drawn.maxZ) / 2 }

/** A world holding this one building over the tarmac it stands on. */
function worldOf() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  world.createCollider(new RAPIER.ColliderDesc(new RAPIER.HalfSpace({ x: 0, y: 1, z: 0 })))
  for (const desc of buildingColliders(RAPIER, [chunk])) world.createCollider(desc)
  world.step()
  return world
}

/** The game's own definition of "this point is inside a building". */
function insideBuilding(x: number, y: number, z: number): boolean {
  const out = walls.wall(x, y, z, { x: 0, z: 0 })
  return out
}

describe('mounting the city as collision', () => {
  const sample: BuildingMesh = {
    positions: new Float32Array([0, 0, 0, 4, 0, 0, 0, 6, 0]),
    normals: new Float32Array(9),
    colors: new Float32Array(9),
    uvs: new Float32Array(6),
    facades: new Float32Array(9),
    indices: new Uint32Array([0, 1, 2]),
  }

  it('gives every chunk with triangles one trimesh, in the drawn coordinates', () => {
    const empty = { ...sample, positions: new Float32Array(), indices: new Uint32Array() }
    const chunkOf = (m: BuildingMesh): BuildingChunk => ({ cx: 1, cz: -2, buildings: 3, mesh: m })
    const descs = buildingColliders(RAPIER, [chunkOf(sample), chunkOf(empty)])

    expect(descs).toHaveLength(1)
    const shape = descs[0].shape as unknown as { vertices: Float32Array; indices: Uint32Array }
    // Not a copy, not a transform: the shape is built from the very arrays the mesh draws, so it
    // cannot drift away from the art, because it *is* the art.
    expect(shape.vertices).toBe(sample.positions)
    expect(shape.indices).toBe(sample.indices)
    expect(descs[0].translation).toEqual({ x: 0, y: 0, z: 0 })
  })

  it('leaves buildings in every collision group, so nothing can slip past them', () => {
    const [desc] = buildingColliders(RAPIER, [
      { cx: 0, cz: 0, buildings: 1, mesh: sample },
    ])
    // Rapier's default is "member of every group, hits every group". The player's capsule and
    // the vehicles' boxes narrow their own membership (groups.ts), and both still include the
    // groups a building answers to. A building that excluded the vehicle group would be a
    // drive-through wall, and this is the assertion that would catch it.
    expect(desc.collisionGroups).toBe(0xffffffff)
  })

  it('answers at the drawn surface everywhere on the shell', () => {
    const world = worldOf()
    let checked = 0
    for (let i = 0; i < mesh.positions.length && checked < 60; i += 3, checked++) {
      const p = { x: mesh.positions[i], y: mesh.positions[i + 1], z: mesh.positions[i + 2] }
      const hit = world.projectPoint(p, false)
      expect(hit).toBeTruthy()
      expect(Math.hypot(hit!.point.x - p.x, hit!.point.y - p.y, hit!.point.z - p.z)).toBeLessThan(0.02)
    }
    expect(checked).toBeGreaterThan(10)
    world.free()
  })

  it('presents a wall exactly where the mesh draws one', () => {
    const world = worldOf()
    const origin = { x: face.x + face.nx * 12, y: 1.5, z: face.z + face.nz * 12 }
    const hit = world.castRay(
      new RAPIER.Ray(origin, { x: -face.nx, y: 0, z: -face.nz }),
      24,
      true,
    )
    expect(hit).toBeTruthy()
    expect(hit!.timeOfImpact).toBeCloseTo(12, 1)
    world.free()
  })
})

describe('a car cannot get inside a building', () => {
  it('aims at a block the map says is tall, plain and alone', () => {
    expect(building.n).toBeFalsy()
    expect(building.h).toBeGreaterThanOrEqual(8)
    expect(drawn.maxY).toBeCloseTo(building.h, 1) // the collider's roof is the drawn roof
  })

  /**
   * Drive the real vehicle model at a point on the drawn shell, straight in, for twelve seconds
   * of full throttle. Returns how many frames the body spent inside the building and how far in.
   */
  function ram(at: { x: number; z: number }, dir: { x: number; z: number }, distance = 26) {
    const world = worldOf()
    const surroundings = createRapierSurroundings(world, RAPIER, { walls })
    const yaw = Math.atan2(-dir.x, -dir.z)
    const state = createVehicleState(at.x + dir.x * distance, 0, at.z + dir.z * distance, yaw)
    const probe = { x: 0, z: 0 }
    let frames = 0
    let deepest = 0
    for (let step = 0; step < 60 * 12; step++) {
      // Locked to the same heading: a driver ploughing straight at the wall, which is the
      // kindest thing a shell can be asked to survive.
      state.yaw = yaw
      stepVehicle(state, VEHICLES.car, GO, surroundings, FRAME)
      if (walls.wall(state.x, state.y + 0.4, state.z, probe)) {
        frames++
        deepest = Math.max(deepest, Math.hypot(probe.x - state.x, probe.z - state.z))
      }
    }
    const arrived = Math.max(0, distance - ((state.x - at.x) * dir.x + (state.z - at.z) * dir.z))
    world.free()
    return { frames, deepest, arrived }
  }

  it('stops a car head-on', () => {
    const { frames, deepest, arrived } = ram(face, { x: -face.nx, z: -face.nz })
    expect(arrived).toBeLessThan(4) // it really did reach the wall
    expect(frames).toBe(0)
    expect(deepest).toBe(0)
  })

  it('stops a car driving into the corner where two facades meet', () => {
    // The vertex that sticks out, approached along the axis rather than along either facade's
    // normal: the car is handed from one face to the other, and the shell cannot say which side
    // of either it is on. This is the shape that used to swallow cars whole.
    const { frames, deepest, arrived } = ram(protrudingCorner, { x: 0, z: -1 })
    expect(arrived).toBeLessThan(6)
    expect(frames).toBe(0)
    expect(deepest).toBe(0)
  })

  it('stops one thrown at it faster than the wall can be sensed', () => {
    // A long frame: 1/20 s at 45 m/s is more than a metre of travel, wider than the collision
    // circles, which is how a shell stops being an obstacle.
    const world = worldOf()
    const surroundings = createRapierSurroundings(world, RAPIER, { walls })
    const dir = { x: -face.nx, z: -face.nz }
    const state = createVehicleState(face.x + dir.x * 60, 0, face.z + dir.z * 60, Math.atan2(-dir.x, -dir.z))
    state.vx = dir.x * 45
    state.vz = dir.z * 45
    const probe = { x: 0, z: 0 }
    let frames = 0
    let deepest = 0
    for (let step = 0; step < 60 * 8; step++) {
      state.yaw = Math.atan2(-dir.x, -dir.z)
      stepVehicle(state, VEHICLES.car, GO, surroundings, 1 / 20)
      if (walls.wall(state.x, state.y + 0.4, state.z, probe)) {
        frames++
        deepest = Math.max(deepest, Math.hypot(probe.x - state.x, probe.z - state.z))
      }
    }
    expect(frames).toBe(0)
    expect(deepest).toBe(0)
    world.free()
  })

  it('holds one on the roof it is drawn with', () => {
    const world = worldOf()
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(centre.x, drawn.maxY + 4, centre.z),
    )
    world.createCollider(RAPIER.ColliderDesc.ball(0.25).setDensity(2), body)
    for (let step = 0; step < 60 * 5; step++) world.step()
    expect(body.translation().y).toBeCloseTo(drawn.maxY + 0.25, 1)
    world.free()
  })
})

describe('the player cannot walk through a facade', () => {
  it('is stopped by the wall the mesh draws', () => {
    const world = worldOf()
    // The same controller the game drives: see player/Player.tsx.
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        face.x + face.nx * 6,
        0.05,
        face.z + face.nz * 6,
      ),
    )
    const collider = world.createCollider(
      RAPIER.ColliderDesc.capsule(PLAYER.height / 2 - PLAYER.radius, PLAYER.radius)
        .setTranslation(0, PLAYER.height / 2, 0)
        .setCollisionGroups(PLAYER_GROUPS),
      body,
    )
    const ctrl = world.createCharacterController(0.02)
    ctrl.setSlideEnabled(true)
    ctrl.setMaxSlopeClimbAngle(1.1)
    ctrl.setMinSlopeSlideAngle(0.8)

    let breaches = 0
    for (let step = 0; step < 60 * 6; step++) {
      ctrl.computeColliderMovement(collider, {
        x: -face.nx * 0.08,
        y: 0,
        z: -face.nz * 0.08,
      }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
      const moved = ctrl.computedMovement()
      const at = body.translation()
      body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y, z: at.z + moved.z })
      world.step()
      if (insideBuilding(at.x + moved.x, at.y + 0.4, at.z + moved.z)) breaches++
    }
    expect(breaches).toBe(0)
    const at = body.translation()
    // It arrived, and stopped there.
    expect((at.x - face.x) * face.nx + (at.z - face.z) * face.nz).toBeGreaterThan(0.1)
    expect(insideBuilding(at.x, at.y + 0.4, at.z)).toBe(false)
    world.free()
  })
})

describe('the cooperative house', () => {
  // The other decorative building the playtest drove through: a glTF mounted in Buildings.tsx with
  // no rigid body anywhere near it. It is fitted to a mapped footprint, so the box it is fitted
  // into is the box that has to be solid.
  const plot = cooperativeHouseSite(file.buildings, file.q)
  if (!plot) throw new Error('the baked zone has no Cooperative Bank House to collide with')

  /** The same definition of "inside the house" a vehicle has to respect. */
  const insideHouse = (x: number, y: number, z: number) =>
    Math.abs(x - plot.x) < plot.width / 2 &&
    Math.abs(z - plot.z) < plot.depth / 2 &&
    y > plot.base &&
    y < plot.base + plot.height

  function houseWorld() {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    world.createCollider(new RAPIER.ColliderDesc(new RAPIER.HalfSpace({ x: 0, y: 1, z: 0 })))
    for (const desc of cooperativeHouseCollider(RAPIER, plot)) world.createCollider(desc)
    world.step()
    return world
  }

  it('is a box the size of the footprint it is drawn into', () => {
    const [desc] = cooperativeHouseCollider(RAPIER, plot)
    const half = (desc as unknown as { shape: { halfExtents: { x: number; y: number; z: number } } })
      .shape.halfExtents
    expect(half.x).toBeCloseTo(plot.width / 2)
    expect(half.y).toBeCloseTo(plot.height / 2)
    expect(half.z).toBeCloseTo(plot.depth / 2)
    // Standing on the plot's base, reaching the height the model is scaled to.
    expect(desc.translation.y).toBeCloseTo(plot.base + plot.height / 2)
    expect(plot.width).toBeGreaterThan(4)
    expect(plot.height).toBeGreaterThan(10)
  })

  it('agrees with the map about where the building is', () => {
    // The mapped footprint the model was fitted to is still in the zone index, so the wall query
    // and this box cannot drift apart without one of them failing here.
    const probe = { x: 0, z: 0 }
    expect(insideHouse(plot.x, plot.base + 1, plot.z)).toBe(true)
    expect(walls.wall(plot.x, plot.base + 1, plot.z, probe)).toBe(true)
    const beyond = new Vector3(plot.x + plot.width / 2 + 3, plot.base + 1, plot.z)
    expect(insideHouse(beyond.x, beyond.y, beyond.z)).toBe(false)
  })

  it('holds a ray fired at it from the street', () => {
    const world = houseWorld()
    const reach = Math.max(plot.width, plot.depth)
    for (const from of [
      [plot.x, plot.base + 1, plot.z + reach],
      [plot.x, plot.base + plot.height - 1, plot.z - reach],
      [plot.x + reach, plot.base + 1, plot.z],
      [plot.x - reach, plot.base + plot.height / 2, plot.z],
    ]) {
      const direction = new Vector3(plot.x - from[0], 0, plot.z - from[2])
      const distance = direction.length()
      direction.normalize()
      const hit = world.castRay(new RAPIER.Ray(new Vector3(...from), direction), reach * 3, true)
      expect(hit, `from (${from.map((v) => v.toFixed(0)).join(', ')})`).toBeTruthy()
      // On the face the box claims, to the centimetre, whichever way the ray comes.
      const half = from[0] === plot.x ? plot.depth / 2 : plot.width / 2
      expect(hit!.timeOfImpact).toBeGreaterThan(distance - half - 0.05)
      expect(hit!.timeOfImpact).toBeLessThan(distance - half + 0.05)
    }
    world.free()
  })

  it('stops a car driving into it', () => {
    // The house on its own, with no map to hide behind: this measures the collider rather than
    // the zone's wall query, and the plot is ringed by real neighbouring blocks whose facades
    // would stop a car long before it ever reached this one.
    const world = houseWorld()
    const surroundings = createRapierSurroundings(world, RAPIER, {})
    const distance = Math.max(plot.width, plot.depth) / 2 + 14
    // Four facades, locked heading: the same ploughing-straight-at-it test the mapped blocks get.
    for (const dir of [
      { x: 0, z: -1 },
      { x: 0, z: 1 },
      { x: -1, z: 0 },
      { x: 1, z: 0 },
    ]) {
      const yaw = Math.atan2(-dir.x, -dir.z)
      const state = createVehicleState(
        plot.x - dir.x * distance,
        plot.base,
        plot.z - dir.z * distance,
        yaw,
      )
      let frames = 0
      for (let step = 0; step < 60 * 8; step++) {
        state.yaw = yaw
        stepVehicle(state, VEHICLES.car, GO, surroundings, FRAME)
        if (insideHouse(state.x, state.y + 0.4, state.z)) frames++
      }
      // How far the centre of the car stands outside the facade it was aimed at.
      const half = dir.x === 0 ? plot.depth / 2 : plot.width / 2
      const left = Math.abs(dir.x === 0 ? state.z - plot.z : state.x - plot.x) - half
      expect(frames, `dir ${dir.x},${dir.z}`).toBe(0)
      // And it was actually stopped rather than never arriving.
      expect(left, `dir ${dir.x},${dir.z}`).toBeLessThan(4)
      expect(left, `dir ${dir.x},${dir.z}`).toBeGreaterThanOrEqual(0)
    }
    world.free()
  })

  it('stops the player walking into it', () => {
    const world = houseWorld()
    const from = { x: plot.x + plot.width / 2 + 6, y: plot.base + 0.05, z: plot.z }
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(from.x, from.y, from.z),
    )
    const shape = world.createCollider(
      RAPIER.ColliderDesc.capsule(PLAYER.height / 2 - PLAYER.radius, PLAYER.radius)
        .setTranslation(0, PLAYER.height / 2, 0)
        .setCollisionGroups(PLAYER_GROUPS),
      body,
    )
    const ctrl = world.createCharacterController(0.02)
    ctrl.setSlideEnabled(true)
    ctrl.setMaxSlopeClimbAngle(1.1)
    ctrl.setMinSlopeSlideAngle(0.8)
    let breaches = 0
    for (let step = 0; step < 60 * 6; step++) {
      ctrl.computeColliderMovement(shape, { x: -0.08, y: 0, z: 0 }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
      const moved = ctrl.computedMovement()
      const at = body.translation()
      body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y, z: at.z })
      world.step()
      const now = body.translation()
      if (insideHouse(now.x, now.y + 0.4, now.z)) breaches++
    }
    expect(breaches).toBe(0)
    const at = body.translation()
    expect(at.x).toBeLessThan(from.x) // it walked
    expect(at.x).toBeGreaterThan(plot.x - plot.width / 2) // and stayed outside
    world.free()
  })
})
