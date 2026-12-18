// Debug only: crop + magnify the overview picture.  node tools/lib/debug-crop.mjs x0 z0 w h scale out.png [overview.png]
import fs from 'node:fs'; import { PNG } from 'pngjs';
const [x0, z0, w, h, sc, out, src = '.cache/debug/overview.png'] = process.argv.slice(2); const S = +sc, W = +w, H = +h;
const img = PNG.sync.read(fs.readFileSync(src)), ox = +x0 + 1280, oz = +z0 + 1024, o = new PNG({ width: W * S, height: H * S });
for (let j = 0; j < H * S; j++) for (let i = 0; i < W * S; i++) { const sx = ox + Math.floor(i / S), sz = oz + Math.floor(j / S), d = (j * W * S + i) * 4;
  if (sx < 0 || sz < 0 || sx >= img.width || sz >= img.height) { o.data[d + 3] = 255; continue; } const s = (sz * img.width + sx) * 4; for (let k = 0; k < 4; k++) o.data[d + k] = img.data[s + k]; }
fs.writeFileSync(out, PNG.sync.write(o));
