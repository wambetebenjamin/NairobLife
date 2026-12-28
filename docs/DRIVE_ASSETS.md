# User-supplied game assets

Source folder: user-provided Google Drive asset folder. Runtime loading is repository-local under `public/assets/drive/imported/`; game code does not request files from Drive.

## Wired into the game

- **Drivable traffic:** supplied Land Cruisers, Hiluxes, Volkswagen Taos, Bugatti Mistral, police pickup, several manifest-identified custom cars, Isuzu ELF and Nganya bus are selected into the existing fleet and retain its physics/collision behavior. The police officers-and-bike model accompanies the police pickup.
- **Pedestrians:** three previously integrated supplied animated characters plus the manifest-identified headscarf character now follow nearby pedestrian paths using their GLB animation clips.
- **World landmarks:** Cooperative Bank House, banyan and cypress trees, expressway viaduct piers and steel pedestrian bridge use local models fitted/placed against mapped world data.
- **Street details:** the supplied modular road pack contributes crossing tiles at mapped crossings; the road signs pack supplies the stop signs.
- **Rail:** the supplied blue/white/yellow commuter train is staged on the longest mapped rail section.
- **Identified from the formerly opaque `3d_…` exports:** two bicycles, two broad-canopy tree models, ornamental grass, an elephant sculpture, a park seat, a white sedan, and a compact grey car. The bicycles, elephant, seat and grass are staged in the largest mapped park; broad-canopy trees replace two generated trees. The two extra cars are used by the drivable fleet.

## Local copies and known limits

The asset set is retained in `public/assets/drive/imported/` under readable, manifest-aligned names where identified; byte-identical source/alias copies were deduplicated to keep the repository payload smaller. ZIP packages are repository-local too. A few archives contain FBX-only vehicle models (BMW i4 and Super Metro); those are retained but not yet converted to a browser-ready GLB. The city-road-layout mockup and standalone racetrack are retained as source assets but are not placed into the mapped Nairobi environment because they are complete standalone layouts, not mapped street props.

The manifest marks three GLBs as truncated and one `.crdownload` as unfinished. The two usable truncated static meshes were salvaged and optimized; the truncated rigged character cannot be safely restored because required skin/animation buffers are missing. The remaining valid, opaque `3d_…` files are retained under their original names pending a confident visual identification; dimensions alone are not a reliable basis for assigning them to gameplay roles. Duplicate source exports remain available; game code uses named paths where the manifest identifies the contents.

Asset source folders are not used by the game runtime. No external Drive URL is required to launch or play the local build. Redistribution/licensing terms still need confirmation before a public release.
