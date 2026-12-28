# Visual identification of supplied models

Opaque models were converted to temporary, quantization-decoded previews for inspection; the source GLBs remain the runtime assets. Preview thumbnails/temporary conversions were kept outside the repository.

## Identified and wired

| Original file | Visual identification | In-game use |
|---|---|---|
| `3d_004d1dd96865449e8311bbae_1789588922779.glb` | Bicycle, side-on | Park visitor prop |
| `3d_07114c4ee98d46d0a188a442_1789881122381.glb` | Second bicycle variant | Park visitor prop |
| `3d_8518f37eb30c4a7496174c95_1786171886817.glb` | Broad-canopy tree | Replaces a generated tree |
| `3d_12d0d28931f047c385fe55de_1795479562220.glb` | Broad-canopy tree, alternate | Replaces a generated tree |
| `3d_2bae55078bf85e87804f1951_1798059142133_92abm7d0.glb` | Ornamental grass/shrub clump | Park planting |
| `3d_76fd5f96ff654c57ae1f1756_1784710467796.glb` | Elephant sculpture | Park landmark |
| `3d_d2216d95db394409b2659422_1796257115062.glb` | Compact park seat/chair-like prop | Park furnishing |
| `dea5356e-ea75-5ffd-a22c-5d32b7c0f23f.glb` | White sedan | Additional drivable fleet model; X-axis long model is rotated to align with the vehicle rig |
| `3d_d8f2800be5ed4659806cd876_1797730242398.glb` | Grey compact car | Additional drivable fleet model |
| `3d_f2cda06b9bc24afaa158353e_1783084822452.glb` and `(1).glb` | Same ornamental shrub export | First copy is the existing park grass model; duplicate retained as source |
| `rig_image-to-3d-123y8i1-animation-batch_1796540859068_ws8bkti5.glb` | Rigged human character | Animated pedestrian path |
| `rig_image-to-3d-1aeoqgi-animation-batch_1793940676575_yqwhqaye.glb` | Rigged human character | Animated pedestrian path |

## Kept out of gameplay pending repair or a safer match

- `3d_350e99502b6f4483b5971a33_1797725487736.glb`, `3d_c7573063894441a9974c0ab8_1788108701075.glb`, and `3d_f9faa218b626476892f4f007_1797713771571.glb` have truncated payloads. Static-mesh portions were salvaged where possible, but their missing texture/mesh data means they are not a trustworthy final visual.
- `rig_image-to-3d-1f8pptl-animation-batch_1793155482980_19kcorqe.glb` is truncated in skinning/animation buffers and cannot safely be used as a rigged character.
- `3d_47d7043390ea4b1b95f6cfd3_1789992170524.glb`, `3d_b4f61cf7132f433791eb8857_1789063156877.glb`, and `3d_9b1ad25b70414fd7b5aba00c_1789471246531.glb` render as heavily fragmented or ambiguous meshes in the previews; placing them would risk visible debris in the world.
- `c34902ce-0a76-5c35-a22f-ce451d2952df.glb` and the prone human scan render as non-walking body poses, not suitable for pedestrian navigation.
- `rig_image-to-3d-15m9y79-animation-batch_1793941003597_8l84fhdh.glb` is listed in the manifest but is not present in the repository; Drive search by its exact prefix returned no file.

The remaining clearly shaped small assets in this group were wired where their silhouette and scale fit an existing gameplay role; ambiguous assets remain local and unused rather than being guessed into a prominent location.
