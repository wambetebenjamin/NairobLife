import {
  Box3,
  BoxGeometry,
  Bone,
  BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  SkinnedMesh,
  Skeleton,
  Vector3,
} from 'three'
import { describe, expect, it } from 'vitest'
import { createCharacter, type Character } from './character'

/**
 * A figure built to the tolerances the uploaded ones are shipped at, because the thing worth
 * checking is not a particular artist's file — it is what `createCharacter` does to any body it is
 * given. The real rigs are checked for bones by `scripts/character-rig.test.ts`; this checks the two
 * rules that decide whether the crowd looks like people: a figure is sized by its own standing
 * height and nothing else, and a dissolve belongs to one pedestrian rather than to everyone sharing
 * the same shirt.
 */
function figure({
  height,
  shoulders,
  crown,
}: {
  height: number
  shoulders: number
  crown?: number
}): Group {
  const source = new Group()
  const bones: Bone[] = []
  const hips = new Bone()
  hips.name = 'Hips'
  hips.position.set(0, height * 0.54, 0)
  bones.push(hips)
  source.add(hips)
  const limb = (name: string, parent: Bone, x: number, y: number) => {
    const bone = new Bone()
    bone.name = name
    bone.position.set(x, y, 0)
    parent.add(bone)
    bones.push(bone)
    return bone
  }
  const spine = limb('Spine', hips, 0, 0.14)
  limb('Head', spine, 0, 0.3)
  for (const side of [-1, 1]) {
    const arm = limb(side < 0 ? 'LeftArm' : 'RightArm', spine, side * (shoulders / 2), 0.16)
    const fore = limb(side < 0 ? 'LeftForeArm' : 'RightForeArm', arm, 0, -0.28)
    limb(side < 0 ? 'LeftHand' : 'RightHand', fore, 0, -0.26)
    const thigh = limb(side < 0 ? 'LeftUpLeg' : 'RightUpLeg', hips, side * 0.09, -0.06)
    const shin = limb(side < 0 ? 'LeftLeg' : 'RightLeg', thigh, 0, -height * 0.24)
    limb(side < 0 ? 'LeftFoot' : 'RightFoot', shin, 0, -height * 0.23)
  }
  // The drawn body: what the bounding box is measured from, and the only part of a figure a player
  // ever sees. `crown` lets a file whose mesh tops out above its head bone be told apart from one
  // whose bones overshoot their skin.
  const top = crown ?? height
  const body = new BoxGeometry(shoulders, top, 0.24)
  body.translate(0, top / 2, 0)
  // Every vertex weighted to the hips, which is what a file exported at rest looks like before any
  // skinning is painted: SkinnedMesh refuses to report a bounding box without the attributes.
  const count = body.attributes.position.count
  const skinIndex = new Uint16Array(count * 4)
  const skinWeight = new Float32Array(count * 4).fill(0)
  for (let i = 0; i < count; i++) skinWeight[i * 4] = 1
  body.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4, true))
  body.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4))
  const mesh = new SkinnedMesh(body, new MeshStandardMaterial({ color: '#8a5a3b', roughness: 0.7 }))
  mesh.name = 'body'
  source.add(mesh)
  source.updateMatrixWorld(true)
  mesh.bind(new Skeleton(bones))
  return source
}

const bounds = (person: Character) => new Box3().setFromObject(person.root)

describe('fitting an uploaded figure to a standing height', () => {
  it('puts the sole on the ground and the crown at the height asked for', () => {
    const person = createCharacter(figure({ height: 1.82, shoulders: 0.44 }), 1.76)
    const box = bounds(person)
    expect(box.min.y).toBeCloseTo(0, 6)
    expect(box.max.y).toBeCloseTo(1.76, 6)
  })

  it('scales every axis by the same number, so a broad man stays broad', () => {
    const broad = createCharacter(figure({ height: 1.82, shoulders: 0.48 }), 1.76)
    const slight = createCharacter(figure({ height: 1.82, shoulders: 0.34 }), 1.76)
    const wide = bounds(broad)
    const thin = bounds(slight)
    // Both are asked to stand at the same height. The only thing that may differ is everything else.
    expect(wide.max.y).toBeCloseTo(thin.max.y, 6)
    expect(wide.max.x - wide.min.x).toBeGreaterThan(thin.max.x - thin.min.x)
    // Each keeps its own proportions, which is what a vertical stretch would destroy.
    expect((wide.max.x - wide.min.x) / wide.max.y).toBeCloseTo(0.48 / 1.82, 5)
    expect((thin.max.x - thin.min.x) / thin.max.y).toBeCloseTo(0.34 / 1.82, 5)
  })

  it('measures the body that is drawn, not the bones that happen to be higher', () => {
    // A hat, a raised prop, or an exporter that leaves the head bone above the skull: fitting to
    // those would shrink a figure below the height the crowd is spaced at.
    const person = createCharacter(figure({ height: 1.7, shoulders: 0.4, crown: 1.7 }), 1.4)
    const box = bounds(person)
    expect(box.max.y).toBeCloseTo(1.4, 6)
    expect((box.max.x - box.min.x) / box.max.y).toBeCloseTo(0.4 / 1.7, 5)
  })
})

