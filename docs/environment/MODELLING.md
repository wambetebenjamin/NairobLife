# Modelling the landmarks from the reference pack

This is the record of turning [the reference pack](reference/README.md) into runtime
geometry. Everything here is code-built Three.js geometry in `src/world/geometry/`, baked
from OpenStreetMap footprints. There is no Blender step: this repository's art rules
([`skills/blender-nairobi-game-art/SKILL.md`](../../skills/blender-nairobi-game-art/SKILL.md))
make a GLB mandatory only when something consumes one, and nothing does yet, so the code
mesh is the runtime and stays the source of truth.

Nothing in the pack was used as a texture. The photographs were *read* — for massing,
storey counts, colours, roof furniture — and that reading is what is encoded below. Every
licence, source and gap is recorded in [reference/sources.md](reference/sources.md).

## What changed, and which sheet it came from

| Model | Reference sheet | What the photos changed |
|---|---|---|
| `kencom` (new) | [Kencom House sheet](reference/sheets/kencom-house.html) | A horizontal banded slab on a wide low podium, not a generic box: cream and sand bands, dark strip windows, two taller end towers with shouldered parapets, and a thicket of rooftop aerials — the thing that makes it readable against the sky. Palette follows the sheet's colour chips (`#C8B78D`, `#A08A62`, `#383D3A`). The real signage and the oval-headed recesses in the sheet's `windows` note are not modelled: those are textures and decals, and the rule here is no unlicensed photo textures. |
| `hilton` (new) | [Hilton sheet](reference/sheets/hilton.html) | A round drum on a wider podium — the profile the front view shows. The drum keeps one radius from floor 5 to the roof; horizontal banding reads as the ribbon glazing. |
| `teleposta` (new) | [Teleposta sheet](reference/sheets/teleposta.html) | Twin vertical slabs of pale concrete with dark strip windows and a set-back crown, plus the lattice communications mast the street view puts between them. The sheet's ochre (`#C5C2AF`, `#e7c26c` trim) is the banding tone; the blue POSTA signage in the photograph is deliberately not modelled. |
| `icea` (new) | [ICEA sheet](reference/sheets/icea.html) | A grid-framed slab with a recessed top storey and a lighter crown; mullion grid rather than scattered windows. |
| `anniversaryTowers` (new) | [Anniversary Towers sheet](reference/sheets/anniversary.html) | Two tall slabs with a lower link between them, vertical piers over tinted blue-green glass, and a service crown — the trio silhouette in the sheet's own photograph is what makes the building recognisable from the park. |
| `archives` (rewritten) | [Archives sheet](reference/sheets/archives.html) | Replaced a blank box with the features the sheet's verified front view and its `windows` note describe: a nine-bay ground arcade with deep reveals, a six-column portico with steps and a dark doorway, a string course between two storeys, quoined corners, a parapet cornice, and rooftop plant with a flagpole. Two storeys, not one: OSM's 7.6 m reads as a floor height, and the building is clearly two storeys in the photographs. |
| `kicc` (unchanged) | [KICC tower sheet](reference/sheets/kicc-tower.html) | The bake already gives the shaft, saucer, rim and spire. Left alone deliberately — see "Not modelled" below. |

Two supporting pieces make the models sit on their plots instead of inside their bounding
boxes: `frameOf()` finds the shortest axes of the mapped outline, and `orient()` turns the
model onto them. That matters downtown, where blocks are wedges: the Archives plot is
63.8 × 35.9 m on a 62° bearing, and Kencom is 100.4 × 48.3 m on 153.6°. Without a frame,
a long building on a wedge plot pokes through its neighbours.

## Rules these models follow

- **Footprints and positions are not edited for art.** OSM ways stay where the bake put
  them; `scripts/osm/bake.ts` output is unchanged by this work (`npm run osm:bake`
  reproduces `data/zones/nairobi-cbd.json` byte for byte).
- **No overshoot.** Every model is checked against its own outline: no vertex may sit
  outside the plot beyond a rounding margin, so a landmark can never grow into a road or a
  neighbouring building. `overflow` must stay negative in both axes.
