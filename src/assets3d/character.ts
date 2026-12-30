/**
 * Walks the uploaded people. Their files carry a skeleton but no walk cycle, so each limb
 * is aimed procedurally: "hang straight down, then swing about x" works the same whether
 * the model was saved with its arms out or by its sides.
 */
import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import { Box3, Group, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { LITE } from './parts'

export const CHARACTERS = ['man', 'p3', 'p1', 'p2'] as const
/** Standing height of each, in metres. */
export const HEIGHTS = [1.76, 1.66, 1.4, 1.68]

/** Angles in radians. Positive swings a limb forwards; knees are positive when bent. */
export interface Limbs {
  lean: number
  twist: number
  head: number
  armL: number
  armR: number
  elbowL: number
  elbowR: number
  legL: number
  legR: number
  kneeL: number
  kneeR: number
  splay: number
  headYaw?: number
  armTiltL?: number
  armTiltR?: number
}

export const STAND: Limbs = {
  lean: 0, twist: 0, head: 0, armL: 0, armR: 0, elbowL: 0.15, elbowR: 0.15,
  legL: 0, legR: 0, kneeL: 0, kneeR: 0, splay: 0,
}

export function useCharacterSources(): Object3D[] {
  const loaded = useGLTF(CHARACTERS.map((name) => `${LITE}${name}.glb`))
  return useMemo(() => loaded.map((gltf) => gltf.scene), [loaded])
}

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const DOWN = new Vector3(0, -1, 0)
const swing = new Quaternion()
const delta = new Quaternion()
const parentWorld = new Quaternion()

interface Joint {
  bone: Object3D
  restWorld: Quaternion
  /** Turns the limb's rest direction to straight down. */
  hang: Quaternion
}

export interface Character {
  root: Group
  head: Object3D | undefined
  /** `height` of the hips above standing, in metres; then the limb angles. */
  pose: (limbs: Limbs, lift: number) => void
}

export function createCharacter(source: Object3D, height: number): Character {
  const model = clone(source)
  const root = new Group()
  const turned = new Group()
  // The files face +z; the game's people face -z.
  turned.rotation.y = Math.PI
  turned.add(model)
  root.add(turned)

  model.updateMatrixWorld(true)
  const bounds = new Box3()
  model.traverse((node) => {
    const skinned = node as Mesh & { isSkinnedMesh?: boolean; computeBoundingBox?: () => void }
    if (skinned.isSkinnedMesh) {
      skinned.computeBoundingBox?.()
      const box = (skinned as unknown as { boundingBox: Box3 }).boundingBox
      bounds.union(box.clone().applyMatrix4(skinned.matrixWorld))
      skinned.frustumCulled = false
      skinned.castShadow = true
    }
  })
  const size = height / Math.max(0.01, bounds.max.y - bounds.min.y)
  turned.scale.setScalar(size)
  turned.position.y = -bounds.min.y * size
  root.updateMatrixWorld(true)

  // Everything below is measured in the root's own space.
  const toRoot = new Matrix4().copy(root.matrixWorld).invert()
  const where = (o: Object3D) => o.getWorldPosition(new Vector3()).applyMatrix4(toRoot)
  const bones = new Map<string, Object3D>()
  model.traverse((node) => bones.set(node.name, node))
  const joint = (name: string, child?: string): Joint | undefined => {
    const bone = bones.get(name)
    if (!bone) return undefined
    const restWorld = bone.getWorldQuaternion(new Quaternion())
    const hang = new Quaternion()
    const next = child ? bones.get(child) : undefined
    if (next) hang.setFromUnitVectors(where(next).sub(where(bone)).normalize(), DOWN)
    return { bone, restWorld, hang }
  }

  const hips = joint('Hips')
  // The spine bone nearest the hips carries the whole upper body.
  const spine = joint(
    ['Spine02', 'Spine01', 'Spine'].find((n) => bones.get(n)?.parent === hips?.bone) ?? 'Spine',
  )
  const head = joint('Head')
  const limbs = {
    armL: joint('LeftArm', 'LeftForeArm'),
    foreL: joint('LeftForeArm', 'LeftHand'),
    armR: joint('RightArm', 'RightForeArm'),
    foreR: joint('RightForeArm', 'RightHand'),
    legL: joint('LeftUpLeg', 'LeftLeg'),
    shinL: joint('LeftLeg', 'LeftFoot'),
    legR: joint('RightUpLeg', 'RightLeg'),
    shinR: joint('RightLeg', 'RightFoot'),
  }
  const hipsRest = hips?.bone.position.clone()
  const hipsUp = hips
    ? new Vector3(0, 1, 0)
        .applyQuaternion(hips.bone.parent!.getWorldQuaternion(new Quaternion()).invert())
        .divide(hips.bone.parent!.getWorldScale(new Vector3()))
    : new Vector3()

  const aim = (j: Joint | undefined, angle: number, tilt: number) => {
    if (!j) return
    swing.setFromAxisAngle(X, angle)
    delta.setFromAxisAngle(Z, tilt)
    swing.multiply(delta).multiply(j.hang)
    j.bone.parent!.getWorldQuaternion(parentWorld)
    j.bone.quaternion.copy(parentWorld.invert()).multiply(swing).multiply(j.restWorld)
    j.bone.updateWorldMatrix(false, false)
  }

  return {
    root,
    head: head?.bone,
    pose(a, lift) {
      // Solve in the root's frame, then put the root back where it was.
      const position = root.position.clone()
      const rotation = root.quaternion.clone()
      const scale = root.scale.clone()
      // Detach while solving, so a turned or moving parent does not leak into the limbs.
      const parent = root.parent
      root.parent = null
      root.position.set(0, 0, 0)
      root.quaternion.identity()
      root.scale.setScalar(1)
      root.updateMatrixWorld(true)
      if (hips && hipsRest) hips.bone.position.copy(hipsRest).addScaledVector(hipsUp, lift)
      hips?.bone.updateWorldMatrix(false, true)
      if (spine) {
        swing.setFromAxisAngle(X, a.lean)
        delta.setFromAxisAngle(Y, a.twist)
        swing.multiply(delta)
        spine.bone.parent!.getWorldQuaternion(parentWorld)
        spine.bone.quaternion.copy(parentWorld.invert()).multiply(swing).multiply(spine.restWorld)
        spine.bone.updateWorldMatrix(false, true)
      }
      if (head) {
        head.bone.parent!.getWorldQuaternion(parentWorld)
        swing.setFromAxisAngle(X, a.head)
        delta.setFromAxisAngle(Y, a.headYaw ?? 0)
        swing.multiply(delta)
        head.bone.quaternion.copy(parentWorld.invert()).multiply(swing).multiply(head.restWorld)
      }
      aim(limbs.armL, a.armL, a.armTiltL ?? -0.09)
      aim(limbs.foreL, a.armL + a.elbowL, -0.05)
      aim(limbs.armR, a.armR, a.armTiltR ?? 0.09)
      aim(limbs.foreR, a.armR + a.elbowR, 0.05)
      aim(limbs.legL, a.legL, -a.splay)
      aim(limbs.shinL, a.legL - a.kneeL, -a.splay)
      aim(limbs.legR, a.legR, a.splay)
      aim(limbs.shinR, a.legR - a.kneeR, a.splay)
      root.position.copy(position)
      root.quaternion.copy(rotation)
      root.scale.copy(scale)
      root.parent = parent
    },
  }
}
