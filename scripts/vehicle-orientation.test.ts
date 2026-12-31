/**
 * Which way the uploaded vehicle models face.
 *
 * `toParts` asks each fleet entry for a `yaw` that brings the model's nose to +z, and
 * `fitModel` then scales the model using *the axis it takes for length*. Get that yaw wrong on
 * a file drawn lying on its side and the game shrinks it to squeeze a length into a width and
 * drives it backwards — which is what the bodas did. `scripts/vehicle-roofs.mjs` measures the
 * same thing from the command line; this keeps the answer honest in CI, because nobody runs
 * that script before committing.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { FLEET_MODELS } from '../src/assets3d/fleetModels.ts'
import { VEHICLES } from '../src/config/vehicles.ts'
import { LITE } from '../src/assets3d/parts.ts'

/** Where the game's own loader looks for them: `src/assets3d/parts.ts`. */
const GLB = (name: string) => new URL(`../public${LITE}${name}.glb`, import.meta.url)

/** The parts of a glTF this file cares about. */
interface Glb {
  nodes?: {
    children?: number[]
    translation?: number[]
    rotation?: number[]
    scale?: number[]
    mesh?: number
  }[]
  meshes?: { primitives: { attributes: { POSITION: number } }[] }[]
  accessors?: { min?: number[]; max?: number[] }[]
  scenes?: { nodes?: number[] }[]
}

/** A GLB is a JSON chunk followed by a binary chunk; the JSON alone is enough to measure it. */
function readGlb(name: string): { glb: Glb; text: string } {
  const buffer = readFileSync(GLB(name))
  const text = buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString('utf8')
  return { glb: JSON.parse(text) as Glb, text }
}

const CORNERS = [
  [-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1],
] as const

/**
 * The size of a model in the metres its own node transforms describe.
 *
 * Reading the stored accessor bounds alone is not enough: `taos` scales its mesh down fifty
 * times and `lc_b` leaves a 35 m node scale on the floor, so both would report a size the
 * loader never draws.
 */
function modelSize(glb: Glb): Vector3 {
  const world = new Map<number, Matrix4>()
  const walk = (index: number, parent: Matrix4): void => {
    const node = glb.nodes?.[index]
    if (!node) return
    const matrix = new Matrix4().multiplyMatrices(
      parent,
      new Matrix4().compose(
        new Vector3(...(node.translation ?? [0, 0, 0])),
        new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
        new Vector3(...(node.scale ?? [1, 1, 1])),
      ),
    )
    world.set(index, matrix)
    for (const child of node.children ?? []) walk(child, matrix)
  }
  const roots = glb.scenes?.[0]?.nodes ?? glb.nodes?.map((_, i) => i) ?? []
  for (const root of roots) walk(root, new Matrix4())

  const low = new Vector3(Infinity, Infinity, Infinity)
  const high = new Vector3(-Infinity, -Infinity, -Infinity)
  const corner = new Vector3()
  for (const [index, node] of (glb.nodes ?? []).entries()) {
    if (node.mesh === undefined) continue
    const matrix = world.get(index) ?? new Matrix4()
    for (const primitive of glb.meshes?.[node.mesh]?.primitives ?? []) {
      const accessor = glb.accessors?.[primitive.attributes.POSITION]
      if (!accessor?.min || !accessor?.max) continue
      for (const [sx, sy, sz] of CORNERS) {
        corner.set(
          sx > 0 ? accessor.max[0] : accessor.min[0],
          sy > 0 ? accessor.max[1] : accessor.min[1],
          sz > 0 ? accessor.max[2] : accessor.min[2],
        )
        corner.applyMatrix4(matrix)
        low.min(corner)
        high.max(corner)
      }
    }
  }
  return high.sub(low)
}

/** What `toParts` leaves behind: the file turned about y by the entry's yaw. */
function turned(size: Vector3, yaw = 0): { width: number; length: number } {
  const cos = Math.abs(Math.cos(yaw))
  const sin = Math.abs(Math.sin(yaw))
  return { width: size.x * cos + size.z * sin, length: size.x * sin + size.z * cos }
}

describe('a fleet model faces the way the vehicles drive', () => {
  const measured: string[] = []
  for (const entry of FLEET_MODELS) {
    it(`${entry.name} is drawn longer than it is wide`, () => {
      const { glb, text } = readGlb(entry.name)
      // Draco: the stored bounds describe the quantisation grid, not the car.
      if (text.includes('KHR_draco_mesh_compression')) return
      const size = turned(modelSize(glb), entry.yaw)
      // A file with a nonsense node scale measures centimetres or tens of metres. The loader
      // rescues it by fitting to the spec, and its orientation is not something this can read.
      if (!(size.length > 0.2 && size.length < 20 && size.width > 0.2)) return
      measured.push(entry.name)
      expect(
        size.length,
        `${entry.name} lies sideways: ${size.width.toFixed(2)} m across the road, ${size.length.toFixed(2)} m along it`,
      ).toBeGreaterThan(size.width)
    })
  }

  it('measured most of the fleet, rather than skipping everything', () => {
    // Keeps the two escapes above honest: if the reader stopped working, every case would skip.
    expect(measured.length).toBeGreaterThan(FLEET_MODELS.length / 2)
  })

  it('stands the bodas up at their full length', () => {
    // Both uploads are modelled nose along −x, so the half-turn every model gets is not enough:
    // they need a quarter turn, and which end it points at is what the file's own height profile
    // says — the widest, highest cluster of vertices (bars and mirrors) sits over the −x wheel
    // and the tail tapers away from it.
    const spec = VEHICLES.boda
    for (const name of ['bike_a', 'bike_b']) {
      const entry = FLEET_MODELS.find((model) => model.name === name)
      expect(entry, `${name} is not in the fleet`).toBeTruthy()
      expect(Math.abs(Math.abs(entry?.yaw ?? 0) - Math.PI / 2), `${name} is not stood up`).toBeLessThan(1e-6)
      const size = turned(modelSize(readGlb(name).glb), entry?.yaw)
      // A boda is about two metres nose to tail. Before the turn it measured that *across* the
      // road, and the fit squeezed the whole 1.9 m of it into the 0.88 m box width.
      expect(size.length, `${name} does not show its length`).toBeGreaterThan(spec.length * 0.8)
      expect(size.width, `${name} is too wide for a motorcycle`).toBeLessThan(spec.length * 0.5)
    }
  })
})
