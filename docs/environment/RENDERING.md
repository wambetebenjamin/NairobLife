# The render pipeline: why the pictures were flat, and what fixed them

The landmark work in [MODELLING.md](MODELLING.md) and [PHOTO_METRICS.md](PHOTO_METRICS.md) is about
_shape_. Shape was the bulk of the problem. It was not all of it: after six buildings had been
rebuilt against their photographs and the review frames looked measurably better, the game still read
as a diagram of a city rather than a picture of one.

This file is about the other half — light, colour and the frame they arrive in — and about the six
ways this particular half went wrong before it went right. Every number below came out of
[`../../scripts/compare-grade.mjs`](../../scripts/compare-grade.mjs), which photographs one pose twice.

## The diagnosis

Auditing the pipeline, in order of how much it cost the picture:

| Fact                                                           | Where                               | Consequence                                                                                                                      |
| -------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Every material in the game is `MeshLambertMaterial`            | `world/materials/*`                 | No specular response anywhere. Marble, glass, paint and asphalt reflect light the same way: all of it diffuse, none of it shiny. |
| One `DirectionalLight`, one `HemisphereLight`                  | `world/environment/Environment.tsx` | Nothing wraps the shadow side of a form.                                                                                         |
| `scene.background` is one flat colour, equal to the fog colour | same file                           | The sky and the distance are the same value, so depth has no gradient to sit against.                                            |
| No post-processing of any kind                                 | `GameCanvas.tsx`                    | Highlights clip instead of rolling off, lights do not bleed, the frame has no edges.                                             |

The materials and the lights are not going to change in this file — swapping ten thousand OSM
buildings off the patched Lambert shader that draws their windows is a real project with real risk,
and it belongs on its own pass. The last row was not: that was a gap, and closing it was cheap.

So: **a cinematic pass was added.** Nothing in the world's geometry, layout, traffic, controls or UI
moved, and `npm run osm:bake` is still byte-identical, because none of this is about where a building
is — only about how its light reaches the screen.

## The chain

`src/world/render/chain.ts` defines it, `src/world/render/PostFX.tsx` owns the composer, and
`src/world/render/frameRenderer.ts` decides who draws a frame. Four things happen, in this order:

1. **Bloom**, first, while the buffer is still linear HDR — so it can see the values above 1.0 that
   the sun disc, the lit windows at dusk and the pale cornices render. Bloom after the tone curve has
   nothing to bleed; this was measured, not assumed.
2. **Khronos PBR Neutral tone mapping** — the curve the game already used, re-applied here because a
   composer's scene pass cannot inherit it (see the note in `chain.ts`: three only compiles a
   material's tone curve when that material is drawn straight to the canvas).
3. **A grade**: split toning (cool shadows, amber highlights — this light is dust-laden), a contrast
   curve whose weight is ramped off the shadow end so the toe survives, and a mid-tone saturation
   lift. Every term is driven by luma, never by hue: it is a curve, not a colour filter.
4. **Lens character** at the top setting: a soft vignette, fine grain (which is what stops the sky
   gradient banding on an 8-bit display), and a sub-pixel radial chromatic aberration _in a pass of
   its own_.

Quality gates: `low` mounts nothing at all, and the pass unmounted reproduces the old frame to **0.00
out of 255** — the control row below, taken with `?postfx=off`, which is the same code path `low`
takes. `medium` gets bloom, the curve, the grade, the vignette and two MSAA samples. `high` adds
four samples, grain and the lens term. `FrameRateWatch` can still step a struggling machine down into
`low`, which is the safety valve: the pass is optional by construction.

AgX and ACES were both tried before Neutral was kept, and both were rejected on the captures — AgX in
particular drained the ochres and the highveld sky to a milky grey, which is the flat look this pass
exists to remove.

### What it measures

