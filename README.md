# Living Exeter

A stylised, living 3D digital twin of Exeter, UK, for phone and desktop browsers.
See [WORLD_STATE.md](WORLD_STATE.md) for what works, what's rough and what's next, and [CREDITS.md](CREDITS.md) for data licences.

```bash
npm install
git clone --depth 1 https://github.com/petersolan/Exeter-3D-City-Model.git .cache/solan
node tools/extract-solan.mjs && node tools/build-preview.mjs
npm run dev      # then open /?style=a|b|c&time=day|dusk
```
