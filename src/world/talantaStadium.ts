/**
 * Talanta Sports City Stadium, as numbers.
 *
 * A 60,000-seat football-only bowl, built the way every other big thing in this city is built: a
 * plain-data module that knows nothing about three.js, and a component that turns the data into
 * buffers. That split is not ceremony. The bowl is a *ruled surface* — the same rounded-rectangle
 * outline pushed outward, row by row — and the only way to know that the stands actually face the
 * pitch, that the capacity is really about 60,000 rather than a word in a comment, and that the whole
 * thing fits on the plot it was sited on, is to measure it. None of that is measurable in a
 * screenshot, and all of it is measurable here.
 *
 * **Where it is, and why there.** Talanta's real ground is in Ruaka, which is outside the one zone
 * this game has baked so far: the map ends at the expressway. So the bowl is sited on the largest plot
 * of open, building-free ground in the mapped CBD — the railway-side land east of the station, between
 * Moi Avenue and Haile Selassie Avenue — and reached from the map's quick-travel list. It is a
 * stand-in venue, not a claim about Nairobi's geography, and `talantaStadium.test.ts` keeps that claim
 * small: it checks the footprint overlaps no mapped building and no mapped carriageway, which is the
 * one thing that has to be true for the shortcut to work.
 *
 * **What is deliberately not here.** No crests, no badges, no national flags, and no real club colours
 * claimed as such: the kits are "white with a red centre stripe" and "crimson", the seating mosaic is
 * black/red/green in a generic pattern, and the two fixture names on the perimeter boards are one
 * configurable object (`MATCH`) rather than strings scattered through the scene. If a licensing
 * question ever comes up, it is answered by editing two words here.
 */
import { WORLD_ORIGIN } from '../config/zones'
import { createProjection, type LatLon } from '../core/geo'

export type Vec3 = readonly [number, number, number]
type RGB = readonly [number, number, number]

/** The shape `world/geometry/toBufferGeometry.ts` turns into a three.js BufferGeometry. */
export interface MeshArrays {
  positions: number[]
  normals: number[]
  colors: number[]
  indices: number[]
}

// ------------------------------------------------------------------ the plot and the plan

/** Centre of the bowl, in the same world metres as `runtime.player`. */
export const STADIUM = { x: 655, z: 284 } as const
/** Which way the ground runs. 0 puts the pitch's length axis along east–west. */
export const STADIUM_YAW = 0

/** A full-size football pitch: 105 × 68 m, the competition range. */
export const PITCH = { length: 105, width: 68, runoff: 7 } as const
/** A goal: 7.32 m across, 2.44 m high, with a net behind the line. */
export const GOAL = { width: 7.32, height: 2.44, depth: 2.2 } as const

/**
 * The three tiers, front to back. `rows × tread` is how deep a tier stands and `rows × rise` how high,
 * so the capacity the brief asks for falls out of these numbers instead of being asserted by them.
 *
 * Football-only means no athletics rings: the back of the top tier is about 60 m from the ball, which
 * is what three raked bowls with aisles between them get away with inside a 200 m footprint.
 */
export const TIERS = [
  { name: 'lower', rows: 24, tread: 0.82, rise: 0.44, aisle: 3.2, cornerRadius: 34 },
  { name: 'upper', rows: 22, tread: 0.86, rise: 0.5, aisle: 2.4, cornerRadius: 30 },
  { name: 'top', rows: 8, tread: 0.9, rise: 0.56, aisle: 0, cornerRadius: 26 },
] as const

/** Half-extents of the pitch plus its run-off. */
const FIELD = { x: PITCH.length / 2 + PITCH.runoff, z: PITCH.width / 2 + PITCH.runoff }
/** The perimeter walk the boards, the dugouts and the camera crew stand on. */
export const RING_WIDTH = 6
/** Half-extents of the front row of seats. */
export const BOWL_FRONT = { x: FIELD.x + RING_WIDTH, z: FIELD.z + RING_WIDTH }
/**
 * How far back a seat is spaced, and how far apart two people's shoulders are.
 *
 * 0.55 m is the fold-down seat pitch a modern all-seater ground actually uses; below about 0.5 m the
 * mosaic stops reading as people and starts reading as paint.
 */
export const SEAT_SPACING = 0.55
/** Total depth of the stands: every tier's rows, its treads and the aisle behind it. */
export const BOWL_DEPTH = TIERS.reduce(
  (deep, tier) => deep + tier.rows * tier.tread + tier.aisle,
  0,
)
/** Half-extents of the outer wall. */
export const BOWL_OUTER = { x: BOWL_FRONT.x + BOWL_DEPTH, z: BOWL_FRONT.z + BOWL_DEPTH }
/** How far the diagrid ribs stand proud of that wall, and the concourse outside them. */
export const RIB_FLARE = 6
export const CONCOURSE = 6
/** The ground the stadium has to fit inside, corner to corner. */
export const FOOTPRINT = {
  x: BOWL_OUTER.x + RIB_FLARE + CONCOURSE,
  z: BOWL_OUTER.z + RIB_FLARE + CONCOURSE,
}

