/**
 * Nairobi Fare & Delivery Missions: the optional loop that pays you for driving people and
 * parcels across the CBD.
 *
 * Nothing here knows about three.js, React or the DOM — the module is a queue of legs and a
 * rule for what each leg pays, so it runs in a test as happily as in the game. `world/FareMissions.tsx`
 * draws the rings and decides when the player has actually arrived; `ui/Hud.tsx` prints the
 * wallet and the next destination. Both read this file, neither owns the map.
 *
 * The loop, in the order a driver meets it:
 *
 *  1. A glowing green ring stands at each iconic spot (KICC, Kencom, Uhuru Park, the Railway
 *     Station, Archives, Globe Roundabout). Roll into any of them and the fare starts — that is
 *     the whole of the tutorial.
 *  2. The drop-off beacon appears somewhere else across the mapped city. Stop inside it — a
 *     vehicle that is still rolling at 25 km/h has not delivered anybody.
 *  3. The shillings land in the wallet (`state/gameStore.ts`) and the next ring is queued at the
 *     spot you just dropped at, so the job keeps running until you turn it off.
 *
 * Every leg is optional and nothing blocks the world if the player never touches a ring.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getLandmark } from '../config/landmarks'
import { WORLD_ORIGIN } from '../config/zones'
import type { VehicleKind } from '../config/vehicles'
import { createProjection } from '../core/geo'

const projection = createProjection(WORLD_ORIGIN)

/**
 * What a fare pays, before the distance and the vehicle are taken into account: a flag-down,
 * the Nairobi "nganya rate" a short hop costs.
 */
export const FARE_FLAG_DOWN_KES = 90
/** Shillings per kilometre, straight-line. Real matatu stages are cheaper per km; a fare is not. */
export const FARE_PER_KM_KES = 220
/** Payouts are quoted in tens of shillings, because nobody hands over a one-shilling coin. */
export const FARE_STEP_KES = 10

/**
 * What each way of crossing the city is worth per kilometre.
 *
 * A boda is cheaper to ride and weaves through traffic, so it earns less per leg; an nganya
 * carries twelve people and keeps the whole fare; on foot you are the courier, and a courier on
 * foot is paid half.
 */
export const FARE_RATES: Record<VehicleKind | 'foot', number> = {
  foot: 0.5,
  boda: 0.8,
  // A passenger on the pillion of a sportbike is not comfortable, and knows it: the rate sits under a
  // matatu's, and only just above a car's, because it can thread the jam on Mombasa Road.
  superbike: 1.05,
  car: 1,
  matatu: 1.15,
  nganya: 1.3,
}

/** Metres from a ring's centre that count as being inside it. Rings are wide: a bus needs room. */
export const PICKUP_RING_RADIUS_M = 11
/** Metres from a beacon that count as having delivered. A little more generous than the ring. */
export const DROP_ZONE_RADIUS_M = 15
/** Faster than this (m/s, about 6 km/h) and the vehicle is still rolling, not delivered. */
export const DELIVERY_SPEED_MPS = 1.8
/** How far a pickup ring may be from where the player is standing before the queue ignores it. */
export const NEAREST_RING_LIMIT_M = 400

/**
 * The spots a fare starts or ends at, in the order the queue walks them.
 *
 * These are teleport landmarks, so the coordinates are real WGS84 positions that
 * `config/landmarks.test.ts` already proves are open ground — a ring inside a wall would be the
 * one bug that makes the whole loop unfinishable.
 */
const FARE_LANDMARKS = [
  'kicc',
  'kencom',
  'railway-station',
  'uhuru-park',
  'archives',
  'globe',
] as const

export interface FareSpot {
  id: string
  name: string
  x: number
  z: number
}

/** The mapped CBD spots, projected into game metres once, at load. */
export const FARE_SPOTS: readonly FareSpot[] = FARE_LANDMARKS.map((id) => {
  const landmark = getLandmark(id)
  if (!landmark) throw new Error(`config/landmarks.ts has no fare spot '${id}'`)
  const [x, z] = projection.toWorld(landmark.spawn.lat, landmark.spawn.lon)
  return { id, name: landmark.name, x, z }
})

/** A leg of the loop: where to collect, where to go, and what that is worth. */
export interface FareLeg {
  pickup: FareSpot
  drop: FareSpot
  /** Straight-line metres between the two. The route the map draws may be longer. */
  distance: number
}

/** 'pickup' means a ring is waiting to be entered; 'aboard' means a fare is in the vehicle. */
export type FareStage = 'pickup' | 'aboard'

