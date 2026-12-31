/**
 * The stylized Nairobi landmarks: where each tower stands, what it is built of, and what stops a
 * car driving through it.
 *
 * Data and materials live apart from the JSX (world/NairobiSkylineBuildings.tsx) so that a test can
 * read them without a renderer, and so the component file stays a component file.
 */
import { MeshStandardMaterial } from 'three'
import type { ColliderDesc } from '@dimforge/rapier3d-compat'
import type { RapierColliderDesc } from './physics/buildingColliders'

/**
 * Where each stylized landmark stands, how wide it is, and how tall its solid mass reaches.
 *
 * These models are art, not map geometry, and they were the one part of the CBD you could drive
 * through: the playtest reported cars and the player walking straight into Times Tower and coming
 * out the other side, because the group draws meshes and nothing else — no collider anywhere.
 *
 * Two rules fix that without inventing walls across open streets:
 *
 *  - every tower gets a box collider covering its mass, mounted below;
 *  - no tower stands on a carriageway. Four of them did, so each moved a little way to the nearest
 *    plot where the streets pass around it instead of through it (10 to 50 m; the group still rings
 *    the same stretch of the city).
 *
 * The boxes are as wide as the widest drawn part of each tower, which for the tapering Britam and
 * the masted Times Tower means a few metres of invisible wall high above the street — the cheaper
 * trade than a landmark you can drive through. world/skylineLandmarks.test.ts checks the streets.
 */
export const SKYLINE_TOWERS: Record<
  string,
  { x: number; z: number; width: number; depth: number; height: number }
> = {
  Times_Tower_Nairobi: { x: 104.4, z: 24.6, width: 34, depth: 34, height: 137 },
  Teleposta_Towers_Nairobi: { x: -122.5, z: -16.1, width: 32, depth: 26, height: 113 },
  Britam_Tower_UpperHill: { x: -82.9, z: 203.3, width: 38, depth: 34, height: 180 },
  UAP_Old_Mutual_Tower: { x: -25.0, z: 178.0, width: 24, depth: 20, height: 156 },
  NSSF_Building_Nairobi: { x: 55, z: 155, width: 26, depth: 22, height: 96 },
  Nyayo_House_Nairobi: { x: -60.0, z: 22.0, width: 24, depth: 20, height: 84 },
}

/**
 * The collider for every landmark tower: a box from the ground to the top of its drawn mass.
 *
 * Exported for world/skylineLandmarks.test.ts, which drives a ray into each one — a decorative
 * building that only looks solid is the bug this exists to prevent.
 */
export function skylineColliders(rapier: RapierColliderDesc): ColliderDesc[] {
  return Object.values(SKYLINE_TOWERS).map((plot) =>
    rapier.ColliderDesc.cuboid(plot.width / 2, plot.height / 2, plot.depth / 2).setTranslation(
      plot.x,
      plot.height / 2,
      plot.z,
    ),
  )
}

/** The group transform for a landmark: on the ground, on its plot. */
export function tower(name: keyof typeof SKYLINE_TOWERS): [number, number, number] {
  const plot = SKYLINE_TOWERS[name]
  return [plot.x, 0, plot.z]
}

/**
 * The six towers' surfaces.
 *
 * They were the most reflective things in the city: `metalness` up to 0.8 and `roughness` down to
 * 0.16 turned a landmark into a mirrored box that reflected the sky instead of showing its storeys,
 * which — together with the shader on the mapped buildings — is what the playtest meant by
 * "the whole building is a mirror". Painted concrete, anodised frame, tinted but *matte* glass: the
 * numbers below are the same band the rest of the city is held to, and world/materials/
 * buildingMaterial.test.ts checks them.
 *
 * Shared because every one of these towers is unique, and the component never unmounts while the
 * zone is loaded.
 */
export const SKYLINE_MATERIALS = {
  times: new MeshStandardMaterial({ color: '#4a7794', metalness: 0.18, roughness: 0.7 }),
  stone: new MeshStandardMaterial({ color: '#b8b0a0', metalness: 0.1, roughness: 0.78 }),
  teleGlass: new MeshStandardMaterial({ color: '#345064', metalness: 0.16, roughness: 0.68 }),
  britam: new MeshStandardMaterial({ color: '#17877f', metalness: 0.15, roughness: 0.66 }),
  steel: new MeshStandardMaterial({ color: '#c9d2d7', metalness: 0.25, roughness: 0.65 }),
  uap: new MeshStandardMaterial({ color: '#34496f', metalness: 0.16, roughness: 0.7 }),
  cbd: new MeshStandardMaterial({ color: '#827d76', metalness: 0.1, roughness: 0.86 }),
  windows: new MeshStandardMaterial({ color: '#27313a', emissive: '#000000', metalness: 0.1, roughness: 0.65 }),
}

