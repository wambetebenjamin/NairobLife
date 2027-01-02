/**
 * The fare loop's rules, tested as arithmetic.
 *
 * What matters here is not that a ring glows — that is a screenshot — but that the queue cannot
 * wedge itself: a leg whose drop is also its pickup would pay out for sitting still, a payout that
 * is not a round number of shillings cannot be printed as text a driver believes, and a saved
 * progress object written by hand must not be able to put the player aboard a fare that does not
 * exist. The spots are checked against the baked map too, because a ring inside a building is an
 * unfinishable job, not a cosmetic one.
 */
import { describe, expect, it } from 'vitest'
import { ZoneIndex } from '../world/zone/zoneIndex'
import { loadBakedZone } from '../testing/zoneFixture'
import {
  DELIVERY_SPEED_MPS,
  DROP_ZONE_RADIUS_M,
  FARE_RATES,
  FARE_SPOTS,
  FARE_STEP_KES,
  IDLE_PROGRESS,
  PICKUP_RING_RADIUS_M,
  boardFare,
  deliverFare,
  distanceBetween,
  farePayout,
  fareModeOf,
  fareStep,
  legOf,
  nearestSpot,
  nextSpotId,
  normalizeFareProgress,
  spotById,
  startFare,
  stopFare,
  useFares,
  type FareProgress,
} from './fareMissions'

const PROGRESS: FareProgress = { ...IDLE_PROGRESS, on: true, trips: 3, earned: 900 }

describe('the fare spots are places a driver can reach', () => {
  const file = loadBakedZone()
  const index = new ZoneIndex(file)

  it('are the iconic CBD places the prompt asked for, and more', () => {
    const ids = FARE_SPOTS.map((spot) => spot.id)
    // KICC, Kencom, Uhuru Park and the Railway Station are named in the brief; the queue needs a
    // couple more to look like a city rather than a round trip.
    for (const id of ['kicc', 'kencom', 'uhuru-park', 'railway-station']) {
      expect(ids, `no fare spot for ${id}`).toContain(id)
    }
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.length).toBeGreaterThanOrEqual(5)
  })

  it.each(FARE_SPOTS.map((spot) => [spot.id, spot] as const))(
    '%s stands on open ground beside a mapped street',
    (_id, spot) => {
      expect(Number.isFinite(spot.x) && Number.isFinite(spot.z)).toBe(true)
      const { minX, maxX, minZ, maxZ } = index.bounds
      expect(spot.x).toBeGreaterThan(minX + 10)
      expect(spot.x).toBeLessThan(maxX - 10)
      expect(spot.z).toBeGreaterThan(minZ + 10)
      expect(spot.z).toBeLessThan(maxZ - 10)
      // The ring has to be reachable: no footprint under its centre.
      expect(index.buildingAt(spot.x, spot.z), `${spot.name} is inside a building`).toBeUndefined()
      // And a road within a short walk, or no vehicle would ever roll into it.
      let roads = 0
      index.roadsNear(spot.x, spot.z, 60, () => roads++)
      expect(roads, `${spot.name} has no street within 60 m`).toBeGreaterThan(0)
      expect(spot.name.length, `${spot.id} has no name to print`).toBeGreaterThan(2)
    },
  )

  it('are spread across the mapped city, not clustered on one corner', () => {
    // The city is about 1.6 km from the Expressway side to Archives, and the queue is meant to walk
    // the whole of it rather than circle one roundabout.
    let furthest = 0
    for (const a of FARE_SPOTS)
      for (const b of FARE_SPOTS) furthest = Math.max(furthest, distanceBetween(a, b))
    expect(furthest).toBeGreaterThan(900)
    // Kencom and the Archives really are two blocks apart, which is fine — but no two rings may be
    // close enough that a driver could not tell which one they just drove into.
    for (const a of FARE_SPOTS) {
      const nearest = Math.min(
        ...FARE_SPOTS.filter((b) => b !== a).map((b) => distanceBetween(a, b)),
      )
      expect(nearest, `${a.name} is on top of another spot`).toBeGreaterThan(
        3 * PICKUP_RING_RADIUS_M,
      )
    }
  })
})