/** Everything the loop remembers between frames. Plain data, so a test can build it by hand. */
export interface FareProgress {
  /** Whether the player is working. Off still shows the rings: rolling into one starts work. */
  on: boolean
  stage: FareStage
  pickupId: string
  dropId: string
  /** Legs completed on this device, kept as the score of the loop. */
  trips: number
  /** Shillings earned on this device. The wallet itself lives in gameStore.ts. */
  earned: number
}

export const IDLE_PROGRESS: FareProgress = {
  on: false,
  stage: 'pickup',
  pickupId: FARE_SPOTS[0]!.id,
  dropId: FARE_SPOTS[1 % FARE_SPOTS.length]!.id,
  trips: 0,
  earned: 0,
}

export function spotById(id: string): FareSpot {
  return FARE_SPOTS.find((spot) => spot.id === id) ?? FARE_SPOTS[0]!
}

/** Where a fare goes next: the queue walks the list, so a job never ends where it started. */
export function nextSpotId(afterId: string): string {
  const at = FARE_SPOTS.findIndex((spot) => spot.id === afterId)
  return FARE_SPOTS[(at + 1 + FARE_SPOTS.length) % FARE_SPOTS.length]!.id
}

export function distanceBetween(from: FareSpot, to: FareSpot): number {
  return Math.hypot(to.x - from.x, to.z - from.z)
}

/** The leg the player is working, resolved from the ids the store holds. */
export function legOf(progress: FareProgress): FareLeg {
  const pickup = spotById(progress.pickupId)
  const drop = spotById(progress.dropId)
  return { pickup, drop, distance: distanceBetween(pickup, drop) }
}

/** The nearest spot to a point, or null when the whole mapped city is further than the limit. */
export function nearestSpot(at: { x: number; z: number }): FareSpot | null {
  let best: FareSpot | null = null
  let bestDistance = NEAREST_RING_LIMIT_M
  for (const spot of FARE_SPOTS) {
    const distance = Math.hypot(spot.x - at.x, spot.z - at.z)
    if (distance < bestDistance) {
      best = spot
      bestDistance = distance
    }
  }
  return best
}

/**
 * What one leg pays, in shillings: flag-down plus per-kilometre, scaled by the vehicle and
 * rounded down to a ten. Deterministic, so a test can quote the number and so does the HUD.
 */
export function farePayout(distance: number, mode: VehicleKind | 'foot'): number {
  const rate = FARE_RATES[mode] ?? 1
  const gross = (FARE_FLAG_DOWN_KES + (distance / 1000) * FARE_PER_KM_KES) * rate
  return Math.max(FARE_STEP_KES, Math.floor(gross / FARE_STEP_KES) * FARE_STEP_KES)
}

/** The mode a fare is being worked in, from what the player is sitting on right now. */
export function fareModeOf(driving: VehicleKind | null): VehicleKind | 'foot' {
  return driving ?? 'foot'
}

/** The coin count a wallet is worth lives in `state/gameStore.ts`, next to the wallet itself. */

/**
 * Accept a fare: the ring the player rolled into becomes the pickup, and the drop is queued
 * straight away so the beacon appears with the passenger, not a second later.
 */
export function boardFare(progress: FareProgress, ringId: string): FareProgress {
  const pickupId = FARE_SPOTS.some((spot) => spot.id === ringId) ? ringId : progress.pickupId
  return {
    ...progress,
    on: true,
    stage: 'aboard',
    pickupId,
    dropId: nextSpotId(pickupId),
  }
}

/**
 * Work the next leg. The queue restarts at the spot the player just dropped at, which is both
 * how a real cab finds its next job and why the beacon is never behind them.
 */
export function queueNextFare(progress: FareProgress): FareProgress {
  // Where the last fare left them is where the next one starts: the driver is already there.
  const pickupId = progress.dropId
  return { ...progress, stage: 'pickup', pickupId, dropId: nextSpotId(pickupId) }
}

/** Ask for a fare from wherever the player stands, used by the mission toggle. */
export function startFare(progress: FareProgress, at: { x: number; z: number }): FareProgress {
  const pickupId = nearestSpot(at)?.id ?? progress.pickupId
  // Not `queueNextFare`, which sends the player to wherever the *last* leg ended: pressing the
  // toggle in a park should ask for the ring nearest that park.
  return { ...progress, on: true, stage: 'pickup', pickupId, dropId: nextSpotId(pickupId) }
}

/** Call it off. The rings stay on the map, dimmed, waiting for the next time. */
export function stopFare(progress: FareProgress): FareProgress {
  return { ...progress, on: false, stage: 'pickup' }
}

export interface FareOutcome {
  progress: FareProgress
  /** What the leg paid, in shillings. */
  payout: number
  /** The fare that just ended, for the toast that names the drop-off. */
  leg: FareLeg
}

