# Modelling the landmarks from the reference pack

This is the record of turning [the reference pack](reference/README.md) into runtime
geometry. Everything here is code-built Three.js geometry in `src/world/geometry/`, placed
from OpenStreetMap footprints. There is no Blender step: this repository's art rules
([`skills/blender-nairobi-game-art/SKILL.md`](../../skills/blender-nairobi-game-art/SKILL.md))
make a GLB mandatory only when something consumes one, and nothing does yet, so the code
mesh is the runtime and stays the source of truth.

Nothing in the pack was used as a texture. The photographs were *read* — for massing,
storey counts, colours, roof furniture — and that reading is what is encoded below. Every
licence, source and gap is recorded in [reference/sources.md](reference/sources.md).

The work ran in three passes, and the second and third exist because the first was wrong:

1. **Pass one — massing.** The landmarks were fitted to their outlines and given the right
   palette and storey count. Review verdict: *"the design still does not follow the real
   world picture."* It was a tidier version of the boxes it replaced.
2. **Pass two — relief.** Each model was rebuilt around the features the photographs
   actually show, as geometry that catches light: piers, recesses, cornices, colonnades,
   hoods, plant.
3. **Pass three — looking at the result.** Every model was rendered and inspected, and four
   defects that passed their tests were found and fixed. That pass is why
   [screenshots/review](screenshots/review/) exists.

## What changed, and which sheet it came from

| Model | Reference sheet | What the photos changed |
|---|---|---|
| `kencom` (new) | [Kencom House sheet](reference/sheets/kencom-house.html) | A banded slab on a wide plinth, with the window rhythm the street view shows: eleven piers a storey, a spandrel band at every floor line, paired lights under a rounded head, a shadow line at each sill. The plinth carries the shopfronts and a projecting canopy band; the end pavilions rise past the parapet with their own cornice and mast, and the roof is cluttered with aerials, vents and a water tank — the silhouette that makes the building readable. |
| `hilton` (new) | [Hilton sheet](reference/sheets/hilton.html) | Not the extruded drum the first pass built. A chamfered drum whose floors turn with the sun, a glazed band at every floor plate behind fins that overhang it, an octagonal shaft carrying the roof plant, a chamfered lower block, a porte-cochère on octagonal columns with a top light, and a pale podium with a punched grid in front. The palette was then lightened to `#e9e0c8` so it reads as the cream-and-graphite building in the photograph, and not as a second KICC. |
| `teleposta` (new) | [Teleposta sheet](reference/sheets/teleposta.html) | Twin vertical slabs of pale concrete with dark strip windows, a set-back crown and the lattice communications mast between them. The sheet's ochre is the banding tone; the blue POSTA signage in the photograph is deliberately not modelled. |
| `icea` (new) | [ICEA sheet](reference/sheets/icea.html) | A grid-framed slab with a recessed top storey and a lighter crown; mullion grid rather than scattered windows. |
| `anniversaryTowers` (new) | [Anniversary Towers sheet](reference/sheets/anniversary.html) | Two tall slabs with a lower link, vertical piers over tinted blue-green glass, and a service crown — the trio silhouette in the sheet's own photograph is what makes the building recognisable from the park. |
| `archives` (rewritten twice) | [Archives sheet](reference/sheets/archives.html) | The nine-bay arcade of the first pass was wrong and is gone. What the verified front view shows is a two-storey symmetrical block: a six-column red-brown portico on a plinth with steps up from the pavement, a plain entablature, a continuous twelve-bay band of rectangular windows with cream surrounds above a deep cornice with the ochre line, pilastered end bays with tall windows and small iron balconies, a plain attic and a mast. That is what is built — and it is built on **both** long elevations, turned so the colonnade stands on the frontage the game drops the player on. |
| `kicc` (unchanged) | [KICC tower sheet](reference/sheets/kicc-tower.html) | The bake already gives the shaft, saucer, rim and spire. Left alone deliberately — see "Not modelled" below. |

## The relief toolkit

The models share one small vocabulary in `src/world/geometry/landmarks.ts`, because a facade
is not a texture: it is the same four operations repeated.

- `onFace(face, along, y, out)` / `across(face, …)` place a box **on** a named elevation, so
  a model is drawn once and works on any face. Getting this wrong is not subtle: the front
  of one building and the back of another share a plane. The helpers exist so that mistake
  cannot be made by arithmetic.
- `facadeGrid()` builds piers, spandrel bands, recessed panes, sills and rounded heads along
  an elevation. A band is centred on its floor line, so the lowest one is clamped clear of
  the pavement — on a plot whose mapped height is a placeholder, an unclamped band sinks
  below ground and the model floats once collision is built from it.
- `column()` turns a profile with a base, a tapered shaft and a capital; `railing()` runs a
  balustrade; `quoins()` stack alternate corner blocks; `rooftopPlant()` scatters the
  servicing that makes a roof read as a roof.
- Everything is painted per-face with `face.elevation`, so the test can count vertices by
  colour *and* by side and prove which elevation carries the colonnade.

## Rules these models follow

- **Footprints and positions are not edited for art.** OSM ways stay where the bake put
  them; `npm run osm:bake` reproduces `data/zones/nairobi-cbd.json` byte for byte, and this
  pass did not touch it — no `scripts/osm/*.ts` change survived review.
- **Relief does not get to leave the plot.** Bounds are measured against `frameOf()`, never
  against `plot.radius`, which is the circumradius of a wedge and can be a third bigger than
  the short side. Two pass-two models overflowed on their first render for exactly that
  reason (Kencom's shoulder reached 56.3 against a 50.25 half-length; the Hilton canopy
  reached 33.9 against 28.65) and were pulled back in.
