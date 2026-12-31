# Map data

How the city gets from OpenStreetMap into the game, how to change it, and what the
current map gets wrong.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the
[Open Database License](https://opendatacommons.org/licenses/odbl/). The game shows this
credit on the menu and in the HUD. Keep it there: the licence requires it.

## The pipeline

```
npm run osm:fetch    OpenStreetMap ─▶ data/osm/<zone>.osm.json.gz     (raw, as downloaded)
npm run osm:bake     raw extract   ─▶ data/zones/<zone>.json          (what the game loads)
npm run osm:preview  baked zone    ─▶ data/zones/<zone>.preview.svg   (a flat map to check by eye)
```

Both data files are committed. You only run the pipeline when you want to change the map.

### Fetch (`scripts/osm/fetch.ts`)

Sends one query per zone to the [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API),
a free public service, and saves the answer untouched. It tries several servers in turn.
With no arguments it only fetches zones that have no data yet, so it never overwrites a
map by accident; name a zone or pass `--all` to refresh.

> **Not yet run against the live service.** This script was written and tested for its
> argument handling and failure paths, but the machine it was written on could not reach
> any Overpass server. The query has therefore never returned real data. Expect to adjust
> it the first time you run it, and read the bake summary afterwards.

### Bake (`scripts/osm/bake.ts`)

Reads the raw extract and writes a compact zone file. In order, it:

1. **Projects** every point from latitude/longitude to metres east and south of KICC.
2. **Buildings**: reads footprints (including courtyards), decides a height, and resolves
   3D "building parts" against their outlines so a tower is not drawn twice.
3. **Roads**: classifies each by type, gives it a width, clips it to the zone, and works
   out which stretches are raised (bridges) and how the ramps reach the ground.
4. **Ground cover**: parks, gardens, woods, water, car parks, squares.
5. **Places and points**: named areas for the "where am I" label, mapped trees, matatu
   stages, fuel stations, fountains, pedestrian crossings.
6. **Writes** integers in decimetres with short keys, and prints a summary.

Run it with `--verbose` to see every building-part decision.

The format is defined, with comments, in `src/world/zone/format.ts`. A change that an
older build could not read needs a new `ZONE_FORMAT_VERSION`. Adding a kind of point, as
Phase 2 did for crossings, does not: builds that do not know the kind ignore it.

### What the game does with it

Besides the buildings, streets and parks you can see, the baked data decides:

- **Where vehicles are parked** (`src/vehicles/placement.ts`): matatus and boda bodas at
  each stage, cars in the mapped car parks, a few cars and bodas at each fuel station, and
  cars along the kerbs of streets wide enough to park on.
- **Road paint** (`src/world/geometry/ground.ts`): lane lines from the `lanes` tag where a
  road has one and from its width where it does not, a **double yellow** down the middle of
  any two-way road with two or more lanes each way, one worn tyre track per lane, a darker
  gutter along the foot of every kerb, and a zebra crossing with stop lines at each mapped
  crossing. Every building also gets a short skirt of darker paving at its foot, which is
  what stops a facade looking like a card stood on the map.

### How heights are decided

1. A `height` tag, if the building has one.
2. Otherwise `building:levels` × 3.4 m, plus a parapet.
3. Otherwise an **estimate** from the building type, the footprint size and how tall the
   tagged neighbours are, with a per-building variation so a street is not a row of
   identical boxes. A guessed building is never more than 1.25 times as tall as its
   footprint is wide. Estimated buildings are flagged `est` in the zone file.

In the original CBD snapshot, 244 of 3,065 mapped building pieces have a height from
OSM. The rest are estimates. Added landmark pieces and adjusted heights are approximate,
not surveys; the skyline can still differ significantly from the real city.

### Landmark overrides

`scripts/osm/landmarks.ts` holds hand-written fixes for shapes or appearances our generic
rules cannot express. It adjusts KICC and its amphitheatre, Times Tower, Parliament and
Bunge Tower, and adds approximate crown and clock-tower pieces. The 2022 skyline footage
in the supplied Drive folder, particularly `12659642` and `12659644`, informed these
choices. The video is used as a visual reference only; no video frames are shipped. Camera
position, dimensions and colours are approximate. The footage predates some newer buildings,
so we do not remove buildings absent from it. Keep the list short: if the underlying map
is wrong, the right fix is to correct OpenStreetMap and fetch again.

For vehicles, the supplied Shutterstock search page was reviewed as a catalogue of Nairobi
matatu and bus designs alongside other public reference imagery. The game uses original
procedural models and patterns, not stock photographs or copies of specific vehicle art.
Licensed Shutterstock originals were not available through the connected apps and are not
included in the repository.

The Drive folder also contains roads and other locations; not every clip was identified as
being in the playable CBD. `12784974_3840_2160_25fps.mp4` exceeded the connector's 100 MiB
transfer limit and was not reviewed. `new.mp4` is a byte-identical copy of `12659642`.

## What the current map gets wrong

**It is not a fresh download.** `data/osm/nairobi-cbd.osm.json.gz` was merged from two
public GitHub repositories that hold OpenStreetMap extracts, because the build machine
could not reach OpenStreetMap. [`data/osm/README.md`](../data/osm/README.md) lists the
sources and the exact commits. The consequences:

| Problem                                           | Cause                                     | Fixed by a fresh fetch? |
| ------------------------------------------------- | ----------------------------------------- | ----------------------- |
| The Nairobi River is missing                      | Neither source included waterways         | Yes                     |
| Stretches of the Expressway lie on the ground     | One source dropped the bridge tags        | Yes                     |
| The southern and eastern edges have fewer details | Only the less detailed source covers them | Yes                     |
| The data is as old as those repositories          | They are snapshots                        | Yes                     |

Thin spots that matter more now there are roads to drive:

- **17 pedestrian crossings** are mapped in the whole CBD. The real number is far higher.
- **Lane counts** are tagged on 66 of the 1,550 drivable road pieces. The rest are
  guessed from the road's width.
- **No speed bumps** are mapped at all, so the game has none.
- **25 matatu stages** are mapped, 20 of them with a name.

A fresh fetch may improve these. Mapping them on OpenStreetMap certainly will.

Limits that a fresh fetch will **not** fix:

- **Most heights are estimates** (see above). Adding `building:levels` to buildings on
  OpenStreetMap is the lasting fix.
- **The ground is flat.** Terrain is on the roadmap.
- **Times Tower** is drawn from its mapped parts, which cover exactly half the outline.
  It reads as a stepped tower, which is right, but the podium is thin.
- **Some small buildings beside KICC** are plain outlines with no tags. The game draws
  them as low blocks. They may be kiosks, tents or nothing at all.
- **Shop fronts and window styles are invented.** They are chosen from the building's id,
  so they are stable between runs, but they say nothing about the real facade.

## Exporting the city to Blender, UE5 or a glTF viewer

```sh
npm run osm:export                       # dist/export/nairobi-cbd.glb
npm run osm:export -- --out ~/city.glb   # somewhere else
npm run osm:export -- --no-trees         # lighter file, for lighting or framing work
npm run osm:export -- --tiles            # one .glb per 400 m block, for streaming
```

`--tiles` writes a directory instead: about **39 files, 34 MB total**, one per block,
named `tile_<cx>_<cz>.glb`, plus `ground.glb` for the terrain-wide layers. Every tile keeps
the same origin and the same frame as the whole-zone file, so they sit side by side with no
offset, and the triangle count is **identical** (769,937) — tiling moves geometry between
files, it never drops or duplicates any. That is what a streamer needs: UE5 World Partition
can load only the block the camera is in. `--tile-size <metres>` changes the block size.

The game builds its geometry in a Web Worker from plain typed arrays
(`src/world/geometry/*`). Those builders do not touch three.js or the DOM, so this script
runs them under Node and then hands the result to three's own `GLTFExporter`. What arrives
in Blender is the same triangles that are walked around in the browser, not a second
implementation of the city that can drift away from the first.

Current output for `nairobi-cbd`: **3,072 buildings, 2,330 trees, 769,937 triangles,
34 MB**, and about **2.4 km × 2.3 km** across, standing 140 m at its tallest (Times Tower's
real OSM height).

| Thing          | Detail                                                                                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coordinates    | glTF is Y-up and so is the game, so no axis swap. **X is east, Z is south**, metres.                                                                                                           |
| Origin         | x=0, z=0 is the zone's `origin`. The export prints the latitude/longitude and the metres per degree of longitude, to get back to WGS84.                                                        |
| Colour         | Baked into `COLOR_0`; every primitive carries it. Materials are neutral `MeshStandardMaterial`, so a lighting rig behaves.                                                                     |
| Grouping       | One node per 400 m block, named `buildings_<n>_<cx>_<cz>`, plus `ground`, `raised` and `trees_<cx>_<cz>`. Handy for culling or for selecting a district.                                       |
| Lost in export | The `facade` vertex attribute and the window shader that reads it (`src/world/materials/buildingMaterial.ts`). Windows are drawn procedurally in the game only.                                |
| Licence        | `asset.copyright` and the root node's `extras` carry the ODbL credit, the WGS84 origin and the elevation, so the file still says where it came from and where it is once it has left the repo. |
| Heuristic      | Heights marked `est` in the zone file were estimated in the bake. The exporter prints how many are measured and how many are not, because the file itself cannot tell you.                     |

To check an export without opening Blender, draw a flat plan of it. This is not a
renderer: it reads the `.glb`, rasterises every triangle from above and shades it by
height, which is enough to tell whether the city is upright, correctly shaped and in the
right place.

```sh
python3 scripts/glb-preview.py dist/export/nairobi-cbd.glb docs/notes/img/city-export.png
```

`docs/notes/img/city-export.png` is the result for the current CBD: Uhuru Park and Central
Park in green, the street grid, the railway lands to the south.

Two things worth knowing before anyone starts building on top of a `.glb`:

- It is a **snapshot**. Re-run `osm:export` after a re-bake; it is not part of the site build.
- It is **not** game-ready for UE5 in the sense of LODs and lightmaps: it is one dense
  mesh per block. That is the right starting point for Blender work, and for turning into
  Nanite meshes or a splat scene, but nothing here generates those.

`dist/` is gitignored, so the `.glb` is a build product, not something committed.

## Adding a zone

1. Add an entry to `ZONES` in `src/config/zones.ts` with a bounding box, or flip one of
   the planned zones to `status: 'live'`. Keep zones to a few square kilometres.
2. `npm run osm:fetch -- <zone-id>` then `npm run osm:bake -- <zone-id>`.
3. `npm run osm:preview -- <zone-id>` and open the SVG. Check that north is up and the
   streets are where you expect.
4. Add landmarks for it in `src/config/landmarks.ts` and run `npm test`.

The game currently loads one zone at a time. Loading neighbours as you approach the edge
is a roadmap item; the shared projection origin means they will already line up.

## Changing how the map looks

| To change                                                 | Edit                                                  | Re-bake? |
| --------------------------------------------------------- | ----------------------------------------------------- | -------- |
| Wall, roof, road and park colours                         | `src/world/geometry/palette.ts`                       | No       |
| Windows, shop fronts, night lighting                      | `src/world/materials/buildingMaterial.ts`             | No       |
| Which buildings get which facade style                    | `styleFor` in `src/world/geometry/buildings.ts`       | No       |
| Kerb lines, lane lines, zebra stripes                     | `src/world/geometry/ground.ts`                        | No       |
| Where vehicles are parked, and how many                   | `src/vehicles/placement.ts`, `src/config/vehicles.ts` | No       |
| Road widths, what counts as a park                        | `scripts/osm/lib/tags.ts`                             | Yes      |
| Height estimates                                          | `scripts/osm/lib/heights.ts`                          | Yes      |
| How heights are estimated, and the measurements behind it | [notes/height-model.md](notes/height-model.md)        | —        |
| Tree density                                              | `src/world/geometry/trees.ts`                         | No       |
