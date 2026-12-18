# Living Exeter

A stylised, living 3D digital twin of central Exeter, UK, for phone and desktop browsers: real streets, buildings, river and
terrain, drawn in ink and wash, with the real time of day and live weather.

- [WORLD_STATE.md](WORLD_STATE.md): what works, what's rough, what's next (start here)
- [ARCHITECTURE.md](ARCHITECTURE.md): how it is put together, data formats, performance budgets
- [DECISIONS.md](DECISIONS.md): choices made along the way and why
- [CREDITS.md](CREDITS.md): data sources and licences

## Run it

The built city data is committed, so this is all you need (Node 20 or newer):

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints (normally http://localhost:5173). On a phone on the same Wi-Fi, open the "Network" address.

**Controls, desktop:** W A S D or the arrow keys walk (Shift runs), drag to look, mouse wheel pulls up over the city.
V, Tab, double-click or the "City view" button jumps between walking and the city view. In the city view drag to pan,
right-drag to rotate, click to put the walker down, double-click to walk there.

**Controls, phone:** left half of the screen is a joystick, right half looks around. Pinch to pull up, double-tap for
the city view; there, one finger pans, tap puts the walker down, double-tap flies down.

"Time & weather" changes the hour, season and weather for testing; "Sound" is off until tapped.

Useful address options: `?t=18.5` hour, `?date=2026-06-21`, `?weather=clear|cloud|rain|storm|fog|snow|wind`,
`?quality=low|medium|high`, `?fps=1`, `?pos=x,z`, `?view=city`, `?zoom=0..1`.

## Rebuild the city data (only if you change the pipeline)

```bash
git clone --depth 1 https://github.com/petersolan/Exeter-3D-City-Model.git .cache/solan
```

```bash
node tools/extract-solan.mjs
```

```bash
pip install pyarrow requests shapely && python3 tools/fetch-overture.py
```

```bash
node tools/build-world.mjs
```

## Checks

```bash
node tools/budget.mjs
```

measures draw calls, triangles, memory and download size against the budgets (needs Playwright with Chromium).
`node tools/shot.mjs out.png "t=13&weather=rain"` takes a screenshot from a running dev server.
`node tools/playtest-walk.mjs torture|route|input|pullup` runs the automated walking tests against it.