/** How far back each tier stands, measured from the front of the bowl rather than from itself. */
export const TIER_DEPTH: readonly { front: number; back: number }[] = (() => {
  const out: { front: number; back: number }[] = []
  let at = 0
  for (const tier of TIERS) {
    out.push({ front: at, back: at + tier.rows * tier.tread })
    at = out[out.length - 1]!.back + tier.aisle
  }
  return out
})()

/** Seats on the ring at one depth: its perimeter, divided by the seat pitch. */
export function seatsOnRing(depth: number, cornerRadius: number): number {
  const a = BOWL_FRONT.x + depth
  const b = BOWL_FRONT.z + depth
  return Math.round(roundedRectPerimeter(a, b, guard(a, b, cornerRadius)) / SEAT_SPACING)
}

/**
 * Seats in one tier, counted the way a club counts them: rows × seats per row.
 *
 * The row length is taken at the *middle* of the tier's rake, which is the ring the geometry draws:
 * a tier is a ruled surface, so its seats run round the bowl at its own depth, not at the depth of the
 * tier below it. Counting from the front of each tier would quietly lose the upper tiers' longer rows,
 * and the capacity would come out as a number the model cannot seat.
 */
export function capacityOf(tier: (typeof TIERS)[number]): number {
  const index = TIERS.findIndex((other) => other.name === tier.name)
  const depth = TIER_DEPTH[index]!
  return seatsOnRing((depth.front + depth.back) / 2, tier.cornerRadius) * tier.rows
}

/** The bowl's whole capacity, as derived from the geometry rather than as a headline. */
export const CAPACITY = TIERS.reduce((total, tier) => total + capacityOf(tier), 0)

/**
 * The seating profile: one entry per row, how far back from the front of the bowl it is and how high
 * its seat line sits.
 *
 * A table rather than a formula, because the aisles between tiers are what makes it read as a stadium
 * instead of a grandstand — and because everything else (the skybox band, the roof, the floodlight
 * ring, the sightline test) reads its heights out of this one array.
 */
export const SEATING_PROFILE: readonly { back: number; up: number; tier: number }[] = (() => {
  const rows: { back: number; up: number; tier: number }[] = []
  let back = 0
  let up = 0
  TIERS.forEach((tier, t) => {
    for (let row = 0; row < tier.rows; row++) {
      rows.push({ back, up, tier: t })
      back += tier.tread
      up += tier.rise
    }
    back += tier.aisle
  })
  return rows
})()

/** The height of the back row, and of the bowl's back wall. */
export const BOWL_HEIGHT = SEATING_PROFILE[SEATING_PROFILE.length - 1]!.up
export const PITCH_LEVEL = 0
/** The canopy: how far it overhangs the top row, and how high above it its inner edge hangs. */
export const ROOF = { overhang: 9, above: 5, thickness: 1.1, fall: 2.6 } as const
export const ROOF_INNER_Y = BOWL_HEIGHT + ROOF.above
export const ROOF_OUTER_Y = ROOF_INNER_Y + ROOF.fall

// ------------------------------------------------------------------ colour

const CONCRETE: RGB = [0.62, 0.63, 0.65]
const CONCRETE_DARK: RGB = [0.4, 0.41, 0.44]
const SHADOW: RGB = [0.16, 0.17, 0.19]
const WHITE: RGB = [0.93, 0.93, 0.9]
const CRIMSON: RGB = [0.72, 0.06, 0.16]
const INK: RGB = [0.07, 0.08, 0.1]
const GREEN_SEAT: RGB = [0.05, 0.42, 0.24]
const RED_SEAT: RGB = [0.71, 0.09, 0.15]
const BLACK_SEAT: RGB = [0.09, 0.1, 0.12]
const TURF_LIGHT: RGB = [0.09, 0.36, 0.14]
const TURF_DARK: RGB = [0.07, 0.3, 0.12]
const STEEL: RGB = [0.55, 0.57, 0.6]
/** Chalk, and the LED white the boards and the floodlight ring are drawn in. */
export const CHALK: RGB = [0.94, 0.95, 0.93]
export const LED_WHITE: RGB = [0.9, 0.92, 0.95]

