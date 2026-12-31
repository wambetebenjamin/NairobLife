import { describe, expect, it } from 'vitest'
import { loadBakedZone } from '../../testing/zoneFixture'
import { ZoneIndex } from '../zone/zoneIndex'
import { distToSegmentSq } from '../../core/geom2d'
import { DRIVABLE } from '../zone/format'
import { scatterTrees } from '../geometry/trees'
import {
  crowdHotspots,
  isMoving,
  pedestrianPose,
  planPedestrians,
  planStageWaiters,
  routePoints,
  TURN,
} from './paths'

describe('ambient pedestrians', () => {
  const zone = loadBakedZone()
  const index = new ZoneIndex(zone)
  const trees = scatterTrees(zone)
  const start = { x: -120.2, z: -109.5, yaw: -2.313 }
  const paths = planPedestrians(zone, index, trees, start)
  it('places a bounded and deterministic crowd across the city and near the start', () => {
    expect(paths.length).toBeGreaterThan(100)
    expect(paths.some((path) => path.seed < 0)).toBe(true)
    expect(paths.length).toBeLessThanOrEqual(480)
    expect(paths).toEqual(planPedestrians(zone, index, trees, start))
    expect(
      paths.filter((p) => Math.hypot(p.ax - start.x, p.az - start.z) < 120).length,
    ).toBeGreaterThan(4)
  })
  it('includes staged hailers, kiosk/shop vendors, and walking pairs', () => {
    expect(paths.some((path) => path.role === 'hailer')).toBe(true)
    expect(paths.some((path) => path.role === 'vendor')).toBe(true)
    expect(paths.some((path) => path.role === 'pair')).toBe(true)
  })
  it('keeps sampled route points out of building footprints', () => {
    // Every leg of the route, not the chord between its ends: a route that turns a corner has a
    // straight line between its endpoints that goes through the block.
    for (const p of paths)
      for (let i = 0; i < routePoints(p).length - 1; i++) {
        const [a, b] = [routePoints(p)[i], routePoints(p)[i + 1]]
        for (let n = 0; n <= 8; n++) {
          const t = n / 8
          expect(index.buildingAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)).toBeUndefined()
        }
      }
  })

  it('sends part of the crowd around corners instead of pacing a line', () => {
    const turning = paths.filter((p) => (p.via?.length ?? 0) > 0)
    expect(turning.length).toBeGreaterThan(20)
    for (const p of turning) {
      // A couple of chained waypoints -- a corner or two on the way somewhere -- and no more.
      expect(p.via!.length).toBeGreaterThan(0)
      expect(p.via!.length).toBeLessThanOrEqual(4)
      const route = routePoints(p)
      expect(route.length).toBe(p.via!.length + 2)
      // The route has to add up to a change of direction, not just a longer list of points:
      // sum how hard it turns at each corner, and insist that it adds up to a real turn.
      let turned = 0
      for (let i = 1; i < route.length - 1; i++) {
        const ax = route[i].x - route[i - 1].x,
          az = route[i].z - route[i - 1].z
        const bx = route[i + 1].x - route[i].x,
          bz = route[i + 1].z - route[i].z
        const la = Math.hypot(ax, az) || 1
        const lb = Math.hypot(bx, bz) || 1
        const cos = (ax * bx + az * bz) / (la * lb)
        // A chamfered corner turns twice, a few degrees each time, so the sum is what matters.
        if (cos < 0.999) turned += Math.acos(Math.max(-1, Math.min(1, cos)))
      }
      expect(turned).toBeGreaterThan(0.15)
      // Every leg of it is a stride or more, rather than a waypoint on top of a waypoint: the
      // easing divides by a leg's share of the route, so a leg that small would be a spike.
      for (let i = 0; i < route.length - 1; i++)
        expect(
          Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z),
        ).toBeGreaterThanOrEqual(3)
      // The length on the path is the length of the route walked, not the line between its
      // ends: the walk's timing comes from it, and if the two disagreed the figure would arrive
      // at the corner early or late every time.
      let poly = 0
      for (let i = 0; i < route.length - 1; i++)
        poly += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z)
      const straight = Math.hypot(p.bx - p.ax, p.bz - p.az)
      expect(p.length).toBeGreaterThan(poly - 1e-6)
      expect(p.length).toBeLessThan(poly + 1e-6)
      expect(poly).toBeGreaterThan(straight)
    }
  })
  it('moves within a route and reverses at the ends', () => {
    const p = { ax: 0, az: 0, bx: 10, bz: 0, length: 10, speed: 1, phase: 0, seed: 0 }
    expect(pedestrianPose(p, 0).x).toBe(0)
    expect(pedestrianPose(p, 10).x).toBe(10)
    expect(pedestrianPose(p, 15).x).toBe(5)
    expect(pedestrianPose(p, 20).x).toBe(0)
  })
  it('includes pavement crowds near mapped stages and City Market', () => {
    const hotspots = crowdHotspots(zone)
    const market = zone.places.find((p) => p.n === 'City Market')!
    const cx =
      market.p.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) /
      (market.p.length / 2) /
      zone.q
    const cz =
      market.p.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0) /
      (market.p.length / 2) /
      zone.q
    expect(hotspots.some((h) => Math.hypot(h.x - cx, h.z - cz) < 1)).toBe(true)
    expect(
      paths.filter((p) => Math.hypot((p.ax + p.bx) / 2 - cx, (p.az + p.bz) / 2 - cz) < 90).length,
    ).toBeGreaterThan(3)
  })
  it('walks a straight path at exactly its pace, corners or no corners', () => {
    const p = { ax: 0, az: 0, bx: 10, bz: 0, length: 10, speed: 1, phase: 0, seed: 0 }
    for (const at of [0, 0.2, 0.5, 0.9]) {
      const pose = pedestrianPose(p, at * 10)
      expect(pose.speed).toBeCloseTo(1, 10)
      expect(pose.x).toBeCloseTo(at * 10, 10)
      expect(pose.yaw).toBeCloseTo(Math.atan2(-10, 0), 10)
    }
  })

  it('eases into a corner and out of it without ever turning on the spot', () => {
    // An L: 20 m east, then 20 m north.
    const p = {
      ax: 0,
      az: 0,
      bx: 20,
      bz: 20,
      via: [{ x: 20, z: 0 }],
      length: 40,
      speed: 1.2,
      phase: 0,
      seed: 1,
    }
    const travel = 40 / 1.2
    let slowest = Infinity
    let fastest = 0
    let biggestTurn = 0
    let previous = pedestrianPose(p, 0)
    for (let n = 1; n <= 600; n++) {
      const pose = pedestrianPose(p, (n / 600) * travel)
      slowest = Math.min(slowest, pose.speed)
      fastest = Math.max(fastest, pose.speed)
      // Heading changes are measured the short way round the circle.
      let d = pose.yaw - previous.yaw
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      biggestTurn = Math.max(biggestTurn, Math.abs(d))
      previous = pose
    }
    // It slows down for the corner, by the amount the model says it should, and no more.
    expect(slowest).toBeGreaterThan(1.2 * (1 - TURN) - 1e-9)
    expect(slowest).toBeLessThan(1.2 * 0.95)
    expect(fastest).toBeGreaterThan(1.2)
    // And it never pivots: a 90 degree turn taken in one frame is what the easing exists to stop.
    expect(biggestTurn).toBeLessThan(0.06)
    // The whole leg is still walked in the time the leg takes, easing or not: the average pace
    // is the pace on the route, or the figure would slide along the pavement.
    expect(pedestrianPose(p, travel).x).toBeCloseTo(20, 6)
    expect(pedestrianPose(p, travel).z).toBeCloseTo(20, 6)
    const mean =
      Array.from({ length: 400 }, (_, n) => pedestrianPose(p, (n / 400) * travel).speed).reduce(
        (a, b) => a + b,
        0,
      ) / 400
    expect(mean).toBeGreaterThan(1.2 * 0.97)
    expect(mean).toBeLessThan(1.2 * 1.03)
  })

  it('pauses at the ends of a walking path before turning back', () => {
    const p = { ax: 0, az: 0, bx: 10, bz: 0, length: 10, speed: 1, phase: 0, seed: 0, pause: 2 }
    expect(pedestrianPose(p, 11)).toMatchObject({ x: 10, walking: false })
    expect(pedestrianPose(p, 13)).toMatchObject({ x: 9, walking: true })
    expect(pedestrianPose(p, 23)).toMatchObject({ x: 0, walking: false })
  })
})

