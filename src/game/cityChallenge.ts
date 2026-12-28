import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createProjection } from '../core/geo'
import { WORLD_ORIGIN } from '../config/zones'
import type { FootRoute } from './footRoute'

/** A short, entirely local sightseeing challenge built around real CBD landmark coordinates. */
export const CITY_STOPS = [
  { id: 'kencom', name: 'Kencom & the Hilton', lat: -1.28541, lon: 36.82516 },
  { id: 'archives', name: 'Kenya National Archives', lat: -1.28492, lon: 36.82632 },
  { id: 'jamia', name: 'Jamia Mosque', lat: -1.28313, lon: 36.82041 },
] as const

export const STOP_RADIUS_METRES = 20
const projection = createProjection(WORLD_ORIGIN)
export const CITY_STOP_WORLD = CITY_STOPS.map((stop) => {
  const [x, z] = projection.toWorld(stop.lat, stop.lon)
  return { ...stop, x, z }
})

export function normalizeCityProgress(persisted: unknown) {
  const saved =
    persisted && typeof persisted === 'object'
      ? (persisted as { active?: unknown; nextStop?: unknown; completedTours?: unknown })
      : {}
  return {
    active: saved.active === true,
    nextStop:
      Number.isInteger(saved.nextStop) && typeof saved.nextStop === 'number'
        ? Math.max(0, Math.min(CITY_STOPS.length - 1, saved.nextStop))
        : 0,
    completedTours:
      Number.isSafeInteger(saved.completedTours) &&
      typeof saved.completedTours === 'number' &&
      saved.completedTours >= 0
        ? saved.completedTours
        : 0,
  }
}

/** Straight-line navigation estimate in game metres; bearing is degrees clockwise from north. */
export function cityStopNavigation(from: { x: number; z: number }, to: { x: number; z: number }) {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const degrees = (Math.atan2(dx, -dz) * 180) / Math.PI
  return { distance: Math.hypot(dx, dz), bearing: (degrees + 360) % 360 }
}

export interface CityChallengeState {
  active: boolean
  nextStop: number
  completedTours: number
  guidance: FootRoute | null
  setGuidance: (guidance: FootRoute | null) => void
  start: () => void
  abandon: () => void
  arrive: () => void
  reset: () => void
}

export const useCityChallenge = create<CityChallengeState>()(
  persist(
    (set) => ({
      active: false,
      nextStop: 0,
      completedTours: 0,
      guidance: null,
      setGuidance: (guidance) => set({ guidance }),
      start: () => set({ active: true, nextStop: 0, guidance: null }),
      abandon: () => set({ active: false, nextStop: 0, guidance: null }),
      arrive: () =>
        set((state) => {
          const result = advanceCityTour(state.active, state.nextStop)
          return {
            active: result.active,
            nextStop: result.nextStop,
            completedTours: state.completedTours + Number(result.finished),
            guidance: null,
          }
        }),
      reset: () => set({ active: false, nextStop: 0, completedTours: 0, guidance: null }),
    }),
    {
      name: 'kanairo-city-progress',
      version: 1,
      partialize: ({ active, nextStop, completedTours }) => ({ active, nextStop, completedTours }),
      merge: (persisted, current) => ({
        ...current,
        ...normalizeCityProgress(persisted),
      }),
    },
  ),
)

/** Deterministic transition helper: the stop only counts while the tour is active. */
export function advanceCityTour(
  active: boolean,
  nextStop: number,
): { active: boolean; nextStop: number; finished: boolean } {
  if (!active || nextStop < 0 || nextStop >= CITY_STOPS.length)
    return { active, nextStop, finished: false }
  if (nextStop === CITY_STOPS.length - 1) return { active: false, nextStop: 0, finished: true }
  return { active: true, nextStop: nextStop + 1, finished: false }
}
