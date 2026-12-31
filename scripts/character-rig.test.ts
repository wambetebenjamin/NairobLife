/**
 * The uploaded people, as their files actually are.
 *
 * `src/assets3d/rig.ts` says which bone of a figure the walk runs on, and `character.ts` turns a
 * figure by `Math.PI` because the files face +z while the game's people face -z. Both claims are
 * about bytes in `.glb` files, so both are checked against those bytes here rather than against a
 * mock: a role that resolves to nothing is a person standing like a statue with their feet sliding
 * down the road, and a figure turned the wrong way walks backwards through the crowd. Neither shows
 * up in a screenshot of a street seen from a car, which is exactly why the vehicle yaw needed the
 * same kind of file (see `vehicle-orientation.test.ts`) and why these needed it too.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import { FIGURES, HEIGHTS, paintsOwnFace, resolveRig, RIG } from '../src/assets3d/rig.ts'

/** The parts of a glTF this file cares about. */
interface Glb {
  nodes?: {
    name?: string
    children?: number[]
    translation?: number[]
    rotation?: number[]
    mesh?: number
  }[]
  extensionsRequired?: string[]
  accessors?: { min?: number[]; max?: number[] }[]
  meshes?: { primitives: { attributes?: Record<string, number> }[] }[]
  materials?: { name?: string }[]
}

/**
 * A figure, measured out of its own file.
 *
 * Node transforms compose the usual way: a node's translation is a distance *in its parent's frame*,
 * so it is rotated by everything above it, and its own rotation only turns what hangs below.
 * Getting that backwards puts a standing person's head under their feet, which is how this file was
 * first convinced it had found an upside-down rig.
 */
class Figure {
  readonly names: string[] = []
  readonly parents = new Map<string, string>()
  readonly world = new Map<string, Vector3>()
  readonly url: string
  readonly glb: Glb

  constructor(url: string, glb: Glb) {
    this.url = url
    this.glb = glb
    const nodes = glb.nodes ?? []
    const parent = new Map<number, number>()
    for (let i = 0; i < nodes.length; i++) for (const child of nodes[i]?.children ?? []) parent.set(child, i)
    const at = new Map<number, Vector3>()
    const turned = new Map<number, Quaternion>()
    const place = (i: number): void => {
      if (at.has(i)) return
      const node = nodes[i]!
      const local = new Vector3(...(node.translation ?? [0, 0, 0]))
      const spin = new Quaternion(...(node.rotation ?? [0, 0, 0, 1]))
      const above = parent.get(i)
      if (above === undefined) {
        at.set(i, local)
        turned.set(i, spin)
      } else {
        place(above)
        at.set(i, local.applyQuaternion(turned.get(above)!).add(at.get(above)!))
        turned.set(i, turned.get(above)!.clone().multiply(spin))
      }
    }
    for (let i = 0; i < nodes.length; i++) {
      place(i)
      if (nodes[i]?.name) {
        this.names.push(nodes[i]!.name!)
        this.world.set(nodes[i]!.name!, at.get(i)!)
        const above = parent.get(i)
        if (above !== undefined) this.parents.set(nodes[i]!.name!, nodes[above]?.name ?? '')
      }
    }
  }

  /** The roles a walk needs, resolved against this file. */
  roles(): Record<string, string | undefined> {
    return resolveRig(this.names.map((name) => ({ name, parent: this.parents.get(name) }))) as Record<
      string,
      string | undefined
    >
  }

