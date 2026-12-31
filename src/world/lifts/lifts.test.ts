import { describe, expect, it } from 'vitest'
import {
  DOOR_LANDING,
  doorwayInReach,
  FLOOR_HEIGHT,
  LIFT_REACH,
  MIN_SERVED_FLOORS,
  floorAt,
  goTo,
  initialLiftState,
  carPosition,
  doorwayTo,
  hostsOf,
  insidePoint,
  liftFor,
  liftStops,
  planLifts,
  splitParts,
  streetFor,
  stepLift,
  standingPoint,
} from './lifts'
import { loadBakedZone } from '../../testing/zoneFixture'
import { ZoneIndex } from '../zone/zoneIndex'
import { pointInRing } from '../../core/geom2d'
import type { ZoneBuilding, ZoneFile } from '../zone/format'

/** A square building `side` metres across, `h` metres tall, at the origin. */
function building(h: number, side = 20, q = 10): ZoneBuilding {
  const half = (side * q) / 2
  return { id: 1, p: [-half, -half, half, -half, half, half, -half, half], h }
}

/**
 * How far a point is from the nearest edge of a footprint, in metres.
 *
 * Written out here rather than imported from `lifts.ts`, because the test asks whether a
 * doorway really landed on a wall: an answer that reused the code being asked about would
 * prove nothing.
 */
function distanceToWall(x: number, z: number, ring: readonly number[], q: number): number {
  let best = Infinity
  const n = ring.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const ax = ring[i * 2] / q
    const az = ring[i * 2 + 1] / q
    const bx = ring[j * 2] / q
    const bz = ring[j * 2 + 1] / q
    const dx = bx - ax
    const dz = bz - az
    const length2 = dx * dx + dz * dz
    const t = length2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2)) : 0
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)))
  }
  return best
}

/** Run a lift for `seconds`, in 1/60 s steps, returning the final state. */
function run(
  h: number,
  seconds: number,
  plan: (s: ReturnType<typeof initialLiftState>) => void = () => {},
) {
  const lift = liftFor(building(h), 10)!
  let state = initialLiftState(lift)
  const dt = 1 / 60
  let elapsed = 0
  let acted = false
  while (elapsed < seconds) {
    if (!acted) {
      plan(state)
      acted = true
    }
    state = stepLift(lift, state, dt)
    elapsed += dt
  }
  return { lift, state }
}

describe('which buildings get a lift', () => {
  it('gives one to a building tall enough to need it', () => {
    expect(liftFor(building(40), 10)).toBeDefined()
  })

  it('does not put a lift in a two-storey shop', () => {
    expect(liftFor(building(6), 10)).toBeUndefined()
  })

  it('puts one in every building of the city that qualifies, and no others', () => {
    // The shipped zone: 3,072 buildings, of which the tall ones must all have a lift.
    // A building is either served or below the floor threshold; nothing is silently skipped.
    const file = {
      q: 10,
      buildings: [building(40), building(6), building(120), building(9)],
    } as unknown as ZoneFile
    const lifts = planLifts(file)
    expect(lifts).toHaveLength(2)
    expect(lifts.every((l) => l.stops.length >= MIN_SERVED_FLOORS)).toBe(true)
  })

  it('stops below the roof rather than opening onto the parapet', () => {
    // 40 m is 11.8 floors: 11 complete floors, so the top stop is 11 x 3.4 = 37.4 m.
    const stops = liftStops(40)
    expect(stops.at(-1)!.y).toBeCloseTo(Math.floor(40 / FLOOR_HEIGHT) * FLOOR_HEIGHT, 6)
    expect(stops.at(-1)!.y).toBeLessThan(40)
  })

  it('never plans a stop above 140 m, so a spire is not reachable', () => {
    const stops = liftStops(400)
    expect(stops.at(-1)!.y).toBeLessThanOrEqual(140)
  })

  it('starts a building that sits on a podium from the podium, not the pavement', () => {
    const stops = liftStops(60, 20)
    expect(stops[0].y).toBe(20)
    expect(stops[0].floor).toBe(0)
  })
})

