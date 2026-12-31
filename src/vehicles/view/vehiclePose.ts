/**
 * Turning a vehicle pose into a transform, in one place.
 *
 * A vehicle is drawn three different ways: the hero car as an imported glTF scene graph
 * (`Vehicles.tsx`), every other vehicle as instances whose matrices are written by hand
 * (`view/fleetView.ts`), and the matatu tour as a plain group (`ride/Ride.tsx`). The rider sits
 * on a pose copy of the vehicle too (`player/PlayerModel.tsx`). Four places, one convention — and
 * a convention that has to hold *exactly*, because a car that leans differently from the same car
 * two metres away reads as a dent, and a rider whose seat turns on a different axis from the bike
 * reads as a person falling through the tank.
 *
 * ## The convention
 *
 * Headings are applied `YXZ`: yaw first, then pitch on the vehicle's own lateral axis, then roll on
 * its own longitudinal axis. That order is the only one that means "a car on a slope": with three's
 * default `XYZ`, a nose-up pitch on a vehicle facing east tips it sideways about the world X axis
 * instead of raising its nose. Everything here goes through one helper so no path can drift back.
 *
 * ## Scale
 *
 * **The mount never carries scale.** `applyVehiclePose` writes position and rotation and pins the
 * local scale to exactly (1, 1, 1). Two reasons, both learned the hard way elsewhere in this repo:
 *
 * - A vehicle root is the thing a rider, a seat, or a camera offset is measured against. If it can
 *   scale, so can everything hanging off it, and the deformation shows up as a stretched character
 *   or a car that squashes when someone leans on it.
 * - Size normalisation belongs one level down, on a *visual* sub-group (see `FEATURED_VISUAL` in
 *   `Vehicles.tsx`), so normalising an imported model cannot resize the mount that other transforms
 *   are relative to.
 *
 * Non-uniform scale is legitimate in exactly two places, and neither is a vehicle mount: the wheel
 * instances (a unit cylinder scaled to `wheelWidth × wheelRadius`), and the patch of shade under a
 * car. Both live on leaf instances inside `fleetView.ts`. `traffic/Traffic.tsx` moves cars by yaw
 * alone and writes an explicit (1, 1, 1) into every body matrix, so it needs no helper; if it ever
 * gains pitch or lean, route it through here rather than repeating the arithmetic.
 *
 * `composeVehicleMatrices` is the instanced twin of `applyVehiclePose`: it produces the same two
 * matrices (`chassis` on the road, `body` leaning on its springs) with an explicit uniform scale of
 * one, so the hand-written path and the scene-graph path cannot disagree.
 */
import { Euler, Quaternion, type Object3D, Vector3, type Matrix4 } from 'three'
import type { Pose } from '../fleet'

/** The order every vehicle, rider and camera offset in the game uses for yaw/pitch/roll. */
export const MOUNT_ROTATION_ORDER: Euler['order'] = 'YXZ'

/** A pose plus the lean of its bodywork. `Pose` has no roll: only the drawn body leans. */
export interface MountPose extends Pose {
  roll?: number
}

const position = new Vector3()
const quaternion = new Quaternion()
const euler = new Euler(0, 0, 0, MOUNT_ROTATION_ORDER)
const one = new Vector3(1, 1, 1)
const decomposed = { position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3() }

/**
 * Put a vehicle mount at a pose: position and rotation only, scale locked to (1, 1, 1).
 *
 * @param object the mount — the group that a model, a rider or a seat is attached under
 * @param pose   where it is, which way it faces, and the slope under it
 * @param roll   lean of the bodywork in radians (bikes and the driven car; omitted for parked ones)
 */
export function applyVehiclePose(object: Object3D, pose: MountPose, roll = 0): void {
  object.position.set(pose.x, pose.y, pose.z)
  // `Euler.set` keeps the object's own order when the fourth argument is omitted, so pass it: a
  // group authored with a different order must not silently change how the car leans.
  object.rotation.set(pose.pitch, pose.yaw, roll, MOUNT_ROTATION_ORDER)
  const { scale } = object
  // Pin it rather than assert it. Writing (1, 1, 1) unconditionally would mark the matrix dirty on
  // every frame for no reason, so this only touches it when something has moved it.
  if (scale.x !== 1 || scale.y !== 1 || scale.z !== 1) scale.set(1, 1, 1)
}

/**
 * The two matrices a vehicle is drawn with, in the same convention as `applyVehiclePose`.
 *
 * @param pose  where the vehicle is
 * @param dive  nose-down angle from braking, radians (0 while parked)
 * @param roll  lean of the bodywork, radians (0 while parked)
 * @param chassis  out: follows the road — where the wheels and the shade sit
 * @param body     out: the bodywork, which also rolls and dives on its springs
 */
export function composeVehicleMatrices(
  pose: MountPose,
  dive: number,
  roll: number,
  chassis: Matrix4,
  body: Matrix4,
): void {
  position.set(pose.x, pose.y, pose.z)
  chassis.compose(position, quaternion.setFromEuler(euler.set(pose.pitch, pose.yaw, 0)), one)
  body.compose(position, quaternion.setFromEuler(euler.set(pose.pitch + dive, pose.yaw, roll)), one)
}

/**
 * Is a transform's linear part a similarity — one uniform factor, no shear, no squash?
 *
 * This is the question behind every "the car deformed" report. Decomposing and reading `scale`
 * would also work, but the axis lengths are what the deformation actually is: three equal lengths
 * mean the transform preserves the model's proportions, and any two differing means it does not.
 */
export function scaleOf(matrix: Matrix4): number {
  return (
    (Math.hypot(matrix.elements[0], matrix.elements[1], matrix.elements[2]) +
      Math.hypot(matrix.elements[4], matrix.elements[5], matrix.elements[6]) +
      Math.hypot(matrix.elements[8], matrix.elements[9], matrix.elements[10])) /
    3
  )
}

/** How far the three axes disagree, as a fraction of their mean. 0 means undistorted. */
export function distortion(matrix: Matrix4): number {
  const e = matrix.elements
  const axes = [
    Math.hypot(e[0], e[1], e[2]),
    Math.hypot(e[4], e[5], e[6]),
    Math.hypot(e[8], e[9], e[10]),
  ]
  const mean = scaleOf(matrix)
  if (mean === 0) return 1
  return Math.max(...axes.map((a) => Math.abs(a - mean))) / mean
}

/** Convenience for tests and diagnostics: the uniform factor a matrix scales by. */
export function decomposeScale(matrix: Matrix4): Vector3 {
  matrix.decompose(decomposed.position, decomposed.quaternion, decomposed.scale)
  return decomposed.scale.clone()
}