describe('dissolving one pedestrian at a time', () => {
  const materials = (person: Character) => {
    const seen: MeshStandardMaterial[] = []
    person.root.traverse((node) => {
      const mesh = node as Mesh
      if (!mesh.isMesh) return
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of list) seen.push(material as MeshStandardMaterial)
    })
    return seen
  }

  it('belongs to the figure, not to the shirt', () => {
    const source = figure({ height: 1.8, shoulders: 0.42 })
    const a = createCharacter(source, 1.7)
    const b = createCharacter(source, 1.7)
    a.fade(0.3)
    b.fade(1)
    const first = materials(a)
    const second = materials(b)
    expect(first.length).toBeGreaterThan(0)
    expect(second.every((m) => m.opacity === 1)).toBe(true)
    expect(first.every((m) => m.opacity === 0.3)).toBe(true)
    expect(first.some((m) => second.includes(m))).toBe(false)
  })

  it('never fades the shared file the next figure is cloned from', () => {
    const source = figure({ height: 1.8, shoulders: 0.42 })
    const original = (source.children[1] as Mesh).material as MeshStandardMaterial
    const person = createCharacter(source, 1.65)
    person.fade(0.2)
    expect(original.opacity).toBe(1)
    expect(original.transparent).toBe(false)
  })

  it('takes the whole body with it, face included', () => {
    const person = createCharacter(figure({ height: 1.8, shoulders: 0.42 }), 1.7)
    person.fade(0.5)
    const every = materials(person)
    // The procedural eyes, brows and mouth are separate meshes with their own materials; a fade that
    // stopped at the skin would leave a face at full strength on a half-there body.
    expect(every.length).toBeGreaterThan(4)
    expect(every.every((m) => m.opacity === 0.5)).toBe(true)
    expect(every.every((m) => m.transparent)).toBe(true)
  })

  it('stops drawing what it cannot see', () => {
    const person = createCharacter(figure({ height: 1.8, shoulders: 0.42 }), 1.7)
    // Invisible at zero rather than transparent at zero: a fully transparent figure still writes
    // depth, so it would carve a person-shaped hole in whatever stands behind it.
    person.fade(0)
    expect(person.root.visible).toBe(false)
    person.fade(0.02)
    expect(person.root.visible).toBe(true)
    const own = materials(person)
    person.dispose()
    // Released materials are not handed back to the next character: a recycled figure clones fresh
    // ones off the source, which the source still has.
    const next = createCharacter(figure({ height: 1.8, shoulders: 0.42 }), 1.7)
    expect(materials(next).some((m) => own.includes(m))).toBe(false)
  })

  it('leaves a figure standing where the path put it', () => {
    const person = createCharacter(figure({ height: 1.8, shoulders: 0.42 }), 1.7)
    person.root.position.set(12, 0, -34)
    person.pose(
      {
        lean: 0.1,
        twist: 0.05,
        head: 0,
        armL: 0.3,
        armR: -0.2,
        elbowL: 0.4,
        elbowR: 0.2,
        legL: 0.5,
        legR: -0.4,
        kneeL: 0.7,
        kneeR: 0.1,
        splay: 0.02,
      },
      0.02,
    )
    // `pose` solves in the root's own frame, so the root has to come back to exactly where it was.
    expect(person.root.position.distanceTo(new Vector3(12, 0, -34))).toBeLessThan(1e-9)
    const box = bounds(person)
    expect(box.max.y).toBeLessThan(1.7 + 0.2)
    expect(box.min.y).toBeGreaterThan(-0.3)
  })
})
