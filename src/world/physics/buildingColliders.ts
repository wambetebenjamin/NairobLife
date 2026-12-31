/**
 * The collision shapes for the city's buildings.
 *
 * The drawn building mesh and its collider are the same triangles, in the same coordinates:
 * `geometry/buildings.ts` writes chunk vertices in metres, the mesh is mounted at the origin
 * with no offset, and the trimesh below is handed those exact arrays. So what you see is what
 * you hit — including roof edges you can drive onto — and there is nothing to keep in step.
 *
 * This lives outside Buildings.tsx for two reasons: the component has to survive a GPU, and
 * the rules below (which chunks get a shape, what group the shape is in, that nothing is
 * translated) are worth testing on their own. A building you can drive through is the worst
 * failure the city can have, and none of it shows up in a screenshot.
 */
import type { ColliderDesc } from '@dimforge/rapier3d-compat'
import type { BuildingChunk } from '../zone/protocol'

/** The part of the Rapier module this needs. Tests hand it the real thing. */
export interface RapierColliderDesc {
  ColliderDesc: {
    trimesh(vertices: Float32Array, indices: Uint32Array): ColliderDesc
    cuboid(hx: number, hy: number, hz: number): ColliderDesc
  }
}

/**
 * One trimesh per chunk, from the chunk's own arrays.
 *
 * A chunk with no triangles (an empty square of the city) gets nothing: Rapier rejects a
 * degenerate trimesh rather than shrugging it off. Groups are left at Rapier's default, which
 * is "in every group, hits every group" — a building stops the player, a vehicle, a thrown
 * crate and every query alike, and the queries that want to ignore movable things do that by
 * excluding *those* groups, not this one.
 */
export function buildingColliders(
  rapier: RapierColliderDesc,
  chunks: readonly BuildingChunk[],
): ColliderDesc[] {
  return chunks
    .filter((chunk) => chunk.mesh.positions.length >= 9 && chunk.mesh.indices.length >= 3)
    .map((chunk) => rapier.ColliderDesc.trimesh(chunk.mesh.positions, chunk.mesh.indices))
}
