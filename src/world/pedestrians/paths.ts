/** Deterministic short walking routes on mapped ground-level pavements. */
import { distToSegmentSq } from '../../core/geom2d'
import { hash01 } from '../../core/random'
import { SpatialGrid } from '../../core/spatialGrid'
import { PAVEMENT } from '../geometry/ground'
import { TREE_STRIDE, trunkRadius } from '../geometry/trees'
import { DRIVABLE, type ZoneFile } from '../zone/format'
import type { ZoneIndex } from '../zone/zoneIndex'

/**
 * What a person is doing, which decides how they move and how they stand.
 *
 * This is the difference between a crowd that reads as people and one that reads as a
 * animation loop: on a Nairobi pavement somebody is jogging for fitness, somebody is
 * standing at a stage waiting for a matatu with their weight on one hip, and somebody is
 * sitting on the kerb. The model is still simple -- each person is one route and one
 * behaviour, with no interaction between people -- but it is not uniform.
 */
export type Activity =
  /** Walking at an ordinary pace, the default. */
  | 'walk'
  /** Running: longer stride, bigger arm swing, leaning forward. */
  | 'jog'
  /** Standing at a stage, facing the road, shifting weight. */
  | 'wait'
  /** Standing in a loose queue, as at a matatu stage with a full vehicle. */
  | 'queue'
  /** Sitting on a low wall or a kerb, one knee up. */
  | 'sit'

export interface WalkingPath {
  ax: number
  az: number
  bx: number
  bz: number
  /** Metres from the first end of the route to the last, corners included. */
  length: number
  speed: number
  phase: number
  seed: number
  /** Idle briefly at the end of a walking segment. */
  pause?: number
  /** Distinct street-life action assigned near real stages and kiosk/shop frontages. */
  role?: 'hailer' | 'vendor' | 'pair'
  /** What this person is doing. Absent means 'walk'. */
  activity?: Activity
  /** Where the person stands when not walking — the stage or the kerb. */
  stand?: { x: number; z: number }
  /**
   * The corners between the two ends, in the order they are walked.
   *
   * Pavements bend where their streets bend. A person with no corners paces one straight
   * line and turns 180 degrees on the spot at each end, which is the single most obvious
   * tell that a crowd is scripted; with them, the same person walks around a block corner
   * and out of sight down the next street.
   */
  via?: Point[]
}

interface Point {
  x: number
  z: number
}

/** How fast each activity moves, in m/s, before the per-person variation. */
const TAU = Math.PI * 2

export const PACE: Record<Activity, number> = {
  walk: 1.15,
  jog: 2.9,
  wait: 0,
  queue: 0,
  sit: 0,
}

/** Whether an activity moves at all. */
export const isMoving = (activity: Activity | undefined): boolean =>
  (activity ?? 'walk') === 'walk' || activity === 'jog'

/**
 * Whether a person can stand at a point: inside the map, clear of buildings, clear of
 * tree trunks, and off the carriageway. One predicate, used both for people walking
 * along a pavement and for people waiting at a stage, so nobody ends up standing in the
 * middle of a road.
 */
export function pavementClear(
  index: ZoneIndex,
  trunks: SpatialGrid<[number, number, number]>,
): (x: number, z: number) => boolean {
  return (x, z) => {
    const b = index.bounds
    if (x < b.minX + 14 || x > b.maxX - 14 || z < b.minZ + 14 || z > b.maxZ - 14) return false
    for (const [dx, dz] of [
      [0, 0],
      [0.45, 0],
      [-0.45, 0],
      [0, 0.45],
      [0, -0.45],
    ]) {
      if (index.buildingAt(x + dx, z + dz)) return false
    }
    if (trunks.at(x, z).some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r)) return false
    let blocked = false
    index.roadsNear(x, z, 2, ({ ax, az, bx, bz, road }) => {
      if (
        !road.e &&
        DRIVABLE[road.k] &&
        distToSegmentSq(x, z, ax, az, bx, bz) < (road.w / 2 + 0.3) ** 2
      )
        blocked = true
    })
    return !blocked
  }
}

/** The nearest point on a drivable road to `x`,`z`, or null if there isn't one close by. */
export function nearestCarriageway(
  index: ZoneIndex,
  x: number,
  z: number,
  radius = 24,
): { x: number; z: number } | null {
  // `as` rather than a plain annotation: TypeScript narrows a `let` to null when the only
  // assignment is inside a callback, and then calls the property access an error.
  let best = null as { x: number; z: number; d: number } | null
  index.roadsNear(x, z, radius, ({ ax, az, bx, bz, road }) => {
    if (road.e || !DRIVABLE[road.k]) return
    const dx = bx - ax,
      dz = bz - az
    const length2 = dx * dx + dz * dz
    const t = length2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2)) : 0
    const px = ax + dx * t,
      pz = az + dz * t
    const d = Math.hypot(px - x, pz - z)
    if (!best || d < best.d) best = { x: px, z: pz, d }
  })
  return best ? { x: best.x, z: best.z } : null
}

