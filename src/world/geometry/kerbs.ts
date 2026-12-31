/**
 * Kerb stones you can see, and drive over.
 *
 * Everything else on the ground is paint: `Ground.tsx` draws one flat decal mesh over the
 * earth, and the kerb in it is a pale line 0.3 m wide — the map-maker's trick for making kerbs
 * break at junctions, since each street's tarmac paints over its neighbour's stone. It reads
 * from above. From the kerb's own height, which is a pedestrian's eye level and the level a
 * wheel works at, a line of paint is a sheet of paper: the sidewalk does not step up out of the
 * street at all.
 *
 * So the stone gets geometry: a concrete band along the edge of every paved verge, 0.16 m above
 * the asphalt, with a face the light catches and a back that ramps down to the paving.
 * `Ground.tsx` draws it with the material the flyover decks use and gives it colliders, which is
 * what makes it a thing a wheel climbs rather than a picture of one —
 * `vehicles/sim/vehicleSim.ts` follows the ground under each axle, and `player/Player.tsx` has an
 * `enableAutostep` call that, until now, has had nothing to step up onto.
 *
 * Where two streets meet, the stone stops. That is not a shortcut: it is the painted kerb's rule
 * arrived at differently — a kerb is a *pedestrian's* edge, and a junction mouth is where a person
 * crosses and a car turns, so a stone laid across it is a step in the middle of a zebra crossing.
 * A band is therefore cut wherever another street's traffic can reach, plus a setback measured in
 * metres rather than vertices, because a side road joins a long avenue in the middle of one of its
 * stretches and the map has no vertex there to notice it at.
 *
 * What survives the cuts is broken into straights: a run stops as soon as the street bends more
 * than `KERB_FLATNESS` away from the box, so a curve is a series of short stones rather than a
 * chord cut across the inside of a bend. That is what lets the collision be one cuboid per run and
 * what keeps the drawn kerb where the painted one is.
 *
 * The paving behind the stone is still painted at ground level, because the ground is one
 * depth-free decal and two raised paving bands crossing each other would flicker at every
 * junction.
 *
 * TODO(roads): raise the paving itself onto the stone, which needs junctions to be *carved*
 *   rather than painted over — the same missing piece `ground.ts` asks for its centre lines.
 */
import { distToSegmentSq } from '../../core/geom2d'
import { hash01 } from '../../core/random'
import { SpatialGrid } from '../../core/spatialGrid'
import { DRIVABLE, type ZoneFile } from '../zone/format'
import { GROUND, type RGB } from './palette'
import { PAVEMENT, isRaised, offsetLine, type FlatMesh } from './ground'

/** How far a kerb stone stands above the asphalt, in metres. */
export const KERB_HEIGHT = 0.16

/** The width of the stone itself, in metres. */
export const KERB_WIDTH = 0.3

/**
 * The stone's cross-section in metres: `across` is distance from the centre of the band,
 * positive away from the carriageway, `up` is height. The first station is below the surface so
 * the stone cannot show a seam where it meets the paint, and the last ramps back down to the
 * paving.
 */
export const KERB_PROFILE = [
  { across: -0.18, up: -0.1 },
  { across: -0.06, up: KERB_HEIGHT },
  { across: 0.15, up: KERB_HEIGHT },
  { across: 0.42, up: -0.1 },
] as const

/**
 * A straight stretch of kerb: one mesh box, one collider. `side` is which edge of the street it
 * is on, +1 or -1, which is the direction the band's cross-section points.
 */
export interface KerbRun {
  /** The centre of the band, in world metres. */
  ax: number
  az: number
  bx: number
  bz: number
  /** Which edge of the street it is on: +1 or -1 across the direction of travel. */
  side: number
  /** Index into `zone.roads`, so a crossing or a dropped kerb can be placed against a street. */
  road: number
}

/**
 * Where the centre of a street's kerb band lies, in metres from its centre line: half the
 * carriageway, half a stone, less the tuck that hides the seam under the asphalt's own edge.
 */
export function kerbCentre(width: number): number {
  return width / 2 + KERB_WIDTH / 2 - KERB_TUCK
}

/** How far the stone's inner face tucks under the carriageway paint, so no seam shows. */
const KERB_TUCK = 0.12

/** How much of another street's band counts as a junction: a car's wheelbase, plus the stone. */
const CROSSING = 1.2

/** How far inside another street's carriageway a stone may not stand. */
const LANE_MARGIN = 0.05

/**
 * How far a run's box may leave the band it is built on, in metres. A kerb is drawn and collided
 * as one straight box, so the box has to stay where the street is: this is the tolerance that
 * decides when a bend needs another stone rather than a chord across the inside of a curve.
 */
export const KERB_FLATNESS = 0.25

/** A run shorter than this is an offcut, and costs more to draw than it is worth. */
const MIN_RUN = 2

