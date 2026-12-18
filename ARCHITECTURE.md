# Living Exeter — architecture contract

Everyone (human or agent) building a part of this follows this file. If you must deviate, record it in DECISIONS.md.

## Principles
1. **Mid-range phone first.** Everything expensive is baked offline. Runtime uploads ready-made buffers.
2. **Data is style-free and separate.** Baked data stores palette *indices* (`shared/palette.mjs`), places live in `public/data/places.json`.
3. **One look.** "Ink & Wash" with warm light: pale watercolour washes, dark-sepia ink outlines, paper grain, warm sun,
   cool shadows, glowing windows at dusk/night. One shared ink material (`src/engine/ink.js`). Do not add new materials or
   colours ad hoc: add a palette key (append only) or ask the owner (main session).
4. **Never invent places.** Names/POIs come only from OpenStreetMap tags. No opening hours are shown. No logos.
5. **No Google data.** Only sources in CREDITS.md.

## World frame
Origin = Exeter Cathedral (`shared/geo.mjs`, lon -3.52985, lat 50.72250). Metres. **+x east, +z south, +y up** (three.js).
Chunks are 256 m squares: chunk (cx,cz) covers x in [cx*256,(cx+1)*256), z likewise. Key string `"{cx}_{cz}"`.

## Repository layout
```
shared/      geo.mjs palette.mjs chunkfile.mjs edges.mjs      (used by tools AND src; no three.js, no DOM)
landmarks/   kit.mjs + one module per landmark                 (BUILD-TIME model sources, baked to bins)
tools/       fetch-osm.mjs extract-solan.mjs build-world.mjs build-landmarks.mjs shot.mjs budget.mjs playtest helpers
src/         main.js
  engine/    renderer.js quality.js ink.js sky.js lights.js hud.js
  world/     world.js (chunk streaming) ground.js trees.js colliders.js
  player/    controls.js camera.js
  live/      clock.js sun.js weather.js rain.js
  life/      people.js gulls.js signs.js
  audio/     sound.js
public/data/ manifest.json places.json heights.bin chunks/{k}.hi.bin chunks/{k}.lo.bin ground/{k}.png landmarks/{id}.{hi|lo}.bin
```

## Binary container (`shared/chunkfile.mjs`)
`packChunk(json, {name: TypedArray})` / `unpackChunk(arrayBuffer) -> {json, get(name)}`.

### Mesh descriptor (inside any container's json)
```
meshes: [{ name, count,                     // count = number of vertices (non-indexed triangles)
           origin: [x,y,z], posScale: 0.02, // world position = origin + int16 * posScale
           attrs: { position:'<buf>' (i16 x3), normal:'<buf>' (i8 x3, normalised),
                    edge:'<buf>' (u8 x3, normalised; from shared/edges.mjs),
                    pm:'<buf>' (u8 x4: paletteIndex, shade 0..255 (=0..1.275x, 200 = neutral 1.0), seed, kind),
                    uv:'<buf>' (i16 x2, centimetres: u = distance along wall, v = height above the building's ground) } }]
```
`kind` (4th byte of pm) tells the ink shader what procedural detail to draw:
`0` plain (no windows) · `1` house wall (sash windows) · `2` shop wall (ground-floor shopfront + windows above) ·
`3` civic/large (taller windows) · `4` warehouse/industrial (small sparse windows) · `5` roof (slate/tile hatching) ·
`6` landmark stone (masonry courses) · `7` glass (glows at night) · `8` church wall (no windows, masonry).
`seed` varies window layout and lit windows per building.

