# The four standing angles, through the post chain

Same rig as [`../after/`](../after/) — 960 × 540, 12:00, high quality, clear haze, weather off, muted,
HUD hidden, third person, player grounded — with one difference: the capture goes through
`window.kanairo.frame()`, so the frame contains the post-processing pass described in
[../../RENDERING.md](../../RENDERING.md).

Box-filtered statistics (`scripts/geometry/frame-stats.py`), with the un-graded `../after/` numbers for
comparison:

| Angle                     | mean  | spread | saturation | un-graded             | vs `../before/`       |
| ------------------------- | ----- | ------ | ---------- | --------------------- | --------------------- |
| 01 KICC / Harambee Avenue | 109.3 | 47.4   | 34.2 %     | 114.0 / 48.5 / 30.4 % | 27.0 % moved, Δ 8.13  |
| 02 Kencom Stage           | 125.0 | 43.2   | 33.3 %     | 130.0 / 43.6 / 29.3 % | 72.2 % moved, Δ 35.31 |
| 03 Uhuru Park skyline     | 134.9 | 45.9   | 54.5 %     | 139.5 / 49.8 / 49.0 % | 77.2 % moved, Δ 15.31 |
| 04 Moi Avenue / Archives  | 99.3  | 50.0   | 31.3 %     | 106.4 / 51.4 / 26.7 % | 65.5 % moved, Δ 33.48 |

Every angle comes out 3.5–5.5 points more saturated and 4–8 points darker than the un-graded column,
which is the grade doing what it is meant to do. Park is the widest spread and the highest saturation in
either column because it is the only angle that is mostly grass and sky; an earlier tune turned that
frame into astroturf, and the entry on it in [../../RENDERING.md](../../RENDERING.md) is why the
saturation term is a ceiling.

**Do not read these as a better geometry score.** Against [`../before/`](../before/) these frames differ
in 27–77 % of pixels, which is a colour pipeline touching every pixel in the frame, not six buildings
changing shape. The geometry evidence is `../after/` measured against `../before/` — 0.1 % moved at
angle 01, which is what a control should look like — captured with `?postfx=off` for exactly this
reason. The chain's own evidence is a same-frame pair,
[`../grade/04-without-postfx.png`](../grade/04-without-postfx.png) and
[`../grade/04-with-postfx.png`](../grade/04-with-postfx.png): one page load, nothing simulated between
them, mean delta 5.9 out of 255.

Traffic, pedestrians and the camera's arrival pose are simulated and not frozen, so per-angle figures
move between runs of an identical build. `browser-errors.json` recorded no errors.
