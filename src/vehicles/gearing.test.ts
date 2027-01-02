/**
 * The gearbox the game pretends to have, and the promise that keeps it honest: the readout and the
 * engine note are the same number.
 *
 * There is no clutch in the simulation, so this is a derived reading rather than a state. It still
 * has to behave like one, because a player who hears third gear while reading first has found a bug,
 * and the only reason they will trust the cluster is that it never contradicts what they can feel.
 */
import { describe, expect, it } from 'vitest'
import { VEHICLES, VEHICLE_KINDS, type VehicleKind } from '../config/vehicles'
import { CREEP_SPEED, GEAR_COUNT, gearOf, gearPhase, revsOf, revsOfPhase } from './gearing'

const SIGNED: VehicleKind[] = [...VEHICLE_KINDS]

describe('the box as tuned', () => {
  it('has the gears each vehicle is meant to have', () => {
    // Written out, not read back from `GEAR_COUNT`: these numbers decide when the engine note shifts,
    // and the note is heard by everybody. Changing a count is a tuning decision with a sound to match.
    expect(GEAR_COUNT.car).toBe(5)
    expect(GEAR_COUNT.boda).toBe(6)
    expect(GEAR_COUNT.matatu).toBe(4)
    expect(GEAR_COUNT.nganya).toBe(4)
  })

  it('shifts at the speeds the note shifts at', () => {
    // The car tops out at 29 m/s in five gears, so a change every 5.8 m/s — about 21 km/h, 42, 63, 84.
    // If the box is re-geared, this is the line that says so in public.
    expect(VEHICLES.car.topSpeed).toBeCloseTo(29)
    expect(gearOf('car', 5.7)).toBe(1)
    expect(gearOf('car', 5.9)).toBe(2)
    expect(gearOf('car', 11.5)).toBe(2)
    expect(gearOf('car', 11.7)).toBe(3)
    expect(gearOf('car', 23.3)).toBe(5)
    expect(revsOf('car', 5.9)).toBeLessThan(revsOf('car', 5.7))
  })
})

describe('the box', () => {
  it('runs out of gears exactly at the vehicle’s own top speed', () => {
    for (const kind of SIGNED) {
      const top = VEHICLES[kind].topSpeed
      expect(gearOf(kind, top), kind).toBe(GEAR_COUNT[kind])
      // And it never reports a gear the vehicle does not have, however fast it is going.
      expect(gearOf(kind, top * 2), kind).toBe(GEAR_COUNT[kind])
      expect(gearOf(kind, top * 0.02), kind).toBe(1)
    }
  })

  it('never changes down as the speed rises', () => {
    for (const kind of SIGNED) {
      // Above a creep, so neutral (a letter, not a number) is not in the way.
      let previous = 1
      for (let speed = CREEP_SPEED * 1.5; speed <= VEHICLES[kind].topSpeed; speed += 0.05) {
        const gear = gearOf(kind, speed)
        expect(typeof gear, `${kind} at ${speed}`).toBe('number')
        expect(gear as number, `${kind} at ${speed}`).toBeGreaterThanOrEqual(previous)
        previous = gear as number
      }
    }
  })

  it('climbs inside a gear and drops at the change, which is what the ear hears', () => {
    // The sawtooth is the whole trick of the engine note: pitch up, fall back at the shift, climb
    // again. If the needle ever rose through a change, the sound would too.
    for (const kind of SIGNED) {
      const top = VEHICLES[kind].topSpeed
      const steps = 200
      let previous = revsOf(kind, 0)
      let drops = 0
      for (let i = 1; i <= steps; i++) {
        const revs = revsOf(kind, (top * i) / steps)
        if (revs < previous - 0.01) drops++
        else
          expect(revs, `${kind} fell without changing gear`).toBeGreaterThanOrEqual(previous - 0.01)
        previous = revs
      }
      expect(drops, `${kind} never changed gear`).toBeGreaterThanOrEqual(GEAR_COUNT[kind] - 2)
    }
  })

  it('reads the same needle from the phase and from the speed', () => {
    for (const kind of SIGNED) {
      for (const speed of [0, 3, 9, 14, 21, 27, 33]) {
        expect(revsOf(kind, speed)).toBe(revsOfPhase(gearPhase(kind, speed)))
      }
    }
  })

  it('says R for reverse and N for a creep, whatever the kind', () => {
    for (const kind of SIGNED) {
      expect(gearOf(kind, -VEHICLES[kind].reverseSpeed)).toBe('R')
      expect(gearOf(kind, -1)).toBe('R')
      expect(gearOf(kind, CREEP_SPEED / 2)).toBe('N')
      expect(gearOf(kind, 0)).toBe('N')
      expect(gearOf(kind, -CREEP_SPEED / 2)).toBe('N')
    }
  })

  it('keeps the needle between rest and redline', () => {
    for (const kind of SIGNED) {
      for (let speed = 0; speed <= VEHICLES[kind].topSpeed * 1.2; speed += 0.3) {
        const revs = revsOf(kind, speed)
        expect(revs, `${kind} at ${speed}`).toBeGreaterThanOrEqual(0)
        expect(revs, `${kind} at ${speed}`).toBeLessThanOrEqual(1)
      }
      // First gear climbs from the floor, so a pulling away is not a flat tone.
      expect(revsOf(kind, 0)).toBe(0)
      expect(revsOf(kind, 0.001)).toBeGreaterThan(0)
    }
  })
})