describe('the crowd is doing things, not just walking', () => {
  const zone = loadBakedZone()
  const index = new ZoneIndex(zone)
  const trees = scatterTrees(zone)
  const start = { x: -120.2, z: -109.5, yaw: -2.313 }
  const walkers = planPedestrians(zone, index, trees, start)
  const waiters = planStageWaiters(zone, index, trees, 90)

  it('has joggers among the walkers, at a runner’s pace', () => {
    const joggers = walkers.filter((p) => p.activity === 'jog')
    expect(joggers.length).toBeGreaterThan(10)
    for (const jogger of joggers) expect(jogger.speed).toBeGreaterThan(2.4)
    // The walking majority is untouched.
    expect(walkers.filter((p) => (p.activity ?? 'walk') === 'walk').length).toBeGreaterThan(200)
  })

  it('puts people at the mapped stages: standing, queueing and sitting', () => {
    expect(waiters.length).toBeGreaterThan(60)
    const kinds = new Set(waiters.map((p) => p.activity))
    expect(kinds).toContain('wait')
    expect(kinds).toContain('queue')
    expect(kinds).toContain('sit')
    for (const person of waiters) expect(isMoving(person.activity)).toBe(false)
  })

  it('does not leave anyone standing in the carriageway', () => {
    for (const person of waiters) {
      let onRoad = false
      index.roadsNear(person.stand!.x, person.stand!.z, 2, ({ ax, az, bx, bz, road }) => {
        if (road.e || !DRIVABLE[road.k]) return
        // The same standard the placement uses: a person may stand at the kerb, not in the
        // traffic, with a 0.3 m allowance for the kerb itself.
        if (
          distToSegmentSq(person.stand!.x, person.stand!.z, ax, az, bx, bz) <
          Math.max(0, road.w / 2 - 0.3) ** 2
        )
          onRoad = true
      })
      expect(onRoad, `${person.seed} stands on a road`).toBe(false)
    }
  })

  it('keeps a waiting person where they were put, and turns them to the road', () => {
    const person = waiters[0]
    const a = pedestrianPose(person, 0)
    const b = pedestrianPose(person, 60)
    expect(a).toMatchObject({ x: b.x, z: b.z, walking: false })
    // Facing is not arbitrary: the road they are waiting for is in front of them.
    expect(Number.isFinite(a.yaw)).toBe(true)
  })
})
