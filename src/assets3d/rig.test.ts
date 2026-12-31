/**
 * The uploaded characters are walkable.
 *
 * `createCharacter` aims a figure by bone *role* — hips, spine, head, and for each limb the joint
 * to turn plus the next bone down the chain that says which way it hangs. The four `drive/lite`
 * mannequins answer to an Unreal vocabulary (Hips, LeftUpLeg, LeftFoot); rosa, the one real person
 * in the folder, answers to a Daz Studio one (root, upperleg01.L, foot.L), and her file ships her
 * own eyes, brows, lashes and teeth. Both facts are invisible in a screenshot of a city seen from a
 * car: with the wrong names a figure stands like a statue while its feet slide down the road, and
 * with the wrong face rule a painted woman gets two pairs of marble eyes glued over hers.
 *
 * So the rig table and the face rule are checked here as pure data, and the walk is checked by
 * posing a skeleton that is spelled the way rosa's is and measuring the bones.
 */
import { describe, expect, it } from 'vitest'
import { Bone, Box3, BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { createCharacter, STAND, type Limbs } from './character'
import { CHARACTERS, FIGURES, HEIGHTS, paintsOwnFace, resolveRig, RIG } from './rig'

/** A skeleton with nothing in it: enough for `clone` to copy and nothing more. */
class FakeSkeleton {
  readonly bones: Bone[] = []
  readonly boneInverses: never[] = []
  clone(): FakeSkeleton {
    return new FakeSkeleton()
  }
}

/** A stand-in for a rigged body: a box that answers like a skinned mesh, and nothing else. */
class FakeSkinnedMesh extends Mesh {
  readonly isSkinnedMesh = true
  readonly boundingBox = new Box3(new Vector3(-0.2, 0, -0.15), new Vector3(0.2, 1.7, 0.15))
  readonly skeleton = new FakeSkeleton()
  readonly bindMatrix = new Matrix4()
  bind(): void {}
  computeBoundingBox(): void {}
}

/**
 * Build a skeleton from nested names, the way an exporter nests them.
 *
 * `spine05 → spine04 → …` is Daz; `Spine → Spine01 → Spine02` is Unreal. Both are the same shape:
 * a chain of bones hanging off a root, with limbs at the ends.
 */
type Node = [name: string, position: [number, number, number], children?: Node[]]

function skeleton(
  spec: Node[],
): { model: Group; bones: Map<string, Bone> } {
  const bones = new Map<string, Bone>()
  const build = (node: Node): Bone => {
    const [name, position, children] = node
    const bone = new Bone()
    bone.name = name
    bone.position.set(...position)
    bones.set(name, bone)
    for (const child of children ?? []) bone.add(build(child))
    return bone
  }
  const model = new Group()
  for (const node of spec) model.add(build(node))
  const body = new FakeSkinnedMesh(new BoxGeometry(0.4, 1.7, 0.3), new MeshBasicMaterial())
  body.position.y = 0.85
  model.add(body)
  model.updateMatrixWorld(true)
  return { model, bones }
}

/** The mannequins: an Unreal rig, which is what the game has always been able to walk. */
function unreal(): ReturnType<typeof skeleton> {
  return skeleton([
    ['Hips', [0, 0.9, 0], [
      ['Spine', [0, 0.12, 0], [
        ['Spine01', [0, 0.12, 0], [
          ['Spine02', [0, 0.12, 0], [
            ['Neck', [0, 0.12, 0], [['Head', [0, 0.1, 0]]]],
            ['LeftArm', [-0.18, 0.1, 0], [['LeftForeArm', [-0.26, 0, 0], [['LeftHand', [-0.24, 0, 0]]]]]],
            ['RightArm', [0.18, 0.1, 0], [['RightForeArm', [0.26, 0, 0], [['RightHand', [0.24, 0, 0]]]]]],
          ]],
        ]],
      ]],
      ['LeftUpLeg', [-0.09, -0.02, 0], [['LeftLeg', [-0.01, -0.42, 0], [['LeftFoot', [0, -0.4, 0], [['LeftToeBase', [0, -0.06, 0.12]]]]]]]],
      ['RightUpLeg', [0.09, -0.02, 0], [['RightLeg', [0.01, -0.42, 0], [['RightFoot', [0, -0.4, 0], [['RightToeBase', [0, -0.06, 0.12]]]]]]]],
    ]],
  ])
}

/** Rosa: a Daz Studio rig, with two bones per segment and a face of her own. */
function daz(): ReturnType<typeof skeleton> {
  return skeleton([['root', [0, 0.87, -0.06], [
    ['spine05', [0, 0.06, 0], [
      ['spine04', [0, 0.07, 0], [
        ['spine03', [0, 0.07, 0], [
          ['spine02', [0, 0.07, 0], [
            ['spine01', [0, 0.07, 0], [
              ['clavicle.L', [-0.06, 0.13, 0], [
                ['shoulder01.L', [-0.06, 0, 0], [
                  ['upperarm01.L', [-0.06, -0.02, 0], [
                    ['upperarm02.L', [0, -0.14, 0], [
                      ['lowerarm01.L', [0, -0.26, 0], [
                        ['lowerarm02.L', [0, -0.13, 0], [['wrist.L', [0, -0.2, 0]]]],
                      ]],
                    ]],
                  ]],
                ]],
              ]],
              ['clavicle.R', [0.06, 0.13, 0], [
                ['shoulder01.R', [0.06, 0, 0], [
                  ['upperarm01.R', [0.06, -0.02, 0], [
                    ['upperarm02.R', [0, -0.14, 0], [
                      ['lowerarm01.R', [0, -0.26, 0], [
                        ['lowerarm02.R', [0, -0.13, 0], [['wrist.R', [0, -0.2, 0]]]],
                      ]],
                    ]],
                  ]],
                ]],
              ]],
              ['neck01', [0, 0.14, 0], [['neck02', [0, 0.05, 0], [['neck03', [0, 0.05, 0], [['head', [0, 0.06, 0], [['jaw', [0, -0.02, 0.06]]]]]]]]]],
            ]],
          ]],
        ]],
      ]],
    ]],
    ['pelvis.L', [-0.08, 0, 0], [
      ['upperleg01.L', [0, -0.02, 0], [
        ['upperleg02.L', [0, -0.2, 0], [
          ['lowerleg01.L', [0, -0.24, 0], [['lowerleg02.L', [0, -0.2, 0], [['foot.L', [0, -0.24, 0], [['toe1-1.L', [0, -0.02, 0.1]]]]]]]],
        ]],
      ]],
    ]],
    ['pelvis.R', [0.08, 0, 0], [
      ['upperleg01.R', [0, -0.02, 0], [
        ['upperleg02.R', [0, -0.2, 0], [
          ['lowerleg01.R', [0, -0.24, 0], [['lowerleg02.R', [0, -0.2, 0], [['foot.R', [0, -0.24, 0], [['toe1-1.R', [0, -0.02, 0.1]]]]]]]],
        ]],
      ]],
    ]],
  ]]])
}

/** The (name, parent) pairs a loader's tree gives the rig lookup. */
function nodesOf(rig: { bones: Map<string, Bone> }): { name: string; parent?: string }[] {
  return [...rig.bones.keys()].map((name) => ({ name, parent: rig.bones.get(name)?.parent?.name }))
}

/** Rosa's own parts, as her file names them. */
const ROSA_PARTS = ['root', 'spine05', 'head', 'rosa_body', 'rosa_eyes', 'rosa_brows', 'rosa_lashes', 'rosa_teeth', 'eye.L']
const MANNEQUIN_PARTS = ['Hips', 'Spine', 'Head', 'LeftUpLeg', 'LeftFoot', 'tripo_node_3745d99b']

const STRIDE: Limbs = {
  ...STAND,
  lean: 0.06,
  armL: 0.5,
  armR: -0.5,
  elbowL: 0.9,
  elbowR: 0.4,
  legL: 0.55,
  legR: -0.5,
  kneeL: 0.2,
  kneeR: 0.9,
}

describe('the roster', () => {
  it('is the only list anyone has to keep in step', () => {
    // `CHARACTERS` and `HEIGHTS` are projections of `FIGURES`. That is the whole reason adding rosa
    // was a one-line change in three files instead of a hunt for the fourth place that counted four.
    expect(CHARACTERS).toEqual(FIGURES.map((figure) => figure.name))
    expect(HEIGHTS).toEqual(FIGURES.map((figure) => figure.height))
    expect(new Set(FIGURES.map((figure) => figure.name)).size).toBe(FIGURES.length)
    expect(new Set(FIGURES.map((figure) => figure.url)).size).toBe(FIGURES.length)
  })

  it('keeps the player whoever else joins', () => {
    // `PlayerModel` takes `sources[0]` / `HEIGHTS[0]`: the player is the head of the roster, so
    // reordering this list changes who you are. The newcomers go on the end.
    expect(FIGURES[0].name).toBe('man')
    expect(FIGURES.at(-1)?.name).toBe('rosa')
  })

  it('gives every figure a height a person could have', () => {
    // The height is the number the whole body is scaled by, so a placeholder here is a 3 m pedestrian
    // or a 40 cm one. Rosa's is the one to revisit if she is ever re-exported with her shoes off.
    for (const figure of FIGURES) {
      expect(Number.isFinite(figure.height), figure.name).toBe(true)
      expect(figure.height, figure.name).toBeGreaterThan(1.2)
      expect(figure.height, figure.name).toBeLessThan(2.2)
    }
  })
})

describe('naming the bones a walk needs', () => {
  it('reads the Unreal rig the way the game always has', () => {
    const rig = resolveRig(nodesOf(unreal()))
    expect(rig.hips).toBe('Hips')
    expect(rig).toMatchObject({
      hips: 'Hips',
      spine: 'Spine',
      head: 'Head',
      armL: 'LeftArm',
      elbowL: 'LeftForeArm',
      handL: 'LeftHand',
      thighL: 'LeftUpLeg',
      kneeL: 'LeftLeg',
      footL: 'LeftFoot',
      thighR: 'RightUpLeg',
      kneeR: 'RightLeg',
      footR: 'RightFoot',
    })
  })

  it('reads a Daz rig by the same roles', () => {
    const rig = resolveRig(nodesOf(daz()))
    expect(rig).toMatchObject({
      hips: 'root',
      spine: 'spine05',
      head: 'head',
      armL: 'upperarm01.L',
      elbowL: 'lowerarm01.L',
      handL: 'wrist.L',
      thighL: 'upperleg01.L',
      kneeL: 'lowerleg01.L',
      footL: 'foot.L',
      armR: 'upperarm01.R',
      thighR: 'upperleg01.R',
    })
  })

  it('takes the spine that hangs off the hips, not the one the list prefers', () => {
    const rig = daz()
    // spine02 is first in the table, and exists here, but it is spine01's parent-to-be: the bone
    // whose lean carries the torso is the top of the chain, the one the hips hold.
    const roles = resolveRig(nodesOf(rig))
    expect(roles.spine).toBe('spine05')
    expect(rig.bones.get('spine05')!.parent).toBe(rig.bones.get('root'))
  })

  it('ignores casing and spelling differences between exporters', () => {
    const rig = resolveRig([{ name: 'UpperArm01.l' }, { name: 'LOWERARM01.L' }, { name: 'Root' }])
    expect(rig.armL).toBe('UpperArm01.l')
    expect(rig.elbowL).toBe('LOWERARM01.L')
    expect(rig.hips).toBe('Root')
  })

  it('lists every role the walk asks for, and nothing it cannot use', () => {
    const roles = Object.keys(RIG)
    for (const role of ['hips', 'spine', 'head', 'armL', 'elbowL', 'armR', 'elbowR', 'thighL', 'kneeL', 'footL', 'thighR', 'kneeR', 'footR'])
      expect(roles, role).toContain(role)
    // Each role's candidates have to be usable: an entry with no dots and no digits would match a
    // whole family of bones at once, which is how a wrist ends up aimed like an elbow.
    for (const role of roles as (keyof typeof RIG)[]) {
      for (const candidate of RIG[role]) expect(candidate, `${role}: ${candidate}`).toBe(candidate.toLowerCase())
      expect(RIG[role].length).toBeGreaterThan(0)
    }
  })

  it('reports a role as missing rather than guessing a bone for it', () => {
    const rig = resolveRig([{ name: 'Hips' }, { name: 'LeftArm' }])
    expect(rig.hips).toBe('Hips')
    expect(rig.armL).toBe('LeftArm')
    expect(rig.elbowL).toBeUndefined()
    expect(rig.footR).toBeUndefined()
  })
})

describe('a figure that paints its own face', () => {
  it('is left alone', () => {
    expect(paintsOwnFace(ROSA_PARTS)).toBe(true)
    expect(paintsOwnFace(['eye.L'])).toBe(true)
    expect(paintsOwnFace(MANNEQUIN_PARTS)).toBe(false)
    expect(paintsOwnFace([])).toBe(false)
    // A bone called LeftFoot is not a pair of lashes; "Monkey" is not an eye.
    expect(paintsOwnFace(['LeftFoot', 'RightHand', 'Monkey', 'spine05'])).toBe(false)
  })

  it('gets no second pair of eyes glued on', () => {
    const model = daz()
    model.bones.get('head')!.add(new Mesh(new BoxGeometry(0.02, 0.02, 0.02), new MeshBasicMaterial()))
    // Her own parts, in the same tree the loader would hand over.
    for (const part of ['rosa_eyes', 'rosa_brows', 'rosa_lashes', 'rosa_teeth']) {
      const mesh = new Mesh(new BoxGeometry(0.02, 0.02, 0.02), new MeshBasicMaterial())
      mesh.name = part
      model.model.add(mesh)
    }
    const rosa = createCharacter(model.model, 1.7)
    expect(rosa.root.getObjectByName('EyeL')).toBeUndefined()
    expect(rosa.root.getObjectByName('expressive-face')).toBeUndefined()
    // The crowd code still asks for an expression, and nothing throws: her face is in her art.
    expect(() => rosa.setExpression('smile')).not.toThrow()

    const man = createCharacter(unreal().model, 1.76)
    expect(man.root.getObjectByName('EyeL')).toBeTruthy()
    expect(man.root.getObjectByName('expressive-face')).toBeTruthy()
  })
})

describe('the same walk on both vocabularies', () => {
  it('swings a Daz leg the way it swings an Unreal one', () => {
    const man = createCharacter(unreal().model, 1.76)
    const rosa = createCharacter(daz().model, 1.7)
    expect(man.head).toBeTruthy()
    expect(rosa.head).toBeTruthy()
    const kneeOf = (who: Group, name: string): Vector3 => {
      const thighBone = who.getObjectByName(name)!
      const knee = thighBone.children[0]!
      return new Vector3()
        .subVectors(knee.getWorldPosition(new Vector3()), thighBone.getWorldPosition(new Vector3()))
        .normalize()
    }
    const angle = (a: Vector3, b: Vector3): number => Math.acos(Math.max(-1, Math.min(1, a.dot(b))))

    man.pose(STAND, 0)
    rosa.pose(STAND, 0)
    man.root.updateMatrixWorld(true)
    rosa.root.updateMatrixWorld(true)
    const standing = { man: kneeOf(man.root, 'LeftUpLeg'), rosa: kneeOf(rosa.root, 'upperleg01.L') }
    // At rest both rigs are told to hang, which is the whole trick: it works whatever angle the
    // model was saved with.
    expect(standing.man.y).toBeLessThan(-0.95)
    expect(standing.rosa.y).toBeLessThan(-0.95)

    man.pose(STRIDE, 0.02)
    rosa.pose(STRIDE, 0.02)
    man.root.updateMatrixWorld(true)
    rosa.root.updateMatrixWorld(true)
    const striding = { man: kneeOf(man.root, 'LeftUpLeg'), rosa: kneeOf(rosa.root, 'upperleg01.L') }

    // A thigh that answers: swung forwards, by a good part of the angle asked for, on both rigs.
    for (const key of ['man', 'rosa'] as const) {
      expect(angle(striding[key], standing[key]), key).toBeGreaterThan(0.4)
      // The figure's own front is -z: `createCharacter` turns the model by PI, and a positive
      // angle in Limbs is documented as forwards, so forwards has to come out that way here.
      expect(striding[key].z, `${key} swung backwards`).toBeLessThan(standing[key].z - 0.3)
    }
    // And they end up about the same way, which is the point of aiming by role and not by name: a
    // mirrored or swapped table would put one of them mid-swing in the opposite direction.
    expect(striding.rosa.dot(striding.man)).toBeGreaterThan(0.95)
    // The other leg took the opposite swing, so the pair is a stride and not a jump.
    const left = kneeOf(rosa.root, 'upperleg01.L')
    const right = kneeOf(rosa.root, 'upperleg01.R')
    expect(right.z).toBeGreaterThan(left.z)
  })

  it('lifts the whole body on the bob, on either rig', () => {
    const man = createCharacter(unreal().model, 1.76)
    const rosa = createCharacter(daz().model, 1.7)
    const heightOf = (who: ReturnType<typeof createCharacter>, bone: string): number =>
      who.root.getObjectByName(bone)!.getWorldPosition(new Vector3()).y
    man.pose(STAND, 0)
    rosa.pose(STAND, 0)
    man.root.updateMatrixWorld(true)
    rosa.root.updateMatrixWorld(true)
    const before = { man: heightOf(man, 'Head'), rosa: heightOf(rosa, 'head') }
    man.pose(STAND, 0.1)
    rosa.pose(STAND, 0.1)
    man.root.updateMatrixWorld(true)
    rosa.root.updateMatrixWorld(true)
    expect(heightOf(man, 'Head') - before.man).toBeCloseTo(0.1, 2)
    expect(heightOf(rosa, 'head') - before.rosa).toBeCloseTo(0.1, 2)
  })

  it('never puts two roles on the same bone', () => {
    // A table that answers wrist and elbow with one bone aims the hand like an arm and the walk
    // turns into a wave, so distinctness is the property worth holding.
    for (const rig of [unreal(), daz()]) {
      const roles = resolveRig(nodesOf(rig))
      const named = Object.values(roles).filter(Boolean)
      expect(new Set(named).size, named.join(',')).toBe(named.length)
    }
  })

  it('stands the same height whoever the file was made by', () => {
    const rosa = createCharacter(daz().model, 1.7)
    const box = new Box3().setFromObject(rosa.root)
    // The figure is scaled to the height the game asked for, which is what the crowd's heights mean.
    expect(box.max.y).toBeGreaterThan(1.6)
    expect(box.max.y).toBeLessThan(1.85)
    expect(HEIGHTS.length).toBe(5)
    expect(HEIGHTS[HEIGHTS.length - 1]).toBeCloseTo(1.7, 2)
  })
})
