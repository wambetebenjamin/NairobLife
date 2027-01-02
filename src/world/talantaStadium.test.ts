/**
 * The stadium, measured.
 *
 * Three of this ground's claims cannot be checked by looking at it: the capacity is a claim about
 * thousands of seats nobody is going to count, the seating bowl is a claim about a ruled surface 25 m
 * up, and "it stands on cleared ground" is a claim about the OpenStreetMap data underneath it. So all
 * three are measured here — the last one against the same baked zone `landmarks.test.ts` uses, and
 * against the same predicate `zone/zoneWorker.ts` uses to clear the plot. The numbers in
 * `talantaStadium.ts` have to add up, or this file says by how much.
 */
import { describe, expect, it } from 'vitest'
import { loadBakedZone } from '../testing/zoneFixture'
import { ZoneIndex } from './zone/zoneIndex'
import {
  ADDRESS,
  ATTACKS,
  BOWL_DEPTH,
  BOWL_FRONT,
  BOWL_HEIGHT,
  BOWL_OUTER,
  BOARD_SEGMENTS,
  CAPACITY,
  CONCOURSE,
  FOOTPRINT,
  FLOODLIGHTS,
  FORMATION,
  GATES,
  GOAL,
  GOAL_LINES,
  MARKINGS,
  MATCH,
  PITCH,
  PLOT_MARGIN,
  RIB_COUNT,
  RIB_FLARE,
  RIB_LEAN,
  RIBS,
  RING_WIDTH,
  ROOF,
  ROOF_INNER_Y,
  ROOF_OUTER_Y,
  SEAT_SPACING,
  SEATING_PROFILE,
  SHIELD_PROFILE,
  SPEAR_PROFILE,
  STADIUM,
  STRIPES,
  TIERS,
  TIER_DEPTH,
  TOUR,
  TUNNEL,
  addressLatLon,
  areaBoxes,
  boardPositions,
  bowlGeometry,
  capacityOf,
  centreCircle,
  centreLine,
  clearedForStadium,
  facadeGeometry,
  floodTarget,
  goalOf,
  pitchGeometry,
  pitchToWorld,
  perimeterPoint,
  penaltyArc,
  ribBeams,
  ring,
  roofGeometry,
  roundedRectPerimeter,
  seatColour,
  seatsOnRing,
  skyboxGeometry,
  stadiumLatLon,
  stripeColour,
  worldToPitch,
} from './talantaStadium'

const rgb = (colour: readonly number[]): string =>
  colour.map((value) => Math.round(value * 255)).join(',')

/**
 * Signed distance from the rounded rectangle `a × b` with corner radius `r`: 0 on the outline,
 * negative inside. The same curve `perimeterPoint` walks, so it is the honest way to ask "how far out
 * from row N is row N+1?" without re-deriving the arc maths a second time.
 */
function outside(a: number, b: number, r: number, x: number, z: number): number {
  const dx = Math.max(Math.abs(x) - (a - r), 0)
  const dz = Math.max(Math.abs(z) - (b - r), 0)
  return Math.hypot(dx, dz) - r
}