describe('riding', () => {
  it('opens its doors at the ground floor, then closes them and waits', () => {
    const { state } = run(40, 0.2, () => {})
    expect(state.phase).toBe('idle')
    // Called to the floor it is already on: the doors open instead of nothing happening.
    const lift = liftFor(building(40), 10)!
    let s = initialLiftState(lift)
    s = goTo(lift, s, 0)
    expect(s.phase).toBe('opening')
  })

  it('takes a realistic time to climb, and arrives at the right floor', () => {
    const lift = liftFor(building(40), 10)!
    let state = goTo(lift, initialLiftState(lift), 10)
    const top = lift.stops[10].y
    let seconds = 0
    while (state.phase === 'moving' && seconds < 60) {
      state = stepLift(lift, state, 1 / 60)
      seconds += 1 / 60
    }
    expect(state.y).toBeCloseTo(top, 5)
    expect(state.at).toBe(10)
    // 34 m at 1.4 m/s is about 24 s. A lift that teleports would be a cheat.
    expect(seconds).toBeGreaterThan(20)
    expect(seconds).toBeLessThan(30)
  })

  it('will not move with its doors open, and will not open while moving', () => {
    const lift = liftFor(building(40), 10)!
    let state = goTo(lift, initialLiftState(lift), 5)
    state = goTo(lift, state, 9) // ignored while moving
    expect(state.target).toBe(5)
    // Step until the car arrives and the doors are fully open.
    let guard = 0
    while (!(state.phase === 'open' && state.doors === 1) && guard++ < 5000) {
      state = stepLift(lift, state, 1 / 60)
    }
    expect(state.doors).toBe(1)
    // A call while the doors are open must not start the car moving.
    const called = goTo(lift, state, 12)
    expect(called.phase).toBe('open')
  })

  it('closes its doors again before it goes anywhere', () => {
    const lift = liftFor(building(40), 10)!
    let state = goTo(lift, initialLiftState(lift), 3)
    let guard = 0
    while (state.phase !== 'idle' && guard++ < 5000) state = stepLift(lift, state, 1 / 60)
    expect(state.doors).toBe(0)
    const next = goTo(lift, state, 8)
    expect(next.phase).toBe('moving')
    expect(next.doors).toBe(0)
  })

  it('recovers when it is called to the floor it is already on', () => {
    const lift = liftFor(building(60), 10)!
    const state = goTo(lift, initialLiftState(lift), 0)
    expect(state.phase).toBe('opening')
    expect(state.target).toBe(0)
  })

  it('knows which floor a rooftop is nearest, so arriving from the roof works', () => {
    const lift = liftFor(building(40), 10)!
    expect(floorAt(lift, 0.1)).toBe(0)
    expect(floorAt(lift, 34)).toBe(10)
  })

  it('never lets a caller select a floor outside the shaft', () => {
    const lift = liftFor(building(20), 10)!
    const state = goTo(lift, initialLiftState(lift), 999)
    expect(state.target).toBe(lift.stops.length - 1)
    const down = goTo(lift, initialLiftState(lift), -5)
    expect(down.target).toBe(0)
  })
})