/**
 * Deliver: get paid and be sent on. `mode` is what the player is riding, because a boda and a
 * matatu do not charge the same for the same journey.
 */
export function deliverFare(progress: FareProgress, mode: VehicleKind | 'foot'): FareOutcome {
  const leg = legOf(progress)
  const payout = farePayout(leg.distance, mode)
  const done: FareProgress = {
    ...progress,
    trips: progress.trips + 1,
    earned: progress.earned + payout,
  }
  return { progress: queueNextFare(done), payout, leg }
}

/** Has this player arrived, and — for a drop-off — have they actually stopped? */
export function insideRing(
  at: { x: number; z: number },
  centre: { x: number; z: number },
  radius: number,
): boolean {
  return Math.hypot(at.x - centre.x, at.z - centre.z) <= radius
}

/**
 * The one decision the frame loop asks for: given where the player is and what stage the fare is
 * at, has anything happened? Kept pure so the arrival rules are testable without a world.
 *
 * Any ring starts a fare, not only the one the queue is pointing at. That is what makes the loop
 * feel like the city rather than a mission marker: change your mind mid-drive, roll into Kencom's
 * ring on the way past, and the job you are working is the one you got into at Kencom.
 */
export function fareStep(
  progress: FareProgress,
  player: { x: number; z: number; speed: number },
  mode: VehicleKind | 'foot',
): FareOutcome | FareProgress | null {
  if (progress.stage === 'pickup') {
    const entered = FARE_SPOTS.find((spot) => insideRing(player, spot, PICKUP_RING_RADIUS_M))
    return entered ? boardFare(progress, entered.id) : null
  }
  const leg = legOf(progress)
  if (insideRing(player, leg.drop, DROP_ZONE_RADIUS_M) && player.speed <= DELIVERY_SPEED_MPS) {
    return deliverFare(progress, mode)
  }
  return null
}

/** The stored shape of the loop, with the actions the buttons and the rings call. */
export interface FareState extends FareProgress {
  /** Ring entered, or the toggle pressed with a ring already waiting. */
  board: (ringId: string) => void
  /** Paid out. Returns the shillings so the caller can also put them in the wallet. */
  deliver: (mode: VehicleKind | 'foot') => FareOutcome | null
  /** The toggle: start working from where the player is, or call the whole thing off. */
  toggle: (at: { x: number; z: number }) => boolean
  stop: () => void
  reset: () => void
}

/**
 * Read a saved payload without trusting it: a hand-edited localStorage entry must not be able to
 * put the queue on a spot that does not exist, or claim the player is aboard a fare nobody booked.
 */
export function normalizeFareProgress(saved: unknown): FareProgress {
  const raw = saved && typeof saved === 'object' ? (saved as Partial<FareProgress>) : {}
  const known = (id: unknown, fallback: string): string =>
    FARE_SPOTS.some((spot) => spot.id === id) ? (id as string) : fallback
  const count = (value: unknown): number =>
    Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0
  const pickupId = known(raw.pickupId, IDLE_PROGRESS.pickupId)
  // A saved queue that points the drop at the pickup would pay out for standing still, so the two
  // ends are checked against each other and not only against the list of spots.
  const savedDrop = known(raw.dropId, nextSpotId(pickupId))
  return {
    on: raw.on === true,
    stage: raw.stage === 'aboard' ? 'aboard' : 'pickup',
    pickupId,
    dropId: savedDrop === pickupId ? nextSpotId(pickupId) : savedDrop,
    trips: count(raw.trips),
    earned: count(raw.earned),
  }
}

/** Progress, and nothing fast-changing: where the player is and what the ring costs is in here too. */
export const useFares = create<FareState>()(
  persist(
    (set, get) => ({
      ...IDLE_PROGRESS,

      board: (ringId) => set((state) => boardFare(state, ringId)),

      deliver: (mode) => {
        const state = get()
        if (state.stage !== 'aboard') return null
        const outcome = deliverFare(state, mode)
        set(outcome.progress)
        return outcome
      },

      toggle: (at) => {
        const started = !get().on
        set((state) => (started ? startFare(state, at) : stopFare(state)))
        return started
      },

      stop: () => set((state) => stopFare(state)),

      reset: () => set({ ...IDLE_PROGRESS }),
    }),
    {
      name: 'kanairo-fares',
      version: 1,
      // Where the queue is and what it has paid are worth keeping; nothing else is.
      partialize: (state) => ({
        on: state.on,
        stage: state.stage,
        pickupId: state.pickupId,
        dropId: state.dropId,
        trips: state.trips,
        earned: state.earned,
      }),
      merge: (saved, current) => ({ ...current, ...normalizeFareProgress(saved) }),
    },
  ),
)