describe('the bowl is counted, not claimed', () => {
  it('seats about 60,000, from the rings the geometry actually draws', () => {
    // The brief's capacity is a number the shape has to earn: rows × the perimeter of the ring each
    // tier sits at, divided by the seat pitch. Move the stands and the number moves — which is the
    // point of deriving it instead of writing 60000 in a comment.
    expect(TIERS).toHaveLength(3)
    for (const tier of TIERS) expect(capacityOf(tier)).toBeGreaterThan(8000)
    expect(CAPACITY).toBe(TIERS.reduce((total, tier) => total + capacityOf(tier), 0))
    expect(CAPACITY).toBeGreaterThan(55000)
    expect(CAPACITY).toBeLessThan(64000)
  })

  it('spaces seats like a ground and not like a cinema', () => {
    expect(SEAT_SPACING).toBeGreaterThan(0.5)
    expect(SEAT_SPACING).toBeLessThan(0.6)
    // Sanity in the other direction: a row of the centre stand is long enough that the count is not
    // being carried by one absurdly deep tier.
    expect(seatsOnRing(TIER_DEPTH[0]!.back, TIERS[0]!.cornerRadius)).toBeGreaterThan(700)
  })

  it('is a football ground: the top row is 60-odd metres from the ball, not 120', () => {
    // An athletics ring would put the back row past 110 m, which is why grounds like this one are
    // described as "atmospheric". Football-only is the whole reason the bowl is this steep.
    const top = SEATING_PROFILE[SEATING_PROFILE.length - 1]!
    const [, z] = perimeterPoint(BOWL_FRONT.x + top.back, BOWL_FRONT.z + top.back, 26, 0)
    expect(-z).toBeGreaterThan(60)
    expect(-z).toBeLessThan(105)
    expect(BOWL_DEPTH).toBeLessThan(60)
    expect(BOWL_HEIGHT).toBeGreaterThan(20)
    expect(BOWL_HEIGHT).toBeLessThan(32)
  })

  it('rakes up and back, row by row, with a flat aisle where the tiers change', () => {
    SEATING_PROFILE.forEach((row, index) => {
      if (index === 0) return
      const before = SEATING_PROFILE[index - 1]!
      expect(row.up, `row ${index} sits below the row in front of it`).toBeGreaterThan(before.up)
      expect(row.back, `row ${index} leans forward over the row in front of it`).toBeGreaterThan(
        before.back,
      )
      expect(row.tier).toBeGreaterThanOrEqual(before.tier)
    })
    // The gaps between tiers are the concourse courses: that is where the skybox band, the stairs and
    // the concession boxes live, and the reason it reads as three bowls rather than one big slope.
    const gaps = SEATING_PROFILE.map((row, i) => (i ? row.back - SEATING_PROFILE[i - 1]!.back : 0))
    expect(Math.max(...gaps)).toBeGreaterThan(2)
    expect(SEATING_PROFILE.length).toBe(TIERS.reduce((rows, tier) => rows + tier.rows, 0))
  })

  it('keeps the front row behind the perimeter walk it looks over', () => {
    const pitch = { x: PITCH.length / 2 + PITCH.runoff, z: PITCH.width / 2 + PITCH.runoff }
    expect(BOWL_FRONT.x).toBe(pitch.x + RING_WIDTH)
    expect(BOWL_FRONT.z).toBe(pitch.z + RING_WIDTH)
    expect(TIER_DEPTH[2]!.back).toBeCloseTo(BOWL_DEPTH, 6)
    expect(BOWL_OUTER.x).toBe(BOWL_FRONT.x + BOWL_DEPTH)
  })

  it('hangs the canopy over the top row, not over the pitch', () => {
    const top = SEATING_PROFILE[SEATING_PROFILE.length - 1]!
    expect(ROOF_INNER_Y).toBeGreaterThan(BOWL_HEIGHT)
    expect(ROOF_OUTER_Y).toBeGreaterThan(ROOF_INNER_Y)
    // The mouth: inner edge over the seats, outer edge past the back wall, and the roof landing inside
    // the plot rather than over the street outside it.
    expect(ROOF.overhang).toBeGreaterThan(5)
    expect(BOWL_FRONT.x + top.back + ROOF.overhang).toBeLessThan(FOOTPRINT.x)
    expect(BOWL_OUTER.x + 3).toBeLessThan(FOOTPRINT.x + 1)
  })
})