/** How finely the band is measured, so a junction in the middle of a long stretch is found. */
const VERGE_STEP = 5

/** How far the stone backs off from a junction mouth, so a crossing has room to turn. */
const JUNCTION_SETBACK = 6

/** Every kerb stone in a zone: the geometry, and the straight runs to put collision under. */
export function buildKerbs(zone: ZoneFile): { mesh: FlatMesh; runs: KerbRun[] } {
  const q = zone.q
  const lines = zone.roads.map((road) => road.p.map((value) => value / q))

  // Which stretches of ground another street's traffic can reach: this is what breaks a kerb.
  const crossings = new SpatialGrid<{
    road: number
    ax: number
    az: number
    bx: number
    bz: number
    lane: number
  }>(40)
  zone.roads.forEach((road, index) => {
    if (!DRIVABLE[road.k] || isRaised(road)) return
    const line = lines[index]!
    const reach = road.w / 2 + KERB_WIDTH + CROSSING
    for (let i = 0; i + 3 < line.length; i += 2) {
      crossings.insert(
        {
          road: index,
          ax: line[i]!,
          az: line[i + 1]!,
          bx: line[i + 2]!,
          bz: line[i + 3]!,
          lane: road.w / 2 - LANE_MARGIN,
        },
        Math.min(line[i]!, line[i + 2]!) - reach,
        Math.min(line[i + 1]!, line[i + 3]!) - reach,
        Math.max(line[i]!, line[i + 2]!) + reach,
        Math.max(line[i + 1]!, line[i + 3]!) + reach,
      )
    }
  })
  /**
   * What another street's traffic does at this spot: `junction` when it is close enough that a
   * crossing is about to happen, `lane` when this is inside the other carriageway itself, which
   * is where a stone would stand in the traffic.
   */
  const others = (x: number, z: number, self: number): { junction: boolean; lane: boolean } => {
    let junction = false
    let lane = false
    for (const other of crossings.at(x, z)) {
      if (other.road === self) continue
      const gap = Math.sqrt(distToSegmentSq(x, z, other.ax, other.az, other.bx, other.bz))
      if (gap < other.lane) lane = true
      if (gap < other.lane + KERB_WIDTH + CROSSING) junction = true
    }
    return { junction, lane }
  }

  const mesh = new KerbWriter()
  const runs: KerbRun[] = []
  zone.roads.forEach((road, index) => {
    if (!PAVEMENT[road.k] || road.lk || isRaised(road)) return
    const centre = kerbCentre(road.w)
    const line = lines[index]!
    for (const side of [-1, 1]) {
      const band = densify(offsetLine(line, centre * side), VERGE_STEP)
      const count = band.length / 2
      // Arc length along the band, so a junction can be measured as a distance rather than
      // as a vertex — a street's centre line has no vertex where a side road meets it in the
      // middle of one of its long stretches.
      const at: number[] = [0]
      for (let i = 1; i < count; i++)
        at[i] = at[i - 1]! + Math.hypot(band[i * 2]! - band[(i - 1) * 2]!, band[i * 2 + 1]! - band[(i - 1) * 2 + 1]!)
      const metresToJunction: number[] = []
      const inTraffic: boolean[] = []
      let since = Infinity
      for (let i = 0; i < count; i++) {
        const here = others(band[i * 2]!, band[i * 2 + 1]!, index)
        inTraffic[i] = here.lane
        if (here.junction) since = 0
        else if (since < Infinity) since += at[i]! - at[i - 1]!
        metresToJunction[i] = since
      }
      let until = Infinity
      for (let i = count - 1; i >= 0; i--) {
        if (metresToJunction[i] === 0) until = 0
        else if (until < Infinity) until += at[i + 1]! - at[i]!
        metresToJunction[i] = Math.min(metresToJunction[i]!, until)
      }

      // One stone, from vertex `from` to vertex `to` of the band: a box for the mesh, and a box
      // for the collider under it.
      const close = (from: number, to: number): void => {
        if (to - from < 1) return
        const ax = band[from * 2]!
        const az = band[from * 2 + 1]!
        const bx = band[to * 2]!
        const bz = band[to * 2 + 1]!
        if (Math.hypot(bx - ax, bz - az) < MIN_RUN) return
        // A stone standing in another street's traffic lane is not a kerb, however straight it is.
        if (others((ax + bx) / 2, (az + bz) / 2, index).lane) return
        mesh.run(ax, az, bx, bz, side, hash01(index * 977 + from, 71))
        runs.push({ ax, az, bx, bz, side, road: index })
      }

      let start = 0
      for (let i = 1; i < count; i++) {
        const ax = band[start * 2]!
        const az = band[start * 2 + 1]!
        const bx = band[i * 2]!
        const bz = band[i * 2 + 1]!
        // Would a box from here to there still lie along the band? A street that curves enough
        // needs another stone, not a chord cut across the inside of the bend.
        let bend = 0
        for (let j = start + 1; j < i; j++) {
          const dx = bx - ax
          const dz = bz - az
          const length = Math.hypot(dx, dz)
          if (length < 0.01) continue
          const across: number = Math.abs((band[j * 2]! - ax) * dz - (band[j * 2 + 1]! - az) * dx) / length
          if (across > bend) bend = across
        }
        const tooBent = bend > KERB_FLATNESS
        const blocked = inTraffic[i]! || metresToJunction[i]! < JUNCTION_SETBACK
        if (tooBent || blocked || i === count - 1) {
          close(start, tooBent ? i - 1 : i)
          start = tooBent ? i - 1 : i + 1
        }
      }
    }
  })
  return { mesh: mesh.finish(), runs }
}

