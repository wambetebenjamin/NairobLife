/**
 * The fit between a downloaded car model and the vehicle it dresses: honest size, honest shape.
 *
 * The failure this file keeps shut is a measured one. `scripts/vehicle-roofs.mjs` runs every shipped
 * model through this fit and prints what came out; the numbers said that the version of this file
 * which stretched a low model up onto its collision box was warping the Bugatti by 14.5% and the
 * Nganya by 15% — the two most visible vehicles in the game — while 27 of the 40 models already drew
 * *above* that box and nobody could stand on a car in the first place. So: one scale, every axis,
 * and the roof gap is reported rather than hidden.
 */
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { VEHICLES } from '../../config/vehicles'
import { WIDTH_SLACK, drawnRoof, fitModel, fitScale } from './modelFit'

const car = VEHICLES.car

/**
 * Where a point of the model ends up being drawn, in metres from the vehicle's centre at the road
 * surface. Model points are relative to the model's own centre at the ground, which is what
 * `toParts` measures: x across, y up from the road, z along its length.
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

  it('scales a low model by the same number in every direction', () => {
    // The hypercars the player picks: 1.18 m of art on a 1.30 m collider. This used to be the case
    // the Y stretch existed for, and it is the case that made them look wrong. The roof staying
    // short is now a fact the audit reports, not one the shader hides.
    const hyper = new Vector3(2.0, 1.18, 4.9)
    const uniform = Math.min(car.length / hyper.z, (car.width * WIDTH_SLACK) / hyper.x)
    expect(drawnRoof(hyper, car)).toBeCloseTo(hyper.y * uniform, 9)
    expect(drawnRoof(hyper, car)).toBeLessThan(car.height)
    const roof = drawn(hyper, [0, hyper.y, 0])
    const flank = Math.abs(drawn(hyper, [hyper.x / 2, 0, 0]).x) / (hyper.x / 2)
    // Proportion is the whole point: the same factor lifts the roof and widens the flank.
    expect(roof.y / hyper.y).toBeCloseTo(flank, 9)
  })

  it('never squashes a model that is already tall for its box', () => {
    for (const size of [new Vector3(2.45, 2.04, 5.02), new Vector3(2.37, 2.26, 5.47)]) {
      const roof = drawn(size, [0, size.y, 0])
      expect(roof.y).toBeGreaterThan(car.height)
      const flank = Math.abs(drawn(size, [size.x / 2, 0, 0]).x) / (size.x / 2)
      expect(flank).toBeCloseTo(roof.y / size.y, 9)
    }
  })

  it('keeps the tyres on the road, because models are handed over standing on y = 0', () => {
    // The fit pivots on the ground plane, so scaling a car down lowers its roof rather than lifting
    // its wheels off the tarmac.
    for (const size of [hilux, new Vector3(2.0, 1.18, 4.9), new Vector3(0.6, 1.14, 1.9)]) {
      for (const scale of [1, 0.8, 1.12]) {
        expect(drawn(size, [size.x / 4, 0, size.z / 4], scale).y).toBeCloseTo(0, 9)
      }
    }
  })

  it('applies the entry scale to every axis at once', () => {
    // A pickup drawn 12% fatter is 12% fatter, not 12% taller: that is what keeps it a Prado.
    const size = new Vector3(2.37, 1.24, 5.47)
    const plain = fitScale(size, car)
    const nudged = fitScale(size, car, 1.12)
    expect(nudged).toBeCloseTo(plain * 1.12, 12)
    const nose = drawn(size, [0, 0, size.z / 2], 1.12)
    expect(Math.abs(nose.z)).toBeCloseTo((car.length / 2) * 1.12, 6)
    expect(drawn(size, [0, size.y, 0], 1.12).y).toBeCloseTo(drawn(size, [0, size.y, 0], 1).y * 1.12, 9)
  })

  it('survives a model with nothing measured in it', () => {
    for (const size of [new Vector3(), new Vector3(0, 0, 0), new Vector3(-2, 3, -4)]) {
      const fit = fitModel(size, car)
      expect(fit.elements.every(Number.isFinite), `${size.z}`).toBe(true)
      // No measurable extent means no scale at all: the model is turned, not collapsed.
      expect(new Vector3().setFromMatrixScale(fit).x).toBe(1)
    }
  })

  it('takes the width when the width is what binds', () => {
    // A model twice as wide as it is long would overflow the box on the flank, so the narrower fit
    // wins and the car ends up shorter than the box. A short car is believable; a fat one is not.
    const wide = new Vector3(4, 1.6, 4)
    expect(drawn(wide, [wide.x / 2, 0, 0])
      .x).toBeCloseTo(-(car.width * WIDTH_SLACK) / 2, 6)
    expect(Math.abs(drawn(wide, [0, 0, wide.z / 2]).z)).toBeLessThan(car.length / 2)
  })
})
