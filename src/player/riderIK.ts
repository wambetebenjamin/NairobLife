/**
 * Rider IK: solving what a limb has to do to touch something.
 *
 * The rider used to be posed from a table of fixed angles — `arm: 1.0, elbow: 0.42, thigh: 1.22,
 * knee: -1.5` — which is a person *shaped* as if they were holding something, not a person holding
 * it. The bars sit wherever the bike's model puts them and a rider's arms are whatever length the
 * figure happens to have, so the two only met by accident, and they stopped meeting the moment the
 * bike leaned, climbed a slope or changed mount. This solves for the contact: given where a grip or
 * a peg is in the vehicle's frame, and how long the limb is, what are the joint angles.
 *
 * ## The convention
 *
 * The game has two rigs — the empty-group proxy in `PlayerModel.tsx` and the uploaded figure in
 * `../assets3d/character.ts` — and they agree, which is what makes one solver enough. A limb hangs
 * down its joint's local -Y, and:
 *
 *   parent = Rx(swing) · Rz(splay)      child = Rx(bend)
 *
 * so a positive `swing` brings the limb forward (the rule stated at the top of `PlayerModel.tsx`),
 * a positive `bend` brings a forearm forward while a knee's is negative because a knee bends
 * backwards, and `splay` leans the whole limb sideways. `splay` is signed the way the rig signs it —
 * positive out to the right, negative across to the left — so it goes to the arm's tilt key unchanged,
 * and to the legs' shared `splay` as a magnitude, which that rig mirrors per side itself. `side` says
 * which side a limb belongs to (+1 right, -1 left), which is what turns one target into the pair of
 * tilts a body needs.
 *
 * Mapping to the figure rig is one line per limb: `armL: swing, elbowL: bend, armTiltL: splay` for the
 * arms, and `legL: swing, kneeL: -bend` for legs, because that rig counts a bent knee positive.
 *
 * ## When the target cannot be reached
 *
 * The limb straightens and points as near as it can, and `strain` reports the shortfall in metres.
 * That is on purpose: a rider whose arm is a little short should be seen *reaching*, and the caller
 * leans the torso into the gap instead of leaving a hand floating where the target was. A solver
 * that quietly gave up is how you end up with a rider holding nothing.
 */

import { Vector3 } from 'three'
import type { FigureJoints } from '../assets3d/character'
import type { RiderRig } from '../config/vehicles'

/** A limb's two segments, in metres. */
export interface Limb {
  upper: number
  lower: number
}

/** A point in the vehicle's frame: right of the centre line, up off the ground, forward of centre. */
export interface Anchor {
  right: number
  up: number
  forward: number
}

/** Where one limb has to go, and how much of the body it hangs from. */
export interface Contact {
  /** The joint the limb hangs from, in the same vehicle frame as `target`. */
  root: Anchor
  /** What the hand or foot has to touch. */
  target: Anchor
  limb: Limb
  /** +1 for a joint that flexes forward (an elbow), -1 for one that bends back (a knee). */
  flex: 1 | -1
  /** +1 for a right limb, -1 for a left: which way `splay` points. */
  side: 1 | -1
}

/** The angles to write, and how far short of the contact they leave the limb. */
export interface Solved {
  /** Rotation about the joint's X axis: positive swings the limb forward. */
  swing: number
  /** Rotation about the child segment's X axis: the amount the joint is folded. */
  bend: number
  /** Rotation about Z, signed the way the rig signs abduction: positive out to the right. */
  splay: number
  /** Metres between where the tip lands and the target. 0 when the limb can reach it. */
  strain: number
}

/**
 * The body that is doing the reaching, measured off the figure rather than assumed.
 *
 * Every number is in the same frame as `Anchor`, and `shoulder` is an offset from the pelvis: the
 * solver cares about the distance a limb can cross, and about where the joints hang from relative to
 * the seat, not about where a standing figure's feet are.
 */
