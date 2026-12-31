/**
 * The collision shapes for the kerb stones.
 *
 * `geometry/kerbs.ts` draws each straight stretch of kerb as one box, and returns that stretch as a
 * run: the two ends of its centre line and which side of the street it is on. This turns each run
 * back into the same box, as a cuboid. It is the cheapest solid the city has — a few thousand
 * boxes for the whole CBD, against the trimeshes the buildings need — and because it comes from the
 * run rather than from a copy of the mesh, the stone cannot be drawn in one place and stood in
 * another.
 *
 * Why this matters more than the look: `vehicles/sim/vehicleSim.ts` finds the ground by asking
 * Rapier what is under each axle, and `player/Player.tsx` moves a capsule through a character
 * controller whose job is to climb steps. With a painted kerb both of them are told the street is
 * flat, so a car drives across the pavement and a pedestrian walks through the edge of it. With a
 * solid stone, the wheel has to rise, and the person has to step up.
 *
 * The box hangs a hand's width below the ground plane and stops at the top of the stone, so there
 * is no gap at the foot of the kerb for a wheel to catch in, and nothing to stand on above it.
 */
import type { ColliderDesc } from '@dimforge/rapier3d-compat'
import { KERB_PROFILE, type KerbRun } from '../geometry/kerbs'

/** The part of the Rapier module this needs. Tests hand it the real thing. */
export interface KerbColliderDesc {
  ColliderDesc: {
    cuboid(hx: number, hy: number, hz: number): ColliderDesc
  }
}

/** The cuboid a run stands for: where its centre is, and how far it reaches from there. */
export function kerbBox(run: KerbRun): {
  x: number
  y: number
  z: number
  yaw: number
  hx: number
  hy: number
  hz: number
} {
  const dx = run.bx - run.ax
  const dz = run.bz - run.az
  const length = Math.hypot(dx, dz)
  const first = KERB_PROFILE[0]!
  const last = KERB_PROFILE[KERB_PROFILE.length - 1]!
  const top = KERB_PROFILE.map((station) => station.up).reduce((a, b) => Math.max(a, b), -Infinity)
  // Across the band, positive away from the traffic: the same axis the mesh profile is drawn on.
  const px = length > 0 ? (dz / length) * run.side : 0
  const pz = length > 0 ? (-dx / length) * run.side : 0
  const across = (first.across + last.across) / 2
  return {
    x: (run.ax + run.bx) / 2 + px * across,
    // Half in the ground, half above it: the stone's own height, plus the root below the surface.
    y: (top + first.up) / 2,
    z: (run.az + run.bz) / 2 + pz * across,
    // Local +x has to point along the street. A yaw of `a` about +y sends +x to (cos a, -sin a).
    yaw: Math.atan2(-dz, dx),
    hx: length / 2,
    hy: (top - first.up) / 2,
    hz: (last.across - first.across) / 2,
  }
}

/**
 * One cuboid per straight, in the coordinates the stone is drawn in.
 *
 * Collision groups stay at Rapier's default — a stone stops the player, a boda and a thrown crate
 * alike, exactly as a building does (see buildingColliders.ts). A zero-length run gets nothing,
 * because Rapier rejects a degenerate shape rather than shrugging it off.
 */
export function kerbColliders(rapier: KerbColliderDesc, runs: readonly KerbRun[]): ColliderDesc[] {
  const descs: ColliderDesc[] = []
  for (const run of runs) {
    const box = kerbBox(run)
    if (box.hx < 0.05 || box.hz < 0.05) continue
    const desc = rapier.ColliderDesc.cuboid(box.hx, box.hy, box.hz)
    desc.setTranslation(box.x, box.y, box.z)
    desc.setRotation({ x: 0, y: Math.sin(box.yaw / 2), z: 0, w: Math.cos(box.yaw / 2) })
    descs.push(desc)
  }
  return descs
}
