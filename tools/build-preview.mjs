// Art-direction preview data: LiDAR-derived blocks around the Cathedral only.
// (Superseded by the chunk pipeline once OSM footprints are in.)
import fs from 'node:fs';
import { initRoofs, roofFor } from './lib/roofs.mjs';
await initRoofs();
const E = '.cache/extract', R = 420;
const B = JSON.parse(fs.readFileSync(`${E}/lidar_buildings.json`));
const T = JSON.parse(fs.readFileSync(`${E}/lidar_trees.json`));
const D = JSON.parse(fs.readFileSync(`${E}/dtm.json`));
const out = { buildings: [], trees: [], dtm: null };
let flat = 0;
for (const b of B) {
  if (b.area === 3386.2) continue; // Cathedral: hand-modelled landmark
  const ring = b.rings[0]; let cx = 0, cz = 0; for (const p of ring) { cx += p[0]; cz += p[1]; } cx /= ring.length; cz /= ring.length;
  if (Math.hypot(cx, cz) > R) continue;
  const r = roofFor(ring); if (!r) continue; if (!r.roof) flat++;
  out.buildings.push({ c: [+cx.toFixed(1), +cz.toFixed(1)], h: b.h, hp: b.hp95, ring: r.ring, roof: r.roof });
}
out.trees = T.filter(t => Math.hypot(t[0], t[1]) < R);
// crop DTM
const i0 = Math.floor((-R - 40 - D.x0) / D.step), i1 = Math.ceil((R + 40 - D.x0) / D.step), j0 = Math.floor((-R - 40 - D.z0) / D.step), j1 = Math.ceil((R + 40 - D.z0) / D.step);
const h = []; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) h.push(D.h[j * D.nx + i]);
out.dtm = { x0: D.x0 + i0 * D.step, z0: D.z0 + j0 * D.step, step: D.step, nx: i1 - i0 + 1, nz: j1 - j0 + 1, h };
fs.mkdirSync('public/data', { recursive: true });
fs.writeFileSync('public/data/preview.json', JSON.stringify(out));
console.log({ buildings: out.buildings.length, flat, trees: out.trees.length, kb: Math.round(fs.statSync('public/data/preview.json').size / 1024) });