export interface RiderJoints {
  /**
   * Where each thigh hangs, relative to the pelvis: half the distance between the sockets, how far
   * below the hips bone they are, and how far forward.
   *
   * The sockets are not under the hips bone. A thigh comes out of the side of the pelvis and a few
   * centimetres down its face, and four centimetres at the hip is four centimetres at the peg, which
   * is the width of a boot.
   */
  socket: Anchor
  /** The shoulder, relative to the pelvis, with `right` read as a distance out from the centre. */
  shoulder: Anchor
  /**
   * Where the torso folds, relative to the pelvis.
   *
   * A spine is not a pelvis: a figure bends a few centimetres above its seat, and the shoulders
   * travel on that arc rather than on one drawn from the saddle. Small on its own, but it is the
   * difference between a hand on the bar and a hand a centimetre or two inside it — and this solver
   * is only worth having if it is right to the centimetre.
   */
  spine: Anchor
  arm: Limb
  leg: Limb
}

/** One body's worth of contacts, in the vehicle's frame. Mirrors `RiderRig` in the config. */
export interface RiderSeat {
  hips: Anchor
  hands: Anchor
  feet: Anchor
  /** Half the distance between the two grips, or between the wheel's rim and the body's centre. */
  spread: number
  /** How far the knees come apart to clear a tank or a transmission, per side. */
  splay: number
}

/** The four solved limbs, and how far the body still falls short of its contacts. */
export interface RiderPose {
  armL: Solved
  armR: Solved
  legL: Solved
  legR: Solved
  /** Metres across the worst contact. 0 means the rider is touching everything they should. */
  strain: number
}

/**
 * A vehicle's seat, as the solver reads it.
 *
 * `config/vehicles.ts` quotes each contact as a flat `[right, up, forward]` triple next to the numbers
 * that camera and collider code already use, which is the shape the config wants; this turns it into
 * the named points the solver takes, so the frame convention is stated once, here, and nowhere else.
 */
export function seatOf(rig: RiderRig): RiderSeat {
  return {
    hips: { right: rig.hips[0], up: rig.hips[1], forward: rig.hips[2] },
    hands: { right: rig.hands[0], up: rig.hands[1], forward: rig.hands[2] },
    feet: { right: rig.feet[0], up: rig.feet[1], forward: rig.feet[2] },
    spread: rig.spread,
    splay: rig.splay,
  }
}

/**
 * The proportions the game's figures are built to, scaled from a standing height.
 *
 * These are the rig's own numbers — hip at `HIP_HEIGHT`, a thigh of `THIGH` — expressed per metre of
 * figure, so a child, `rosa` and a 1.85 m man all reach the same handlebar with arms that are
 * actually theirs. That is the entire point of doing this instead of keeping a pose table: the bar
 * does not move, and the arm is whatever the figure happens to have.
 */
export function figureJoints(height: number): RiderJoints {
  const scale = height / STATURE
  return {
    socket: { right: 0.09 * scale, up: -0.04 * scale, forward: 0 },
    shoulder: { right: 0.17 * scale, up: 0.58 * scale, forward: -0.02 * scale },
    spine: { right: 0, up: 0.15 * scale, forward: 0 },
    arm: { upper: 0.3 * scale, lower: 0.4 * scale },
    leg: { upper: 0.45 * scale, lower: 0.45 * scale },
  }
}

/**
 * The joints of a real figure, read off its skeleton.
 *
 * This is what the game uses. `figureJoints` is the fallback for a body that cannot be measured, and
 * the difference between the two is the bug this exists to fix: the shipped figures are not built to
 * an average adult's proportions, so aiming a *nominal* arm at a handlebar left the hand a whole arm
 * of error away from it.
 */
