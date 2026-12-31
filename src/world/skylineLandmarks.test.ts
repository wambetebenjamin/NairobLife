/**
 * The hand-built landmark towers are buildings, not decals.
 *
 * `NairobiSkylineBuildings` draws six of Nairobi's icons — Times Tower, Teleposta, Britam, UAP,
 * NSSF, Nyayo House — as art with no part in the map. That combination is what the playtest's
 * "I drove through a building" report came from: nothing there was ever going to stop a car, and
 * four of the six were standing in the middle of a street while they did it.
 *
 * Both halves of the fix are checked here: a tower must stand where no carriageway runs through
 * it, and a tower must be solid, with its collision box at the face you can see.
 */
import RAPIER from '@dimforge/rapier3d-compat'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadBakedZone } from '../testing/zoneFixture'
import { SKYLINE_TOWERS, skylineColliders } from './skylineTowers'
import { ZoneIndex } from './zone/zoneIndex'

beforeAll(async () => {
  await RAPIER.init()
})

const index = new ZoneIndex(loadBakedZone())

/**
 * Metres of road centre line that run through a footprint — either inside it, or within half a
 * carriageway of it, which is the same thing once the kerb is drawn.
 */
function streetThrough(plot: { x: number; z: number; width: number; depth: number }): string {
  const x0 = plot.x - plot.width / 2
  const x1 = plot.x + plot.width / 2
  const z0 = plot.z - plot.depth / 2
  const z1 = plot.z + plot.depth / 2
  const blocked: string[] = []
  index.roadsNear(plot.x, plot.z, Math.hypot(plot.width, plot.depth) / 2 + 20, (segment) => {
    const { ax, az, bx, bz, road } = segment
    if (road.e) return // an under-construction ribbon is not a street yet
    const reach = (road.w ?? 6) / 2 + 1
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2))
    for (let k = 0; k <= steps; k++) {
      const px = ax + ((bx - ax) * k) / steps
      const pz = az + ((bz - az) * k) / steps
      const inside = px > x0 && px < x1 && pz > z0 && pz < z1
      const nearX = Math.min(Math.max(px, x0), x1)
      const nearZ = Math.min(Math.max(pz, z0), z1)
      if (!inside && Math.hypot(px - nearX, pz - nearZ) >= reach) continue
      const name = `${road.n || 'an unnamed street'} (${road.w ?? 6} m)`
      if (!blocked.includes(name)) blocked.push(name)
      return
    }
  })
  return blocked.join(', ')
}

describe('the skyline landmarks', () => {
  const names = Object.keys(SKYLINE_TOWERS)

  it('are all placed', () => {
    expect(names).toHaveLength(6)
  })

  for (const name of names) {
    const plot = SKYLINE_TOWERS[name]

    it(`${name} stands clear of every street`, () => {
      expect(streetThrough(plot), `${name} has a road running through it`).toBe('')
    })

    it(`${name} is solid: a ray aimed at it stops at the drawn face`, () => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
      for (const desc of skylineColliders(RAPIER)) world.createCollider(desc)
      world.step()
      // Straight in from the south, at the height of a car's bonnet.
      const origin = { x: plot.x, y: 1.2, z: plot.z + plot.depth / 2 + 10 }
      const hit = world.castRay(new RAPIER.Ray(origin, { x: 0, y: 0, z: -1 }), 20, true)
      expect(hit, `${name} has nothing to hit`).toBeTruthy()
      // The collider is the box the art is drawn in, so the wall is where the picture is.
      expect(hit!.timeOfImpact).toBeCloseTo(10, 1)
      world.free()
    })
  }
})
