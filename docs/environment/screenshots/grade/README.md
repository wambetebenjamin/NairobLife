# One frame, chain off and on

`04-without-postfx.png` and `04-with-postfx.png` are **the same render of the same frame**: one page
load, one pose, no teleport and no simulated step between the two reads of the canvas. Nothing but the
post chain distinguishes them, which is what the rest of this folder cannot promise — every other set
here is captured after a teleport, so traffic and pedestrians move.

Produced by:

```sh
npm install --no-save playwright-core @sparticuz/chromium      # capture tools only
npm run dev -- --host 0.0.0.0 --port 5173 &
node scripts/compare-grade.mjs --output docs/environment/screenshots/grade   # high quality
```

Measured (box-filtered, `scripts/geometry/frame-stats.py`):

|           | mean | spread | saturation | darkest fifth |
| --------- | ---- | ------ | ---------- | ------------- |
| chain off | 98.5 | 47.4   | 20.5 %     | 21            |
| chain on  | 94.9 | 47.6   | 22.8 %     | 20            |

Mean per-channel delta **5.9 / 255**, with 18.4 % of pixels moving by more than 8 and the largest
single-pixel delta at 28 — on a bright edge against the sky, where a sub-pixel lens term has to move
something. That is the whole bill: 3.6 points darker, 2.3 points more saturated, spread unchanged.

`p5` holding at 20–21 is the point. An earlier tune crushed it to 0 — asphalt as silhouette, with a
normal-looking mean — and that frame is the reason there is a test named after it
(`src/world/render/postfx.test.ts`). The saturation lift is deliberately a ceiling rather than a
multiplier for the same kind of reason: see the Uhuru Park entry in
[../../RENDERING.md](../../RENDERING.md).

The two other pairs worth knowing about, both recorded in [../../RENDERING.md](../../RENDERING.md):
with `?postfx=off` the same two reads of one frame measure **0.00** (unmounting the pass returns the old
renderer exactly), and with `?postfx=linear --colourpath` — composer intact, curve made an identity,
the renderer's own tone mapping stripped from the canvas read — they measure **0.38** (the buffers and
the linear→sRGB encode agree with the canvas). Everything the chain does beyond those two numbers is the
grade, on purpose.
