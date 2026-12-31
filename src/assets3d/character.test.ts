/**
 * The face on a rigged character: where the eyes sit, and what carries them.
 *
 * The playtest said the eyes "stick out of the head like marbles". They did: each 8 mm sphere was
 * centred on the face plane, so half of the ball hung in front of the skin, and the iris sat a
 * further 7 mm forward, floating off the white it is meant to be painted on. Both are geometry
 * mistakes, so both are checked as geometry here.
 *
 * The other half of the fix is the half that regresses quietly later: facial features are added to
 * the figure once, at build time, and every animation that moves the skull has to move them too.
 * Rather than assume that, this poses the figure, turns its head, and measures the eyes.
 */
import { describe, expect, it } from 'vitest'
import { Bone, Box3, BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import {
  createCharacter,
  EYE_BALL,
  EYE_PROUD,
  EYE_DEPTH,
  IRIS_BALL,
  IRIS_DEPTH,
  SKIN_PLANE,
  STAND,
  type Limbs,
} from './character'

/** A skeleton with nothing in it: enough for a clone to copy and nothing more. */
class FakeSkeleton {
  readonly bones: Bone[] = []
  readonly boneInverses: never[] = []
  clone(): FakeSkeleton {
    return new FakeSkeleton()
  }
}

/**
 * A stand-in for a rigged body. `createCharacter` only ever asks a skinned mesh for its bounds, so
 * this is a box that answers like one — and cloning a Mesh keeps the answers, which is what the
 * real files rely on.
 */
class FakeSkinnedMesh extends Mesh {
  readonly isSkinnedMesh = true
  readonly boundingBox = new Box3(new Vector3(-0.2, 0, -0.15), new Vector3(0.2, 1.7, 0.15))
  // The skeleton a rig would carry, with no bones to remember its old pose by.
  readonly skeleton = new FakeSkeleton()
  readonly bindMatrix = new Matrix4()
  bind(): void {}
  computeBoundingBox(): void {}
}

/** A stand-in for an uploaded figure: a body box and the three bones the rig looks for. */
function source() {
  const model = new Group()
  const hips = new Bone()
  hips.name = 'Hips'
  hips.position.set(0, 0.9, 0)
  const spine = new Bone()
  spine.name = 'Spine02'
  spine.position.set(0, 0.15, 0)
  const head = new Bone()
  head.name = 'Head'
  head.position.set(0, 0.4, 0)
  hips.add(spine)
  spine.add(head)
  model.add(hips)

  // createCharacter sizes the figure from its skinned meshes' bounds, and from nothing else.
  const body = new FakeSkinnedMesh(new BoxGeometry(0.4, 1.7, 0.3), new MeshBasicMaterial())
  body.position.y = 0.85
  model.add(body)
  model.updateMatrixWorld(true)
  return model
}

/** Mid-stance of a walk cycle: legs split, arms swung, the body a little lower. */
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

describe('the eyes', () => {
  it('sit in the socket, with about a third of the ball showing', () => {
    const proud = EYE_DEPTH + EYE_BALL - SKIN_PLANE
    expect(proud).toBeGreaterThan(0) // not buried in the skull
    expect(EYE_DEPTH).toBeLessThan(SKIN_PLANE) // the centre is behind the skin: recessed
    expect(proud / (2 * EYE_BALL)).toBeCloseTo(EYE_PROUD, 5)
    expect(EYE_PROUD).toBeLessThan(0.4) // half the ball showing is a marble, not an eye
    expect(EYE_DEPTH + EYE_BALL).toBeLessThan(SKIN_PLANE + EYE_BALL) // nothing sticks out by a ball
  })

  it('carry the iris on the ball instead of floating in front of it', () => {
    const clear = IRIS_DEPTH + IRIS_BALL - (EYE_DEPTH + EYE_BALL)
    expect(clear).toBeGreaterThan(0) // the cornea bulges past the white
    expect(clear).toBeLessThan(IRIS_BALL) // and is held by the ball, not detached from it
    expect(IRIS_DEPTH).toBeLessThan(EYE_DEPTH + EYE_BALL) // its centre is inside the sphere
  })
})

describe('the face on the moving figure', () => {
  it('hangs off the head bone, so every animation carries it', () => {
    const man = createCharacter(source(), 1.76)
    const eye = man.root.getObjectByName('EyeL')
    const iris = man.root.getObjectByName('IrisL')
    expect(eye).toBeTruthy()
    expect(iris).toBeTruthy()
    expect(man.head).toBeTruthy()
    // Not siblings of the skull and not welded to the root: children of the head, as it turns.
    expect(eye!.parent?.parent).toBe(man.head)
    expect(iris!.parent?.parent).toBe(man.head)
  })

  it('travels with the head through a stride and a glance', () => {
    const man = createCharacter(source(), 1.76)
    const eye = man.root.getObjectByName('EyeL')!
    const head = man.head!
    const where = (o: object) => (o as Mesh).getWorldPosition(new Vector3())
    const toHead = () => where(eye).distanceTo(where(head))

    man.pose(STAND, 0)
    man.root.updateMatrixWorld(true)
    const standing = where(eye)
    const gap = toHead()

    man.pose(STRIDE, 0.02)
    man.root.updateMatrixWorld(true)
    const striding = where(eye)
    // Mid-stride the skull moves, so the eye must move with it — and stay put in its socket.
    expect(striding.distanceTo(standing)).toBeGreaterThan(0.01)
    expect(toHead()).toBeCloseTo(gap, 6)

    head.rotation.y = 0.7 // the glance a character gives something it is looking at
    man.root.updateMatrixWorld(true)
    const turned = where(eye)
    expect(turned.distanceTo(striding)).toBeGreaterThan(0.005) // it followed the turn
    expect(toHead()).toBeCloseTo(gap, 6) // without sliding in the socket
    expect(turned.distanceTo(where(head))).toBeCloseTo(gap, 6)
  })
})

describe('the player is this figure, not a second head', () => {
  // The report asked for the hero's eyes to be recessed "inside PlayerModel.tsx, which builds the
  // player's own head meshes separately". It does not: eyes are built in exactly one place in the
  // codebase, here, and every figure — the player, the close-up crowd — is assembled by mounting
  // `createCharacter`'s root. So the fix belongs here, and this is the test that says so. If
  // someone later builds a second procedural head in a component, this fails and they have to
  // reuse the socket maths rather than re-invent a protruding pair of marbles.
  const SOURCES = import.meta.glob<string>(
    ['../player/PlayerModel.tsx', '../world/pedestrians/NearPeople.tsx'],
    { query: '?raw', import: 'default', eager: true },
  )
  const textOf = (name: string) => {
    const found = Object.entries(SOURCES).find(([path]) => path.endsWith(name))
    expect(found, `${name} is not in the build`).toBeTruthy()
    return found![1]
  }
  const player = textOf('PlayerModel.tsx')
  const crowd = textOf('NearPeople.tsx')

  it('comes from createCharacter, and builds no eyes of its own', () => {
    expect(player).toContain('createCharacter(')
    expect(crowd).toContain('createCharacter(')
    for (const [label, code] of [['PlayerModel', player], ['NearPeople', crowd]] as const) {
      expect(code, `${label} declares its own eyeballs`).not.toMatch(/\b(EyeL|EyeR|IrisL|IrisR)\b/)
      expect(code, `${label} places an eye by hand`).not.toMatch(/EYE_DEPTH|IRIS_DEPTH|EYE_BALL/)
    }
  })

  it('seats the eyes the depth this file exports', () => {
    const man = createCharacter(source(), 1.76)
    const eye = man.root.getObjectByName('EyeL')!
    expect(eye.position.z).toBeCloseTo(EYE_DEPTH)
    expect(eye.position.z).toBeLessThan(SKIN_PLANE)
    // Every figure the game assembles gets the same sockets, whatever its height.
    const tall = createCharacter(source(), 1.92)
    expect(tall.root.getObjectByName('EyeR')!.position.z).toBeCloseTo(EYE_DEPTH)
  })
})