describe('the queue', () => {
  it('walks the list so a job never ends where it started', () => {
    for (const spot of FARE_SPOTS) {
      const next = nextSpotId(spot.id)
      expect(next).not.toBe(spot.id)
      expect(FARE_SPOTS.some((s) => s.id === next)).toBe(true)
    }
    // Following it far enough must visit every spot, and come back round.
    let id = FARE_SPOTS[0]!.id
    const seen = new Set<string>()
    for (let leg = 0; leg < FARE_SPOTS.length; leg++) {
      seen.add(id)
      id = nextSpotId(id)
    }
    expect(seen.size).toBe(FARE_SPOTS.length)
    expect(id).toBe(FARE_SPOTS[0]!.id)
  })

  it('boards the ring the player entered and books the drop straight away', () => {
    const boarded = boardFare(IDLE_PROGRESS, 'kencom')
    expect(boarded).toMatchObject({ on: true, stage: 'aboard', pickupId: 'kencom' })
    expect(boarded.dropId).not.toBe('kencom')
    // A ring id nobody knows about cannot hijack the queue.
    expect(boardFare(IDLE_PROGRESS, 'somewhere-else').pickupId).toBe(IDLE_PROGRESS.pickupId)
  })

  it('starts from whichever ring is nearest the player', () => {
    const atRail = FARE_SPOTS.find((spot) => spot.id === 'railway-station')!
    expect(nearestSpot(atRail)?.id).toBe('railway-station')
    const started = startFare(IDLE_PROGRESS, atRail)
    expect(started.on).toBe(true)
    expect(started.stage).toBe('pickup')
    expect(started.dropId).not.toBe(started.pickupId)
    // Nowhere near a spot at all: the queue keeps its old head rather than inventing one.
    expect(nearestSpot({ x: 90_000, z: 90_000 })).toBeNull()
    const stranded = startFare(PROGRESS, { x: 90_000, z: 90_000 })
    expect(stranded.pickupId).toBe(PROGRESS.pickupId)
  })

  it('queues the next destination the moment one is delivered', () => {
    const aboard = boardFare(IDLE_PROGRESS, 'kicc')
    const leg = legOf(aboard)
    const { progress, payout, leg: done } = deliverFare(aboard, 'car')
    expect(payout).toBeGreaterThan(0)
    expect(done.pickup.id).toBe(leg.pickup.id)
    // You keep the job where the last one ended, which is both how a cab works and why the ring
    // is always ahead of the driver rather than behind them.
    expect(progress.pickupId).toBe('kencom')
    expect(progress.dropId).toBe(nextSpotId('kencom'))
    expect(progress.stage).toBe('pickup')
    expect(progress.trips).toBe(1)
    expect(progress.earned).toBe(payout)
    expect(progress.on).toBe(true)
  })

  it('stops without forgetting what it earned', () => {
    const stopped = stopFare(PROGRESS)
    expect(stopped).toMatchObject({ on: false, stage: 'pickup', trips: 3, earned: 900 })
  })
})

describe('what a fare pays', () => {
  it('rises with the distance and is always a round number of shillings', () => {
    const short = farePayout(300, 'car')
    const long = farePayout(3000, 'car')
    expect(long).toBeGreaterThan(short)
    for (const metres of [0, 120, 780, 2400, 12_000]) {
      const payout = farePayout(metres, 'car')
      expect(payout % FARE_STEP_KES, `${metres} m paid ${payout}`).toBe(0)
      expect(payout).toBeGreaterThanOrEqual(FARE_STEP_KES)
    }
  })

  it('pays a different rate for every way across town', () => {
    const metres = 1200
    const by = (mode: keyof typeof FARE_RATES) => farePayout(metres, mode)
    expect(by('boda')).toBeLessThan(by('car'))
    expect(by('car')).toBeLessThan(by('nganya'))
    expect(by('foot')).toBeLessThan(by('boda'))
    // Every vehicle the game owns must have a rate, or the payout would silently default to 1.
    for (const kind of ['car', 'boda', 'matatu', 'nganya'] as const) {
      expect(FARE_RATES[kind], `no fare rate for ${kind}`).toBeGreaterThan(0)
    }
    expect(fareModeOf(null)).toBe('foot')
    expect(fareModeOf('nganya')).toBe('nganya')
  })
})