describe('the plan the bowl is ruled from', () => {
  it('walks a rounded rectangle by arc length, closed and evenly', () => {
    const a = 100
    const b = 70
    const r = 30
    expect(roundedRectPerimeter(a, b, r)).toBeCloseTo(
      4 * (a - r) + 4 * (b - r) + 2 * Math.PI * r,
      6,
    )
    const points = ring(a, b, r, 128)
    const gaps = points.map(([x, z], i) => {
      const next = points[(i + 1) % points.length]!
      return Math.hypot(next[0] - x, next[1] - z)
    })
    // Even spacing is what keeps the seats in radial columns front to back.
    expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.35)
    // And no jump across a corner: a step bigger than the perimeter divided by four would mean the
    // walk skipped a side.
    expect(Math.max(...gaps)).toBeLessThan(roundedRectPerimeter(a, b, r) / 40)
  })

  it('grows outward without ever folding back, which is what a row of seats is', () => {
    // The bowl is drawn by pairing point i of one row with point i of the row behind it, both walked at
    // the same arc fraction. Two things have to hold for that to draw a stand rather than a crumple:
    // every outline point is on its own curve, and every point of a bigger ring is outside the smaller
    // one. On the straight runs the offset is exactly the row depth. Through a corner it is not, because
    // the outline keeps its corner radius instead of growing it with the rectangle, and a row comes
    // slightly tighter there — which is what a real bowl does, the corner seats being the close ones.
    for (const [a, b, r] of [
      [90, 60, 25],
      [65.5, 47, 34],
      [120, 100, 26],
    ]) {
      for (const d of [0.82, 8, 40]) {
        const inner = ring(a, b, r, 96)
        const outer = ring(a + d, b + d, r, 96)
        inner.forEach(([x0, z0], i) => {
          expect(outside(a, b, r, x0, z0)).toBeCloseTo(0, 4)
          const [x1, z1] = outer[i]!
          const out = outside(a, b, r, x1, z1)
          expect(out, `t=${i / 96} d=${d} folded`).toBeGreaterThan(0)
          expect(out, `t=${i / 96} d=${d} too far out`).toBeLessThanOrEqual(d * 1.5)
        })
      }
    }
  })

  it('spends its corners on arcs of the radius it was given', () => {
    // Four quarter-arcs of radius r take 2πr of the walk and the rest is straight. That split is what
    // puts the corner seats in the same radial columns as the rows in front of them, so a tifo block
    // drawn from the pitch stays one block all the way up the bowl.
    for (const [a, b, r] of [
      [100, 70, 30],
      [65.5, 47, 34],
    ]) {
      const points = ring(a, b, r, 4000)
      const onFlat = points.filter(
        ([x, z]) => Math.abs(Math.abs(x) - a) < 0.05 || Math.abs(Math.abs(z) - b) < 0.05,
      ).length
      const expected = 1 - (2 * Math.PI * r) / roundedRectPerimeter(a, b, r)
      expect(Math.abs(onFlat / 4000 - expected)).toBeLessThan(0.04)
    }
  })

  it('never leaves the rectangle it was described by', () => {
    for (const [a, b, r] of [
      [100, 70, 30],
      [20, 20, 5],
      [80, 12, 6],
    ]) {
      for (let i = 0; i < 160; i++) {
        const [x, z] = perimeterPoint(a, b, r, i / 160)
        expect(Math.abs(x)).toBeLessThanOrEqual(a + 1e-9)
        expect(Math.abs(z)).toBeLessThanOrEqual(b + 1e-9)
      }
    }
  })
})

describe('the ground, the lines and the goals', () => {
  it('is 105 × 68 with a full-size goal at each end', () => {
    expect(PITCH.length).toBe(105)
    expect(PITCH.width).toBe(68)
    expect(GOAL.width).toBeCloseTo(7.32, 6)
    expect(GOAL.height).toBeCloseTo(2.44, 6)
    expect(GOAL.depth).toBeGreaterThan(1.5)
    expect(GOAL_LINES).toEqual([-52.5, 52.5])
  })

  it('marks the boxes at the competition dimensions, at both ends', () => {
    expect(MARKINGS.penaltyDepth).toBeCloseTo(16.5, 6)
    expect(MARKINGS.penaltyWidth).toBeCloseTo(40.32, 6)
    expect(MARKINGS.sixYardDepth).toBeCloseTo(5.5, 6)
    expect(MARKINGS.sixYardWidth).toBeCloseTo(18.32, 6)
    expect(MARKINGS.penaltySpot).toBeCloseTo(11, 6)
    expect(MARKINGS.centreRadius).toBeCloseTo(9.15, 6)
    expect(MARKINGS.thickness).toBeLessThan(0.2)

    for (const [depth, width] of [
      [MARKINGS.penaltyDepth, MARKINGS.penaltyWidth],
      [MARKINGS.sixYardDepth, MARKINGS.sixYardWidth],
    ]) {
      const boxes = areaBoxes(depth, width)
      expect(boxes).toHaveLength(2)
      for (const line of boxes) {
        for (let i = 0; i < line.length; i += 2) {
          expect(Math.abs(line[i]!)).toBeLessThanOrEqual(PITCH.length / 2 + 1e-9)
          expect(Math.abs(line[i + 1]!)).toBeLessThanOrEqual(PITCH.width / 2 + 1e-9)
        }
      }
      // Mirror images: the away end is not allowed to be a different size.
      expect(boxes[0]).toEqual(boxes[1]!.map((value, i) => (i % 2 === 0 ? -value : value)))
    }
    for (let i = 0; i < centreCircle().length; i += 2) {
      const [x, z] = [centreCircle()[i]!, centreCircle()[i + 1]!]
      expect(Math.hypot(x, z)).toBeCloseTo(MARKINGS.centreRadius, 6)
    }
    expect(centreLine()).toEqual([0, -34, 0, 34])
    // The D is the part of the 9.15 m arc outside the box, so every point of it is 9.15 m from the
    // spot and beyond the box line.
    for (const [side, arc] of penaltyArc().entries()) {
      const sign = side === 0 ? 1 : -1
      for (let i = 0; i < arc.length; i += 2) {
        const x = arc[i]!
        const z = arc[i + 1]!
        expect(Math.hypot(x - sign * MARKINGS.penaltySpot, z)).toBeCloseTo(MARKINGS.centreRadius, 6)
        expect(sign * x).toBeGreaterThanOrEqual(MARKINGS.penaltyDepth - 1e-9)
      }
    }
  })

  it('converts pitch metres to world metres and back', () => {
    expect(pitchToWorld(0, 0)).toEqual({ x: STADIUM.x, z: STADIUM.z })
    for (const [x, z] of [
      [0, 0],
      [52.5, 34],
      [-30, 12],
      [11, 0],
      [-9.15, -9.15],
    ]) {
      const world = pitchToWorld(x, z)
      const back = worldToPitch(world.x, world.z)
      expect(back.x).toBeCloseTo(x, 6)
      expect(back.z).toBeCloseTo(z, 6)
    }
  })

  it('is mown in twelve stripes, alternating', () => {
    expect(STRIPES).toBe(12)
    expect(stripeColour(0)).not.toEqual(stripeColour(1))
    expect(stripeColour(0)).toEqual(stripeColour(2))
  })
})

