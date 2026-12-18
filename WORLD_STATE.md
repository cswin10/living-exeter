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
| Speed | Quality tiers low / medium / high, chosen automatically from frame time, with an fps counter (`?fps=1`). Budgets in ARCHITECTURE.md are checked by `node tools/budget.mjs`. Last full run (18 Dec, final data): every budget met; first load 1065 KB. |
| The city | 2.3 km x 2 km around the Cathedral in 72 chunks, each in a near and a far version, streamed as you move. About 7,800 buildings with real outlines and LiDAR heights, hipped or gabled roofs, brick / render / stone / slate colours, shopfronts on shopping streets. Real river, leats, parks, lawns and paths. |
| Landmarks | Eight hand-modelled and compared with photos. Cathedral: two Norman towers, long lead roof, west front with image screen and great window, flying buttresses, pinnacles, Lady Chapel, Chapter House. |
| Trees | About 6,400 from LiDAR, hand-drawn per season onto one atlas (bare in winter), swaying with the wind. |
| Movement | Walk with keyboard, mouse or touch joystick; solid walls, river edge and landmark walls; smooth pull-up to a city view and back; tap or click to be put down somewhere else. Automated tests (`tools/playtest-walk.mjs`) pass, including a collision-checked 637 m walk from the Cathedral to the Quay. |
| Live Exeter | Europe/London clock, computed sun and moon positions, season from the date, live weather from Open-Meteo (verified working on 18 Dec) with rain, snow, cloud, fog, wind and wet streets. If the weather service fails it uses the last reading, then a clearly labelled "typical for the month". The provider is one small function in `src/live/weather.js`. A "Time & weather" panel overrides everything for testing. |
| Life | People walking the mapped streets and paths (umbrellas in rain, fewer at night and in rain), gulls (more near the river), street lamps with a night glow, street-name plates and place-name boards (text only, names exactly as in OpenStreetMap). |
| Sound | Generated in the browser: wind, rain, river, gulls, footsteps. Off until the Sound button is tapped. |
| Credits | Shown in the app (Credits button) from `manifest.json` plus the weather source; full table in CREDITS.md. |

## What's rough

Ranked, most damaging first (from the independent playtest of 18 Dec, `docs/playtest1/`, and the owner's own review):

1. **Ordinary streets do not yet read as Exeter.** High Street, Gandy Street, Castle Street: real outlines and heights, but
   generated fronts. Only the landmarks carry the likeness. Ideas: per-street character (Gandy Street narrower, lower,
   colourful), more landmark fronts, real shop names.
2. **No shop or cafe names**: the OpenStreetMap route that works from the build machine (Overture) leaves out point
   features. Fix: run `node tools/fetch-osm.mjs` somewhere that can reach overpass-api.de, then `node tools/build-world.mjs`.
3. **The Quay has no quay wall**; terrain slopes into the river. Needs a flattened quay and a wall in the pipeline.
4. **City view is plain**: no trees (far chunks carry no tree data), no labels, and at night only landmarks are lit.
5. **Kerb lines are blobby**: the ground coverage image is 1 m per pixel. Wobble was halved; a 0.5 m image would help more.
6. **Cathedral**: image-screen statues read as small windows. Checked against photos once, by eye.
7. **Mol's neighbour** is a plain block; House That Moved and St Mary Steps are not modelled.
8. **No vehicles, interiors or boats**; trees are not solid; bridges and passages under buildings are flat ground.
9. Rain is modest; snow does not settle. Winter tree wash shows as stipple at low pixel ratios.
10. Mid-zoom camera in narrow streets can hide the walker behind a roof edge. A touch that starts on a HUD button can
    nudge the walker. `THREE.Clock` deprecation warning on load.
- 133 mapped paths are crossed by a wall somewhere, nearly all at the map edge (`CUTS=1 node tools/playtest-walk.mjs route`).
- Street lamps are mostly generated, not surveyed. Gardens are inferred.

## Not tested (could not be, from the build machine)

- A real phone or any real GPU: the build machine renders in software at 3 to 18 fps, so frame rate, heat, battery and
  touch feel are unknown. The budgets are the stand-in.
- iOS Safari gestures; sound on a real device (only "runs without errors" was checked).
- The automatic quality switch under real frame times.

## Done since the first version of this file

- Landmarks: Guildhall, St Martin's, Mol's, Custom House, Castle gatehouse, Quay warehouses, Transit Shed (`landmarks/*.mjs`,
  fact sheets in `docs/landmarks/`, checks in `docs/stage6/`).
- Independent playtest 1 and its fixes (signs off the road, phone HUD, season weather, night shop glow, rain).
- Budget run: all met (see DECISIONS.md entry 26). Route walk test passes on the final data.
- Private page for the owner: built with `npm run build && node tools/pack-site.mjs` (binary data as base64 text, because
  the host serves only text and images). Link in MORNING_REPORT.md.

## What's next

1. A real phone test by the owner; tune quality tiers from what it shows.
2. Loop again: play, list the ten weakest (start from "What's rough"), fix, repeat.
3. Street character for High Street and Gandy Street; quay wall; city-view trees and night lights.
4. Bake landmark colliders in the build instead of deriving them at load.
5. Shop names (needs Overpass); LiDAR direct from the Environment Agency (needs hosts approved).

## Questions for the owner

1. **Environment Agency LiDAR direct**: needs two hosts approved for the build machine (environment.data.gov.uk and
   api.agrimetrics.co.uk). Until then terrain and heights come from the same EA LiDAR via the Exeter-3D-City-Model repo.
2. **Open-Meteo's free tier is for non-commercial use.** Fine for now; a public or commercial launch needs their paid plan
   or another provider.
3. It would be courteous to tell the author of Exeter-3D-City-Model before any public launch.
