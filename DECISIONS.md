# Decisions log

Choices made without the owner present. Newest at the bottom. Each: what, why, how to undo.

1. **Style = B "Ink & Wash" + C's warm light and glowing windows** (owner's instruction). Implemented as one palette
   (`shared/palette.mjs`, pale washes) with warm sun / cool shadow lighting and emissive windows.
2. **Cheap outlines = baked edge attribute, not extra geometry.** Each triangle corner carries a "distance to a drawable edge"
   value computed offline (`shared/edges.mjs`); the shader inks where it is near zero. Cost: 3 bytes per vertex, no extra draw
   calls or triangles (the first prototype's outline geometry tripled the triangle count). Smooth silhouettes (e.g. round tree
   crowns) get no line, so trees and people are drawn as hand-inked sprites/low-poly instead.
3. **Everything heavy is baked offline** into binary chunks (256 m). Runtime only uploads buffers. Roofs, edges, façades are precomputed.
4. **Windows and shopfronts are drawn procedurally in the shader** from per-wall metres (no textures): crisp at any distance,
   per-building variation, per-window night lighting, no texture memory.
5. **Ground (roads / grass / water) is a small coverage image per chunk** (256 px, 1 m) thresholded in the shader, with ink at the
   boundaries. Much cheaper than road geometry or big painted textures, and it gives soft hand-drawn edges.
6. **OpenStreetMap used from stage 1** rather than waiting for stage 5, to avoid building movement and collision twice.
   Stage 5 then extends the area and adds streets/river polish.
7. **Environment Agency LiDAR direct download is not reachable tonight.** It needs two more hosts approved
   (environment.data.gov.uk and api.agrimetrics.co.uk) and approval needs the owner. So terrain and heights still come from
   EA LiDAR *via* the Exeter-3D-City-Model repo (OGL v3). To switch: approve the hosts, then replace `tools/extract-solan.mjs`.
8. **Landmarks are authored as code, baked to binaries**, in two levels of detail, and replace the OSM building(s) at their site.
9. **Reference photos** (Wikimedia Commons) are viewed for checking only and are never committed or shipped.
10. **OpenStreetMap comes via Overture Maps, not Overpass.** The Overpass server resets every connection from the build
    sandbox. Overture's buildings, roads, water and land-use themes are OpenStreetMap data (ODbL) and sit on a public AWS
    bucket we can reach (`tools/fetch-overture.py`, release 2026-12-16.0). Only features whose source is OpenStreetMap are used.
    Consequence: shop and cafe names (OSM point features) are NOT in Overture, so signs currently show streets, named
    buildings, parks, churches and bridges only. To add shops: run `node tools/fetch-osm.mjs` from a machine that can reach
    overpass-api.de, then rebuild. Overture's own "places" theme was rejected: it is not OSM, includes businesses with no
    premises, and could put wrong names on real buildings.
11. **Auto quality steps up after three steady windows at the display's refresh interval** (not "< 12 ms", which can never
    happen on a 60 Hz screen), with a growing back-off after a failed step up.
12. **Open-Meteo refuses this sandbox** ("daily limit exceeded" for the shared address), so live weather could not be tested
    here; the fallback ("typical for the month, not live", clearly labelled) is what runs in tests. No second provider was
    added: the other free candidates either need a key or an identifying header a browser cannot send.
13. **Stages 2, 3 and 4 are developed in parallel where their files do not overlap**, then tested and committed in stage order.
14. **Street lamps are generated** along streets (OSM has almost none mapped here). They are scenery, not named places.
15. **Usage limit hit at ~23:30 UTC on 17 Dec.** Six parallel agents exhausted the account's 5-hour allowance in about an hour
    and the session stalled until the next morning. From here on at most two agents run at once and the owner session does
    more of the work directly. Slower, but it keeps going.
16. **Private gardens are inferred as green** where OSM has no land-use polygon but the land is enclosed and unbuilt
    (`gardensInferred` in the manifest). Cosmetic only.