### `chunks/{k}.hi.bin` json
```
{ v:1, cx, cz, meshes:[ 'buildings' ... ],
  ground:{ n:65, step:4, heights:'<buf f32 n*n>' },        // world y; row-major, index = j*n+i, i along +x, j along +z, from chunk min corner
  trees:'<buf f32 x6>'  [x, z, height, crownRadius, seed(0..1), kind(0 deciduous)]   (world metres)
  colliders:'<buf f32 x4>' [x1,z1,x2,z2] solid wall segments (buildings, barriers, water edge) in world metres
  walk:[{ id, kind, name|null, w, pts:[x,z,...] }]         // street/path centre lines clipped to the chunk (people, signs, sound)
  labels:[{ t, kind:'street'|'place', x,y,z, ry, placeId|null }]
  lamps:[x,y,z,...], landmarks:[ids] }
```
### `chunks/{k}.lo.bin` json: `{v,cx,cz, meshes:['blocks'], ground:{n:17, step:16, heights}}` (flat-roof blocks, kind 0/5, for distance + city view).
### `ground/{k}.png`: 256x256 RGB coverage, covering the chunk plus a 2 m margin each side (260 m across).
R = vehicular carriageway, G = green (grass/park/garden), B = water. 0..255 antialiased coverage; the ground shader thresholds at 0.5
(so edges stay crisp) and draws ink at boundaries. Everything else is paving. Footpaths are cut OUT of G; pedestrian streets are cut out of R.
### `manifest.json`
```
{ v:1, origin:{lon,lat}, chunk:256, chunks:[{k,cx,cz,hi:bytes,lo:bytes}], spawn:{x,z,heading},
  heights:{file:'heights.bin', x0,z0,step:16,nx,nz},   // f32 coarse heightfield for the whole built area
  landmarks:[{id,name,x,y,z,ry, hi:'landmarks/id.hi.bin', lo:'landmarks/id.lo.bin', radius}],
  credits:[...], built:'ISO date', sources:{...} }
```
### `places.json`: `[{ id:'osm:node/123', name, kind, tags:{...raw OSM tags subset}, lon, lat, x, z, chunk }]` — raw facts only.

## Runtime contracts (src/)
- `world.heightAt(x,z)` always returns a number (hi chunk ground -> else coarse heights.bin).
- `world.collide(x,z,radius)` -> `{x,z}` pushed out of solid segments. `world.isWalkable(x,z)`.
- Global app state object `app` (created in main.js): `{ renderer, scene, camera, world, clock, env, quality, player, hud }`.
- `env` (written by live/, read by everything): `{ hour (0..24 local Exeter), dayOfYear, sunDir:Vector3, sunUp 0..1, night 0..1,
  cloud 0..1, rain 0..1, wet 0..1, wind:{speed m/s, dir rad, gust}, fog 0..1, season:'winter'|'spring'|'summer'|'autumn', tempC, live:boolean, source }`.
- Modules export `init(app)` and `update(dt, app)`. No module starts its own animation loop.
- URL overrides for testing: `?t=HH.h` (hour), `?date=YYYY-MM-DD`, `?weather=clear|cloud|rain|storm|fog`, `?quality=low|medium|high`,
  `?pos=x,z`, `?view=walk|city`, `?fps=1`, `?shot=1` (hide HUD).  `window.__ready` true after first full frame with near chunks loaded;
  `window.__app` = app; `window.__stats()` = {calls, triangles, geometries, textures, fps, quality, chunks}.

### Module order (src/main.js — only the owner edits main.js)
`hud, live, player, world, people, gulls, signs, lamps, rain, lights, audio`. Each lives in its own file; build yours without touching others'.
- `app.player` (written by player/player.js): `{ x, y, z, heading (rad, 0 = north, clockwise), speed (m/s), mode:'walk'|'city',
  stepCount (int, +1 per footstep), surface:'paving'|'road'|'grass'|'water', zoom (0 = eye level .. 1 = full city view) }`.
  The player module also sets `app.focus` (Vector3 the world streams around) and `app.viewHeight`, and positions `app.camera`.