describe('the plot it stands on', () => {
  const file = loadBakedZone()
  const index = new ZoneIndex(file)

  it('is cleared: no mapped footprint is left standing inside the concourse', () => {
    // The one geographic claim the file makes, checked the way the game checks it. The site is
    // railway-side service land with a scatter of small mapped buildings, so `clearedForStadium` drops
    // the overlapping footprints from the drawn city — exactly as KICC's mapped prism is dropped. If a
    // footprint ever creeps back in, a tower is coming through the canopy.
    const overlaps = file.buildings.filter((b) => {
      for (let i = 0; i < b.p.length; i += 2) {
        const x = b.p[i]! / file.q - STADIUM.x
        const z = b.p[i + 1]! / file.q - STADIUM.z
        if (Math.abs(x) < FOOTPRINT.x && Math.abs(z) < FOOTPRINT.z) return true
      }
      return false
    })
    expect(overlaps.length).toBeGreaterThan(0)
    for (const building of overlaps) {
      expect(
        clearedForStadium(building.p, file.q),
        `building ${building.id} "${building.n ?? ''}"`,
      ).toBe(true)
    }
    // And the plot itself, probed: nothing left that the drawn city would still extrude.
    let standing = 0
    for (let x = STADIUM.x - FOOTPRINT.x; x <= STADIUM.x + FOOTPRINT.x; x += 6) {
      for (let z = STADIUM.z - FOOTPRINT.z; z <= STADIUM.z + FOOTPRINT.z; z += 6) {
        const here = index.buildingAt(x, z)
        if (here && !clearedForStadium(here.p, file.q)) standing++
      }
    }
    expect(standing, `${standing} mapped footprints are still inside the ground`).toBe(0)
  })

  it('fits inside the mapped zone, with the walls off the edge', () => {
    const bounds = index.bounds
    expect(STADIUM.x + FOOTPRINT.x).toBeLessThan(bounds.maxX)
    expect(STADIUM.x - FOOTPRINT.x).toBeGreaterThan(bounds.minX)
    expect(STADIUM.z + FOOTPRINT.z).toBeLessThan(bounds.maxZ)
    expect(STADIUM.z - FOOTPRINT.z).toBeGreaterThan(bounds.minZ)
    // The bowl plus its ribs plus its concourse: the footprint is not allowed to be a fiction.
    expect(FOOTPRINT.x).toBe(BOWL_OUTER.x + RIB_FLARE + CONCOURSE)
    expect(BOWL_DEPTH).toBeGreaterThan(40)
    // The clearance that `clearedForStadium` applies is wide enough to catch a tower leaning over the
    // concourse, and narrow enough that it is not quietly redrawing the quarter.
    expect(PLOT_MARGIN).toBeGreaterThan(4)
    expect(PLOT_MARGIN).toBeLessThan(30)
  })

  it('puts quick travel outside the east gate, on ground a person can stand on', () => {
    expect(Math.abs(ADDRESS.x - STADIUM.x)).toBeGreaterThan(FOOTPRINT.x)
    expect(index.buildingAt(ADDRESS.x, ADDRESS.z)).toBeUndefined()
    for (const probe of [-1, 1])
      expect(index.buildingAt(ADDRESS.x + probe, ADDRESS.z)).toBeUndefined()
    const latLon = addressLatLon()
    expect(latLon.lat).toBeLessThan(0)
    expect(latLon.lon).toBeGreaterThan(36.7)
    expect(stadiumLatLon().lat).toBeCloseTo(latLon.lat, 2)
  })

  it('opens its gates onto the concourse, not through a stand', () => {
    expect(GATES.length).toBeGreaterThan(2)
    for (const gate of GATES) {
      expect(gate.name.length).toBeGreaterThan(3)
      // Standing ground: nothing mapped, or something the ground demolished on its way in.
      const here = index.buildingAt(gate.x, gate.z)
      if (here) expect(clearedForStadium(here.p, file.q), gate.name).toBe(true)
      // On the walk outside the concrete bowl: outside the stands, inside the hoarding.
      const dx = gate.x - STADIUM.x
      const dz = gate.z - STADIUM.z
      expect(outside(BOWL_OUTER.x, BOWL_OUTER.z, 26, dx, dz), gate.name).toBeGreaterThan(0)
      expect(Math.abs(dx)).toBeLessThan(FOOTPRINT.x)
      expect(Math.abs(dz)).toBeLessThan(FOOTPRINT.z)
    }
    // The east gate is the one quick travel uses, so it has to be the gate at the address.
    const east = GATES.find((gate) => gate.name === 'East Gate')!
    expect(ADDRESS.x).toBeGreaterThan(east.x)
  })

  it('wraps the ring with boards, one panel per segment', () => {
    const boards = boardPositions()
    expect(boards).toHaveLength(BOARD_SEGMENTS)
    for (const board of boards) {
      expect(Number.isFinite(board.x + board.z + board.yaw)).toBe(true)
      // Pitch-side: outside the turf, in front of the lower tier. The bowl's corner radius is much
      // larger than the boards' rectangle, so at the corners the boards stand on open apron rather
      // than under the seats, which is where a ground puts them.
      const field = outside(PITCH.length / 2, PITCH.width / 2, 12, board.x, board.z)
      expect(field, `board on the turf`).toBeGreaterThan(0)
      const seats = outside(BOWL_FRONT.x, BOWL_FRONT.z, TIERS[0]!.cornerRadius, board.x, board.z)
      expect(seats).toBeLessThan(4)
    }
  })
})