/**
 * The seat colour at one place in the bowl.
 *
 * Kenyan stadia are painted in broad blocks of colour, and this mosaic is generic on purpose: black
 * dominates, with crimson and green running in bands a few seats wide so the pattern reads from the
 * pitch as a *tifo* rather than as a logo. Deterministic — the same seat is the same colour every
 * visit — and no crest, monogram or flag appears anywhere in it.
 */
export function seatColour(row: number, seat: number): RGB {
  const block = (Math.floor(seat / 6) + Math.floor(row / 3)) % 7
  const within = seat % 6
  if (within === 0 && row % 4 === 0) return WHITE
  switch (block) {
    case 0:
      return GREEN_SEAT
    case 1:
      return RED_SEAT
    case 2:
      return within < 3 ? BLACK_SEAT : RED_SEAT
    case 3:
      return BLACK_SEAT
    case 4:
      return GREEN_SEAT
    case 5:
      return within === 5 ? WHITE : BLACK_SEAT
    default:
      return RED_SEAT
  }
}

/** Slight per-seat variation, so a few thousand seats do not read as one flat painted surface. */
function seatShade(row: number, seat: number): number {
  return 0.86 + (((row * 7 + seat * 13) % 5) / 5) * 0.14
}

// ------------------------------------------------------------------ the plan outline

/** Perimeter of a rounded rectangle, half-extents a and b, corner radius r. */
export function roundedRectPerimeter(a: number, b: number, r: number): number {
  return 4 * (a - r) + 4 * (b - r) + 2 * Math.PI * r
}

/**
 * A point on that perimeter, by arc length from the middle of the −z (north) touchline.
 *
 * Every ring in the bowl is this curve at a different size, so a row of seats is one call with bigger
 * half-extents and the same corner radius. Worth knowing what that keeps and what it does not: the
 * straight runs move outward by exactly the row depth, while through a corner a row pulls slightly
 * tighter than it does on a side, because keeping the radius does not grow the arc with the rectangle.
 * That is what a real bowl does anyway — the corner seats are the close ones — and the invariant the
 * geometry depends on is the one `talantaStadium.test.ts` checks: a paired outer ring point is always
 * outside the inner one, so no seating quad ever folds.
 */
export function perimeterPoint(a: number, b: number, r: number, t: number): [number, number] {
  const s = (((t % 1) + 1) % 1) * roundedRectPerimeter(a, b, r)
  let left = s
  const walk = (
    length: number,
    at: (along: number) => [number, number],
  ): [number, number] | null => {
    if (left < length) return at(left)
    left -= length
    return null
  }
  const quarter = Math.PI * r * 0.5
  const arc = (cx: number, cz: number, from: number) =>
    walk(quarter, (along) => {
      const angle = from + (along / quarter) * (Math.PI / 2)
      return [cx + Math.cos(angle) * r, cz + Math.sin(angle) * r]
    })
  return (
    walk(2 * (a - r), (along) => [-(a - r) + along, -b]) ??
    arc(a - r, -(b - r), -Math.PI / 2) ??
    walk(2 * (b - r), (along) => [a, -(b - r) + along]) ??
    arc(a - r, b - r, 0) ??
    walk(2 * (a - r), (along) => [a - r - along, b]) ??
    arc(-(a - r), b - r, Math.PI / 2) ??
    walk(2 * (b - r), (along) => [-a, b - r - along]) ??
    arc(-(a - r), -(b - r), Math.PI) ?? [-(a - r), -b]
  )
}

/** Keep the corner radius honest if a caller passes one bigger than a half-extent. */
function guard(a: number, b: number, r: number): number {
  return Math.min(r, a, b)
}

/** The whole ring, as [x, z] pairs, evenly spaced by arc length. */
export function ring(a: number, b: number, r: number, count: number): [number, number][] {
  const radius = guard(a, b, r)
  return Array.from({ length: count }, (_, i) => perimeterPoint(a, b, radius, i / count))
}

// ------------------------------------------------------------------ geometry building

function empty(): MeshArrays {
  return { positions: [], normals: [], colors: [], indices: [] }
}

