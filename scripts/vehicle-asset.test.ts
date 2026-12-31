/**
 * The one imported car in the game, checked as data rather than as pixels.
 *
 * `public/assets/vehicles/cc0-compact-car.glb` replaces the procedural mesh for a single vehicle (see
 * docs/FREE_ASSETS.md), which makes it the only vehicle whose shape can change without touching a line
 * of code — a re-export from Blender with a squashed node transform, or an axis-unit change, would
 * deform the hero car while every test of the engine's maths stayed green. So the file itself is
 * measured here: node-side, where reading a binary is normal (the browser-side contract lives in
 * src/vehicles/view/vehiclePose.test.ts).
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { VEHICLES } from '../src/config/vehicles'

type Glb = {
  nodes: { name?: string; scale?: number[]; translation?: number[]; rotation?: number[] }[]
  meshes: { name?: string; primitives: { attributes: { POSITION?: number } }[] }[]
  accessors: { min: number[]; max: number[] }[]
}

const glbPath = fileURLToPath(
  new URL('../public/assets/vehicles/cc0-compact-car.glb', import.meta.url),
)

/** The GLB's JSON chunk: node transforms, and the union of every mesh's declared extents. */
function readHero(): { gltf: Glb; size: [number, number, number] } {
  const bytes = readFileSync(glbPath)
  expect(bytes.subarray(0, 4).toString('latin1')).toBe('glTF')
  const jsonLength = bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Glb
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  for (const mesh of gltf.meshes) {
    for (const primitive of mesh.primitives) {
      const index = primitive.attributes.POSITION
      expect(index, `mesh ${mesh.name} has no POSITION attribute`).toBeDefined()
      const accessor = gltf.accessors[index!]
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis], accessor.min[axis])
        high[axis] = Math.max(high[axis], accessor.max[axis])
      }
    }
  }
  return { gltf, size: [high[0] - low[0], high[1] - low[1], high[2] - low[2]] }
}

describe('the shipped hero car file', () => {
  it('carries no baked non-uniform scale', () => {
    // A squashed node inside the asset deforms the car from inside the model, where no engine-side
    // transform code can see it and no mount contract can undo it.
    const { gltf } = readHero()
    expect(gltf.nodes.length).toBeGreaterThan(0)
    for (const node of gltf.nodes) {
      if (!node.scale) continue
      const [sx, sy, sz] = node.scale
      expect(Math.abs(sx - sy), `node ${node.name} ${node.scale}`).toBe(0)
      expect(Math.abs(sy - sz), `node ${node.name} ${node.scale}`).toBe(0)
    }
  })

  it('is authored in metres and matches the car it stands in for', () => {
    const { size } = readHero()
    const spec = VEHICLES.car
    // Width and length carry the silhouette against the instanced cars parked next to it.
    expect(size[0] / spec.width).toBeGreaterThan(0.9)
    expect(size[0] / spec.width).toBeLessThan(1.1)
    expect(size[2] / spec.length).toBeGreaterThan(0.95)
    expect(size[2] / spec.length).toBeLessThan(1.05)
    // The known disagreement, measured rather than remembered: the drawn car is a low-slung 1.18 m,
    // while the spec and the collider built from it say 1.46 m. Standing on this roof therefore
    // floats the player about 0.28 m above what they can see. Pinned so the gap is written somewhere a
    // machine checks, and cannot widen quietly on the next re-export.
    expect(size[1]).toBeGreaterThan(1.1)
    expect(size[1]).toBeLessThan(spec.height)
  })
})

describe('the mount the game builds for it', () => {
  it('poses the root and puts the asset convention on the visual group', () => {
    // The bug this pins: the facing half-turn used to be added to the mount's *yaw*, and under YXZ
    // that conjugates pitch into the flipped frame and inverts it — the hero car nosed down on an
    // uphill while every instanced car of the same model nosed up. Parked on flat ground the two
    // agreed exactly, which is why it took driving to see. See vehiclePose.ts for the maths.
    const source = readFileSync(
      fileURLToPath(new URL('../src/vehicles/Vehicles.tsx', import.meta.url)),
      'utf8',
    )
    const featured = source.slice(source.indexOf('function FeaturedVehicle'))
    expect(featured).toContain('applyVehiclePose(root.current, pose)')
    expect(featured).toContain('<group name="cc0-featured-car-visual" rotation-y={Math.PI}>')
    expect(featured).not.toContain('pose.yaw + Math.PI')
    expect(featured).not.toMatch(/root\.current\.scale/)
  })
})