- **A lathe profile may touch the axis only at its last point.** A zero-radius ring in the
  middle is a cone tip: it collapses the bands either side of it and the drum comes out
  hollow-looking.
- **Grounded.** `minY >= -0.01`: nothing floats, nothing sinks through the pavement.
- **Height is a floor, not a ceiling** — but only where the reference says so. The Archives
  is a documented two-storey building whose OSM tag is a single floor height, so the model
  stands above `plot.height` 7.6 m. KICC's 105 m, Times' 140 m and Teleposta's 120 m are
  bake-derived *and* match the sheets, so they were not pushed further.
- **Gameplay, controls, UI, traffic, roads and the map layout were not touched.** The only
  non-geometry change in this work is the rain fix below.
- **No logos, no signage, no number plates, no photo textures.** The Kencom's real signage
  and the stage's matatu colours remain *not modelled*.
- **Budget.** The six models rebuilt in this pass are 11,389 triangles between them on their
  real plots — Kencom 4,528, Archives 2,368, Anniversary Towers 1,560, Teleposta 1,204, ICEA
  984, Hilton 745. Every detail in this pass is a cuboid: eight vertices, twelve triangles,
  one colour, so the relief costs geometry rather than draw calls or textures.
- **Height stays where the reference puts it.** Kencom tops out at 50 m against a mapped
  38.2 m because the end pavilions and their aerials are part of the silhouette; the Archives
  reaches 15.5 m against a mapped 7.6 m because that tag is one floor, not the building. The
  rest land within a mast's length of their mapped height.

## Reviewing the models by looking at them

Pass three rendered each rebuilt landmark from the elevation its reference sheet documents —
[`scripts/review-landmarks.mjs`](../../scripts/review-landmarks.mjs), eight frames in
[screenshots/review/](screenshots/review/) — and the frames were looked at. That found four
defects that **seventy-six passing unit tests had not found**:

| Defect found by looking | Why the tests missed it | Fix |
|---|---|---|
| Kencom's window heads drew as small tabs sticking *out* of the wall. | The test counted recess colours, not where their corners were. | The chamfers now sit inside the opening, painted frame colour, at the cell's own depth instead of the band's. |
| Kencom's plinth read as one dark band taller than a shopfront. | Nothing asserted on the podium's proportions. | Shopfronts are now `2.5 m` high under a lintel, drawn on the plinth's face — they had been drawn on the slab's face and buried inside the plinth box. |
| The Hilton drum was the same tan as KICC and read as a second KICC. | The palette test only checked that the colours were distinct *in the list*. | Lightened to `#e9e0c8`/`#f7f1de` with `#2f4148` glazing, and given the fins, turning floor plates and porte-cochère that KICC does not have. |
| The Archives colonnade faced the elevation the player is *not* dropped on, and the long elevation the player walks up was a blank cream wall. | The old test asserted the portico projected further than the wings — true whichever way round it was. | Re-anchored to local −z (the Moi Avenue teleport sits east of the block), and the twelve-bay band, ground windows, end bays, quoins and balconies are now built on both elevations. A new test counts maroon column vertices per side and requires four to one. |

The lesson is written into the tests, not just here: a test that passes on a model nobody
has looked at is a test of arithmetic.

## Not modelled, on purpose

- **Lonrho House.** Its OSM named way `1413942096` is a sliver about 2 m across. Any shape
  built on it would be invention; the sheet keeps it as a search target.
- **A KICC mast above 105 m.** Rooftop photographs exist but are rights-unverified links,
  and a taller crown changes the baked collision stack that `src/world/zone/zone.test.ts`
  asserts. Not worth an unverified claim.
- **The Archives' museum interior, its sign, and the Kencom stage itself** (matatus, touts,
  queue lines, stage furniture): these are behaviour and props, not this building pass, and
  the stage is a POI — it must not be turned into a footprint.
- **The Hilton's and Kencom's real window counts.** The sheets record the rhythm and the
  palette; where a photograph was not verified, the model states the pattern, not a number
  it cannot cite.
- **Ground-floor retail detail** (awnings, signage bands, pavement goods). Props, not mass.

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

Side-by-side page: [screenshots/index.html](screenshots/index.html), with the difference per
angle measured pixel for pixel (same rig, same seed, same weather, so the numbers mean what
they say):

| Angle | Pixels changed | Mean per-channel error |
|---|---|---|
| 01 KICC / Harambee Avenue | 0.2 % | 0.05 |
| 02 Kencom Stage | 45.4 % | 24.91 |
| 03 Uhuru Park skyline | 1.7 % | 1.01 |
| 04 Moi Avenue / Archives | 50.6 % | 27.47 |

Kencom and the Archives changed most because both were plain boxes at those angles: the
Archives angle is the one the baseline recorded as a blank wall, and it is now the elevation
with the colonnade on it. The two low numbers are the controls and should stay low — KICC's
tower, saucer and podium already came out of the bake, and no landmark rebuilt in this pass
is in the Uhuru Park frame. Whatever does move in those two is traffic, which is not frozen
between captures, so a fraction of a percent there is cars, not geometry. The park's own
trees are still faceted canopies over flat ground; that is the next pass, not this one.

## Verify

```sh
npx vitest run src/world/geometry/landmarks.test.ts   # 76 model tests
npx vitest run src/world/environment                  # rain stepping
npm run osm:bake && git diff --stat data/             # must be empty
npm run check                                         # typecheck, lint, 459 tests, build

# the four standing angles, then the eight design-review frames
node scripts/capture-environment.mjs --output docs/environment/screenshots/after
npm run dev -- --host 0.0.0.0 --port 5173 &
node scripts/review-landmarks.mjs --output docs/environment/screenshots/review
```

Then look at them: [screenshots/index.html](screenshots/index.html) and
`screenshots/review/` are the evidence, not the test count.
