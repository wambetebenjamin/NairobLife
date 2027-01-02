import { describe, expect, it } from 'vitest'
import { FLEET_LIMITS, VEHICLES, VEHICLE_KINDS, isRidden } from './vehicles'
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

describe('the superbike, as a machine rather than a faster boda', () => {
  const bike = VEHICLES.superbike

  it('is a real litre-class footprint: long wheelbase, narrow bars, no cabin', () => {
    expect(bike.length).toBeGreaterThan(2.0)
    expect(bike.length).toBeLessThan(2.3)
    expect(bike.wheelbase).toBeGreaterThan(VEHICLES.boda.wheelbase)
    expect(bike.width).toBeLessThan(VEHICLES.car.width)
    expect(bike.height).toBeLessThan(PLAYER.height)
    // Two wheels, so no track, and the collision shape is a pair of circles like any bike's.
    expect(bike.track).toBe(0)
    expect(bike.circles).toHaveLength(2)
    expect(isRidden('superbike')).toBe(true)
    expect(isRidden('car')).toBe(false)
  })

  it('is the fastest and quickest thing in the game, and the most grippy', () => {
    // Those three claims are the entire reason the vehicle exists, so they are checked against every
    // other entry rather than against a remembered number.
    for (const kind of VEHICLE_KINDS) {
      if (kind === 'superbike') continue
      expect(bike.topSpeed, `${kind} is as fast`).toBeGreaterThan(VEHICLES[kind].topSpeed)
      expect(bike.accel, `${kind} pulls as hard`).toBeGreaterThan(VEHICLES[kind].accel)
      expect(bike.grip, `${kind} holds on better`).toBeGreaterThan(VEHICLES[kind].grip)
      expect(bike.brake, `${kind} stops shorter`).toBeGreaterThan(VEHICLES[kind].brake)
    }
    // ~150 km/h, which is deliberately far under a real liter bike's ~290: the streets are mapped at
    // their real width and anything quicker is a cut-scene rather than a drive.
    expect(bike.topSpeed * 3.6).toBeGreaterThan(140)
    expect(bike.topSpeed * 3.6).toBeLessThan(170)
  })

  it('leans further than a boda at full lock, on a gentler rate', () => {
    // `roll` is radians per m/s², so the lean that matters is `roll × steerG`. The superbike's rate is
    // shallower than a commuter bike's because it is holding far more sideways acceleration, and the
    // product is what a knee-down corner looks like.
    const bodaLean = Math.abs(VEHICLES.boda.roll * VEHICLES.boda.steerG)
    const bikeLean = Math.abs(bike.roll * bike.steerG)
    expect(Math.abs(bike.roll)).toBeLessThan(Math.abs(VEHICLES.boda.roll))
    expect(bikeLean).toBeGreaterThan(bodaLean)
    // Past about 55° the fairing is on the tarmac, and the sim has no knee slider.
    expect(bikeLean).toBeLessThan((55 * Math.PI) / 180)
  })

  it('is rare enough that finding one means something', () => {
    // Six across the whole CBD, and the rank is capped rather than scaled by the map. The claim that
    // the city never *drives* one lives in `vehicles/traffic/graph.test.ts`, which is where the list
    // of who drives itself is kept.
    expect(FLEET_LIMITS.superbike).toBeLessThanOrEqual(8)
    expect(FLEET_LIMITS.superbike).toBeGreaterThan(0)
    expect(FLEET_LIMITS.superbike).toBeLessThan(FLEET_LIMITS.boda)
  })
})