/**
 * The share of the crowd whose route turns at least one corner, of however many fit in the
 * budget. A sixth is about what the map can support without anybody noticing why.
 */
const CORNERS = 0.18

/**
 * How much a walker eases into and out of a corner, 0 for a constant pace.
 *
 * A person does not carry full speed through a turn: they check it coming, pivot, and push
 * off again. `TURN` is the fraction of the pace that is taken off at the corner itself, so
 * 0.4 means the walk dips to sixty per cent of its pace at a right angle and is a little
 * faster along the straight in between. Straight routes are never eased, at all.
 */
export const TURN = 0.4

/** The route as the walker sees it: the two ends of the path and any corner in between. */
export function routePoints(path: WalkingPath): Point[] {
  const points: Point[] = [
    { x: path.ax, z: path.az },
    ...(path.via ?? []),
    { x: path.bx, z: path.bz },
  ]
  // A corner on top of an end, or on top of another corner, would divide by its own length.
  return points.filter(
    (point, i) =>
      i === 0 || Math.hypot(point.x - points[i - 1].x, point.z - points[i - 1].z) > 0.01,
  )
}

/** Total metres of a polyline. */
function chainLength(points: Point[]): number {
  const at = cumulative(points)
  return at[at.length - 1]
}

/** Metres along a polyline at each of its points, starting at 0. */
function cumulative(points: Point[]): number[] {
  const at: number[] = [0]
  for (let i = 0; i < points.length - 1; i++)
    at.push(at[i] + Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z))
  return at
}

/** The point at `s` metres along a polyline, clamped to it. */
function pointAt(points: Point[], s: number): Point {
  const at = cumulative(points)
  const total = at[at.length - 1]
  const wanted = Math.max(0, Math.min(total, s))
  for (let i = 0; i < points.length - 1; i++) {
    if (wanted <= at[i + 1] || i === points.length - 2) {
      const leg = at[i + 1] - at[i]
      const t = leg > 0 ? (wanted - at[i]) / leg : 0
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * t,
        z: points[i].z + (points[i + 1].z - points[i].z) * t,
      }
    }
  }
  return { ...points[0] }
}

/** The part of a polyline between `from` and `from + length` metres, ends interpolated. */
function subRoute(points: Point[], from: number, length: number): Point[] {
  const at = cumulative(points)
  const total = at[at.length - 1]
  const start = Math.max(0, Math.min(total - 0.01, from))
  const end = Math.min(total, start + length)
  const out: Point[] = [pointAt(points, start)]
  for (let i = 1; i < points.length - 1; i++) if (at[i] > start && at[i] < end) out.push(points[i])
  out.push(pointAt(points, end))
  return out
}

/**
 * A point on the pavement of one leg of a street, `along` metres from its first vertex.
 *
 * The same construction the straight routes use: the leg's own perpendicular, at the distance
 * of the kerb line plus most of the pavement's width. Everything downstream inherits it, so a
 * corner point is as trustworthy as a straight one.
 */
function legPoint(road: number[], q: number, leg: number, along: number, offset: number): Point {
  const ax = road[leg * 2] / q,
    az = road[leg * 2 + 1] / q
  const dx = road[leg * 2 + 2] / q - ax,
    dz = road[leg * 2 + 3] / q - az
  const length = Math.hypot(dx, dz)
  if (length < 0.01) return { x: ax, z: az }
  const ux = dx / length,
    uz = dz / length
  const t = Math.max(0, Math.min(length, along))
  return { x: ax + ux * t - uz * offset, z: az + uz * t + ux * offset }
}

/** Metres in one leg of a road. */
function legLength(road: number[], q: number, leg: number): number {
  return Math.hypot(
    road[leg * 2 + 2] / q - road[leg * 2] / q,
    road[leg * 2 + 3] / q - road[leg * 2 + 1] / q,
  )
}

/** The direction a leg of a road runs in, as a unit vector. */
function legDirection(road: number[], q: number, leg: number): { x: number; z: number } {
  const dx = road[leg * 2 + 2] / q - road[leg * 2] / q,
    dz = road[leg * 2 + 3] / q - road[leg * 2 + 1] / q
  const length = Math.hypot(dx, dz) || 1
  return { x: dx / length, z: dz / length }
}

/**
 * How many corners a route may chain. Two is three legs -- down one street, round a corner,
 * along the next -- which is as much of a journey as a pedestrian needs to look like they have
 * somewhere to be, and every extra corner is more clearance tests at load time.
 */
const MAX_CORNERS = 2

