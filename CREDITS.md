# Data sources, licences and credits

Status key: **in use** = data from this source is in the current build; **planned** = approved in principle, not fetched yet.

| Source | What we use | Licence | Required credit | Status |
|---|---|---|---|---|
| Environment Agency National LiDAR Programme (1 m composite DTM/DSM, 2022) | Terrain; building and tree heights (via the model below) | Open Government Licence v3.0 | © Environment Agency copyright and/or database right 2022. All rights reserved. | in use (derived) |
| [petersolan/Exeter-3D-City-Model](https://github.com/petersolan/Exeter-3D-City-Model) | Terrain tiles, building blocks with heights, tree crowns | Code: MIT (© 2026 Peter S). Data: derived from the sources its README lists (EA LiDAR OGL v3; OS OpenData OGL v3; Copernicus Sentinel) | Credit the project and its upstream sources | in use |
| Ordnance Survey OpenData (via the model above) | Indirect (used in that model's processing) | OGL v3.0 | Contains OS data © Crown copyright and database right 2026 | in use (indirect) |
| OpenStreetMap, obtained through the [Overture Maps Foundation](https://overturemaps.org) open data release 2026-12-16.0 (only the themes that come from OpenStreetMap: buildings, transportation, base) | Building outlines, streets and paths, river and water, green space, street names, names of places mapped in OSM | ODbL 1.0 | © OpenStreetMap contributors; Overture Maps Foundation | in use |
| Open-Meteo | Live weather for Exeter | Data CC BY 4.0; free API tier is non-commercial only | Weather data by Open-Meteo.com | in use (falls back to a clearly labelled "typical for the month" if it cannot be reached) |

## Notes and cautions
- Overture's "places" theme (business listings from Meta, Microsoft and others) is **not used**: it mixes sources and licences
  and is not reliable enough for real names. Every place name in the app comes from OpenStreetMap; nothing is invented, and
  no opening hours are shown.
- Street lamps are mostly generated along streets (only a handful are mapped); private gardens are inferred as green where
  OSM marks residential land. Both are scenery, flagged in `public/data/manifest.json`.
- Reference photographs (Wikimedia Commons / Geograph, various CC licences) were looked at to model landmarks. They are kept
  in a git-ignored folder and are not copied into the repository or the app.
- Sound is generated in the browser (no recordings).
- People in the scene are generic figures, not real individuals; how busy the streets are follows a generic daily rhythm, not measured footfall.
- The Exeter-3D-City-Model repository states "Data: see Attribution" rather than a single data licence. We credit every upstream
  source it names. Before any public launch it would be courteous, and safer, to tell the author we are using it.
- That project used OS National Geographic Database data for scoring only and does not redistribute it; its helper script lists
  Google/Bing imagery "for viewing only" in QGIS. Neither is in the data we take.
- **No Google Maps data or imagery is used anywhere in this project.**
- ODbL (OpenStreetMap) is share-alike for databases: if we publish a derived database we must offer it under ODbL too. Rendering a 3D world from it is a "produced work" and only needs the credit.
- Landmark models are original work, authored for this project.

## Software
three.js (MIT) · Vite (MIT) · build tools only: pmtiles (BSD-3), @mapbox/vector-tile (BSD-3), pbf (BSD-3), pngjs (MIT),
straight-skeleton (MIT wrapper around CGAL; used offline at build time, not shipped to players).
