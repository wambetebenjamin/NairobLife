# kaNAIRO: premium experience delivery plan

"Premium" means a coherent, trustworthy, polished game—not simply more checklist items or more imported models. The project should earn that label through four qualities:

1. **A place that feels true.** Playable Nairobi districts use licensed, current OpenStreetMap geometry, recognizable landmarks, terrain, and distinctive vegetation. Clearly label stylised previews; never present a diorama or invented street layout as a real destination.
2. **A city that behaves.** Responsive movement and driving, readable traffic, pedestrians with purposeful behavior, matatu/nganya stages with visible boarding, and interactions that are reliable rather than decorative-only.
3. **A complete play loop.** The player has clear goals, useful progression, saved state, strong onboarding, and reasons to revisit—not just a large empty map.
4. **Production polish.** Fast loading, quality tiers, mobile/controller/browser testing, accessible UI, tuned sound and lighting, consistent art direction, telemetry-free privacy by default, and clear recovery from errors.

## Delivery sequence

### A. Finish the current single-player city (next)

- Close remaining Phase 2/3 gaps that can be verified locally: handling regression tests, stage boarding/alighting review, readable route/name boards, complete traffic and passenger behavior, and road-surface/collision polish.
- Add a small mission/activity loop with clear objectives, rewards, pause/resume safety, and saved local progress. Keep it optional and do not invent real-world facts.
- Test representative keyboard, touch, gamepad, low-quality hardware, and reduced-motion/accessibility paths.

**Exit gate:** a new player can start, understand the controls, complete an activity, quit/reload, and see stable performance without losing local progress.

### B. Make the world truthful and larger

- Acquire and archive raw OSM extracts for Upper Hill, Westlands, Kilimani, and JKIA/Mombasa Road; bake each zone and validate roads, building footprints, crossings, heights, trees, stage placement, and boundary seams.
- Add accurate hero landmarks and terrain only where sourced or clearly authored. Do not connect disconnected road slices with fake streets.
- Replace the flat-world assumption with zone-relative elevation and add the Nairobi River only after acquiring appropriate geometry and validating its mapped location.
- Stream zones with a deliberate memory budget, transitions, loading feedback, and escape/retry behavior.

**Exit gate:** each destination is a real, walkable/drivable map, has a stable transition, and passes zone-boundary, collision, and performance checks.

### C. Accounts and multiplayer (separate opt-in milestone)

- First ship account linking and cloud save with explicit consent, deletion/export, and offline fallback.
- Then presence/position sync, friend rooms, and moderated chat with rate limits, mute/block/report, and safe defaults.
- Do not add public chat or persistent identity until security rules, abuse handling, and privacy behavior are reviewed.

**Exit gate:** multiplayer can disconnect/reconnect safely, never blocks solo play, and has tested authorization and data-retention rules.

### D. Competitive modes only after the foundation

- A campus battle-royale mode is a distinct product scope: dedicated mapped arena, server-authoritative match state, anti-cheat, matchmaking, bots, damage, spectating, and safety review.
- Do not describe it as shipped until complete end-to-end matches can be tested with real clients and backend rules.

## Data and integration blockers

At the time this plan was written, the repository contains only `data/osm/nairobi-cbd.osm.json.gz` and `data/zones/nairobi-cbd.json`. Other districts are registry placeholders, not hidden finished maps. The existing pipeline can fetch and bake a named zone (`npm run osm:fetch -- westlands`, then `npm run osm:bake -- westlands`), but acquiring the data requires access to a public Overpass endpoint. This coding environment permits outbound access only to GitHub, npm, and Python package hosts, so it cannot contact Overpass. Do not substitute generated streets or an unverified third-party map and call that Nairobi. Raw OSM data must be kept with ODbL attribution and its source/date recorded.

Multiplayer also needs Supabase project URL/key and reviewed row-level security; no secrets belong in source control. The code should keep solo play fully usable without those settings.

## Immediate implementation order

### First vertical slice delivered in this worktree: CBD Landmark Tour

The HUD now offers an optional three-stop tour (Kencom, National Archives, Jamia Mosque). Reaching each real landmark location advances the objective; the panel reports distance and compass bearing along a shortest mapped street-centerline route, and the minimap draws that route and highlights the active stop when it is in range; finishing records a tour stamp in browser-local storage. The route is a street-network guide, not a sidewalk-level pedestrian navigation guarantee; route finding is covered against both synthetic graphs and the baked CBD network. The activity can be abandoned, is independent from free roam, and does not require an account or network connection. Progression, navigation math, and stop coordinates have unit coverage.

This is the first playable activity, not a claim that every Phase 2/3 backlog item or the full single-player polish gate is complete.

1. Land and test current single-player gameplay polish on its own branch.
2. Obtain rights-compliant raw OSM extracts for all requested expansion zones; then implement them as separate map-data commits.
3. Add local progression and missions, then cloud saves/presence behind explicit configuration.
4. Build larger competitive modes only after the map and backend foundations are production-ready.

A broad roadmap is not a promise that every phase can safely ship in one change. Each milestone must build, pass automated tests, and be reviewed in a playable browser before moving to the next.