/** Insert vertices along a polyline so no step is longer than `step` metres. */
function densify(line: number[], step: number): number[] {
  const out: number[] = [line[0]!, line[1]!]
  for (let i = 0; i + 3 < line.length; i += 2) {
    const ax = line[i]!
    const az = line[i + 1]!
    const bx = line[i + 2]!
    const bz = line[i + 3]!
    const length = Math.hypot(bx - ax, bz - az)
    const parts = Math.max(1, Math.ceil(length / step))
    for (let k = 1; k <= parts; k++) out.push(ax + ((bx - ax) * k) / parts, az + ((bz - az) * k) / parts)
  }
  return out
}

/**
 * Writes stones: solid triangles with their own normals and colours, so the sun sees the face of
 * a kerb and not just its colour.
 */
class KerbWriter {
  private pos: number[] = []
  private norm: number[] = []
  private col: number[] = []
  private idx: number[] = []

  /**
   * One straight stone from (ax,az) to (bx,bz). `side` tells which way is away from the
   * carriageway, and `tint` stops a long run of identical kerbs looking extruded.
   */
  run(ax: number, az: number, bx: number, bz: number, side: number, tint: number): void {
    const dx = bx - ax
    const dz = bz - az
    const length = Math.hypot(dx, dz)
    if (length < 0.01) return
    // Across the band, positive away from the traffic.
    const px = (dz / length) * side
    const pz = (-dx / length) * side
    const shade = 0.86 + tint * 0.28
    const face: RGB = [GROUND.kerb[0] * shade, GROUND.kerb[1] * shade, GROUND.kerb[2] * shade]
    const buried: RGB = [face[0] * 0.7, face[1] * 0.7, face[2] * 0.72]
    // A closed strip of quads through the cross-section, along the whole run, closing back onto
    // the first station. Each face gets its own four vertices: a kerb wants hard edges, and a
    // vertex shared between the face and the top would be lit by whichever of the two was
    // written last.
    for (let j = 0; j < KERB_PROFILE.length; j++) {
      const here = KERB_PROFILE[j]!
      const next = KERB_PROFILE[(j + 1) % KERB_PROFILE.length]!
      const corners: [number, number, number, RGB][] = []
      for (const station of [here, next]) {
        const colour = station.up > 0 ? face : buried
        for (const along of [0, 1])
          corners.push([ax + dx * along + px * station.across, station.up, az + dz * along + pz * station.across, colour])
      }
      const first = this.pos.length / 3
      for (const [x, y, z, colour] of corners) this.vertex(x, y, z, colour)
      for (const quad of [
        [0, 1, 3],
        [0, 3, 2],
      ]) {
        const [a, b, c] = quad
        // The face normal comes out of the winding it is emitted with, so the shading and the
        // backface cull can never disagree — whichever side of the street you view it from.
        const pa = corners[a]!
        const pb = corners[b]!
        const pc = corners[c]!
        const cross = [
          (pb[1] - pa[1]) * (pc[2] - pa[2]) - (pb[2] - pa[2]) * (pc[1] - pa[1]),
          (pb[2] - pa[2]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[2] - pa[2]),
          (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0]),
        ]
        const magnitude = Math.hypot(cross[0], cross[1], cross[2])
        if (magnitude < 1e-9) continue
        const normal: RGB = [cross[0] / magnitude, cross[1] / magnitude, cross[2] / magnitude]
        for (const corner of [a, b, c]) this.setNormal(first + corner, normal)
        this.idx.push(first + a, first + b, first + c)
      }
    }
  }

  private vertex(x: number, y: number, z: number, colour: RGB): void {
    this.pos.push(x, y, z)
    this.norm.push(0, 1, 0)
    this.col.push(colour[0], colour[1], colour[2])
  }

  private setNormal(index: number, normal: RGB): void {
    this.norm[index * 3] = normal[0]
    this.norm[index * 3 + 1] = normal[1]
    this.norm[index * 3 + 2] = normal[2]
  }

  finish(): FlatMesh {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.norm),
      colors: new Float32Array(this.col),
      indices: new Uint32Array(this.idx),
    }
  }
}
