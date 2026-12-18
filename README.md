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

Controls: drag to look, W A S D or arrow keys to walk (left thumb stick on a phone), and the button on screen to rise up over
the city. "Time & weather" changes the hour, season and weather for testing; "Sound" is off until tapped.

Useful address options: `?t=18.5` hour, `?date=2026-06-21`, `?weather=clear|cloud|rain|storm|fog|snow|wind`,
`?quality=low|medium|high`, `?fps=1`, `?pos=x,z`, `?view=city`.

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
