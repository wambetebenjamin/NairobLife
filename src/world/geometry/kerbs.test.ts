import { describe, expect, it } from 'vitest'
import { loadBakedZone } from '../../testing/zoneFixture'
import { distToSegmentSq } from '../../core/geom2d'
import { DRIVABLE, type ZoneFile, type ZoneRoad } from '../zone/format'
import { PAVEMENT, offsetLine } from './ground'
import { KERB_FLATNESS, KERB_HEIGHT, KERB_PROFILE, KERB_WIDTH, buildKerbs, kerbCentre } from './kerbs'

/**
 * The kerb stone.
 *
 * `ground.ts` draws the whole city as one flat decal, kerbs included, so from a pedestrian's eye
 * level the sidewalk never stepped out of the street and a wheel never had anything to climb.
 * These are the checks on the stones that replaced that line of paint: that the cross-section is a
 * stone and not a wall, that it stands on the edge of a carriageway rather than in it, that a run
 * is one straight box that stops at the mouth of a junction, and that only the streets with paving
 * get one.
 */

const zone = loadBakedZone()
const { mesh, runs } = buildKerbs(zone)

/** Shortest distance from (x,z) to a run's centre line. */
function distanceTo(run: { ax: number; az: number; bx: number; bz: number }, x: number, z: number): number {
  const dx = run.bx - run.ax
  const dz = run.bz - run.az
  const length = dx * dx + dz * dz
  const t = length ? Math.max(0, Math.min(1, ((x - run.ax) * dx + (z - run.az) * dz) / length)) : 0
  return Math.hypot(run.ax + dx * t - x, run.az + dz * t - z)
}

/** A zone of nothing but these streets: buildKerbs reads no other part of the file. */
function streets(roads: ZoneRoad[]): ZoneFile {
  return { ...zone, roads }
}

/** The streets this builder is allowed to kerb, as centre-line segments. */
const kerbed = zone.roads.filter((road) => PAVEMENT[road.k] && !road.lk && road.e === undefined)

