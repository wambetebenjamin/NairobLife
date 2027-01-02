/**
 * Putting an uploaded model on a vehicle.
 *
 * A car model off the internet has no idea how big a car in Nairobi is, so this scales it to the
 * kind's spec and turns it to face the way vehicles drive. The scale is **uniform**, always one
 * number on all three axes, because that is the only way a car stays a car: a body stretched 15%
 * taller keeps its wheelbase and grows its windscreen, and a player reads the result as a toy that
 * has been left in the sun, which is the single most common complaint about how the fleet looks.
 *
 * There used to be a second factor on Y. The collision box ends at `spec.height`, and the old
 * comment argued that anything standing on a vehicle stands there, so a low model had to be
 * stretched up onto that roof. `scripts/vehicle-roofs.mjs` now measures every shipped model and the
 * premise turns out to be backwards: 27 of the 40 draw *above* the box — the Prado by 0.67 m, a
 * police Land Cruiser by 0.99 m — because fitting an SUV to a sedan's length and keeping its own
 * proportions necessarily makes it taller than a sedan's roof. The Y factor was never reconciling
 * art with physics; it was quietly warping the five models that came out short (the Bugatti by
 * 14.5%, the Nganya by 15%) while the rest stood in the correct shape and the wrong box.
 *
 * What the height difference actually costs today is nothing, because nothing stands on a vehicle:
 * `spec.height` is only ever used to build the collider, and the only `onTop` surfaces in the game
 * are landmarks' roofs. When a climb-on-a-car mechanic arrives, the number to stand on is the drawn
 * roof — `drawnRoof` below, which the collider should then follow — and not the other way round.
 */
import { Matrix4, Vector3 } from 'three'
import type { VehicleSpec } from '../../config/vehicles'

/** Uploaded cars are narrower than the box, and a wing mirror is not a collision. */
export const WIDTH_SLACK = 1.3

/**
 * How big a model of this extent has to be drawn to wear this spec, in one number.
 *
 * Length is what the eye judges a car by and what two vehicles check against each other in traffic,
 * so it is fitted exactly when it is the binding axis; width is allowed `WIDTH_SLACK` of overshoot,
 * because mirrors and open doors are not a collision box. Taking the smaller of the two keeps the
 * whole model inside the box it is allowed to poke out of, and leaves the proportions alone.
 */
export function fitScale(size: Vector3, spec: VehicleSpec, scale = 1): number {
  const fit = Math.min(spec.length / size.z, (spec.width * WIDTH_SLACK) / size.x) * scale
  // A model with no measurable extent would put NaN through every instance matrix.
  return Number.isFinite(fit) && fit > 0 ? fit : 0
}

/**
 * The visual transform for one model on one kind of vehicle: one scale, on every axis, turned a
 * half-circle because models come facing +z and vehicles drive towards −z.
 *
 * `toParts` hands models over standing on y = 0, so the scale pivots on the tyres: a car fitted
 * smaller sits lower on the road rather than hovering with its wheels still buried.
 *
 * `scale` is the per-entry nudge for models that are meant to draw bigger than their kind — a
 * matatu drawn 10% fatter is still a matatu, because it gets fatter in every direction.
 */
export function fitModel(size: Vector3, spec: VehicleSpec, scale = 1): Matrix4 {
  // Models face +z; vehicles drive towards -z.
  const turn = new Matrix4().makeRotationY(Math.PI)
  const fit = fitScale(size, spec, scale)
  if (fit === 0) return turn
  return turn.scale(new Vector3(fit, fit, fit))
}

/**
 * How high the roof of a fitted model actually draws, in metres above the road it stands on.
 *
 * This is the number a stand-on-the-car mechanic would need, and the number the collider's
 * `spec.height` disagrees with more often than it agrees. Exposed rather than used, so the
 * disagreement is measured (`scripts/vehicle-roofs.mjs`) instead of papered over by a stretch.
 */
export function drawnRoof(size: Vector3, spec: VehicleSpec, scale = 1): number {
  return size.y * fitScale(size, spec, scale)
}