describe('the fixture', () => {
  it('fields a side apiece in two generic kits', () => {
    // No crest, no badge, no flag: two names, two colours and a stripe, all on one object, so the
    // licensing question is answered in one place. See the module header.
    for (const kit of [MATCH.home, MATCH.away]) {
      expect(kit.name.length).toBeGreaterThan(2)
      expect(kit.kit).toMatch(/^#[0-9a-f]{6}$/)
      expect(kit.stripe).toMatch(/^#[0-9a-f]{6}$/)
      expect(kit).not.toHaveProperty('crest')
      expect(kit).not.toHaveProperty('badge')
    }
    expect(MATCH.home.kit).not.toBe(MATCH.away.kit)
    expect(FORMATION).toHaveLength(MATCH.outfield + MATCH.goalkeepers)
    expect(FORMATION.filter((spot) => spot.role === 'gk')).toHaveLength(MATCH.goalkeepers)
  })

  it('lines the formation up in its own half, keeper on its own line', () => {
    const ownGoal = goalOf('home')
    expect(ATTACKS.home).toBe(1)
    expect(ownGoal).toBe(-PITCH.length / 2)
    for (const spot of FORMATION) {
      // Measured back from the team's own goal line. The front player is allowed to start past
      // halfway; a full side of them is not, which the count below is about.
      expect(spot.x).toBeGreaterThan(0)
      expect(spot.x).toBeLessThanOrEqual(PITCH.length / 2 + 12)
      expect(Math.abs(spot.z)).toBeLessThan(PITCH.width / 2)
      expect(Math.abs(spot.z)).toBeLessThan(PITCH.width / 2)
    }
    expect(FORMATION.filter((spot) => spot.x <= PITCH.length / 2).length).toBeGreaterThanOrEqual(
      FORMATION.length - 1,
    )
    const keeper = FORMATION.find((spot) => spot.role === 'gk')!
    expect(keeper.x).toBeLessThan(MARKINGS.penaltyDepth)
    expect(goalOf('away')).toBe(PITCH.length / 2)
  })

  it('paints the crowd in three Kenyan colours and no club emblem', () => {
    const seen = new Map<string, number>()
    for (let row = 0; row < 40; row++) {
      for (let seat = 0; seat < 200; seat++) {
        const key = rgb(seatColour(row, seat))
        seen.set(key, (seen.get(key) ?? 0) + 1)
      }
    }
    // Black, crimson, green, white aisle noses: a tifo pattern, deterministic so the crowd does not
    // flicker as the camera moves, and none of it somebody's logo.
    expect(seen.size).toBeGreaterThanOrEqual(4)
    expect(seen.size).toBeLessThanOrEqual(8)
    expect([...seen.values()].sort((a, b) => b - a)[0]).toBeGreaterThan(200)
    expect(rgb(seatColour(7, 17))).toBe(rgb(seatColour(7, 17)))
  })
})

describe('the fixtures round the ground', () => {
  it('aims the whole floodlight ring at the turf', () => {
    expect(FLOODLIGHTS.length).toBeGreaterThan(32)
    expect(new Set(FLOODLIGHTS.map((light) => light.y)).size).toBe(1)
    const step = 1 / FLOODLIGHTS.length
    FLOODLIGHTS.forEach((light, i) => {
      expect(light.t).toBeCloseTo(i * step, 6)
      const aim = floodTarget(light)
      expect(Math.abs(aim.x)).toBeLessThanOrEqual(PITCH.length / 2)
      expect(Math.abs(aim.z)).toBeLessThanOrEqual(PITCH.width / 2)
      // Above the top row, outside the seats, and hung from the canopy rather than on corner pylons.
      expect(light.y).toBeGreaterThan(BOWL_HEIGHT)
      expect(light.y).toBeLessThan(ROOF_OUTER_Y)
      expect(outside(BOWL_FRONT.x, BOWL_FRONT.z, 26, light.x, light.z)).toBeGreaterThan(0)
    })
  })

  it('stands the ribs up as a shield with a spear behind it', () => {
    expect(RIBS).toHaveLength(RIB_COUNT)
    expect(RIB_LEAN).toBeGreaterThan(0.1)
    expect(RIB_LEAN).toBeLessThan(0.35)
    // The shield is symmetric about its own vertical axis, and the spear is the tallest thing in the
    // silhouette — that is the shape the street sees.
    const high = Math.max(...SHIELD_PROFILE.map(([, y]) => y))
    expect(high).toBeGreaterThan(20)
    const mirrored = SHIELD_PROFILE.filter(([x]) => x > 0).every(([x, y]) =>
      SHIELD_PROFILE.some(([ox, oy]) => Math.abs(ox + x) < 1e-9 && Math.abs(oy - y) < 1e-9),
    )
    expect(mirrored).toBe(true)
    expect(Math.max(...SPEAR_PROFILE.map(([, y]) => y))).toBeGreaterThan(high)
    const beams = ribBeams()
    expect(beams.length).toBeGreaterThan(SHIELD_PROFILE.length)
    expect(beams.some((beam) => beam.crimson)).toBe(true)
    expect(beams.every((beam) => beam.width > 0)).toBe(true)
  })

  it('leaves every rib outside the concrete and inside the hoarding', () => {
    for (const rib of RIBS) {
      const d = outside(BOWL_OUTER.x, BOWL_OUTER.z, 26, rib.x, rib.z)
      expect(d).toBeGreaterThan(0.4)
      expect(Math.abs(rib.x)).toBeLessThan(FOOTPRINT.x)
      expect(Math.abs(rib.z)).toBeLessThan(FOOTPRINT.z)
      // Facing outward, and evenly spaced: a rib that faces inward is a rib seen from behind.
      expect(Math.hypot(rib.x, rib.z)).toBeGreaterThan(Math.min(BOWL_OUTER.x, BOWL_OUTER.z))
    }
    expect(new Set(RIBS.map((rib) => rib.yaw.toFixed(4))).size).toBe(RIBS.length)
    expect(RIBS.filter((rib) => rib.crimson).length).toBeGreaterThan(4)
  })

  it('runs the tour from the street, through the tunnel, onto the turf and up to the canopy', () => {
    const labels = TOUR.stops.map((stop) => stop.label.toLowerCase()).join(' ')
    for (const wanted of ['rib', 'gate', 'tunnel', 'centre', 'canopy']) {
      expect(labels, `the tour never stops at the ${wanted}`).toMatch(new RegExp(wanted))
    }
    expect(TOUR.stops.length).toBeGreaterThanOrEqual(6)
    expect(TOUR.seconds).toBeGreaterThan(20)
    for (const stop of TOUR.stops) {
      for (const point of [stop.camera, stop.target]) {
        expect(point.every(Number.isFinite), stop.label).toBe(true)
        expect(point[1]).toBeGreaterThanOrEqual(0)
      }
    }
    // The tunnel stop is on the touchline side, looking down the tunnel mouth; the last stop is high
    // enough to see the whole ground.
    const tunnel = TOUR.stops.find((stop) => stop.label === 'The tunnel')!
    expect(tunnel.camera[2]).toBeGreaterThan(PITCH.width / 2)
    expect(TUNNEL.z).toBeGreaterThan(PITCH.width / 2)
    const final = TOUR.stops[TOUR.stops.length - 1]!
    expect(final.camera[1]).toBeGreaterThan(ROOF_OUTER_Y)
  })
})

describe('the geometry buffers', () => {
  const cases: [string, () => ReturnType<typeof bowlGeometry>][] = [
    ['the bowl', bowlGeometry],
    ['the facade', facadeGeometry],
    ['the skybox ring', skyboxGeometry],
    ['the canopy', roofGeometry],
    ['the turf', pitchGeometry],
  ]

  it.each(cases)('builds %s out of finite, correctly indexed triangles', (_, build) => {
    const mesh = build()
    expect(mesh.positions.length).toBeGreaterThan(150)
    expect(mesh.positions.length % 3).toBe(0)
    expect(mesh.normals.length).toBe(mesh.positions.length)
    expect(mesh.colors.length).toBe(mesh.positions.length)
    expect(mesh.positions.every(Number.isFinite)).toBe(true)
    expect(mesh.normals.every(Number.isFinite)).toBe(true)
    expect(mesh.colors.every(Number.isFinite)).toBe(true)
    expect(mesh.indices.length % 3).toBe(0)
    expect(mesh.indices.length).toBeGreaterThan(30)
    for (const index of mesh.indices) {
      expect(index).toBeGreaterThanOrEqual(0)
      expect(index).toBeLessThan(mesh.positions.length / 3)
    }
    for (let i = 0; i < mesh.normals.length; i += 3) {
      const length = Math.hypot(mesh.normals[i]!, mesh.normals[i + 1]!, mesh.normals[i + 2]!)
      expect(length).toBeGreaterThan(0.9)
      expect(length).toBeLessThan(1.1)
    }
  })

  it('keeps every seat above the turf and every line on it', () => {
    const bowl = bowlGeometry()
    let lowest = Infinity
    for (let i = 1; i < bowl.positions.length; i += 3) lowest = Math.min(lowest, bowl.positions[i]!)
    expect(lowest).toBeGreaterThanOrEqual(0)
    const pitch = pitchGeometry()
    let highest = -Infinity
    for (let i = 1; i < pitch.positions.length; i += 3)
      highest = Math.max(highest, pitch.positions[i]!)
    expect(highest).toBeLessThan(1)
  })

  it('sets the skybox band into the aisle between the lower and upper tiers', () => {
    const mesh = skyboxGeometry()
    let lowest = Infinity
    let highest = -Infinity
    let reach = 0
    for (let i = 0; i < mesh.positions.length; i += 3) {
      lowest = Math.min(lowest, mesh.positions[i + 1]!)
      highest = Math.max(highest, mesh.positions[i + 1]!)
      reach = Math.max(reach, Math.abs(mesh.positions[i]!))
    }
    const lower = TIERS[0]!
    expect(lowest).toBeGreaterThan(lower.rows * lower.rise * 0.4)
    expect(highest).toBeLessThan(BOWL_HEIGHT)
    // Behind the lower tier's back row, in front of the upper tier's front row.
    expect(reach).toBeGreaterThan(BOWL_FRONT.x + TIER_DEPTH[0]!.back)
    expect(reach).toBeLessThan(BOWL_FRONT.x + TIER_DEPTH[1]!.front + 4)
  })
})
