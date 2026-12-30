import { Group, Matrix4, Vector3 } from 'three'

/** Keep physics/mount containers unit-scaled; only instanced visual matrices are fitted. */
export function lockVehicleRootScale(root: Group): void {
  root.scale.set(1, 1, 1)
  root.updateMatrixWorld(true)
}

/**
 * Build the visual-only fit transform for an uploaded vehicle model.
 * Vehicle physics roots and mount/seat coordinates stay unit-scaled; resizing is baked
 * into one uniform scale on each instanced visual mesh.
 */
export function vehicleFitMatrix(
  targetLength: number,
  targetWidth: number,
  sourceWidth: number,
  sourceLength: number,
  modelScale = 1,
): Matrix4 {
  const uniform = Math.min(targetLength / Math.max(sourceLength, 0.001), (targetWidth * 1.3) / Math.max(sourceWidth, 0.001)) * modelScale
  return new Matrix4().makeRotationY(Math.PI).scale(new Vector3(uniform, uniform, uniform))
}
