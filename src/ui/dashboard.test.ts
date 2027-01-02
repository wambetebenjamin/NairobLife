/**
 * The cluster's numbers, and the two it is not allowed to invent.
 *
 * A gauge is only worth drawing if the world reports the number behind it. This file checks both
 * halves of that: that the speed, gear and tacho agree with the simulation's own arithmetic (the same
 * figures the engine note is built from — see `vehicles/gearing.ts`), and that the boost and wanted
 * readouts stay empty while no code can change them.
 */
import { describe, expect, it } from 'vitest'
import { DRIVING, VEHICLES, VEHICLE_KINDS } from '../config/vehicles'
import { gearPhase, revsOf } from '../vehicles/gearing'
import { IDLE_PROGRESS, legOf, spotById } from '../gameplay/fareMissions'
import type { GpsPin, NavRoute } from '../gameplay/navigation'
import {
  damageOf,
  damageWords,
  DAMAGED_WARN_AT,
  fareReadout,
  gaugesFor,
  gearsOf,
  pullLeft,
  speedKmh,
  walletText,
  warnsAt,
} from './dashboard'

describe('what the cluster prints', () => {
  it('converts the sim’s metres a second into the number on the dial', () => {
    expect(speedKmh(0)).toBe(0)
    expect(speedKmh(10)).toBe(36)
    expect(speedKmh(-10)).toBe(36)
    expect(speedKmh(29)).toBe(104)
  })

  it('puts the top speed of each kind on the dial, not an invented one', () => {
    for (const kind of VEHICLE_KINDS) {
      const gauge = gaugesFor({ kind, speed: VEHICLES[kind].topSpeed, damage: undefined })
      expect(gauge.topKmh, kind).toBe(Math.round(VEHICLES[kind].topSpeed * 3.6))
      expect(gauge.gear, kind).toBe(gearsOf(kind))
    }
  })

  it('reads the same gear as the engine note does', () => {
    // The point of `vehicles/gearing.ts` existing at all: the ear and the eye are given one number.
    // If someone writes a second formula for the needle, this is the test that catches the drift.
    for (const kind of VEHICLE_KINDS) {
      for (const speed of [0, 2, 7, 12, 18, 24, 30]) {
        const gauge = gaugesFor({ kind, speed, damage: undefined })
        expect(gauge.revs, `${kind} at ${speed}`).toBe(revsOf(kind, speed))
        expect(gearPhase(kind, speed)).toBeLessThanOrEqual(gearsOf(kind))
      }
    }
  })

  it('calls a stopped car neutral and a backing one reverse', () => {
    const stopped = gaugesFor({ kind: 'car', speed: 0, damage: undefined })
    expect(stopped.gear).toBe('N')
    expect(stopped.kmh).toBe(0)
    expect(stopped.revs).toBe(0)
    expect(gaugesFor({ kind: 'car', speed: -4, damage: undefined }).gear).toBe('R')
    expect(gaugesFor({ kind: 'car', speed: -4, damage: undefined }).kmh).toBe(14)
    expect(gaugesFor({ kind: 'boda', speed: 8, damage: undefined }).gear).toBeGreaterThan(0)
  })

  it('fills the tacho range between 0 and 1, so an arc can be drawn from it', () => {
    for (const kind of VEHICLE_KINDS) {
      for (let speed = 0; speed <= VEHICLES[kind].topSpeed * 1.3; speed += 0.7) {
        const gauge = gaugesFor({ kind, speed, damage: undefined })
        expect(gauge.revs, `${kind} at ${speed}`).toBeGreaterThanOrEqual(0)
        expect(gauge.revs, `${kind} at ${speed}`).toBeLessThanOrEqual(1)
        expect(gauge.throttle, `${kind} at ${speed}`).toBeGreaterThanOrEqual(0)
        expect(gauge.throttle, `${kind} at ${speed}`).toBeLessThanOrEqual(1)
      }
      expect(
        gaugesFor({ kind, speed: VEHICLES[kind].topSpeed * 4, damage: undefined }).throttle,
      ).toBe(1)
    }
  })
})

describe('damage', () => {
  it('says nothing about a vehicle that has never been hit', () => {
    // Null, not zero: an undamaged car does not need a bar telling it so, and the cluster gives the
    // room back to the street. This is also what keeps a fresh vehicle from flickering.
    expect(damageOf(undefined)).toBeNull()
    expect(damageOf(0)).toBeNull()
    expect(gaugesFor({ kind: 'car', speed: 12, damage: undefined }).damage).toBeNull()
  })

  it('clamps what the simulation hands it', () => {
    expect(damageOf(0.4)).toBeCloseTo(0.4)
    expect(damageOf(3)).toBe(1)
    expect(damageOf(-1)).toBeNull()
  })

  it('reports the pull the sim really takes away', () => {
    // `Vehicles.tsx` multiplies the throttle by the same constant, so the bar and the acceleration
    // cannot disagree. A wreck must still drive: full damage leaves a positive share of the engine.
    expect(pullLeft(0)).toBe(1)
    expect(pullLeft(1)).toBeCloseTo(1 - DRIVING.damagePull)
    expect(pullLeft(1)).toBeGreaterThan(0)
    expect(pullLeft(0.5)).toBeLessThan(1)
    expect(pullLeft(5)).toBeCloseTo(1 - DRIVING.damagePull)
  })

  it('says what the player has lost, in the unit they care about', () => {
    expect(damageWords(0.6)).toBe('-36% pull')
    expect(damageWords(1)).toBe('-60% pull')
    expect(damageWords(0)).toBe('-0% pull')
  })

  it('only interrupts the player past the threshold it names', () => {
    expect(warnsAt(null)).toBe(false)
    expect(warnsAt(DAMAGED_WARN_AT / 2)).toBe(false)
    expect(warnsAt(DAMAGED_WARN_AT)).toBe(true)
    expect(warnsAt(1)).toBe(true)
    expect(DAMAGED_WARN_AT).toBeGreaterThan(0)
    expect(DAMAGED_WARN_AT).toBeLessThan(1)
  })
})

