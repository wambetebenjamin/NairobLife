/**
 * The cinematic chain: what the post pass is made of, and in which order.
 *
 * This lives apart from `PostFX.tsx`, which is the React component that owns the composer's lifetime.
 * Two reasons. One is practical: a file that exports both a component and plain values breaks fast
 * refresh. The other is the reason this repository keeps its shaders in modules like this one — the
 * chain is a *specification*, and a specification is worth reading, and worth testing, on its own.
 *
 * Four things happen, in this order:
 *
 *   1. **Bloom**, before anything compresses the highlights, so the sun disc, the lit windows at dusk
 *      and the pale cornices still have HDR values left to bleed.
 *   2. **Khronos PBR Neutral tone mapping** — the curve the game already uses, re-applied here because
 *      a composer's scene pass cannot inherit it (see the comment on the curve below).
 *   3. **A grade**: split toning (cool shadows, warm amber highlights, because this light is
 *      dust-laden), a soft contrast curve with a protected toe, and a mid-tone saturation lift.
 *   4. **Lens character** on the top setting: a soft vignette, fine grain, and a whisper of radial
 *      chromatic aberration in a pass of its own. The grain is not nostalgia — it breaks the banding
 *      that a smooth sky gradient shows on an 8-bit display.
 *
 * Quality gates: nothing runs on `low`, so that machine draws straight to the canvas as it always
 * did; `medium` gets bloom, the curve, the grade and the vignette; `high` adds multisampling, grain
 * and the lens term. `FrameRateWatch` can still step a struggling machine down into `low`.
 */
import { Uniform } from 'three'
import {
  BlendFunction,
  BloomEffect,
  Effect,
  KernelSize,
  NoiseEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing'
import type { Quality } from '../../state/gameStore'

export const GRADE_GLSL = /* glsl */ `
  float pgLuma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }

  void pgGrade(inout vec3 colour) {
    float l = pgLuma(colour);

    // Split toning: shadows lift toward a cool cyan, highlights toward amber dust. The weights were
    // set by measuring the neutral response of this function (postfx.test.ts mirrors it): at 0.34 /
    // 0.42 a flat grey picked up 6.6% chroma at the ends of the range, which is print-film strong
    // for a city that is mostly concrete and wet asphalt. At these values a neutral stays under 5%.
    vec3 cool = vec3(0.86, 0.94, 1.06);
    vec3 warm = vec3(1.07, 0.99, 0.88);
    float shadowWeight = smoothstep(0.42, 0.02, l);
    float highWeight = smoothstep(0.52, 0.98, l);
    colour *= mix(vec3(1.0), cool, shadowWeight * 0.26);
    colour *= mix(vec3(1.0), warm, highWeight * 0.34);

    // A soft S-curve — but weighted off the shadow end, so contrast is bought without throwing the
    // toe away. Applying the full curve to near-black is what crushed asphalt detail to a flat
    // silhouette in the first tune (p5 fell from 20 to 0 in the captures), and a lifted black
    // looks like a film print: keep the curve, and keep the floor under it.
    vec3 s = colour * colour * (3.0 - 2.0 * colour);
    float curveWeight = 0.24 * smoothstep(0.0, 0.16, l);
    colour = mix(colour, s, curveWeight) * 1.04;

    // Mid-tone saturation — but a *ceiling*, not a multiplier. Multiplying what is already there is
    // what turned Uhuru Park into astroturf in the first graded capture: the lawn's chroma went from
    // 49% of the frame to 62% because grass was already the most saturated thing in it. A pale wall
    // has nowhere to go but up, so it gets the whole lift; a vivid canopy is already at the ceiling
    // and gets almost none. Luma and chroma here are both derived from the same Rec.709 weights, so
    // the two terms cannot disagree about what a bright surface is.
    float chroma = max(colour.r, max(colour.g, colour.b)) - min(colour.r, min(colour.g, colour.b));
    float weight = 0.17 * smoothstep(0.0, 0.5, l) * (1.0 - smoothstep(0.6, 1.0, l));
    float sat = 1.0 + weight * (1.0 - clamp(chroma / 0.55, 0.0, 1.0));
    colour = mix(vec3(pgLuma(colour)), colour, sat);

    colour = max(colour, 0.0);
  }
`

/** The grade as an effect, so it merges into the same pass as the library's own effects. */
export class GradeEffect extends Effect {
  constructor() {
    super(
      'GradeEffect',
      `${GRADE_GLSL}\nvoid mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {\n  vec3 graded = inputColor.rgb;\n  pgGrade(graded);\n  outputColor = vec4(graded, inputColor.a);\n}\n`,
      { blendFunction: BlendFunction.SRC },
    )
  }
}

/**
 * Lateral chromatic aberration, with the sampling kept inside the frame.
 *
 * Real lenses focus blue slightly in front of red, and the displacement grows with distance from the
 * optical centre — which is the whole reason to have it: a hard vertical edge at the corner of the
 * screen gains a thread of cyan on one side and amber on the other, and the frame stops looking like
 * a perfect digital composite. The offset is a fraction of the *image*, measured from the centre, and
 * every sample is clamped, so the corners cannot reach outside the buffer.
 */
export const LENS_GLSL = /* glsl */ `uniform float uLens;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  // Measured from the centre, squared-ish: nothing at all in the middle of the frame, where the eye
  // is, and the full term at the corners.
  vec2 fromCentre = uv - 0.5;
  float corner = smoothstep(0.1, 0.35, dot(fromCentre, fromCentre));
  vec2 shift = fromCentre * (uLens * corner);
  vec3 lensed;
  lensed.r = texture2D(inputBuffer, clamp(uv + shift, 0.0, 1.0)).r;
  lensed.g = inputColor.g;
  lensed.b = texture2D(inputBuffer, clamp(uv - shift, 0.0, 1.0)).b;
  outputColor = vec4(lensed, inputColor.a);
}`

export class LensEffect extends Effect {
  constructor(strength: number) {
    super('LensEffect', LENS_GLSL, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([['uLens', new Uniform(strength)]]),
    })
  }
}

