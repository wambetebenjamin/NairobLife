# Nairobi environment: after screenshots

Open the [visual gallery](index.html), or the [before and after page](../index.html) that pairs
these with the baseline.

These are the same four camera angles as [before/](../before/), captured after the landmark
modelling pass recorded in [../../MODELLING.md](../../MODELLING.md). All four are 960 × 540 PNGs,
taken in Chromium against the live Vite game: 12:00, high quality, clear haze, weather off, muted,
HUD hidden, third person, player grounded and stationary (speed 0). Poses and settings are in
[manifest.json](manifest.json); [browser-errors.json](browser-errors.json) is `[]`.

| Angle                  | Screenshot                                               | What changed                                                                                                                                                                                                                                                                                          | Pixels changed |
| ---------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| KICC / Harambee Avenue | [01-kicc-harambee.png](01-kicc-harambee.png)             | Nothing geometric: this tower was already baked from OSM. Only the rain fix (see below) shows, as a dry sky.                                                                                                                                                                                          | 0.1 %          |
| Kencom Stage           | [02-kencom-stage.png](02-kencom-stage.png)               | New `kencom`: piered grid, paired lights under rounded heads, shopfront plinth under a canopy band, end pavilions and roof plant. New `hilton`: a banded drum on columns with a porte-cochère.                                                                                                        | 43.3 %         |
| Uhuru Park skyline     | [03-uhuru-park-skyline.png](03-uhuru-park-skyline.png)   | Anniversary Towers is in this skyline, now with the mullion pitch its reference photograph measures. Moving traffic accounts for much of the rest; faceted trees and flat park ground are still open work.                                                                                            | 17.3 %         |
| Moi Avenue / Archives  | [04-moi-avenue-archives.png](04-moi-avenue-archives.png) | Rewritten `archives`: six-column red-brown portico on a plinth with steps, entablature, twelve-bay window band over a deep ochre-lined cornice, pilastered end bays with iron balconies, plain attic and mast — built on both long elevations, colonnade turned to the frontage this angle stands on. | 30.9 %         |

Pixel counts are `ImageChops.difference` against the matching baseline PNG at identical size and
framing, so they measure geometry rather than camera movement — but the city is simulated, so the
figures are evidence of change rather than a fixed score. Traffic, pedestrians and the arrival
pose move a re-run of the same build by several points; 01 is the control and it stays near zero.

## The rain, and why the baseline had it

The baseline manifest already recorded `weather: 'off'`, yet the captures showed rain streaks.
`Environment.tsx` kept its weather in one mutable object the frame loop writes into and passed
`weather.intensity` to `<Rain>` as a prop, so the value the component drew was whatever the last
React render had happened to see. Forced-off weather never reached the field. The environment now
mirrors the intensity into state in 0.02 steps, rounded up so a drizzle is never reported as dry.
`src/world/environment/Rain.test.ts` asserts that stepping rule; these four captures are the visual
proof that it works.

## Reproduce

```sh
npm run dev -- --host 0.0.0.0
node scripts/capture-environment.mjs --output docs/environment/screenshots/after
# one angle at a time:
node scripts/capture-environment.mjs --output docs/environment/screenshots/after --angle archives
```

The sandbox used a temporary Chromium and its libraries at `/tmp/chromium-libs`:
`LD_LIBRARY_PATH=/tmp/chromium-libs/lib:/tmp/chromium-libs node scripts/capture-environment.mjs --output docs/environment/screenshots/after`.
The browser restarts per angle, and the script waits for physics to consume the teleport before
overriding the capture camera.

## Unchanged, on purpose

`data/zones/nairobi-cbd.json` is byte-identical to the committed bake (`npm run osm:bake` reproduces
it), so no footprint, position, road, rail, tree, POI or height tag moved. Controls, UI, traffic,
spawn points, quests and map layout are untouched.

## Still open after this pass

- Uhuru Park itself: faceted tree canopies, flat park ground, no jacaranda read at street level.
- Kencom's real signage and oval-headed window recesses; the stage's matatus and shelter (props and
  behaviour, not this building pass).
- Lonrho House: not modelled. Its OSM named way `1413942096` is a sliver about 2 m across, so any
  shape would be invention. See [the sheet](../../reference/sheets/lonrho.html).
- A mast above KICC's 105 m: rooftop photographs are rights-unverified links only, and a taller crown
  would change the baked collision stack that `src/world/zone/zone.test.ts` asserts.
- City Hall, Parliament and Bruce House heights disagree inside the OSM data itself, and the Hilton's
  mapped 14.4 m contradicts its published floor count. Positions and outlines were kept; the Hilton
  model is built at the reference height of ~62 m from the same mapped outline.

This set predates the post chain in [../../RENDERING.md](../../RENDERING.md), and that is the right
thing for it to do: the chain changes the colour of every pixel in the frame, so a before/after diff
taken with it mounted would measure a colour pipeline instead of six buildings. Unmounting the pass
(`?postfx=off`) reproduces this look exactly — measured at a mean delta of 0.00 out of 255 — so these
numbers stay valid as the geometry record. The graded angles are in [`../lit/`](../lit/), and the
same-frame A/B is in [`../grade/`](../grade/).
