# Roadmap

Where kaNAIRO is, and the order things are planned in. Each phase should end with
something playable. The feature list is modelled on [CodedLife](reference/README.md);
the content is Nairobi's own.

Phase 3 is in progress. Later phases are plans, not promises.

Two companion documents: [BLOCKERS.md](BLOCKERS.md) says, item by item, what actually
stands in the way of each open checkbox — most are not blocked by code. And
[UE5-SCOPING.md](UE5-SCOPING.md) scopes a possible Unreal Engine build against measured
numbers from this repository.

## Phase 1: the city on foot (done)

- [x] Map pipeline: OpenStreetMap to a compact zone file, with tests
- [x] The CBD in 3D: buildings with real footprints, streets, parks, flyovers, trees
- [x] Walk, sprint, jump, crouch, with collision against the whole city
- [x] Third-person and first-person cameras
- [x] Day and night, haze settings, lit windows after dark
- [x] HUD: street and district names, radar, heading, altitude, coordinates
- [x] Teleport menu with a map and 16 landmarks
- [x] Keyboard and mouse, and touch controls
- [x] Loading screen, main menu, pause menu, settings (saved between visits)
- [x] Automatic quality step-down on slow devices
- [ ] Replace the bootstrap map snapshot with a live OpenStreetMap download
      (`npm run osm:fetch -- nairobi-cbd`, see [DATA.md](DATA.md))
- [ ] Play-test on real phones, Safari and Firefox
- [x] Sound on foot: a footstep every stride, timed to the distance walked rather than a
      fixed interval, and different on tarmac, paving slabs, gravel and concrete; plus a
      low bed of distant traffic that rises beside a big road and near a stage. The
      surface is inferred from the mapped road under the player, and the bed's level from
      that road's width and the distance to the nearest stage — it is an atmospheric bed,
      not a measurement of real traffic volume.
- [x] Gamepad support. A standard-layout controller is polled each frame and folded into
      the same input state as the keyboard, so the player, camera and vehicles need no
      changes: left stick moves, right stick looks, A jumps, B sprints, X crouches, Y gets
      in and out of a car, D-pad up opens the map, Start pauses and resumes. Sticks get a
      dead zone and a shaping curve rather than being read raw; a pad with no right stick
      can still turn with the D-pad. Not tested on real hardware — the decoding is covered
      by tests, but the mapping is the browser's standard one and a physical controller has
      not been held.

## Phase 2: vehicles (this version)

- [x] Drivable car: enter and exit with `F`, chase camera, handbrake
- [x] Boda boda (nduthi): leans into corners, turns tighter than anything else
- [x] Matatu: slow, heavy, with the yellow line; parked at the stages in the map data and
      carrying their names
- [x] Around 330 vehicles parked at stages, in car parks, at fuel stations and along the kerbs
- [x] Drivable nganya with original procedural liveries, wing and decorative lights
- [x] Superbike: a liter-class sportbike, the fastest and most grippy vehicle in the game, with its
      own procedural bodywork (gold forks, fairings, clip-ons), a six-speed note and a helmeted rider.
      It leans harder than a boda and stops shorter than a car. Six exist across the CBD — one in the
      opening view, the rest at fuel stations — and the ambient traffic never drives one, so finding
      the next is a reason to look at the map rather than a thing that happens to you.
- [x] Speedometer and vehicle name in the HUD; touch controls for driving
- [x] Headlights, tail lamps and brake lights on the vehicle you are driving
- [x] Road paint: kerb lines, lane lines, zebra crossings and stop lines
- [ ] Speed bumps. The map data has none for the CBD, so they need a fresh download
      or mapping on OpenStreetMap first
- [ ] Raised pavements with kerbs a wheel has to climb. The player is ready for it: a test
      now proves they step over anything up to 0.5 m, so a 0.15 m kerb would not block them.
      The vehicles are ready too, in the simulation. What is missing is the geometry and the
      collider, and that has to be seen rather than reasoned about -- a kerb that is a live
      collider sits under every parked boda and every pavement walker, and this machine has
      no browser to check the result in.
- [x] Lane lines on the flyover decks: the Expressway viaduct and the Globe flyover are
      painted with the same rules as the streets below them (a centre line on a two-way
      deck, one between the lanes of a one-way one), following the slope of the ramp and
      stopping short of the ends where one deck hands over to another. Footbridges and
      stairways get none. About 940 dashes, +12% to the raised mesh.