export function riderJoints(figure: FigureJoints): RiderJoints {
  const shoulder = [point(figure.shoulderL), point(figure.shoulderR)]
  const hip = [point(figure.hipL), point(figure.hipR)]
  const elbow = [point(figure.elbowL), point(figure.elbowR)]
  const knee = [point(figure.kneeL), point(figure.kneeR)]
  const mid = (a: Anchor, b: Anchor): Anchor => ({
    right: (a.right + b.right) / 2,
    up: (a.up + b.up) / 2,
    forward: (a.forward + b.forward) / 2,
  })
  // The pelvis the solver places is the one `pose` moves: the hips bone, not the midpoint between the
  // hip sockets, which sits a few centimetres below it. A rider's whole body is aimed from this point,
  // so reading it off the wrong bone lowers every contact by the difference.
  const pelvis = point(figure.hips)
  const chest = mid(shoulder[0], shoulder[1])
  const spine = point(figure.spine)
  return {
    socket: {
      right: Math.abs(hip[1].right - hip[0].right) / 2,
      up: mid(hip[0], hip[1]).up - pelvis.up,
      forward: mid(hip[0], hip[1]).forward - pelvis.forward,
    },
    shoulder: {
      right: Math.abs(shoulder[1].right - shoulder[0].right) / 2,
      up: chest.up - pelvis.up,
      forward: chest.forward - pelvis.forward,
    },
    spine: { right: spine.right - pelvis.right, up: spine.up - pelvis.up, forward: spine.forward - pelvis.forward },
    arm: { upper: distance(shoulder[0], elbow[0]), lower: distance(elbow[0], point(figure.wristL)) },
    leg: { upper: distance(hip[0], knee[0]), lower: distance(knee[0], point(figure.ankleL)) },
  }
}

/** A three.js point in the figure's own frame, where -z is forward, as a solver anchor. */
function point(at: Vector3): Anchor {
  return { right: at.x, up: at.y, forward: -at.z }
}

const distance = (a: Anchor, b: Anchor): number =>
  Math.hypot(a.right - b.right, a.up - b.up, a.forward - b.forward)

/** The height the rig's proportions are quoted at, so `figureJoints` can scale from it. */
export const STATURE = 1.75

/**
 * Pose a whole body against a seat: hips where the vehicle says, hands and feet solved to touch.
 *
 * `lean` folds the torso toward the controls, in radians, and it moves the shoulders *before* the
 * arms are aimed, which is the order a real rider works in. The caller drives the lean from the
 * previous frame's `strain`: a bar that is out of reach is a reason to lean, not a reason to let a
 * hand float, and once the body is folded enough the strain falls to nothing on its own.
 */
export function poseRider(joints: RiderJoints, seat: RiderSeat, hips: Anchor, lean: number): RiderPose {
  // Folding the torso turns the shoulders about the spine, and that is the whole of it: the rig leans
  // the spine bone on its own origin, so the pelvis-to-spine link translates and never rotates. Both
  // rigs do it this way, which is why a fold of 0.2 moves a hand about seven centimetres and not the
  // eleven a torso hinged at the saddle would.
  const fold = Math.sin(lean)
  const hold = Math.cos(lean)
  const pivot = {
    right: hips.right + joints.spine.right,
    up: hips.up + joints.spine.up,
    forward: hips.forward + joints.spine.forward,
  }
  const above = {
    right: joints.shoulder.right,
    up: joints.shoulder.up - joints.spine.up,
    forward: joints.shoulder.forward - joints.spine.forward,
  }
  const offset = (side: number): Anchor => ({
    right: pivot.right + side * above.right,
    up: pivot.up + above.up * hold - above.forward * fold,
    forward: pivot.forward + above.forward * hold + above.up * fold,
  })
  const arms = [
    reach({
      root: offset(-1),
      target: { right: seat.hands.right - seat.spread, up: seat.hands.up, forward: seat.hands.forward },
      limb: joints.arm,
      flex: 1,
      side: -1,
    }),
    reach({
      root: offset(1),
      target: { right: seat.hands.right + seat.spread, up: seat.hands.up, forward: seat.hands.forward },
      limb: joints.arm,
      flex: 1,
      side: 1,
    }),
  ]
  // Each leg from its own socket: the pair of them are below and to the sides of the point the body is
  // placed at, and a peg is only a few centimetres across.
  const legs = [
    reach({
      root: {
        right: hips.right - joints.socket.right,
        up: hips.up + joints.socket.up,
        forward: hips.forward + joints.socket.forward,
      },
      target: { right: seat.feet.right - seat.splay, up: seat.feet.up, forward: seat.feet.forward },
      limb: joints.leg,
      flex: -1,
      side: -1,
    }),
    reach({
      root: {
        right: hips.right + joints.socket.right,
        up: hips.up + joints.socket.up,
        forward: hips.forward + joints.socket.forward,
      },
      target: { right: seat.feet.right + seat.splay, up: seat.feet.up, forward: seat.feet.forward },
      limb: joints.leg,
      flex: -1,
      side: 1,
    }),
  ]
  return {
    armL: arms[0],
    armR: arms[1],
    legL: legs[0],
    legR: legs[1],
    strain: Math.max(arms[0].strain, arms[1].strain, legs[0].strain, legs[1].strain),
  }
}

