#!/usr/bin/env node
/**
 * Audit the fleet's drawn roofs against the collision boxes they wear.
 *
 * A vehicle's collision box ends at `spec.height`. The cars are dressed with models off the
 * internet, whose authored heights mean nothing, so `src/vehicles/view/modelFit.ts` scales each
 * one uniformly to the spec: same shape, right size, roof wherever the artist left it. This
 * measures every shipped model in exactly the frame the game draws it in — node transforms, the
 * entry's facing yaw, the ground at y = 0 — runs it through that same fit, and prints how far the
 * drawn roof lands from the collider's.
 *
 * Those two numbers are not supposed to match, and knowing by how much they do not is the point:
 * nothing in the game stands on a vehicle today, so a roof overhang is cosmetic, while a Y stretch
 * is a car that looks wrong. When a climb-on-a-car mechanic arrives, `drawnRoof` is the height it
 * should use and the collider should follow the art. The script exits 1 if the fit ever stops being
 * uniform again, which is the regression this file exists to catch.
 *
 *   npx tsx scripts/vehicle-roofs.mjs            # every model, one line each
 *   npx tsx scripts/vehicle-roofs.mjs car        # one kind only
 *
 * Vertices come out of the GLB's BIN chunk by hand rather than through three's loader, which
 * needs a DOM. The two Draco-compressed hypercars are the exception: their accessor bounds
 * describe the quantisation grid, not the car, so they are reported as unmeasured and the
 * runtime measurement in `toParts` is what governs them.
 */
import { readFileSync } from 'node:fs'
import { Matrix4, Vector3 } from 'three'
import { FLEET_MODELS } from '../src/assets3d/fleetModels.ts'
import { VEHICLES, VEHICLE_KINDS } from '../src/config/vehicles.ts'
import { WIDTH_SLACK, drawnRoof, fitModel } from '../src/vehicles/view/modelFit.ts'

const ROOT = new URL('..', import.meta.url).pathname
/** Where `toParts` finds its models — `src/assets3d/parts.ts` owns this path, and importing it
 *  would drag drei and React into a node script. */
const LITE = '/assets/drive/lite/'
const file = (name) => `${ROOT}public${LITE}${name}.glb`

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

function multiply(a, b) {
  const out = new Array(16)
  for (let column = 0; column < 4; column++)
    for (let row = 0; row < 4; row++) {
      let sum = 0
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[column * 4 + k]
      out[column * 4 + row] = sum
    }
  return out
}

/** GLB TRS, composed the way three.js composes it: translate · rotate · scale. */
function fromTRS(node) {
  if (node.matrix) return node.matrix
  const [x = 0, y = 0, z = 0] = node.translation ?? []
  const [qx = 0, qy = 0, qz = 0, qw = 1] = node.rotation ?? []
  const [sx = 1, sy = 1, sz = 1] = node.scale ?? []
  // The diagonal is 1 minus twice the squared partners. Leave the 1 out and an unrotated node
  // becomes a matrix of zeroes, and every extent in the file collapses onto the origin.
  const rotation = [
    1 - 2 * (qy * qy + qz * qz),
    2 * (qx * qy + qz * qw),
    2 * (qx * qz - qy * qw),
    0,
    2 * (qx * qy - qz * qw),
    1 - 2 * (qx * qx + qz * qz),
    2 * (qy * qz + qx * qw),
    0,
    2 * (qx * qz + qy * qw),
    2 * (qy * qz - qx * qw),
    1 - 2 * (qx * qx + qy * qy),
    0,
    0,
    0,
    0,
    1,
  ]
  return multiply(multiply([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], rotation), [
    sx,
    0,
    0,
    0,
    0,
    sy,
    0,
    0,
    0,
    0,
    sz,
    0,
    0,
    0,
    0,
    1,
  ])
}

function apply(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]
}

/** GLB chunks: the JSON description, then the binary buffer it points at. */
function chunks(bytes) {
  if (bytes.subarray(0, 4).toString('latin1') !== 'glTF') throw new Error('not a GLB')
  let offset = 12
  let json
  let bin
  while (offset < bytes.length) {
    const length = bytes.readUInt32LE(offset)
    const kind = bytes.readUInt32LE(offset + 4)
    const body = bytes.subarray(offset + 8, offset + 8 + length)
    if (kind === 0x4e4f534a) json = JSON.parse(body.toString('utf8'))
    else if (kind === 0x004e4942) bin = body
    offset += 8 + length
  }
  if (!json || !bin) throw new Error('GLB without a JSON or BIN chunk')
  return { json, bin }
}

const COMPONENTS = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const AXES = { SCALAR: 1, VEC2: 2, VEC3: 3 }

