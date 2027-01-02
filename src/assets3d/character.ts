/**
 * Walks the uploaded people. Their files carry a skeleton but no walk cycle, so each limb
 * is aimed procedurally: "hang straight down, then swing about x" works the same whether
 * the model was saved with its arms out or by its sides.
 *
 * Which bone that aims is a lookup, not a name: the figures come from two houses of rigging, and
 * the table of roles lives in ./rig so that a missing bone is a thing a test can say before the
 * figure is mounted. The same file decides who is in the crowd at all, and how tall they stand.
 */
import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import {
  Box3,
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  type Material,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Object3D,
} from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { FIGURES, paintsOwnFace, resolveRig, RIG } from './rig'

export { CHARACTERS, HEIGHTS } from './rig'
export type { Rig } from './rig'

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
  /**
   * Abduction of the forearm, which by default continues its upper arm's plane.
   *
   * A real elbow only hinge-bends, so an arm leaned out to the side keeps that lean all the way to
   * the wrist. Rider IK (`src/player/riderIK.ts`) aims an arm as a single plane, and with a fixed
   * forearm tilt a solved hand lands centimetres inside the bar it was solved onto — enough to see,
   * which is the entire thing this is trying to fix. Figures that name no arm tilt are unaffected:
   * the shoulder then falls back to its standing angle and the forearm follows it, which is the
   * taper the pose table already drew.
   */
  foreTiltL?: number
  foreTiltR?: number
}

export const STAND: Limbs = {
  lean: 0, twist: 0, head: 0, armL: 0, armR: 0, elbowL: 0.15, elbowR: 0.15,
  legL: 0, legR: 0, kneeL: 0, kneeR: 0, splay: 0,
}

export function useCharacterSources(): Object3D[] {
  const loaded = useGLTF(FIGURES.map((figure) => figure.url))
  return useMemo(() => loaded.map((gltf) => gltf.scene), [loaded])
}

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const DOWN = new Vector3(0, -1, 0)

// Shared facial geometry/materials: close-up characters get expressive features without
// allocating a fresh set of meshes' geometry for every pedestrian.
/** Exported with the depths below so the eye's placement can be asserted, not eyeballed. */
export const EYE_BALL = 0.008
export const IRIS_BALL = 0.0045
const EYE_WHITE = new SphereGeometry(EYE_BALL, 12, 8)
const IRIS = new SphereGeometry(IRIS_BALL, 10, 8)
const NOSE = new SphereGeometry(0.007, 10, 8)
const BROW = new BoxGeometry(0.026, 0.004, 0.004)
const MOUTH = new BoxGeometry(0.012, 0.003, 0.003)
const FOCUSED_MOUTH = new BoxGeometry(0.025, 0.0035, 0.003)
const WHITE_MAT = new MeshStandardMaterial({ color: '#f4e8d7', roughness: 0.78 })
const IRIS_MAT = new MeshStandardMaterial({ color: '#21150f', roughness: 0.62 })
const BROW_MAT = new MeshStandardMaterial({ color: '#251811', roughness: 0.9 })
const SKIN_FEATURE_MAT = new MeshStandardMaterial({ color: '#70462f', roughness: 0.72 })
const MOUTH_MAT = new MeshStandardMaterial({ color: '#522b24', roughness: 0.8 })
const swing = new Quaternion()
const delta = new Quaternion()
const parentWorld = new Quaternion()

interface Joint {
  bone: Object3D
  restWorld: Quaternion
  /** Turns the limb's rest direction to straight down. */
  hang: Quaternion
}

/**
 * The plane the face is painted on, in the face group's own metres: where the brows, nose
 * and mouth sit, so where the skin of the face is. The skull is the model's own geometry and
 * every uploaded figure is proportioned differently, so the features are placed against this
 * plane rather than against a guessed surface.
 */
export const SKIN_PLANE = 0.012