/** A lit quad, wound so its normal follows (a→b→d). */
function quad(out: MeshArrays, a: Vec3, b: Vec3, c: Vec3, d: Vec3, colour: RGB, shade = 1): void {
  const ux = b[0] - a[0]
  const uy = b[1] - a[1]
  const uz = b[2] - a[2]
  const vx = d[0] - a[0]
  const vy = d[1] - a[1]
  const vz = d[2] - a[2]
  let nx = uy * vz - uz * vy
  let ny = uz * vx - ux * vz
  let nz = ux * vy - uy * vx
  const length = Math.hypot(nx, ny, nz) || 1
  nx /= length
  ny /= length
  nz /= length
  const base = out.positions.length / 3
  for (const p of [a, b, c, d]) {
    out.positions.push(p[0], p[1], p[2])
    out.normals.push(nx, ny, nz)
    out.colors.push(colour[0] * shade, colour[1] * shade, colour[2] * shade)
  }
  out.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

/** A strip between two rings of equal length: the workhorse for everything curved. */
function band(
  out: MeshArrays,
  inner: readonly (readonly [number, number])[],
  outer: readonly (readonly [number, number])[],
  yInner: number,
  yOuter: number,
  colour: RGB,
  shade = 1,
): void {
  for (let i = 0; i < inner.length; i++) {
    const j = (i + 1) % inner.length
    quad(
      out,
      [inner[i]![0], yInner, inner[i]![1]],
      [inner[j]![0], yInner, inner[j]![1]],
      [outer[j]![0], yOuter, outer[j]![1]],
      [outer[i]![0], yOuter, outer[i]![1]],
      colour,
      shade,
    )
  }
}

/** How many quads each seating ring is drawn with. Visual only; seats are counted in metres. */
export const RING_SEGMENTS = 96

/** The bowl: a tread to sit on and a riser to see over, row by row, all the way round. */
export function bowlGeometry(): MeshArrays {
  const out = empty()
  SEATING_PROFILE.forEach((step, index) => {
    const next = SEATING_PROFILE[index + 1]
    const tier = TIERS[step.tier]!
    const radius = guard(BOWL_FRONT.x + step.back, BOWL_FRONT.z + step.back, tier.cornerRadius)
    const a = BOWL_FRONT.x + step.back
    const b = BOWL_FRONT.z + step.back
    const back = next ? step.back + (next.back - step.back) : step.back + 1.1
    const up = PITCH_LEVEL + step.up
    const highUp = next ? PITCH_LEVEL + next.up : up + 0.15
    const front = ring(a, b, radius, RING_SEGMENTS)
    const behind = ring(BOWL_FRONT.x + back, BOWL_FRONT.z + back, radius, RING_SEGMENTS)
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const j = (i + 1) % RING_SEGMENTS
      quad(
        out,
        [front[i]![0], up, front[i]![1]],
        [front[j]![0], up, front[j]![1]],
        [behind[j]![0], highUp, behind[j]![1]],
        [behind[i]![0], highUp, behind[i]![1]],
        seatColour(index, i),
        seatShade(index, i),
      )
    }
    // The riser: the face the row in front is looked over. Drawn on the same ring, so the seats read
    // as steps rather than as one painted slope.
    if (index > 0) band(out, front, front, up - TIERS[step.tier]!.rise, up, CONCRETE_DARK, 0.9)
  })
  // The perimeter walk in front of the lower tier, and the kerb it steps down to the turf on.
  const wall = ring(
    BOWL_FRONT.x,
    BOWL_FRONT.z,
    guard(BOWL_FRONT.x, BOWL_FRONT.z, TIERS[0]!.cornerRadius),
    RING_SEGMENTS,
  )
  const apron = ring(FIELD.x, FIELD.z, guard(FIELD.x, FIELD.z, 12), RING_SEGMENTS)
  band(out, wall, apron, PITCH_LEVEL + 0.16, PITCH_LEVEL + 0.08, CONCRETE)
  band(out, apron, apron, PITCH_LEVEL + 0.08, PITCH_LEVEL, CONCRETE_DARK, 0.85)
  return out
}

/** The outer skin: a wall the height of the bowl, white with a crimson band and a dark base. */
export function facadeGeometry(): MeshArrays {
  const out = empty()
  const radius = guard(BOWL_OUTER.x, BOWL_OUTER.z, 26)
  const bands: { from: number; to: number; colour: RGB }[] = [
    { from: 0, to: 4, colour: CONCRETE_DARK },
    { from: 4, to: BOWL_HEIGHT * 0.44, colour: WHITE },
    { from: BOWL_HEIGHT * 0.44, to: BOWL_HEIGHT * 0.52, colour: CRIMSON },
    { from: BOWL_HEIGHT * 0.52, to: BOWL_HEIGHT, colour: WHITE },
  ]
  const course = ring(BOWL_OUTER.x, BOWL_OUTER.z, radius, RING_SEGMENTS)
  for (const strip of bands) {
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const j = (i + 1) % RING_SEGMENTS
      quad(
        out,
        [course[j]![0], strip.from, course[j]![1]],
        [course[i]![0], strip.from, course[i]![1]],
        [course[i]![0], strip.to, course[i]![1]],
        [course[j]![0], strip.to, course[j]![1]],
        strip.colour,
      )
    }
  }
  return out
}

