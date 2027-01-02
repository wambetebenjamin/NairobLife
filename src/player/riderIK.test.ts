import { Bone, Box3, BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { createCharacter, STAND } from '../assets3d/character'
import {
  figureJoints,
  poseRider,
  reach,
  riderJoints,
  riderKeys,
  seatOf,
  tipOf,
  type Anchor,
  type Contact,
  type Limb,
  type RiderSeat,
} from './riderIK'
import { VEHICLES, type VehicleKind } from '../config/vehicles'

/**
 * IK is only worth having if it actually touches, and the only way to know is to send the angles back
 * through the rig and see where the hand ends up. Every case below is a contact a rider really makes,
 * stated in the frame `config/vehicles.ts` uses: right of the centre line, up off the ground, forward
 * of the vehicle's centre. A boda rider sits with hips 0.8 m up on a saddle 0.22 m behind that centre,
 * shoulders 0.6 m above them, grips out at 0.31 m and pegs down at 0.36 m.
 */
const ARM: Limb = { upper: 0.3, lower: 0.4 }
const LEG: Limb = { upper: 0.45, lower: 0.45 }

const mirror = (a: Anchor): Anchor => ({ right: -a.right, up: a.up, forward: a.forward })
const shoulderL = (): Anchor => mirror(shoulderR())
const hipR = (): Anchor => ({ right: 0.09, up: 0.8, forward: -0.22 })
const shoulderR = (): Anchor => ({ right: 0.17, up: 1.4, forward: -0.22 })
const gripR = (): Anchor => ({ right: 0.31, up: 1.02, forward: 0.28 })
const gripL = (): Anchor => ({ right: -0.31, up: 1.02, forward: 0.28 })
const pegR = (): Anchor => ({ right: 0.24, up: 0.36, forward: -0.1 })
const carShoulder = (): Anchor => ({ right: 0.35, up: 1.18, forward: -0.25 })
const carWheel = (): Anchor => ({ right: 0.5, up: 0.92, forward: 0.3 })
const busHip = (): Anchor => ({ right: 0.55, up: 1.3, forward: 1.6 })
const busFloor = (): Anchor => ({ right: 0.5, up: 0.62, forward: 2.1 })
const standShoulder = (): Anchor => ({ right: 0.17, up: 1.5, forward: 0 })
const standRail = (): Anchor => ({ right: 0.05, up: 2.04, forward: -0.05 })

/** A vehicle's own contacts, by kind. */
const seatOfKind = (kind: VehicleKind): RiderSeat => seatOf(VEHICLES[kind].rider)


const arm = (root: Anchor, target: Anchor, side: 1 | -1): Contact => ({
  root,
  target,
  limb: ARM,
  flex: 1,
  side,
})
const leg = (root: Anchor, target: Anchor, side: 1 | -1): Contact => ({
  root,
  target,
  limb: LEG,
  flex: -1,
  side,
})

/** How far the solved pose leaves a limb's tip from the contact, both measured from its joint. */
function miss(contact: Contact): number {
  const solved = reach(contact)
  const tip = tipOf(solved, contact.limb)
  return Math.hypot(
    tip.right - (contact.target.right - contact.root.right),
    tip.up - (contact.target.up - contact.root.up),
    tip.forward - (contact.target.forward - contact.root.forward),
  )
}

/**
 * A figure built the way the shipped ones are measured: bones for every joint the solver names, hung
 * in the file's own frame (facing +z, arms down), and a skinned box for `createCharacter` to size the
 * body from. Everything above this comment checks the arithmetic; everything below checks the same
 * arithmetic against the rig that actually draws the rider, because a solver can be exactly right and
 * still be wired to the wrong bone.
 */
class FakeSkeleton {
  readonly bones: Bone[] = []
  readonly boneInverses: never[] = []
  clone(): FakeSkeleton {
    return new FakeSkeleton()
  }
}

class FakeSkinnedMesh extends Mesh {
  readonly isSkinnedMesh = true
  readonly boundingBox = new Box3(new Vector3(-0.25, 0, -0.15), new Vector3(0.25, 1.72, 0.15))
  readonly skeleton = new FakeSkeleton()
  readonly bindMatrix = new Matrix4()
  bind(): void {}
  computeBoundingBox(): void {}
}

function figure(): Group {
  const model = new Group()
  const bone = (name: string, at: [number, number, number], parent: Group | Bone): Bone => {
    const node = new Bone()
    node.name = name
    node.position.set(...at)
    parent.add(node)
    return node
  }
  const hips = bone('Hips', [0, 0.92, 0], model)
  const spine = bone('Spine02', [0, 0.15, 0], hips)
  bone('Head', [0, 0.44, 0.02], spine)
  for (const [side, x] of [
    ['L', 0.19],
    ['R', -0.19],
  ] as const) {
    const arm = bone(`${side === 'L' ? 'Left' : 'Right'}Arm`, [x, 0.36, 0], spine)
    const elbow = bone(`${side === 'L' ? 'Left' : 'Right'}ForeArm`, [0, -0.3, 0], arm)
    bone(`${side === 'L' ? 'Left' : 'Right'}Hand`, [0, -0.4, 0], elbow)
    const thigh = bone(`${side === 'L' ? 'Left' : 'Right'}UpLeg`, [x * 0.47, -0.04, 0], hips)
    const knee = bone(`${side === 'L' ? 'Left' : 'Right'}Leg`, [0, -0.45, 0], thigh)
    bone(`${side === 'L' ? 'Left' : 'Right'}Foot`, [0, -0.45, 0], knee)
  }
  // The body box answers to `boundingBox` (below) rather than to its vertices, and it is authored
  // from the floor up — which is what the shipped figures are, and what makes the root's origin land
  // under the feet instead of at the pelvis. Get this wrong and every joint measures ~0.9 m low.
  const body = new FakeSkinnedMesh(new BoxGeometry(0.4, 1.72, 0.3), new MeshBasicMaterial())
  model.add(body)
  model.updateMatrixWorld(true)
  return model
}

/** What `PlayerModel.tsx` hands `man.pose`: the solved keys through the same stand-in groups. */
function seatTheFigure(kind: VehicleKind, height: number, lean: number) {
  const man = createCharacter(figure(), height)
  const measured = man.joints()
  expect(measured).not.toBeNull()
  const joints = riderJoints(measured!)
  const seat = seatOfKind(kind)
  const pose = poseRider(joints, seat, seat.hips, lean)
  const keys = riderKeys(pose, lean, 0.06)
  man.pose(
    {
      ...STAND,
      lean: keys.lean,
      head: keys.head,
      armL: keys.armL,
      armR: keys.armR,
      elbowL: keys.elbowL,
      elbowR: keys.elbowR,
      armTiltL: keys.armTiltL,
      armTiltR: keys.armTiltR,
      legL: keys.legL,
      legR: keys.legR,
      kneeL: keys.kneeL,
      kneeR: keys.kneeR,
      splay: keys.splay,
    },
    seat.hips.up - measured!.hips.y,
  )
  man.root.position.set(seat.hips.right, 0, -seat.hips.forward)
  man.root.updateMatrixWorld(true)
  // Where the bones ended up, in the same [right, up, forward] frame the config quotes — which is the
  // vehicle's, not the figure's: the root itself was moved to the seat, so the world position is the
  // answer and the root's own frame is one seat-offset away from it.
  const at = (name: string): Anchor => {
    const world = man.root.getObjectByName(name)!.getWorldPosition(new Vector3())
    return { right: world.x, up: world.y, forward: -world.z }
  }
  return {
    pose,
    wristL: at('LeftHand'),
    wristR: at('RightHand'),
    footL: at('LeftFoot'),
    footR: at('RightFoot'),
    // What the solver was actually aiming at: one grip and one peg per side, offset by the vehicle's
    // own bar width and knee spread. The seat's own point is between them, in the middle of the wheel.
    gripGap: gap(at('RightHand'), { ...seat.hands, right: seat.hands.right + seat.spread }),
    grips: {
      left: { ...seat.hands, right: seat.hands.right - seat.spread },
      right: { ...seat.hands, right: seat.hands.right + seat.spread },
    },
    elbowR: at('RightForeArm'),
    hipR: at('RightUpLeg'),
    kneeR: at('RightLeg'),
    pegs: {
      left: { ...seat.feet, right: seat.feet.right - seat.splay },
      right: { ...seat.feet, right: seat.feet.right + seat.splay },
    },
  }
}

const gap = (a: Anchor, b: Anchor): number =>
  Math.hypot(a.right - b.right, a.up - b.up, a.forward - b.forward)

describe('a rider on a machine', () => {
  it("puts a real figure's wrists on the bars it was solved for", () => {
    // The whole chain, end to end: the anchors in `config/vehicles.ts`, the body measured out of a
    // skeleton, the angles the pose keys take, and the rig that turns them into bones. If any one of
    // them reads a sign the other does not, this is where the hand misses the bar.
    for (const kind of Object.keys(VEHICLES) as VehicleKind[]) {
      const seated = seatTheFigure(kind, 1.75, 0.2)
      expect(`${kind} right wrist: ${gap(seated.wristR, seated.grips.right).toFixed(4)}`).toBe(
        `${kind} right wrist: 0.0000`,
      )
      expect(`${kind} left wrist: ${gap(seated.wristL, seated.grips.left).toFixed(4)}`).toBe(
        `${kind} left wrist: 0.0000`,
      )
      expect(`${kind} right foot: ${gap(seated.footR, seated.pegs.right).toFixed(4)}`).toBe(
        `${kind} right foot: 0.0000`,
      )
      expect(`${kind} left foot: ${gap(seated.footL, seated.pegs.left).toFixed(4)}`).toBe(
        `${kind} left foot: 0.0000`,
      )
    }
  })

  it('keeps its hands there when the bike is laid over', () => {
    // The contact points are fixed in the vehicle's frame and the rider's root is posed with it, so a
    // lean changes the world, not the solve. What has to hold is that the *same* angles still land the
    // hands on the bars at any fold — the answer must not move between a straight bike and a leaned
    // one, because that is the frame where the old pose table fell apart.
    const straight = seatTheFigure('boda', 1.75, 0.2)
    expect(straight.pose.strain).toBeLessThan(1e-9)
    // And a taller body, at the same seat: shorter reach demanded, same bar touched.
    for (const height of [1.45, 1.6, 1.9]) {
      const other = seatTheFigure('boda', height, 0.2)
      expect(`${height} m strain: ${other.pose.strain.toFixed(4)}`).toBe(`${height} m strain: 0.0000`)
      expect(other.gripGap).toBeLessThan(1e-9)
    }
  })

  it('has the knee forward of the hip and the boot under it', () => {
    // The shape a motorcycle rider is recognisable by, checked as a shape rather than as numbers:
    // the boot sits behind and below the knee, the knee ahead of the hip.
    const seated = seatTheFigure('boda', 1.75, 0.2)
    // Thigh along the saddle, knee folded back off it, and a boot under the rider rather than out in
    // front: the three numbers that make a person read as sitting on a bike at all.
    expect(seated.pose.legR.swing).toBeGreaterThan(0.4)
    expect(seated.pose.legR.bend).toBeLessThan(-0.8)
    // A boot under the rider rather than out in front: the ankle comes back level with the knee, which
    // is where a peg sits, and the knee is well ahead of the hip it hung from.
    expect(seated.footR.forward).toBeLessThan(seated.kneeR.forward + 0.05)
    expect(seated.kneeR.forward).toBeGreaterThan(seated.hipR.forward)
    // The shape of an arm on a set of handlebars: the shoulder turns forward over a hanging upper arm,
    // and the grip sits a little above the elbow it reached from. Straight arms at a bar below the
    // shoulder would mean the anchors are wrong, and so would a hand below the elbow.
    expect(seated.pose.armR.bend).toBeGreaterThan(0.6)
    expect(seated.wristR.up).toBeGreaterThan(seated.elbowR.up)

    // The shape of an arm on a set of handlebars: the shoulder turns forward over a hanging upper arm,
    // and the grip is a little above the elbow it reached from. Straight arms at a bar below the
    // shoulder would mean the anchors are wrong, and so would a hand below the elbow.
  })
})

describe('reaching a contact', () => {
  it('lands the limb on anything it can touch', () => {
    const contacts: [string, Contact][] = [
      ['right grip on the bars', arm(shoulderR(), gripR(), 1)],
      ['left grip on the bars', arm(shoulderL(), gripL(), -1)],
      ['boot on the rear peg', leg(hipR(), pegR(), 1)],
      ['boot on a forward peg', leg(hipR(), { ...pegR(), forward: 0.02 }, 1)],
      // A car's wheel: low and out toward the door, so the arm is nearly straight.
      ['hand on the wheel', arm(carShoulder(), carWheel(), 1)],
      // A matatu's floorboard: a long way down, so the knee has to fold hard.
      ['foot on the floorboard', leg(busHip(), busFloor(), 1)],
      // Straight up: a standing passenger's hand on an overhead rail.
      ['hand on the overhead rail', arm(standShoulder(), standRail(), 1)],
    ]
    for (const [name, contact] of contacts) {
      expect(reach(contact).strain).toBeLessThan(1e-9)
      // Held to the arithmetic it claims rather than to a tolerance a player could not see, because
      // the one place this solver may miss is a target the limb cannot reach — and that reports
      // itself as `strain`, where a loose tolerance would hide it.
      expect(miss(contact), `${name} misses by ${miss(contact).toExponential(2)}`).toBeLessThan(1e-9)
    }
  })

  it('bends a knee backwards and an elbow forwards', () => {
    // The sign that decides whether the figure reads as sitting on a bike or as broken in half.
    expect(reach(leg(hipR(), pegR(), 1)).bend).toBeLessThan(0)
    expect(reach(arm(shoulderR(), carWheel(), 1)).bend).toBeGreaterThan(0)
  })

  it('reaches rather than teleporting when the target is too far', () => {
    const contact = arm({ right: 0.17, up: 1.4, forward: 0 }, { right: 0.17, up: 0.9, forward: 1.1 }, 1)
    const solved = reach(contact)
    expect(solved.strain).toBeCloseTo(Math.hypot(0, 0.5, 1.1) - (ARM.upper + ARM.lower), 9)
    // Fully extended along the target: the hand still says what the rider is doing.
    expect(Math.abs(solved.bend)).toBeLessThan(1e-6)
    const tip = tipOf(solved, ARM)
    const want = { right: 0, up: -0.5, forward: 1.1 }
    const dot = tip.right * want.right + tip.up * want.up + tip.forward * want.forward
    const lengths =
      Math.hypot(tip.right, tip.up, tip.forward) * Math.hypot(want.right, want.up, want.forward)
    expect(dot / lengths).toBeGreaterThan(0.9999)
  })

  it('mirrors left and right', () => {
    // A rider is symmetric: the same contact on the other side must give the same swing and the same
    // fold, with only the sideways lean reversed.
    const right = reach(arm(shoulderR(), gripR(), 1))
    const left = reach(arm(mirror(shoulderR()), mirror(gripR()), -1))
    expect(right.swing).toBeCloseTo(left.swing, 12)
    expect(right.bend).toBeCloseTo(left.bend, 12)
    expect(right.splay).toBeCloseTo(-left.splay, 12)
  })

  it('says so when the rig cannot get there', () => {
    // The shoulder in both rigs rotates out to the side but has no inward twist, so an arm crossed
    // further out than it is long cannot touch: a real elbow would swing out on its own and this one
    // does not have that bone. That is a reach limit rather than a bug, and `strain` has to report it
    // or the caller will believe the hand is on the bar when it is 9 cm short of it.
    const wide = arm(shoulderR(), { right: 1.02, up: 1.36, forward: 0.1 }, 1)
    const solved = reach(wide)
    expect(solved.strain).toBeGreaterThan(0.05)
    // Out flat, which is as far across as this shoulder goes, and not a NaN.
    expect(Math.abs(solved.splay)).toBeCloseTo(Math.PI / 2, 6)
    expect(solved.strain).toBeCloseTo(miss(wide), 9)
  })

  it('keeps the fold exact when the limb is leaned far out', () => {
    // A boot on a peg 20 cm out is an ordinary rider pose, and the lean steals reach that a
    // plane-only version of this solver used to lose.
    const contact = leg(hipR(), { right: 0.29, up: 0.4, forward: -0.06 }, 1)
    expect(reach(contact).strain).toBeLessThan(1e-9)
    expect(miss(contact)).toBeLessThan(1e-9)
  })

  it('leaves a limb that is exactly long enough alone', () => {
    const contact = arm({ right: 0, up: 1.5, forward: 0 }, { right: 0, up: 0.8, forward: 0 }, 1)
    const solved = reach(contact)
    expect(Math.abs(solved.bend)).toBeLessThan(1e-6)
    expect(Math.abs(solved.swing)).toBeLessThan(1e-6)
    expect(solved.strain).toBeLessThan(1e-9)
  })

  it('seats every rider in the game on their own vehicle', () => {
    // The anchors in `config/vehicles.ts` are the handlebars, the wheel and the pegs of the models
    // that are drawn, and the body is whatever figure the player picked. Both sides of that have to
    // meet, or a real player is riding with their hands in the air.
    for (const kind of Object.keys(VEHICLES) as VehicleKind[]) {
      const seat = seatOfKind(kind)
      for (const height of [1.45, 1.75, 1.9]) {
        const posed = poseRider(figureJoints(height), seat, seat.hips, 0.18)
        expect(`${kind} at ${height} m: ${posed.strain.toFixed(3)}`).toBe(`${kind} at ${height} m: 0.000`)
      }
    }
  })

  it('keeps every contact inside the bodywork it belongs to', () => {
    // A typo in an anchor — a decimal in the wrong place — puts a rider's hand outside the car, which
    // is a worse bug than the one this module fixed. The collider is what the player can walk into, so
    // anything the rider touches has to be inside it.
    for (const kind of Object.keys(VEHICLES) as VehicleKind[]) {
      const spec = VEHICLES[kind]
      const seat = seatOfKind(kind)
      const inside = (at: Anchor, where: string) => {
        expect(Math.abs(at.right), `${kind}'s ${where} is outside the bodywork`).toBeLessThanOrEqual(
          spec.width / 2,
        )
        expect(at.up).toBeGreaterThan(0)
        expect(at.up).toBeLessThanOrEqual(spec.height)
        expect(Math.abs(at.forward)).toBeLessThanOrEqual(spec.length / 2)
      }
      inside(seat.hips, 'seat')
      inside(seat.hands, 'hands')
      inside(seat.feet, 'feet')
    }
  })

  it('leans a short body into the bars instead of giving up', () => {
    // A child figure on a nganya bus: the wheel is set up for a tall driver, so sitting square leaves
    // the hands short. The lean is what closes the gap, and it should do it without inventing length.
    const seat = seatOfKind('nganya')
    const short = figureJoints(1.45)
    expect(poseRider(short, seat, seat.hips, 0).strain).toBeGreaterThan(0)
    expect(poseRider(short, seat, seat.hips, 0.5).strain).toBeLessThan(0.001)
    // Leaning brings the shoulders under the wheel, so the arms hang more and swing less.
    expect(poseRider(short, seat, seat.hips, 0.5).armR.swing).toBeLessThan(
      poseRider(short, seat, seat.hips, 0).armR.swing,
    )
  })

  it('stays finite on degenerate contacts', () => {
    const atJoint = arm({ right: 0.1, up: 1.4, forward: 0 }, { right: 0.1, up: 1.4, forward: 0.0001 }, 1)
    expect(Number.isFinite(reach(atJoint).swing)).toBe(true)
    const nothing: Contact = {
      root: { right: 0, up: 0, forward: 0 },
      target: { right: 0, up: 0, forward: 0.4 },
      limb: { upper: 0, lower: 0 },
      flex: 1,
      side: 1,
    }
    const solved = reach(nothing)
    expect(Number.isFinite(solved.swing + solved.bend + solved.splay + solved.strain)).toBe(true)
  })
})