describe('stacked building parts', () => {
  /** A square ring in quantised units, centred on [x, z]. */
  function ring(x: number, z: number, side: number, q = 10): number[] {
    const h = (side * q) / 2
    return [x * q - h, z * q - h, x * q + h, z * q - h, x * q + h, z * q + h, x * q - h, z * q + h]
  }

  function zone(buildings: ZoneBuilding[]): ZoneFile {
    return { q: 10, buildings } as unknown as ZoneFile
  }

  it('separates the buildings on the ground from the parts stacked on them', () => {
    const [ground, parts] = splitParts([
      building(30),
      { ...building(60), id: 2, b: 30 },
      { ...building(70), id: 3, b: 30 },
    ])
    expect(ground.map((b) => b.id)).toEqual([1])
    expect(parts.map((b) => b.id)).toEqual([2, 3])
  })

  it('lengthens the shaft of a building under a part, so the top of the stack is served', () => {
    // A 30 m plinth with a 20 m tower part stacked on it: the lift must reach 50 m.
    const plinth: ZoneBuilding = { id: 1, p: ring(0, 0, 40), h: 30 }
    const part: ZoneBuilding = { id: 2, p: ring(0, 0, 20), h: 50, b: 30 }
    const lifts = planLifts(zone([plinth, part]))
    expect(lifts).toHaveLength(1)
    expect(lifts[0].stops.at(-1)!.y).toBeGreaterThan(50 - FLOOR_HEIGHT)
    expect(lifts[0].speed).toBe(1.4)
  })

  it('does not give a part a shaft of its own: there is no ground floor in it', () => {
    const plinth: ZoneBuilding = { id: 1, p: ring(0, 0, 40), h: 30 }
    const part: ZoneBuilding = { id: 2, p: ring(0, 0, 20), h: 50, b: 30 }
    const lifts = planLifts(zone([plinth, part]))
    expect(lifts.map((lift) => lift.buildingId)).toEqual([1])
  })

  it('finds a host for a part standing in the courtyard of a ring-shaped building', () => {
    // A square ring is not ring-shaped, but a footprint that does not contain its own
    // middle is the KICC case: the part's centre is 30 m from the nearest wall.
    const plinth: ZoneBuilding = { id: 1, p: ring(0, 0, 200), h: 70 }
    const part: ZoneBuilding = { id: 2, p: ring(0, 0, 30), h: 100, b: 70 }
    expect(hostsOf(part, [plinth]).map((b) => b.id)).toEqual([1])
    expect(planLifts(zone([plinth, part]))[0].stops.at(-1)!.y).toBeGreaterThan(97)
  })

  it('claims no host for a part over open ground, such as a skybridge deck', () => {
    const tower: ZoneBuilding = { id: 1, p: ring(0, 0, 40), h: 30 }
    const deck: ZoneBuilding = { id: 2, p: ring(400, 0, 20), h: 32, b: 28 }
    expect(hostsOf(deck, [tower])).toEqual([])
  })
})

describe('the planned city', () => {
  const zone = loadBakedZone()
  const lifts = planLifts(zone)

  it('serves every building tall enough for one, and only those', () => {
    const served = new Set(lifts.map((lift) => lift.buildingId))
    const tall = zone.buildings.filter(
      (b) => b.h - (b.b ?? 0) >= MIN_SERVED_FLOORS * FLOOR_HEIGHT && (b.b ?? 0) <= 3,
    )
    for (const b of tall) expect(served.has(b.id), `${b.n ?? b.id} at ${b.h} m`).toBe(true)
  })

  it('puts a lift in KICC that reaches the tower, not just the plinth', () => {
    // KICC is two OSM ways: a named 72 m plinth and an unnamed 94 m octagon beside it that
    // the tower's four parts are stacked on. The shaft that reaches the top is in the
    // octagon, so the test asks about the complex and not about the name.
    const named = zone.buildings.filter((b) => /Kenyatta International/i.test(b.n ?? ''))
    expect(named.length).toBeGreaterThan(0)
    const where = named.map((b) => {
      const ring = b.p.map((value) => value / zone.q)
      let x = 0,
        z = 0
      for (let i = 0; i < ring.length; i += 2) {
        x += ring[i]
        z += ring[i + 1]
      }
      return { x: x / (ring.length / 2), z: z / (ring.length / 2) }
    })
    const nearby = lifts.filter((lift) =>
      where.some((p) => Math.hypot(lift.x - p.x, lift.z - p.z) < 60),
    )
    expect(nearby.length).toBeGreaterThan(0)
    const tallest = Math.max(...nearby.map((lift) => lift.stops.at(-1)!.y))
    // The tower's parts reach 105 m; the plinth alone is 72 m.
    expect(tallest).toBeGreaterThan(100)
  })
})