/**
 * Fine grain, to break the banding that a smooth sky gradient shows on an 8-bit display. The
 * library's own noise effect is fine here — it generates its value from the coordinate rather than
 * sampling the buffer, so there is no edge to fall off. Kept behind a function so the chain reads as
 * a list of intentions rather than a list of constructor arguments.
 */
function grain(): Effect {
  const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: true })
  noise.blendMode.opacity.value = 0.035
  return noise
}

/**
 * Which chain to build, straight from the address bar.
 *
 *
 * `?postfx=off` unmounts the pass. `?postfx=linear` keeps the composer and every buffer it
 * allocates, but replaces the whole chain with an identity curve — so the only difference between
 * that frame and a plain `gl.render()` is the pipeline itself: the render targets, the blending,
 * the linear→sRGB encode. `scripts/compare-grade.mjs --colourpath` shoots those two frames from one
 * pose and requires them to agree.
 *
 * That check exists because of what happened without it. The first working chain came back 11 points
 * darker, 6 points flatter and 25 points more saturated than the canvas path, and every one of those
 * numbers read as *bold colour grading*. It was a missing encode. A grade that cannot be separated
 * from a colour-management bug is not evidence of anything.
 */
export function resolveChain(search: string): 'off' | 'linear' | 'full' {
  const wanted = new URLSearchParams(search).get('postfx')
  return wanted === 'off' || wanted === 'linear' ? wanted : 'full'
}

/** True when the address bar asked for the post chain to be absent. */
export function postfxDisabled(): boolean {
  return typeof window !== 'undefined' && resolveChain(window.location.search) === 'off'
}

/**
 * The passes for one quality level, in the order they run. Exported for the contract test.
 *
 * Two passes at the top setting, and the split is not cosmetic. Inside a merged `EffectPass` every
 * effect shares one `inputBuffer`, which holds the image as it stood when the *pass* began — an
 * effect cannot sample the colour that the effects before it just produced. The lens term has to
 * sample neighbouring texels, so as the last effect of a merged pass it read its red and blue
 * channels out of the untonemapped HDR buffer while taking green from the graded one: a frame with a
 * purple cast and single-pixel deltas of 189. Given a pass of its own, its input buffer is the graded
 * image, and the fringing behaves like a lens instead of like a bug.
 */
export function buildEffects(level: Exclude<Quality, 'auto' | 'low'>): Effect[][] {
  const effects: Effect[] = [
    // Bloom first: it has to see the values above 1.0 that the sun disc and the lit windows render
    // into the half-float buffer. After the curve those values are flat, and the pass would have
    // nothing left to bleed.
    new BloomEffect({
      blendFunction: BlendFunction.ADD,
      intensity: level === 'high' ? 0.6 : 0.45,
      // This threshold is in *linear HDR*, because bloom runs before the tone curve. A lit window,
      // a headlight and the sun disc are above 1.0 there; a white wall under the noon sun is not.
      // The first version of this used 0.78 — an LDR number — so the whole sky qualified, and the
      // pass veiled the frame in milk.
      luminanceThreshold: 1.12,
      luminanceSmoothing: 0.35,
      mipmapBlur: true,
      radius: 0.72,
      kernelSize: KernelSize.LARGE,
    }),
    // The curve the game already chose. Three's PBR Neutral is what the art direction is tuned
    // against: it rolls highlights off while *keeping* their saturation. AgX and ACES were both
    // tried here and both were worse on the captures — AgX drained the ochres and the highveld sky
    // to a milky grey, which is the flat look this whole pass exists to remove.
    //
    // It has to be re-applied rather than inherited: three only compiles a material's tone curve
    // when that material is drawn straight to the canvas, and a composer's scene pass draws into a
    // render target. The buffer therefore arrives untonemapped by design. Which also means
    // switching `gl.toneMapping` off here — the obvious-seeming way to avoid "double tone mapping"
    // — would simply delete the curve, which is exactly what the first version of this file did.
    new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    new GradeEffect(),
    new VignetteEffect({ offset: 0.26, darkness: 0.28 }),
  ]
  if (level === 'high') {
    effects.push(grain())
    // Not the library's ChromaticAberrationEffect. That one samples `uv + offset` with no clamp, so
    // at the outermost texels the coordinate leaves the buffer and wraps to the *opposite* edge of
    // the frame: measured on a capture, 0.4% of pixels — a strip along the border — took the blue
    // channel of a different building, with single-pixel deltas up to 142. A lens artefact that reads
    // as a broken framebuffer is worse than no lens artefact.
    //
    // The remaining strength is a deliberate whisper, and it was set by looking at a 3x crop of a
    // tower edge against the sky (docs/environment/RENDERING.md). At 0.0042 with the modulation
    // starting near the middle of the frame, every window band on a distant facade grew a red-cyan
    // outline, which on a city built from high-contrast grids looks exactly like a mis-wired
    // framebuffer. A tenth of a pixel, in the outer corner only, is where it stops being visible as
    // an artefact and starts being visible as a photograph.
    return [effects, [new LensEffect(0.0012)]]
  }
  return [effects]
}