- **Grounded.** `minY >= -0.01`: nothing floats, nothing sinks through the pavement the
  player walks on.
- **Height is a floor, not a ceiling** — but only where the reference says so. The Archives
  is a documented two-storey building whose OSM tag is a single floor height, so the model
  is 13.1 m against `plot.height` 7.6 m. KICC's 105 m, Times' 140 m and Teleposta's 120 m
  are bake-derived *and* match the sheets, so they were not pushed further.
- **Gameplay, controls, UI, traffic, roads and the map layout were not touched.** The only
  non-geometry change in this pass is the rain fix below.
- **No logos, no signage, no number plates, no photo textures.** The Kencom's real
  signage and the stage's matatu colours remain *not modelled*; the sheet says so and this
  file says so.

## Not modelled, on purpose

- **Lonrho House.** Its OSM named way `1413942096` is a sliver about 2 m across. Any shape
  built on it would be invention; the sheet keeps it as a search target.
- **A KICC mast above 105 m.** Rooftop photographs exist but are rights-unverified links,
  and a taller crown changes the baked collision stack that `src/world/zone/zone.test.ts`
  asserts. Not worth an unverified claim.
- **The Archives' museum interior, its sign, and the Kencom stage itself** (matatus,
  touts, queue lines, stage furniture): these are behaviour and props, not this building
  pass, and the stage is a POI — it must not be turned into a footprint.

## One gameplay bug found while capturing

The reference baselines are supposed to be dry-weather captures with `weather: 'off'`, and
the first ones still showed rain streaks. `Environment.tsx` kept its weather in one
mutable object that the frame loop writes into, and passed it to `<Rain>` as a prop — so
React re-rendered only when something *else* changed, and the rain kept drawing whatever
the last render had seen. Forced-off weather never reached the field.

The fix mirrors the intensity into React state in 0.02 steps, rounded up so a drizzle is
never reported as dry, and the `Rain` component now takes that value. `Rain.test.ts`
asserts the stepping rule; the same captures taken after the fix are dry.

## Screenshots

The four angles are the pack's standing camera rig (`scripts/capture-environment.mjs`),
960 × 540, 12:00, high quality, clear haze, weather off, muted, HUD hidden, third person.

| Angle | Before | After |
|---|---|---|
| KICC / Harambee Avenue | [01](screenshots/before/01-kicc-harambee.png) | [01](screenshots/after/01-kicc-harambee.png) |
| Kencom Stage | [02](screenshots/before/02-kencom-stage.png) | [02](screenshots/after/02-kencom-stage.png) |
| Uhuru Park skyline | [03](screenshots/before/03-uhuru-park-skyline.png) | [03](screenshots/after/03-uhuru-park-skyline.png) |
| Moi Avenue / Archives | [04](screenshots/before/04-moi-avenue-archives.png) | [04](screenshots/after/04-moi-avenue-archives.png) |

Side-by-side page: [screenshots/index.html](screenshots/index.html), with the difference
per angle measured pixel for pixel (same rig, same seed, so the numbers mean what they say):

| Angle | Pixels changed | Mean per-channel error |
|---|---|---|
| 01 KICC / Harambee Avenue | 0.1 % | 0.04 |
| 02 Kencom Stage | 40.0 % | 21.22 |
| 03 Uhuru Park skyline | 2.7 % | 1.22 |
| 04 Moi Avenue / Archives | 44.1 % | 22.46 |

The two angles where the old geometry was a plain box changed the most. KICC moved by
0.1 % because the tower, saucer and podium already came out of the bake — the only
difference at this angle is the weather fix and a shade of sky. Uhuru Park moved 2.7 % for
the same reason: none of the five new models is in that view, and its trees are still
faceted canopies over flat ground. That is the next pass, not this one.

## Verify

```sh
npx vitest run src/world/geometry/landmarks.test.ts   # 75 model tests
npx vitest run src/world/environment                  # rain stepping
npm run osm:bake && git diff --stat data/             # must be empty
npm run check
```