- `app.world.surfaceAt(x,z)` -> `'paving'|'road'|'grass'|'water'` (from the ground coverage of loaded chunks; 'paving' if unknown).
- `app.world.hiData()` -> loaded hi chunks `[{k,cx,cz,walk,labels,lamps,trees,landmarks}]` (see chunk json).
- HUD: `app.hud.addButton({id,label,title,onClick})` (top-right column), `app.hud.setStatus(text)` (bottom centre), `app.hud.root()`.
- Shared uniforms live in `src/engine/glsl.js` `U` (e.g. `U.uWind` = xy direction wind blows towards + z strength 0..1, `U.uRain`, `U.uWet`, `U.uNight`, `U.uTime`). `live/live.js` writes env-driven ones; `engine/lights.js` writes light ones.
- All look tunables are in `src/engine/style.js`. Propose changes to the owner rather than hard-coding colours elsewhere.
- Dev server: ONE shared Vite server runs on port 5173 (Vite allows only one per project; the owner keeps it running — never start or stop one yourself, never run `vite build` while others work). Screenshots: `node tools/shot.mjs out.png "query" [w h dsf]`. Other agents edit files at the same time: if a shot fails on a file you do not own, wait 30 s and retry.
  This sandbox has no GPU (software rendering, 3–8 fps): always force `?quality=high|medium|low` in tests.

## Budgets (enforced by `tools/budget.mjs`; mid-range phone target)
| | high | medium | low |
|---|---|---|---|
| draw calls / frame | 150 | 110 | 80 |
| triangles / frame | 450k | 300k | 160k |
| pixel ratio cap | 2 | 1.5 | 1 |
| shadows | 2048 | 1024 | off |
| texture memory | 96 MB | 64 MB | 40 MB |
First load (HTML+JS+manifest+first chunks) <= 1.2 MB gzip. One hi chunk <= 300 KB gzip. JS bundle <= 350 KB gzip. JS heap <= 250 MB.
Auto quality starts at medium, steps down when the 2 s average frame time > 22 ms, up when < 12 ms (with hysteresis).

## Additions after stage 3 (movement)
- `world.surfaceAt(x,z)` / `surfaceClass`, `world.inArea(x,z)`, `world.collidersReady(x,z,pad)` (walking waits for walls to load),
  `world.topAt(x,z,r)` (roof height for the camera), `colliders.raycast` / `penetrates`; `colliders.move` sub-steps at half the radius.
- Landmark files carry no colliders yet: `world.js` derives wall-foot segments from the landmark mesh at load (`wallBases`). Doors are solid.
- `window.__player`: `state()`, `walkTo(x,z,{run})`, `teleport(x,z)`, `setZoom(z, instant)`, `sim(seconds, dt, input)`, `input(obj|null)`.
- Extra URL options: `?yaw=`, `?zoom=0..1`, `?h=` (city height), `?speed=N`.
- Test pages should stub `/@vite/client` (see `tools/playtest-walk.mjs`): Vite reloads the page whenever any file is edited.
- `app.busyness` (0..1, people.js), `app.gulls` (0..1, gulls.js), `app.peopleCount`.

## Additions: street character (loop 2)
- **Presets** live in `tools/lib/street-character.mjs`, keyed by the street's OSM name: `STREETS[name] = [section, ...]` (plot widths,
  weighted front types with wall and shopfront palette keys, and dressing: signs, lanterns, festoons, setts). `build-world.mjs` tags every
  building wall that faces a preset street, cuts long frontages into plots and gives each plot its own `pm`. Add a street = add a table entry.
- **New wall kinds** (`pm.kind`): `9` town front (painted timber shopfront, white sash windows above) · `10` timber-framed front
  (black framing, leaded window bands; also drawn on its street gable) · `11` post-war range (wide regular windows, pale band over shops).
  For kinds 9-11 the `seed` byte is structured: bits 0-2 = shopfront/door colour (`shop_navy` + n in the palette, eight contiguous entries),
  bit 3 = brick (broken course strokes), bits 4-6 = variety, bit 7 = house (no shopfront; windows to the ground and one door).
