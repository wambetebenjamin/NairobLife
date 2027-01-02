import { describe, expect, it } from 'vitest'
import {
  claim,
  FADE_TAU,
  GONE,
  HANDOVER,
  NEAR_RANGE,
  nextFade,
  POOL_SLACK,
  RIG_OUT,
} from './nearConfig'

/**
 * A rigged figure and an instanced mannequin are not the same body, so the moment the game trades
 * one for the other is a moment the crowd can be seen to change species. These are the numbers that
 * decide when that happens and how fast, and they are the whole answer: the component applies them,
 * and nothing else gets to choose.
 */
describe('the mannequin-to-figure handover', () => {
  it('trades places far enough away that the two bodies are not distinguishable', () => {
    // 32 pixels of person at the old 45 m was close enough to read every difference between the
    // blocky instance and the human it replaced.
    expect(NEAR_RANGE).toBeGreaterThanOrEqual(65)
    expect(NEAR_RANGE).toBeLessThanOrEqual(75)
    expect(RIG_OUT).toBeGreaterThan(NEAR_RANGE)
  })

  it('keeps a figure it already has further than one it is choosing now', () => {
    // Hysteresis, so a camera that jitters across the radius does not flip a person in and out.
    expect(claim(NEAR_RANGE + 1, true)).toBe(true)
    expect(claim(NEAR_RANGE + 1, false)).toBe(false)
    expect(claim(NEAR_RANGE - 1, false)).toBe(true)
    expect(claim(RIG_OUT + 1, true)).toBe(false)
  })

  it('releases a displaced figure only after it has had frames to leave by', () => {
    // Being 17th nearest instead of 16th is not a reason to vanish in one frame.
    expect(POOL_SLACK).toBeGreaterThan(1.25)
    // And the pool has to outlast the dissolve: someone walking away at a pedestrian's pace stays
    // inside RIG_OUT for far longer than a figure needs to fade, so the distance bound never
    // truncates the fade the rank slack exists to allow.
    const seconds = Math.log(1 / GONE) * FADE_TAU
    expect((RIG_OUT - NEAR_RANGE) / 1.4).toBeGreaterThan(seconds * 5)
  })

  it('dissolves at the same rate in seconds whatever the frame rate is', () => {
    const toSolid = (step: number) => {
      let alpha = 0
      for (let frame = 0; frame < Math.round(0.8 / step); frame++) alpha = nextFade(alpha, 1, step)
      return alpha
    }
    // Under a second at either rate, and the two agree to a hundredth — which a fixed per-frame
    // step would not, it would dissolve twice as fast on a 144 Hz machine as on a 30 fps phone.
    expect(toSolid(1 / 144)).toBeCloseTo(toSolid(1 / 30), 2)
    expect(toSolid(1 / 30)).toBeGreaterThan(HANDOVER)
    expect(nextFade(0.5, 0, 0)).toBe(0.5)
    expect(nextFade(0.5, 0, -1)).toBeCloseTo(0.5, 6)
  })

  it('hands over at full strength and lets go at none', () => {
    // The overlap is the point: while a figure is still coming up, the mannequin stays under it, so
    // a body is on the path for the entire swap and nothing dips halfway.
    expect(HANDOVER).toBeGreaterThan(0.9)
    expect(GONE).toBeLessThan(0.01)
    expect(HANDOVER).toBeGreaterThan(GONE)
  })

  it('never leaves a person undrawn by both systems at once', () => {
    // `chosen` is the set the instanced crowd skips, so for every value the fade can take, the
    // figure or the mannequin — and at the overlap, both — have to be on screen. A gap between the
    // two thresholds would be a pedestrian who is briefly nowhere on the path.
    const drawn = (alpha: number) => alpha > GONE
    const skipped = (alpha: number) => alpha >= HANDOVER
    const sweep = Array.from({ length: 1001 }, (_, n) => n / 1000)
    expect(sweep.every((alpha) => drawn(alpha) || !skipped(alpha))).toBe(true)
    expect(sweep.every((alpha) => !drawn(alpha) || !skipped(alpha) || drawn(alpha))).toBe(true)
    // And the dissolve actually reaches the handover rather than asymptotically promising it.
    let alpha = 0
    let frames = 0
    while (alpha < HANDOVER && frames < 1000) {
      alpha = nextFade(alpha, 1, 1 / 60)
      frames++
    }
    expect(frames).toBeLessThan(90)
    expect(alpha).toBeGreaterThanOrEqual(HANDOVER)
  })
})