- [x] Engine and horn sounds, synthesised in the browser rather than sampled: the nearest
      few ambient vehicles get an engine note panned to where they are, and a matatu
      sounds its horn as it pulls up at a stage. Volume and mute are in Settings, and
      nothing starts until the player's first click. Tyre and road noise, and everything
      on foot, are still missing.
- [ ] Damage, and vehicles that can roll over (they cannot yet, so there is nothing to
      flip upright)
- [ ] Detailed hand-painted matatu art and readable name and route boards
- [ ] Load Rapier's WASM as its own file (saves download size)

## Phase 3: a living city

- [x] Directed ground-road graph using mapped one-way streets and stored lane counts
- [x] Ambient cars, matatus and bodas follow the graph; matatus pause near stages.
      Solid approximate boxes, a near-player forward-vehicle probe and same-segment
      spacing make them interact with players and some other traffic. Dead-end restarts
      wait for an unoccupied location away from the player and camera. A spawn is also
      rejected if the car's body would intersect one already placed, so no two vehicles
      start inside each other, and if it would land inside a building -- the road graph is
      drawn from the map, and 19 buildings in the CBD have a street drawn through them.
      The graph itself also leaves out any segment whose whole carriageway is inside a
      building, so traffic is not only kept from starting in a wall but never routed
      through one. This is still not a complete traffic simulation: restarts
      are not seamless and elevated roads are not used.
- [x] Three fictional police patrol motorcycles among CBD traffic, with helmeted riders,
      marked uniforms and blue lights. They follow ordinary ambient traffic rules; there
      is no pursuit, siren or policing gameplay, and State House is outside the map.
- [x] Separate looping 3D scenic previews inspired by Nairobi National Park and SGR,
      accessible from Teleport. These are stylised dioramas, not real mapped routes,
      wildlife simulation, railway service or walkable destinations.
