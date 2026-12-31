import { describe, expect, it } from 'vitest'
import { VEHICLES } from './vehicles'
import { PLAYER } from './game'

describe('vehicle scale against the metre-based player capsule', () => {
  it('keeps the car a real full-size footprint, with a roof a person can stand on', () => {
    const car = VEHICLES.car
    expect(car.length).toBeGreaterThan(4.7)
    expect(car.length).toBeLessThan(5.1)
    expect(car.width).toBeGreaterThan(1.8)
    expect(car.width).toBeLessThan(2.0)
    expect(car.length / car.width).toBeGreaterThan(2.3)
    // The roof is the load-bearing number: it is where the collision box ends, so it is the
    // surface the player and anything else that lands on a car stands on, and `view/modelFit.ts`
    // only has so much stretch to bring a model's drawn roof up to it. So it is a saloon/GT
    // roof -- a person's chest to shoulder -- not the 1.9 m of the tallest SUV in the traffic,
    // which draws above its box instead. scripts/vehicle-roofs.mjs audits the two against each
    // other, and `modelFit.test.ts` fails if this creeps out of reach of the models.
    expect(car.height).toBeGreaterThan(1.15)
    expect(car.height).toBeLessThan(1.45)
    expect(car.height / PLAYER.height).toBeGreaterThan(0.6)
    expect(car.height / PLAYER.height).toBeLessThan(0.85)
    // And the wheels the fallback bodywork is drawn around stay under it.
    expect(car.height).toBeGreaterThan(car.wheelRadius * 2)
  })

  it('keeps 14-seat matatus and nganyas visibly larger than a person and SUV', () => {
    const matatu = VEHICLES.matatu
    const nganya = VEHICLES.nganya
    expect(matatu.length).toBeGreaterThan(VEHICLES.car.length)
    expect(matatu.height).toBeGreaterThan(PLAYER.height * 1.4)
    expect(nganya.length).toBeGreaterThan(matatu.length)
    expect(nganya.height).toBeGreaterThan(matatu.height)
    expect(nganya.width).toBeGreaterThan(VEHICLES.car.width)
  })

  it('keeps a boda physically smaller than the player in length and height', () => {
    const boda = VEHICLES.boda
    expect(boda.length).toBeGreaterThan(1.8)
    expect(boda.length).toBeLessThan(2.3)
    expect(boda.height).toBeLessThan(PLAYER.height)
    expect(boda.width).toBeLessThan(VEHICLES.car.width)
  })
})
