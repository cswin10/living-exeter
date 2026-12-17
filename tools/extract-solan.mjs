// Extracts EA-LiDAR-derived buildings, tree crowns and terrain from
// petersolan/Exeter-3D-City-Model (code MIT; data OGL v3 / see CREDITS) for a bbox,
// into .cache/extract/*.json in the local world frame.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { PNG } from 'pngjs';
import { toLocal, toLonLat, lon2tile, lat2tile, tile2lon, tile2lat } from '../shared/geo.mjs';

const SRC = '.cache/solan/site/data';
const OUT = '.cache/extract';
// local-metre bbox: west,north(z min),east,south(z max)
export const BBOX = { x0: -1280, z0: -1024, x1: 1024, z1: 1024 };
class FileSource { constructor(p){this.p=p;this.fd=fs.openSync(p,'r');} getKey(){return this.p;}
  async getBytes(o,l){const b=Buffer.alloc(l);fs.readSync(this.fd,b,0,l,o);return {data:b.buffer.slice(b.byteOffset,b.byteOffset+l)};} }

const [lonW, latN] = toLonLat(BBOX.x0, BBOX.z0);
const [lonE, latS] = toLonLat(BBOX.x1, BBOX.z1);

async function vector(file, layer, z, onFeature) {
  const pm = new PMTiles(new FileSource(`${SRC}/${file}`));
  const tx0 = Math.floor(lon2tile(lonW, z)), tx1 = Math.floor(lon2tile(lonE, z));
  const ty0 = Math.floor(lat2tile(latN, z)), ty1 = Math.floor(lat2tile(latS, z));
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
    const t = await pm.getZxy(z, tx, ty); if (!t) continue;
    let buf = Buffer.from(t.data); if (buf[0] === 0x1f) buf = zlib.gunzipSync(buf);
    const l = new VectorTile(new PbfReader(buf)).layers[layer]; if (!l) continue;
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i);
      const rings = f.loadGeometry().map(r => r.map(p => {
        const lon = tile2lon(tx + p.x / l.extent, z), lat = tile2lat(ty + p.y / l.extent, z);
        return toLocal(lon, lat).map(v => Math.round(v * 100) / 100);
      }));
      onFeature(f.properties, rings, f.type);
    }
  }
}

fs.mkdirSync(OUT, { recursive: true });
const buildings = [];
await vector('buildings.pmtiles', 'buildings', 16, (p, rings) => {
  buildings.push({ h: p.height_median_m, hp95: p.height_p95_m, hmax: p.height_max_m, area: p.area_m2, rings });
});
fs.writeFileSync(`${OUT}/lidar_buildings.json`, JSON.stringify(buildings));

const trees = []; const seen = new Set();
await vector('trees.pmtiles', 'trees', 16, (p, rings) => {
  const r = rings[0]; let cx = 0, cz = 0; for (const q of r) { cx += q[0]; cz += q[1]; } cx /= r.length; cz /= r.length;
  if (cx < BBOX.x0 || cx > BBOX.x1 || cz < BBOX.z0 || cz > BBOX.z1) return;
  const k = `${Math.round(cx / 2)}_${Math.round(cz / 2)}`; if (seen.has(k)) return; seen.add(k);
  trees.push([+cx.toFixed(1), +cz.toFixed(1), p.height_p95_m, p.crown_diameter_m]);
});
fs.writeFileSync(`${OUT}/lidar_trees.json`, JSON.stringify(trees));

// Terrain: sample z15 mapbox-encoded DTM tiles to a 4 m grid (bilinear).
const Z = 15, tiles = new Map();
const tile = (tx, ty) => { const k = tx + '/' + ty; if (!tiles.has(k)) { const p = `${SRC}/terrain/${Z}/${tx}/${ty}.png`; tiles.set(k, fs.existsSync(p) ? PNG.sync.read(fs.readFileSync(p)) : null); } return tiles.get(k); };
const px = (gx, gy) => { const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256); const t = tile(tx, ty); if (!t) return NaN; const i = ((gy - ty * 256) * 256 + (gx - tx * 256)) * 4; return -10000 + (t.data[i] * 65536 + t.data[i + 1] * 256 + t.data[i + 2]) * 0.1; };
const STEP = 4, nx = (BBOX.x1 - BBOX.x0) / STEP + 1, nz = (BBOX.z1 - BBOX.z0) / STEP + 1;
const H = new Float32Array(nx * nz); let lo = 1e9, hi = -1e9, bad = 0;
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const [lon, lat] = toLonLat(BBOX.x0 + i * STEP, BBOX.z0 + j * STEP);
  const fx = lon2tile(lon, Z) * 256 - 0.5, fy = lat2tile(lat, Z) * 256 - 0.5; const x = Math.floor(fx), y = Math.floor(fy), u = fx - x, v = fy - y;
  const h = (px(x, y) * (1 - u) + px(x + 1, y) * u) * (1 - v) + (px(x, y + 1) * (1 - u) + px(x + 1, y + 1) * u) * v;
  if (Number.isNaN(h)) bad++; H[j * nx + i] = h; if (h < lo) lo = h; if (h > hi) hi = h;
}
fs.writeFileSync(`${OUT}/dtm.json`, JSON.stringify({ ...BBOX, step: STEP, nx, nz, h: Array.from(H, v => Math.round(v * 10) / 10) }));
console.log({ buildings: buildings.length, trees: trees.length, grid: [nx, nz], lo, hi, bad });
const near = buildings.filter(b => b.rings[0].some(p => Math.hypot(p[0], p[1]) < 30));
console.log('at origin:', near.map(b => ({ h: b.h, hmax: b.hmax, area: b.area, n: b.rings[0].length })));