/**
 * How much of an eyeball shows, as a fraction of the ball's diameter.
 *
 * An eye whose whole sphere sits in front of the face plane reads as a pair of marbles glued to
 * the forehead. Eyes look right when the socket hides the ball and only the wet front cap
 * catches the light — a third of the diameter here, which is what a real eye shows above its
 * lid line at this model's scale.
 */
export const EYE_PROUD = 0.3

/**
 * Where an eyeball's centre goes: the front of the ball is `EYE_PROUD` diameters in front of the
 * skin, and the centre is one radius behind that front.
 */
export const EYE_DEPTH = SKIN_PLANE + EYE_PROUD * 2 * EYE_BALL - EYE_BALL

/**
 * The iris rides *on* the eyeball rather than in front of it, with three quarters of its
 * sphere inside the ball. Set it any further forward and the dark centre detaches from the
 * white and floats off the face on its own.
 */
export const IRIS_DEPTH = EYE_DEPTH + EYE_BALL - 0.75 * IRIS_BALL

export type FaceExpression = 'neutral' | 'smile' | 'focused'

/**
 * Where a figure's joints are, at rest, in its own frame: right of centre, up off the sole, forward
 * of it. The figure faces -z, so `forward` here is the negative of three's z.
 *
 * This is published rather than assumed because limb lengths are a property of the *file*, not of the
 * code: `rosa` and a 1.85 m man have different shoulders, elbows and knees, and anything that aims a
 * limb at a fixed point in the world — a handlebar, a steering wheel, a grab rail — has to know the
 * reach it is working with. Assuming it is what made a rider's hands stop short of the bars.
 */
export interface FigureJoints {
  hips: Vector3
  /** The pivot the torso folds about: the spine bone's origin, or the pelvis when there is no spine. */
  spine: Vector3
  shoulderL: Vector3
  shoulderR: Vector3
  elbowL: Vector3
  elbowR: Vector3
  wristL: Vector3
  wristR: Vector3
  hipL: Vector3
  hipR: Vector3
  kneeL: Vector3
  kneeR: Vector3
  ankleL: Vector3
  ankleR: Vector3
}

export interface Character {
  root: Group
  head: Object3D | undefined
  /**
   * The skeleton of this figure, or null when the file is too incomplete to measure. Read once at
   * rest: the bones have not been posed yet, and the answer does not change when they are.
   */
  joints: () => FigureJoints | null
  setExpression: (expression: FaceExpression) => void
  /** `height` of the hips above standing, in metres; then the limb angles. */
  pose: (limbs: Limbs, lift: number) => void
  /** 0 = not drawn at all, 1 = fully there. See ../world/pedestrians/nearConfig.ts. */
  fade: (alpha: number) => void
  /** Frees what this character cloned from the shared figure. The figure itself survives. */
  dispose: () => void
}