- **hi chunk json `dressing`**: flat list, 8 numbers per item `[type, x, y, z, a, b, c, d]` (world metres): `0` blank hanging sign
  (a = heading of the wall normal `atan2(nx, nz)`, b = shape 0 round / 1 square / 2 tall, c = palette index, d = seed) · `1` wall lantern
  (a = heading, b = height above ground, d = seed) · `2` festoon string from (x,y,z) to (a,b,c), d = sag as a share of the span.
  Exposed as `dressing` on each `world.hiData()` entry; drawn by `src/life/dressing.js` (3 draw calls: solids, festoons, glow).
- **Setts**: in chunks that have them the ground PNG is RGBA. Alpha 255 = none, 175 = stone setts, 95 = their smooth central strip
  (R, G, B unchanged; chunks without setts stay RGB). `ground.setts` in the hi chunk json = direction of the sett-paved street
  (radians, `atan2(dz, dx)`), so rows run across it.
- Module order is now `..., signs, lamps, dressing, rain, ...`.

## Additions: quaysides, far trees, night city (loop 2)
- **Quaysides.** A 4 m height grid cannot hold a vertical drop, so `build-world.mjs` (section 3) sorts every water-polygon edge into
  *soft* (green or a garden within 5.5 m, narrow channels, under bridges: the bank ring is pulled down to the water as before) and
  *hard* (paving or road beside open water). At hard edges the bank nodes keep their height and the neighbouring water nodes are
  **lifted** to it in `ground.heights`, which is therefore the WALKING height: level right up to the edge.
- **`ground.warp`** (hi and lo chunk json, optional): buffer name of f32 `[node index (j*n+i), x, y, z] x count`: where the DRAWN vertex
  of that ground node goes. hi: bank nodes go to the top of the quay line (0.5 m out from the water-polygon edge), lifted water
  nodes to its foot at water level, so the drop is vertical. lo: every node of a 16 m cell that straddles any shore goes to the shore
  line. `world.js` `warpGround()` applies it to the mesh (and its skirt) only; `heightAt` never sees it. `heights.bin` and the lo
  `ground.heights` hold the drawn height (water level at lifted nodes).
- **Quay wall** (in the hi `buildings` mesh, `quay_stone`): face (kind 6) 0.6 m out from the edge from 0.6 m below the water to the
  quay top, plus a coping 7 cm proud; lo `blocks` gets the face only. Bollards (plain iron posts, solid) stand every 9 m along hard
  edges inside the Exeter Quay box (x -118..66, z 408..566). A short `bridge` path with an end in the water is a landing stage:
  low deck, not walkable.
- **lo chunk json, optional:** `trees` = u16 x5 `[x cm, z cm from the chunk corner, height dm, crown radius dm, seed * 65535]` (three
  quarters of the hi list); `lamps` = u16 x2 `[x dm, z dm from the chunk corner]` (every lamp and wall lantern).
  `world.js` keeps ONE `far-trees` mesh (trees.js `makeTrees`) for all chunks showing only their lo level (no shadows; rebuilt when
  the set changes, so it never doubles a hi chunk's trees) and `world.farLamps()` -> `{ lamps: Float32Array [x,y,z..], version }`.
- **Night city:** `life/lamps.js` draws one additive `city-glow` call (a warm pool per far lamp) when `viewHeight` > 120 and `uLit` > 0;
  wall **kind `12`** = far block wall (lo blocks): plain by day, a sparse speckle of lit windows from world position after dark.

## Additions: bridge decks (loop 2)

- Bridges over water are no longer raised terrain. The build leaves the ground and water beneath them alone and writes
  separate deck geometry (deck slab, sides, parapet or railings) into the chunk's building mesh, so no extra draw call.
- Hi chunk json carries `decks`: `[ax, az, ay, bx, bz, by, halfWidth, road 0/1]` per straight piece of deck.
- `world.heightAt(x, z, yRef)` returns the deck top when over a deck. Pass the walker's present height as `yRef` so a
  walker on a path that goes *under* a bridge stays on the ground. `surfaceClass` reports the deck's own surface over water.
- Water takes cast shadows only faintly (`ground.js`), which removed the pale straight bands across the river.
- The walk and torture tests cover bridges; the budget tool now runs with `weather=clear` so it never calls the live
  weather service.
