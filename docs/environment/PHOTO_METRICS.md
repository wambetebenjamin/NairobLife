# Measuring the references instead of eyeballing them

The modelling record says the quiet part out loud: [MODELLING.md](MODELLING.md) admits the first
pass read the photographs for **colour** and then guessed at everything structural. The guess
produced a nine-bay arcade on the Kenya National Archives that no photograph in this repository
supports, and a facade on Anniversary Towers with eight piers where the building has a mullion
behind every one of them.

So this folder holds measurements. [`../../scripts/geometry/measure-references.py`](../../scripts/geometry/measure-references.py)
turns each reference photograph into a bay count, and the JSON it writes is the thing the models
are graded against.

## How a photograph becomes a number

1. Slide a horizontal band (8.5 % of the frame height) down the image from 12 % to 86 %, ignoring
   sky and road.
2. Inside each band, take the mean luminance per image **column**, lightly blurred to kill JPEG
   noise, with its linear trend removed — an oblique facade brightens toward one end and that is
   lighting, not rhythm.
3. FFT the column profile and look only at 5–28 cycles across the measured width, which is the
   range a CBD facade can plausibly have.
4. **Whiten the spectrum against its own 1/f trend.** This is the step that matters. The strongest
   low frequencies in any elevation are its big masses — the portico, the end pavilions, the shadow
   side — a 2- or 3-cycle signal that swamps the window rhythm. Divide that trend out and what
   remains measures repetition.
5. The band whose whitened peak is highest wins. The peak is reportable when it stands 2× above
   the rest of that band's spectrum; below that the script prints "band too weak to grade the
   model on" rather than a number it cannot defend.
6. A model **matches** when its column count is the peak, is within one of it (a photo cannot
   always choose between 12 and 13), or appears among the band's three strongest rhythms.

Comparison is against *lights*, not bays, because that is what a photograph resolves. Kencom is
twelve bays of paired lights, so its pitch is 24.

## What the numbers say

From [reference/metrics/metrics.json](reference/metrics/metrics.json), against the geometry
currently in `src/world/geometry/landmarks.ts`:

| Model | Photograph | Modelled columns | Measured pitch | Peak power | Verdict |
|---|---|---|---|---|---|
| `archives` | `archives-front.jpg` | 12 | 13 (12 second) | 4.20 | **matches** — the invented nine-bay arcade would not have survived this |
| `kencom` | `kencom-house.jpg` | 24 (12 bays × 2) | 23 (24 third) | 2.48 | **matches** |
| `teleposta` | `teleposta.jpg` | 5 per slab | 5 | 2.15 | **matches** |
| `anniversary` | `anniversary.jpg` | 24 (3 lights × 4 piers × 2 towers) | 24 | 4.09 | **matches, after being wrong** — the model drew 8 piers; this measurement is what added the mullions |
| `hilton` | *(none in the pack)* | drum of floor bands | — | — | **not measurable: no downloaded photograph, only a linked source** |
| `icea` | *(none in the pack)* | 9 | — | — | **not measurable: no downloaded photograph, only a linked source** |

The `modelled columns` figures are not retyped by hand. They come from `FACADE_PITCH` in
`src/world/geometry/landmarks.ts`, which is the same table the models read their bay counts
from, and a test binds the two together — change a facade without re-measuring the reference and
`landmarks.test.ts` fails.

Two honest conclusions from that table:

- **The measurement caught a real error and confirmed three designs.** Anniversary Towers was
  coarser than its own reference until this pass fixed it. Kencom's paired lights, the Archives'
  twelve-bay band and Teleposta's five strip bays are now backed by pixels rather than by my
  reading of them.
- **Two of the six cannot be graded at all.** The pack holds a *sheet* for the Hilton and for
  ICEA but no licensed image of either — 61 sheets, 192 view targets, 37 downloaded photographs.
  Those two models therefore carry no claim of photographic verification, and the metrics table
  says "no photograph in the pack to measure" rather than inventing a number. That is the gap
  [reference/sources.md](reference/sources.md) records; a search target is not a source.

## The geometry toolchain, and the engine question

The question asked was whether an engine could simply be installed. What the sandbox allows,
tested rather than assumed:

| | Installs | Imports | Use here |
|---|---|---|---|
| `numpy`, `scipy`, `pillow` | yes | yes | the measurement above |
| `trimesh`, `manifold3d`, `pygltflib` | yes | yes | **real solids: booleans, arches, watertight meshes, GLB export** |
| `bpy` (Blender as a module) | yes (5.0.1) | **no** | `ImportError: libXrender.so.1` — absent from the image, unfetchable (outbound is github/npm/PyPI only), and there is no root for `apt` |
| Unity / Godot / Unreal | no | — | not packages; and the runtime here is the Three.js + Rapier browser game in `src/`, whose controls, traffic, physics and tests a second engine could not drive |

So no engine is missing. The project already has a renderer, a physics solver and a capture rig;
what it lacked was a solid modeller, and [`../../scripts/geometry/csg-probe.py`](../../scripts/geometry/csg-probe.py)
proves one is available right now:

```text
boolean: 212 triangles, 108 vertices, watertight=True, euler=2, volume=131.05
glb: 5936 bytes -> reloaded 212 triangles, uv=True, extents=[20.0, 8.0, 1.0]
PASS: authored solid + GLB round-trip, no Blender and no engine involved
```

Nine arched openings cut out of a wall, watertight, with UVs, exported to GLB — the shapes the
cuboid DSL can only imitate. What remains is a decision about where to spend it: the game's
runtime builds geometry from `src/world/geometry/`, and the art rules make a GLB mandatory only
when something consumes one, so an authored asset has to earn its load cost.

## Reproduce

```sh
sh scripts/geometry/setup-toolchain.sh /tmp/geometry-venv
/tmp/geometry-venv/bin/python scripts/geometry/measure-references.py     # writes reference/metrics/
/tmp/geometry-venv/bin/python scripts/geometry/csg-probe.py --out /tmp/facade.glb
```

Changing a facade's column count should re-run the measurement, and the numbers committed here
are what it has to agree with.