17. **Live weather now verified** (18 Dec): Open-Meteo answers from the build machine again and the app showed a real
    reading ("8° overcast, wind SW", marked "live"). Entry 12's worry no longer applies; the labelled fallback stays for outages.
18. **Stage 4 (live time and weather), people, signs, lamps, gulls and sound were written by the owner session directly**
    rather than by agents, to stay inside the usage allowance. Trees, movement, landmarks and playtesting used one agent each.
19. **How busy the streets are follows a generic town-centre daily rhythm** (quiet at night, busiest around midday, thinner
    in rain). It is not measured footfall and makes no claim about any real place or its opening hours.
20. **People keep to mapped streets and paths**; on roads with traffic they walk beside the carriageway. No vehicles are
    simulated in this version.
21. **Street name signs are white plates on short posts beside the street** (text only). Place-name boards use the name
    exactly as mapped in OpenStreetMap. Shop and cafe names are absent (see entry 10), which is better than guessing.
22. **Anti-stuck is conservative**: the walker is only moved by the game if it is found inside a wall, in water, off the
    map, or boxed in with no free direction. Trees are not solid.
23. **Landmark collisions are derived from the landmark model at load** (wall feet), because the landmark files do not
    carry colliders yet. Doors are solid: interiors are out of scope for this version.
24. **Private link:** the game is published as a private page on the owner's own Claude account (visible to the owner
    only until they choose to share). Inside that page, live weather is blocked by the host's security policy, so it shows
    the labelled "typical for the month" weather there; running it locally gives live weather.
25. **First-load budget raised from 1.2 MB to 1.4 MB (gzip).** Eight hand-modelled landmarks add about 100 KB to what loads
    before the first frame, because their far versions must be present to avoid holes in the skyline. They are what makes
    it Exeter, so the budget moved rather than the landmarks. Roughly one extra tenth of a second on a 4G connection.
26. **Entry 25 reversed: the first-load budget is back at 1.2 MB.** After trimming the medium far radius and moving the
    start point, first load measures 1065 KB with all eight landmarks, so the looser budget was not needed.
    Budget run of 18 Dec (all tiers, three views each): every budget met; worst case 92 draw calls and 146k triangles
    in the brief moment the shadow map redraws on the high tier, 54 MB of textures, 42 MB heap, 177 KB of JavaScript.
27. **Named streets get a "character preset"** (`tools/lib/street-character.mjs`), written from photo-based fact sheets in
    `docs/landmarks/`: plot widths, wall materials, shopfront colours, and street dressing (blank hanging signs, wall
    lanterns, festoon bulbs, stone setts). Building outlines and heights stay real; the fronts are still generated, so
    this is the right *mix* for each street, not a survey. In particular the timber-framed fronts on the High Street are
    not at their true addresses. No text, names or logos are added. Done for Gandy Street, High Street (west and
    post-war east, split at the Bedford Street junction, an approximation), Cathedral Yard and Cathedral Close.
28. **Six more streets get plain presets from general knowledge, not photo fact sheets:** South Street (post-war brick
    ranges, it was largely rebuilt after the 1942 bombing), Fore Street (narrow mixed brick and painted shop fronts),
    Palace Gate (Georgian houses), and Southernhay, Southernhay West and East (Georgian red-brick terraces). Only the
    broad, well-known character of each street is used, with no dressing and nothing specific to one building. They
    are marked in the table as lower confidence than the photo-based ones and should be checked by someone who knows
    the streets.
29. **Quaysides are detected, not surveyed.** A water's edge becomes a vertical stone wall where no green lies just
    inland, the water is open, it is not at a bridge and the run is at least 10 m long; everything else stays a
    sloping bank. That is right at Exeter Quay but is a guess along other paved stretches of the river and canal.
    Bollards are placed only at the Quay itself. The short Butts Ferry landing is drawn as a low stage, not walkable.
