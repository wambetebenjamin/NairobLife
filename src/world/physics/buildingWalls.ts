/**
 * Which side of a building's wall a point is on.
 *
 * The city collides as a shell: the triangles a building is drawn from are also its collision
 * shape (see buildingColliders.ts), and a shell has no inside. Rapier will happily report the
 * nearest point on a wall that is behind you, because as far as a shell is concerned behind and
 * in front are the same place.
 *
 * That is enough while a car stays outside. The moment one circle crosses a wall — at a corner,
 * where two walls converge and hand the car from one to the other, or on a big step at speed —
 * "push away from the nearest surface" pushes it *into* the building, and the far side is then
 * as open as the near one was. A drive-through building is exactly this, and it is invisible on
 * screen: the wall is there, the car simply ignores it.
 *
 * The zone's footprints do know which side is which, and they are the rings the walls are
 * extruded from, so the answer costs one grid lookup and a handful of segment distances.
 */
import type { ZoneIndex } from '../zone/zoneIndex'
import type { ZoneBuilding } from '../zone/format'

/** A point on the wall a body has to get back out through. */
export interface WallPoint {
  x: number
  z: number
}

export interface BuildingWalls {
  /**
   * Fill `out` with the nearest point on the wall of the building containing (x, y, z), and
   * return true. False when the point is in the open, above the building, or in a courtyard.
   */
  wall(x: number, y: number, z: number, out: WallPoint): boolean
}

/**
 * The nearest point on a closed ring to (x, z), plus how far away it is.
 *
 * Holes count: a wall around a courtyard is as much a wall as the outer one, and the point
 * inside a courtyard is asked for here only when it is *not* in the building, so the nearest
 * hole edge is the way out.
 */
function nearestOnRing(x: number, z: number, ring: number[], best: WallPoint & { d: number }): void {
  for (let i = 0; i < ring.length; i += 2) {
    const ax = ring[i]
    const az = ring[i + 1]
    const j = (i + 2) % ring.length
    const dx = ring[j] - ax
    const dz = ring[j + 1] - az
    const lenSq = dx * dx + dz * dz
    const t = lenSq > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / lenSq)) : 0
    const px = ax + dx * t
    const pz = az + dz * t
    const d = Math.hypot(px - x, pz - z)
    if (d < best.d) {
      best.d = d
      best.x = px
      best.z = pz
    }
  }
}

/**
 * Walls for one zone.
 *
 * `index.buildingAt` answers with the footprint containing a point, skipping parts of the city
 * that float (a tower's crown, a skybridge: you can drive under those), which is the same test
 * the map uses to decide what a car has crashed into. Heights come straight from the zone file,
 * so a building's wall is treated as solid over exactly the range it is drawn.
 */
export function createBuildingWalls(index: ZoneIndex): BuildingWalls {
  const q = index.file.q
  const scratch = { x: 0, z: 0, d: Infinity }
  const ringOf = (building: ZoneBuilding, field: 'p' | 'hs', which = 0) =>
    (field === 'p' ? building.p : (building.hs ?? [])[which] ?? []).map((value) => value / q)

  return {
    wall(x, y, z, out) {
      const building = index.buildingAt(x, z)
      if (!building) return false
      // The extrusion tops out at the mapped height; anything above it is on a roof, in the air,
      // or on a shaped cap that recedes inward — none of which is a wall to escape through.
      if (y > building.h) return false

      scratch.d = Infinity
      nearestOnRing(x, z, ringOf(building, 'p'), scratch)
      for (let i = 0; i < (building.hs?.length ?? 0); i++) nearestOnRing(x, z, ringOf(building, 'hs', i), scratch)
      if (scratch.d === Infinity) return false
      out.x = scratch.x
      out.z = scratch.z
      return true
    },
  }
}
