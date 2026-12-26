/**
 * The one place that knows how to draw a frame.
 *
 * The game normally renders through react-three-fiber's loop. The review tools
 * (`scripts/capture-environment.mjs`, `scripts/review-landmarks.mjs`) need to draw a single
 * frame on demand instead — and when they did that by calling `gl.render(scene, camera)`
 * themselves, they silently bypassed the post-processing chain. Every screenshot taken that way
 * showed the raw, ungraded scene: the pass could be switched off entirely and the pictures would
 * not change. A capture path that disagrees with what the player sees is worse than no capture
 * path, because its output looks like evidence.
 *
 * So the renderer that is actually mounted registers itself here, and everything that needs an
 * image asks this module instead of improvising.
 */
let drawer: (() => void) | null = null

/** Claim the frame. Pass null to hand it back to the plain renderer. */
export function setFrameDrawer(fn: (() => void) | null): void {
  drawer = fn
}

/** True while something (the post chain) has claimed the frame. */
export function hasFrameDrawer(): boolean {
  return drawer !== null
}

/**
 * Draw one frame the way the player would see it.
 *
 * Returns false when no drawer is registered — the caller then falls back to a plain
 * `gl.render(scene, camera)`, which is correct: with the post chain unmounted (quality `low`)
 * that is exactly what the game does.
 */
export function drawFrame(): boolean {
  if (!drawer) return false
  drawer()
  return true
}
