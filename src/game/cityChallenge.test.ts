import { describe, expect, it } from 'vitest'
import {
  advanceCityTour,
  cityStopNavigation,
  normalizeCityProgress,
  CITY_STOP_WORLD,
  CITY_STOPS,
  STOP_RADIUS_METRES,
} from './cityChallenge'

describe('CBD landmark tour', () => {
  it('uses three distinct, playable stops and a practical arrival radius', () => {
    expect(CITY_STOPS).toHaveLength(3)
    expect(new Set(CITY_STOPS.map((stop) => stop.id)).size).toBe(3)
    expect(
      CITY_STOP_WORLD.every((stop) => Number.isFinite(stop.x) && Number.isFinite(stop.z)),
    ).toBe(true)
    expect(STOP_RADIUS_METRES).toBeGreaterThan(5)
    expect(STOP_RADIUS_METRES).toBeLessThan(50)
  })

  it('restores only valid, bounded local progress', () => {
    expect(normalizeCityProgress(null)).toEqual({ active: false, nextStop: 0, completedTours: 0 })
    expect(normalizeCityProgress({ active: true, nextStop: 2, completedTours: 4 })).toEqual({
      active: true,
      nextStop: 2,
      completedTours: 4,
    })
    expect(normalizeCityProgress({ active: true, nextStop: 99, completedTours: -1 })).toEqual({
      active: true,
      nextStop: CITY_STOPS.length - 1,
      completedTours: 0,
    })
    expect(
      normalizeCityProgress({ nextStop: 1.5, completedTours: Number.MAX_SAFE_INTEGER + 1 }),
    ).toEqual({
      active: false,
      nextStop: 0,
      completedTours: 0,
    })
  })

  it('provides correct compass bearings and straight-line distance', () => {
    const origin = { x: 0, z: 0 }
    expect(cityStopNavigation(origin, { x: 0, z: -100 })).toEqual({ distance: 100, bearing: 0 })
    expect(cityStopNavigation(origin, { x: 100, z: 0 })).toEqual({ distance: 100, bearing: 90 })
    expect(cityStopNavigation(origin, { x: 0, z: 100 })).toEqual({ distance: 100, bearing: 180 })
    expect(cityStopNavigation(origin, { x: -100, z: 0 })).toEqual({ distance: 100, bearing: 270 })
  })

  it('advances in order and completes exactly at the final stop', () => {
    expect(advanceCityTour(true, 0)).toEqual({ active: true, nextStop: 1, finished: false })
    expect(advanceCityTour(true, 1)).toEqual({ active: true, nextStop: 2, finished: false })
    expect(advanceCityTour(true, 2)).toEqual({ active: false, nextStop: 0, finished: true })
  })

  it('does not advance an inactive or invalid tour', () => {
    expect(advanceCityTour(false, 0)).toEqual({ active: false, nextStop: 0, finished: false })
    expect(advanceCityTour(true, 3)).toEqual({ active: true, nextStop: 3, finished: false })
  })
})
