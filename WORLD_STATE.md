# World state

Last updated: 18 December 2026 (late morning, UTC). A fresh session should read this file, then ARCHITECTURE.md, then DECISIONS.md.

## What this is

A stylised 3D model of central Exeter you can walk through in a phone or desktop browser. Ink-and-wash look ("B") with warm
light and glowing windows from "C". Real streets, building outlines, river, green space and terrain; real time of day,
season and live weather.

Run it: `npm install`, then `npm run dev` (see README.md for controls and options). The city data is committed.

## What works

| Area | State |
|---|---|
| Look | Ink outlines baked into the meshes (no extra geometry), watercolour wash, paper grain, one sun shadow map, procedural windows and shopfronts that light up at dusk. Day, dusk, night, overcast and rain all readable. |
| Speed | Quality tiers low / medium / high, chosen automatically from frame time, with an fps counter (`?fps=1`). Budgets in ARCHITECTURE.md are checked by `node tools/budget.mjs`. Last full run (before landmarks were added): everything inside budget except first load at medium, 1264 KB against 1200 KB; the far radius was then trimmed and needs re-measuring. |
| The city | 2.3 km x 2 km around the Cathedral in 72 chunks, each in a near and a far version, streamed as you move. About 7,800 buildings with real outlines and LiDAR heights, hipped or gabled roofs, brick / render / stone / slate colours, shopfronts on shopping streets. Real river, leats, parks, lawns and paths. |
| Cathedral | Hand-modelled: two Norman towers, long lead roof, west front with image screen and great window, flying buttresses, pinnacles, Lady Chapel, Chapter House. |
| Trees | About 6,400 from LiDAR, hand-drawn per season onto one atlas (bare in winter), swaying with the wind. |
| Movement | Walk with keyboard, mouse or touch joystick; solid walls, river edge and landmark walls; smooth pull-up to a city view and back; tap or click to be put down somewhere else. Automated tests (`tools/playtest-walk.mjs`) pass, including a collision-checked 637 m walk from the Cathedral to the Quay. |
| Live Exeter | Europe/London clock, computed sun and moon positions, season from the date, live weather from Open-Meteo (verified working on 18 Dec) with rain, snow, cloud, fog, wind and wet streets. If the weather service fails it uses the last reading, then a clearly labelled "typical for the month". The provider is one small function in `src/live/weather.js`. A "Time & weather" panel overrides everything for testing. |
| Life | People walking the mapped streets and paths (umbrellas in rain, fewer at night and in rain), gulls (more near the river), street lamps with a night glow, street-name plates and place-name boards (text only, names exactly as in OpenStreetMap). |
| Sound | Generated in the browser: wind, rain, river, gulls, footsteps. Off until the Sound button is tapped. |
| Credits | Shown in the app (Credits button) from `manifest.json` plus the weather source; full table in CREDITS.md. |

## What's rough

- **Other landmarks** (Guildhall, St Martin's, Mol's, Custom House, Castle gatehouse, Quay sheds) were being modelled when this
  was written. See "In progress" below. Until they land those sites show ordinary generated buildings.
- **Cathedral details**: door colour too red (should be dark oak); image-screen figures read as small windows from a distance;
  stone a little cool under overcast light. Checked against photos once, by eye.
- **No shop or cafe names**: the OpenStreetMap route that works from the build machine (Overture) leaves out point features.
  Fix: run `node tools/fetch-osm.mjs` somewhere that can reach overpass-api.de, then `node tools/build-world.mjs`.
- **No vehicles**, no interiors, trees are not solid, people can brush through each other.
- **Street lamps are mostly generated**, not surveyed. Gardens are inferred.
- **Mid-zoom camera** in narrow streets can hide the walker behind a roof edge.
- **133 mapped paths are crossed by a wall somewhere**, nearly all at the map edge (`CUTS=1 node tools/playtest-walk.mjs route`
  lists them); one central one, a footway near (7,-23) by the Cathedral.
- **No trees in the pulled-up city view** (far chunks carry no tree data).
- **Bridges and passages under buildings** are flat ground, not modelled structures.
- Winter tree wash shows as stipple at low pixel ratios.

## Not tested (could not be, from the build machine)

- A real phone or any real GPU: the build machine renders in software at 3 to 18 fps, so frame rate, heat, battery and
  touch feel are unknown. The budgets are the stand-in.
- iOS Safari gestures; sound on a real device (only "runs without errors" was checked).
- The automatic quality switch under real frame times.

## In progress when this was written

- Landmark models, in priority order: Guildhall, St Martin's + Mol's, Custom House, Castle gatehouse, Quay sheds, House That
  Moved. Files: `landmarks/*.mjs`, registered in `landmarks/index.mjs`, baked by `node tools/build-world.mjs`.
- An independent playtest at phone and desktop size (`docs/playtest1/`).

## What's next

1. Finish and check the landmarks above against reference photos; fix the Cathedral details.
2. Fix what the independent playtest finds; then loop: play, list the ten weakest things, fix, repeat.
3. Re-run `node tools/budget.mjs` after landmarks.
4. Bake landmark colliders in the build instead of deriving them at load.
5. Trees in the city view; bridges; shop names (needs Overpass).

## Questions for the owner

1. **Environment Agency LiDAR direct**: needs two hosts approved for the build machine (environment.data.gov.uk and
   api.agrimetrics.co.uk). Until then terrain and heights come from the same EA LiDAR via the Exeter-3D-City-Model repo.
2. **Open-Meteo's free tier is for non-commercial use.** Fine for now; a public or commercial launch needs their paid plan
   or another provider.
3. It would be courteous to tell the author of Exeter-3D-City-Model before any public launch.