describe('the gauges the game refuses to draw', () => {
  it('has no boost, because nothing can add thrust', () => {
    // There is no nitro in the simulation, and the top speeds were brought down on purpose. A bar
    // that drains into nothing is a lie with an animation, so the cluster shows nothing until
    // whatever adds the thrust also fills this in.
    for (const kind of VEHICLE_KINDS) {
      expect(gaugesFor({ kind, speed: VEHICLES[kind].topSpeed, damage: 0.2 }).nitro).toBeNull()
    }
  })

  it('has no wanted level, because nobody has noticed the player', () => {
    // The traffic includes police cars, and none of them have ever looked at the player. This slot
    // fills in when something does; until then the HUD has no five-star strip to render.
    for (const kind of VEHICLE_KINDS) {
      for (const speed of [0, 5, 20]) {
        expect(gaugesFor({ kind, speed, damage: undefined }).wanted).toBeNull()
      }
    }
  })
})

describe('the wallet line', () => {
  const pin: GpsPin = { x: 200, z: -300, name: 'Under the jacaranda' }
  const route: NavRoute = {
    points: [{ x: 0, z: 0 }, pin],
    distance: 360.6,
    bearing: 147,
    onStreets: true,
  }
  const at = { x: 0, z: 0 }
  const nothing = { pin: null, route: null }

  it('prints the money in groups, and the coins under it', () => {
    expect(walletText(0)).toEqual({ kes: '0', coins: 0 })
    expect(walletText(1240).kes).toBe('1,240')
    expect(walletText(1240).coins).toBe(12)
    // A hand-edited save must not print an amount the game cannot have paid.
    expect(walletText(-5)).toEqual({ kes: '0', coins: 0 })
    expect(walletText(Number.NaN)).toEqual({ kes: '0', coins: 0 })
    expect(walletText(Number.MAX_SAFE_INTEGER + 1).kes).toBe('0')
  })

  it('asks about the fare it is working, not the pin from earlier', () => {
    const queued = { ...IDLE_PROGRESS, on: true }
    const leg = legOf(queued)
    expect(fareReadout(queued, leg, { pin, route }, at)).toMatchObject({
      tone: 'fare',
      doing: 'pickup',
      place: leg.pickup.name,
    })
    const aboard = { ...queued, stage: 'aboard' as const }
    const dropped = fareReadout(aboard, legOf(aboard), nothing, at)
    expect(dropped).toMatchObject({ tone: 'fare', doing: 'drop', place: legOf(aboard).drop.name })
  })

  it('falls back to the dropped pin, and to nothing', () => {
    expect(fareReadout(IDLE_PROGRESS, legOf(IDLE_PROGRESS), { pin, route }, at)).toMatchObject({
      tone: 'gps',
      doing: 'pin',
      place: pin.name,
      metres: 361,
      bearing: 147,
    })
    // A pin with no route yet says nothing about distance it has not worked out.
    expect(
      fareReadout(IDLE_PROGRESS, legOf(IDLE_PROGRESS), { pin, route: null }, at),
    ).toMatchObject({
      tone: 'idle',
    })
    expect(fareReadout(IDLE_PROGRESS, legOf(IDLE_PROGRESS), nothing, at)).toEqual({
      tone: 'idle',
      place: '',
    })
  })

  it('measures from where the player is, not from the middle of the map', () => {
    // Standing on the ring, the line says 0 m: it is the distance still to go, not the length of
    // the leg. 100 m south of it, the line says 100 m and points north.
    const leg = legOf(IDLE_PROGRESS)
    const ring = spotById(IDLE_PROGRESS.pickupId)
    const standing = fareReadout({ ...IDLE_PROGRESS, on: true }, leg, nothing, ring)
    expect(standing.tone).toBe('fare')
    if (standing.tone === 'fare') expect(standing.metres).toBe(0)
    const south = fareReadout({ ...IDLE_PROGRESS, on: true }, leg, nothing, {
      x: ring.x,
      z: ring.z + 100,
    })
    if (south.tone !== 'fare') throw new Error('expected the fare to own the line')
    expect(south.metres).toBe(100)
    expect(south.bearing).toBeCloseTo(0, 6)
  })
})
