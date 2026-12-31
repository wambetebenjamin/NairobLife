/**
 * The one building that is a downloaded model rather than map geometry — and the collider that
 * goes with it.
 *
 * `Buildings.tsx` fits this glTF to the mapped footprint of Cooperative Bank House, which means
 * the drawn building is exactly the size of that footprint: never wider, never taller, standing on
 * the plot's base height. So the collision shape does not have to be reverse-engineered from the
 * mesh; it can be the same box the fitter was given. world/Buildings.tsx mounts it from here, and
 * world/physics/buildingColliders.test.ts proves the two agree — the model used to be drawn with
 * nothing behind it, and the playtest drove straight through it.
 */
import type { ColliderDesc } from '@dimforge/rapier3d-compat'
import type { ZoneBuilding } from './zone/format'
import type { RapierColliderDesc } from './physics/buildingColliders'

/** The plot the model is fitted into, in world metres. */
export interface HouseSite {
  x: number
  z: number
  width: number
  depth: number
  height: number
  base: number
  /** Name of the building that gave us this plot. */
  name: string
}

export const COOPERATIVE_HOUSE = 'Cooperative Bank House'

/**
 * The footprint of {@link COOPERATIVE_HOUSE}, or null when the loaded zone has no such building.
 *
 * A bounding box of the mapped ring, which is what the model is scaled to: the ring is a blocky
 * outline of the real thing, so a tight box is the honest description of what is drawn.
 */
export function cooperativeHouseSite(buildings: ZoneBuilding[], q: number): HouseSite | null {
  const building = buildings.find((candidate) => candidate.n === COOPERATIVE_HOUSE)
  if (!building) return null
  const xs = building.p.filter((_, i) => i % 2 === 0)
  const zs = building.p.filter((_, i) => i % 2 === 1)
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / (2 * q),
    z: (Math.min(...zs) + Math.max(...zs)) / (2 * q),
    width: (Math.max(...xs) - Math.min(...xs)) / q,
    depth: (Math.max(...zs) - Math.min(...zs)) / q,
    height: building.h,
    base: building.b ?? 0,
    name: building.n ?? COOPERATIVE_HOUSE,
  }
}

/**
 * A box filling the plot, from its base to the top of the model.
 *
 * Exported apart from the component so that a test can mount it in a real Rapier world; the drawn
 * mesh and this box come from the same numbers, so one cannot move without the other.
 */
export function cooperativeHouseCollider(
  rapier: RapierColliderDesc,
  site: HouseSite | null,
): ColliderDesc[] {
  if (!site) return []
  return [
    rapier.ColliderDesc.cuboid(site.width / 2, site.height / 2, site.depth / 2).setTranslation(
      site.x,
      site.base + site.height / 2,
      site.z,
    ),
  ]
}