- [x] The park diorama rebuilt against reference photographs rather than memory: straw
      grassland (#9c814a) instead of olive-grey, very dark umbrella acacias, a gradient sky,
      two ridgelines and nineteen towers standing on the horizon behind the game. Daylight
      lighting replaces the previous ambient+directional pair that multiplied the palette by
      up to 3.4x and washed it out. The tour camera now runs an arc across the front so the
      animals and the skyline stay in frame together; orbiting the full circle spent half the
      loop looking at an empty foreground.
- [x] Pedestrians on clear pavements, with extra candidates near mapped stages and City
      Market; short walking paths include pauses. People are visual-only, not AI agents.
- [x] Pedestrians as articulated figures rather than stacked boxes: tapered torso and
      limbs, a necked head with a face, elbows, knees and feet, per-person height, build,
      skin, hair and clothing, and a walk cycle whose knees bend backwards and whose feet
      keep time with the ground. Standing figures fidget instead of freezing. The gait is
      procedural, so it is lifelike in proportion and timing rather than motion-captured;
      faces are suggested, not modelled, and nobody reacts to the player.
- [x] Fictional stage-to-stage matatu shuttle with a moving city view, cancel and skip.
      Pick stages from Teleport; the journey starts at the selected departure stage and
      follows a shortest directed route, not an official route or existing traffic vehicle.
- [x] Mapped lamps, stage signs and traffic signals. Each mapped signal is matched to the
      junction box it stands on, and that box goes green along one axis while the other
      waits, with an all-red pause between; ambient traffic obeys it. The cycle is
      simplified — two axes, fixed timings — and player vehicles and guided rides are not
      governed.
- [x] In-world "ADVERTISE HERE" placeholders; no ad booking or contact system
- [x] Fictional non-partisan campaign rally near City Square, with an animated speaker
      and crowd (silent and non-interactive)
- [ ] Street-level Sheng flavour reviewed by native speakers: the optional language
      remains a draft until that external review happens.
- [x] Junction priority at crossing roads. A crossing search finds every place roads meet
      — shared graph vertices, geometric crossings where two ways share no node, and T
      joins — and merges meeting points within a few metres into one junction box: about
      500 boxes and 6,800 conflicting approach pairs in the CBD, found once per zone.
      Vehicles stop on the line, claim the box only when no conflicting approach holds it,
      and a vehicle that has crossed its line always clears. A vehicle that has a clear
      approach still takes its turn in order of how long it has waited. Motion within a
      box is still simplified: turn paths are not predicted, so the conflicts kept are
      conservative, and a vehicle turns at the junction's centre rather than tracing a
      lane. Not a complete traffic simulation.

## Phase 4: a bigger, better-looking Nairobi

- [ ] More zones, loaded as you approach them: Upper Hill, Westlands, Kilimani, then
      JKIA and Mombasa Road. State House, Nyayo and Kasarani stadiums,
      Nairobi National Park, the SGR and major malls need their own actual mapped zones;
      they cannot be visited from the current CBD map. (Talanta's real ground in Ruaka is
      one of them: what the CBD map has is a stand-in bowl on cleared railway-side land.)
- [ ] Terrain: the real slope from Upper Hill down to the Nairobi River
- [x] Talanta Sports City: a 60,000-seat football-only bowl, built natively in `src/world/` from
      `talantaStadium.ts` — a ruled seating bowl (three tiers, 54 rows, black/crimson/green mosaic),
      an inclined white-and-crimson diagrid of shield-and-spear ribs, a VIP skybox ring set in the
      aisle between tiers, a tensioned canopy with a 64-panel LED floodlight ring, 105 × 68 m striped
      turf with regulation markings and full-size goals. It is sited on the largest cleared plot the
      mapped CBD offers and reached from the map's quick-travel list, and `talantaStadium.test.ts`
      measures the seat count, the sightline, the pitch rules and the plot instead of asserting them.
- [ ] Talanta: the match — physics-driven ball, substitute players on the pitch, a Play Pitch toggle
      so you can take the midfield yourself, and a scoreboard panel inside the HUD's area budget. The
      fixture (two kits, a formation, a floodlight ring aimed at the turf) is already in the data module.
- [x] Hand-made models for five icons, built from lathes, vaults and boxes rather than
      extruded from their footprints: KICC (the round tower standing in its flared skirt),
      the Parliament clock tower, Jamia Mosque with its domes and minarets, the National
      Archives with its arcaded colonnade, and the Central Railway Station with its vaulted
      trainshed and platform canopy. Each replaces its mapped footprint, so it stands where
      the map says, and each is fitted inside that footprint so it cannot grow through its
      neighbours. The remaining mapped landmarks keep their map shapes.
- [x] The CBD landmarks modelled from photographs rather than from memory.
      `docs/environment/reference/` holds 61 cited reference sheets (192 exact view targets,
      39 embedded licensed thumbnails, the rest labelled as linked sources or search targets);
      Kencom House, the Hilton, Teleposta Towers, the ICEA Building and Anniversary Towers are
      now built as code geometry from those sheets, and the National Archives was rebuilt twice
      from its front view — a six-column portico on a plinth with steps, an entablature, a
      twelve-bay band of windows over a deep ochre line, pilastered end bays with iron balconies.
      Each model is drawn as relief rather than paint: piers, recesses, spandrels, hoods, columns
      and roof plant, so the facade catches light. Models sit on the shortest axes of their own
      mapped outline, so a long building on a wedge block stops poking through its neighbours, and
      every one of them was rendered and inspected afterwards — which is how four defects that
      passed their unit tests were found and fixed. Stages, signage, props and trees are not
      modelled, and Lonrho House was skipped: its OSM way is a two-metre sliver. See
      `docs/environment/MODELLING.md`, with before/after captures and the design-review frames in
      `docs/environment/screenshots/`.
- [ ] Water that looks like water; the Nairobi River
- [x] Rain: the long rains and the short rains, on the real calendar, with overcast
      skies, wet dark tarmac and a rain field that follows the camera. Settings can force
      either season or turn it off.
- [ ] Simpler distant buildings, so far-off districts stay cheap to draw
- [ ] A rigged character model, with outfits

## Phase 5: multiplayer

Needs a backend. Supabase is the plan: its realtime channels cover presence and position
sync, and it brings accounts and a database. See `.env.example` for the settings it needs.

- [ ] Accounts and saved progress
- [ ] See other players in the city
- [ ] City chat
- [ ] Rooms for friends

## Phase 6: battle royale

- [ ] A match mode on the University of Nairobi main campus: a shrinking zone, loot,
      last one standing
- [ ] Bots to fill a lobby
- [ ] Health, a HUD for it, and spectating

## Ideas without a phase yet

- Jacaranda season: purple trees in October and November, tied to the real date
- A street search and walking route line in the map, like a sat-nav
- Billboards with real (opt-in) community art
- A WebGPU renderer as an opt-in for capable devices
