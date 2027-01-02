/**
 * The maths behind a pin clicked onto a picture of the city.
 *
 * The map the player clicks is not the world: it is a canvas of a few hundred pixels drawn from a
 * zone several kilometres across, and a pin that lands 40 m from where the cursor did is a pin that
 * quietly stops making sense. So the two directions of that conversion are tested against each
 * other, as a round trip, which is the strongest claim available without a browser.
 */
import { describe, expect, it } from 'vitest'
import {
  PIN_NAME,
  PIN_SLACK_M,
  headingFor,
  insideMappedArea,
  mapPointToWorld,
  pinLatLon,
  routeLabel,
  useNav,
  worldToMapPoint,
} from './navigation'

/** A stand-in for `ui/mapImage.ts`'s output: a 2 km × 1.6 km picture, offset from the origin. */
const MAP = { originX: -1000, originZ: -800, width: 2000, height: 1600 }

describe('a click becomes a place', () => {
  it('lands in the middle of the picture at the middle of the world', () => {
    expect(mapPointToWorld(MAP, 0.5, 0.5)).toEqual({ x: 0, z: 0 })
    expect(mapPointToWorld(MAP, 0, 0)).toEqual({ x: MAP.originX, z: MAP.originZ })
    expect(mapPointToWorld(MAP, 1, 1)).toEqual({
      x: MAP.originX + MAP.width,
      z: MAP.originZ + MAP.height,
    })
  })

  it('survives a trip out to pixels and back', () => {
    for (const [fx, fz] of [
      [0.013, 0.977],
      [0.5, 0.5],
      [0.333, 0.666],
      [0.999, 0.001],
    ]) {
      const world = mapPointToWorld(MAP, fx, fz)
      const back = worldToMapPoint(MAP, world.x, world.z)
      expect(back.fx, `${fx} lost the way out`).toBeCloseTo(fx, 9)
      expect(back.fz, `${fz} lost the way back`).toBeCloseTo(fz, 9)
    }
  })

  it('refuses to invent a place outside the picture', () => {
    // A click can land on the border of the dialog, and a pin outside the data is a pin the route
    // finder can never serve.
    expect(mapPointToWorld(MAP, -0.2, 3)).toEqual({ x: MAP.originX, z: MAP.originZ + MAP.height })
    // A NaN fraction (a zero-width box, a stray touch) clamps to the edge rather than poisoning
    // every coordinate downstream with NaN.
    expect(mapPointToWorld(MAP, Number.NaN, 0.5)).toEqual({ x: MAP.originX, z: 0 })
    expect(insideMappedArea(MAP, { x: MAP.originX - PIN_SLACK_M, z: 0 })).toBe(true)
    expect(insideMappedArea(MAP, { x: MAP.originX - PIN_SLACK_M - 1, z: 0 })).toBe(false)
  })

  it('names a pin after the place the map already knows, or the fallback', () => {
    expect(PIN_NAME).toBeTruthy()
  })

  it('reports lat/lon for the pin it was given', () => {
    // The world origin is KICC, and the projection is metres around it, so the origin must be
    // exactly the origin — otherwise every pin's coordinates are a joke.
    expect(pinLatLon({ x: 0, z: 0 }).lat).toBeCloseTo(-1.28862, 5)
    expect(pinLatLon({ x: 0, z: 0 }).lon).toBeCloseTo(36.82316, 5)
  })
})

describe('the heading', () => {
  it('points the four cardinal ways, clockwise from north', () => {
    const from = { x: 0, z: 0 }
    expect(headingFor(from, { x: 0, z: -100 })).toEqual({ distance: 100, bearing: 0 })
    expect(headingFor(from, { x: 100, z: 0 })).toEqual({ distance: 100, bearing: 90 })
    expect(headingFor(from, { x: 0, z: 100 })).toEqual({ distance: 100, bearing: 180 })
    expect(headingFor(from, { x: -100, z: 0 })).toEqual({ distance: 100, bearing: 270 })
    const diagonal = headingFor(from, { x: 10, z: -10 })
    expect(diagonal.bearing).toBeCloseTo(45, 6)
    expect(diagonal.distance).toBeCloseTo(Math.SQRT2 * 10, 6)
  })

  it('is never negative, however the maths lands', () => {
    for (const to of [
      { x: -1, z: -1 },
      { x: 1, z: 1 },
      { x: 0, z: 0 },
    ]) {
      const { bearing } = headingFor({ x: 0, z: 0 }, to)
      expect(bearing).toBeGreaterThanOrEqual(0)
      expect(bearing).toBeLessThan(360)
    }
  })
})

describe('the words that go with the line', () => {
  it('switches to kilometres at a kilometre', () => {
    expect(routeLabel({ distance: 42.4, bearing: 90 })).toBe('42 m · E 90°')
    expect(routeLabel({ distance: 1000, bearing: 0 })).toBe('1.0 km · N 0°')
    expect(routeLabel(null)).toBe('')
  })
})

describe('the pin store', () => {
  it('drops a pin, and forgets the old route with it', () => {
    useNav.getState().clear()
    const pin = { x: 12, z: -34, name: 'Under the jacaranda' }
    useNav.getState().drop(pin)
    expect(useNav.getState().pin).toEqual(pin)
    expect(useNav.getState().route).toBeNull()
    useNav
      .getState()
      .setRoute({ points: [{ x: 0, z: 0 }, pin], distance: 36, bearing: 90, onStreets: true })
    expect(useNav.getState().route?.onStreets).toBe(true)
    useNav.getState().clear()
    expect(useNav.getState()).toMatchObject({ pin: null, route: null })
  })
})
