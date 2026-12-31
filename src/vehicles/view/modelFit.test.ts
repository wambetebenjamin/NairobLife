/**
 * The fit between a downloaded car model and the vehicle it dresses: length and width honest,
 * and the drawn roof landing on the surface the player stands on.
 *
 * The failure this file keeps shut is a measured one. The collision box's roof is `spec.height`
 * (see `fleet.ts`), and the player rests on that; the imported hypercars are drawn about 1.18 m
 * tall, so a purely uniform fit left whoever stood on the car they were on hanging 0.68 m in the
 * air above it. Sizes below are the shipped models' own extents as `toParts` measures them.
 */
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { VEHICLES } from '../../config/vehicles'
import { ROOF_LIFT, WIDTH_SLACK, fitModel, roofLift } from './modelFit'

const car = VEHICLES.car

/**
 * Where a point of the model ends up being drawn, in metres from the vehicle's centre at the
 * road surface. Model points are relative to the model's own centre at the ground, which is
 * what `toParts` measures: x across, y up from the road, z along its length.
 */
function drawn(at: Vector3, point: [number, number, number], scale = 1): Vector3 {
  return new Vector3(...point).applyMatrix4(fitModel(at, car, scale))
}

describe('the fit of a model to its vehicle', () => {
  const hilux = new Vector3(1.9, 1.79, 5.0)

  it('brings the model to the spec length and keeps its width inside the slack', () => {
    // Length is the axis that binds here, so the nose lands exactly on the box's end.
    const nose = drawn(hilux, [0, 0, hilux.z / 2])
    expect(Math.abs(nose.z)).toBeCloseTo(car.length / 2, 6)
    const flank = drawn(hilux, [hilux.x / 2, 0, 0])
    expect(Math.abs(flank.x)).toBeLessThanOrEqual((car.width * WIDTH_SLACK) / 2 + 1e-9)
    expect(Math.abs(flank.x)).toBeLessThan(Math.abs(nose.z))
  })

  it('turns the model round to face the way vehicles drive', () => {
    expect(drawn(hilux, [0, 0, hilux.z / 2]).z).toBeLessThan(0)
    expect(drawn(hilux, [hilux.x / 2, 0, 0]).x).toBeLessThan(0)
  })

  it('lifts a low roof onto the collider, so nobody floats above the car they are on', () => {
    // The hypercars the player picks, and the car the reported 0.68 m air gap was measured on.
    const hyper = new Vector3(2.0, 1.18, 4.9)
    const roof = drawn(hyper, [0, hyper.y, 0])
    const short = hyper.y * Math.min(car.length / hyper.z, (car.width * WIDTH_SLACK) / hyper.x)
    expect(short).toBeLessThan(car.height) // uniform fit alone would leave it short
    expect(roof.y).toBeCloseTo(car.height, 6) // ...and the lift closes the gap exactly
    expect(roofLift(car.height, short)).toBeLessThan(ROOF_LIFT) // without needing the cap
    expect(roof.x).toBeCloseTo(0, 9)
  })

  it('leaves a model drawn taller than the roof alone, and does not squash it', () => {
    for (const size of [new Vector3(2.45, 2.04, 5.02), new Vector3(2.37, 2.26, 5.47)]) {
      const roof = drawn(size, [0, size.y, 0])
      expect(roof.y).toBeGreaterThan(car.height)
      // Untouched means uniform: the same factor on the flank as on the roof.
      const flank = Math.abs(drawn(size, [size.x / 2, 0, 0]).x) / (size.x / 2)
      expect(flank).toBeCloseTo(roof.y / size.y, 6)
    }
  })

  it('applies the entry scale before reconciling the roof', () => {
    const size = new Vector3(2.37, 1.24, 5.47)
    // Without the nudge this one is too low to reach the roof inside the cap; drawn 12%
    // fatter, it only has to stretch a little. The scale has to be in before the roof is asked.
    expect(drawn(size, [0, size.y, 0], 1).y).toBeLessThan(car.height)
    const scaled = drawn(size, [0, size.y, 0], 1.12)
    expect(scaled.y).toBeCloseTo(car.height, 6)
    // The scale goes the whole way: an entry drawn 12% fatter also overhangs the box by 12%.
    const nose = drawn(size, [0, 0, size.z / 2], 1.12)
    expect(nose.z).toBeCloseTo(-(car.length / 2) * 1.12, 6)
  })

  it('caps the stretch instead of building a parody', () => {
    const size = new Vector3(1, 0.4, 2)
    const roof = drawn(size, [0, size.y, 0])
    expect(roof.y).toBeCloseTo(size.y * (car.length / size.z) * ROOF_LIFT, 6)
    expect(roof.y).toBeLessThan(car.height) // the cap wins, so a gap is allowed to remain
  })

  it('never squashes a model that already reaches the roof', () => {
    expect(roofLift(1.3, 1.3)).toBe(1)
    expect(roofLift(1.3, 2.2)).toBe(1)
    expect(roofLift(1.3, 1.2)).toBeCloseTo(1.3 / 1.2, 6)
    expect(roofLift(1.3, 0.9)).toBe(ROOF_LIFT)
    for (const junk of [
      [1.3, 0],
      [1.3, -1],
      [0, 1.2],
      [NaN, 1.2],
    ]) {
      expect(roofLift(junk[0], junk[1]), `roof ${junk[0]}, drawn ${junk[1]}`).toBe(1)
    }
  })

  it('survives a model with nothing measured in it', () => {
    for (const size of [new Vector3(), new Vector3(0, 0, 0), new Vector3(-2, 3, -4)]) {
      expect(fitModel(size, car).elements.every(Number.isFinite), `${size.z}`).toBe(true)
    }
  })

  it('keeps the car spec within reach of the models the player climbs onto', () => {
    // scripts/vehicle-roofs.mjs measures every shipped model once fitted: the Bugatti is the
    // lowest car the menu offers, and it draws 1.14 m of roof. Lift the spec roof above what
    // ROOF_LIFT can span from there and the drawn roof falls behind the collider again, and
    // whoever stands on that car starts floating: the bug this file exists to keep shut.
    const drawnHeroRoof = 1.14
    expect(car.height - drawnHeroRoof * ROOF_LIFT).toBeLessThan(0.02)
    // And tall enough to close over the wheels the procedural fallback bodywork draws.
    expect(car.height).toBeGreaterThan(car.wheelRadius * 2 + 0.3)
  })
})
