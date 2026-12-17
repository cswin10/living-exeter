// Debug only: crude oblique software render of baked chunk meshes (flat shaded, baked ink edges drawn).
//   node tools/lib/debug-render.mjs <dataDir> <cx_cz[,cx_cz...]> <out.png> [centreX centreZ radius] [lo]
import fs from 'node:fs';
import { PNG } from 'pngjs';
import { unpackChunk } from '../../shared/chunkfile.mjs';
import { PALETTE } from '../../shared/palette.mjs';
const [dir, keys, out, cxs, czs, rs, lod = 'hi'] = process.argv.slice(2);
const W = 1400, H = 1000, img = new PNG({ width: W, height: H }), zb = new Float32Array(W * H).fill(-Infinity);
for (let i = 0; i < W * H; i++) { img.data[i * 4] = 236; img.data[i * 4 + 1] = 230; img.data[i * 4 + 2] = 216; img.data[i * 4 + 3] = 255; }
const tris = [];
for (const k of keys.split(',')) {
  const b = fs.readFileSync(`${dir}/chunks/${k}.${lod}.bin`), c = unpackChunk(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  for (const m of c.json.meshes) { const p = c.get(m.attrs.position), n = c.get(m.attrs.normal), pm = c.get(m.attrs.pm), e = c.get(m.attrs.edge);
    for (let t = 0; t < m.count / 3; t++) { const v = []; for (let j = 0; j < 3; j++) { const i = t * 3 + j; v.push([m.origin[0] + p[i * 3] * 0.02, m.origin[1] + p[i * 3 + 1] * 0.02, m.origin[2] + p[i * 3 + 2] * 0.02, e[i * 3], e[i * 3 + 1], e[i * 3 + 2]]); }
      tris.push({ v, n: [n[t * 9] / 127, n[t * 9 + 1] / 127, n[t * 9 + 2] / 127], pal: pm[t * 12], sh: pm[t * 12 + 1] / 200, kind: pm[t * 12 + 3] }); } }
}
let cx = +cxs, cz = +czs, R = +rs || 130;
if (!Number.isFinite(cx)) { cx = 0; cz = 0; let n = 0; for (const t of tris) { cx += t.v[0][0]; cz += t.v[0][2]; n++; } cx /= n; cz /= n; }
let cy = 0, n = 0; for (const t of tris) if (Math.hypot(t.v[0][0] - cx, t.v[0][2] - cz) < R) { cy += t.v[0][1]; n++; } cy = n ? cy / n : 0;
// camera: from the south-west, looking north-east, 40 degrees down (orthographic)
const az = -Math.PI * 0.22, el = 0.7, ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el), S = W / (2.2 * R);
const proj = (p) => { const x = p[0] - cx, y = p[1] - cy, z = p[2] - cz, rx = x * ca - z * sa, rz = x * sa + z * ca; return [W / 2 + rx * S, H / 2 + (rz * se - y * ce) * S, rz * ce + y * se]; };
const L = [0.45, 0.8, 0.4];
for (const t of tris) {
  if (Math.hypot(t.v[0][0] - cx, t.v[0][2] - cz) > R * 1.5) continue;
  const [a, b, c] = t.v.map(proj), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-6) continue;
  const hex = PALETTE[t.pal][1], lit = (0.55 + 0.45 * Math.max(0, t.n[0] * L[0] + t.n[1] * L[1] + t.n[2] * L[2])) * t.sh;
  const col = [1, 3, 5].map(i => Math.min(255, parseInt(hex.slice(i, i + 2), 16) * lit));
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const w0 = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area, w1 = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area, w2 = 1 - w0 - w1;
    if (w0 < 0 || w1 < 0 || w2 < 0) continue;
    const d = a[2] * w0 + b[2] * w1 + c[2] * w2; if (d <= zb[y * W + x]) continue; zb[y * W + x] = d;
    // baked edge attribute: component j interpolates to 0 on a drawable edge
    const e = Math.min(t.v[0][3] * w0 + t.v[1][3] * w1 + t.v[2][3] * w2, t.v[0][4] * w0 + t.v[1][4] * w1 + t.v[2][4] * w2, t.v[0][5] * w0 + t.v[1][5] * w1 + t.v[2][5] * w2) / 255;
    const px = Math.abs(area) > 0 ? e * Math.sqrt(Math.abs(area)) : 1, ink = px < 1.1 ? 0.25 : 1, o = (y * W + x) * 4;
    img.data[o] = col[0] * ink; img.data[o + 1] = col[1] * ink; img.data[o + 2] = col[2] * ink;
  }
}
fs.writeFileSync(out, PNG.sync.write(img)); console.log('wrote', out, tris.length, 'tris');
