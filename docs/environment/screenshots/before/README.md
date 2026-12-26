# Nairobi environment: before screenshots

Open the [visual gallery](index.html) for the four captures side by side.

These are captures of the existing game, before any landmark or environment art was changed. All four are 960 × 540 PNGs, taken in Chromium with the live Vite game: 12:00, high quality, clear haze, weather off, muted, HUD hidden. The camera is third person; the player is grounded and stationary. The captures contain no added reference-photo overlays. The full pose and settings are recorded in [manifest.json](manifest.json); browser errors are recorded in [browser-errors.json](browser-errors.json) (empty for the latest captures).

| Angle | Screenshot | What is visibly wrong / what to preserve |
|---|---|---|
| KICC / Harambee Avenue | [01-kicc-harambee.png](01-kicc-harambee.png) | The tower’s recognizable overall silhouette exists, but the facade is repetitive, with generic windows and little material/roof detail; the road and sidewalk are flat and visually uniform. Preserve the tower position and OSM complex footprint. |
| Kencom Stage | [02-kencom-stage.png](02-kencom-stage.png) | Oversized generic cream/blue facades, simplified ground-floor shops and generic vehicles; the actual Kencom facade and the stage character are not recognizable. The KICC capture separately shows the blocky matatu clearly. Preserve the existing stage position, road geometry and traffic behavior. |
| Uhuru Park skyline | [03-uhuru-park-skyline.png](03-uhuru-park-skyline.png) | The skyline is visible, but nearby trees are faceted blobs and the ground is flat. The final baseline angle removes a giant brown foreground occluder from an earlier capture. Preserve mapped tree positions and skyline alignment. |
| Moi Avenue / Archives | [04-moi-avenue-archives.png](04-moi-avenue-archives.png) | The named Archives footprint is visible as a large blank brown/grey facade beside generic glass architecture; there is no recognizable entrance, portico, column rhythm, or material detail. The camera now looks west toward the footprint, not southwest past it. Preserve the OSM building position and footprint. |

## Reproduce

From the repository root, run Vite with `npm run dev -- --host 0.0.0.0`. Then, with Playwright and a Chromium executable installed (`npm install --no-save playwright-core @sparticuz/chromium` if needed), run:

```sh
node scripts/capture-environment.mjs
# Or capture just one angle:
node scripts/capture-environment.mjs --angle archives
```

The script also accepts `--url`, `--output`, `--width` and `--height`. The sandbox used a temporary Chromium installation and the libraries at `/tmp/chromium-libs`; its equivalent command was `LD_LIBRARY_PATH=/tmp/chromium-libs/lib:/tmp/chromium-libs node scripts/capture-environment.mjs --angle archives`. The browser is restarted per angle to avoid Chromium/SwiftShader frame-queue buildup after teleports. The script waits for physics to consume teleport before overriding the capture camera; `runtimeCamera` is recorded for every angle, and the Archives camera yaw is `1.65`. The player’s idle yaw is independently recorded as `1.5707963267948966` and is not the camera heading.

## Geometry / data to retain

- Live CBD origin: `-1.28862, 36.82316` (KICC); 1 world unit = 1 metre, `+X` east and `+Z` south. `data/zones/nairobi-cbd.json` is the source of existing building/road/tree footprints; do not move them for a camera shot.
- Archives: OSM way `78308386`; footprint ranges approximately x `283.9–337.0`, z `-439.6 to -382.2`, height `7.6 m`. The existing teleport resolves to approximately `(351.6812, 0.0201, -409.1269)`, east of the footprint. The new capture yaw points west toward it.
- KICC: named tower `105 m`; separate podium/amphitheatre geometry exists. Times Tower `140 m`; Kencom `38.2 m`; Parliament main block `13 m`, clock `40 m`; Teleposta `120 m`; Bruce `48.4 m`; ICEA `58.6 m`; Anniversary `80 m`. These are OSM values, not independently verified physical dimensions.
- Hilton’s OSM named height `14.4 m` conflicts with published floor counts; Lonrho’s named `80 m` footprint is suspiciously tiny; City Hall components have different heights (`51.8`, `58.6`, `45`, `51.8 m`). Validate these discrepancies before replacing geometry; keep OSM positions/footprints.

See [the reference pack](../../reference/README.md) for cited photo targets and explicitly marked gaps. No models or post-change screenshots are represented as completed by this baseline: it was published before any geometry changed.

The follow-up pass is captured in [../after/](../after/README.md) and paired with these four frames on [the before and after page](../index.html). The blank Archives wall described above is the state this baseline documented; it is no longer what the game draws. The rain streaks visible in these captures were a bug, not the weather setting — see [../../MODELLING.md](../../MODELLING.md).