/**
 * The pose keys a solved rider becomes, in the rig's own vocabulary.
 *
 * This mapping is the last place a sign can go wrong, and every one of them is a limb bent the wrong
 * way round, so it lives here next to the solver and is checked against a real figure in
 * `riderIK.test.ts` rather than being written out again at each call site.
 *
 *   armL / armR      the upper arm's swing, which the solver counts as positive forward
 *   elbowL / elbowR  the forearm's fold, positive the same way the elbow actually flexes
 *   armTiltL / armTiltR  abduction, away from the midline on each side — the rig has no sign of its
 *                        own here, so it gets the side it is named for
 *   legL / legR      the thigh's swing, positive forward
 *   kneeL / kneeR    negated: this rig counts a *bent* knee positive and the solver reports the
 *                    backward fold as negative, because a knee only folds backwards
 *   splay            the legs apart, as one magnitude for the pelvis to apply either side
 *   lean             negated: the torso folds forward on a negative lean in the walk above
 *   head             absolute, so it has to cancel the lean for the eyes to stay on the road
 */
export function riderKeys(pose: RiderPose, lean: number, gaze: number): Record<string, number> {
  return {
    lean: -lean,
    head: lean + gaze,
    armL: pose.armL.swing,
    armR: pose.armR.swing,
    elbowL: pose.armL.bend,
    elbowR: pose.armR.bend,
    armTiltL: pose.armL.splay,
    armTiltR: pose.armR.splay,
    legL: pose.legL.swing,
    legR: pose.legR.swing,
    kneeL: -pose.legL.bend,
    kneeR: -pose.legR.bend,
    // The legs share one key, which the rig turns over by side on its own, so it wants a magnitude.
    splay: Math.max(pose.legL.splay, -pose.legL.splay, pose.legR.splay, -pose.legR.splay),
  }
}

const EPSILON = 1e-4
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/**
 * Aim a limb at a target. See the module header for the frame and the sign rules.
 *
 * Under `Rx(swing)·Rz(splay)` on the parent and `Rx(bend)` on the child, with the limb hanging down
 * its joint's -Y, the tip lands at
 *
 *   right   = (U + L) · sin splay
 *   up      = −cos splay · (A · cos swing − B · sin swing)
 *   forward =  cos splay · (A · sin swing + B · cos swing)
 *
 * with A = U + L·cos bend and B = L·sin bend. Three things fall out of that, and they are the whole
 * solver. The sideways term does not involve the fold at all: leaning a limb out to the side steals
 * reach from *both* segments, because the abduction is applied to each. So the splay comes from the
 * lateral offset alone, the in-plane distance is what is left once `cos splay` is divided out, and the
 * fold follows from that by the rule of cosines. The swing then aims the chain, which sits at
 * `atan2(B, A)` from the limb's own axis, and the joint's fold is the only part the target cannot
 * dictate.
 *
 * Solving it in that order is what keeps a boot on a peg when the knee is folded and the leg is leaned
 * out — the pose every rider is actually in. An earlier version took the splay from the plane through
 * the target instead, which drifted by up to twenty centimetres on exactly those poses.
 */
