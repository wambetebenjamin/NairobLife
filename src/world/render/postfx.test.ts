/**
 * The post chain's contract, without a GPU.
 *
 * Nothing here can compile the shader — CI has no GL context, and a shader that fails to compile
 * does not throw: it draws nothing and the game merely looks a bit wrong. So these tests pin the two
 * things that *are* checkable from source, both of which were actually got wrong on the way here:
 *
 *  1. **the order of the effects** — bloom after the tone curve has no highlights left to bleed,
 *     which measured as a full chain changing a frame by 0.08 out of 255;
 *  2. **what the grade does to light** — evaluated, not eyeballed, by lifting the constants out of
 *     the GLSL and running the same arithmetic in JavaScript.
 *
 * The constants are parsed from the shader source rather than copied into this file, because a
 * hand-copied mirror drifts the moment anyone tunes the grade: the first version of this test failed
 * for that reason alone, and a test that fails for the wrong reason trains everyone to ignore it. If
 * the shape of the GLSL changes, `pick()` throws and says so.
 *
 * The evaluation is still only half the check. What it cannot do is tell you whether the result is
 * *good* — that is `scripts/compare-grade.mjs`, which photographs the same pose twice and prints the
 * numbers, and which is how a missing linear→sRGB encode (11 points darker, 25 points more saturated:
 * indistinguishable from a bold grade) got caught.
 */
import { describe, expect, it } from 'vitest'
import { GRADE_GLSL, LENS_GLSL, buildEffects, resolveChain } from './chain'

/** Pull one number out of the shader, or say plainly that the shader no longer looks like this. */
function pick(source: string, pattern: RegExp, label: string): number[] {
  const match = source.match(pattern)
  if (!match)
    throw new Error(`the grade no longer contains ${label}; update postfx.test.ts to match`)
  return match.slice(1).map(Number)
}