  /**
   * Whether the height the file *declares* for its geometry is the height its own bones are.
   *
   * A quantiser writes a sentinel into POSITION min/max instead of the real box - ±0.01 on three of
   * these, ±32767 on rosa - so the header cannot be used to size anybody. `createCharacter` measures
   * the decoded meshes (`Box3.setFromObject`), which is the only thing here that tells the truth.
   */
  declaredHeightHonest(): boolean {
    let lo = Infinity
    let hi = -Infinity
    for (const mesh of this.glb.meshes ?? []) {
      for (const primitive of mesh.primitives ?? []) {
        const accessor = this.glb.accessors?.[primitive.attributes?.POSITION ?? -1]
        if (!accessor?.min || !accessor?.max) return false
        lo = Math.min(lo, accessor.min[1])
        hi = Math.max(hi, accessor.max[1])
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false
    const roles = this.roles()
    const bones = Math.abs(this.point(roles.head).y - this.point(roles.footL).y)
    return hi - lo > bones * 0.5 && hi - lo < bones * 2
  }

  point(name: string | undefined): Vector3 {
    const found = name ? this.world.get(name) : undefined
    if (!found) throw new Error(`${this.url}: no bone named ${name}`)
    return found
  }
}

/** Read a shipped figure. The url is the one the game loads, so a wrong path fails here first. */
function read(url: string): Figure {
  const buffer = readFileSync(new URL(`../public${url}`, import.meta.url))
  const text = buffer.subarray(20, 20 + buffer.readUInt32LE(12)).toString('utf8')
  return new Figure(url, JSON.parse(text) as Glb)
}

const figures = FIGURES.map((figure) => ({ figure, file: read(figure.url) }))
const byName = new Map(figures.map((entry) => [entry.figure.name, entry.file]))

/**
 * Every role the walk asks for, and the bone the game's *original* hard-coded lookup picked.
 *
 * `spine` is spelled out as the rule it used — the first of `Spine02 / Spine01 / Spine` that is a
 * child of the hips, else `Spine` — because the mannequins are not consistent among themselves: on
 * p3 the topmost spine link hangs straight off the hips, so the old code chose `Spine02` there and
 * `Spine` on the others. Reproducing the rule, rather than one file's answer, is what proves the
 * table changed nothing for the four figures that already walked.
 */
const LEGACY_SPINE = ['Spine02', 'Spine01', 'Spine']
const LEGACY = {
  hips: 'Hips',
  head: 'Head',
  armL: 'LeftArm',
  elbowL: 'LeftForeArm',
  handL: 'LeftHand',
  armR: 'RightArm',
  elbowR: 'RightForeArm',
  handR: 'RightHand',
  thighL: 'LeftUpLeg',
  kneeL: 'LeftLeg',
  footL: 'LeftFoot',
  thighR: 'RightUpLeg',
  kneeR: 'RightLeg',
  footR: 'RightFoot',
}

describe('the figures the game loads', () => {
  it('are all there, and all of a size a person is', () => {
    expect(figures.length).toBe(5)
    expect(FIGURES.map((f) => f.name)).toEqual(['man', 'p3', 'p1', 'p2', 'rosa'])
    for (const [index, entry] of figures.entries()) {
      expect(entry.figure.url, entry.figure.name).toMatch(/\.glb$/)
      expect(HEIGHTS[index], entry.figure.name).toBeGreaterThan(1.3)
      expect(HEIGHTS[index], entry.figure.name).toBeLessThan(2)
      expect(entry.file.names.length, `${entry.figure.name} has no nodes`).toBeGreaterThan(10)
    }
  })

  it('are decodable by the loader the game uses', () => {
    // drei's useGLTF registers three-stdlib's meshopt decoder when it builds a GLTFLoader. If that
    // import ever goes away, a file that requires EXT_meshopt_compression does not fail loudly — it
    // just never appears in the street.
    const drei = readFileSync(new URL('../node_modules/@react-three/drei/core/Gltf.js', import.meta.url), 'utf8')
    expect(drei).toContain('setMeshoptDecoder')
    expect(drei).toContain('MeshoptDecoder')
    const stdlib = readFileSync(new URL('../node_modules/three-stdlib/index.js', import.meta.url), 'utf8')
    expect(stdlib).toMatch(/MeshoptDecoder/)
  })

  it('only need extensions the game already knows how to decode', () => {
    // drei's useGLTF registers a meshopt decoder by default, and three's GLTFLoader carries
    // EXT_texture_webp and KHR_mesh_quantization built in. Anything else on this list would be a
    // file the loading screen cannot get past.
    const supported = new Set(['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'])
    for (const entry of figures) {
      for (const needed of entry.file.glb.extensionsRequired ?? [])
        expect(supported.has(needed), `${entry.figure.name}: ${needed}`).toBe(true)
    }
    expect(byName.get('rosa')!.glb.extensionsRequired).toContain('EXT_meshopt_compression')
  })
})

describe('the bones a walk runs on', () => {
  it('resolve for every figure, every role', () => {
    for (const entry of figures) {
      const roles = entry.file.roles()
      for (const role of Object.keys(RIG))
        expect(roles[role], `${entry.figure.name} has no bone for ${role}`).toBeTruthy()
    }
  })

  it('resolve to the bones the game has always moved, on the mannequins', () => {
    // The table must not change how the four figures that already walk behave: same names, same
    // joints. If one of these ever comes out different, the crowd's walk changes with it.
    for (const entry of figures.filter((e) => e.figure.name !== 'rosa')) {
      const roles = entry.file.roles()
      for (const [role, name] of Object.entries(LEGACY))
        expect(roles[role], `${entry.figure.name}.${role}`).toBe(name)
      const parents = entry.file.parents
      const legacy = LEGACY_SPINE.find((n) => parents.get(n) === roles.hips) ?? 'Spine'
      expect(roles.spine, entry.figure.name).toBe(legacy)
    }
  })

  it('resolve to a Daz skeleton on rosa', () => {
    const rosa = byName.get('rosa')!
    expect(rosa.roles()).toMatchObject({
      hips: 'root',
      spine: 'spine05',
      head: 'head',
      armL: 'upperarm01.L',
      elbowL: 'lowerarm01.L',
      handL: 'wrist.L',
      thighL: 'upperleg01.L',
      kneeL: 'lowerleg01.L',
      footL: 'foot.L',
      thighR: 'upperleg01.R',
      footR: 'foot.R',
    })
    // Not the twist links: turning one of those moves nothing above it.
    expect(rosa.roles()['armL']).not.toContain('02')
    expect(rosa.parents.get('spine05')).toBe('root')
    expect(rosa.parents.get('upperleg01.L')).toBe('pelvis.L')
    expect(rosa.parents.get('lowerleg01.L')).toBe('upperleg02.L')
  })

  it('hang down, so "aim at straight down" has something to work from', () => {
    for (const entry of figures) {
      const roles = entry.file.roles()
      const hips = entry.file.point(roles.hips)
      const head = entry.file.point(roles.head)
      expect(head.y - hips.y, entry.figure.name).toBeGreaterThan(0.3)
      for (const [thigh, knee, foot] of [
        ['thighL', 'kneeL', 'footL'],
        ['thighR', 'kneeR', 'footR'],
      ] as const) {
        const up = entry.file.point(roles[thigh])
        const middle = entry.file.point(roles[knee])
        const down = entry.file.point(roles[foot])
        expect(up.y - middle.y, `${entry.figure.name}.${thigh}`).toBeGreaterThan(0.05)
        expect(middle.y - down.y, `${entry.figure.name}.${knee}`).toBeGreaterThan(0.05)
      }
      for (const [arm, elbow] of [
        ['armL', 'elbowL'],
        ['armR', 'elbowR'],
      ] as const) {
        const shoulder = entry.file.point(roles[arm])
        const lower = entry.file.point(roles[elbow])
        expect(shoulder.y - lower.y, `${entry.figure.name}.${arm}`).toBeGreaterThan(0)
      }
    }
  })
})

describe('how big they are, and in what units', () => {
  const span = (file: Figure): number => {
    const roles = file.roles()
    return file.point(roles.head).y - file.point(roles.footL).y
  }

  it('hang the bones where a body has them', () => {
    // The one thing `createCharacter` assumes about every file is that the bones it drives are where
    // a person's bones are: head above hips, feet below, the pair roughly a body apart. A table that
    // answered `footL` with a wrist would still load, still walk, and look absurd.
    for (const entry of figures) {
      const file = entry.file
      const roles = file.roles()
      const hips = file.point(roles.hips)
      const head = file.point(roles.head)
      const foot = file.point(roles.footL)
      const neck = head.y - hips.y
      const leg = hips.y - foot.y
      expect(neck, `${entry.figure.name} has its head below its hips`).toBeGreaterThan(0)
      expect(leg, `${entry.figure.name} has its foot above its hips`).toBeGreaterThan(0)
      // Proportions, not distances: a torso is roughly a leg and a head sits a short way over the
      // hips, whatever unit the file was saved in. A role that resolved to the wrong bone breaks
      // this long before it breaks the sign test above.
      expect(neck / leg, `${entry.figure.name} neck-to-leg ratio`).toBeGreaterThan(0.4)
      expect(neck / leg, `${entry.figure.name} neck-to-leg ratio`).toBeLessThan(1.6)
    }
  })

  it('are NOT all written in the same units', () => {
    // Measured, not assumed: p3's bones span 133 of them, man's span 0.8, because the drive converter
    // exported some figures centimetres-first. The game only stays
    // sane because `createCharacter` fits the MESH to the requested height and the walk never
    // translates a bone. Anyone tempted to size a figure from its bones should read this first:
    // a hip-to-ankle distance of 0.55 means 55 cm on one file and 5.5 m on another.
    const spans = figures.map((entry) => span(entry.file))
    const centimetres = spans.filter((value) => value > 50)
    const metres = spans.filter((value) => value < 5)
    expect(centimetres.length, 'no file is written in centimetres').toBeGreaterThan(0)
    expect(metres.length, 'no file is written in metres').toBeGreaterThan(0)
  })

  it('cannot be measured from the bounds their headers declare', () => {
    // several of them ship POSITION accessors whose declared min/max are a placeholder (±0.01 from
    // a quantisation pass, ±32767 from a 16-bit sentinel) rather than the geometry. So the loader has
    // to compute the box from the decoded buffer — as `Box3.setFromObject` does — and a future
    // "optimisation" that trusts the glTF header would size everyone wrong.
    const dishonest = figures.filter((entry) => !entry.file.declaredHeightHonest())
    expect(dishonest.length, `files that declare an honest box: ${dishonest.map((e) => e.figure.name)}`).toBeGreaterThanOrEqual(2)
  })
})

describe('which way they face', () => {
  /**
   * Forward, from the shoulders and the spine: for a person facing +z with +y up, their right
   * shoulder is at -x, so forward is up × (left shoulder to right shoulder).
   */
  function forward(file: Figure): Vector3 {
    const roles = file.roles()
    const up = file.point(roles.head).sub(file.point(roles.hips)).normalize()
    const right = file.point(roles.armR).sub(file.point(roles.armL)).normalize()
    return new Vector3().crossVectors(up, right)
  }

  it('all face +z, which is what turning them by PI is for', () => {
    for (const entry of figures) {
      const f = forward(entry.file).normalize()
      expect(f.length(), entry.figure.name).toBeGreaterThan(0.95)
      // character.ts: "The files face +z; the game's people face -z."
      expect(f.z, `${entry.figure.name} faces backwards`).toBeGreaterThan(0.9)
      expect(Math.abs(f.x), `${entry.figure.name} is turned aside`).toBeLessThan(0.35)
    }
  })

  it('and the toes agree', () => {
    for (const entry of figures) {
      const file = entry.file
      const roles = file.roles()
      const foot = file.point(roles.footL)
      const toe = file.names.find((name) => /^lefttoebase|toe1-1\.l$/i.test(name))
      if (!toe) continue
      const ahead = file.point(toe).sub(foot)
      expect(ahead.z, `${entry.figure.name}'s toes point backwards`).toBeGreaterThan(0)
    }
  })
})

describe('who already has a face', () => {
  it('is rosa alone', () => {
    for (const entry of figures) {
      const names = entry.file.names
      if (entry.figure.name === 'rosa') {
        expect(paintsOwnFace(names), 'rosa').toBe(true)
        expect(names).toContain('rosa_eyes')
        expect(names).toContain('rosa_brows')
        expect(names).toContain('rosa_teeth')
        // Her own eyes are skinned to bones, so they move with the head the walk turns.
        expect(entry.file.parents.get('eye.L')).toBe('special05.L')
        expect(entry.file.point('special05.L').y).toBeGreaterThan(entry.file.point('neck01').y)
      } else {
        expect(paintsOwnFace(names), entry.figure.name).toBe(false)
      }
    }
  })

  it('and she is the only textured one in the crowd', () => {
    const meshes = (file: Figure): number => file.glb.meshes?.length ?? 0
    expect(meshes(byName.get('rosa')!)).toBe(8)
    expect(meshes(byName.get('man')!)).toBe(1)
    expect((byName.get('rosa')!.glb.materials ?? []).length).toBe(8)
  })
})