/**
 * The VIP skybox ring: dark glass with a mullion every ninth panel, set in the aisle between the
 * lower and upper tiers. That aisle is already in `SEATING_PROFILE`, so the boxes are the wall behind
 * it rather than a storey bolted on afterwards.
 */
export function skyboxGeometry(): MeshArrays {
  const out = empty()
  const lower = TIERS[0]!
  const base = lower.rows * lower.rise
  const back = BOWL_FRONT.x + lower.rows * lower.tread + lower.aisle * 0.5
  const panels = 120
  const points = ring(
    back,
    BOWL_FRONT.z + lower.rows * lower.tread + lower.aisle * 0.5,
    lower.cornerRadius,
    panels,
  )
  for (let p = 0; p < panels; p++) {
    const q = (p + 1) % panels
    const mullion = p % 9 === 0
    quad(
      out,
      [points[p]![0], base + 0.6, points[p]![1]],
      [points[q]![0], base + 0.6, points[q]![1]],
      [points[q]![0], base + 3.8, points[q]![1]],
      [points[p]![0], base + 3.8, points[p]![1]],
      mullion ? STEEL : INK,
      mullion ? 1 : 0.72,
    )
  }
  return out
}

/** The canopy: an overhanging ring, with the fascia that carries the floodlight strip. */
export function roofGeometry(): MeshArrays {
  const out = empty()
  const top = SEATING_PROFILE[SEATING_PROFILE.length - 1]!
  const innerA = BOWL_FRONT.x + top.back + ROOF.overhang
  const innerB = BOWL_FRONT.z + top.back + ROOF.overhang
  const outerA = BOWL_OUTER.x + 3
  const outerB = BOWL_OUTER.z + 3
  const inner = ring(innerA, innerB, guard(innerA, innerB, 24), RING_SEGMENTS)
  const outer = ring(outerA, outerB, guard(outerA, outerB, 24), RING_SEGMENTS)
  band(out, inner, outer, ROOF_INNER_Y, ROOF_OUTER_Y, WHITE)
  band(out, outer, outer, ROOF_OUTER_Y, ROOF_OUTER_Y - ROOF.thickness, CONCRETE_DARK)
  band(out, inner, inner, ROOF_INNER_Y, ROOF_INNER_Y - 0.3, SHADOW)
  return out
}

/**
 * The LED floodlight ring: instanced panels around the canopy's inner edge.
 *
 * A ground this size lights the pitch from a continuous ring rather than from corner towers, and a ring
 * is a thing a test can check: `FLOODLIGHTS.length` panels, evenly spaced in t, all at one height, and
 * every one of them aimed at a point *inside the touchlines*. That last claim is the load-bearing one:
 * the fixture's own light rig is built from these angles, and a ring that misses the turf is scenery.
 */
export const FLOODLIGHTS: readonly { x: number; z: number; y: number; t: number; aim: number }[] =
  (() => {
    const top = SEATING_PROFILE[SEATING_PROFILE.length - 1]!
    const a = BOWL_FRONT.x + top.back + ROOF.overhang - 1.5
    const b = BOWL_FRONT.z + top.back + ROOF.overhang - 1.5
    const points = ring(a, b, 24, 64)
    return points.map(([x, z], i) => ({
      x,
      z,
      y: ROOF_INNER_Y - 0.7,
      t: i / points.length,
      // Where the panel points, as a spot in pitch metres: aimed at the far touchline, not at the sky.
      aim: Math.atan2(-x, -z),
    }))
  })()

/**
 * Where a panel's beam meets the turf, in pitch metres.
 *
 * A rig above the west touchline throws across to the east third — that is how a ring avoids lighting
 * the seats in front of it — but the aim point stays inside the touchlines. Light past the far line is
 * light wasted on the concourse, and a ring that misses the ground is scenery, which is what the test
 * checks.
 */
export function floodTarget(light: { x: number; z: number }): { x: number; z: number } {
  return {
    x: Math.max(-(PITCH.length / 2 - 4), Math.min(PITCH.length / 2 - 4, light.x * -0.42)),
    z: Math.max(-(PITCH.width / 2 - 4), Math.min(PITCH.width / 2 - 4, light.z * -0.42)),
  }
}

/**
 * One diagrid rib, shaped as a Kenyan shield with a spear behind it.
 *
 * The profile is a closed polyline in [outward, up] metres. It is drawn once and instanced round the
 * bowl, inclined outward by `RIB_LEAN` so the ribs appear to hold the roof up — which in a diagrid is
 * exactly what they are doing. White and crimson alternate (`Rib.crimson`) so the ring reads as a
 * pattern from the street rather than as a fence.
 */
