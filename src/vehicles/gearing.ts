/**
 * The gears a vehicle pretends to have, in one place.
 *
 * There is no gearbox in the simulation: `sim/vehicleSim.ts` pulls against `topSpeed` and a drag
 * curve, and no clutch exists anywhere in the game. What *is* real is that the engine note has
 * always been built from gears — `DrivingFx.tsx` climbs a pitch, drops it, and climbs again —
 * because a vehicle that whines at one flat pitch feels like a go-kart rather than a machine.
 *
 * So this file holds that derived fact once, and both readers use it: the ear in `DrivingFx`, the
 * eye in `ui/dashboard.ts`. Written twice they would disagree within a week, and a player would hear
 * third gear while reading first.
 *
 * The number of gears follows the kind, because the four-cylinder matatu and the small-capacity
 * boda do not rev the same way, and because a boda whose note runs out at a car's speed sounds
 * wrong long before it looks wrong.
 */
import { VEHICLES, type VehicleKind } from '../config/vehicles'

/** Gears the note climbs through, and the readout counts, for each kind. */
export const GEAR_COUNT: Record<VehicleKind, number> = {
  car: 5,
  boda: 6,
  // A liter bike has six gears and revs to 14,000, so the note has more rungs to climb than anything
  // else here — and it needs them, because it also has 42 m/s to cover.
  superbike: 6,
  matatu: 4,
  nganya: 4,
}

/** Below this the vehicle is creeping: neutral to a driver, not first. */
export const CREEP_SPEED = 0.4

/** The bottom of a gear's rev range: the needle and the note do not sit on zero while pulling. */
const REVS_AT_REST = 0.35

export type Gear = 'R' | 'N' | number

/**
 * How far through the box a speed is, as a float: 0 standing, `GEAR_COUNT` flat out.
 *
 * Capped a hair below the top so the last gear has somewhere to climb to and `gearOf` never
 * reports a fifth of a four-speed car.
 */
export function gearPhase(kind: VehicleKind, speed: number): number {
  const along = Math.min(1, Math.abs(speed) / VEHICLES[kind].topSpeed)
  return Math.min(GEAR_COUNT[kind] - 0.001, along * GEAR_COUNT[kind])
}

/** The needle inside a gear: a full climb in the first, then a sawtooth with a floor. */
export function revsOfPhase(phase: number): number {
  return phase < 1 ? phase : REVS_AT_REST + (phase % 1) * (1 - REVS_AT_REST)
}

/** The gear a speed is in: 'R' backing up, 'N' stopped, otherwise 1 to `GEAR_COUNT`. */
export function gearOf(kind: VehicleKind, speed: number): Gear {
  if (speed <= -CREEP_SPEED) return 'R'
  if (Math.abs(speed) < CREEP_SPEED) return 'N'
  return Math.floor(gearPhase(kind, speed)) + 1
}

export function revsOf(kind: VehicleKind, speed: number): number {
  return revsOfPhase(gearPhase(kind, speed))
}