/** Every POSITION vertex of one primitive, in the order the accessor stored them. */
function positions(accessor, view, bin) {
  const size = COMPONENTS[accessor.componentType]
  if (!size) throw new Error(`component type ${accessor.componentType}`)
  const axes = AXES[accessor.type]
  if (!axes) throw new Error(`accessor type ${accessor.type}`)
  const stride = view?.byteStride ?? size * axes
  const start = (view?.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
  const read = (at) => {
    if (accessor.componentType === 5126) return bin.readFloatLE(at)
    if (accessor.componentType === 5123) return bin.readUInt16LE(at)
    if (accessor.componentType === 5122) return bin.readInt16LE(at)
    if (accessor.componentType === 5125) return bin.readUInt32LE(at)
    if (accessor.componentType === 5121) return bin.readUInt8(at)
    return bin.readInt8(at)
  }
  const out = []
  for (let i = 0; i < accessor.count; i++) {
    const point = [0, 0, 0] // POSITION is a VEC3; the odd scalar or pair pads with zeroes
    for (let a = 0; a < axes; a++) point[a] = read(start + i * stride + a * size)
    out.push(point[0], point[1], point[2])
  }
  return out
}

/** World transforms of the nodes that carry a mesh, walked from the roots the scene names. */
function meshNodes(gltf) {
  const local = gltf.nodes.map(fromTRS)
  const parented = new Set(gltf.nodes.flatMap((node) => node.children ?? []))
  const roots = (gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? gltf.nodes.map((_, i) => i)).filter(
    (i) => !parented.has(i),
  )
  const found = []
  const walk = (index, parent) => {
    const world = multiply(parent, local[index])
    if (gltf.nodes[index].mesh !== undefined) found.push([gltf.nodes[index].mesh, world])
    for (const child of gltf.nodes[index].children ?? []) walk(child, world)
  }
  for (const root of roots.length ? roots : gltf.nodes.map((_, i) => i)) walk(root, IDENTITY)
  return found
}

/**
 * Width, height and length in the frame the game draws the model in, from its real vertices:
 * what `toParts` measures, without needing a DOM to do it.
 */
function measure(name, yaw) {
  const { json, bin } = chunks(readFileSync(file(name)))
  if ((json.extensionsUsed ?? []).includes('KHR_draco_mesh_compression'))
    throw new Error('Draco-compressed: needs the decoder')
  const spin = new Matrix4().makeRotationY(yaw ?? 0).toArray()
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  let seen = 0
  for (const [meshIndex, node] of meshNodes(json))
    for (const prim of json.meshes[meshIndex].primitives) {
      if (prim.attributes?.POSITION === undefined) continue
      const accessor = json.accessors[prim.attributes.POSITION]
      const view = accessor.bufferView === undefined ? null : json.bufferViews[accessor.bufferView]
      const xyz = positions(accessor, view, bin)
      for (let i = 0; i < xyz.length; i += 3) {
        const p = apply(multiply(spin, node), xyz[i], xyz[i + 1], xyz[i + 2])
        seen++
        for (let k = 0; k < 3; k++) {
          low[k] = Math.min(low[k], p[k])
          high[k] = Math.max(high[k], p[k])
        }
      }
    }
  if (!seen) throw new Error('no POSITION vertices')
  return new Vector3(high[0] - low[0], high[1] - low[1], high[2] - low[2])
}

const wanted = process.argv[2]
if (wanted && !VEHICLE_KINDS.includes(wanted)) {
  console.error(`kind must be one of ${VEHICLE_KINDS.join(', ')}`)
  process.exit(2)
}

let short = 0
let over = 0
let counted = 0
/** Must stay empty: one number, every axis, or the fleet stops looking like cars. */
const warped = []
const COLUMNS = [22, 8, 22, 8, 8, 10, 10, 8]
const row = (cells) => cells.map((c, i) => String(c).padEnd(COLUMNS[i])).join('')
console.log(row(['model', 'kind', 'drawn W x H x L', 'fit', 'y/x', 'roof', 'collider', 'gap']))
FLEET_MODELS.forEach((entry, i) => {
  if (wanted && entry.kind !== wanted) return
  const spec = VEHICLES[entry.kind]
  let size
  try {
    size = measure(entry.name, entry.yaw)
  } catch (error) {
    console.log(row([entry.name, entry.kind, `not measured: ${error.message}`]))
    return
  }
  // The same fit the view puts on the instance matrix, read back off it.
  const fit = fitModel(size, spec, entry.scale ?? 1)
  const scale = new Vector3().setFromMatrixScale(fit)
  if (Math.abs(scale.y - scale.x) > 1e-9 || Math.abs(scale.z - scale.x) > 1e-9) warped.push(entry.name)
  const drawn = drawnRoof(size, spec, entry.scale ?? 1)
  const gap = drawn - spec.height
  counted++
  if (gap < -0.05) short++
  else if (gap > 0.25) over++
  const cells = [
    entry.name,
    entry.kind,
    `${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)}`,
    scale.x.toFixed(3),
    (scale.y / scale.x).toFixed(3),
    `${drawn.toFixed(2)} m`,
    `${spec.height.toFixed(2)} m`,
    `${gap >= 0 ? '+' : '−'}${Math.abs(gap).toFixed(2)}`,
  ]
  console.log(row(cells))
})

for (const kind of VEHICLE_KINDS) {
  if (wanted && kind !== wanted) continue
  console.log(
    `\n${kind}: box roof ${VEHICLES[kind].height} m, ${WIDTH_SLACK}x the width allowed, one scale on every axis.`,
  )
}
console.log(
  `${counted} models measured: ${short} draw under their collider roof, ${over} draw more than 25 cm above it.` +
    ' A roof gap is cosmetic while nothing stands on a car; a non-uniform fit is a warped car.',
)
if (warped.length) {
  console.error(`\nFAIL: non-uniform fit on ${warped.join(', ')} — see src/vehicles/view/modelFit.ts`)
  process.exit(1)
}
