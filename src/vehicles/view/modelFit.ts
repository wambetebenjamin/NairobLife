/**
 * Putting an uploaded model on a vehicle.
 *
 * A car model off the internet has no idea how big a car in Nairobi is, so this scales it to
 * the kind's spec and turns it to face the way vehicles drive. Length and width are what the
 * eye judges a car by, and what two vehicles check against each other, so those are fitted
 * exactly and *uniformly*: a model squashed sideways reads as a toy at a glance.
 *
 * Height is the one that has to be right rather than merely plausible. `fleet.ts` puts the top
 * of a vehicle's collision box at `spec.height`, and that surface is what everything stands on
 * — the player, a pedestrian who jumps up, a crate somebody dropped. A uniform fit leaves the
 * drawn roof wherever the artist left it, and across the shipped fleet drawn roofs land
 * anywhere between 1.15 m and 2.3 m. So the fit is allowed to stretch a low model up onto the
 * collider's roof, which is what keeps a driver standing *in* their car instead of hovering
 * half a metre above it. It stretches by at most `ROOF_LIFT`, never squashes, and leaves a
 * model drawn taller alone: art poking above an invisible box is invisible, whereas a person
 * hanging in the air above the roof they are supposedly on is the first thing anybody notices.
 *
 * `scripts/vehicle-roofs.mjs` audits every shipped model against this file.
 */
import { Matrix4, Vector3 } from 'three'
import type { VehicleSpec } from '../../config/vehicles'

/** Uploaded cars are narrower than the box, and a wing mirror is not a collision. */
export const WIDTH_SLACK = 1.3

/** The most a model may be stretched upwards to reach the collider's roof. */
export const ROOF_LIFT = 1.15

/**
 * How much taller a model has to be drawn to put its roof on the collider's roof: 1 when it
 * already reaches or overshoots, and capped, so a model that is far too low stays a slightly
 * tall version of itself rather than going up on stilts.
 */
export function roofLift(roof: number, drawn: number): number {
  if (!(roof > 0) || !(drawn > 0)) return 1
  return Math.min(Math.max(roof / drawn, 1), ROOF_LIFT)
}

/**
 * The visual transform for one model on one kind of vehicle: uniform in length and width, with
 * the height allowed up to `ROOF_LIFT`, and turned a half-circle because models come facing +z
 * and vehicles drive towards −z. `toParts` hands models over standing on y = 0, so the stretch
 * pivots on the tyres: they stay on the road and the roof is what moves.
 *
 * `scale` is the per-entry nudge for models that are meant to draw bigger than their kind, and
 * is applied before the roof is reconciled — a pickup drawn 12% fatter has less left to stretch.
 */
export function fitModel(size: Vector3, spec: VehicleSpec, scale = 1): Matrix4 {
  // Models face +z; vehicles drive towards -z.
  const turn = new Matrix4().makeRotationY(Math.PI)
  const fit = Math.min(spec.length / size.z, (spec.width * WIDTH_SLACK) / size.x) * scale
  // A model with no measurable extent would put NaN through every instance matrix.
  if (!Number.isFinite(fit) || fit <= 0) return turn
  return turn.scale(new Vector3(fit, fit * roofLift(spec.height, size.y * fit), fit))
}