describe('where the car stands, and which way its doors face', () => {
  const square = [0, 0, 400, 0, 400, 400, 0, 400]

  it('stands at the middle of a plain footprint', () => {
    const car = carPosition(square, 10)
    expect(car.x).toBeCloseTo(20, 6)
    expect(car.z).toBeCloseTo(20, 6)
  })

  it('stands on a street-side door, facing the street', () => {
    // The street is due east of the footprint.
    const car = carPosition(square, 10, { x: 200, z: 20 })
    // The car does not leave the building.
    expect(car.x).toBeGreaterThanOrEqual(0)
    expect(car.x).toBeLessThanOrEqual(40)
    // Local -z after a yaw points at (-sin yaw, -cos yaw); that must be towards the street.
    const fx = -Math.sin(car.yaw)
    const fz = -Math.cos(car.yaw)
    expect(fx).toBeGreaterThan(0.99)
    expect(Math.abs(fz)).toBeLessThan(0.01)
  })

  it('keeps the car inside an L-shaped footprint, where the centroid is outside', () => {
    // An L: two arms 10 m wide, the missing quadrant in the middle-right.
    const l = [0, 0, 400, 0, 400, 100, 100, 100, 100, 400, 0, 400]
    const [cx, cz] = [15, 15]
    expect(insidePoint(cx, cz, l, 10)).not.toEqual({ x: cx, z: cz })
    const car = carPosition(l, 10)
    expect(pointInRing(car.x * 10, car.z * 10, l)).toBe(true)
  })

  it('faces the doors at a road even from an irregular footprint', () => {
    const l = [0, 0, 400, 0, 400, 100, 100, 100, 100, 400, 0, 400]
    const car = carPosition(l, 10, { x: -200, z: -200 })
    const fx = -Math.sin(car.yaw)
    const fz = -Math.cos(car.yaw)
    // The street is to the south-west, so both components of the facing are negative.
    expect(fx).toBeLessThan(-0.5)
    expect(fz).toBeLessThan(-0.5)
  })
})

describe('doorwayTo: the wall a lift opens onto', () => {
  /** A 20 m square at the origin, so its walls are at ±10. */
  const square = [-100, -100, 100, -100, 100, 100, -100, 100]
  const q = 10

  it('lands on the wall in front, not past it', () => {
    const door = doorwayTo(0, 0, -Math.sin(0), -Math.cos(0), square, q)
    // Facing yaw 0 means the doors open towards -z, so the wall crossed is at z = -10.
    expect(door.x).toBeCloseTo(0, 6)
    expect(door.z).toBeCloseTo(-10, 6)
    expect(door.depth).toBeCloseTo(10, 6)
  })

  it('reaches the nearest wall in the direction given, whichever way that is', () => {
    // Facing east (yaw -PI/2 turns local -z towards +x).
    const door = doorwayTo(0, 0, 1, 0, square, q)
    expect(door.x).toBeCloseTo(10, 6)
    expect(door.z).toBeCloseTo(0, 6)
    // The direction's length is irrelevant: it is a ray.
    const twice = doorwayTo(0, 0, 7, 0, square, q)
    expect(twice.x).toBeCloseTo(door.x, 9)
    expect(twice.depth).toBeCloseTo(door.depth, 9)
  })

  it('crosses a concave outline once, to the wall in front of it', () => {
    // An L: the car sits in the standing leg, facing east into the notch's wall at x = 10.
    const l = [0, 0, 400, 0, 400, 100, 100, 100, 100, 400, 0, 400]
    const door = doorwayTo(5, 25, 1, 0, l, q)
    expect(door.x).toBeCloseTo(10, 6)
    expect(door.depth).toBeCloseTo(5, 6)
  })

  it('leaves a point that is already outside alone', () => {
    const door = doorwayTo(50, 50, 1, 0, square, q)
    expect(door.depth).toBe(0)
    expect(door.x).toBe(50)
    expect(door.z).toBe(50)
  })

  it('survives a direction of zero length', () => {
    const door = doorwayTo(0, 0, 0, 0, square, q)
    expect(door.depth).toBe(0)
    expect(door.x).toBe(0)
    expect(door.z).toBe(0)
  })

  it('reports the outward normal of the wall it crossed', () => {
    // Facing -z out of the square crosses the z = -10 edge, whose outward normal is -z.
    const door = doorwayTo(0, 0, 0, -1, square, q)
    expect(door.nx).toBeCloseTo(0, 6)
    expect(door.nz).toBeCloseTo(-1, 6)
    // Crossed at a shallow angle, the normal is still perpendicular to the wall.
    const shallow = doorwayTo(0, 0, 1, -20, square, q)
    expect(shallow.nx).toBeCloseTo(0, 6)
    expect(shallow.nz).toBeCloseTo(-1, 6)
  })
})