describe('the stone itself', () => {
  it('has streets for the tests to work on', () => {
    expect(kerbed.length).toBeGreaterThan(0)
    expect(zone.roads.filter((road) => PAVEMENT[road.k]).length).toBeGreaterThan(kerbed.length)
  })

  it('stands a step above the asphalt, not a wall', () => {
    // A Nairobi kerb is about six inches: climbable by a person, a bump a car takes slowly.
    expect(KERB_HEIGHT).toBeGreaterThan(0.1)
    expect(KERB_HEIGHT).toBeLessThan(0.25)
    expect(KERB_WIDTH).toBeGreaterThanOrEqual(0.2)
    let highest = -Infinity
    let lowest = Infinity
    for (let v = 0; v < mesh.positions.length / 3; v++) {
      highest = Math.max(highest, mesh.positions[v * 3 + 1]!)
      lowest = Math.min(lowest, mesh.positions[v * 3 + 1]!)
    }
    expect(highest).toBeCloseTo(KERB_HEIGHT, 3)
    // It is rooted below the surface, so it cannot show a seam against the ground plane.
    expect(lowest).toBeLessThan(0)
  })

  it('is a band you can walk over: a face, a top, a back that ramps down', () => {
    // Read the profile from the street out: it rises, runs flat, and returns to the ground.
    const rises = KERB_PROFILE.filter((station) => station.up > 0)
    expect(rises.length).toBeGreaterThanOrEqual(2)
    expect(KERB_PROFILE[0]!.up).toBeLessThan(0)
    expect(KERB_PROFILE[KERB_PROFILE.length - 1]!.up).toBeLessThan(0)
    // Walking outward, the height never dips after the top: no trench behind the kerb.
    const out: number[] = KERB_PROFILE.map((station) => station.up)
    const top = out.indexOf(Math.max(...out))
    for (let j = top + 1; j < out.length; j++) expect(out[j]).toBeLessThanOrEqual(out[j - 1]!)
    for (let j = 1; j <= top; j++) expect(out[j]).toBeGreaterThanOrEqual(out[j - 1]!)
    // The top of a stone is wide enough to see as one, and the whole thing fits its width.
    expect(KERB_PROFILE[3]!.across - KERB_PROFILE[1]!.across).toBeGreaterThan(0.15)
    expect(KERB_PROFILE[3]!.across - KERB_PROFILE[0]!.across).toBeLessThan(1)
  })

  it('draws closed triangles whose normals agree with their winding', () => {
    expect(mesh.indices.length % 3).toBe(0)
    expect(mesh.colors.length / 3).toBe(mesh.positions.length / 3)
    expect(mesh.normals.length / 3).toBe(mesh.positions.length / 3)
    let degenerate = 0
    let disagreeing = 0
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [a, b, c] = [mesh.indices[t]!, mesh.indices[t + 1]!, mesh.indices[t + 2]!]
      if (a === b || b === c || a === c) degenerate++
      const ax = mesh.positions[a * 3]!
      const ay = mesh.positions[a * 3 + 1]!
      const az = mesh.positions[a * 3 + 2]!
      const ux = mesh.positions[b * 3]! - ax
      const uy = mesh.positions[b * 3 + 1]! - ay
      const uz = mesh.positions[b * 3 + 2]! - az
      const vx = mesh.positions[c * 3]! - ax
      const vy = mesh.positions[c * 3 + 1]! - ay
      const vz = mesh.positions[c * 3 + 2]! - az
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      if (Math.hypot(nx, ny, nz) < 1e-9) degenerate++
      // A face lit from the wrong side is black, and one culled from outside is a hole in the
      // street: either way the stone stops being a stone.
      if (mesh.normals[a * 3]! * nx + mesh.normals[a * 3 + 1]! * ny + mesh.normals[a * 3 + 2]! * nz <= 0)
        disagreeing++
    }
    expect(degenerate).toBe(0)
    expect(disagreeing).toBe(0)
  })

  it('keeps every box on the band, so a bend is many stones and not a chord', () => {
    // The runs are the colliders and the mesh, so a box that cut the corner of a bend would be a
    // kerb the paint does not follow — a wall a car hits where the street turns.
    let outside = 0
    let checked = 0
    for (const run of runs) {
      const road = zone.roads[run.road]!
      const line = offsetLine(
        road.p.map((value) => value / zone.q),
        kerbCentre(road.w) * run.side,
      )
      const dx = run.bx - run.ax
      const dz = run.bz - run.az
      const length = Math.hypot(dx, dz)
      if (length < 0.01) continue
      for (let t = 0; t <= length; t += 2) {
        const x = run.ax + (dx * t) / length
        const z = run.az + (dz * t) / length
        let closest = Infinity
        for (let i = 0; i + 3 < line.length; i += 2)
          closest = Math.min(closest, Math.sqrt(distToSegmentSq(x, z, line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!)))
        checked++
        if (closest > KERB_FLATNESS + 0.05) outside++
      }
    }
    expect(checked).toBeGreaterThan(10000)
    expect(outside).toBe(0)
  })

  it('is one box per straight, so a run is not a curved wall', () => {
    // A run is a single straight segment: both its ends and its middle are one distance from
    // its own line, which is what lets the collider be a box.
    let bent = 0
    for (const run of runs) {
      const length = Math.hypot(run.bx - run.ax, run.bz - run.az)
      if (length < 1) bent++
      if (distanceTo(run, (run.ax + run.bx) / 2, (run.az + run.bz) / 2) > 0.001) bent++
    }
    expect(bent).toBe(0)
  })
})