/** How close two ends of a street have to be to be the same corner of the map. */
const cornerKey = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`

/** Endpoints of every mapped way, keyed by the corner they meet at. */
function junctions(zone: ZoneFile): Map<string, { road: number; vertex: number }[]> {
  const map = new Map<string, { road: number; vertex: number }[]>()
  zone.roads.forEach((road, index) => {
    const count = road.p.length / 2
    if (count < 2 || road.e) return
    for (const vertex of [0, count - 1]) {
      const key = cornerKey(road.p[vertex * 2] / zone.q, road.p[vertex * 2 + 1] / zone.q)
      const list = map.get(key)
      if (list) list.push({ road: index, vertex })
      else map.set(key, [{ road: index, vertex }])
    }
  })
  return map
}

/**
 * The corners of the street a walker is on, as pavement points.
 *
 * A CBD avenue is many short OpenStreetMap ways laid end to end, so following *one* way's
 * polyline usually runs out after a single segment. This carries on past the corner: of the ways
 * that meet there, it takes the one heading off in roughly the same direction, which is the same
 * street by another name.
 *
 * Each corner is two points rather than one -- `inset` metres short of the vertex on the leg
 * coming in, and the same again past it on the leg going out. That is what a pavement's rounded
 * corner already is, and it keeps every point on a kerb line that was already known to be clear
 * instead of dropping the walker in the mouth of the crossing, where a bisector point would put
 * them. A corner the street barely turns at is skipped: a waypoint that bends nothing is noise.
 */
function streetCorners(
  zone: ZoneFile,
  junctionsAt: Map<string, { road: number; vertex: number }[]>,
  clear: (x: number, z: number) => boolean,
  standing: Point,
  seed: number,
  start: number,
  segment: number,
  along: number,
  offset: number,
  reach: number,
): Point[] {
  const q = zone.q
  // The walk begins where the person is standing, and every corner below has to be reachable
  // from the last one, so the chain is validated as it grows rather than in one go at the end.
  const out: Point[] = [standing]
  const taken = new Set<number>([start])
  let corners = 0
  let index = start
  let vertex = segment + 1
  for (let hop = 0; hop < 5; hop++) {
    const road = zone.roads[index]
    const count = road.p.length / 2
    for (; vertex < count - 1; vertex++) {
      const leg = vertex - 1
      const inwards = legDirection(road.p, q, leg)
      const outwards = legDirection(road.p, q, leg + 1)
      // Ten degrees is the least a street can turn and still be worth a waypoint; anything
      // straighter is a line, and a walker on a line should not slow down for it.
      if (inwards.x * outwards.x + inwards.z * outwards.z > 0.985) continue
      const before = legLength(road.p, q, leg)
      const after = legLength(road.p, q, leg + 1)
      if (before < 4 || after < 4) break
      // How far short of the vertex a walker turns. A pavement does not run to the middle of a
      // junction: it stops at the mouth of the crossing, about half its width away, and a
      // waypoint nearer than that is standing in traffic. Real corners are messier than the
      // drawing suggests -- slip lanes, service roads, a carriageway that dog-legs -- so three
      // depths are tried, and the corner is kept at whichever one is walkable all the way round.
      const room = Math.min(before, after) / 2
      const from = out[out.length - 1]
      for (const depth of [road.w / 2 + 1.2, road.w / 2 + 3.2, 9]) {
        const inset = Math.min(depth, room - 0.5)
        if (inset < 1.5) continue
        // A corner behind the walker is not a corner they will reach, and chaining on past it
        // would fold the route back across itself.
        if (hop === 0 && leg === segment && before - inset < along + 2) continue
        const enter = legPoint(road.p, q, leg, before - inset, offset)
        const leave = legPoint(road.p, q, leg + 1, inset, offset)
        if (!cornerClear(from, enter, leave, clear)) continue
        out.push(enter, leave)
        corners++
        break
      }
      if (corners >= MAX_CORNERS || chainLength(out) > reach) return out
    }
    // ---- the end of this way: turn the corner at the junction, or carry straight on
    const corner = { x: road.p[(count - 1) * 2] / q, z: road.p[(count - 1) * 2 + 1] / q }
    const arrive = legDirection(road.p, q, count - 2)
    const ahead = legLength(road.p, q, count - 2)
    const ways: { road: number; dot: number }[] = []
    for (const hit of junctionsAt.get(cornerKey(corner.x, corner.z)) ?? []) {
      // Only a way that starts here can be walked onwards without turning it around, and a way
      // already taken would send the walker back along where they came.
      if (hit.vertex !== 0 || taken.has(hit.road)) continue
      const other = zone.roads[hit.road]
      if (other.e || other.p.length < 4 || PAVEMENT[other.k] === undefined) continue
      const onward = legDirection(other.p, q, 0)
      const dot = onward.x * arrive.x + onward.z * arrive.z
      // A U-turn back the way they came is not a walk, it is a way of standing still.
      if (dot > 0.1) ways.push({ road: hit.road, dot })
    }
    if (ways.length === 0) return out
    // Most walkers carry on down the same street -- which in this data is usually a different
    // way with the same name -- and one in four takes the side street instead. That is the
    // L-shaped route that makes a crowd look like it is going somewhere rather than exercising.
    ways.sort((a, b) => b.dot - a.dot)
    const straight = ways.filter((w) => w.dot > 0.9)
    const turning = ways.filter((w) => w.dot <= 0.9)
    const dice = hash01(seed, 80 + hop)
    const choice = turning.length && dice < 0.25 ? turning[0] : (straight[0] ?? ways[0])
    const other = zone.roads[choice.road]
    const onwards = legLength(other.p, q, 0)
    if (ahead < 4 || onwards < 4) return out
    const depth = Math.max(road.w, other.w) / 2 + 1.2
    const insetIn = Math.min(depth, ahead / 2 - 0.5)
    const insetOut = Math.min(depth, onwards / 2 - 0.5)
    if (insetIn < 1.5 || insetOut < 1.5) return out
    // Straight on through the junction needs no waypoint at all: the two ways are one line, and
    // a walker who slows down to cross a junction they are not turning at looks odd. Only a
    // turn gets a corner, which is also the one that has to be checked for traffic.
    if (choice.dot > 0.9) {
      taken.add(choice.road)
      index = choice.road
      vertex = 1
      continue
    }
    const kerbOf = other.w / 2 + (PAVEMENT[other.k] ?? 2) * 0.55
    const enter = legPoint(road.p, q, count - 2, ahead - insetIn, offset)
    // The near corner, not the far one: a pedestrian turns onto the pavement they arrive at,
    // and the sign of the offset is what picks which side of the new street that is. Both are
    // tried because the clearance test is the only thing that knows whether the far side would
    // have meant crossing a carriageway.
    let joined = false
    for (const side of [1, -1]) {
      const leave = legPoint(other.p, q, 0, insetOut, side * kerbOf)
      if (!cornerClear(out[out.length - 1], enter, leave, clear)) continue
      out.push(enter, leave)
      joined = true
      break
    }
    if (!joined) return out
    corners++
    taken.add(choice.road)
    index = choice.road
    vertex = 1
    if (chainLength(out) > reach + 30) return out
  }
  return out
}

/** Whether a walker can reach a corner, round it, and get onto the leg beyond it. */
function cornerClear(
  from: Point | undefined,
  enter: Point,
  leave: Point,
  clear: (x: number, z: number) => boolean,
): boolean {
  const legs: [Point, Point][] = from
    ? [
        [from, enter],
        [enter, leave],
      ]
    : [[enter, leave]]
  for (const [a, b] of legs) {
    const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 3))
    for (let n = 0; n <= steps; n++) {
      const t = n / steps
      if (!clear(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false
    }
  }
  return true
}

/**
 * The shortest leg a route may have, in metres. Two corners a metre apart are the same corner
 * reached twice, and a leg that short is not a stretch of pavement anyone can see being walked.
 */
const MIN_LEG = 3

function shortestLeg(points: Point[]): number {
  let shortest = Infinity
  for (let i = 0; i < points.length - 1; i++)
    shortest = Math.min(
      shortest,
      Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z),
    )
  return shortest
}

/**
 * How hard a route turns, in radians: the sum of the angle at every one of its corners.
 *
 * A route trimmed to a fraction of a corner barely bends, and a walker only taken a fifth of the
 * way round a turn both looks wrong and gets none of the easing.
 */
function routeTurn(points: Point[]): number {
  let turned = 0
  for (let i = 1; i < points.length - 1; i++) {
    const ax = points[i].x - points[i - 1].x,
      az = points[i].z - points[i - 1].z
    const bx = points[i + 1].x - points[i].x,
      bz = points[i + 1].z - points[i].z
    const la = Math.hypot(ax, az) || 1
    const lb = Math.hypot(bx, bz) || 1
    const cos = (ax * bx + az * bz) / (la * lb)
    if (cos < 0.999) turned += Math.acos(Math.max(-1, Math.min(1, cos)))
  }
  return turned
}

/**
 * Whether every step of a route -- all of it, not just the chord between its ends -- is clear.
 *
 * One metre per sample, not the three metres the corner search is happy with: a wall between two
 * kerb lines can be a metre thick, and a route that clips it is a walker standing in a bank.
 */
function routeClear(points: Point[], clear: (x: number, z: number) => boolean): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1]
    const leg = Math.hypot(b.x - a.x, b.z - a.z)
    const steps = Math.max(2, Math.ceil(leg))
    for (let n = 0; n <= steps; n++) {
      const t = n / steps
      if (!clear(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false
    }
  }
  return true
}

/** Build a bounded crowd, distributed across the city, with clear paths near the start. */
export function planPedestrians(
  zone: ZoneFile,
  index: ZoneIndex,
  trees: Float32Array,
  start: { x: number; z: number; yaw?: number },
  limit = 480,
): WalkingPath[] {
  const trunks = new SpatialGrid<[number, number, number]>(20)
  for (let i = 0; i < trees.length; i += TREE_STRIDE) {
    const x = trees[i],
      z = trees[i + 1],
      r = trunkRadius(trees[i + 2]) + 0.5
    trunks.insert([x, z, r], x - r, z - r, x + r, z + r)
  }
  const clear = pavementClear(index, trunks)
  const atJunction = junctions(zone)
  const hotspots = crowdHotspots(zone)
  const nearHotspot = (x: number, z: number) =>
    hotspots.some((h) => Math.hypot(h.x - x, h.z - z) < 90)
  const candidates: WalkingPath[] = []
  let seed = 0
  for (let r = 0; r < zone.roads.length; r++) {
    const road = zone.roads[r]
    const pavement = PAVEMENT[road.k]
    if (!pavement || road.e || road.br || road.lk) continue
    for (let i = 0; i < road.p.length - 2; i += 2) {
      const ax = road.p[i] / zone.q,
        az = road.p[i + 1] / zone.q
      const dx = road.p[i + 2] / zone.q - ax,
        dz = road.p[i + 3] / zone.q - az
      const length = Math.hypot(dx, dz)
      if (length < 12) continue
      const ux = dx / length,
        uz = dz / length
      const busy = nearHotspot((ax + road.p[i + 2] / zone.q) / 2, (az + road.p[i + 3] / zone.q) / 2)
      const count = Math.max(1, Math.floor((length - 4) / (busy ? 11 : 22)))
      for (let j = 0; j < count; j++)
        for (const side of [-1, 1]) {
          const id = seed++
          const middle = ((j + 0.5) * length) / count
          const half = Math.min(7, (length / count) * 0.38)
          const offset = side * (road.w / 2 + pavement * 0.55)
          const x = ax + ux * middle - uz * offset,
            z = az + uz * middle + ux * offset
          // One in nine jogs. Fitness running on a Nairobi pavement is common enough that
          // a crowd without it looks like a still photograph.
          const activity: Activity = hash01(id, 61) < 0.11 ? 'jog' : 'walk'
          const path: WalkingPath = {
            activity,
            ax: x - ux * half,
            az: z - uz * half,
            bx: x + ux * half,
            bz: z + uz * half,
            length: 2 * half,
            // Joggers run at a runner's pace, not a fast walk; the speed also sets how far
            // the limbs swing and how long the stride is, so it has to be honest.
            speed: activity === 'jog' ? 2.6 + hash01(id, 3) * 0.9 : 0.85 + hash01(id, 3) * 0.55,
            phase: hash01(id, 4),
            seed: id,
            pause: 0.4 + hash01(id, 9) * 1.6,
          }
          let valid = true
          for (let n = 0; n <= 8; n++) {
            const t = n / 8
            if (!clear(path.ax + (path.bx - path.ax) * t, path.az + (path.bz - path.az) * t)) {
              valid = false
              break
            }
          }
          if (!valid) continue
          // Some of the crowd gets to turn a corner. The route is chained along the street's own
          // corners -- forward or back, whichever way this person happens to be heading -- and
          // thrown away again if any step of it leaves the pavement, so a bend that cuts through
          // a building or a trunk simply produces a shorter beat instead. Runners keep their
          // straight lane: a jog around a corner is a jog interrupted. Only seven candidates in
          // ten are asked, because the search is not free and the map has room for only so many
          // legal turns anyway: nine percent of the crowd ends up rounding a corner, which is
          // what this pavement data can be made to show.
          if (activity === 'walk' && hash01(id, 12) < 0.7) {
            const offset = road.w / 2 + pavement * 0.55
            const reach = 26 + hash01(id, 14) * 46
            const chain = streetCorners(
              zone,
              atJunction,
              clear,
              { x, z },
              id,
              r,
              i / 2,
              middle,
              offset,
              reach,
            )
            // Walk as far as the street offers, up to the reach: a CBD block is often longer
            // than any of these routes, and a walker who comes to a corner before they tire of
            // the leg should turn it rather than pace back and forth short of it.
            const route = subRoute(chain, 0, Math.max(reach, chainLength(chain)))
            if (
              routeTurn(route) > 0.26 &&
              shortestLeg(route) >= MIN_LEG &&
              route.length > 2 &&
              routeClear(route, clear)
            ) {
              path.ax = route[0].x
              path.az = route[0].z
              path.bx = route[route.length - 1].x
              path.bz = route[route.length - 1].z
              path.via = route.slice(1, -1)
              path.length = chainLength(route)
            }
          }
          candidates.push(path)
        }
    }
  }
  // City Square is an open plaza rather than a pavement. Give the opening view a few
  // walkers as well, but only when the entire short route is clear of mapped obstacles.
  const plaza: WalkingPath[] = []
  if (start.yaw !== undefined) {
    const fx = -Math.sin(start.yaw),
      fz = -Math.cos(start.yaw)
    const rx = Math.cos(start.yaw),
      rz = -Math.sin(start.yaw)
    for (const forward of [30, 40, 50])
      for (const side of [-12, -3, 7, 16]) {
        const x = start.x + fx * forward + rx * side
        const z = start.z + fz * forward + rz * side
        const id = -1 - plaza.length
        const path: WalkingPath = {
          ax: x - rx * 3,
          az: z - rz * 3,
          bx: x + rx * 3,
          bz: z + rz * 3,
          length: 6,
          speed: 0.9 + hash01(id, 3) * 0.4,
          phase: hash01(id, 4),
          seed: id,
          pause: 0.4 + hash01(id, 9) * 1.6,
        }
        if (
          Array.from({ length: 9 }, (_, n) => n / 8).every((t) =>
            clear(path.ax + (path.bx - path.ax) * t, path.az + (path.bz - path.az) * t),
          )
        )
          plaza.push(path)
      }
  }
  // Reserve some paths close to the spawn, then choose from the rest across the whole map.
  const distance = (p: WalkingPath) =>
    Math.hypot((p.ax + p.bx) / 2 - start.x, (p.az + p.bz) / 2 - start.z)
  const nearby = candidates
    .filter((p) => distance(p) < 120)
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, 24)
  const used = new Set(nearby)
  const midpoint = (p: WalkingPath) => ({ x: (p.ax + p.bx) / 2, z: (p.az + p.bz) / 2 })
  const busy = candidates
    .filter((p) => !used.has(p) && nearHotspot(midpoint(p).x, midpoint(p).z))
    .sort((a, b) => hash01(a.seed, 75) - hash01(b.seed, 75))
    .slice(0, 80)
  busy.forEach((p) => used.add(p))
  const score = (p: WalkingPath) =>
    hash01(p.seed, 77) / (nearHotspot(midpoint(p).x, midpoint(p).z) ? 2.5 : 1)
  // A share of the crowd is reserved for walkers whose route turns a corner. Most pavements in
  // this data run straight for a whole block, so the legal turns are rare in the pool and would
  // never survive a plain sort: without a quota every pedestrian in view paces a line and turns
  // on the spot, which is the one thing about the old crowd that gave it away.
  const turning = candidates
    .filter((p) => !used.has(p) && p.via && p.via.length > 0)
    .sort((a, b) => score(a) - score(b))
    .slice(0, Math.round(limit * CORNERS))
  turning.forEach((p) => used.add(p))
  const remainder = candidates.filter((p) => !used.has(p)).sort((a, b) => score(a) - score(b))
  const selected = [...plaza, ...nearby, ...busy, ...turning, ...remainder].slice(
    0,
    Math.max(0, limit),
  )
  // What the crowd is *doing*, on top of where it walks. A stage is where a hailer stands and a
  // named shop frontage is where a vendor works, and a walker with a companion is a pair: three
  // things a Nairobi pavement actually shows, none of which needs a new route -- only a reason
  // to stand still or to walk two abreast.
  const stages = zone.pois
    .filter((poi) => poi.k === 'stage')
    .map((poi) => ({ x: poi.x / zone.q, z: poi.z / zone.q }))
  const businesses = zone.buildings
    .filter(
      (building) =>
        /m[- ]?pesa|kiosk|shop|market/i.test(building.n ?? '') && building.p.length >= 6,
    )
    .map((building) => {
      let x = 0
      let z = 0
      for (let i = 0; i < building.p.length; i += 2) {
        x += building.p[i] / zone.q
        z += building.p[i + 1] / zone.q
      }
      const count = building.p.length / 2
      return { x: x / count, z: z / count }
    })
  const social: WalkingPath[] = []
  let companionSeed = seed + 10000
  for (const path of selected) {
    const x = (path.ax + path.bx) / 2
    const z = (path.az + path.bz) / 2
    const nearStage = stages.some((stage) => Math.hypot(stage.x - x, stage.z - z) < 24)
    const nearBusiness = businesses.some((shop) => Math.hypot(shop.x - x, shop.z - z) < 24)
    const role: WalkingPath['role'] =
      nearStage && hash01(path.seed, 141) < 0.22
        ? 'hailer'
        : nearBusiness && hash01(path.seed, 142) < 0.28
          ? 'vendor'
          : hash01(path.seed, 143) < 0.08
            ? 'pair'
            : undefined
    const tagged = role ? { ...path, role } : path
    social.push(tagged)

    // A synchronized, parallel route turns some walkers into visible pairs while staying
    // inside the same clear sidewalk corridor and the existing pedestrian budget.
    if (role !== 'pair' || social.length >= limit || path.activity !== 'walk') continue
    const dx = path.bx - path.ax
    const dz = path.bz - path.az
    const length = Math.hypot(dx, dz) || 1
    const ox = (dz / length) * 0.72
    const oz = (-dx / length) * 0.72
    // The companion walks the same corners, a shoulder's width to one side. Copying the waypoints
    // rather than sharing them matters: two people who turn the same corner have to each have a
    // route of their own, or one of them walks the other's line and the pair drifts apart at the
    // turn -- or, if the offset line is not clear, straight through a wall.
    const partner: WalkingPath = {
      ...path,
      ax: path.ax + ox,
      az: path.az + oz,
      bx: path.bx + ox,
      bz: path.bz + oz,
      via: path.via?.map((corner) => ({ x: corner.x + ox, z: corner.z + oz })),
      seed: companionSeed++,
      role: 'pair',
    }
    if (routeClear(routePoints(partner), clear)) social.push(partner)
  }
  return social.slice(0, Math.max(0, limit))
}

/** Mapped stage points and named market areas used to bias the pavement crowd. */
export function crowdHotspots(zone: ZoneFile): { x: number; z: number }[] {
  const points = zone.pois
    .filter((p) => p.k === 'stage')
    .map((p) => ({ x: p.x / zone.q, z: p.z / zone.q }))
  for (const place of zone.places) {
    if (!/market/i.test(place.n) || place.p.length < 6) continue
    let x = 0,
      z = 0
    for (let i = 0; i < place.p.length; i += 2) {
      x += place.p[i] / zone.q
      z += place.p[i + 1] / zone.q
    }
    const n = place.p.length / 2
    points.push({ x: x / n, z: z / n })
  }
  return points
}

/**
 * Where a person is and what they are doing at `seconds`.
 *
 * Walkers and joggers pace along their route -- which is a chain of corners, not a line -- and
 * turn at its ends. People waiting, queueing or sitting stay where they were put: `x`/`z` are
 * constant and the *activity* is what changes over time, not the position. That is the whole
 * difference between a pavement full of people and a pavement full of pendulums.
 *
 * `speed` comes back with the position: how fast they are covering ground at that instant. A
 * route with corners is walked slower through the corner than down the straight, and the figure
 * has to know that or its feet will slide on the pavement.
 */
export function pedestrianPose(path: WalkingPath, seconds: number) {
  const activity = path.activity ?? 'walk'

  // Standing about: no travel at all. A waiting person faces the road they are waiting for.
  if (activity === 'wait' || activity === 'queue' || activity === 'sit') {
    const at = path.stand ?? { x: (path.ax + path.bx) / 2, z: (path.az + path.bz) / 2 }
    const dx = path.bx - path.ax
    const dz = path.bz - path.az
    return { x: at.x, z: at.z, yaw: Math.atan2(-dx, -dz), walking: false, speed: 0 }
  }

  // A hailer and a vendor are not travelling at all: they stand at their stage or their frontage
  // and do something with their arms. `speed` is zero because there is no ground going past.
  if (path.role === 'hailer' || path.role === 'vendor')
    return {
      x: (path.ax + path.bx) / 2,
      z: (path.az + path.bz) / 2,
      yaw: Math.atan2(-(path.bx - path.ax), -(path.bz - path.az)),
      walking: false,
      speed: 0,
    }

  const travel = path.length / path.speed
  const pause = path.pause ?? 0
  const period = 2 * (travel + pause)
  const time = (((path.phase * period + seconds) % period) + period) % period
  const forward = time < travel + pause
  const walking = time < travel || (time >= travel + pause && time < 2 * travel + pause)
  const u = Math.max(0, Math.min(1, forward ? time / travel : (time - travel - pause) / travel))

  // The route, written out in the direction it is being walked this time -- which is why the
  // facing needs no special case for the return leg, and why a route with no corners lands on
  // exactly the arithmetic it always used. It goes into a module scratch buffer rather than
  // into fresh arrays, because this runs for every person in the city every frame, and the
  // garbage that would otherwise be made is the kind of cost that shows up as a stutter.
  const via = path.via
  const steps = via ? via.length : 0
  const count = steps + 2
  for (let i = 0; i < count; i++) {
    const k = forward ? i : count - 1 - i
    TRACK[i * 2] = k === 0 ? path.ax : k === count - 1 ? path.bx : via![k - 1].x
    TRACK[i * 2 + 1] = k === 0 ? path.az : k === count - 1 ? path.bz : via![k - 1].z
  }
  let total = 0
  CUM[0] = 0
  for (let i = 0; i < count - 1; i++) {
    total += Math.hypot(
      TRACK[(i + 1) * 2] - TRACK[i * 2],
      TRACK[(i + 1) * 2 + 1] - TRACK[i * 2 + 1],
    )
    CUM[i + 1] = total
  }

  // Which leg of the route, and how far along it.
  let index = 0
  while (index < count - 2 && u * total > CUM[index + 1]) index++
  const from = CUM[index],
    to = CUM[index + 1]
  const local = to > from ? Math.max(0, Math.min(1, (u * total - from) / (to - from))) : 1

  // Ease into a corner and out of it. A route without corners is walked at a constant pace,
  // exactly as it always was: this is a turn, not a way of life.
  const bend = count > 2 ? turnEase(count, index) : 0
  const eased = local - (bend / TAU) * Math.sin(local * TAU)
  const ax = TRACK[index * 2],
    az = TRACK[index * 2 + 1]
  const bx = TRACK[(index + 1) * 2],
    bz = TRACK[(index + 1) * 2 + 1]
  const heading = count > 2 ? walkHeading(count, index, local) : legVector(index, index + 1)
  return {
    x: ax + (bx - ax) * eased,
    z: az + (bz - az) * eased,
    yaw: Math.atan2(-heading.x, -heading.z),
    walking,
    // The rate the eased position changes at: how fast the ground is going past, which is what
    // the figure's stride has to be driven by or its feet will slide.
    speed: path.speed * (1 - bend * Math.cos(local * TAU)),
  }
}

/**
 * TRACK holds the route and CUM its cumulative lengths, per call and not per walker: a route is
 * two ends plus at most MAX_CORNERS corners, so eight points is four times what the corner search
 * can produce, and this runs without allocating for every person in the city every frame.
 */
const TRACK = new Float64Array(16)
const CUM = new Float64Array(8)

/**
 * How sharply the leg at `index` is bracketed by corners, 0 for a straight line.
 *
 * Scaled by the angle, because easing is about turns: a walker striding down an avenue that
 * bends five degrees over its whole length has no reason to slow down, and one coming up to a
 * crossroads has every reason.
 */
function turnEase(count: number, index: number): number {
  let straight = 1
  if (index > 0) straight = Math.min(straight, bendAt(count, index - 1, index))
  if (index < count - 2) straight = Math.min(straight, bendAt(count, index, index + 1))
  return TURN * (1 - straight)
}

/** How straight two consecutive legs of TRACK are: 1 for a line, 0 for a right angle or worse. */
function bendAt(count: number, a: number, b: number): number {
  const l1 = legVector(a, b)
  const l2 = legVector(b, Math.min(count - 1, b + 1))
  return Math.max(0, l1.x * l2.x + l1.z * l2.z)
}

/** The direction from corner `i` to corner `j` of the route currently in TRACK. */
function legVector(i: number, j: number): { x: number; z: number } {
  const dx = TRACK[j * 2] - TRACK[i * 2]
  const dz = TRACK[j * 2 + 1] - TRACK[i * 2 + 1]
  const length = Math.hypot(dx, dz) || 1
  return { x: dx / length, z: dz / length }
}

/**
 * Which way the walker is facing partway along a leg.
 *
 * Half of the previous leg's direction at the corner they have just left, half of the next
 * one's at the corner they are coming to, and purely their own in between. Neither weight is
 * ever the whole answer on its own, so the heading stays continuous through a turn: the facing
 * at the end of one leg is the bisector, and the facing at the start of the next leg is the
 * same bisector arrived at from the other side. A person who pivots in a single frame is the
 * tell that there is nobody inside the model.
 */
function walkHeading(count: number, index: number, local: number): { x: number; z: number } {
  const here = legVector(index, index + 1)
  let x = here.x,
    z = here.z
  if (index > 0) {
    const back = legVector(index - 1, index)
    const weight = 0.5 * Math.max(0, 1 - local * 2)
    x += (back.x - here.x) * weight
    z += (back.z - here.z) * weight
  }
  if (index < count - 2) {
    const on = legVector(index + 1, index + 2)
    const weight = 0.5 * Math.max(0, local * 2 - 1)
    x += (on.x - here.x) * weight
    z += (on.z - here.z) * weight
  }
  const length = Math.hypot(x, z) || 1
  return { x: x / length, z: z / length }
}

/**
 * People at the matatu stages: some standing, some sitting on the kerb, a loose queue.
 *
 * Stages are where a Nairobi pavement is busiest and where people are most obviously
 * *doing nothing*: waiting is the activity, not walking in circles. Each stage gets a
 * handful, placed on the pavement side of the road rather than in the carriageway.
 */
export function planStageWaiters(
  zone: ZoneFile,
  index: ZoneIndex,
  trees: Float32Array,
  limit = 90,
): WalkingPath[] {
  const trunks = new SpatialGrid<[number, number, number]>(20)
  for (let i = 0; i < trees.length; i += TREE_STRIDE) {
    const x = trees[i],
      z = trees[i + 1],
      r = trunkRadius(trees[i + 2]) + 0.5
    trunks.insert([x, z, r], x - r, z - r, x + r, z + r)
  }
  const clear = pavementClear(index, trunks)
  const out: WalkingPath[] = []
  let seed = 500_000
  for (const poi of zone.pois) {
    if (poi.k !== 'stage') continue
    const x = poi.x / zone.q
    const z = poi.z / zone.q
    // Six per stage: two sitting, the rest standing or queueing, spread along the kerb.
    // A stage marker sits in the carriageway, so most points on a small ring around it are
    // rejected; try enough of them to fill the pavement without standing anyone in a road.
    let placed = 0
    for (let n = 0; n < 16 && placed < 6 && out.length < limit; n++) {
      const id = seed++
      const angle = (n / 16) * Math.PI * 2 + hash01(id, 3) * 0.4
      const radius = 1.4 + (n % 4) * 1.5 + hash01(id, 4) * 1.2
      const px = x + Math.cos(angle) * radius
      const pz = z + Math.sin(angle) * radius
      if (!clear(px, pz)) continue
      // Face the road *from where the person is standing*: a person waiting for a matatu
      // looks at the carriageway, not at the pavement. Measuring from the stage marker
      // instead puts people on a corner facing the wrong street; the first version did
      // exactly that and one in three ended up with their back to the road.
      const kerb = nearestCarriageway(index, px, pz)
      if (!kerb) continue
      const fx = kerb.x - px
      const fz = kerb.z - pz
      const length = Math.hypot(fx, fz) || 1
      const ux = fx / length,
        uz = fz / length
      const roll = hash01(id, 5)
      const activity: Activity = roll < 0.18 ? 'sit' : roll < 0.45 ? 'queue' : 'wait'
      out.push({
        activity,
        ax: px - ux * 0.5,
        az: pz - uz * 0.5,
        bx: px + ux * 0.5,
        bz: pz + uz * 0.5,
        length: 1,
        speed: 0,
        phase: hash01(id, 7),
        seed: id,
        stand: { x: px, z: pz },
      })
      placed++
    }
  }
  return out
}