export function createCharacter(source: Object3D, height: number): Character {
  const model = clone(source)
  /**
   * Materials this figure owns outright.
   *
   * `SkeletonUtils.clone` reuses geometries and materials by reference, which is what makes fifty
   * people in one shirt cheap to draw — and what would make a dissolve impossible, since setting
   * `opacity` on a shared material fades everyone wearing it at once. So each character takes a copy
   * of the handful of materials it actually uses.
   *
   * `transparent` is switched on once, here, and never again: three compiles a different shader for
   * a transparent material, so toggling it as a figure came and went would stutter every dissolve.
   * Only `opacity` moves afterwards, and the root goes invisible below the threshold instead.
   */
  const painted: Material[] = []
  const own = (material: Material): Material => {
    const copy = material.clone()
    copy.transparent = true
    copy.opacity = 0
    painted.push(copy)
    return copy
  }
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
      const mesh = skinned as unknown as Mesh
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map((material) => own(material))
        : own(mesh.material)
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
  const named: { name: string; parent?: string }[] = []
  model.traverse((node) => {
    if (!node.name) return
    bones.set(node.name, node)
    named.push({ name: node.name, parent: node.parent?.name })
  })
  /**
   * The rig by role. Every figure in the game is aimed through this, so a file exported from a
   * different house of bone names walks as soon as its roles are listed above — and one whose
   * roles are missing stands still with sliding feet, which is the failure the checks below
   * notice rather than a screenshot.
   */
  const rig = resolveRig(named)
  const joint = (role: keyof typeof RIG, child?: keyof typeof RIG): Joint | undefined => {
    const wanted = rig[role]
    const bone = wanted ? bones.get(wanted) : undefined
    if (!bone) return undefined
    const restWorld = bone.getWorldQuaternion(new Quaternion())
    const hang = new Quaternion()
    const nextName = child ? rig[child] : undefined
    const next = nextName ? bones.get(nextName) : undefined
    if (next) hang.setFromUnitVectors(where(next).sub(where(bone)).normalize(), DOWN)
    return { bone, restWorld, hang }
  }

  const hips = joint('hips')
  const spine = joint('spine')
  const head = joint('head')
  const limbs = {
    armL: joint('armL', 'elbowL'),
    foreL: joint('elbowL', 'handL'),
    armR: joint('armR', 'elbowR'),
    foreR: joint('elbowR', 'handR'),
    legL: joint('thighL', 'kneeL'),
    shinL: joint('kneeL', 'footL'),
    legR: joint('thighR', 'kneeR'),
    shinR: joint('kneeR', 'footR'),
  }
  /**
   * A figure that was made with eyes of her own is not given a second pair.
   *
   * Rosa ships `rosa_eyes`, `rosa_brows` and `rosa_lashes` as skinned geometry: procedural spheres
   * added to her head would sit on top of her painted face, which is the marble-eyes bug again. So
   * the built face is only assembled for the figures that have none, and `setExpression` is a
   * no-op for the ones that express with their own art.
   */
  let setExpression: (expression: FaceExpression) => void = () => {}
  if (!paintsOwnFace(bones.keys())) {
    const face = new Group()
    face.name = 'expressive-face'

    face.position.set(0, 0.055, 0.085)
    const brow = own(BROW_MAT)
    const browL = new Mesh(BROW, brow)
    const browR = new Mesh(BROW, brow)
    browL.position.set(-0.026, 0.025, 0.012)
    browR.position.set(0.026, 0.025, 0.012)
    const mouthSmile = new Group()
    const smileParts = [
      [-0.012, -0.018, -0.12],
      [0, -0.022, 0],
      [0.012, -0.018, 0.12],
    ] as const
    for (const [x, y, tilt] of smileParts) {
      const mark = new Mesh(MOUTH, own(MOUTH_MAT))
      mark.position.set(x, y, 0.012)
      mark.rotation.z = tilt
      mark.scale.x = 1.15
      mouthSmile.add(mark)
    }
    const mouthFocused = new Mesh(FOCUSED_MOUTH, own(MOUTH_MAT))
    mouthFocused.position.set(0, -0.02, 0.012)
    mouthFocused.visible = false
    for (const side of [-1, 1]) {
      const eye = new Mesh(EYE_WHITE, own(WHITE_MAT))
      eye.name = side < 0 ? 'EyeL' : 'EyeR'
      eye.position.set(side * 0.026, 0.006, EYE_DEPTH)
      const iris = new Mesh(IRIS, own(IRIS_MAT))
      iris.name = side < 0 ? 'IrisL' : 'IrisR'
      iris.position.set(side * 0.026, 0.006, IRIS_DEPTH)
      face.add(eye, iris)
    }
    const nose = new Mesh(NOSE, own(SKIN_FEATURE_MAT))
    nose.position.set(0, -0.003, 0.02)
    face.add(browL, browR, nose, mouthSmile, mouthFocused)
    // A child of the head bone, so walk, run and the head's own yaw carry the face with them:
    // nothing here has to be re-placed per animation, and nothing can drift off the skull.
    head?.bone.add(face)
    setExpression = (expression: FaceExpression): void => {
      const focused = expression === 'focused'
      browL.rotation.z = focused ? -0.22 : expression === 'smile' ? 0.06 : 0
      browR.rotation.z = focused ? 0.22 : expression === 'smile' ? -0.06 : 0
      mouthSmile.visible = expression === 'smile' || expression === 'neutral'
      mouthFocused.visible = focused
    }
    setExpression('neutral')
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

  /**
   * The skeleton, in the figure's own frame at rest.
   *
   * Measured once, before anything has posed it: `worldToLocal` needs no animation, only the bind pose
   * the file arrived in. Parking the root at the origin first makes world space the figure's own
   * space, so the answer is the same whether the rider is standing on Matatu Road or sat on a bike
   * leaning into a corner — which is the property rider IK needs, because it solves in one frame and
   * then lets the vehicle move the whole body.
   *
   * Null when the file is missing a joint the solver would otherwise have to invent. A figure that
   * cannot be measured is a figure whose hands would be aimed from a guess, and that guess is exactly
   * what used to leave them short of the bars.
   */
  let rest: FigureJoints | null = null
  const measure = (): FigureJoints | null => {
    if (rest) return rest
    const bone = (role: keyof typeof RIG) => {
      const name = rig[role]
      return name ? bones.get(name) : undefined
    }
    const wanted = ['hips', 'armL', 'armR', 'elbowL', 'elbowR', 'handL', 'handR', 'thighL', 'thighR', 'kneeL', 'kneeR', 'footL', 'footR'] as const
    for (const role of wanted) if (!bone(role)) return null
    const position = root.position.clone()
    const rotation = root.quaternion.clone()
    root.position.set(0, 0, 0)
    root.quaternion.identity()
    root.updateMatrixWorld(true)
    const at = (role: keyof typeof RIG): Vector3 =>
      root.worldToLocal(bone(role)!.getWorldPosition(new Vector3()))
    const hipsHere = at('hips')
    const spineBone = bone('spine')
    rest = {
      hips: hipsHere,
      spine: spineBone ? root.worldToLocal(spineBone.getWorldPosition(new Vector3())) : hipsHere.clone(),
      shoulderL: at('armL'),
      shoulderR: at('armR'),
      elbowL: at('elbowL'),
      elbowR: at('elbowR'),
      wristL: at('handL'),
      wristR: at('handR'),
      hipL: at('thighL'),
      hipR: at('thighR'),
      kneeL: at('kneeL'),
      kneeR: at('kneeR'),
      ankleL: at('footL'),
      ankleR: at('footR'),
    }
    root.position.copy(position)
    root.quaternion.copy(rotation)
    root.updateMatrixWorld(true)
    return rest
  }

  return {
    root,
    head: head?.bone,
    joints: measure,
    setExpression,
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
      aim(limbs.foreL, a.armL + a.elbowL, a.foreTiltL ?? (a.armTiltL ?? -0.09))
      aim(limbs.armR, a.armR, a.armTiltR ?? 0.09)
      aim(limbs.foreR, a.armR + a.elbowR, a.foreTiltR ?? (a.armTiltR ?? 0.09))
      aim(limbs.legL, a.legL, -a.splay)
      aim(limbs.shinL, a.legL - a.kneeL, -a.splay)
      aim(limbs.legR, a.legR, a.splay)
      aim(limbs.shinR, a.legR - a.kneeR, a.splay)
      root.position.copy(position)
      root.quaternion.copy(rotation)
      root.scale.copy(scale)
      root.parent = parent
    },
    fade(alpha) {
      if (alpha <= 0) {
        root.visible = false
        return
      }
      root.visible = true
      for (const material of painted) material.opacity = alpha
    },
    dispose() {
      // The geometries and the source figure belong to the loader; these copies do not.
      for (const material of painted) material.dispose()
      painted.length = 0
    },
  }
}