describe('arrival', () => {
  it('only counts inside the ring, and only a stopped vehicle at the drop', () => {
    const aboard = boardFare(IDLE_PROGRESS, 'kicc')
    const drop = legOf(aboard).drop
    const onTop = { x: drop.x, z: drop.z, speed: 0 }
    const rolling = { x: drop.x, z: drop.z, speed: DELIVERY_SPEED_MPS + 0.1 }
    const away = { x: drop.x + DROP_ZONE_RADIUS_M + 5, z: drop.z, speed: 0 }
    expect(fareStep(aboard, away, 'car')).toBeNull()
    expect(fareStep(aboard, rolling, 'car')).toBeNull()
    const outcome = fareStep(aboard, onTop, 'car')
    expect(outcome).not.toBeNull()
    expect((outcome as { payout: number }).payout).toBeGreaterThan(0)
  })

  it('hands the player the next pickup when they roll into a ring', () => {
    const pickup = legOf(IDLE_PROGRESS).pickup
    const step = fareStep(IDLE_PROGRESS, { x: pickup.x, z: pickup.z, speed: 12 }, 'car')
    expect(step).toMatchObject({ stage: 'aboard', on: true, pickupId: pickup.id })
    // And nothing at all when they are nowhere near it.
    expect(
      fareStep(
        IDLE_PROGRESS,
        { x: pickup.x + PICKUP_RING_RADIUS_M + 20, z: pickup.z, speed: 12 },
        'car',
      ),
    ).toBeNull()
  })

  it('lets any ring start a fare, not only the one the queue is pointing at', () => {
    // The brief's whole promise: roll into a green ring and the job is yours. A player who ignores
    // the queued one and takes the next corner's gets that job instead, not a dead ring.
    const queued = { ...IDLE_PROGRESS, on: true }
    const elsewhere = FARE_SPOTS.find((spot) => spot.id !== legOf(queued).pickup.id)!
    const step = fareStep(queued, { x: elsewhere.x, z: elsewhere.z, speed: 8 }, 'boda')
    expect(step).toMatchObject({ on: true, stage: 'aboard', pickupId: elsewhere.id })
    expect((step as FareProgress).dropId).toBe(nextSpotId(elsewhere.id))
  })

  it('gives a ring that a bus can use, and a drop zone a little wider', () => {
    expect(PICKUP_RING_RADIUS_M).toBeGreaterThan(6)
    expect(DROP_ZONE_RADIUS_M).toBeGreaterThan(PICKUP_RING_RADIUS_M)
    // About 6 km/h: stopped, for anything a player would call stopping.
    expect(DELIVERY_SPEED_MPS * 3.6).toBeLessThan(10)
  })
})

describe('a save file is not trusted', () => {
  it('repairs junk into a playable queue', () => {
    expect(normalizeFareProgress(null)).toEqual(IDLE_PROGRESS)
    expect(normalizeFareProgress('nonsense')).toEqual(IDLE_PROGRESS)
    expect(
      normalizeFareProgress({
        on: 'yes',
        stage: 'somewhere',
        pickupId: 'not-a-spot',
        dropId: 'not-a-spot',
        trips: -4,
        earned: 1.5,
      }),
    ).toEqual({
      on: false,
      stage: 'pickup',
      pickupId: IDLE_PROGRESS.pickupId,
      dropId: nextSpotId(IDLE_PROGRESS.pickupId),
      trips: 0,
      earned: 0,
    })
  })

  it('refuses a leg whose drop is its pickup, which would pay for standing still', () => {
    const cheated = normalizeFareProgress({
      on: true,
      stage: 'aboard',
      pickupId: 'kencom',
      dropId: 'kencom',
      trips: 40,
      earned: 9_000,
    })
    expect(cheated.dropId).not.toBe(cheated.pickupId)
    expect(cheated).toMatchObject({ on: true, stage: 'aboard', trips: 40, earned: 9_000 })
  })

  it('keeps a queue that was left aboard', () => {
    const saved = normalizeFareProgress(boardFare(IDLE_PROGRESS, 'uhuru-park'))
    expect(saved).toEqual(boardFare(IDLE_PROGRESS, 'uhuru-park'))
    expect(spotById(saved.dropId).id).toBe(saved.dropId)
  })
})

describe('the store', () => {
  const at = FARE_SPOTS[0]!

  it('toggles the job on from where the player stands', () => {
    useFares.getState().reset()
    expect(useFares.getState().on).toBe(false)
    expect(useFares.getState().toggle(at)).toBe(true)
    expect(useFares.getState().on).toBe(true)
    expect(useFares.getState().stage).toBe('pickup')
    expect(useFares.getState().toggle(at)).toBe(false)
    expect(useFares.getState().on).toBe(false)
  })

  it('pays exactly once per leg, and only when somebody is aboard', () => {
    useFares.getState().reset()
    expect(useFares.getState().deliver('car')).toBeNull()
    useFares.getState().board('kicc')
    const first = useFares.getState().deliver('boda')
    expect(first).not.toBeNull()
    expect(first?.payout).toBe(farePayout(first!.leg.distance, 'boda'))
    // The same leg cannot be delivered twice: the queue has already moved on.
    expect(useFares.getState().deliver('boda')).toBeNull()
    expect(useFares.getState().trips).toBe(1)
    expect(useFares.getState().earned).toBe(first?.payout)
  })

  it('keeps the wallet out of itself', () => {
    // The money lives in gameStore so the HUD, the pause menu and a later shop all read one number.
    useFares.getState().reset()
    expect(Object.keys(useFares.getState())).toEqual(
      expect.arrayContaining(['on', 'stage', 'pickupId', 'dropId', 'trips', 'earned']),
    )
  })
})
