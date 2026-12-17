# Living Exeter — world state

_Last updated: 2026-12-17 · stage: **art direction choice** (waiting for owner to pick A, B or C)_

## What works
- **Data extraction** (`tools/extract-solan.mjs`): Environment Agency LiDAR-derived terrain (4 m grid),
  building blocks with measured heights, and individual tree crowns for central Exeter
  (2.3 km x 2 km: Castle to Quay and the river), pulled from petersolan/Exeter-3D-City-Model.
- **Local world frame** (`tools/lib/geo.mjs`): origin at the Cathedral, metres, +x east, +z south, 256 m chunk grid defined.
- **Pitched roofs** generated at build time from footprints (straight skeleton), so no runtime cost.
- **Exeter Cathedral** hand-modelled (`src/landmarks/cathedral.js`): twin Norman transept towers, unbroken ridge,
  flying buttresses, west front image screen + great west window, Lady Chapel, Chapter House, north porch.
- **Three art directions** rendered from one scene and one camera (`?style=a|b|c&time=day|dusk`), see `docs/art-directions/`.
- Sky shader with procedural cloud cover (will take live cloud %), sun-angle lighting, lit windows at dusk.
- Screenshot harness (`tools/shot.mjs`) using headless Chromium at desktop and phone sizes.

## What's rough / known wrong
- **No OpenStreetMap data yet** — this sandbox cannot reach the Overpass API until the owner approves network access.
  So: no streets, no street names, no place names, no river polygon, no individual building footprints.
- Buildings are LiDAR "blocks" (terraces merged into one shape, split at tile edges). Fine for a look test only.
- The Cathedral Green lawn and paths are a **hand-drawn placeholder**, not real geometry.
- Cathedral proportions come from the LiDAR footprint and heights plus general knowledge; **not yet checked against reference photos**.
- Trees are drawn in leaf. Real date is December; seasons are not modelled.
- People are static figures. No walking, no player movement, no overview camera yet.
- No live weather or real clock yet (sun position is a fixed preview value).
- Not chunked yet: preview loads one 570 KB JSON. Triangle counts (280k–520k) are too high for phones; instancing/LOD not done.
- Style B's ink outlines are the most expensive part of any style and need a cheaper method before phones.
- Frame times measured here are software rendering and say nothing about real phones.

## What's next (after the style is chosen)
1. Network approval, then fetch OSM (buildings, streets, water, green space, named places) for the central bbox.
2. Chunk pipeline: OSM footprints + LiDAR heights + trees + terrain -> `public/data/chunks/{cx}_{cz}.bin`, places -> `public/data/places.json`.
3. Parallel workstreams: terrain/water · buildings (Devon character) · landmarks (Castle, Guildhall, Quay Custom House, Gandy St, High St) ·
   weather/time · movement (walk + overview, collision) · performance (instancing, LOD, budgets).
4. Playtest in a real browser: Cathedral -> Quay walk, every weather and time, phone + desktop.
5. Compare landmarks with reference photos and correct.

## Decisions made
- Stack: three.js + Vite, plain JS modules, no framework. Data baked offline by Node tools.
- All place data stays in separate data files, never hard-coded in rendering code.
- Nothing is deployed or public. No paid services used.

## Open questions for the owner
- Which art direction: A, B or C (or a mix)?
- Weather source: Open-Meteo is free without a key for non-commercial use only. If this may become commercial, we should choose differently before launch.
