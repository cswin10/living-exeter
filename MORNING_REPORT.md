# Morning report — Living Exeter

Written 18 December 2026, around midday UTC.

## Read this first: the night did not go to plan

About an hour after you went to bed, the six helpers I had running in parallel used up the account's five-hour usage
allowance (roughly 23:30 UTC). Everything stopped until you sent "please continue" the next morning at about 10:00 UTC.
So this is the result of **about one hour last night plus about two hours this morning**, not a full night.
Since restarting I have kept to two helpers at a time and done more of the work myself.

All eight stages now exist and have been through one independent playtest and one round of fixes. The "play it, list the
ten weakest things, fix them, repeat" loop has been round once, not several times.

## How to see it

1. **Private page (only you can open it):** https://claude.ai/artifact/2USEPGfyWEmAB8NDkP3Pj3
   I could not open this page from the build machine, so it is **untested there**. Two known differences from running it
   yourself: live weather is blocked by that host (it will say "typical for December (live weather unavailable)"), and
   the address options (`?t=`, `?weather=` …) do not work there; use the "Time & weather" button instead.
2. **Run it yourself** (this is the tested route). You need Node 20 or newer.

   ```bash
   git clone https://github.com/cswin10/living-exeter.git
   ```

   ```bash
   cd living-exeter
   ```

   ```bash
   git checkout claude/optimistic-thompson-3463fp
   ```

   ```bash
   npm install
   ```

   ```bash
   npm run dev
   ```

   Open the "Local" address it prints. For a phone on the same Wi-Fi, open the "Network" address.
   Controls are in README.md.

## Screenshots of the route

Columns: day, dusk, night, rain. Full-size images are in `docs/report/`.

![Cathedral Green, High Street, Guildhall portico](docs/report/route-sheet-1.jpg)
![Gandy Street, Castle Street, the Quay](docs/report/route-sheet-2.jpg)

Landmarks checked against photos: `docs/stage6/`. Pull-up camera: `docs/stage3/`. Trees by season: `docs/stage2/`.
The independent playtester's screenshots (phone and desktop): `docs/playtest1/`.

## What works

- **The walk from the Cathedral to the Quay.** An automated test walks the 637 m along real mapped streets with full
  collisions and passes. The independent playtester then spent an hour trying to get stuck, walk through walls, fall
  through the ground, enter the river and leave the map, at phone and desktop size, and could not.
- **Controls:** keyboard and mouse on desktop; joystick, look, pinch and double-tap on touch (tested with simulated touch
  events, not a real finger). Smooth pull-up from eye level to a view of the whole city and back.
- **The look:** ink and wash with warm light and glowing windows. Day, dusk, night and rain are all readable.
- **The city:** about 7,800 real building outlines with LiDAR heights, real streets, river, parks and paths, 6,400 trees
  (bare in winter, drawn per season), loaded in chunks.
- **Landmarks modelled by hand and compared with photos:** the Cathedral, Guildhall, St Martin's, Mol's Coffee House,
  the Custom House, the Castle gatehouse, the Quay warehouses and the Transit Shed.
- **Live Exeter:** the real clock, sun and moon position, season, and live weather from Open-Meteo, confirmed working
  this morning (it read 8° and overcast). Rain, snow, fog, wind and wet streets. If the weather service fails it says so
  and uses a labelled typical value. The source is one small function to swap.
- **Life:** people on the streets (more at midday, fewer at night and in rain, umbrellas when it rains), gulls (more by
  the river), street lamps that glow after dark, lit windows, moving water, street-name plates and place-name boards.
- **Sound:** generated wind, rain, river, gulls and footsteps, off until tapped.
- **Speed budgets:** all met on the final data. Worst case on the highest setting is 92 draw calls and 146,000
  triangles; first load is 1,065 KB; 177 KB of code. There is an automatic quality setting and an fps counter.
- **Credits** are shown in the app. No Google data, no invented places, no opening hours, no logos.

## What doesn't, or is weak (honest list)

1. **High Street, Gandy Street and Castle Street look like "a town", not unmistakably Exeter.** Building outlines and
   heights are real, but the fronts are generated. Only the landmarks carry the likeness. This is the biggest gap.
2. **No shop or cafe names.** The only OpenStreetMap route that worked from the build machine leaves them out, and I would
   not guess. Signs show streets, churches, parks, named buildings.
3. **The Quay has no proper quay wall**; the paving slopes into the river.
4. **The city view is plain**: no trees, no labels, and at night only the Cathedral is lit.
5. **Kerb lines are soft and blobby** (I halved the wobble, but the underlying ground map is 1 m per pixel).
6. **Cathedral west front**: the rows of statues read as small windows.
7. **Mol's neighbour** (the white gabled building) is a plain block, which spoils the classic view.
8. **No vehicles, no interiors, no boats.** Trees are not solid. Bridges are flat ground.
9. **Rain is modest**; snow does not settle.
10. House That Moved and St Mary Steps were not modelled.

## What I decided (full list in DECISIONS.md)

- OpenStreetMap is taken through the Overture Maps open-data release, because the usual OpenStreetMap server refused
  connections from the build machine. Only the OpenStreetMap-sourced parts are used.
- Terrain and heights are Environment Agency LiDAR, but taken via the Exeter-3D-City-Model project rather than directly,
  because the Agency's download sites are not on the build machine's allowed list (that needs your approval).
- Outlines are baked into the models rather than drawn as extra geometry: this is the cheap outline method.
- How busy the streets are follows a generic daily rhythm, not real footfall data.
- Street lamps are mostly generated along streets (few are mapped). Gardens are inferred.
- After the usage-limit stall: never more than two helpers at once.

## What I could not test

- **A real phone, or any real graphics chip.** The build machine draws in software at 3 to 18 frames a second. Frame
  rate, heat, battery, and how the touch controls feel are all unknown. The budgets are the stand-in.
- **The private page** inside Claude (see above).
- **Sound by ear.** I only confirmed it starts and runs without errors.
- iPhone Safari gestures; the automatic quality switch under real frame times.

## Three things only you can do

1. Try it on your phone and tell me how it runs and feels. That is the single most useful next step.
2. Decide whether to allow the build machine to reach the Environment Agency download sites
   (environment.data.gov.uk and api.agrimetrics.co.uk), so LiDAR can come directly from them.
3. Open-Meteo's free weather service is for non-commercial use only. Fine for now; it matters if this goes public.

Nothing was spent, nothing was made public, nobody was contacted, and no other project was touched.
