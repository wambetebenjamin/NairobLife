import type { Quality } from '../../state/gameStore'

export const NEAR_COUNT: Record<Quality, number> = { low: 4, medium: 9, high: 16, auto: 9 }

/**
 * The handover between an instanced mannequin and a rigged figure.
 *
 * Both stand in the same place on the same path, but they are not the same body: the mannequin is a
 * blocky shared instance, the figure is an uploaded human with a face. The switch used to happen in
 * a single frame at 45 m — about 32 pixels of person on a 1080p screen, and right in front of the
 * camera whenever the radius or the count moved — which is the morph the crowd was known for.
 *
 * Two changes, and they only work together: the radius moves out to where a difference in body is
 * too small to see, and the swap becomes a dissolve. A figure fades up over the mannequin, and the
 * mannequin only steps aside once the figure is solid, so the person standing there is never absent
 * and never cut-and-pasted — the only thing that changes is opacity. Fading the other way, out,
 * covers a figure displaced by a nearer walker, which otherwise would be deleted mid-stride.
 */

/** Metres at which a rigged figure starts to appear. */
export const NEAR_RANGE = 70

/**
 * How far beyond that a figure already in the list is kept, so crossing the radius either way does
 * not flip it: with the camera wandering at the edge of the pool, a hard boundary would stutter.
 */
export const RIG_OUT = NEAR_RANGE + 20

/**
 * How much wider than the count the pool stays. A figure pushed out of the nearest `count` by
 * someone arriving needs its frames to leave by, or the slack is just the same pop moved elsewhere.
 */
export const POOL_SLACK = 1.7

/**
 * How solid a figure has to be before the mannequin steps aside.
 *
 * Deliberately at full, not at the midpoint: overlapping a faint human with the blocky body it is
 * replacing keeps a body on the path for the whole dissolve, where handing over halfway through
 * would drop the person to half-opacity and back again.
 */
export const HANDOVER = 0.995

/** Below this a figure is not worth a draw call, a skeleton, or its materials in memory. */
export const GONE = 0.004

/**
 * The dissolve's time constant, in seconds.
 *
 * Short enough that a figure is solid long before it is close enough to judge — at 1.4 m/s of
 * pedestrian it is opaque inside two metres of walking — and long enough that at 70 m, where a
 * person is a quarter of their height in screen pixels, the change is a softening rather than a cut.
 */
export const FADE_TAU = 0.12

/** Whether a person at `distance` should be showing a figure, given whether one was showing. */
export function claim(distance: number, wasClaimed: boolean): boolean {
  return distance < (wasClaimed ? RIG_OUT : NEAR_RANGE)
}

/**
 * Ease a fade one frame towards its target.
 *
 * `1 - e^(-dt/tau)` is the exact answer for a constant target at any frame rate, which is what this
 * needs to be: the crowd's frame budget swings between 30 and 144 fps, and a fixed step per frame
 * would dissolve twice as fast on a slow machine as on a fast one.
 */
export function nextFade(current: number, target: number, delta: number): number {
  const step = 1 - Math.exp(-Math.min(Math.max(delta, 0), 0.05) / FADE_TAU)
  return current + (target - current) * step
}