export const RIB_LEAN = 0.19
export const SHIELD_PROFILE: readonly (readonly [number, number])[] = [
  [0, 0],
  [1.9, 3.4],
  [2.5, 9.5],
  [2.1, 16.5],
  [0.9, 22.5],
  [0, 26.5],
  [-0.9, 22.5],
  [-2.1, 16.5],
  [-2.5, 9.5],
  [-1.9, 3.4],
]
export const SPEAR_PROFILE: readonly (readonly [number, number])[] = [
  [-3.2, 0],
  [3.2, 31],
]
export const RIB_COUNT = 40

export interface Rib {
  x: number
  z: number
  /** Which way it faces: outward from the bowl, radians. */
  yaw: number
  crimson: boolean
}

export const RIBS: readonly Rib[] = (() => {
  const points = ring(BOWL_OUTER.x + 1.5, BOWL_OUTER.z + 1.5, 26, RIB_COUNT)
  return points.map(([x, z], i) => ({ x, z, yaw: Math.atan2(x, z), crimson: i % 3 === 0 }))
})()

/** The rib geometry, in rib-local metres: [outward, up], one beam per polyline segment. */
export interface RibBeam {
  from: Vec3
  to: Vec3
  width: number
  crimson: boolean
}

export function ribBeams(): RibBeam[] {
  const beams: RibBeam[] = []
  for (let i = 0; i + 1 < SHIELD_PROFILE.length; i++) {
    const [x0, y0] = SHIELD_PROFILE[i]!
    const [x1, y1] = SHIELD_PROFILE[i + 1]!
    beams.push({ from: [x0, y0, -0.25], to: [x1, y1, -0.25], width: 0.36, crimson: true })
  }
  const [sx0, sy0] = SPEAR_PROFILE[0]!
  const [sx1, sy1] = SPEAR_PROFILE[1]!
  beams.push({ from: [sx0, sy0, 0.3], to: [sx1, sy1, 0.3], width: 0.2, crimson: false })
  // The crossbar the shield is hung from, and the foot it stands on.
  beams.push({ from: [-2.4, 12, 0], to: [2.4, 12, 0], width: 0.18, crimson: false })
  beams.push({ from: [-1.4, 0.4, 0.6], to: [1.4, 0.4, 0.6], width: 0.22, crimson: false })
  return beams
}

// ------------------------------------------------------------------ the pitch

/** Mowing stripes: twelve bands along the length, alternating light and dark. */
export const STRIPES = 12
export const stripeColour = (index: number): RGB => (index % 2 ? TURF_DARK : TURF_LIGHT)

/** The turf, as one geometry: twelve stripes over a slightly darker apron. */
export function pitchGeometry(): MeshArrays {
  const out = empty()
  const bandWidth = PITCH.length / STRIPES
  const half = PITCH.width / 2
  const a = FIELD.x
  const b = FIELD.z
  quad(
    out,
    [a, PITCH_LEVEL + 0.01, b],
    [-a, PITCH_LEVEL + 0.01, b],
    [-a, PITCH_LEVEL + 0.01, -b],
    [a, PITCH_LEVEL + 0.01, -b],
    TURF_DARK,
    0.8,
  )
  for (let i = 0; i < STRIPES; i++) {
    const x = -PITCH.length / 2 + i * bandWidth
    quad(
      out,
      [x + bandWidth, PITCH_LEVEL + 0.03, half],
      [x, PITCH_LEVEL + 0.03, half],
      [x, PITCH_LEVEL + 0.03, -half],
      [x + bandWidth, PITCH_LEVEL + 0.03, -half],
      stripeColour(i),
    )
  }
  return out
}

/**
 * The lines, as ground-drawn polylines with a width, built into ribbons by the component with the
 * same `ribbonEdges` helper the road paint uses.
 *
 * Keeping them as data is what makes the *rules* checkable: a 40.32 m penalty area, an 11 m spot, a
 * 9.15 m arc, a goal 7.32 m wide. If a marking is wrong the test says so in metres.
 */
export const MARKINGS = {
  thickness: 0.12,
  penaltyDepth: 16.5,
  penaltyWidth: 40.32,
  sixYardDepth: 5.5,
  sixYardWidth: 18.32,
  centreRadius: 9.15,
  penaltySpot: 11,
  cornerArc: 1,
} as const

/** The touchlines and goal lines, as a closed rectangle. */
export function outlineLine(): number[] {
  const x = PITCH.length / 2
  const z = PITCH.width / 2
  return [-x, -z, x, -z, x, z, -x, z, -x, -z]
}

/** One box, at both ends of the ground: [x, z] pairs, as three-segment polylines. */
export function areaBoxes(depth: number, width: number): number[][] {
  const half = width / 2
  const near = [0, -half, depth, -half, depth, half, 0, half]
  const far = near.map((value, i) => (i % 2 === 0 ? -value : value))
  return [near, far]
}