export function reach(contact: Contact): Solved {
  const { limb, flex, side } = contact
  const upper = limb.upper
  const lower = limb.lower
  const total = upper + lower
  // The vector the limb has to cover, from its own joint.
  const across = contact.target.right - contact.root.right
  const up = contact.target.up - contact.root.up
  const ahead = contact.target.forward - contact.root.forward
  if (total < EPSILON) return { swing: 0, bend: 0, splay: 0, strain: Math.hypot(across, up, ahead) }

  // Which way the limb is leaned. `side` turns "away from the midline" back into the frame's own x,
  // and past the limb's span the lean stops at full side: the arm out flat rather than a NaN.
  const splay = Math.asin(clamp(across * side / total, -1, 1))
  const spread = Math.cos(splay)
  // What is left of the target once the lean is accounted for, in the limb's own plane. A target the
  // limb cannot cross sideways leaves nothing here, and the fold below goes to full extension, which
  // is the right answer for an arm that is out to the side and short.
  const inPlane = Math.hypot(up, ahead) / Math.max(spread, EPSILON)
  const fold = Math.acos(clamp((Math.min(inPlane, total) ** 2 - upper ** 2 - lower ** 2) / (2 * upper * lower), -1, 1))
  const bend = flex * fold
  const axis = upper + lower * Math.cos(bend)
  const lift = lower * Math.sin(bend)
  const solved: Solved = {
    // The chain points at `atan2(lift, axis)` away from its own axis, so the swing is what is left of
    // the target's direction after that.
    swing: Math.atan2(ahead, -up) - Math.atan2(lift, axis),
    bend,
    // A magnitude signed by the frame: the caller writes it straight to the rig's own tilt per side.
    splay: splay * side,
    strain: 0,
  }
  // How far the pose above actually leaves the hand from the bar, measured rather than assumed. Two
  // things cost distance and look the same from here: a target further away than the limb is long, and
  // a target so far out to one side that this rig cannot get there — the shoulder rotates the whole
  // arm outward but has no way to bring it across the body, so a real arm crossing its own length
  // would drop the elbow, and the game's cannot. Reporting both as one shortfall is what lets the
  // caller lean the torso in instead of leaving a hand where the target was.
  const tip = tipOf(solved, limb)
  solved.strain = Math.hypot(tip.right - across, tip.up - up, tip.forward - ahead)
  return solved
}

/**
 * Where a limb's tip ends up, given the angles above, **relative to its joint**.
 *
 * The forward kinematics of both rigs — `Rx(swing) · Rz(splay)` on the parent, `Rx(bend)` on the
 * child, which in three's `XYZ` order means the splay is applied first — written out so there is no
 * matrix in a module the tests share with a DOM-free config. Add it to a joint's anchor for a position
 * in the vehicle's frame.
 *
 * `splay` is the rig's own signed tilt here, not a magnitude: the caller has already applied `side`.
 * It exists so `reach` can be checked against itself, and against the figure in `riderIK.test.ts`.
 * Every sign error in the solver above is a rider bent the wrong way round, and an assertion about one
 * angle in isolation would happily pass one; the round trip from a target, through the angles, back to
 * a point will not.
 */
export function tipOf(solved: Solved, limb: Limb): Anchor {
  const tilt = solved.splay
  const bend = solved.bend
  const swing = solved.swing
  const axis = limb.upper + limb.lower * Math.cos(bend)
  const lift = limb.lower * Math.sin(bend)
  const spread = Math.cos(tilt)
  return {
    right: (limb.upper + limb.lower) * Math.sin(tilt),
    up: -spread * (axis * Math.cos(swing) - lift * Math.sin(swing)),
    forward: spread * (axis * Math.sin(swing) + lift * Math.cos(swing)),
  }
}

