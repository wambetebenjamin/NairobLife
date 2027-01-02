/**
 * The fleet may be scaled. It may not be reshaped.
 *
 * `src/vehicles/view/modelFit.ts` used to put a second factor on Y so a low model would reach the
 * top of its collision box. That is the change that made cars look wrong: stretching a body 15%
 * taller keeps the wheelbase and grows the windscreen, and the eye reads a sun-rotten toy. This
 * file measures the actual shipped `.glb` bytes — the same files the browser loads — runs them
 * through the same fit, and fails if any axis is ever scaled differently from the others again.
 *
 * It also keeps the *reason* the stretch existed honest. The old comment claimed models had to be
 * lifted onto the collider's roof because that is what players stand on. Measured across the fleet,
 * most models already drew above that roof before any lift was applied, and nothing in the game
 * stands on a vehicle at all. If a future change makes that claim true or false in the other
 * direction, the count below fails and says so, rather than letting the comment outlive the facts.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { FLEET_MODELS } from '../src/assets3d/fleetModels.ts'
import { LITE } from '../src/assets3d/parts.ts'
import { VEHICLES } from '../src/config/vehicles.ts'
import { WIDTH_SLACK, drawnRoof, fitModel } from '../src/vehicles/view/modelFit.ts'

const GLB = (name: string) => new URL(`../public${LITE}${name}.glb`, import.meta.url)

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

function readGlb(name: string): { glb: Glb; text: string } {
  const buffer = readFileSync(GLB(name))
  const text = buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString('utf8')
  return { glb: JSON.parse(text) as Glb, text }
}

const CORNERS = [
  [-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1],
] as const

/** The model's own extent in metres, node transforms and all. */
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

/** `toParts` measures a model after the entry's yaw, about the vertical only. */
function turnedSize(glb: Glb, yaw: number): Vector3 {
  const size = modelSize(glb)
  const cos = Math.abs(Math.cos(yaw))
  const sin = Math.abs(Math.sin(yaw))
  return new Vector3(
    size.x * cos + size.z * sin,
    size.y,
    size.x * sin + size.z * cos,
  )
}

/**
 * Every shipped model the file can be read from, in the frame the view fits it in.
 *
 * The two Draco-compressed hypercars are skipped: their stored bounds describe the quantisation
 * grid rather than the car, so `toParts` measures them at load time and no node script can.
 */
const fleet = FLEET_MODELS.map((entry) => {
  const { glb, text } = readGlb(entry.name)
  if (text.includes('KHR_draco_mesh_compression')) return null
  const size = turnedSize(glb, entry.yaw ?? 0)
  // A file with a nonsense node scale measures centimetres or tens of metres; the loader rescues it
  // and there is nothing honest to assert about its proportions.
  if (!(size.z > 0.2 && size.z < 20 && size.x > 0.2 && size.y > 0.2)) return null
  return { entry, spec: VEHICLES[entry.kind], size }
}).filter((case_): case_ is NonNullable<typeof case_> => case_ !== null)

describe('a vehicle model keeps its own proportions', () => {
  it('measured the fleet, rather than skipping everything', () => {
    // Keeps every other case in this file honest: a broken reader would silently pass.
    expect(fleet.length).toBeGreaterThan(FLEET_MODELS.length / 2)
  })

  it('is scaled by one number on all three axes', () => {
    // The headline. A model stretched taller than it is wide is the "items look weird" report.
    for (const { entry, spec, size } of fleet) {
      const scale = new Vector3().setFromMatrixScale(fitModel(size, spec, entry.scale ?? 1))
      expect(scale.y, `${entry.name} is stretched to ${scale.y} against ${scale.x} wide`).toBe(scale.x)
      expect(scale.z, `${entry.name} is stretched along its length`).toBe(scale.x)
    }
  })

  it('has no per-axis scale left anywhere in the fit', () => {
    // The one number is the whole transform, so a Vector3 with three different components in the
    // fit is a regression even if the current models happen not to trigger it.
    const source = readFileSync(new URL('../src/vehicles/view/modelFit.ts', import.meta.url), 'utf8')
    const axes = [...source.matchAll(/new Vector3\(([^)]*)\)/g)].map((match) =>
      match[1].split(',').map((part) => part.trim()),
    )
    expect(axes.length).toBeGreaterThan(0)
    for (const parts of axes) {
      if (parts.length !== 3) continue
      expect(parts[0], `scaled ${parts[0]} across, ${parts[1]} up`).toBe(parts[1])
      expect(parts[0], `scaled ${parts[0]} across, ${parts[2]} along`).toBe(parts[2])
    }
    expect(source).not.toContain('ROOF_LIFT')
    expect(source).not.toContain('roofLift')
  })
})

describe('the fitted model still wears its spec', () => {
  it('stays inside the length and width the physics allows', () => {
    // An entry's `scale` is a deliberate nudge — a police pickup is meant to draw 12% bigger than
    // the sedan it shares a box with — so the box it has to fit is that same nudge wider. What is not
    // allowed is overshooting it on one axis while matching on another.
    for (const { entry, spec, size } of fleet) {
      const nudge = entry.scale ?? 1
      const matrix = fitModel(size, spec, nudge)
      const s = Math.abs(matrix.elements[0]!)
      const fit = size.clone().applyMatrix4(matrix)
      expect(s * size.z, `${entry.name} overruns its ${spec.length} m box`).toBeLessThanOrEqual(
        spec.length * nudge + 1e-6,
      )
      expect(s * size.x, `${entry.name} is wider than ${WIDTH_SLACK}x its box`).toBeLessThanOrEqual(
        spec.width * WIDTH_SLACK * nudge + 1e-6,
      )
      expect(fit.x, `${entry.name} came out of the fit NaN`).toBe(fit.x)
      // One number, read back off the matrix the instance will actually wear.
      const axes = new Vector3().setFromMatrixScale(matrix)
      expect(axes.y).toBe(axes.x)
      expect(axes.z).toBe(axes.x)
    }
  })

  it('is a vehicle, not a double-decker or a doorstop', () => {
    // The drawn roof has to stay inside a range where a car still reads as a car. This is the claim
    // the old stretch was written to protect, measured instead of enforced by distortion.
    for (const { entry, spec, size } of fleet) {
      const roof = drawnRoof(size, spec, entry.scale ?? 1)
      expect(roof, `${entry.name} draws ${roof.toFixed(2)} m of roof`).toBeGreaterThan(0.4)
      expect(roof, `${entry.name} draws ${roof.toFixed(2)} m of roof`).toBeLessThan(3.2)
    }
  })

  it('leaves the roof question as open as the audit says it is', () => {
    // `modelFit.ts` justifies the uniform fit by pointing out that most models already draw above
    // their collision box, and that nothing stands on a car. If a re-scale of the fleet ever makes
    // that false, the justification in that file has to be rewritten, and this fails loudly enough
    // to make whoever did it read the paragraph.
    let above = 0
    let below = 0
    const gaps: string[] = []
    for (const { entry, spec, size } of fleet) {
      const gap = drawnRoof(size, spec, entry.scale ?? 1) - spec.height
      gaps.push(`${entry.name} ${gap >= 0 ? '+' : '−'}${Math.abs(gap).toFixed(2)}`)
      if (gap > 0.25) above++
      else if (gap < -0.05) below++
    }
    expect(above, `only ${above} models overhang their box: ${gaps.join(', ')}`).toBeGreaterThan(
      below,
    )
  })
})
