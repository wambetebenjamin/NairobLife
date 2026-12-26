# Nairobi environment reference pack

Start with [the visual index](index.html), [the printable reference sheets](reference-sheets.pdf), or [all sheets in one HTML file](reference-sheets.html). Every item has its own [one-page HTML sheet](sheets/) and three exact front/side/aerial targets. The pack was published before any landmark modelling, and is now the source the CBD models were read from.

Current pack: 61 sheets, 192 exact view targets, and 39 embedded photo slots. The remaining slots are explicitly labelled as linked sources or search targets, not verified photographs.

- [Checklist](checklist.md) — completion and remaining photo gaps.
- [Exact photo download list](download-list.md) — clickable source/original and exact Google Images links.
- [Download CSV](download-list.csv) — spreadsheet-friendly version.
- [Sources and licences](sources.md) — individual citations, rights and local-thumbnail status.
- [Machine-readable reference data](reference-data.json).
- [Baseline screenshots and problems](../screenshots/before/index.html) ([capture notes](../screenshots/before/README.md)).
- [Before and after the modelling pass](../screenshots/index.html) ([after notes](../screenshots/after/README.md)).
- [Modelling notes](../MODELLING.md) — which sheet produced which model, and what was deliberately not modelled.
- [Photo metrics](../PHOTO_METRICS.md) — the facade rhythms measured back out of these images, and the buildings that cannot be measured because no licensed photograph was obtained.

## Rules

- 1 Blender unit = 1 metre; preserve OSM footprints, named streets and positions. Use OSM heights when available; estimates are labelled.
- CC0 first for reusable assets; Commons CC BY / BY-SA references are cited individually. Commercial/stock photos are linked only and not redistributed.
- Local thumbnails over 1200 px are resized and re-encoded as JPEG (no cropping or colour grading); originals are linked. Four older repository copies were already resized/recompressed.
- No real logos or real plates. Invented KDK/KDM plates and sponsor boards only. No gameplay, controls, UI, traffic, map layout, road or building footprint changes.
- The photo set is not falsely marked complete: slots without a verified image are explicitly search targets. Select and verify those before modeling.
- No reference photo was used as a texture, and no GLB/FBX or Blender source was created: the models are code-built Three.js geometry in `src/world/geometry/landmarks.ts`. The reference stage itself created no models; the modelling pass that followed is recorded in [MODELLING.md](../MODELLING.md).