const code = GRADE_GLSL.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
const COOL = pick(code, /vec3 cool = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)/, 'the cool shadow tint')
const WARM = pick(
  code,
  /vec3 warm = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)/,
  'the warm highlight tint',
)
const [SHADOW_FROM, SHADOW_TO, SHADOW_WEIGHT] = pick(
  code,
  /float shadowWeight = smoothstep\(([\d.]+), ([\d.]+), l\);\n\s*float highWeight[\s\S]*?shadowWeight \* ([\d.]+)/,
  'the shadow split-tone term',
)
const [HIGH_FROM, HIGH_TO, HIGH_WEIGHT] = pick(
  code,
  /float highWeight = smoothstep\(([\d.]+), ([\d.]+), l\)[\s\S]*?highWeight \* ([\d.]+)/,
  'the highlight split-tone term',
)
const [CURVE_WEIGHT, CURVE_FROM, CURVE_TO, GAIN] = pick(
  code,
  /float curveWeight = ([\d.]+) \* smoothstep\(([\d.]+), ([\d.]+), l\);\n\s*colour = mix\(colour, s, curveWeight\) \* ([\d.]+)/,
  'the contrast curve and its weight',
)
const [SAT_BOOST, SAT_FROM, SAT_TO, SAT_HI_FROM, SAT_HI_TO, SAT_CEILING] = pick(
  code,
  /float weight = ([\d.]+) \* smoothstep\(([\d.]+), ([\d.]+), l\) \* \(1\.0 - smoothstep\(([\d.]+), ([\d.]+), l\)\);\s*\n\s*float sat = 1\.0 \+ weight \* \(1\.0 - clamp\(chroma \/ ([\d.]+)/,
  'the mid-tone saturation ceiling',
)

/* ---- the mirror: the same arithmetic, driven by the shader's own numbers ---- */

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const luma = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
const chroma = (c: number[]) =>
  Math.max(...c) === 0 ? 0 : (Math.max(...c) - Math.min(...c)) / Math.max(...c)

function grade(input: number[]): number[] {
  const colour = [...input]
  const l = luma(colour)
  for (let i = 0; i < 3; i++) {
    colour[i] *= 1 + (COOL[i] - 1) * smoothstep(SHADOW_FROM, SHADOW_TO, l) * SHADOW_WEIGHT
    colour[i] *= 1 + (WARM[i] - 1) * smoothstep(HIGH_FROM, HIGH_TO, l) * HIGH_WEIGHT
  }
  const s = colour.map((c) => c * c * (3 - 2 * c))
  const curveWeight = CURVE_WEIGHT * smoothstep(CURVE_FROM, CURVE_TO, l)
  for (let i = 0; i < 3; i++) colour[i] = (colour[i] + (s[i] - colour[i]) * curveWeight) * GAIN
  // A ceiling, not a multiplier: the weight is scaled by how much chroma is still missing.
  const chromaNow = Math.max(...colour) - Math.min(...colour)
  const weight =
    SAT_BOOST * smoothstep(SAT_FROM, SAT_TO, l) * (1 - smoothstep(SAT_HI_FROM, SAT_HI_TO, l))
  const sat = 1 + weight * (1 - Math.min(chromaNow / SAT_CEILING, 1))
  const grey = luma(colour)
  for (let i = 0; i < 3; i++) colour[i] = grey + (colour[i] - grey) * sat
  return colour.map((c) => Math.max(c, 0))
}

describe('the grade', () => {
  it('is a curve, not a palette: a neutral gains a tint, never an identity', () => {
    // The first version of this test demanded that grey stay exactly grey. That was wrong about what
    // split toning *is*: a film print tints its shadows cyan and its highlights amber, and it does
    // it most visibly on neutral surfaces, because there is no local hue to hide under. What the
    // grade may not do is add so much hue that it reads as a filter over the lens. Measured here, in
    // the order the terms run: about 5% chroma at both ends of the range, nothing at all in a mid
    // grey. 6.6% was the first tune, and that was too much for a city of concrete.
    for (const grey of [0.02, 0.1, 0.25, 0.5, 0.75, 0.95]) {
      expect(chroma(grade([grey, grey, grey]))).toBeLessThan(0.055)
    }
  })

  it('cools the shadows and warms the highlights, in that direction only', () => {
    // The light here is dust-laden: the sun end goes amber, the sky end goes cyan. If the two ends
    // ever swap, dark asphalt turns the colour of a bad white balance and the grade is a bug.
    const shadow = grade([0.05, 0.05, 0.05])
    const highlight = grade([0.9, 0.9, 0.9])
    expect(shadow[2]).toBeGreaterThan(shadow[0])
    expect(highlight[0]).toBeGreaterThan(highlight[2])
  })

  it('never crushes a shadow to zero', () => {
    // The bug this test exists for. The first tune applied the full S-curve at every level and the
    // darkest fifth of the frame fell from 20/255 to 0/255 in the captures — asphalt as silhouette.
    // Contrast has to be bought above the toe, not through it, which is why the curve's weight is
    // itself ramped off the shadow end.
    expect(grade([0.04, 0.04, 0.04])[0]).toBeGreaterThan(0.03)
    expect(grade([0.08, 0.09, 0.1])[0]).toBeGreaterThan(0.055)
  })

  it('is monotonic, so a brighter surface cannot come out darker', () => {
    let previous = -1
    for (let i = 0; i <= 100; i++) {
      const out = luma(grade([i / 100, i / 100, i / 100]))
      expect(out).toBeGreaterThanOrEqual(previous - 1e-9)
      previous = out
    }
  })

  it('lifts the colour a surface already has, without inventing much', () => {
    // A bounded *ratio*, not a bounded amount, so the assertion is about what the grade does to
    // existing hue. A near-neutral left with more than double its own chroma is the point where the
    // city starts looking like a sunglasses advertisement; a saturated ochre is allowed its lift.
    const ochre = [0.55, 0.45, 0.3]
    expect(chroma(grade(ochre))).toBeGreaterThan(chroma(ochre) * 1.05)
    expect(chroma(grade(ochre))).toBeLessThan(chroma(ochre) * 1.45)
    for (const near of [
      [0.4, 0.4, 0.41],
      [0.7, 0.7, 0.72],
    ]) {
      expect(chroma(grade(near))).toBeLessThan(Math.max(chroma(near) * 2.4, 0.05))
    }
  })

  it('gives a pale surface colour and leaves a vivid one alone', () => {
    // The measurement that made this a ceiling rather than a multiplier: Uhuru Park's lawn, already
    // the most saturated thing in the frame, went from 49% to 62% under a 17% multiplier and looked
    // like astroturf. The lift has to be worth having where colour is missing and to stop where it is
    // not, so the two surfaces are compared by *relative* gain.
    const concrete = [0.42, 0.44, 0.46]
    const grass = [0.22, 0.62, 0.18]
    expect(chroma(grade(concrete)) / chroma(concrete)).toBeGreaterThan(1.15)
    expect(chroma(grade(grass)) / chroma(grass)).toBeLessThan(1.08)
  })

  it('keeps the ceiling in the shader, not only in this test', () => {
    // Everything else in this file reads *constants* out of `GRADE_GLSL` and re-evaluates them in
    // JavaScript. That is deliberately weaker than running the shader, and it has a blind spot: change
    // the shape of the saturation term and the mirror still passes, because the mirror is what the
    // assertions are computing with. Mutating `sat` to a plain multiplier — the exact regression that
    // made the park lawn astroturf — kept all thirteen green until this test existed.
    //
    // So the shape is asserted where the shape is the thing being protected: the lift must be scaled
    // by chroma that is *missing*, and it must saturate at a finite ceiling rather than run away.
    expect(code).toMatch(/float chroma = max\(colour\.r, max\(colour\.g, colour\.b\)\) - min\(/)
    expect(code).toMatch(
      /float sat = 1\.0 \+ weight \* \(1\.0 - clamp\(chroma \/ [\d.]+, 0\.0, 1\.0\)\)/,
    )
    // And the grey-mix has to be driven by that variable. Without this line the two assertions above
    // can both hold while the shader multiplies by `1.0 + weight` at the mix and never uses `sat`.
    expect(code).toMatch(/mix\(vec3\(pgLuma\(colour\)\), colour, sat\)/)
  })

  it('declares every name it uses and calls nothing three does not have', () => {
    expect(code).toContain('void pgGrade(inout vec3 colour)')
    expect(code).toContain('float pgLuma(vec3 c)')
    // GLSL ES has no inverse(), and `cameraPosition` is not declared for Lambert materials. Both
    // have bitten this repository before — see world/materials/shaderSource.test.ts.
    expect(code).not.toMatch(/\binverse\(/)
    expect(code).not.toContain('cameraPosition')
    // The grade is a curve, so it must not reach for a texture or an external buffer.
    expect(code).not.toContain('texture2D(')
    expect(code).not.toContain('uniform')
  })
})

describe('the lens term', () => {
  it('clamps every sample it takes', () => {
    // The bug this pins. postprocessing's own chromatic aberration samples `uv + offset` with no
    // clamp, so the outermost texels fall off the buffer and wrap to the opposite edge of the frame:
    // measured on a capture, 0.4% of pixels along the border took the blue channel of a different
    // building, with single-pixel deltas of 142 out of 255. Anything that reads the buffer has to
    // stay inside it.
    const samples = LENS_GLSL.match(/texture2D\(inputBuffer, ([^)]+)\)/g) ?? []
    expect(samples.length).toBe(2)
    for (const sample of samples) expect(sample).toContain('clamp(')
  })

  it('is strongest at the corners and absent at the centre', () => {
    // Displacement grows with distance from the optical centre, because that is what a lens does.
    expect(LENS_GLSL).toContain('uv - 0.5')
    expect(LENS_GLSL).toMatch(
      /corner = smoothstep\(([\d.]+), ([\d.]+), dot\(fromCentre, fromCentre\)\)/,
    )
    const [, inner, outer] = LENS_GLSL.match(/corner = smoothstep\(([\d.]+), ([\d.]+),/)!.map(
      Number,
    )
    expect(inner).toBeGreaterThan(0)
    expect(outer).toBeGreaterThan(inner)
  })
})

describe('the chain', () => {
  it('gives the buffer-sampling term a pass of its own', () => {
    // Inside a merged EffectPass every effect shares one input buffer holding the image as it was
    // when the pass *began*, so a term that samples neighbours cannot live at the end of a merged
    // chain: it would read untonemapped red and blue out of the HDR buffer and graded green out of
    // the running result. That is how the frame came back with a purple cast and 189/255 deltas.
    const [main, lens] = buildEffects('high')
    const samples = (list: { constructor: { name: string } }[]) =>
      list.some((e) => e.constructor.name === 'LensEffect')
    expect(samples(main)).toBe(false)
    expect(samples(lens)).toBe(true)
  })

  it('blooms before the tone curve, and grades after it', () => {
    // Order is the entire design. The scene arrives in the buffer as linear HDR; bloom needs those
    // values above 1.0, the curve turns them display-referred, and the grade is tuned against what
    // the curve leaves behind. Swap any two and the picture looks like the pass was deleted — which
    // is precisely how a chain that did nothing survived a whole round of tuning.
    const passes = buildEffects('medium')
    expect(passes).toHaveLength(1)
    expect(passes[0].map((e) => e.constructor.name)).toEqual([
      'BloomEffect',
      'ToneMappingEffect',
      'GradeEffect',
      'VignetteEffect',
    ])
  })

  it('adds the lens terms only at the top quality level', () => {
    const high = buildEffects('high')
    const medium = buildEffects('medium')
    // The top setting adds the grain to the graded pass, and the lens term to one of its own.
    expect(high[0].map((e) => e.constructor.name)).toEqual([
      ...medium[0].map((e) => e.constructor.name),
      'NoiseEffect',
    ])
    expect(high[1].map((e) => e.constructor.name)).toEqual(['LensEffect'])
  })

  it('reads the address bar, and defaults to the real chain', () => {
    // The diagnostic modes fail closed: a typo must not silently turn the game's look off, which is
    // the kind of thing that makes a screenshot disagree with the game.
    expect(resolveChain('')).toBe('full')
    expect(resolveChain('?postfx=off')).toBe('off')
    expect(resolveChain('?postfx=linear')).toBe('linear')
    expect(resolveChain('?postfx=liear')).toBe('full')
    expect(resolveChain('?time=18&postfx=off')).toBe('off')
  })
})