describe('where the stone stands', () => {
  it('is not in a traffic lane', () => {
    // The stone's innermost point may tuck a few centimetres under the asphalt to hide the seam,
    // but its body must lie beyond the edge of the carriageway it belongs to.
    let inLane = 0
    for (const run of runs) {
      const mx = (run.ax + run.bx) / 2
      const mz = (run.az + run.bz) / 2
      for (const road of zone.roads) {
        if (!DRIVABLE[road.k] || road.e !== undefined) continue
        const line = road.p.map((value) => value / zone.q)
        for (let i = 0; i + 3 < line.length; i += 2) {
          const d = distanceTo({ ax: line[i]!, az: line[i + 1]!, bx: line[i + 2]!, bz: line[i + 3]! }, mx, mz)
          // The stone's centre may tuck over the painted edge by the width of its own face, and
          // no further: past that it is a kerb in the middle of a traffic lane.
          if (d < road.w / 2 - KERB_WIDTH) inLane++
        }
      }
    }
    expect(inLane).toBe(0)
  })

  it('only exists beside a street the ground paints with paving', () => {
    // The control: reclassify every paved street as a footway and the stones must all vanish,
    // which is the check that the paving table — not a width or a name — is what gates them.
    const walkOnly: ZoneFile = {
      ...zone,
      roads: zone.roads.map((road) => (PAVEMENT[road.k] ? { ...road, k: 'footway' as const } : road)),
    }
    expect(buildKerbs(walkOnly).runs.length).toBe(0)
    const service: ZoneFile = {
      ...zone,
      roads: zone.roads.filter((road) => DRIVABLE[road.k]),
    }
    expect(buildKerbs(service).runs.length).toBeGreaterThan(0)
    expect(buildKerbs({ ...zone, roads: [] }).runs.length).toBe(0)
  })

  it('gives up on the decks, which carry their own parapets', () => {
    const raised = zone.roads.filter((road) => road.e !== undefined)
    expect(raised.length).toBeGreaterThan(0)
    // A flyover has no verges to kerb: a stone laid along its centre line would stand in the air.
    expect(buildKerbs(streets(raised)).runs.length).toBe(0)
    // And nothing this builder makes ever leaves the ground plane, so no stone can be high up.
    let airborne = 0
    for (let v = 0; v < mesh.positions.length / 3; v++) {
      const y = mesh.positions[v * 3 + 1]!
      if (y > KERB_HEIGHT + 0.001 || y < -1) airborne++
    }
    expect(airborne).toBe(0)
  })
})

describe('the mouth of a junction', () => {
  const main: ZoneRoad = { k: 'primary', w: 14, p: [-800, 0, 800, 0] }
  const side: ZoneRoad = { k: 'residential', w: 8, p: [0, -800, 0, 800] }
  const cross = buildKerbs(streets([main, side]))

  it('is the same street kept straight where nothing crosses it', () => {
    const alone = buildKerbs(streets([main]))
    expect(alone.runs.length).toBe(2)
    for (const run of alone.runs) expect(Math.hypot(run.bx - run.ax, run.bz - run.az)).toBeGreaterThan(100)
  })

  it('stops the stone before the crossing, so a car can turn', () => {
    expect(cross.runs.length).toBeGreaterThan(4)
    // The mouth of a junction is where a pedestrian crosses and a car turns; a stone laid through
    // it is a step in the middle of both. So no run of either street may reach across the other's
    // carriageway, which is what the painted kerb only manages by being painted over.
    const mainBand = kerbCentre(main.w)
    const sideBand = kerbCentre(side.w)
    const onMain = cross.runs.filter((run) => Math.abs(Math.abs(run.az) - mainBand) < 0.01)
    const onSide = cross.runs.filter((run) => Math.abs(Math.abs(run.ax) - sideBand) < 0.01)
    expect(onMain.length).toBeGreaterThanOrEqual(4)
    expect(onSide.length).toBeGreaterThanOrEqual(4)
    expect(onMain.filter((run) => run.ax * run.bx < 0 || Math.min(Math.abs(run.ax), Math.abs(run.bx)) < side.w / 2).length).toBe(0)
    expect(onSide.filter((run) => run.az * run.bz < 0 || Math.min(Math.abs(run.az), Math.abs(run.bz)) < main.w / 2).length).toBe(0)
    // The gap is a setback, not a coincidence: it is measured along the band, so it is the same
    // size whatever the map's vertex spacing happens to be.
    for (const run of [...onMain, ...onSide]) {
      const gap = Math.min(Math.abs(run.ax), Math.abs(run.bx), Math.abs(run.az), Math.abs(run.bz))
      expect(gap).toBeGreaterThan(4)
      expect(gap).toBeLessThan(20)
    }
  })
})

describe('the city as built', () => {
  it('kerbs the CBD by the thousand', () => {
    expect(runs.length).toBeGreaterThan(1000)
    expect(mesh.indices.length / 3).toBe(runs.length * 2 * KERB_PROFILE.length)
    const length = runs.reduce((sum, run) => sum + Math.hypot(run.bx - run.ax, run.bz - run.az), 0)
    // The square kilometre and a half of downtown has tens of kilometres of paving edge.
    expect(length).toBeGreaterThan(40000)
    expect(length).toBeLessThan(400000)
  })

  it('is stable, so the street furniture behind it does not move between reloads', () => {
    const again = buildKerbs(zone)
    expect(again.runs.length).toBe(runs.length)
    expect(again.mesh.positions).toEqual(mesh.positions)
    expect(again.mesh.normals).toEqual(mesh.normals)
  })
})