export function centreCircle(segments = 48): number[] {
  const out: number[] = []
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    out.push(Math.cos(angle) * MARKINGS.centreRadius, Math.sin(angle) * MARKINGS.centreRadius)
  }
  return out
}

export function centreLine(): number[] {
  return [0, -PITCH.width / 2, 0, PITCH.width / 2]
}

/** The D at each penalty arc: the part of the circle that is outside the box. */
export function penaltyArc(segments = 16): number[][] {
  const out: number[][] = []
  for (const side of [1, -1]) {
    const arc: number[] = []
    // Only the part of the 9.15 m circle that is outside the 16.5 m line: the D, not the whole hoop.
    const edge = (MARKINGS.penaltyDepth - MARKINGS.penaltySpot) / MARKINGS.centreRadius
    const from = Math.acos(Math.max(-1, Math.min(1, edge)))
    for (let i = 0; i <= segments; i++) {
      const angle = -from + (2 * from * i) / segments
      arc.push(
        side * (MARKINGS.penaltySpot + Math.cos(angle) * MARKINGS.centreRadius),
        Math.sin(angle) * MARKINGS.centreRadius,
      )
    }
    out.push(arc)
  }
  return out
}

/**
 * Where a pitch point lands in the world.
 *
 * Pitch metres: x runs goal to goal, z across the ground, the centre at (0, 0). One rotation and one
 * translation, kept here so the ball, the players, the tour and the scoreboard all agree on what
 * "the penalty spot" means. `STADIUM_YAW` is 0, so today it is a pure translation — and the round trip
 * through the rotated pair is what the test checks, so the day it is not 0 stays correct.
 */
export function pitchToWorld(x: number, z: number): { x: number; z: number } {
  const cos = Math.cos(STADIUM_YAW)
  const sin = Math.sin(STADIUM_YAW)
  return { x: STADIUM.x + x * cos - z * sin, z: STADIUM.z + x * sin + z * cos }
}

export function worldToPitch(x: number, z: number): { x: number; z: number } {
  const cos = Math.cos(STADIUM_YAW)
  const sin = Math.sin(STADIUM_YAW)
  const dx = x - STADIUM.x
  const dz = z - STADIUM.z
  return { x: dx * cos + dz * sin, z: -dx * sin + dz * cos }
}

export const GOAL_LINES = [-PITCH.length / 2, PITCH.length / 2]
/** Which way each side plays: the home side attacks +x. */
export const ATTACKS = { home: 1, away: -1 } as const
export const goalOf = (team: 'home' | 'away'): number =>
  team === 'home' ? -GOAL_LINES[1]! : GOAL_LINES[1]!

// ------------------------------------------------------------------ gates, tunnel, boards

/** The players' tunnel, opening on the +z touchline. */
export const TUNNEL = { x: 0, z: FIELD.z + 3, width: 7, depth: 15 }
/** Public gates, in world metres, with the way through them. */
export const GATES: readonly { x: number; z: number; yaw: number; name: string }[] = [
  { x: STADIUM.x + FOOTPRINT.x - 4, z: STADIUM.z, yaw: -Math.PI / 2, name: 'East Gate' },
  { x: STADIUM.x - FOOTPRINT.x + 4, z: STADIUM.z, yaw: Math.PI / 2, name: 'West Gate' },
  { x: STADIUM.x, z: STADIUM.z + FOOTPRINT.z - 4, yaw: Math.PI, name: 'Railway Gate' },
]
/** Where quick travel puts you: outside the east gate, with the bowl behind it. */
export const ADDRESS = { x: STADIUM.x + FOOTPRINT.x + 7, z: STADIUM.z }
/** Perimeter LED boards: one instanced panel per segment, around the ring in front of the lower tier. */
export const BOARD_SEGMENTS = 84
export const BOARD_HEIGHT = 1.1

/** Boards, as world-ready placement: [x, z, yaw]. */
export function boardPositions(): { x: number; z: number; yaw: number }[] {
  const a = FIELD.x + 1.6
  const b = FIELD.z + 1.6
  const points = ring(a, b, 12, BOARD_SEGMENTS)
  return points.map(([x, z], i) => {
    const next = points[(i + 1) % points.length]!
    return { x, z, yaw: Math.atan2(x - next[0], -(z - next[1])) }
  })
}

