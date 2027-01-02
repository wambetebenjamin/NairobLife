/**
 * The instrument cluster: the numbers, worked out from what the world actually says.
 *
 * The HUD samples `state/runtime.ts` four times a second (that file explains why not every frame).
 * This is the step between those raw fields and what gets printed, kept out of the component so it
 * can be tested in node and so the cluster cannot invent a figure the simulation never reported.
 *
 * Two gauges are deliberately absent, and say so by returning null:
 *
 *  - **Nitro.** Nothing in `vehicles/sim/vehicleSim.ts` can add thrust, and the top speeds were
 *    brought down on purpose. A bar that drains into nothing is a lie with an animation.
 *  - **Wanted level.** No police vehicle in the traffic has ever noticed the player. The level will
 *    arrive with whatever notices them (see the roadmap item for lights and pursuit), and the
 *    cluster will pick it up without changing: `gaugesFor` already has the slot.
 *
 * No React, no three, no DOM.
 */
import { DRIVING, VEHICLES, type VehicleKind } from '../config/vehicles'
import { GEAR_COUNT, gearOf, revsOf, type Gear } from '../vehicles/gearing'

export type { Gear }

export interface Gauges {
  /** Rounded km/h, always positive: the direction belongs to `gear`. */
  kmh: number
  /** 'R' backing up, 'N' stopped, otherwise 1 to the kind's `GEAR_COUNT`. */
  gear: Gear
  /** 0..1 the way up the current gear, for the tacho arc. The engine note reads the same number. */
  revs: number
  /** 0..1 how far the vehicle is from its own standstill, for the wide arc behind the gear. */
  throttle: number
  /** Km/h at wide open throttle, so the big number can be put in context. */
  topKmh: number
  /**
   * Damage 0..1, or null when this vehicle has never been hit.
   *
   * Null rather than zero: a full-width "undamaged" bar is chrome that reports nothing, so the
   * cluster gives the space back to the street until there is something to say.
   */
  damage: number | null
  /** Nothing reports a boost. The slot is here so the HUD has one place to look. */
  nitro: number | null
  /** Nothing reports a chase. Same. */
  wanted: number | null
}

export function speedKmh(speed: number): number {
  return Math.round(Math.abs(speed) * 3.6)
}

/**
 * The share of the engine a wreck still delivers, straight from the sim's own arithmetic.
 *
 * `vehicles/Vehicles.tsx` multiplies the throttle by this, so the bar on screen cannot promise a car
 * drives better than it does. Braking is untouched by damage, which is why there is no brake gauge.
 */
export function pullLeft(damage: number): number {
  return 1 - clamp01(damage) * DRIVING.damagePull
}

/** The damage this vehicle has taken, or null if it has never been hit. */
export function damageOf(damage: number | undefined): number | null {
  if (damage === undefined || damage <= 0) return null
  return clamp01(damage)
}

export function gaugesFor(input: {
  kind: VehicleKind
  speed: number
  damage: number | undefined
}): Gauges {
  const { kind, speed, damage } = input
  return {
    kmh: speedKmh(speed),
    gear: gearOf(kind, speed),
    revs: revsOf(kind, speed),
    throttle: Math.min(1, Math.abs(speed) / VEHICLES[kind].topSpeed),
    topKmh: Math.round(VEHICLES[kind].topSpeed * 3.6),
    damage: damageOf(damage),
    nitro: null,
    wanted: null,
  }
}

/** What the damage is worth, in the unit the player cares about: `−36% pull` at full damage. */
export function damageWords(damage: number): string {
  return `-${Math.round(clamp01(damage) * DRIVING.damagePull * 100)}% pull`
}

/** Past this the cluster says the vehicle is damaged, rather than only showing a bar. */
export const DAMAGED_WARN_AT = 0.35

/** Whether the damage is worth interrupting the player for. */
export function warnsAt(damage: number | null): boolean {
  return damage !== null && damage >= DAMAGED_WARN_AT
}

/** How many gears the readout can show for this kind, so the arc can be drawn with the right marks. */
export function gearsOf(kind: VehicleKind): number {
  return GEAR_COUNT[kind]
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}