One pose (the Archives elevation, from the game's own chase camera), 960×540, 12:00, weather off,
haze clear. Both frames in each row are the _same_ frame — one page load, no teleport, no traffic
movement between them — so the only difference is the pipeline. Numbers come from
[`../../scripts/geometry/frame-stats.py`](../../scripts/geometry/frame-stats.py), which box-filters the
image before measuring it: sampling every *n*th pixel of a CBD render lands on the same phase of the
window grid every time, and reported saturation moved ten points with the stride. That is the same
class of mistake as the six below, and it is why the tool exists instead of an inline snippet.

| Variant                                           | mean  | sd   | sat    | p5  | vs the canvas frame: mean Δ | moved  | worst pixel |
| ------------------------------------------------- | ----- | ---- | ------ | --- | --------------------------- | ------ | ----------- |
| `?postfx=off` — pass unmounted                    | 98.5  | 47.4 | 20.5 % | 21  | **0.00**                    | 0.0 %  | 0           |
| `?postfx=linear --colourpath` — identity curve    | 113.5 | 42.9 | 12.8 % | 39  | **0.38**                    | 0.2 %  | 16          |
| `?postfx=linear` alone — curve left on the canvas | 113.5 | 42.9 | 12.8 % | 39  | 17.06                       | 91.7 % | 35          |
| Chain at `medium`                                 | 135.6 | 56.1 | 15.5 % | 60  | 7.48                        | 33.5 % | 33          |
| Chain at `high` — the shipped pair                | 98.5  | 47.4 | 20.5 % | 21  | 5.91                        | 18.4 % | 28          |

The first two rows are the important ones, because they are the ones that should be _boring_. A pass
that reproduces the old frame exactly when it is unmounted, and reproduces it to one quantisation step
when its curve is made an identity, is a pass whose remaining rows can be read as the grade and nothing
else. Both of those checks failed loudly before they passed quietly — rows 3 and 4 of the six defects
below are this same pair of numbers, measured at a time when they were 13 points wrong.

Row 3 exists because row 2 is easy to run by accident. `--colourpath` does two things: it makes the
curve an identity _and_ strips the renderer's own tone mapping from the canvas draw. Leave the second
half out and the two frames differ by the tone curve alone — 17 points, mean saturation down by 8 —
which is a real and useful number about what Neutral tone mapping costs, and which reads exactly like
a broken colour pipeline if you were not the one holding the flags. A control has to say what it
controls for, in the row label.

The shipped rows are a deliberately small footprint: 3.6 points darker, 2.3 points more saturated,
contrast kept (`sd` 47.4 → 47.6), blacks untouched (`p5` 21 → 20). The picture changes more than those
averages suggest, because the change is where the eye is: the corners darken, the sky deepens, lit
surfaces glow, and the shadow side of a form goes cool instead of grey.

The same pair, from one page load and one pose, is kept in
[screenshots/grade/](screenshots/grade/): [without](screenshots/grade/04-without-postfx.png) and
[with](screenshots/grade/04-with-postfx.png).

## Six defects in the machinery, and what caught each one

This is the part worth reading, because four of the six produced _no error at all_.

1. **The capture tool photographed the wrong thing.** `capture-environment.mjs` and
   `review-landmarks.mjs` both called `gl.render(scene, camera)` and read the canvas. That draws the
   scene directly and walks straight past the composer. Three rounds of "tuning" were measured this
   way; the numbers said the grade was doing nothing, and the honest conclusion would have been to
   delete the pass. The tools now call `window.kanairo.frame()`, which routes through whatever owns
   the frame, and `frameRenderer.ts` exists to make that the only correct way to ask for a picture.
2. **The tone curve was switched off, not moved.** The obvious thing to do when adding a tone mapping
   effect to a chain is to set `renderer.toneMapping = NoToneMapping` so it is not applied twice. Here
   it was never applied once — three's `ToneMappingEffect` reuses the renderer's own curve, and setting
   it to `NoToneMapping` deletes it. Measured on four frames: **mean +13, standard deviation −6,
   saturation −12 points.** That is a textbook "washed out", and it looked like a bold grade choice
   until the numbers were lined up next to the baseline.
3. **`EffectComposer` does not render your scene.** Unlike three's own composer, postprocessing's
   takes no scene and creates no render pass: passes are all you give it. With only an `EffectPass`,
   the chain graded an empty buffer, the canvas being transparent, every screenshot came back
   **white** — and there was no console message of any kind. A `RenderPass` is now added first, with a
   comment saying what happens if it is not.
4. **A merged pass cannot sample the colour the previous effect just made.** Putting the chromatic
   aberration last inside the merged `EffectPass` looked reasonable. But every effect in a merged pass
   shares one `inputBuffer`, which holds the image as it was when the _pass_ started — so the lens term
   read its red and blue channels out of the untonemapped HDR buffer while taking green from the graded
   result. Two variants of the same mistake were photographed before it was understood: mean
   saturation 23.5 % → 49.1 %, and worst-channel deltas of 189 and 220 where the old renderer and the
   chain had differed by under 100. The lens term now gets its own pass.
5. **The library's chromatic aberration leaves the texture.** `ChromaticAberrationEffect` samples
   `uv + offset` with no clamp, so at the outermost texels the coordinate wraps to the opposite edge of
   the frame: **0.4 % of pixels — a strip along the border — took the blue channel of a different
   building**, with deltas up to 142. `LensEffect` in `chain.ts` replaces it, and `postfx.test.ts`
   asserts that both of its samples are clamped.
6. **Mounting a composer silently removes the canvas's antialiasing.** The `antialias` context flag
   only applies to a surface drawn to directly; once the scene is drawn into a render target, it is
   gone. At `medium` (which had `multisampling: 0`) one silhouette edge against the sky differed from
   the old renderer by **206 out of 255**. Multisampling is now 2 at `medium`, 4 at `high`, never 0
   while the chain is mounted, and the same measurement dropped to 76.

## Two defects in the look, which no assertion caught

These are not pipeline faults. Both were _plausible colour grades_ that survived every test in
`postfx.test.ts` and were killed by the numbers attached to a screenshot.

1. **The first curve crushed the shadows.** It applied its full S-curve at every level, and the darkest
   fifth of the frame fell from **20/255 to 0/255** — asphalt as silhouette, with a normal-looking mean
   and a normal-looking standard deviation. The curve's weight is now ramped off the shadow end
   (`0.24 * smoothstep(0.0, 0.16, l)`), and the test named after the failure asserts `p5 > 0`.
2. **The first saturation term was a multiplier, and it turned Uhuru Park into astroturf.** The park is
   one of the four standing angles, and when the graded captures came back the lawn had gone from a
   slightly acid green to a colour that does not occur in Nairobi. Its numbers: **saturation 49.0 %
   ungraded, 61.9 % graded** — a twelve-point jump, against four or five everywhere else. The cause was
   arithmetic, not taste: `1 + 0.17` multiplies whatever is already there, so the lift lands hardest on
   the most saturated surface in the frame, which is exactly where a grade is least needed. Concrete
   wanted colour; grass had all the colour it could hold.

   The term is now a **ceiling**: the same weight, scaled by how much chroma is missing, so a pale wall
   gets most of the lift and a canopy at the ceiling gets almost none. The park measures **54.5 %**
   through the finished chain — still the greenest of the four frames, which is correct, and five points
   instead of twelve. The test for this compares a concrete grey and a grass green by _relative_ gain,
   because absolute chroma is the thing that was misleading: `gives a pale surface colour and leaves a
vivid one alone` in `postfx.test.ts`.

   The general lesson is in the gallery, not here: per-angle statistics are a different instrument from
   whole-frame statistics. The mean of the park frame moved by 4 points while its lawn was burning.

## How this is verified, and how it is not

`src/world/render/postfx.test.ts` holds fourteen tests. The interesting one is how it reads the shader:
its constants are **parsed out of `GRADE_GLSL`** and the same arithmetic is then evaluated in
JavaScript, so the test measures the shader that ships rather than a copy that drifts. (The first
version hand-copied the numbers, and failed within minutes for that reason alone.) It asserts that a
neutral surface gains a tint but not an identity, that shadows cool and highlights warm rather than
the reverse, that the function is monotonic, that no shadow is crushed to zero, that a pale surface is
coloured while a vivid one is left alone, that the lens term clamps its samples, and that bloom precedes
the curve in a chain whose order is the entire design.

Mutating the shader proves the tests are load-bearing, and also found the one place where this style of
test cannot reach. Four mutations, one at a time, against a suite that is otherwise green:

| Mutation                                                   | Fails | Which                                       |
| ---------------------------------------------------------- | ----- | ------------------------------------------- |
| split-tone weight `0.26 → 0.9`                             | 1     | a neutral gains a tint, never an identity   |
| curve weight `0.24 → 1.0` (toe protection off)             | 3     | neutral chroma, shadow crush, pale-vs-vivid |
| saturation ceiling `0.55 → 0.001`                          | 1     | pale-vs-vivid                               |
| `mix(..., colour, sat)` → `mix(..., colour, 1.0 + weight)` | 1     | keeps the ceiling in the shader             |

The last row is the interesting one, and it took two tries to make it fail. A constant mirror reads
numbers out of the source and re-runs the arithmetic in JavaScript, so it catches a value drifting and
is **blind to the shape of the expression**: rewriting the shader to multiply by the raw weight — the
exact regression that scorched the park lawn — left all thirteen tests green, because the thirteen
computing the grade were computing their own copy. The fourteenth test asserts the shape of three lines
instead of a number, and it is the only assertion in the file that will break when someone edits the
formula rather than a constant in it.

None of that is evidence that the picture is good. That is what `compare-grade.mjs` is for, and why it
exists as a tool rather than as a one-off:

```bash
npm install --no-save playwright-core @sparticuz/chromium    # capture tools only; not a product dep
npm run dev &                                     # the dev server, on :5173
node scripts/compare-grade.mjs --output /tmp/g     # graded frame vs canvas frame, same pose
node scripts/compare-grade.mjs --chain off         # the control: must report delta 0.00
node scripts/compare-grade.mjs --colourpath        # composer vs canvas with an identity curve
node scripts/compare-grade.mjs --quality medium    # the medium gate, where MSAA is not free
/tmp/bpyenv/bin/python scripts/geometry/frame-stats.py docs/environment/screenshots/lit \
    --against docs/environment/screenshots/before   # the numbers, from the PNGs that ship
```

The two browser packages are deliberately absent from `package.json` — a shipped game should not carry
a headless Chromium — so the capture tools resolve one at run time and say what to install if there is
none. `CHROMIUM_EXECUTABLE=/path/to/chrome` overrides the search entirely, and in this sandbox the
bundled build also needs `LD_LIBRARY_PATH` pointed at the extracted shared libraries.

`--colourpath` and `--chain off` are the two honesty checks, and they are the rows in the table above:
the first keeps the composer but makes the curve an identity, so the only thing between the frames is
the pipeline's colour handling (**0.38**); the second unmounts the pass, so the only thing between them
is nothing at all (**0.00**). That second number is also the proof that the pass-four geometry
comparison in the gallery still measures geometry — those frames were taken with the pass off.

One observation is recorded rather than resolved. A single run of the medium-quality probe reported six
identical uncaught page errors — `TypeError: Cannot read properties of undefined (reading 'near')` — and
then refused to reproduce: the same sequence (medium quality, `startGame`, teleport, twenty seconds of
frames) came back with zero errors, and the only difference between the two runs is that the first
followed an edit to `chain.ts`, so a fast-refresh re-evaluating `GameCanvas.tsx` mid-frame is the
leading suspect. It is not something the medium path does on its own: the same probe run again, with the
chain mounted at medium, logged nothing. If it returns in a browser
that is not under Vite's hot reload, `src/config/game.ts`'s `CAMERA.near` and `RANGES[quality]` in
`src/vehicles/Vehicles.tsx` are the two reads of a property called `near` in the frame path.

## Not done, on purpose

- **Materials are still Lambert.** The flat, matte surface response is the largest remaining gap: no
  roughness, no metalness, no environment reflection, and therefore nothing that makes marble look
  polished or a car body look lacquered. The fix is a specular and sky-reflection term inside the
  existing shader patch — which already runs at `color_fragment`, and three's Lambert already has the
  names in scope (`vViewPosition` is declared by the shader, `vNormal` by the
  `<normal_pars_fragment>` chunk it includes) — and not a blanket `MeshStandardMaterial` swap, which
  would take the procedural facade with it. It needs a sun direction uniform plumbed out of
  `Environment.tsx`, which does not exist yet.
- **No ambient occlusion.** Contact darkening is faked at the base of each facade by the existing
  patch. A screen-space AO pass needs a depth-normal prepass, which doubles the scene draw — that is
  a quality-tier decision, not a tweak, and it has not been measured here.
- **Paused rendering is not verified in this environment.** Pausing brings up the overlay's blurred
  backdrop, and the headless Chromium used for these captures crashes on it — identically with
  `?postfx=off`, so it is a limitation of the harness rather than of the pass. The chain does request
  one more frame across the switch into the demand loop, so the still picture the player looks at is a
  composed one, but nobody has looked at it in a browser that can show it.
- **Frame cost is not measured here either.** Software rasterisation in this sandbox says nothing
  useful about a real GPU. What is known is the shape of the bill: the scene is still drawn once
  (registering a frame priority hands rendering over to the composer rather than adding a second
  draw), but now into a half-float target with 2–4 MSAA samples, followed by one or two fullscreen
  passes and a resolve. `low` pays none of it, which is what the watchdog is for.