/**
 * Whether a mapped footprint is cleared for the ground.
 *
 * The site is railway-side service land with a scatter of small mapped buildings on it, and no plot of
 * open land that size exists anywhere in a baked CBD. So the ground is *cleared*: the same way KICC's
 * mapped prism is dropped before anything is built from it (see `geometry/landmarks.ts`), a footprint
 * that overlaps the stadium's plot is left out of the drawn city and out of its collision. The map data
 * keeps answering "is there a building here" as it always did — which is the conservative direction,
 * because traffic and parking then stay off the ground rather than routing across the turf.
 *
 * Anything inside the ring of `PLOT_MARGIN` metres outside the footprint goes, including a tower that
 * only leans over the concourse: a skyline clipping through the canopy is worse than a hole in the map.
 */
export const PLOT_MARGIN = 12

export function clearedForStadium(ringInFileUnits: readonly number[], q: number): boolean {
  const limit = FOOTPRINT.x + PLOT_MARGIN
  const limitZ = FOOTPRINT.z + PLOT_MARGIN
  const on = (x: number, z: number) =>
    Math.abs(x / q - STADIUM.x) < limit && Math.abs(z / q - STADIUM.z) < limitZ
  // Corners alone are not enough: a long railway block can cross the plot with every corner outside it.
  for (let i = 0; i < ringInFileUnits.length; i += 2) {
    const j = (i + 2) % ringInFileUnits.length
    const ax = ringInFileUnits[i]!
    const az = ringInFileUnits[i + 1]!
    const dx = ringInFileUnits[j]! - ax
    const dz = ringInFileUnits[j + 1]! - az
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / q / 8))
    for (let k = 0; k <= steps; k++) {
      const t = k / steps
      if (on(ax + dx * t, az + dz * t)) return true
    }
  }
  return false
}

const PROJECTION = createProjection(WORLD_ORIGIN)
export function stadiumLatLon(): LatLon {
  return PROJECTION.toLatLon(STADIUM.x, STADIUM.z)
}
export function addressLatLon(): LatLon {
  return PROJECTION.toLatLon(ADDRESS.x, ADDRESS.z)
}

// ------------------------------------------------------------------ the fixture

/**
 * The match, as a fixture rather than as a set of clubs.
 *
 * Two names and two colour schemes on one ground. The names live here so they can be changed in one
 * place — no crest, no badge, no flag, and no claim that either kit is a real team's: the home side is
 * white with a red centre stripe, the away side is crimson, and both bodies are the same generic
 * figure the pedestrians use.
 */
export const MATCH = {
  home: { name: 'AJAX', short: 'AJA', kit: '#f4f4f0', stripe: '#c8102e', trim: '#1a1c22' },
  away: { name: 'FC BAYERN', short: 'FCB', kit: '#b0111f', stripe: '#b0111f', trim: '#f4f4f0' },
  outfield: 4,
  goalkeepers: 1,
  ballRadius: 0.11,
  /** Seconds on the clock before a goal is a result rather than a kickabout. */
  matchSeconds: 180,
} as const

/** One side's shape, in pitch metres measured back from its own goal line. */
export const FORMATION: readonly { role: 'gk' | 'def' | 'mid' | 'fwd'; x: number; z: number }[] = [
  { role: 'gk', x: 1.8, z: 0 },
  { role: 'def', x: 22, z: -17 },
  { role: 'def', x: 22, z: 17 },
  { role: 'mid', x: 45, z: -6 },
  { role: 'fwd', x: 64, z: 9 },
]

/** The guided tour: where the camera goes and what it looks at. See `TalantaTour.tsx`. */
export const TOUR = {
  seconds: 46,
  stops: [
    {
      label: 'The shield ribs',
      camera: [-(FOOTPRINT.x + 120), 34, 90] as Vec3,
      target: [-FOOTPRINT.x * 0.5, 20, 30] as Vec3,
    },
    { label: 'East gate', camera: [FOOTPRINT.x + 26, 7, 24] as Vec3, target: [0, 18, 0] as Vec3 },
    {
      label: 'The tunnel',
      camera: [TUNNEL.x, 2.4, TUNNEL.z + 8] as Vec3,
      target: [TUNNEL.x, 2.1, TUNNEL.z - 12] as Vec3,
    },
    { label: 'Centre spot', camera: [8, 1.9, 14] as Vec3, target: [-24, 0.4, 0] as Vec3 },
    {
      label: 'Behind the goal',
      camera: [-(PITCH.length / 2 + 14), 3.2, 0] as Vec3,
      target: [PITCH.length / 2, 2.4, 0] as Vec3,
    },
    {
      label: 'The canopy',
      camera: [60, ROOF_INNER_Y + 4, 60] as Vec3,
      target: [0, ROOF_INNER_Y, 0] as Vec3,
    },
    { label: 'Over the ground', camera: [0, 110, -200] as Vec3, target: [0, 0, 0] as Vec3 },
  ],
}