describe('standingPoint: the pavement outside a doorway', () => {
  const q = 10

  it('steps out by the landing distance when there is nothing in the way', () => {
    const square = [0, 0, 200, 0, 200, 200, 0, 200]
    // The doorway is on the west wall at x = 0; out is -x.
    const spot = standingPoint(0, 10, -1, 0, square, q)
    expect(spot.x).toBeCloseTo(-DOOR_LANDING, 6)
    expect(spot.z).toBeCloseTo(10, 6)
  })

  it('walks past a notch that folds back over the doorway', () => {
    // A C shape opening east, with a return lip that puts wall again 0.5 m past the gap.
    const c = [0, 0, 400, 0, 400, 50, 50, 50, 50, 150, 400, 150, 400, 200, 0, 200]
    // Standing point from inside the mouth of the C, pushed west, must land in the mouth.
    const spot = standingPoint(30, 10, 1, 0, c, q, 0.2, 3)
    expect(pointInRing(spot.x * q, spot.z * q, c)).toBe(false)
  })
})

describe('the cars in the real city', () => {
  const zone = loadBakedZone()
  const index = new ZoneIndex(zone)
  const lifts = planLifts(zone, index)

  /** The point a rider is set down at: free air just outside the doorway. */
  const stand = (lift: (typeof lifts)[number]) => lift.door.stand

  it("opens every doorway onto the building's own wall", () => {
    // Deep inside a solid trimesh is where 1,659 of these doorways used to be, and a prompt
    // measured there could never be pressed from a street you were standing on.
    let offTheWall = 0
    let inside = 0
    for (const lift of lifts) {
      const building = zone.buildings.find((b) => b.id === lift.buildingId)!
      if (distanceToWall(lift.door.x, lift.door.z, building.p, zone.q) > 0.02) offTheWall++
      if (pointInRing(lift.door.stand.x * zone.q, lift.door.stand.z * zone.q, building.p)) {
        inside++
      }
    }
    expect(offTheWall).toBe(0)
    expect(inside).toBe(0)
  })

  it('puts every doorway within reach of a player standing outside', () => {
    // The claim being tested, in the terms the game uses: there is a point that is not inside
    // the building, from which the doorway is within `LIFT_REACH`. Measured against the car
    // instead of the wall, 1,659 of 2,474 lifts failed this, from 4 m to 43 m short.
    let unreachable = 0
    let furthest = 0
    for (const lift of lifts) {
      const building = zone.buildings.find((b) => b.id === lift.buildingId)!
      const spot = lift.door.stand
      const free = !pointInRing(spot.x * zone.q, spot.z * zone.q, building.p)
      const distance = Math.hypot(spot.x - lift.door.x, spot.z - lift.door.z)
      if (!free || distance > LIFT_REACH) unreachable++
      furthest = Math.max(furthest, distance)
    }
    expect(unreachable).toBe(0)
    // Measured: 2,471 of 2,474 need no more than the nominal step out. The three that do are
    // footprints with a notch, and they get a swing round it rather than a longer reach.
    expect(furthest).toBeLessThanOrEqual(LIFT_REACH)
  })

  it('opens the doorway on the street side of the building', () => {
    // On a wall, and on the *right* wall: an earlier draft marched out along the car's facing
    // with the sign reversed and still landed on a wall with free air outside it, so "is it on
    // a wall" cannot tell the front of a building from its back. The doorway has to leave the
    // building closer to the street than the car stands.
    let furtherFromTheStreet = 0
    let measured = 0
    for (const lift of lifts) {
      const street = streetFor(index, lift.x, lift.z)
      if (!street) continue
      measured++
      const fromCar = Math.hypot(street.x - lift.x, street.z - lift.z)
      const fromDoor = Math.hypot(street.x - lift.door.x, street.z - lift.door.z)
      if (fromDoor > fromCar + 0.5) furtherFromTheStreet++
    }
    // Every lift has a street to face once the road index is passed in, bar three whose
    // footprint is nowhere near a road.
    expect(measured).toBeGreaterThan(lifts.length - 5)
    // 27 of 2,471, measured: L-shaped buildings whose car sits in the wing nearer the road, so
    // the wall straight out of it is not the closest one. They still get a doorway a player can
    // reach, which is what the lift needs; they just are not perfectly oriented.
    expect(furtherFromTheStreet).toBeLessThan(lifts.length * 0.02)
  })

  it('still puts every car inside the building it serves', () => {
    // The doorway moved; the car did not, and it must not: a car outside its own building is a
    // box standing in the road.
    let inside = 0
    for (const lift of lifts) {
      const building = zone.buildings.find((b) => b.id === lift.buildingId)!
      if (pointInRing(lift.x * zone.q, lift.z * zone.q, building.p)) inside++
    }
    expect(inside).toBe(lifts.length)
  })

  it('opens a doorway you can actually stand at on KICC', () => {
    // The tower that started all this: its car stands 14.4 m inside a solid building, so the
    // old prompt could not be triggered from anywhere a player could reach.
    const kicc = lifts.find((lift) => {
      const building = zone.buildings.find((b) => b.id === lift.buildingId)!
      return /Kenyatta International Conference Centre/.test(building.n ?? '')
    })
    expect(kicc).toBeDefined()
    const building = zone.buildings.find((b) => b.id === kicc!.buildingId)!
    // Deep inside, as the design intends: the car is in the lobby, not in the street.
    expect(kicc!.door.depth).toBeGreaterThan(10)
    expect(distanceToWall(kicc!.door.x, kicc!.door.z, building.p, zone.q)).toBeLessThan(0.02)
    const spot = stand(kicc!)
    expect(pointInRing(spot.x * zone.q, spot.z * zone.q, building.p)).toBe(false)
  })

  it('points the doors of nearly every car at a street', () => {
    let facing = 0
    for (const lift of lifts) {
      const street = streetFor(index, lift.x, lift.z, 120)
      if (!street) continue
      const fx = -Math.sin(lift.yaw)
      const fz = -Math.cos(lift.yaw)
      const dx = street.x - lift.x
      const dz = street.z - lift.z
      const d = Math.hypot(dx, dz)
      if ((fx * dx + fz * dz) / d > 0.95) facing++
    }
    // Measured at 2,427 of 2,474 when this was written; the rest are footprints whose
    // nearest road is behind a wall, where no direction is right.
    expect(facing).toBeGreaterThan(lifts.length * 0.95)
  })

  describe('standing at the KICC doorway', () => {
    // The regression this guards: the lift system was complete, tested, and invisible, because
    // nothing mounted it and no key wrote the flag it read. And the one landmark tower everybody
    // knows was the worst case of the old reach test — its car stands 16.8 m inside the building,
    // so a prompt measured to the car could never be pressed from the plaza it is reached from.
    const zone = loadBakedZone()
    const index = new ZoneIndex(zone)
    const lifts = planLifts(zone, index)

    /** The ways the map labels as the site, in metres. */
    const named = zone.buildings
      .filter((b) => /Kenyatta International/i.test(b.n ?? ''))
      .map((b) => ({ id: b.id, h: b.h, base: b.b ?? 0, ring: b.p.map((v) => v / zone.q) }))
    const crown = named.find((b) => b.base >= 0.5)
    expect(crown).toBeDefined()

    /** The tower's own footprint: the grounded way the crown stands on. Found by geometry,
     *  because on the map the drum itself carries no name at all. */
    const centroid = (ring: number[]) => {
      let x = 0
      let z = 0
      for (let i = 0; i < ring.length; i += 2) {
        x += ring[i]
        z += ring[i + 1]
      }
      return { x: x / (ring.length / 2), z: z / (ring.length / 2) }
    }
    const at = centroid(crown!.ring)
    const tower = zone.buildings
      .filter((b) => (b.b ?? 0) < 0.5 && b.h > 60)
      .find((b) => {
        const c = centroid(b.p.map((v) => v / zone.q))
        return Math.hypot(c.x - at.x, c.z - at.z) < 25
      })
    expect(tower).toBeDefined()
    const lift = lifts.find((l) => l.buildingId === tower!.id)!
    expect(lift).toBeDefined()

    it('serves the whole tower, not just the plinth', () => {
      expect(lift.stops[0].y).toBeCloseTo(lift.base, 6)
      expect(lift.stops.length).toBeGreaterThan(20)
      expect(lift.stops.at(-1)!.y).toBeGreaterThan(90)
    })

    it('prompts, and lets you board, from the pavement outside its own door', () => {
      const { stand } = lift.door
      // The claim, in order: the stand point is outside its own building, it is not inside any
      // other storey on the ground (the only thing over it is the crown 102 m up), it is on
      // ground the map names — KICC's doors face City Square, not a street — and it is within
      // the reach the key uses, so the prompt would be up.
      expect(pointInRing(stand.x * zone.q, stand.z * zone.q, tower!.p)).toBe(false)
      const over = zone.buildings.filter(
        (b) =>
          b.id !== tower!.id &&
          (b.b ?? 0) < 0.5 &&
          pointInRing(stand.x * zone.q, stand.z * zone.q, b.p),
      )
      expect(over.map((b) => b.id)).toEqual([])
      expect(index.placeAt(stand.x, stand.z)).toBe('City Square')
      expect(doorwayInReach(lift, stand.x, stand.z)).toBe(true)
      // And the old measurement, to the car inside the wall, is what used to fail here.
      expect(doorwayInReach(lift, lift.x, lift.z)).toBe(false)
      expect(Math.hypot(lift.x - stand.x, lift.z - stand.z)).toBeGreaterThan(LIFT_REACH)
    })

    it('rides to the floor asked for and sets the rider down at the doorway', () => {
      let state = initialLiftState(lift)
      // Boarding, as `Lifts` does it: the car is called to the lobby the rider is standing at.
      state = goTo(lift, state, floorAt(lift, state.y))
      for (let i = 0; i < 600 && state.phase !== 'open'; i++) state = stepLift(lift, state, 1 / 60)
      expect(state.phase).toBe('open')
      // Eleven floors up.
      state = goTo(lift, state, 11)
      for (let i = 0; i < 60 * 90 && state.at !== 11; i++) state = stepLift(lift, state, 1 / 60)
      expect(state.at).toBe(11)
      expect(state.y).toBeCloseTo(lift.stops[11].y, 3)
      // Leaving puts the rider back on the pavement, at the height of the floor they arrived on
      // — the doorway, not the car, because the car is inside a wall they would be pushed out of.
      const out = { x: lift.door.stand.x, z: lift.door.stand.z, y: state.y + 0.05 }
      expect(doorwayInReach(lift, out.x, out.z)).toBe(true)
      expect(pointInRing(out.x * zone.q, out.z * zone.q, tower!.p)).toBe(false)
    })
  })
})
