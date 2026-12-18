// Bakes everything under public/data/ (see ARCHITECTURE.md): manifest.json, places.json, heights.bin,
// chunks/{k}.hi.bin, chunks/{k}.lo.bin, ground/{k}.png.
//   node tools/fetch-osm.mjs && node tools/build-world.mjs [--require-osm] [--no-gardens]
// Inputs: .cache/osm/osm.json (OpenStreetMap, ODbL) and .cache/extract/* (EA LiDAR via Exeter-3D-City-Model, OGL v3).
// Deterministic: the same inputs give byte-identical outputs (except manifest.built).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { PNG } from 'pngjs';
import { ORIGIN, toLonLat, CHUNK } from '../shared/geo.mjs';
import { P, PALETTE } from '../shared/palette.mjs';
import { packChunk } from '../shared/chunkfile.mjs';
import { initRoofs, skeleton } from './lib/roofs.mjs';
import { loadOsm } from './lib/osm.mjs';
import { loadFallback } from './lib/fallback.mjs';
import { loadOverture } from './lib/overture.mjs';
import { MeshBuilder } from './lib/mesh.mjs';
import { Mask } from './lib/raster.mjs';
import { checkWorld } from './lib/check.mjs';
import { STREETS, MAX_REACH, sectionFor, cutPlots, pickFront } from './lib/street-character.mjs';
import {
  ringArea, ringBBox, pointInRing, pointInPoly, interiorPoint, distPointSeg, closestOnSeg, distToRing, simplifyRing, simplifyLine,
  earclip, triangulate, Grid, lineLength, pointAlong, clipLine, hash32, rng,
} from './lib/geom.mjs';

const T0 = Date.now();
const ARGS = new Set(process.argv.slice(2));
const BBOX = { x0: -1280, z0: -1024, x1: 1024, z1: 1024 };
const CX0 = BBOX.x0 / CHUNK, CX1 = BBOX.x1 / CHUNK - 1, CZ0 = BBOX.z0 / CHUNK, CZ1 = BBOX.z1 / CHUNK - 1;
// LX_OUT / LX_OSM / LX_DEBUG env vars redirect output/input (used for pipeline tests only)
const OUT = process.env.LX_OUT || 'public/data', OSM_FILE = process.env.LX_OSM || '.cache/osm/osm.json', EXTRACT = '.cache/extract', DEBUG_DIR = process.env.LX_DEBUG || '.cache/debug';
const r2 = (v) => Math.round(v * 100) / 100;
const inBBox = (x, z) => x >= BBOX.x0 && x < BBOX.x1 && z >= BBOX.z0 && z < BBOX.z1;
const chunkKey = (x, z) => `${Math.floor(x / CHUNK)}_${Math.floor(z / CHUNK)}`;
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(5)}s]`, ...a);

// =====================================================================================================================
// 1. Inputs
// =====================================================================================================================
if (!fs.existsSync(`${EXTRACT}/dtm.json`)) throw new Error('missing .cache/extract — run `node tools/extract-solan.mjs` first');
const D = JSON.parse(fs.readFileSync(`${EXTRACT}/dtm.json`, 'utf8'));
const NX = D.nx, NZ = D.nz, STEP = D.step;
if (D.x0 !== BBOX.x0 || D.z0 !== BBOX.z0 || STEP !== 4 || NX !== (BBOX.x1 - BBOX.x0) / 4 + 1) throw new Error('DTM grid does not match the world bbox');
const RAW = Float32Array.from(D.h, v => (v === null || Number.isNaN(v)) ? NaN : v);
{ // fill any holes from neighbours
  let bad = 0; for (let pass = 0; pass < 50; pass++) { let left = 0;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (Number.isNaN(RAW[j * NX + i])) {
      let s = 0, n = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = RAW[Math.min(NZ - 1, Math.max(0, j + b)) * NX + Math.min(NX - 1, Math.max(0, i + a))]; if (!Number.isNaN(v)) { s += v; n++; } }
      if (n) { RAW[j * NX + i] = s / n; bad++; } else left++; }
    if (!left) break; }
  if (bad) log(`DTM: filled ${bad} missing samples`);
}
const HG = RAW.slice(); // final ground heights (water flattened; quay edges lifted for walking). Bridges do not change them.
function sampleGrid(G, x, z) {
  let fx = (x - BBOX.x0) / STEP, fz = (z - BBOX.z0) / STEP; fx = fx < 0 ? 0 : fx > NX - 1 ? NX - 1 : fx; fz = fz < 0 ? 0 : fz > NZ - 1 ? NZ - 1 : fz;
  const i = Math.min(NX - 2, Math.floor(fx)), j = Math.min(NZ - 2, Math.floor(fz)), u = fx - i, v = fz - j, o = j * NX + i;
  return (G[o] * (1 - u) + G[o + 1] * u) * (1 - v) + (G[o + NX] * (1 - u) + G[o + NX + 1] * u) * v;
}
const hAt = (x, z) => sampleGrid(HG, x, z);

// Source order: OpenStreetMap via Overture Maps (primary) -> OpenStreetMap via Overpass cache -> degraded LiDAR/OS fallback.
// Force one with --source=overture|overpass|fallback.
const OVERTURE_DIR = process.env.LX_OVERTURE || '.cache/overture';
const want = [...ARGS].find(a => a.startsWith('--source='))?.slice(9) || (process.env.LX_OSM ? 'overpass' : null);
const SOURCE = want || (fs.existsSync(`${OVERTURE_DIR}/building.json`) ? 'overture' : fs.existsSync(OSM_FILE) ? 'overpass' : 'fallback');
const HAVE_OSM = SOURCE !== 'fallback';
if (!HAVE_OSM && ARGS.has('--require-osm')) throw new Error('no OpenStreetMap data — run `python3 tools/fetch-overture.py` (or `node tools/fetch-osm.mjs`)');
if (!HAVE_OSM) console.warn('\n*** WARNING: no OpenStreetMap data. Building a DEGRADED world from OS Open Roads + LiDAR blobs (no places, water, green).\n*** Run `python3 tools/fetch-overture.py` and rebuild.\n');
const SRC = SOURCE === 'overture' ? loadOverture(OVERTURE_DIR) : SOURCE === 'overpass' ? loadOsm(OSM_FILE) : loadFallback(BBOX);
SRC.bridgePolys ??= [];
log(`source: ${SOURCE}${SRC.meta.release ? ' ' + SRC.meta.release : ''} — ${SRC.nodes.length} nodes, ${SRC.ways.length} ways, ${SRC.polys.length} polygons${SRC.meta.droppedNonOsm ? `, ${SRC.meta.droppedNonOsm} non-OSM features ignored` : ''}`);

const BLOBS = JSON.parse(fs.readFileSync(`${EXTRACT}/lidar_buildings.json`, 'utf8'));
const LTREES = JSON.parse(fs.readFileSync(`${EXTRACT}/lidar_trees.json`, 'utf8'));

class PolyIndex { // polygons {outer, inners} with point queries
  constructor(cell = 32) { this.g = new Grid(cell); this.items = []; }
  add(p) { const b = ringBBox(p.outer); p.bbox = b; this.g.insertBBox(b[0], b[1], b[2], b[3], p); this.items.push(p); return p; }
  all(x, z) { const out = []; for (const p of this.g.at(x, z)) { const b = p.bbox; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pointInPoly(x, z, p)) out.push(p); } return out; }
  hit(x, z) { for (const p of this.g.at(x, z)) { const b = p.bbox; if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && pointInPoly(x, z, p)) return p; } return null; }
  near(x, z, d) { return this.g.query(x - d, z - d, x + d, z + d); }
}
const polyTouchesBBox = (p, m = 80) => { const b = ringBBox(p.outer); return b[2] > BBOX.x0 - m && b[0] < BBOX.x1 + m && b[3] > BBOX.z0 - m && b[1] < BBOX.z1 + m; };

// ---- LiDAR blobs (heights) ------------------------------------------------------------------------------------------
const blobGrid = new Grid(32);
BLOBS.forEach((b, idx) => { b.idx = idx; const bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const r of b.rings) ringBBox(r, bb); b.bbox = bb; blobGrid.insertBBox(bb[0], bb[1], bb[2], bb[3], b); });
function blobAt(x, z) {
  let best = null;
  for (const b of blobGrid.at(x, z)) {
    if (x < b.bbox[0] || x > b.bbox[2] || z < b.bbox[1] || z > b.bbox[3]) continue;
    let inside = false; for (const r of b.rings) if (pointInRing(x, z, r)) inside = !inside;
    if (inside && (!best || b.area > best.area)) best = b;
  }
  return best;
}

// =====================================================================================================================
// 2. Classify OSM
// =====================================================================================================================
const VEH_W = { motorway: 9, trunk: 9, primary: 9, secondary: 8, tertiary: 7, residential: 5.5, unclassified: 5.5, living_street: 5.5, service: 3.5,
  motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 6, tertiary_link: 6, road: 5.5, busway: 6 };
const PED_W = { pedestrian: 6, footway: 2.5, path: 2.5, cycleway: 2.5, steps: 2.5, track: 3, bridleway: 2.5, platform: 3 };
const isBuilding = (t) => t.building && t.building !== 'no' && t.location !== 'underground';
const rawBuildingIdx = new PolyIndex(32); for (const p of SRC.polys) if (isBuilding(p.tags)) rawBuildingIdx.add({ outer: p.outer, inners: p.inners });
const ways = []; // usable highway centre lines
const pavingPolys = []; // highway areas (plazas)
for (const w of SRC.ways) {
  const t = w.tags, kind = t.highway; if (!kind) continue;
  const veh = kind in VEH_W, ped = kind in PED_W; if (!veh && !ped) continue;
  if (t.indoor === 'yes' || t.location === 'underground') continue;
  let passage = t.tunnel === 'building_passage' || (!!t.covered && t.covered !== 'no');
  if (t.tunnel && t.tunnel !== 'no' && !passage) { // a tunnel through a building is a passage; a vehicle tunnel is underground (ignored);
    const m = pointAlong(w.pts, lineLength(w.pts) / 2);   // a foot subway is kept as a surface path so routes stay connected
    if (rawBuildingIdx.hit(m.x, m.z)) passage = true; else if (veh) continue;
  }
  if (w.closed && t.area === 'yes') { if (SOURCE === 'overpass') pavingPolys.push({ outer: w.pts.slice(0, -1), inners: [], veh }); if (!t.name) continue; }
  let width = parseFloat(t.width); if (!(width >= 1 && width <= 40)) width = veh ? VEH_W[kind] : PED_W[kind];
  const bridge = !!t.bridge && t.bridge !== 'no';
  const hw = width / 2;
  const priv = (t.access === 'private' || t.access === 'no') && !['yes', 'designated', 'permissive'].includes(t.foot);
  ways.push({ id: w.id, kind, name: t.name || null, w: width, hw, pts: w.pts, veh, bridge, passage,
    clear: (passage || bridge) ? hw : Math.min(hw - 0.5, 1.2),
    walk: !priv && kind !== 'motorway' && kind !== 'motorway_link' && t.foot !== 'no', area: w.closed && t.area === 'yes', crossing: t.footway === 'crossing' });
}
for (const p of SRC.polys) if ((p.type === 'relation' || SOURCE !== 'overpass') && p.tags.highway && (p.tags.highway in PED_W || p.tags.highway in VEH_W)) pavingPolys.push({ outer: p.outer, inners: p.inners, veh: p.tags.highway in VEH_W });
ways.sort((a, b) => a.id - b.id);

const SEG_PAD = 8;
const wayGrid = new Grid(16);
for (const w of ways) for (let i = 1; i < w.pts.length; i++) {
  const a = w.pts[i - 1], b = w.pts[i];
  wayGrid.insertBBox(Math.min(a[0], b[0]) - SEG_PAD, Math.min(a[1], b[1]) - SEG_PAD, Math.max(a[0], b[0]) + SEG_PAD, Math.max(a[1], b[1]) + SEG_PAD, { w, ax: a[0], az: a[1], bx: b[0], bz: b[1] });
}
/** nearest point on any way within maxD (filter optional) */
function nearestWay(x, z, maxD, filter) {
  let best = null;
  for (const s of wayGrid.query(x - maxD, z - maxD, x + maxD, z + maxD)) {
    if (filter && !filter(s.w)) continue;
    const c = closestOnSeg(x, z, s.ax, s.az, s.bx, s.bz); if (c.d <= maxD && (!best || c.d < best.d)) best = { ...c, way: s.w, seg: s };
  }
  return best;
}
const onCarriageway = (x, z) => { for (const s of wayGrid.at(x, z)) if (s.w.veh && distPointSeg(x, z, s.ax, s.az, s.bx, s.bz) < s.w.hw) return true; return false; };

const GREEN = { landuse: ['grass', 'meadow', 'recreation_ground', 'village_green', 'cemetery', 'allotments', 'forest'], leisure: ['park', 'garden', 'pitch', 'playground'],
  natural: ['wood', 'scrub', 'grassland'], amenity: ['grave_yard'] };
const isGreen = (t) => Object.entries(GREEN).some(([k, vs]) => vs.includes(t[k]));
const isWater = (t) => (t.natural === 'water' || t.waterway === 'riverbank' || t.waterway === 'dock' || !!t.water) && t.tunnel !== 'culvert' && t.covered !== 'yes' && t.location !== 'underground';
const waterIdx = new PolyIndex(32), greenPolys = [], residentialPolys = [], buildingPolys = [], retailIdx = new PolyIndex(64), bridgeIdx = new PolyIndex(32);
for (const p of SRC.bridgePolys) bridgeIdx.add(p);
const onBridgeDeck = (x, z) => !!bridgeIdx.hit(x, z);
for (const p of SRC.polys) {
  if (!polyTouchesBBox(p)) continue;
  const t = p.tags;
  if (isBuilding(t)) buildingPolys.push(p);
  else if (t.highway) continue;
  else if (isWater(t)) waterIdx.add({ outer: p.outer, inners: p.inners, id: p.id });
  else if (isGreen(t)) greenPolys.push(p);
  else if (t.landuse === 'residential') residentialPolys.push(p);
  else if (t.landuse === 'retail' || t.landuse === 'commercial') retailIdx.add({ outer: p.outer, inners: p.inners });
}
const inWater = (x, z) => !!waterIdx.hit(x, z);
const WATERLINE_W = { river: 20, canal: 9, stream: 2.5, ditch: 1.5, drain: 1.5 };
const waterLines = []; // waterways mapped only as lines (drawn where no water polygon covers them)
for (const w of SRC.ways) {
  const t = w.tags; if (!(t.waterway in WATERLINE_W) || t.tunnel || t.covered === 'yes' || t.location === 'underground') continue;
  let cur = [];
  const flush = () => { if (cur.length >= 2) waterLines.push({ pts: cur, hw: (parseFloat(t.width) > 0.5 && parseFloat(t.width) < 80 ? parseFloat(t.width) : WATERLINE_W[t.waterway]) / 2 }); cur = []; };
  for (let i = 1; i < w.pts.length; i++) {
    const a = w.pts[i - 1], b = w.pts[i];
    if (inWater((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) { flush(); continue; }
    if (!cur.length) cur.push(a); cur.push(b);
  }
  flush();
}
const barriers = SRC.ways.filter(w => ['wall', 'city_wall', 'retaining_wall', 'fence', 'hedge'].includes(w.tags.barrier) || w.tags.historic === 'citywalls');
log(`classified: ${ways.length} highway ways, ${buildingPolys.length} buildings, ${waterIdx.items.length} water areas, ${waterLines.length} water lines, ${greenPolys.length} green, ${residentialPolys.length} residential, ${barriers.length} barriers`);

// =====================================================================================================================
// 3. Ground heights: level water, quay edges; bridge decks (separate from the ground)
// =====================================================================================================================
const WATER_NODE = new Uint8Array(NX * NZ); let WLEVEL = null;
{
  for (const p of waterIdx.items) {
    const b = p.bbox, i0 = Math.max(0, Math.ceil((b[0] - BBOX.x0) / STEP)), i1 = Math.min(NX - 1, Math.floor((b[2] - BBOX.x0) / STEP)), j0 = Math.max(0, Math.ceil((b[1] - BBOX.z0) / STEP)), j1 = Math.min(NZ - 1, Math.floor((b[3] - BBOX.z0) / STEP));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!WATER_NODE[j * NX + i] && pointInPoly(BBOX.x0 + i * STEP, BBOX.z0 + j * STEP, p)) WATER_NODE[j * NX + i] = 1;
  }
  // local water level = low percentile of the raw DTM over nearby water nodes (keeps weir steps, removes noise)
  const LEVEL = new Float32Array(NX * NZ).fill(NaN), Rn = 6, buf = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (WATER_NODE[j * NX + i]) {
    buf.length = 0;
    for (let b = Math.max(0, j - Rn); b <= Math.min(NZ - 1, j + Rn); b++) for (let a = Math.max(0, i - Rn); a <= Math.min(NX - 1, i + Rn); a++) if (WATER_NODE[b * NX + a]) buf.push(RAW[b * NX + a]);
    buf.sort((p, q) => p - q); LEVEL[j * NX + i] = buf[Math.floor(buf.length * 0.15)];
  }
  for (let pass = 0; pass < 3; pass++) { const L2 = LEVEL.slice(); // smooth among water nodes
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (WATER_NODE[j * NX + i]) { let s = 0, n = 0;
      for (let b = Math.max(0, j - 1); b <= Math.min(NZ - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(NX - 1, i + 1); a++) if (WATER_NODE[b * NX + a]) { s += L2[b * NX + a]; n++; }
      LEVEL[j * NX + i] = s / n; } }
  let nW = 0;
  for (let o = 0; o < NX * NZ; o++) if (WATER_NODE[o]) { HG[o] = LEVEL[o]; nW++; }
  WLEVEL = LEVEL;
  log(`water: ${nW} height nodes levelled`);
}
// ---- shores. A 4 m height grid cannot hold a vertical drop, so:
//  * soft banks (green beside the water, narrow channels): the ring of bank nodes is pulled down to the water level (a slope);
//  * hard quaysides (paving/road beside open water): the bank nodes keep their height, and the neighbouring water nodes are LIFTED
//    to it in HG, so walking height is level right up to the edge. For drawing, both rings of nodes are moved sideways onto the
//    quay line (`ground.warp` in the hi chunk: the bank nodes at the top, the water nodes at the foot), which makes the drop
//    vertical; a stone wall face and coping are meshed along the same line (after the colliders, below).
// a short 'bridge' path with an end in the water is a landing stage (the Butts Ferry pontoon): a low deck at water level, not walkable
for (const w of ways) if (w.bridge && !w.area && lineLength(w.pts) < 20 && (inWater(w.pts[0][0], w.pts[0][1]) || inWater(w.pts.at(-1)[0], w.pts.at(-1)[1]))) { w.stage = true; w.walk = false; w.clear = 0; }
const QUAY = { OFF: 0.5, rings: [], grid: new Grid(8), warp: new Map(), lifted: new Map() };
{
  const greenIdx = new PolyIndex(32);
  for (const p of [...greenPolys, ...(ARGS.has('--no-gardens') ? [] : residentialPolys)]) greenIdx.add({ outer: p.outer, inners: p.inners });
  const nearBridge = (x, z) => onBridgeDeck(x, z) || wayGrid.at(x, z).some(s => s.w.bridge && !s.w.stage && distPointSeg(x, z, s.ax, s.az, s.bx, s.bz) < s.w.hw + 2.5);
  let hardLen = 0;
  for (const p of waterIdx.items) for (const r of [p.outer, ...p.inners]) {
    const n = r.length, E = [], ring = [];
    for (let i = 0; i < n; i++) { const a = r[i], c = r[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (l < 0.05) { E.push(null); continue; }
      let nx = (c[1] - a[1]) / l, nz = -(c[0] - a[0]) / l; const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      const w1 = inWater(mx + nx * 0.4, mz + nz * 0.4), w2 = inWater(mx - nx * 0.4, mz - nz * 0.4);
      if (w1 === w2) { E.push(null); continue; }                  // shared by two water polygons (or a sliver): not a shore
      if (w2) { nx = -nx; nz = -nz; }
      E.push({ a, c, l, nx, nz }); }                              // (nx, nz) points out over the water
    const mitre = (u, v) => { if (!u) return [v.nx, v.nz]; const d = 1 + u.nx * v.nx + u.nz * v.nz; return d < 0.5 ? [v.nx, v.nz] : [(u.nx + v.nx) / d, (u.nz + v.nz) / d]; };
    for (let i = 0; i < n; i++) { const e = E[i]; if (!e) { ring.push(null); continue; }
      const mA = mitre(E[(i - 1 + n) % n], e), mB = mitre(E[(i + 1) % n], e), k = Math.max(1, Math.ceil(e.l / 4)), { nx, nz } = e;
      for (let j = 0; j < k; j++) { const t0 = j / k, t1 = (j + 1) / k, L = (t) => [e.a[0] + (e.c[0] - e.a[0]) * t, e.a[1] + (e.c[1] - e.a[1]) * t], M = (t) => [mA[0] + (mB[0] - mA[0]) * t, mA[1] + (mB[1] - mA[1]) * t];
        const a = L(t0), b = L(t1), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        const hard = inBBox(mx, mz) && !nearBridge(mx, mz) && ![1.5, 3, 5.5].some(d => greenIdx.hit(mx - nx * d, mz - nz * d) || inWater(mx - nx * d, mz - nz * d)) && inWater(mx + nx * 4, mz + nz * 4) && inWater(mx + nx * 8, mz + nz * 8);
        ring.push({ a, b, ma: M(t0), mb: M(t1), nx, nz, len: e.l / k, hard }); } }
    for (let i = 0; i < ring.length;) { // a hard stretch shorter than 10 m is not a quay
      if (!ring[i]?.hard) { i++; continue; } let j = i, len = 0; while (j < ring.length && ring[j]?.hard) len += ring[j++].len;
      if (len < 10) for (let k = i; k < j; k++) ring[k].hard = false; else hardLen += len; i = j; }
    for (const s of ring) if (s) QUAY.grid.insertBBox(Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1]), s);
    QUAY.rings.push(ring);
  }
  const nearestPiece = (x, z, maxD, hardOnly = false) => { let best = null; for (const s of QUAY.grid.query(x - maxD, z - maxD, x + maxD, z + maxD)) { if (hardOnly && !s.hard) continue; const c = closestOnSeg(x, z, s.a[0], s.a[1], s.b[0], s.b[1]); if (c.d <= maxD && (!best || c.d < best.d)) { best = c; best.s = s; } } return best; };
  const onLine = (c) => { const s = c.s, t = c.t; return [c.x + (s.ma[0] + (s.mb[0] - s.ma[0]) * t) * QUAY.OFF, c.z + (s.ma[1] + (s.mb[1] - s.ma[1]) * t) * QUAY.OFF]; };
  QUAY.nearest = nearestPiece; QUAY.onLine = onLine;
  const nb = (i, j, f) => { for (let b = Math.max(0, j - 1); b <= Math.min(NZ - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(NX - 1, i + 1); a++) if (a !== i || b !== j) f(b * NX + a); };
  const RING1 = new Uint8Array(NX * NZ), LANDHARD = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const o = j * NX + i; if (!WATER_NODE[o]) nb(i, j, (q) => { if (WATER_NODE[q]) RING1[o] = 1; }); }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const o = j * NX + i; if (!RING1[o]) continue;
    let m = Infinity, inland = Infinity; nb(i, j, (q) => { if (WATER_NODE[q]) m = Math.min(m, WLEVEL[q]); else if (!RING1[q]) inland = Math.min(inland, RAW[q]); });
    const c = nearestPiece(BBOX.x0 + i * STEP, BBOX.z0 + j * STEP, 6.5), h = Math.max(RAW[o], Number.isFinite(inland) ? inland : -Infinity);
    if (c && c.s.hard && h - m >= 0.35) { HG[o] = h; LANDHARD[o] = 1; const [x, z] = onLine(c); QUAY.warp.set(o, { x, z, ex: c.x, ez: c.z, y: null }); }
    else if (m < HG[o]) HG[o] = m;
  }
  // a hard bank node must have every neighbouring water node moved to the quay foot with it; where one cannot be (the quay ends,
  // a bridge, a narrow channel) the bank node goes back to being a soft bank, so the change from wall to slope happens on land
  const footOf = new Map();
  for (let pass = 0; pass < 4; pass++) { let demoted = 0; footOf.clear();
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const o = j * NX + i; if (!WATER_NODE[o]) continue;
      let k = 0; nb(i, j, (q) => { if (LANDHARD[q]) k++; }); if (!k) continue;
      const c = nearestPiece(BBOX.x0 + i * STEP, BBOX.z0 + j * STEP, 6.5, true);
      if (c) footOf.set(o, onLine(c)); else nb(i, j, (q) => { if (LANDHARD[q]) { LANDHARD[q] = 0; QUAY.warp.delete(q); demoted++; let m = Infinity; nb(q % NX, Math.floor(q / NX), (r) => { if (WATER_NODE[r]) m = Math.min(m, WLEVEL[r]); }); if (m < HG[q]) HG[q] = m; } });
    }
    if (!demoted) break; }
  for (const [o, [x, z]] of footOf) { let s = 0, k = 0; nb(o % NX, Math.floor(o / NX), (q) => { if (LANDHARD[q]) { s += HG[q]; k++; } }); if (!k) continue;
    QUAY.warp.set(o, { x, z, y: WLEVEL[o] }); QUAY.lifted.set(o, WLEVEL[o]); HG[o] = s / k; }
  // corners of the quay line: the nearest moved bank node and water node go exactly to the corner, so the drawn ground turns where the wall turns
  for (const ring of QUAY.rings) for (let i = 0; i < ring.length; i++) { const s = ring[i], t = ring[(i + 1) % ring.length];
    if (!s?.hard || !t?.hard || s.nx * t.nx + s.nz * t.nz > 0.99 || Math.hypot(s.b[0] - t.a[0], s.b[1] - t.a[1]) > 0.01) continue;
    const cx = s.b[0] + s.mb[0] * QUAY.OFF, cz = s.b[1] + s.mb[1] * QUAY.OFF, ci = Math.round((cx - BBOX.x0) / STEP), cj = Math.round((cz - BBOX.z0) / STEP);
    for (const wet of [false, true]) { let best = null, bd = 4;
      for (let b = cj - 2; b <= cj + 2; b++) for (let a = ci - 2; a <= ci + 2; a++) { const w = QUAY.warp.get(b * NX + a); if (!w || (w.y !== null) !== wet || w.corner) continue; const d = Math.hypot(w.x - cx, w.z - cz); if (d < bd) { bd = d; best = w; } }
      if (best) { best.x = cx; best.z = cz; best.corner = true; if (!wet) { best.ex = s.b[0]; best.ez = s.b[1]; } } }
  }
  log(`quays: ${Math.round(hardLen)} m of hard water edge, ${QUAY.warp.size} ground nodes moved onto the quay line, ${QUAY.lifted.size} lifted for walking`);
}
// ---- bridges over water. The ground is NOT raised under a bridge (it used to be: a hump with water painted on its sides). A bridge is
// a separate deck: a ribbon along each bridge way (and, where OpenStreetMap has the deck outline, that polygon), drawn into the chunk
// meshes further down ("bridge decks") and listed in the hi chunk json `decks` so that walking height = max(ground, deck top).
// The banks beside the water are pulled down (soft banks, above), so a deck end can hang over lower ground: each free end gets a
// ramp along the connected ways down to where the ground is.
const DECK = { LIFT: 0.06, ribbons: [], polys: [], grid: new Grid(16) };
{ const key = (p) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  const bw = ways.filter(w => w.bridge && !w.area && !w.stage), ends = new Map();
  for (const w of bw) for (const p of [w.pts[0], w.pts.at(-1)]) { const k = key(p); if (!ends.has(k)) ends.set(k, { p, ways: [], h: 0, fixed: false }); ends.get(k).ways.push(w); }
  const comp = new Map(); let nc = 0;
  for (const w of bw) { if (comp.has(w)) continue; const stack = [w]; comp.set(w, nc); while (stack.length) { const c = stack.pop(); for (const p of [c.pts[0], c.pts.at(-1)]) for (const o of ends.get(key(p)).ways) if (!comp.has(o)) { comp.set(o, nc); stack.push(o); } } nc++; }
  const overWater = new Array(nc).fill(false);
  for (const w of bw) for (let i = 1; i < w.pts.length; i++) { const a = w.pts[i - 1], b = w.pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
    for (let k = 0; k <= n; k++) if (inWater(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) { overWater[comp.get(w)] = true; break; } }
  const rawMax = (x, z) => Math.max(sampleGrid(RAW, x, z), sampleGrid(RAW, x + 3, z), sampleGrid(RAW, x - 3, z), sampleGrid(RAW, x, z + 3), sampleGrid(RAW, x, z - 3));
  for (const e of ends.values()) { e.fixed = e.ways.length === 1; e.h = rawMax(e.p[0], e.p[1]); }
  for (let it = 0; it < 300; it++) for (const e of ends.values()) if (!e.fixed) { // relax interior joints
    let s = 0, n = 0; for (const w of e.ways) { const o = ends.get(key(w.pts[0])) === e ? ends.get(key(w.pts.at(-1))) : ends.get(key(w.pts[0])); const l = Math.max(1, lineLength(w.pts)); s += o.h / l; n += 1 / l; } if (n) e.h = s / n; }
  const deckWays = bw.filter(w => overWater[comp.get(w)] && w.pts.some(p => inBBox(p[0], p[1])));
  for (const w of deckWays) w.deck = true;
  // every vertex of every way, to find what continues from a bridge end
  const vAt = new Map(); for (const w of ways) { if (w.area || w.stage || w.deck) continue; w.pts.forEach((p, i) => { const k = key(p); if (!vAt.has(k)) vAt.set(k, []); vAt.get(k).push({ w, i }); }); }
  const pathsFrom = (p, maxLen = 16) => { const out = [];                 // polylines leaving the node p along connected ways (straight on at junctions; past a dead end, straight ahead)
    for (const { w, i } of vAt.get(key(p)) || []) for (const dir of [1, -1]) { if ((dir > 0 && i === w.pts.length - 1) || (dir < 0 && i === 0)) continue;
      const pts = [p], used = new Set([w]); let cw = w, ci = i, cd = dir, len = 0, hx = 0, hz = 0;
      for (let guard = 0; guard < 60 && len < maxLen; guard++) { const ni = ci + cd;
        if (ni < 0 || ni >= cw.pts.length) { let best = null;
          for (const o of vAt.get(key(cw.pts[ci])) || []) { if (used.has(o.w)) continue; for (const d of [1, -1]) { const q = o.w.pts[o.i + d]; if (!q) continue; const l = Math.hypot(q[0] - o.w.pts[o.i][0], q[1] - o.w.pts[o.i][1]) || 1, dot = ((q[0] - o.w.pts[o.i][0]) * hx + (q[1] - o.w.pts[o.i][1]) * hz) / l; if (dot > 0.3 && (!best || dot > best.dot)) best = { dot, o, d }; } }
          if (!best) break; cw = best.o.w; ci = best.o.i; cd = best.d; used.add(cw); continue; }
        const q = cw.pts[ni], a = pts.at(-1), l = Math.hypot(q[0] - a[0], q[1] - a[1]); ci = ni; if (l < 0.05) continue;
        hx = (q[0] - a[0]) / l; hz = (q[1] - a[1]) / l; len += l; pts.push(q); }
      if (pts.length < 2) continue;
      if (len < maxLen) pts.push([pts.at(-1)[0] + hx * (maxLen - len), pts.at(-1)[1] + hz * (maxLen - len)]);
      out.push({ pts, ways: used }); }
    return out; };
  const cutLine = (pts, d) => { const out = [pts[0]]; let acc = 0; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (acc + l >= d - 1e-6) { const t = l > 0 ? (d - acc) / l : 0; out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]); return out; } out.push(pts[i]); acc += l; } return out; };
  /** ramp from a deck end at height h along a path: [length, height at its foot]; length 0 = the ground is already there */
  const rampOf = (path, h) => { const Lp = Math.min(14, lineLength(path)); let q = null;
    for (let d = 0; d <= Lp + 1e-6; d += 0.5) { q = pointAlong(path, d); const g = hAt(q.x, q.z); if (h - g <= Math.max(0.12, 0.2 * d)) return [d, Math.min(h, g)]; }
    return [Lp, Math.min(h, hAt(q.x, q.z))]; };
  const withY = (pts, y0, y1) => { const L = lineLength(pts) || 1; let acc = 0; return pts.map((p, i) => { if (i) acc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); return [p[0], p[1], y0 + (y1 - y0) * acc / L]; }); };
  let nRamps = 0;
  for (const w of deckWays) {
    const L = lineLength(w.pts), eA = ends.get(key(w.pts[0])), eB = ends.get(key(w.pts.at(-1)));
    let pts = withY(w.pts, eA.h + DECK.LIFT, eB.h + DECK.LIFT); const along = new Set([w]), extra = [];
    for (const [e, atEnd] of [[eA, false], [eB, true]]) { if (e.ways.length !== 1) continue;      // a joint between two bridge ways needs no ramp
      const p = atEnd ? w.pts.at(-1) : w.pts[0], q = atEnd ? w.pts.at(-2) : w.pts[1], ol = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, ox = (p[0] - q[0]) / ol, oz = (p[1] - q[1]) / ol;
      let paths = pathsFrom(p); if (!paths.length) paths = [{ pts: [p, [p[0] + ox * 14, p[1] + oz * 14]], ways: new Set() }];
      for (const c of paths) { const d = Math.hypot(c.pts[1][0] - p[0], c.pts[1][1] - p[1]) || 1; c.dot = ((c.pts[1][0] - p[0]) * ox + (c.pts[1][1] - p[1]) * oz) / d; [c.len, c.foot] = rampOf(c.pts, e.h); }
      paths.sort((a, b) => b.dot - a.dot);
      paths = paths.filter((c, k) => !paths.slice(0, k).some(o => { const u = c.pts[1], v = o.pts[1], lu = Math.hypot(u[0] - p[0], u[1] - p[1]) || 1, lv = Math.hypot(v[0] - p[0], v[1] - p[1]) || 1; return ((u[0] - p[0]) * (v[0] - p[0]) + (u[1] - p[1]) * (v[1] - p[1])) / (lu * lv) > 0.94; }));   // two ways leaving the same way: one ramp
      paths.forEach((c, k) => { if (c.len < 0.5) return; nRamps++;
        const r = withY(cutLine(c.pts, c.len), e.h + DECK.LIFT, c.foot + DECK.LIFT);
        if (k === 0 && c.dot > 0.5) { for (const o of c.ways) along.add(o); pts = atEnd ? [...pts, ...r.slice(1)] : [...r.slice(1).reverse(), ...pts]; }   // straight on: part of the main ribbon
        else extra.push({ pts: r, ways: c.ways }); });
    }
    const D = w.hw + (w.veh ? 0.45 : 0.3);
    pts = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.05);
    const main = { w, veh: w.veh, hw: w.hw, D, pts, along, main: true }; DECK.ribbons.push(main);
    for (const x of extra) { const a = x.pts[0], b = x.pts[1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, back = Math.min(D, 1.5);     // a side ramp starts inside the deck it leaves, a hair lower
      DECK.ribbons.push({ w, veh: w.veh, hw: w.hw, D, pts: [[a[0] - (b[0] - a[0]) / l * back, a[1] - (b[1] - a[1]) / l * back, a[2] - 0.01], ...x.pts.map(p => [p[0], p[1], p[2] - 0.01])], along: new Set([w, ...x.ways]), main: false, of: main }); }
  }
  for (const r of DECK.ribbons) for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i];
    DECK.grid.insertBBox(Math.min(a[0], b[0]) - r.D, Math.min(a[1], b[1]) - r.D, Math.max(a[0], b[0]) + r.D, Math.max(a[1], b[1]) + r.D, { r, a, b }); }
  // mapped deck outlines (man_made=bridge areas) that carry one of these ways: the slab is the polygon, the ways are its carriageway / paths
  for (const p of bridgeIdx.items) { const on = DECK.ribbons.filter(r => r.main && (() => { const m = pointAlong(r.w.pts, lineLength(r.w.pts) / 2); return pointInPoly(m.x, m.z, p); })());
    if (!on.length) continue; p.deck = true; for (const r of on) { r.poly = p; for (const x of DECK.ribbons) if (x.of === r) x.poly = p; } DECK.polys.push({ p, on }); }
  if (process.env.LX_BRIDGE_DUMP) for (const r of DECK.ribbons) console.log('RIB', r.w.id, r.w.kind, r.w.name, r.main ? 'main' : 'side', 'D', r.D, r.pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' | '));
  log(`bridges: ${bw.length} bridge ways, ${deckWays.length} with a deck over water (${DECK.polys.length} mapped deck outlines), ${nRamps} end ramps`);
}
/** top of a bridge deck at (x,z), or -Infinity */
function deckTopAt(x, z) { let y = -Infinity; for (const s of DECK.grid.at(x, z)) { const c = closestOnSeg(x, z, s.a[0], s.a[1], s.b[0], s.b[1]); if (c.d <= s.r.D) y = Math.max(y, s.a[2] + (s.b[2] - s.a[2]) * c.t); } return y; }
const hWalk = (x, z) => Math.max(hAt(x, z), deckTopAt(x, z));

// =====================================================================================================================
// 4. Landmarks hook
// =====================================================================================================================
let LM = { entries: [], colliders: [], suppressOsm: [] }, HAVE_LM = false;
if (fs.existsSync(new URL('./build-landmarks.mjs', import.meta.url))) {
  try {
    const { bakeLandmarks } = await import('./build-landmarks.mjs');
    const r = await bakeLandmarks({ heightAt: hAt, outDir: `${OUT}/landmarks` });
    LM = { entries: r.entries || [], colliders: r.colliders || [], suppressOsm: r.suppressOsm || [] }; HAVE_LM = true;
    log(`landmarks: ${LM.entries.map(e => e.id).join(', ') || 'none'}`);
  } catch (e) { console.warn('*** WARNING: build-landmarks.mjs failed, continuing without landmarks:', e.message); }
}
const normId = (v) => { const m = /^(?:osm:)?(?:(way|relation|node)\/|([wrn]))(\d+)/.exec(String(v)); return m ? `${m[1] || { w: 'way', r: 'relation', n: 'node' }[m[2]]}/${m[3]}` : String(v); };
const suppressSet = new Set(LM.suppressOsm.map(normId));
const lmFootprints = [];
for (const e of LM.entries) for (const r of (e.footprints || (e.footprint ? [e.footprint] : []))) if (r && r.length >= 3) lmFootprints.push({ outer: r, inners: [], bbox: ringBBox(r), id: e.id });
const ringDist = (x, z, r) => { let d = 1e9; for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length]; d = Math.min(d, distPointSeg(x, z, a[0], a[1], c[0], c[1])); } return d; };
const inLandmark = (x, z) => lmFootprints.some(f => x >= f.bbox[0] && x <= f.bbox[2] && z >= f.bbox[1] && z <= f.bbox[3] && pointInRing(x, z, f.outer));
const nearLandmark = (x, z, m) => inLandmark(x, z) || [0, 1, 2, 3, 4, 5, 6, 7].some(i => inLandmark(x + Math.cos(i * 0.7854) * m, z + Math.sin(i * 0.7854) * m)); // keep street furniture off landmark fronts
{ // sit each landmark on level ground: inside its footprint (+3 m) the terrain becomes the landmark's base height, blending out over 8 m
  let n = 0;
  for (const e of LM.entries) for (const f of lmFootprints.filter(f => f.id === e.id)) {
    const R = 11, i0 = Math.max(0, Math.floor((f.bbox[0] - R - BBOX.x0) / STEP)), i1 = Math.min(NX - 1, Math.ceil((f.bbox[2] + R - BBOX.x0) / STEP)), j0 = Math.max(0, Math.floor((f.bbox[1] - R - BBOX.z0) / STEP)), j1 = Math.min(NZ - 1, Math.ceil((f.bbox[3] + R - BBOX.z0) / STEP));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = BBOX.x0 + i * STEP, z = BBOX.z0 + j * STEP, d = pointInRing(x, z, f.outer) ? 0 : distToRing(x, z, f.outer); if (d >= R) continue;
      let t = d <= 3 ? 1 : 1 - (d - 3) / 8; t = t * t * (3 - 2 * t); const o = j * NX + i; HG[o] = HG[o] * (1 - t) + e.y * t; n++;
    }
  }
  if (n) log(`landmark sites: ${n} height nodes levelled`);
}
// stopgap while no landmark bake exists: leave the Cathedral site empty for the hand-made model
const stopgap = (x, z) => !HAVE_LM && x > -60 - 20 && x < 95 + 20 && z > -32 - 20 && z < 50 + 20;

// =====================================================================================================================
// 5. Buildings: rings, heights, roof types
// =====================================================================================================================
await initRoofs();
const nkey = (p) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
const ekey = (a, b) => { const ka = nkey(a), kb = nkey(b); return ka < kb ? ka + '|' + kb : kb + '|' + ka; };
const nodeUse = new Map();
for (const p of buildingPolys) for (const r of [p.outer, ...p.inners]) for (const k of new Set(r.map(nkey))) nodeUse.set(k, (nodeUse.get(k) || 0) + 1);
function simplifyKeep(ring, eps) { // simplify but never move/remove nodes shared with another building (keeps terraces watertight)
  const n = ring.length, idx = []; for (let i = 0; i < n; i++) if (nodeUse.get(nkey(ring[i])) >= 2) idx.push(i);
  if (idx.length < 2) return simplifyRing(ring, eps);
  let out = [];
  for (let a = 0; a < idx.length; a++) {
    const s = idx[a], e = idx[(a + 1) % idx.length], run = [ring[s]]; for (let i = (s + 1) % n; ; i = (i + 1) % n) { run.push(ring[i]); if (i === e) break; }
    const d = simplifyLine(run, eps); for (let i = 0; i < d.length - 1; i++) out.push(d[i]);
  }
  out = out.filter((p, i) => { const q = out[(i + out.length - 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  return out.length >= 3 && Math.abs(ringArea(out)) > 0.5 ? out : null;
}
function cornerRing(ring, tol = 0.15) { // drop (near-)collinear vertices
  let r = ring.slice(), changed = true;
  while (changed && r.length > 3) { changed = false;
    for (let i = 0; i < r.length && r.length > 3; i++) { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length];
      if (distPointSeg(r[i][0], r[i][1], a[0], a[1], b[0], b[1]) < tol) { r.splice(i, 1); changed = true; i--; } } }
  return r;
}
const SMALL_T = new Set(['garage', 'garages', 'shed', 'carport', 'hut', 'greenhouse', 'service', 'outbuilding', 'bicycle_shed', 'toilets', 'kiosk', 'bunker', 'container', 'static_caravan', 'cabin']);
const CHURCH_T = new Set(['church', 'cathedral', 'chapel', 'mosque', 'synagogue', 'temple', 'monastery']);
const SHOP_T = new Set(['retail', 'commercial', 'supermarket', 'shop', 'pub', 'restaurant']);
const CIVIC_T = new Set(['civic', 'public', 'university', 'hospital', 'office', 'hotel', 'school', 'college', 'government', 'train_station', 'transportation', 'museum', 'library', 'fire_station', 'courthouse', 'sports_centre', 'sports_hall', 'theatre', 'dormitory']);
const INDUS_T = new Set(['industrial', 'warehouse', 'manufacture', 'depot', 'hangar', 'parking']);
const SHOP_AMENITY = new Set(['restaurant', 'cafe', 'pub', 'bar', 'fast_food', 'bank', 'pharmacy', 'ice_cream', 'post_office', 'nightclub', 'bureau_de_change', 'food_court', 'estate_agent']);
const CIVIC_AMENITY = new Set(['townhall', 'library', 'courthouse', 'university', 'hospital', 'school', 'college', 'police', 'fire_station', 'community_centre', 'theatre', 'cinema', 'arts_centre', 'clinic', 'doctors', 'bus_station']);

const buildings = [], seenB = new Set();
const allBuildingIdx = new PolyIndex(32); // every OSM building footprint (also suppressed ones): for trees/lamps/labels tests
for (const p of buildingPolys.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : a.id - b.id))) {
  const outer = simplifyKeep(p.outer, 0.4); if (!outer) continue;
  if (ringArea(outer) < 0) outer.reverse();
  const inners = p.inners.map(h => simplifyKeep(h, 0.4)).filter(h => h && Math.abs(ringArea(h)) > 4).map(h => (ringArea(h) > 0 ? h.reverse() : h));
  const area = ringArea(outer) + inners.reduce((s, h) => s + ringArea(h), 0);
  if (area < 5) continue;
  const b = { id: `${p.type}/${p.id}`, num: p.id, tags: p.tags, outer, inners, area };
  const c = interiorPoint(b); b.cx = c[0]; b.cz = c[1];
  const dk = `${Math.round(c[0] * 2)}_${Math.round(c[1] * 2)}_${Math.round(area / 2)}`; if (seenB.has(dk)) continue; seenB.add(dk);
  allBuildingIdx.add(b);
  if (!inBBox(b.cx, b.cz)) continue;
  if (suppressSet.has(b.id) || inLandmark(b.cx, b.cz) || stopgap(b.cx, b.cz)) { b.suppressed = true; continue; }
  buildings.push(b);
}
const inBuilding = (x, z) => allBuildingIdx.hit(x, z);
// party walls: fine edges used by two kept buildings
const edgeUse = new Map();
for (const b of buildings) for (const r of [b.outer, ...b.inners]) for (let i = 0; i < r.length; i++) { const k = ekey(r[i], r[(i + 1) % r.length]); let a = edgeUse.get(k); if (!a) edgeUse.set(k, a = []); if (!a.includes(b)) a.push(b); }
const sharedWith = (b, a, c) => { const u = edgeUse.get(ekey(a, c)); return u && u.length > 1 ? u.filter(o => o !== b) : null; };

// POIs (needed now: a shop/food place inside a footprint makes it a shop building)
const POI_KEYS = ['amenity', 'shop', 'tourism', 'historic', 'leisure', 'office', 'craft', 'railway', 'public_transport', 'place'];
const poiKind = (t) => { for (const k of POI_KEYS) if (t[k] && !(k === 'railway' && t[k] !== 'station')) return `${k}=${t[k]}`; return null; };
const PLACE_TAGS = ['name', 'alt_name', 'old_name', 'official_name', 'amenity', 'shop', 'tourism', 'historic', 'leisure', 'office', 'craft', 'public_transport', 'railway', 'place', 'cuisine', 'opening_hours', 'wheelchair',
  'building', 'building:levels', 'religion', 'denomination', 'heritage', 'listed_status', 'start_date', 'wikidata', 'wikipedia', 'addr:housename', 'addr:housenumber', 'addr:street', 'addr:postcode', 'level', 'description', 'operator', 'brand',
  'memorial', 'artwork_type', 'information', 'landuse', 'natural', 'water', 'waterway', 'man_made', 'bridge', 'highway', 'sport', 'site', 'education'];
const subset = (t) => Object.fromEntries(PLACE_TAGS.filter(k => t[k] !== undefined).map(k => [k, t[k]]));
// pois: { pid, name, kind, tags, x, z, lon, lat, mode: 'node'|'building'|'area'|'none', buildingId? }   (mode 'none' = listed in places.json, no sign)
const pois = [];
if (SRC.pois) for (const q of SRC.pois) pois.push({ pid: `osm:${q.id}`, name: q.name, kind: q.kind, tags: subset(q.tags), x: q.x, z: q.z, lon: q.lon, lat: q.lat,
  mode: q.building ? 'building' : (q.water || q.line) ? 'none' : q.area ? 'area' : 'node', buildingId: q.building });
else { const seen = new Set();
  for (const n of SRC.nodes) if (n.tags.name && poiKind(n.tags)) pois.push({ pid: `osm:node/${n.id}`, name: n.tags.name, kind: poiKind(n.tags), tags: subset(n.tags), raw: n.tags, x: n.x, z: n.z, lon: n.lon, lat: n.lat,
    mode: poiKind(n.tags).startsWith('place=') || parseFloat(n.tags.level) < 0 ? 'none' : 'node' });
  for (const p of SRC.polys) { if (!p.tags.name || !poiKind(p.tags) || seen.has(p.type + p.id)) continue; seen.add(p.type + p.id);
    const c = interiorPoint(p), ll = toLonLat(c[0], c[1]), k = poiKind(p.tags);
    pois.push({ pid: `osm:${p.type}/${p.id}`, name: p.tags.name, kind: k, tags: subset(p.tags), raw: p.tags, x: r2(c[0]), z: r2(c[1]), lon: +ll[0].toFixed(7), lat: +ll[1].toFixed(7),
      mode: isBuilding(p.tags) ? 'building' : (p.tags.highway || k.startsWith('place=') || isWater(p.tags)) ? 'none' : 'area', buildingId: `${p.type}/${p.id}` }); }
}
pois.sort((a, b) => (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0));
for (const q of pois) if (q.mode === 'node' && q.raw && (q.raw.shop || SHOP_AMENITY.has(q.raw.amenity))) { const b = inBuilding(q.x, q.z); if (b) b.hasShop = true; }

function classify(b) {
  const t = b.tags, T = String(t.building).toLowerCase();
  if (T === 'roof' || T === 'carport' || T === 'canopy') return { kind: 0, canopy: true, small: true };
  if (CHURCH_T.has(T) || t.amenity === 'place_of_worship') return { kind: 8 };
  if (SMALL_T.has(T)) return { kind: 0, small: true };
  if (INDUS_T.has(T)) return { kind: 4, big: true };
  if (SHOP_T.has(T) || t.shop || SHOP_AMENITY.has(t.amenity) || b.hasShop) return { kind: 2, big: T === 'retail' || T === 'commercial' || T === 'supermarket' };
  if (CIVIC_T.has(T) || t.office || CIVIC_AMENITY.has(t.amenity) || t.tourism === 'hotel' || t.tourism === 'museum') return { kind: 3 };
  const S = t._subtype; // Overture grouping of the OSM building value
  if (S === 'religious') return { kind: 8 };
  if (S === 'outbuilding' || S === 'service') return { kind: 0, small: true };
  if (S === 'industrial' || S === 'agricultural') return { kind: 4, big: true };
  if (S === 'commercial') return { kind: 2 };
  if (S === 'civic' || S === 'education' || S === 'medical' || S === 'entertainment' || S === 'transportation' || S === 'military') return { kind: 3 };
  // untyped buildings inside OSM landuse=retail/commercial get shopfronts
  if ((T === 'yes' || !S) && !['house', 'detached', 'semidetached_house', 'terrace', 'residential', 'apartments', 'bungalow'].includes(T) && b.area > 30 && retailIdx.hit(b.cx, b.cz)) return { kind: 2 };
  return { kind: 1 };
}
const DEFAULT_H = { house: 5.6, detached: 5.6, semidetached_house: 5.6, terrace: 5.8, residential: 6, bungalow: 3, apartments: 10, retail: 8, commercial: 9, office: 11, hotel: 12,
  church: 10, chapel: 7, cathedral: 20, industrial: 7, warehouse: 7, school: 7, university: 11, hospital: 12, civic: 10, public: 9 };

// ---- colours ---------------------------------------------------------------------------------------------------------
const pick = (r, table) => { let s = 0; for (const [, w] of table) s += w; let v = r * s; for (const [k, w] of table) { v -= w; if (v <= 0) return k; } return table[0][0]; };
const RENDER = [['wall_cream', 26], ['wall_white', 22], ['wall_yellow', 12], ['wall_pink', 10], ['wall_sage', 8], ['wall_blue', 5], ['wall_grey', 8], ['render_ochre', 4]];
const BRICK = [['brick_red', 60], ['brick_orange', 25], ['brick_brown', 15]];
const hex2rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const WALL_KEYS = ['stone', 'stone_warm', 'heavitree', 'limestone_grey', 'granite', 'wall_cream', 'wall_white', 'wall_yellow', 'wall_pink', 'wall_blue', 'wall_sage', 'wall_grey', 'brick_red', 'brick_orange', 'brick_brown', 'brick_buff', 'concrete', 'timber_black', 'render_ochre'];
const ROOF_KEYS = ['slate', 'slate_dark', 'slate_blue', 'clay_tile', 'roof_flat', 'copper_green', 'lead'];
const CSS = { white: '#ffffff', cream: '#f5f0dc', beige: '#e8dcc0', yellow: '#f0e090', pink: '#f0c8c0', red: '#b05040', brown: '#8a6a55', grey: '#b0b0b0', gray: '#b0b0b0', silver: '#c0c0c0', lightgrey: '#d3d3d3', blue: '#a0c0e0', green: '#b0d0a0',
  black: '#333333', orange: '#d39a7a', tan: '#d2b48c', maroon: '#800000', ivory: '#fffff0', darkgrey: '#707070', darkgray: '#707070' };
function nearestPalette(colour, keys) {
  if (!colour) return null; let c = String(colour).trim().toLowerCase().replace(/[ _-]/g, ''); if (CSS[c]) c = CSS[c];
  if (/^#[0-9a-f]{3}$/.test(c)) c = '#' + [...c.slice(1)].map(ch => ch + ch).join('');
  if (!/^#[0-9a-f]{6}$/.test(c)) return null;
  const [r, g, b] = hex2rgb(c); let best = null, bd = Infinity;
  // compare against a darker "real paint" version of each wash so that e.g. #b05040 maps to brick, not pink
  for (const k of keys) { const [pr, pg, pb] = hex2rgb(PALETTE[P(k)][1]); const d = Math.min((r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2, (r - pr * 0.8) ** 2 + (g - pg * 0.8) ** 2 + (b - pb * 0.8) ** 2); if (d < bd) { bd = d; best = k; } }
  return best;
}
function wallColour(b, r, rb) { // r: per-building rng, rb: per-terrace(blob) rng
  const t = b.tags, m = String(t['building:material'] || t['building:facade:material'] || '').toLowerCase();
  const c = nearestPalette(t['building:colour'] || t['building:color'] || t['building:facade:colour'], WALL_KEYS); if (c) return c;
  if (m) {
    if (m.includes('brick')) return pick(rb(), BRICK);
    if (m === 'sandstone') return 'heavitree';
    if (m === 'limestone') return 'limestone_grey';
    if (m === 'granite') return 'granite';
    if (m.includes('stone') || m === 'masonry') return pick(rb(), [['stone', 40], ['limestone_grey', 25], ['heavitree', 35]]);
    if (['plaster', 'render', 'stucco', 'cob', 'cement'].some(k => m.includes(k))) return pick(r(), RENDER);
    if (m.includes('concrete')) return 'concrete';
    if (m.includes('wood') || m.includes('timber')) return 'timber_black';
    if (m.includes('glass')) return 'glass';
    if (m.includes('metal') || m.includes('steel')) return 'wall_grey';
  }
  if (b.cls.kind === 8) return pick(rb(), [['heavitree', 55], ['limestone_grey', 20], ['stone', 25]]);
  if (b.cls.kind === 4 || (b.area > 900 && b.cls.kind !== 3) || (b.cls.big && b.area > 500)) return pick(rb(), [['concrete', 40], ['brick_buff', 25], ['wall_grey', 20], ['brick_brown', 15]]);
  if (b.cls.kind === 3) return pick(rb(), [['stone', 22], ['limestone_grey', 14], ['brick_red', 24], ['heavitree', 10], ['concrete', 10], ['wall_cream', 12], ['brick_buff', 8]]);
  if (b.cls.small) return pick(r(), [['brick_red', 35], ['wall_grey', 20], ['concrete', 15], ['timber_black', 10], ['wall_cream', 20]]);
  if (b.cls.kind === 2) { // shopping streets: mostly painted render, some brick and stone
    return pick(r(), [['wall_cream', 22], ['wall_white', 16], ['brick_red', 18], ['wall_yellow', 8], ['wall_pink', 6], ['wall_sage', 5], ['brick_orange', 8], ['stone', 6], ['wall_grey', 5], ['heavitree', 3], ['wall_blue', 3]]);
  }
  // houses: a terrace (one LiDAR blob) is either brick or render; painted houses vary individually
  if (rb() < 0.46) return r() < 0.12 ? pick(r(), RENDER) : pick(rb(), BRICK);
  return r() < 0.08 ? pick(r(), BRICK) : (r() < 0.03 ? 'heavitree' : pick(r(), RENDER));
}
function roofColour(b, r, rb) {
  const t = b.tags, m = String(t['roof:material'] || '').toLowerCase();
  const c = nearestPalette(t['roof:colour'] || t['roof:color'], ROOF_KEYS); if (c) return c;
  if (m) {
    if (m.includes('slate')) return pick(rb(), [['slate', 50], ['slate_dark', 30], ['slate_blue', 20]]);
    if (m.includes('tile')) return 'clay_tile';
    if (m.includes('copper')) return 'copper_green';
    if (m.includes('lead') || m.includes('metal') || m.includes('zinc')) return 'lead';
    if (m.includes('concrete') || m.includes('tar') || m.includes('gravel') || m.includes('bitumen')) return 'roof_flat';
    if (m.includes('glass')) return 'glass';
  }
  if (b.roof === 'flat' || b.roof === 'canopy') return b.cls.kind === 8 ? 'lead' : 'roof_flat';
  const table = [['slate', 45], ['slate_dark', 25], ['slate_blue', 15], ['clay_tile', 15]];
  return r() < 0.8 ? pick(rb(), table) : pick(r(), table);
}

// ---- per-building parameters -------------------------------------------------------------------------------------
const GABLE_SLOPE = 0.7, MAX_RISE = 4.5;
function prepare(b) {
  const t = b.tags, T = String(t.building).toLowerCase();
  b.cls = classify(b);
  b.seed = hash32(b.num) & 255;
  const r = rng(b.num * 7 + 3);
  const gs = b.outer.map(p => hAt(p[0], p[1])); gs.push(hAt(b.cx, b.cz)); gs.sort((x, y) => x - y);
  b.yMin = gs[0]; b.yRef = gs[gs.length >> 1];
  b.corner = cornerRing(b.outer); b.cornerInners = b.inners.map(h => cornerRing(h));
  const blob = blobAt(b.cx, b.cz); b.blob = blob;
  const rb = rng(blob ? 900001 + blob.idx * 13 : b.num * 11 + 5);
  const med = blob ? blob.h : null, p95 = blob ? Math.max(blob.hp95, blob.h) : null;
  const tagH = parseFloat(t.height), levels = parseFloat(t['building:levels']);
  const fallbackH = tagH > 1.5 && tagH < 150 ? tagH : levels > 0 && levels < 40 ? levels * 3.1 : (DEFAULT_H[T] ?? (b.cls.small ? 2.6 : b.cls.kind === 2 ? 8 : b.cls.kind === 3 ? 10 : b.cls.kind === 4 ? 7 : b.cls.kind === 8 ? 9 : 6));
  const shape = String(t['roof:shape'] || '').toLowerCase(), pitchedTag = ['gabled', 'hipped', 'pitched', 'half-hipped', 'gambrel', 'mansard', 'pyramidal'].includes(shape);
  // --- roof type
  const c = b.corner, isRect = c.length === 4 && !b.inners.length && c.every((p, i) => { const a = c[(i + 3) % 4], n = c[(i + 1) % 4];
    const ux = a[0] - p[0], uz = a[1] - p[1], vx = n[0] - p[0], vz = n[1] - p[1]; return Math.abs((ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1)) < 0.26; });
  let roof;
  if (b.cls.canopy) roof = 'canopy';
  else if (shape === 'flat' || (b.cls.small && b.area < 14)) roof = 'flat';
  else if (b.cls.kind === 8) roof = b.area > 2500 ? 'flat' : (isRect ? 'gabled' : 'hipped');
  else if (b.area > 700 || (b.cls.big && b.area > 300)) roof = 'flat';
  else if (blob && p95 - med < 0.7 && !pitchedTag) roof = 'flat';
  else roof = isRect ? 'gabled' : 'hipped';
  let rise = 0;
  if (roof === 'gabled') {
    // ridge runs between party walls (terraces: parallel to the street); otherwise along the long axis
    const len = (i) => Math.hypot(c[(i + 1) % 4][0] - c[i][0], c[(i + 1) % 4][1] - c[i][1]);
    const party = [0, 1, 2, 3].map(i => { // share of this corner edge made of fine edges shared with a neighbour
      let s = 0; const a = c[i], e = c[(i + 1) % 4], n = b.outer.length;
      for (let k = 0; k < n; k++) { const p = b.outer[k], q = b.outer[(k + 1) % n];
        if (distPointSeg(p[0], p[1], a[0], a[1], e[0], e[1]) < 0.2 && distPointSeg(q[0], q[1], a[0], a[1], e[0], e[1]) < 0.2 && sharedWith(b, p, q)) s += Math.hypot(q[0] - p[0], q[1] - p[1]); }
      return s / (len(i) || 1); });
    const p02 = Math.max(party[0], party[2]) > 0.5, p13 = Math.max(party[1], party[3]) > 0.5;
    let e = (len(0) + len(2) <= len(1) + len(3)) ? 0 : 1; // gable ends on the short sides by default
    if (p02 && !p13) e = 0; else if (p13 && !p02) e = 1;
    const span = (len(e) + len(e + 2)) / 2, along = (len(e + 1) + len((e + 3) % 4)) / 2;
    if (span > 16 || (span > along * 2.5 && span > 11)) roof = 'hipped'; // too wide for one gable
    else { b.gableEdge = e; rise = Math.min(MAX_RISE, Math.max(0.8, span / 2 * GABLE_SLOPE)); }
  }
  if (roof === 'hipped') {
    b.sk = skeleton(b.corner, b.cornerInners);
    if (!b.sk) roof = 'flat'; else rise = Math.min(b.cls.kind === 8 ? 6 : MAX_RISE, Math.max(0.8, b.sk.maxT * GABLE_SLOPE));
  }
  // --- heights (metres above yRef)
  let eave;
  if (roof === 'canopy') eave = Math.min(8, Math.max(2.6, blob ? med : (tagH > 1.5 ? tagH : 3.5)));
  else if (roof === 'flat') eave = blob ? (med + p95) / 2 : fallbackH;
  else {
    if (blob) { rise = Math.min(rise, Math.max(0.8, (p95 - med) * 2.2 + 0.4)); eave = Math.max(p95, med + rise * 0.5) - rise; }
    else if (tagH > 1.5 && tagH < 150) eave = tagH - rise; else eave = fallbackH;
  }
  if (b.cls.small && roof !== 'canopy') eave = Math.min(eave, 3.4);
  // Cathedral precinct: an untagged building hard against the Cathedral shares its LiDAR height blob and came out as a tower block.
  // Without a height of its own it is a low stone range (cloister rooms, vestries), not ten storeys of brick.
  b.precinct = !(tagH > 1.5) && !(levels > 0) && eave > 11 && lmFootprints.some(f => f.id === 'cathedral' && (ringDist(b.cx, b.cz, f.outer) < 22 || b.outer.some(q => ringDist(q[0], q[1], f.outer) < 3)));
  if (b.precinct) { eave = 6.5; if (roof === 'flat') rise = 0; else rise = Math.min(rise, 2.2); }
  eave = Math.min(45, Math.max(b.cls.small ? 2.0 : 2.6, eave));
  b.roof = roof; b.rise = rise; b.eaveY = b.yRef + eave; b.eave = eave;
  b.parapet = roof === 'flat' && b.area >= 60 && !b.cls.small ? 0.45 : 0;
  b.wallTop = b.eaveY + b.parapet; b.wallBot = roof === 'canopy' ? b.eaveY - 0.35 : b.yMin - 1.5;
  b.wallPal = P(wallColour(b, r, rb)); b.roofPal = P(roofColour(b, r, rb));
  if (b.precinct) b.wallPal = P('stone');
  b.shade = 200 + Math.round((r() - 0.5) * 26); b.roofShade = 200 + Math.round((r() - 0.5) * 18);
  b.chimneys = (b.cls.kind === 1 && !b.cls.small && b.area < 220 && b.area > 28 && (roof === 'gabled' || roof === 'hipped')) ? (r() < 0.3 ? 2 : 1) : 0;
  b.chimPal = P(pick(r(), [['brick_red', 55], ['brick_dark', 25], ['brick_orange', 20]])); b.chimFlip = r() < 0.5;
  b.key = chunkKey(b.cx, b.cz);
}
for (const b of buildings) prepare(b);

// ---- street character (tools/lib/street-character.mjs): walls that front a preset street are cut into plots, each with its
// own front type, colours and seed. b.fronts: outer-ring edge index -> [{t0,t1,f}] pieces; `plots` feeds the street dressing.
const plots = [];
{ let nWalls = 0;
  for (const b of buildings) {
    if (b.cls.canopy || b.cls.small || b.cls.kind === 8 || b.roof === 'canopy') continue;
    const ring = b.outer, n = ring.length, tag = new Array(n).fill(null), E = [];
    for (let i = 0; i < n; i++) {
      const a = ring[i], c = ring[(i + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz); E.push({ a, c, dx, dz, len });
      if (len < 0.6 || sharedWith(b, a, c)) continue;
      const nx = dz / len, nz = -dx / len, mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2; let best = null;
      for (const s of wayGrid.query(mx - MAX_REACH, mz - MAX_REACH, mx + MAX_REACH, mz + MAX_REACH)) {
        if (!s.w.name || !STREETS[s.w.name] || s.w.area) continue;
        const cl = closestOnSeg(mx, mz, s.ax, s.az, s.bx, s.bz); if (cl.d < 0.3 || (best && cl.d >= best.d)) continue;
        const sec = sectionFor(s.w.name, mx, mz); if (!sec || cl.d > sec.reach) continue;
        if (((cl.x - mx) * nx + (cl.z - mz) * nz) / cl.d < 0.5) continue;                       // the wall must look at the street
        const sl = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1; if (Math.abs(dx * (s.bx - s.ax) + dz * (s.bz - s.az)) / (len * sl) < 0.5) continue;   // and run along it
        if ([0.3, 0.65].some(t => inBuilding(mx + nx * 0.5 + (cl.x - mx) * t, mz + nz * 0.5 + (cl.z - mz) * t))) continue;   // with nothing in between
        best = { d: cl.d, sec, way: s.w };
      }
      tag[i] = best;
      if (process.env.LX_CHAR_DEBUG && !best && len > 3) { const nw = nearestWay(mx, mz, 14, (w) => !!STREETS[w.name]); if (nw) { const sl = Math.hypot(nw.seg.bx - nw.seg.ax, nw.seg.bz - nw.seg.az) || 1;
        console.log(`untagged ${b.id} kind${b.cls.kind} small${!!b.cls.small} mid ${mx.toFixed(0)},${mz.toFixed(0)} len ${len.toFixed(1)} d ${nw.d.toFixed(1)} face ${(((nw.x - mx) * nx + (nw.z - mz) * nz) / nw.d).toFixed(2)} par ${(Math.abs(dx * (nw.seg.bx - nw.seg.ax) + dz * (nw.seg.bz - nw.seg.az)) / (len * sl)).toFixed(2)} blocked ${[0.3, 0.65].some(t => inBuilding(mx + nx * 0.5 + (nw.x - mx) * t, mz + nz * 0.5 + (nw.z - mz) * t))}`); } }
    }
    if (!tag.some(Boolean)) continue;
    let start = 0; for (let i = 0; i < n; i++) if (tag[i] && !tag[(i + n - 1) % n]) { start = i; break; }
    b.fronts = new Map(); let biggest = null;
    for (let k = 0; k < n;) {
      const i0 = (start + k) % n; if (!tag[i0]) { k++; continue; }
      const run = [i0]; k++;
      while (k < n) { const j = (start + k) % n, pe = E[run[run.length - 1]], e = E[j];
        if (!tag[j] || tag[j].sec !== tag[i0].sec || (pe.dx * e.dx + pe.dz * e.dz) / (pe.len * e.len) < 0.82) break; run.push(j); k++; }
      const sec = tag[i0].sec, total = run.reduce((t, j) => t + E[j].len, 0), r = rng(b.num * 17 + i0 * 131 + 7);
      const cuts = cutPlots(total, sec.plot, r);
      // snap plot boundaries to nearby wall corners, so no plot ends in a sliver
      const corners = []; { let d = 0; for (const j of run) { d += E[j].len; corners.push(d); } corners.pop(); }
      for (let q = 1; q < cuts.length; q++) { const c = corners.find(v => Math.abs(v - cuts[q][0]) < 1.1); if (c !== undefined) { cuts[q][0] = c; cuts[q - 1][1] = c; } }
      let prev = null, d0 = 0; const fs_ = cuts.map(() => { const f = pickFront(sec, r, prev, P); prev = f; return f; });
      for (const j of run) { const e = E[j], d1 = d0 + e.len, pieces = [];
        cuts.forEach(([c0, c1], q) => { const lo = Math.max(c0, d0), hi = Math.min(c1, d1); if (hi - lo < 0.05) return;
          const t0 = (lo - d0) / e.len, t1 = (hi - d0) / e.len, f = fs_[q], nx = e.dz / e.len, nz = -e.dx / e.len;
          pieces.push({ t0, t1, f });
          const pl = { sec, way: tag[j].way, f, b, ax: e.a[0] + e.dx * t0, az: e.a[1] + e.dz * t0, cx: e.a[0] + e.dx * t1, cz: e.a[1] + e.dz * t1, nx, nz, len: hi - lo, plot: f };
          plots.push(pl); if (!biggest || pl.len > biggest.len) biggest = pl; });
        if (pieces.length) { b.fronts.set(j, pieces); nWalls++; } d0 = d1; }
    }
    if (biggest && b.area < 500) { b.wallPal = biggest.f.pal; b.shade = biggest.f.shade; }       // side and back walls follow the main front
  }
  log(`street character: ${plots.length} plot fronts on ${nWalls} walls (${Object.keys(STREETS).join(', ')})`);
}
log(`buildings: ${buildings.length} kept (${buildings.filter(b => b.blob).length} with LiDAR height) — gabled ${buildings.filter(b => b.roof === 'gabled').length}, hipped ${buildings.filter(b => b.roof === 'hipped').length}, flat ${buildings.filter(b => b.roof === 'flat').length}, canopy ${buildings.filter(b => b.roof === 'canopy').length}`);

// =====================================================================================================================
// 6. Building meshes
// =====================================================================================================================
const UP = [0, 1, 0];
function meshBuilding(b, M) {
  const { yRef, wallBot, wallTop, eaveY, seed } = b, kind = b.cls.kind;
  // ---- walls
  const rings = [b.outer, ...b.inners], later = []; let face = 0;
  b.culled = new Set();
  for (const ring of rings) {
    let u = 0; const n = ring.length;
    for (let i = 0; i < n; i++, face++) {
      const a = ring[i], c = ring[(i + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.02) continue;
      if (u + len > 320) u = 0;
      const others = sharedWith(b, a, c);
      if (others && others.some(o => o.wallTop >= wallTop - 0.3 && o.wallBot <= wallBot + 2 && o.roof !== 'canopy') && b.roof !== 'canopy') { b.culled.add(ekey(a, c)); u += len; continue; }
      const nx = dz / len, nz = -dx / len, s = b.shade + ((hash32(b.num + face * 31) % 9) - 4);
      const pieces = ring === b.outer && b.fronts && b.fronts.get(i);
      if (pieces) { // street-character plots: same wall plane, own colours / seed / kind per plot, optional parapet or gable
        for (const { t0, t1, f } of pieces) {
          const p = [a[0] + dx * t0, a[1] + dz * t0], q = [a[0] + dx * t1, a[1] + dz * t1], top = wallTop + f.top, sp = f.shade + ((hash32(b.num + face * 31) % 7) - 3), u0 = u + len * t0, u1 = u + len * t1;
          M.quad([p[0], wallBot, p[1]], [q[0], wallBot, q[1]], [q[0], top, q[1]], [p[0], top, p[1]], [nx, 0, nz], f.pal, f.kind, f.seed, [sp - 18, sp - 18, sp + 3, sp + 3],
            [[u0, wallBot - yRef], [u1, wallBot - yRef], [u1, top - yRef], [u0, top - yRef]]);
          if (top > eaveY + 0.15) later.push(() => M.quad([p[0], eaveY + 0.1, p[1]], [q[0], eaveY + 0.1, q[1]], [q[0], top, q[1]], [p[0], top, p[1]], [-nx, 0, -nz], f.pal, 0, seed, sp - 14));
          const w = (t1 - t0) * len;
          if (f.gable && w > 3.4 && w < 9.5) later.push(() => { // street-facing gable with a short roof running back into the building
            const gh = Math.min(w * 0.55, 3.6), D = 4, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], yA = top + gh, bk = (v) => [v[0] - nx * D, v[1] - nz * D], pb = bk(p), qb = bk(q), mb = bk(m);
            M.tri([p[0], top, p[1]], [q[0], top, q[1]], [m[0], yA, m[1]], [nx, 0, nz], f.pal, f.kind, f.seed, sp + 2, [[u0, top - yRef], [u1, top - yRef], [(u0 + u1) / 2, yA - yRef]]);
            M.tri([pb[0], top, pb[1]], [qb[0], top, qb[1]], [mb[0], yA, mb[1]], [-nx, 0, -nz], f.pal, 0, seed, sp - 14);
            const sl = Math.hypot(w / 2, gh);
            M.quad([p[0], top, p[1]], [pb[0], top, pb[1]], [mb[0], yA, mb[1]], [m[0], yA, m[1]], UP, b.roofPal, 5, seed, b.roofShade + 3, [[0, 0], [D, 0], [D, sl], [0, sl]]);
            M.quad([qb[0], top, qb[1]], [q[0], top, q[1]], [m[0], yA, m[1]], [mb[0], yA, mb[1]], UP, b.roofPal, 5, seed, b.roofShade - 3, [[0, 0], [D, 0], [D, sl], [0, sl]]);
          });
        }
        u += len; continue;
      }
      M.quad([a[0], wallBot, a[1]], [c[0], wallBot, c[1]], [c[0], wallTop, c[1]], [a[0], wallTop, a[1]], [nx, 0, nz], b.wallPal, kind, seed, [s - 18, s - 18, s + 3, s + 3],
        [[u, wallBot - yRef], [u + len, wallBot - yRef], [u + len, wallTop - yRef], [u, wallTop - yRef]]);
      if (b.parapet) M.quad([a[0], eaveY + 0.1, a[1]], [c[0], eaveY + 0.1, c[1]], [c[0], wallTop, c[1]], [a[0], wallTop, a[1]], [-nx, 0, -nz], b.wallPal, 0, seed, s - 14);
      u += len;
    }
  }
  for (const fn of later) fn();
  // ---- roof
  const rs = b.roofShade, RP = b.roofPal;
  if (b.roof === 'gabled') {
    const c = b.corner, e = b.gableEdge, C = (i) => c[(i + 4) % 4], ridgeY = eaveY + b.rise;
    const m1 = [(C(e)[0] + C(e + 1)[0]) / 2, (C(e)[1] + C(e + 1)[1]) / 2], m2 = [(C(e + 2)[0] + C(e + 3)[0]) / 2, (C(e + 2)[1] + C(e + 3)[1]) / 2];
    const slopeLen = (p, m) => Math.hypot(Math.hypot(p[0] - m[0], p[1] - m[1]), b.rise);
    const side = (p, q, mp, mq, k) => { // eave p->q, ridge mp->mq
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), sl = slopeLen(p, mp);
      M.quad([p[0], eaveY, p[1]], [q[0], eaveY, q[1]], [mq[0], ridgeY, mq[1]], [mp[0], ridgeY, mp[1]], UP, RP, 5, seed, rs + k, [[0, 0], [L, 0], [L, sl], [0, sl]]);
    };
    side(C(e + 1), C(e + 2), m1, m2, 3); side(C(e + 3), C(e), m2, m1, -3);
    for (const [p, q, m] of [[C(e), C(e + 1), m1], [C(e + 2), C(e + 3), m2]]) {
      const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1;
      M.tri([p[0], eaveY, p[1]], [q[0], eaveY, q[1]], [m[0], ridgeY, m[1]], [dz / L, 0, -dx / L], b.wallPal, kind === 2 ? 1 : kind, seed, b.shade + 2, [[0, eaveY - yRef], [L, eaveY - yRef], [L / 2, ridgeY - yRef]]);
    }
    if (b.chimneys) {
      const dx = m2[0] - m1[0], dz = m2[1] - m1[1], L = Math.hypot(dx, dz) || 1, ts = b.chimneys === 2 ? [0.6 / L + 0.04, 1 - 0.6 / L - 0.04] : [b.chimFlip ? 0.6 / L + 0.04 : 1 - 0.6 / L - 0.04];
      if (L > 3) for (const t of ts) chimney(M, b, m1[0] + dx * t, m1[1] + dz * t, dx / L, dz / L, ridgeY);
    }
  } else if (b.roof === 'hipped') {
    const sk = b.sk, slope = b.rise / sk.maxT; let fi = 0;
    for (const poly of sk.p) {
      const pts = poly.map(i => sk.v[i]); if (pts.length < 3) continue;
      const base = pts.filter(p => p[2] < 1e-4); let ex = 1, ez = 0, ox = pts[0][0], oz = pts[0][1];
      if (base.length >= 2) { ex = base[1][0] - base[0][0]; ez = base[1][1] - base[0][1]; const l = Math.hypot(ex, ez) || 1; ex /= l; ez /= l; ox = base[0][0]; oz = base[0][1]; }
      const sl = Math.sqrt(1 + slope * slope), uvOf = (p) => [Math.abs((p[0] - ox) * ex + (p[1] - oz) * ez), p[2] * sl];
      const k = ((fi++ * 5) % 7) - 3;
      for (const [p, q, s] of earclip(pts)) M.tri([p[0], eaveY + p[2] * slope, p[1]], [q[0], eaveY + q[2] * slope, q[1]], [s[0], eaveY + s[2] * slope, s[1]], UP, RP, 5, seed, rs + k, [uvOf(p), uvOf(q), uvOf(s)]);
    }
    if (b.chimneys) { let top = sk.v[0]; for (const v of sk.v) if (v[2] > top[2]) top = v;
      let ex = 1, ez = 0, bl = 0; const c = b.corner; for (let i = 0; i < c.length; i++) { const q = c[(i + 1) % c.length], l = Math.hypot(q[0] - c[i][0], q[1] - c[i][1]); if (l > bl) { bl = l; ex = (q[0] - c[i][0]) / l; ez = (q[1] - c[i][1]) / l; } }
      chimney(M, b, top[0], top[1], ex, ez, eaveY + top[2] * slope); }
  } else { // flat or canopy
    const y = b.roof === 'canopy' ? wallTop : eaveY + (b.parapet ? 0.1 : 0);
    const tris = triangulate(b.corner, b.cornerInners);
    for (const [p, q, s] of tris) M.tri([p[0], y, p[1]], [q[0], y, q[1]], [s[0], y, s[1]], UP, RP, 5, seed, rs, [[p[0] - b.cx, p[1] - b.cz], [q[0] - b.cx, q[1] - b.cz], [s[0] - b.cx, s[1] - b.cz]]);
    if (b.roof === 'canopy') for (const [p, q, s] of tris) M.tri([p[0], wallBot, p[1]], [q[0], wallBot, q[1]], [s[0], wallBot, s[1]], [0, -1, 0], RP, 0, seed, rs - 30);
  }
  M.endObject();
}
function chimney(M, b, x, z, ex, ez, ridgeY) { // small brick stack straddling the ridge
  const hl = 0.45, hwd = 0.3, y0 = ridgeY - 0.7, y1 = ridgeY + 1.05, px = -ez, pz = ex;
  const c = [[-hl, -hwd], [hl, -hwd], [hl, hwd], [-hl, hwd]].map(([a, d]) => [x + ex * a + px * d, z + ez * a + pz * d]);
  if (ringArea(c) < 0) c.reverse();
  for (let i = 0; i < 4; i++) { const a = c[i], d = c[(i + 1) % 4], dx = d[0] - a[0], dz = d[1] - a[1], l = Math.hypot(dx, dz);
    M.quad([a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [a[0], y1, a[1]], [dz / l, 0, -dx / l], b.chimPal, 0, b.seed, 190 + (i % 2) * 8); }
  M.quad([c[0][0], y1, c[0][1]], [c[1][0], y1, c[1][1]], [c[2][0], y1, c[2][1]], [c[3][0], y1, c[3][1]], UP, b.chimPal, 0, b.seed, 170);
}
function meshBlock(b, M) { // LO: simplified footprint, flat top at mid-roof height
  if (b.roof === 'canopy' || b.area < 22) return;
  let ring = simplifyRing(b.corner, 1.5); if (!ring || Math.abs(ringArea(ring)) < 18) return; if (ringArea(ring) < 0) ring.reverse();
  const holes = b.cornerInners.filter(h => Math.abs(ringArea(h)) > 80).map(h => simplifyRing(h, 1.5)).filter(Boolean).map(h => (ringArea(h) > 0 ? h.reverse() : h));
  const top = b.eaveY + (b.roof === 'flat' ? b.parapet : b.rise * 0.45), bot = b.yMin - 1;
  for (const r of [ring, ...holes]) for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length], dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.05) continue;
    M.quad([a[0], bot, a[1]], [c[0], bot, c[1]], [c[0], top, c[1]], [a[0], top, a[1]], [dz / len, 0, -dx / len], b.wallPal, 12, b.seed, b.shade); }
  for (const [p, q, s] of triangulate(ring, holes)) M.tri([p[0], top, p[1]], [q[0], top, q[1]], [s[0], top, s[1]], UP, b.roofPal, 5, b.seed, b.roofShade);
  M.endObject();
}

// =====================================================================================================================
// 7. Chunk containers
// =====================================================================================================================
const chunks = new Map();
for (let cz = CZ0; cz <= CZ1; cz++) for (let cx = CX0; cx <= CX1; cx++) chunks.set(`${cx}_${cz}`, { k: `${cx}_${cz}`, cx, cz, hi: new MeshBuilder(), lo: new MeshBuilder(), nB: 0, trees: [], colliders: [], walk: [], labels: [], lamps: [], dressing: [], decks: [], landmarks: [] });
const chunkAt = (x, z) => chunks.get(chunkKey(x, z));
for (const b of buildings) { const c = chunks.get(b.key); meshBuilding(b, c.hi); meshBlock(b, c.lo); c.nB++; }
log(`meshes: ${[...chunks.values()].reduce((s, c) => s + c.hi.tris, 0)} hi triangles, ${[...chunks.values()].reduce((s, c) => s + c.lo.tris, 0)} lo triangles`);
for (const e of LM.entries) { const c = chunkAt(e.x, e.z); if (c) c.landmarks.push(e.id); }

// =====================================================================================================================
// 8. Colliders
// =====================================================================================================================
const PIECE = 0.5;
/** true when (x,z) lies in the guaranteed-walkable ribbon of a mapped way (optionally ignoring one way) */
function inClearance(x, z, skipWay = null) { for (const s of wayGrid.at(x, z)) if (s.w !== skipWay && s.w.clear > 0 && distPointSeg(x, z, s.ax, s.az, s.bx, s.bz) < s.w.clear) return true; return false; }
const nearOtherBridge = (x, z, skipWay) => { for (const s of wayGrid.at(x, z)) if (s.w !== skipWay && s.w.bridge && distPointSeg(x, z, s.ax, s.az, s.bx, s.bz) < s.w.hw + 1.5) return true; return false; };
const colliderStats = { building: 0, barrier: 0, water: 0, parapet: 0, landmark: 0, boundary: 0, dropped: 0 };
function emitRun(ax, az, bx, bz, type) { // split at chunk borders, file under each chunk
  const c0x = Math.floor(Math.min(ax, bx) / CHUNK), c1x = Math.floor(Math.max(ax, bx) / CHUNK), c0z = Math.floor(Math.min(az, bz) / CHUNK), c1z = Math.floor(Math.max(az, bz) / CHUNK);
  if (c0x === c1x && c0z === c1z) { const c = chunks.get(`${c0x}_${c0z}`); if (c) { c.colliders.push(r2(ax), r2(az), r2(bx), r2(bz)); colliderStats[type]++; } return; }
  for (let cx = c0x; cx <= c1x; cx++) for (let cz = c0z; cz <= c1z; cz++) { const c = chunks.get(`${cx}_${cz}`); if (!c) continue;
    for (const l of clipLine([[ax, az], [bx, bz]], cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK)) { if (Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1]) < 0.02) continue;
      c.colliders.push(r2(l[0][0]), r2(l[0][1]), r2(l[1][0]), r2(l[1][1])); colliderStats[type]++; } }
}
/** Split a segment into <=0.5 m pieces, drop the ones `drop(mx,mz)` rejects, merge the surviving runs. */
function addCollider(ax, az, bx, bz, type, drop) {
  const len = Math.hypot(bx - ax, bz - az); if (len < 0.02) return;
  if (!drop) { emitRun(ax, az, bx, bz, type); return; }
  const n = Math.max(1, Math.ceil(len / PIECE)); let start = -1;
  for (let i = 0; i <= n; i++) {
    const dead = i === n || drop(ax + (bx - ax) * (i + 0.5) / n, az + (bz - az) * (i + 0.5) / n);
    if (!dead && start < 0) start = i;
    if (dead) { if (i < n && type !== 'parapet') colliderStats.dropped++; if (start >= 0) { emitRun(ax + (bx - ax) * start / n, az + (bz - az) * start / n, ax + (bx - ax) * i / n, az + (bz - az) * i / n, type); start = -1; } }
  }
}
const dropStd = (x, z) => inClearance(x, z);
for (const b of buildings) { if (b.roof === 'canopy') continue;
  for (const r of [b.outer, ...b.inners]) for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length]; if (sharedWith(b, a, c)) continue; addCollider(a[0], a[1], c[0], c[1], 'building', dropStd); } }
// barriers are solid AND visible: a thin wall / hedge / fence strip is added to the chunk's building mesh wherever the collider survives
const BARRIER = { wall: [1.15, 0.4, 'stone_dark', 6], city_wall: [5, 1.6, 'heavitree_dark', 6], retaining_wall: [1.2, 0.5, 'stone_dark', 6], hedge: [1.6, 1.0, 'hedge', 0], fence: [1.3, 0.12, 'wood_light', 0] };
let nBarrierTris = 0;
for (const w of barriers.sort((a, b) => a.id - b.id)) {
  const type = w.tags.historic === 'citywalls' || w.tags.barrier === 'city_wall' ? 'city_wall' : w.tags.barrier, [h0, th, pal, kind] = BARRIER[type];
  const th2 = th / 2, hTag = parseFloat(w.tags.height), h = hTag > 0.3 && hTag < 15 ? hTag : h0, seed = hash32(w.id) & 255, sh = 196 + (hash32(w.id * 3) % 12), touched = new Set();
  // skip stretches that run along a kept building's wall (the building is already solid and visible)
  for (let i = 1; i < w.pts.length; i++) {
    const A = w.pts[i - 1], B = w.pts[i], L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 0.05) continue;
    const nx = (B[1] - A[1]) / L, nz = -(B[0] - A[0]) / L, parts = Math.max(1, Math.ceil(L / 6));
    for (let k = 0; k < parts; k++) {
      const ax = A[0] + (B[0] - A[0]) * k / parts, az = A[1] + (B[1] - A[1]) * k / parts, bx = A[0] + (B[0] - A[0]) * (k + 1) / parts, bz = A[1] + (B[1] - A[1]) * (k + 1) / parts;
      const len = L / parts, n = Math.max(1, Math.ceil(len / PIECE)); let start = -1;
      for (let j = 0; j <= n; j++) {
        const mx = ax + (bx - ax) * (j + 0.5) / n, mz = az + (bz - az) * (j + 0.5) / n, dead = j === n || inClearance(mx, mz) || !inBBox(mx, mz) || inLandmark(mx, mz) || !!inBuilding(mx, mz);
        if (!dead && start < 0) start = j;
        if (dead && start >= 0) {
          const p = [ax + (bx - ax) * start / n, az + (bz - az) * start / n], q = [ax + (bx - ax) * j / n, az + (bz - az) * j / n]; start = -1;
          emitRun(p[0], p[1], q[0], q[1], 'barrier');
          const c = chunkAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); if (!c) continue; const M = c.hi; touched.add(M);
          const gp = hAt(p[0], p[1]), gq = hAt(q[0], q[1]), t0 = M.tris;
          const P0 = [p[0] + nx * th2, p[1] + nz * th2], P1 = [p[0] - nx * th2, p[1] - nz * th2], Q0 = [q[0] + nx * th2, q[1] + nz * th2], Q1 = [q[0] - nx * th2, q[1] - nz * th2];
          M.quad([P0[0], gp - 0.8, P0[1]], [Q0[0], gq - 0.8, Q0[1]], [Q0[0], gq + h, Q0[1]], [P0[0], gp + h, P0[1]], [nx, 0, nz], P(pal), kind, seed, [sh - 14, sh - 14, sh, sh]);
          M.quad([P1[0], gp - 0.8, P1[1]], [Q1[0], gq - 0.8, Q1[1]], [Q1[0], gq + h, Q1[1]], [P1[0], gp + h, P1[1]], [-nx, 0, -nz], P(pal), kind, seed, [sh - 14, sh - 14, sh, sh]);
          if (th >= 0.3) M.quad([P0[0], gp + h, P0[1]], [Q0[0], gq + h, Q0[1]], [Q1[0], gq + h, Q1[1]], [P1[0], gp + h, P1[1]], UP, P(pal), kind, seed, sh + 6);
          nBarrierTris += M.tris - t0;
        }
      }
    }
  }
  for (const M of touched) M.endObject();
}
for (const p of waterIdx.items) for (const r of [p.outer, ...p.inners]) for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length];
  // an edge shared by two water polygons is not a shore (rivers are mapped in sections)
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, ox = (c[1] - a[1]) / l * 0.4, oz = -(c[0] - a[0]) / l * 0.4;
  addCollider(a[0], a[1], c[0], c[1], 'water', (x, z) => inClearance(x, z) || bridgeIdx.all(x, z).some(p => !p.deck) || (inWater(x + ox, z + oz) && inWater(x - ox, z - oz))); }
for (const w of ways) { // parapets: both sides of every stretch of way that runs over water (bridges with a deck get theirs with the deck, below)
  if (w.area || w.deck || w.stage) continue; const off = Math.max(w.hw, w.clear) + 0.1;
  for (let i = 1; i < w.pts.length; i++) { const a = w.pts[i - 1], b = w.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    for (const s of [1, -1]) addCollider(a[0] + nx * off * s, a[1] + nz * off * s, b[0] + nx * off * s, b[1] + nz * off * s, 'parapet',
      (x, z) => !inWater(x - nx * off * s, z - nz * off * s) || inClearance(x, z, w) || nearOtherBridge(x, z, w)); } }
for (let i = 0; i + 3 < LM.colliders.length; i += 4) addCollider(LM.colliders[i], LM.colliders[i + 1], LM.colliders[i + 2], LM.colliders[i + 3], 'landmark', null);
{ const m = 6, x0 = BBOX.x0 + m, x1 = BBOX.x1 - m, z0 = BBOX.z0 + m, z1 = BBOX.z1 - m; // world edge (never dropped)
  for (const [a, b, c, d] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) addCollider(a, b, c, d, 'boundary', null); }
log(`colliders: ${JSON.stringify(colliderStats)} — barrier strips: ${nBarrierTris} triangles`);

// ---- quay walls: a stone face from below the water to the quay top, with a slightly proud coping, along every hard water edge
// (see section 3); plain iron bollards along the Exeter Quay frontage.
{ const pal = P('quay_stone'), iron = P('iron'), FACE = QUAY.OFF + 0.1, C0 = -0.4, C1 = QUAY.OFF + 0.18, PROUD = 0.07; let nT = 0, nBoll = 0, wallLen = 0;
  const levelNear = (x, z) => { const i = Math.round((x - BBOX.x0) / STEP), j = Math.round((z - BBOX.z0) / STEP); let best = null, bd = Infinity;
    for (let b = Math.max(0, j - 2); b <= Math.min(NZ - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(NX - 1, i + 2); a++) if (WATER_NODE[b * NX + a]) { const d = Math.hypot(BBOX.x0 + a * STEP - x, BBOX.z0 + b * STEP - z); if (d < bd) { bd = d; best = WLEVEL[b * NX + a]; } }
    return best; };
  const inQuayFrontage = (x, z) => x > -118 && x < 66 && z > 408 && z < 566;
  for (const ring of QUAY.rings) { let u = 0, sinceBoll = 4.5; const touched = new Set();
    for (let i = 0; i < ring.length;) { // far version: the wall face only, up to four pieces of one straight edge at a time
      const s = ring[i]; if (!s || !s.hard) { i++; continue; } let j = i + 1; while (j < ring.length && j < i + 4 && ring[j]?.hard && ring[j].nx === s.nx && ring[j].nz === s.nz) j++;
      const e = ring[j - 1], a = s.a, b = e.b, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, W = levelNear(mx + s.nx * 3, mz + s.nz * 3), c = chunkAt(mx, mz), ya = hAt(a[0], a[1]), yb = hAt(b[0], b[1]); i = j;
      if (W === null || !c || Math.max(ya, yb) - W < 0.3) continue; touched.add(c.lo);
      c.lo.quad([a[0] + s.ma[0] * FACE, W - 0.6, a[1] + s.ma[1] * FACE], [b[0] + e.mb[0] * FACE, W - 0.6, b[1] + e.mb[1] * FACE], [b[0] + e.mb[0] * FACE, Math.max(yb, W) + PROUD, b[1] + e.mb[1] * FACE], [a[0] + s.ma[0] * FACE, Math.max(ya, W) + PROUD, a[1] + s.ma[1] * FACE], [s.nx, 0, s.nz], pal, 0, 41, [150, 150, 196, 196]);
    }
    for (const s of ring) { if (!s || !s.hard) { u = 0; sinceBoll = 4.5; continue; }
      const { a, b, ma, mb, nx, nz, len } = s, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, W = levelNear(mx + nx * 3, mz + nz * 3), c = chunkAt(mx, mz);
      const ta = hAt(a[0], a[1]), tb = hAt(b[0], b[1]); if (W === null || !c || Math.max(ta, tb) - W < 0.3) { u = 0; continue; }
      const M = c.hi, t0 = M.tris, bot = W - 0.6, pt = (e, m, d, y) => [e[0] + m[0] * d, y, e[1] + m[1] * d]; touched.add(M);
      const ya = Math.max(ta, W + 0.05), yb = Math.max(tb, W + 0.05), seed = 41;
      M.quad(pt(a, ma, FACE, bot), pt(b, mb, FACE, bot), pt(b, mb, FACE, yb), pt(a, ma, FACE, ya), [nx, 0, nz], pal, 6, seed, [150, 150, 192, 192], [[u, 0], [u + len, 0], [u + len, yb - bot], [u, ya - bot]]);
      M.quad(pt(a, ma, C0, ya + PROUD), pt(b, mb, C0, yb + PROUD), pt(b, mb, C1, yb + PROUD), pt(a, ma, C1, ya + PROUD), UP, pal, 0, seed, 214);                     // coping top
      M.quad(pt(a, ma, C1, ya - 0.22), pt(b, mb, C1, yb - 0.22), pt(b, mb, C1, yb + PROUD), pt(a, ma, C1, ya + PROUD), [nx, 0, nz], pal, 0, seed, 200);               // its face over the water
      M.quad(pt(a, ma, C1, ya - 0.22), pt(b, mb, C1, yb - 0.22), pt(b, mb, FACE, yb - 0.22), pt(a, ma, FACE, ya - 0.22), [0, -1, 0], pal, 0, seed, 150);              // underside (shadow line)
      M.quad(pt(a, ma, C0, ya - 0.05), pt(b, mb, C0, yb - 0.05), pt(b, mb, C0, yb + PROUD), pt(a, ma, C0, ya + PROUD), [-nx, 0, -nz], pal, 0, seed, 190);             // landward lip
      u += len; if (u > 300) u = 0; wallLen += len; nT += M.tris - t0;
      sinceBoll += len;
      if (sinceBoll >= 9 && inQuayFrontage(mx, mz)) { sinceBoll = 0; // bollard: a plain tapered iron post with a cap, 0.5 m back (no gap a walker could wedge into) from the edge
        const m = [(ma[0] + mb[0]) / 2, (ma[1] + mb[1]) / 2], bx = mx - m[0] * 0.5, bz = mz - m[1] * 0.5, g = hAt(bx, bz), tx = -nz, tz = nx, t1 = M.tris;
        if (!inBuilding(bx, bz) && !inLandmark(bx, bz) && !inClearance(bx, bz)) {
          const cor = (w, y) => [[bx - tx * w - nx * w, y, bz - tz * w - nz * w], [bx + tx * w - nx * w, y, bz + tz * w - nz * w], [bx + tx * w + nx * w, y, bz + tz * w + nz * w], [bx - tx * w + nx * w, y, bz - tz * w + nz * w]];
          const B0 = cor(0.13, g - 0.1), B1 = cor(0.1, g + 0.74), K0 = cor(0.14, g + 0.74), K1 = cor(0.12, g + 0.88), nrm = [[-nx, 0, -nz], [tx, 0, tz], [nx, 0, nz], [-tx, 0, -tz]];
          for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; M.quad(B0[i], B0[j], B1[j], B1[i], nrm[i], iron, 0, 7, [150, 150, 190, 190]); M.quad(K0[i], K0[j], K1[j], K1[i], nrm[i], iron, 0, 7, 200); }
          M.quad(K1[0], K1[1], K1[2], K1[3], UP, iron, 0, 7, 225);
          if (false) // bollards are not solid: a walker following the quay edge was pinned between a bollard and the water (playtest 2)
          for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; emitRun(B0[i][0], B0[i][2], B0[j][0], B0[j][2], 'barrier'); }
          nBoll++; nT += M.tris - t1;
        }
      }
    }
    for (const M of touched) M.endObject();
  }
  log(`quay walls: ${Math.round(wallLen)} m, ${nBoll} bollards, ${nT} triangles`);
}

// ---- bridge decks (see section 3). Per ribbon: a slab (top, underside, two faces), walls under its sides where it stands over land,
// thin iron railings (paths) or a low stone parapet (roads) wherever there is a drop beside it, and a collider under each of those.
// A mapped deck outline is one slab with a parapet round its water edges; the ways on it only add their surface. Far version: slabs only.
{ const stone = P('quay_stone'), iron = P('iron'), topFoot = P('stone'), topRoad = P('concrete'), beam = P('stone_dark'), DOWN = [0, -1, 0], SEED = 41;
  let nHi = 0, nLo = 0, nUnder = 0; const col0 = colliderStats.parapet;
  const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const distToLine = (x, z, pts) => { let d = Infinity; for (let i = 1; i < pts.length; i++) d = Math.min(d, distPointSeg(x, z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1])); return d; };
  /** a box beam between two points: half-width hw across (nx,nz), from y0.. to y0+h; top and both faces (the underside is never seen) */
  const beamQ = (M, a, b, ya, yb, nx, nz, hw, h, pal, kind = 0, sh = 200, u0 = 0) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (const s of [1, -1]) { const ox = nx * hw * s, oz = nz * hw * s, uv = kind === 6 ? [[u0, 0], [u0 + len, 0], [u0 + len, h], [u0, h]] : null;
      M.quad([a[0] + ox, ya, a[1] + oz], [b[0] + ox, yb, b[1] + oz], [b[0] + ox, yb + h, b[1] + oz], [a[0] + ox, ya + h, a[1] + oz], [nx * s, 0, nz * s], pal, kind, SEED, [sh - 26, sh - 26, sh, sh], uv); }
    M.quad([a[0] + nx * hw, ya + h, a[1] + nz * hw], [b[0] + nx * hw, yb + h, b[1] + nz * hw], [b[0] - nx * hw, yb + h, b[1] - nz * hw], [a[0] - nx * hw, ya + h, a[1] - nz * hw], UP, pal, 0, SEED, sh + 14); };
  const post = (M, x, z, y, h, w, tx, tz, pal) => { const nx = -tz, nz = tx, c = [[x - tx * w - nx * w, z - tz * w - nz * w], [x + tx * w - nx * w, z + tz * w - nz * w], [x + tx * w + nx * w, z + tz * w + nz * w], [x - tx * w + nx * w, z - tz * w + nz * w]], nrm = [[-nx, 0, -nz], [tx, 0, tz], [nx, 0, nz], [-tx, 0, -tz]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; M.quad([c[i][0], y, c[i][1]], [c[j][0], y, c[j][1]], [c[j][0], y + h, c[j][1]], [c[i][0], y + h, c[i][1]], nrm[i], pal, 0, 7, [170, 170, 200, 200]); } };
  /** railing or parapet along a-b (already on its line), deck tops ya, yb; (nx,nz) points away from the deck */
  const guard = (M, veh, a, b, ya, yb, nx, nz) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.05) return; const tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
    if (veh) { beamQ(M, a, b, ya, yb, nx, nz, 0.17, 0.9, stone, 6, 200); beamQ(M, a, b, ya + 0.9, yb + 0.9, nx, nz, 0.21, 0.09, stone, 0, 206);                                // wall and coping
      for (const [p, y, s] of [[a, ya, -1], [b, yb, 1]]) M.quad([p[0] + nx * 0.17, y, p[1] + nz * 0.17], [p[0] - nx * 0.17, y, p[1] - nz * 0.17], [p[0] - nx * 0.17, y + 0.99, p[1] - nz * 0.17], [p[0] + nx * 0.17, y + 0.99, p[1] + nz * 0.17], [tx * s, 0, tz * s], stone, 0, SEED, 188);
      return; }
    beamQ(M, a, b, ya + 1.04, yb + 1.04, nx, nz, 0.035, 0.06, iron, 0, 196); beamQ(M, a, b, ya + 0.52, yb + 0.52, nx, nz, 0.02, 0.04, iron, 0, 196);                               // hand rail, mid rail
    const n = Math.max(1, Math.ceil(len / 2.4)); for (let i = 0; i <= n; i++) { const q = lerp2(a, b, i / n); post(M, q[0], q[1], ya + (yb - ya) * i / n - 0.02, 1.07, 0.035, tx, tz, iron); } };
  const fam = (r) => r.of || r;
  for (const r of DECK.ribbons) { const P3 = r.pts, n = P3.length, T = r.veh ? 0.8 : 0.35, touched = new Set(), pal = r.veh ? topRoad : topFoot, face = r.veh ? stone : beam, others = DECK.ribbons.filter(o => o !== r && fam(o) === fam(r));
    const nrm = []; for (let i = 0; i + 1 < n; i++) { const l = Math.hypot(P3[i + 1][0] - P3[i][0], P3[i + 1][1] - P3[i][1]) || 1; nrm.push([-(P3[i + 1][1] - P3[i][1]) / l, (P3[i + 1][0] - P3[i][0]) / l]); }
    const mit = P3.map((_, i) => { const u = nrm[Math.max(0, i - 1)], v = nrm[Math.min(n - 2, i)], d = 1 + u[0] * v[0] + u[1] * v[1]; return d < 0.5 ? v : [(u[0] + v[0]) / d, (u[1] + v[1]) / d]; });
    const O = (i, d) => [P3[i][0] + mit[i][0] * d, P3[i][1] + mit[i][1] * d];
    // no collider where another way joins or passes (its guaranteed-walkable ribbon); neither collider nor railing beside a neighbouring deck or a ramp of this bridge
    const wayOpen = (x, z) => { for (const s of wayGrid.at(x, z)) if (!r.along.has(s.w) && !s.w.deck && s.w.clear > 0 && distPointSeg(x, z, s.ax, s.az, s.bx, s.bz) < s.w.clear) return true; return false; };
    const deckOpen = (x, z) => { for (const s of wayGrid.at(x, z)) if (!r.along.has(s.w) && s.w.deck && distPointSeg(x, z, s.ax, s.az, s.bx, s.bz) < s.w.hw + 1.5) return true;
      for (const o of others) if (distToLine(x, z, o.pts) < o.D + 0.15) return true; return false; };
    for (let i = 0; i + 1 < n; i++) { const a = P3[i], b = P3[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.05) continue;
      const c = chunkAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); if (!c) continue; const M = c.hi, t0 = M.tris, l0 = c.lo.tris; touched.add(M); touched.add(c.lo);
      const bare = !!r.poly && pointInPoly((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, r.poly);          // on a mapped deck outline: the outline is the slab
      const La = O(i, r.D), Lb = O(i + 1, r.D), Ra = O(i, -r.D), Rb = O(i + 1, -r.D), V = (p, y) => [p[0], y, p[1]];
      M.quad(V(La, a[2]), V(Lb, b[2]), V(Rb, b[2]), V(Ra, a[2]), UP, pal, 0, SEED, 206);
      if (!bare) {
        M.quad(V(La, a[2] - T), V(Lb, b[2] - T), V(Rb, b[2] - T), V(Ra, a[2] - T), DOWN, face, 0, SEED, 130);
        c.lo.quad(V(La, a[2]), V(Lb, b[2]), V(Rb, b[2]), V(Ra, a[2]), UP, pal, 0, SEED, 206);
        for (const [A, B, s] of [[La, Lb, 1], [Ra, Rb, -1]]) { const w = [nrm[i][0] * s, 0, nrm[i][1] * s];
          M.quad(V(A, a[2] - T), V(B, b[2] - T), V(B, b[2]), V(A, a[2]), w, face, 0, SEED, [172, 172, 196, 196]);
          c.lo.quad(V(A, a[2] - T), V(B, b[2] - T), V(B, b[2]), V(A, a[2]), w, face, 0, SEED, [172, 172, 196, 196]); }
        for (const [e, A, B, y, s] of [[i === 0, La, Ra, a[2], -1], [i === n - 2, Lb, Rb, b[2], 1]]) if (e) M.quad(V(A, y - T), V(B, y - T), V(B, y), V(A, y), [nrm[i][1] * s, 0, -nrm[i][0] * s], face, 0, SEED, 180);
      }
      const k = Math.max(1, Math.ceil(len / 1.5));
      for (const s of [1, -1]) { let run = -1, grun = -1; const nx = nrm[i][0] * s, nz = nrm[i][1] * s, E0 = O(i, s * (r.D - 0.03)), E1 = O(i + 1, s * (r.D - 0.03)), S0 = O(i, s * (r.D + 0.3)), S1 = O(i + 1, s * (r.D + 0.3)),
          C0 = O(i, s * (r.hw + 0.1)), C1 = O(i + 1, s * (r.hw + 0.1)), G0 = O(i, s * (r.veh ? r.hw + 0.28 : r.hw + 0.2)), G1 = O(i + 1, s * (r.veh ? r.hw + 0.28 : r.hw + 0.2));
        for (let j = 0; j <= k; j++) { let solid = false, rail = false;
          if (j < k) { const ta = j / k, tb = (j + 1) / k, tm = (ta + tb) / 2, S = lerp2(S0, S1, tm), y = a[2] + (b[2] - a[2]) * tm, wet = inWater(S[0], S[1]), g = hAt(S[0], S[1]), cm = lerp2(C0, C1, tm);
            if (!bare && !wet && y - T - g > 0.05) { const A = lerp2(E0, E1, ta), B = lerp2(E0, E1, tb), sa = lerp2(S0, S1, ta), sb = lerp2(S0, S1, tb), bot = Math.min(g, hAt(sa[0], sa[1]), hAt(sb[0], sb[1])) - 0.4, ya = a[2] + (b[2] - a[2]) * ta - T, yb = a[2] + (b[2] - a[2]) * tb - T;
              M.quad(V(A, bot), V(B, bot), V(B, yb), V(A, ya), [nx, 0, nz], stone, 6, SEED, [150, 150, 192, 192], [[ta * len, 0], [tb * len, 0], [tb * len, yb - bot], [ta * len, ya - bot]]); }
            const drop = (wet || y - g > 0.45) && !deckOpen(cm[0], cm[1]), under = drop && !wet && y - g > 1.5 && wayOpen(cm[0], cm[1]);   // a path passes below: railing, but no collider (2D colliders would close the path)
            rail = drop && (under || !wayOpen(cm[0], cm[1])); solid = rail && !under && inBBox(cm[0], cm[1]); if (under) nUnder++; }
          if (solid && run < 0) run = j;
          if (!solid && run >= 0) { const p = lerp2(C0, C1, run / k), q = lerp2(C0, C1, j / k); run = -1; emitRun(p[0], p[1], q[0], q[1], 'parapet'); }
          if (rail && grun < 0) grun = j;
          if (!rail && grun >= 0) { const ta = grun / k, tb = j / k; grun = -1;
            if (!bare && (tb - ta) * len >= 0.9) guard(M, r.veh, lerp2(G0, G1, ta), lerp2(G0, G1, tb), a[2] + (b[2] - a[2]) * ta, a[2] + (b[2] - a[2]) * tb, nx, nz); } } }
      nHi += M.tris - t0; nLo += c.lo.tris - l0;
      // walking: this piece of deck, filed under every chunk it touches
      for (let cx = Math.floor((Math.min(a[0], b[0]) - r.D) / CHUNK); cx <= Math.floor((Math.max(a[0], b[0]) + r.D) / CHUNK); cx++) for (let cz = Math.floor((Math.min(a[1], b[1]) - r.D) / CHUNK); cz <= Math.floor((Math.max(a[1], b[1]) + r.D) / CHUNK); cz++)
        chunks.get(`${cx}_${cz}`)?.decks.push(r2(a[0]), r2(a[1]), r2(a[2]), r2(b[0]), r2(b[1]), r2(b[2]), r2(r.D), r.veh ? 1 : 0);
    }
    for (const M of touched) M.endObject();
  }
  for (const { p, on } of DECK.polys) { const T = 0.9, touched = new Set();
    const yAt = (x, z) => { let best = null; for (const r of DECK.ribbons) { if (fam(r).poly !== p) continue; for (let i = 1; i < r.pts.length; i++) { const c = closestOnSeg(x, z, r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1]); if (!best || c.d < best.d) { best = c; best.y = r.pts[i - 1][2] + (r.pts[i][2] - r.pts[i - 1][2]) * c.t; } } } return best.y - 0.03; };
    const m = interiorPoint(p), c = chunkAt(m[0], m[1]) || chunkAt(on[0].w.pts[0][0], on[0].w.pts[0][1]); if (!c) continue; const M = c.hi, t0 = M.tris, l0 = c.lo.tris; touched.add(M); touched.add(c.lo);
    for (const t of triangulate(p.outer, p.inners)) { const v = t.map(q => [q[0], yAt(q[0], q[1]), q[1]]);
      M.tri(v[0], v[1], v[2], UP, topFoot, 0, SEED, 204); c.lo.tri(v[0], v[1], v[2], UP, topFoot, 0, SEED, 204); M.tri(...v.map(q => [q[0], q[1] - T, q[2]]), DOWN, stone, 0, SEED, 130); }
    for (const ring of [p.outer, ...p.inners]) { const sign = Math.sign(ringArea(ring)) || 1;
      for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.05) continue;
        let nx = (b[1] - a[1]) / len * sign, nz = -(b[0] - a[0]) / len * sign; if (ring !== p.outer) { nx = -nx; nz = -nz; }
        if (pointInPoly((a[0] + b[0]) / 2 + nx * 0.2, (a[1] + b[1]) / 2 + nz * 0.2, p)) { nx = -nx; nz = -nz; }                                 // (nx,nz) points out of the deck
        const ya = yAt(a[0], a[1]), yb = yAt(b[0], b[1]), V = (q, y) => [q[0], y, q[1]];
        M.quad(V(a, ya - T), V(b, yb - T), V(b, yb), V(a, ya), [nx, 0, nz], stone, 6, SEED, [168, 168, 196, 196], [[0, 0], [len, 0], [len, T], [0, T]]);
        c.lo.quad(V(a, ya - T), V(b, yb - T), V(b, yb), V(a, ya), [nx, 0, nz], stone, 0, SEED, [168, 168, 196, 196]);
        const k = Math.max(1, Math.ceil(len / 2)); let run = -1;
        for (let j = 0; j <= k; j++) { let drop = false;
          if (j < k) { const ta = j / k, tb = (j + 1) / k, tm = (ta + tb) / 2, q = lerp2(a, b, tm), S = [q[0] + nx * 0.35, q[1] + nz * 0.35], y = ya + (yb - ya) * tm, wet = inWater(S[0], S[1]), g = hAt(S[0], S[1]);
            if (!wet && y - T - g > 0.05) { const A = lerp2(a, b, ta), B = lerp2(a, b, tb), bot = Math.min(g, hAt(A[0] + nx * 0.35, A[1] + nz * 0.35), hAt(B[0] + nx * 0.35, B[1] + nz * 0.35)) - 0.4, y0 = ya + (yb - ya) * ta - T, y1 = ya + (yb - ya) * tb - T;
              M.quad([A[0] - nx * 0.03, bot, A[1] - nz * 0.03], [B[0] - nx * 0.03, bot, B[1] - nz * 0.03], [B[0] - nx * 0.03, y1, B[1] - nz * 0.03], [A[0] - nx * 0.03, y0, A[1] - nz * 0.03], [nx, 0, nz], stone, 6, SEED, [150, 150, 192, 192], [[ta * len, 0], [tb * len, 0], [tb * len, y1 - bot], [ta * len, y0 - bot]]); }
            drop = wet || y - g > 0.45;
            if (drop) for (const r of DECK.ribbons) { if (fam(r).poly !== p) continue; for (let i2 = 1; i2 < r.pts.length; i2++) { const u = r.pts[i2 - 1], v = r.pts[i2], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;      // no parapet across a way that runs off the end of the deck
              if (distPointSeg(q[0], q[1], u[0], u[1], v[0], v[1]) < r.D + 0.3 && Math.abs(((v[0] - u[0]) * (b[0] - a[0]) + (v[1] - u[1]) * (b[1] - a[1])) / (l * len)) < 0.7) drop = false; } } }
          if (drop && run < 0) run = j;
          if (!drop && run >= 0) { const ta = run / k, tb = j / k, A = lerp2(a, b, ta), B = lerp2(a, b, tb); run = -1;
            guard(M, true, [A[0] - nx * 0.17, A[1] - nz * 0.17], [B[0] - nx * 0.17, B[1] - nz * 0.17], ya + (yb - ya) * ta, ya + (yb - ya) * tb, nx, nz); } } } }
    nHi += M.tris - t0; nLo += c.lo.tris - l0; for (const B of touched) B.endObject();
  }
  log(`bridge decks: ${DECK.ribbons.length} ribbons, ${DECK.polys.length} outlines, ${nHi} triangles (far ${nLo}), ${colliderStats.parapet - col0} side colliders${nUnder ? `, ${nUnder} side pieces left open over a path that passes below` : ''}`);
}

// =====================================================================================================================
// 9. Trees, lamps, walk lines
// =====================================================================================================================
const treeGrid = new Grid(8); let nTrees = 0;
function addTree(x, z, h, cr, key) {
  if (!inBBox(x, z)) return false;
  treeGrid.insertBBox(x, z, x, z, [x, z]);
  chunkAt(x, z).trees.push(r2(x), r2(z), +h.toFixed(1), +cr.toFixed(1), +(hash32(key) / 4294967296).toFixed(3), 0); nTrees++; return true;
}
// in the roadway: on a carriageway (plus a kerb's width: LiDAR tree positions are a metre or two out), or in the middle of a pedestrian street
const inRoadway = (x, z, m) => { for (const s of wayGrid.at(x, z)) { if (s.w.area) continue; const d = distPointSeg(x, z, s.ax, s.az, s.bx, s.bz);
  if (s.w.veh ? d < s.w.hw + m : s.w.kind === 'pedestrian' && d < Math.min(2.2, s.w.hw * 0.7)) return true; } return false; };
const treeBlocked = (x, z) => inBuilding(x, z) || inLandmark(x, z) || inRoadway(x, z, 1.0) || inWater(x, z);
LTREES.forEach((t, i) => { const [x, z, h, d] = t; if (!(h >= 3) || treeBlocked(x, z)) return; addTree(x, z, Math.min(35, h), Math.min(8, Math.max(1, (d || 4) / 2)), i * 2654435761 + 17); });
const nLidarTrees = nTrees;
const treeNear = (x, z, d) => treeGrid.query(x - d, z - d, x + d, z + d).some(p => Math.hypot(p[0] - x, p[1] - z) < d);
for (const n of SRC.nodes) if (n.tags.natural === 'tree' && !treeNear(n.x, n.z, 4) && !treeBlocked(n.x, n.z)) addTree(n.x, n.z, 8, 2.5, n.id);
for (const w of SRC.ways) if (w.tags.natural === 'tree_row') { const L = lineLength(w.pts); for (let d = 2; d < L; d += 8) { const p = pointAlong(w.pts, d); if (!treeNear(p.x, p.z, 4) && !treeBlocked(p.x, p.z)) addTree(p.x, p.z, 8, 2.5, w.id * 131 + d); } }
log(`trees: ${nTrees} (${nLidarTrees} LiDAR, ${nTrees - nLidarTrees} OSM-only)`);

const osmLamps = SRC.nodes.filter(n => n.tags.highway === 'street_lamp');
const LAMPS_SYNTHETIC = osmLamps.length < 200; let nLamps = 0;
{ const lampGrid = new Grid(16);
  const near = (x, z, d) => lampGrid.query(x - d, z - d, x + d, z + d).some(p => Math.hypot(p[0] - x, p[1] - z) < d);
  const add = (x, z) => { if (!inBBox(x, z)) return; lampGrid.insertBBox(x, z, x, z, [x, z]); chunkAt(x, z).lamps.push(r2(x), r2(hWalk(x, z)), r2(z)); nLamps++; };
  for (const n of osmLamps) if (!near(n.x, n.z, 2) && !inRoadway(n.x, n.z, 0)) add(n.x, n.z);
  if (LAMPS_SYNTHETIC) for (const w of ways) {
    if (STREETS[w.name]?.some(s => s.lanterns)) continue;            // wall lanterns instead of posts (street dressing below)
    if (w.area || w.passage || !(w.kind === 'pedestrian' || (w.veh && w.kind !== 'service' && w.kind !== 'motorway' && w.kind !== 'motorway_link'))) continue;
    const L = lineLength(w.pts); let k = hash32(w.id) & 1;
    for (let d = Math.min(15, L / 2); d < L; d += 30, k++) {
      const p = pointAlong(w.pts, d);
      for (const s of (k & 1) ? [1, -1] : [-1, 1]) { const x = p.x - p.tz * s * (w.hw + 0.5), z = p.z + p.tx * s * (w.hw + 0.5);
        if (!inBBox(x, z) || inBuilding(x, z) || nearLandmark(x, z, 3.5) || inWater(x, z) || onCarriageway(x, z)) continue;
        if (!near(x, z, 16)) add(x, z); break; }
    }
  }
}
// ---- street dressing (street-character presets): blank hanging signs, wall lanterns, festoon strings.
// chunk json `dressing`: flat list, 8 numbers per item [type, x, y, z, a, b, c, d] (see ARCHITECTURE.md).
let nDress = [0, 0, 0];
{ const pg = new Grid(16); for (const p of plots) pg.insertBBox(Math.min(p.ax, p.cx), Math.min(p.az, p.cz), Math.max(p.ax, p.cx), Math.max(p.az, p.cz), p);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const put = (type, x, y, z, a, b, c, d) => { const ch = inBBox(x, z) && chunkAt(x, z); if (!ch) return; ch.dressing.push(type, r2(x), r2(y), r2(z), r3(a), r3(b), r3(c), r3(d)); nDress[type]++; };
  const hitWall = (x, z, dx, dz, maxD, sec) => { let best = null;      // nearest plot wall of this section along a ray
    for (const p of pg.query(Math.min(x, x + dx * maxD), Math.min(z, z + dz * maxD), Math.max(x, x + dx * maxD), Math.max(z, z + dz * maxD))) { if (p.sec !== sec) continue;
      const ex = p.cx - p.ax, ez = p.cz - p.az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-6) continue;
      const t = ((p.ax - x) * ez - (p.az - z) * ex) / den, u = ((p.ax - x) * dz - (p.az - z) * dx) / den;
      if (t > 0.3 && t < maxD && u >= 0.03 && u <= 0.97 && dx * p.nx + dz * p.nz < -0.3 && (!best || t < best.t)) best = { t, p, x: x + dx * t, z: z + dz * t }; }
    return best; };
  const signed = new Set();
  for (const p of [...plots].sort((a, b) => b.len - a.len)) { const sg = p.sec.signs; if (!sg || p.len < 2.4 || signed.has(p.f)) continue; signed.add(p.f);
    const r = rng(Math.round(p.ax * 37 + p.az * 91) + p.b.num), t = 0.22 + 0.56 * r(), x = p.ax + (p.cx - p.ax) * t, z = p.az + (p.cz - p.az) * t;
    const board = r() < 0.5 ? p.f.shopPal : P(r() < 0.5 ? 'shop_black' : 'shop_cream');
    put(0, x + p.nx * 0.04, hAt(x, z) + sg.h[0] + (sg.h[1] - sg.h[0]) * r(), z + p.nz * 0.04, Math.atan2(p.nx, p.nz), Math.floor(r() * 3), board, Math.floor(r() * 256)); }
  for (const w of ways) { const secs = STREETS[w.name]; if (!secs || w.area) continue; const L = lineLength(w.pts);
    const side = (p, s, sec) => hitWall(p.x, p.z, -p.tz * s, p.tx * s, sec.reach + 2, sec);
    { let k = hash32(w.id) & 1; const every = Math.min(...secs.map(s => s.lanterns?.every || Infinity));
      if (every < Infinity) for (let d = Math.min(5, L / 2); d < L; d += every, k++) { const p = pointAlong(w.pts, d), sec = sectionFor(w.name, p.x, p.z); if (!sec?.lanterns) continue;
        const h = side(p, k & 1 ? 1 : -1, sec) || side(p, k & 1 ? -1 : 1, sec); if (!h) continue;
        put(1, h.x + h.p.nx * 0.04, hAt(h.x, h.z) + sec.lanterns.h, h.z + h.p.nz * 0.04, Math.atan2(h.p.nx, h.p.nz), sec.lanterns.h, 0, hash32(w.id + Math.round(d)) & 255); } }
    { const every = Math.min(...secs.map(s => s.festoon?.every || Infinity)); let prev = null, k = hash32(w.id * 3) & 1;
      if (every < Infinity) for (let d = Math.min(4, L / 2); d < L; d += every, k++) { const p = pointAlong(w.pts, d), sec = sectionFor(w.name, p.x, p.z); if (!sec?.festoon) { prev = null; continue; }
        const h = side(p, k & 1 ? 1 : -1, sec); if (!h) { prev = null; continue; }
        const q = { x: h.x + h.p.nx * 0.05, z: h.z + h.p.nz * 0.05, y: Math.min(hAt(h.x, h.z) + sec.festoon.h, h.p.b.wallTop + h.p.f.top - 0.4) };
        if (prev) { const span = Math.hypot(q.x - prev.x, q.z - prev.z); if (span > 2.5 && span < 18) put(2, prev.x, prev.y, prev.z, q.x, q.y, q.z, 0.045 + 0.03 * ((hash32(w.id + k) & 255) / 255)); }
        prev = q; } }
  }
}
log(`dressing: ${nDress[0]} hanging signs, ${nDress[1]} wall lanterns, ${nDress[2]} festoon strings`);
log(`lamps: ${nLamps} (${osmLamps.length} mapped in OSM${LAMPS_SYNTHETIC ? ', rest generated along streets' : ''})`);

for (const w of ways) { if (!w.walk) continue;
  const b = ringBBox(w.pts);
  for (let cx = Math.max(CX0, Math.floor(b[0] / CHUNK)); cx <= Math.min(CX1, Math.floor(b[2] / CHUNK)); cx++) for (let cz = Math.max(CZ0, Math.floor(b[1] / CHUNK)); cz <= Math.min(CZ1, Math.floor(b[3] / CHUNK)); cz++)
    for (const l of clipLine(w.pts, cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK)) if (lineLength(l) > 0.3) chunks.get(`${cx}_${cz}`).walk.push({ id: w.id, kind: w.kind, name: w.name, w: r2(w.w), pts: l.flat().map(r2) });
}

// =====================================================================================================================
// 10. Labels and places
// =====================================================================================================================
const ryOf = (fx, fz) => +Math.atan2(fx, fz).toFixed(3); // quad front (+z) turned to face (fx,fz)
let nStreetLabels = 0, nPlaceLabels = 0;
{ const placed = new Map(); // name -> [[x,z]]
  for (const w of ways) { if (!w.name || !w.walk || w.crossing) continue;
    const L = lineLength(w.pts); if (L < 4) continue;
    const ds = []; if (L < 95) ds.push(L / 2); else for (let d = 35; d < L - 20; d += 80) ds.push(d);
    for (const d of ds) {
      const p = pointAlong(w.pts, d), list = placed.get(w.name) || [];
      if (list.some(q => Math.hypot(q[0] - p.x, q[1] - p.z) < 60)) continue;
      const first = (hash32(w.id + Math.round(d)) & 1) ? 1 : -1; let pos = null, side = first;
      for (const [s, off] of [[first, w.hw + 0.5], [-first, w.hw + 0.5], [first, w.hw + 1.4], [-first, w.hw + 1.4]]) { const x = p.x - p.tz * s * off, z = p.z + p.tx * s * off; if (!inBuilding(x, z) && !nearLandmark(x, z, 3.5) && !onCarriageway(x, z) && !inWater(x, z)) { pos = [x, z]; side = s; break; } }
      if (!pos) continue;
      if (!inBBox(pos[0], pos[1])) continue;
      list.push([p.x, p.z]); placed.set(w.name, list);
      chunkAt(pos[0], pos[1]).labels.push({ t: w.name, kind: 'street', x: r2(pos[0]), y: r2(hAt(pos[0], pos[1]) + 2.6), z: r2(pos[1]), ry: ryOf(p.tz * side, -p.tx * side), placeId: null }); nStreetLabels++;
    } }
}
const places = [];
{ const labelGrid = new Grid(4);
  const byId = new Map(); for (const o of allBuildingIdx.items) { const p = byId.get(o.id); if (!p || o.area > p.area) byId.set(o.id, o); }
  const kept = new Set(buildings);
  const namedStreet = (w) => !!w.name && !w.area && !w.crossing && !w.passage;
  for (const q of pois) {
    if (!inBBox(q.x, q.z)) continue;
    places.push({ id: q.pid, name: q.name, kind: q.kind, tags: q.tags, lon: q.lon, lat: q.lat, x: q.x, z: q.z, chunk: chunkKey(q.x, q.z) });
    if (q.mode === 'none' || inLandmark(q.x, q.z)) continue; // the landmark model owns its own site
    let b = null;
    if (q.mode === 'building') { b = byId.get(q.buildingId) || inBuilding(q.x, q.z); if (!b) continue; }
    else if (q.mode === 'node') { b = inBuilding(q.x, q.z); if (!b) { let bd = 12; for (const o of allBuildingIdx.near(q.x, q.z, 12)) { const d = distToRing(q.x, q.z, o.outer); if (d < bd) { bd = d; b = o; } } } }
    else if (inBuilding(q.x, q.z) || inWater(q.x, q.z)) continue;
    if (b && !kept.has(b)) continue;
    let L = null;
    if (b) {
      // the wall that faces the nearest NAMED street (else the nearest way of any kind), seen from outside the building
      const pickStreet = (filter) => { let S = null, sd = Infinity; for (const s of wayGrid.query(b.bbox[0] - 45, b.bbox[1] - 45, b.bbox[2] + 45, b.bbox[3] + 45)) { if (!filter(s.w)) continue;
        const c = closestOnSeg(q.x, q.z, s.ax, s.az, s.bx, s.bz); if (pointInPoly(c.x, c.z, b)) continue; const d = distToRing(c.x, c.z, b.outer); if (d < sd) { sd = d; S = c; } } return S && sd < 45 ? S : null; };
      const ref = pickStreet(namedStreet) || pickStreet((w) => !w.passage && !w.area) || { x: q.x, z: q.z };
      let best = null;
      for (let i = 0; i < b.outer.length; i++) { const a = b.outer[i], c = b.outer[(i + 1) % b.outer.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]); if (len < 1.2 || sharedWith(b, a, c)) continue;
        const nx = (c[1] - a[1]) / len, nz = -(c[0] - a[0]) / len, cl = closestOnSeg(ref.x, ref.z, a[0], a[1], c[0], c[1]);
        const facing = (ref.x - cl.x) * nx + (ref.z - cl.z) * nz > 0 ? 0 : 6; // prefer walls whose outside looks at the street
        const d = cl.d + facing - Math.min(len, 6) * 0.15; if (!best || d < best.d) best = { d, a, c, len, nx, nz }; }
      if (best) {
        const { a, c, len, nx, nz } = best, src = q.mode === 'node' ? q : ref, m = Math.min(0.6, len / 2) / len;
        let t = ((src.x - a[0]) * (c[0] - a[0]) + (src.z - a[1]) * (c[1] - a[1])) / (len * len); t = Math.max(m, Math.min(1 - m, t));
        if (q.mode === 'building' && len < 14) t = 0.5; // whole-building names sit centred on short fronts
        const x = a[0] + (c[0] - a[0]) * t + nx * 0.25, z = a[1] + (c[1] - a[1]) * t + nz * 0.25;
        L = { x, z, y: hAt(x, z) + 3.3, ry: ryOf(nx, nz) };
      }
    }
    if (!L) { const street = nearestWay(q.x, q.z, 60, namedStreet) || nearestWay(q.x, q.z, 60, (w) => !w.area);
      const fx = street ? street.x - q.x : 0, fz = street ? street.z - q.z : 1, l = Math.hypot(fx, fz) || 1; L = { x: q.x, z: q.z, y: hAt(q.x, q.z) + 2.6, ry: ryOf(fx / l, fz / l) }; }
    if (!inBBox(L.x, L.z)) continue;
    let ok = false;
    for (let tries = 0; tries < 4 && !ok; tries++) { ok = !labelGrid.query(L.x - 2.2, L.z - 2.2, L.x + 2.2, L.z + 2.2).some(o => Math.hypot(o.x - L.x, o.z - L.z) < 2.2 && Math.abs(o.y - L.y) < 0.6); if (!ok) L.y += 0.7; }
    if (!ok) continue;
    labelGrid.insertBBox(L.x, L.z, L.x, L.z, L);
    chunkAt(L.x, L.z).labels.push({ t: q.name, kind: 'place', x: r2(L.x), y: r2(L.y), z: r2(L.z), ry: L.ry, placeId: q.pid }); nPlaceLabels++;
  }
}
log(`labels: ${nStreetLabels} street, ${nPlaceLabels} place — places.json: ${places.length}`);

// =====================================================================================================================
// 11. Ground coverage PNGs
// =====================================================================================================================
const INFER_GARDENS = !ARGS.has('--no-gardens');
const SS = 4, PX = 256, MARGIN = 2, SPAN = CHUNK + 2 * MARGIN, SUB = SPAN / (PX * SS);
const boxHit = (b, x0, z0, x1, z1, pad = 0) => b[2] + pad > x0 && b[0] - pad < x1 && b[3] + pad > z0 && b[1] - pad < z1;
for (const p of [...greenPolys, ...residentialPolys, ...pavingPolys]) p.bbox = ringBBox(p.outer);
for (const w of ways) w.bbox = ringBBox(w.pts);
for (const l of waterLines) l.bbox = ringBBox(l.pts);
const settWays = ways.filter(w => !w.area && STREETS[w.name]?.some(s => s.setts)).map(w => ({ w, st: STREETS[w.name].find(s => s.setts).setts }));
function rasterGround(x0, z0, W, H, s) { // -> {R,G,B} masks covering [x0, x0+W*s) x [z0, z0+H*s); S/T = stone setts / their smooth central strip
  const x1 = x0 + W * s, z1 = z0 + H * s, R = new Mask(W, H, x0, z0, s), G = new Mask(W, H, x0, z0, s), B = new Mask(W, H, x0, z0, s);
  let S = null, T = null, sx = 0, sz = 0;
  const hit = (b, pad = 0) => boxHit(b, x0, z0, x1, z1, pad);
  const lw = ways.filter(w => hit(w.bbox, w.hw + 3));
  if (INFER_GARDENS) for (const p of residentialPolys) if (hit(p.bbox)) G.fillRings([p.outer, ...p.inners], 1);
  if (INFER_GARDENS) for (const w of lw) if (w.veh && !w.area) G.line(w.pts, w.hw + 1.8, 0); // pavements beside roads
  for (const p of greenPolys) if (hit(p.bbox)) G.fillRings([p.outer, ...p.inners], 1);
  for (const p of waterIdx.items) if (hit(p.bbox)) { const rings = [p.outer, ...p.inners]; B.fillRings(rings, 1); }
  for (const l of waterLines) if (hit(l.bbox, l.hw)) B.line(l.pts, l.hw, 1);
  // bridges with a deck of their own (section 3) leave the water as it is: it runs on under the deck. Others (dry decks, landing stages) are paving
  for (const w of lw) if (w.bridge && !w.area && !w.deck) B.line(w.pts, w.hw + 0.75, 0);
  for (const p of bridgeIdx.items) if (hit(p.bbox) && !p.deck) B.fillRings([p.outer, ...p.inners], 0);
  for (const p of pavingPolys) if (hit(p.bbox)) G.fillRings([p.outer, ...p.inners], 0); // plazas
  for (const w of lw) if (!w.veh && !w.area) G.line(w.pts, w.hw, 0); // footpaths and pedestrian streets are paving
  for (const w of lw) if (w.veh && !w.area) { R.line(w.pts, w.hw, 1); G.line(w.pts, w.hw, 0); if (!w.deck) B.line(w.pts, w.hw, 0); }
  for (let i = 0; i < W * H; i++) if (B.d[i]) G.d[i] = R.d[i] = 0;                // (a carriageway is only left over water under a deck)
  for (const { w, st } of settWays) if (hit(w.bbox, st.half)) { S ||= new Mask(W, H, x0, z0, s); T ||= new Mask(W, H, x0, z0, s);
    S.line(w.pts, st.half, 1); if (st.strip > 0) T.line(w.pts, st.strip / 2, 1);
    for (const l of clipLine(w.pts, x0, z0, x1, z1)) for (let i = 1; i < l.length; i++) { let dx = l[i][0] - l[i - 1][0], dz = l[i][1] - l[i - 1][1]; if (dx < 0) { dx = -dx; dz = -dz; } sx += dx; sz += dz; } }
  if (S) for (let i = 0; i < W * H; i++) if (R.d[i] || G.d[i] || B.d[i]) S.d[i] = T.d[i] = 0;
  return { R, G, B, S, T, settAngle: S ? Math.atan2(sz, sx) : null };
}
fs.mkdirSync(`${OUT}/chunks`, { recursive: true }); fs.mkdirSync(`${OUT}/ground`, { recursive: true });
for (const d of ['chunks', 'ground']) for (const f of fs.readdirSync(`${OUT}/${d}`)) if (!chunks.has(f.split('.')[0])) fs.rmSync(`${OUT}/${d}/${f}`);
const stats = [];
for (const c of chunks.values()) {
  const { R, G, B, S, T, settAngle } = rasterGround(c.cx * CHUNK - MARGIN, c.cz * CHUNK - MARGIN, PX * SS, PX * SS, SUB);
  const r = R.down(SS), g = G.down(SS), b = B.down(SS), png = new PNG({ width: PX, height: PX });
  // alpha (only in chunks that have setts; otherwise the PNG stays RGB): 255 = none, 175 = stone setts, 95 = their smooth central strip
  const st = S && S.down(SS), tt = S && T.down(SS); c.setts = st && st.some(v => v > 0) ? +settAngle.toFixed(3) : null;
  for (let i = 0; i < PX * PX; i++) { png.data[i * 4] = r[i]; png.data[i * 4 + 1] = g[i]; png.data[i * 4 + 2] = b[i]; png.data[i * 4 + 3] = c.setts !== null ? 255 - Math.round((st[i] + tt[i]) * 80 / 255) : 255; }
  c.png = PNG.sync.write(png, { colorType: c.setts !== null ? 6 : 2, deflateLevel: 9 });
  fs.writeFileSync(`${OUT}/ground/${c.k}.png`, c.png);
}
log('ground PNGs written');

// =====================================================================================================================
// 12. Write chunks, heights, manifest, places
// =====================================================================================================================
// HG is the WALKING height; `visual` gives the drawn height (water nodes lifted for a quay go back to the water level)
const visualH = (o) => QUAY.lifted.has(o) ? QUAY.lifted.get(o) : HG[o];
function groundGrid(cx, cz, n, step, visual = false) { const out = new Float32Array(n * n), i0 = (cx * CHUNK - BBOX.x0) / STEP, j0 = (cz * CHUNK - BBOX.z0) / STEP, k = step / STEP;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j0 + j * k) * NX + i0 + i * k; out[j * n + i] = Math.round((visual ? visualH(o) : HG[o]) * 100) / 100; } return out; }
/** `ground.warp`: [node index (j*n+i), x, y, z] x count: where the DRAWN ground vertex of that node goes. hi (4 m): the quay nodes of section 3.
 *  lo (16 m): every node of a cell that straddles a shore goes to the shore line (bank nodes at the bank height there, water nodes at the
 *  water level), so far water is flat and far quays drop vertically too. */
function groundWarp(cx, cz, n, step) { const out = [], i0 = (cx * CHUNK - BBOX.x0) / STEP, j0 = (cz * CHUNK - BBOX.z0) / STEP, k = step / STEP;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const gi = i0 + i * k, gj = j0 + j * k, o = gj * NX + gi;
    if (k === 1) { const w = QUAY.warp.get(o); if (w) out.push(j * n + i, r2(w.x), r2(w.y ?? hAt(w.ex, w.ez)), r2(w.z)); continue; }
    const wet = WATER_NODE[o]; let other = false;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = Math.min(NZ - 1, Math.max(0, gj + b * k)) * NX + Math.min(NX - 1, Math.max(0, gi + a * k)); if (WATER_NODE[q] !== wet) other = true; }
    if (!other) continue;
    const c = QUAY.nearest(BBOX.x0 + gi * STEP, BBOX.z0 + gj * STEP, step * 1.45); if (!c) continue;
    const [x, z] = QUAY.onLine(c); out.push(j * n + i, r2(x), r2(wet ? WLEVEL[o] : hAt(c.x - c.s.nx * 0.2, c.z - c.s.nz * 0.2)), r2(z)); }
  return Float32Array.from(out); }
const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;
const manifestChunks = [], LO_TREE_SHARE = 0.75;
for (const c of chunks.values()) {
  const gh = groundGrid(c.cx, c.cz, 65, 4), yMid = Math.round((Math.min(...gh) + Math.max(...gh)) / 2);
  const origin = [c.cx * CHUNK + CHUNK / 2, yMid, c.cz * CHUNK + CHUNK / 2];
  const hi = c.hi.finish('buildings', origin), lo = c.lo.finish('blocks', origin);
  const warp = groundWarp(c.cx, c.cz, 65, 4), loWarp = groundWarp(c.cx, c.cz, 17, 16);
  const hiBin = packChunk({ v: 1, cx: c.cx, cz: c.cz, meshes: [hi.desc], ground: { n: 65, step: 4, heights: 'ground_h', ...(warp.length ? { warp: 'ground_w' } : {}), ...(c.setts !== null ? { setts: c.setts } : {}) }, trees: 'trees', colliders: 'colliders',
    walk: c.walk, labels: c.labels, lamps: c.lamps, dressing: c.dressing, ...(c.decks.length ? { decks: c.decks } : {}), landmarks: c.landmarks },
  { ...hi.buffers, ground_h: gh, ...(warp.length ? { ground_w: warp } : {}), trees: Float32Array.from(c.trees), colliders: Float32Array.from(c.colliders) });
  // far (city view) scenery, packed small: three quarters of the trees [x cm, z cm from the chunk corner, height dm, crown radius dm, seed * 65535] and every lamp and wall lantern [x dm, z dm]
  const loTrees = [], loLamps = [];
  for (let i = 0; i < c.trees.length; i += 6) if (c.trees[i + 4] < LO_TREE_SHARE) loTrees.push(Math.min(25599, Math.round((c.trees[i] - c.cx * CHUNK) * 100)), Math.min(25599, Math.round((c.trees[i + 1] - c.cz * CHUNK) * 100)), Math.round(c.trees[i + 2] * 10), Math.round(c.trees[i + 3] * 10), Math.round(c.trees[i + 4] / LO_TREE_SHARE * 65535));
  for (let i = 0; i < c.lamps.length; i += 3) loLamps.push(Math.min(2559, Math.round((c.lamps[i] - c.cx * CHUNK) * 10)), Math.min(2559, Math.round((c.lamps[i + 2] - c.cz * CHUNK) * 10)));
  for (let i = 0; i < c.dressing.length; i += 8) if (c.dressing[i] === 1) loLamps.push(Math.max(0, Math.min(2559, Math.round((c.dressing[i + 1] - c.cx * CHUNK) * 10))), Math.max(0, Math.min(2559, Math.round((c.dressing[i + 3] - c.cz * CHUNK) * 10))));   // wall lanterns too
  const loBin = packChunk({ v: 1, cx: c.cx, cz: c.cz, meshes: [lo.desc], ...(loTrees.length ? { trees: 'trees' } : {}), ...(loLamps.length ? { lamps: 'lamps' } : {}), ground: { n: 17, step: 16, heights: 'ground_h', ...(loWarp.length ? { warp: 'ground_w' } : {}) } }, { ...lo.buffers, ...(loTrees.length ? { trees: Uint16Array.from(loTrees) } : {}), ...(loLamps.length ? { lamps: Uint16Array.from(loLamps) } : {}), ground_h: groundGrid(c.cx, c.cz, 17, 16, true), ...(loWarp.length ? { ground_w: loWarp } : {}) });
  fs.writeFileSync(`${OUT}/chunks/${c.k}.hi.bin`, hiBin); fs.writeFileSync(`${OUT}/chunks/${c.k}.lo.bin`, loBin);
  manifestChunks.push({ k: c.k, cx: c.cx, cz: c.cz, hi: hiBin.length, lo: loBin.length });
  stats.push({ k: c.k, bld: c.nB, tris: c.hi.tris, loTris: c.lo.tris, hi: hiBin.length, hiGz: gz(hiBin), lo: loBin.length, loGz: gz(loBin), png: c.png.length, trees: c.trees.length / 6, col: c.colliders.length / 4, labels: c.labels.length, lamps: c.lamps.length / 3, walk: c.walk.length });
}
{ const step = 16, nx = (BBOX.x1 - BBOX.x0) / step + 1, nz = (BBOX.z1 - BBOX.z0) / step + 1, h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = Math.round(visualH(j * 4 * NX + i * 4) * 100) / 100;
  fs.writeFileSync(`${OUT}/heights.bin`, Buffer.from(h.buffer));
  const spawn = { x: -108, z: -16 }, look = { x: -52, z: 2 };   // far enough back on the Green to take in the whole west front
  const manifest = {
    v: 1, origin: { lon: ORIGIN.lon, lat: ORIGIN.lat }, chunk: CHUNK, bbox: BBOX, chunks: manifestChunks,
    // lookAt is authoritative. heading = atan2(dx, dz) towards lookAt: radians about +y, 0 = facing +z (south), +pi/2 = facing +x (east).
    spawn: { ...spawn, heading: +Math.atan2(look.x - spawn.x, look.z - spawn.z).toFixed(4), lookAt: look },
    heights: { file: 'heights.bin', x0: BBOX.x0, z0: BBOX.z0, step, nx, nz },
    landmarks: LM.entries.map(e => ({ id: e.id, name: e.name, x: e.x, y: e.y, z: e.z, ry: e.ry, hi: e.hi, lo: e.lo, radius: e.radius, ...(e.footprint ? { footprint: e.footprint } : {}) })),
    credits: [
      ...(SOURCE === 'overture' ? ['Map data © OpenStreetMap contributors (ODbL), via Overture Maps Foundation — openstreetmap.org/copyright'] : []),
      ...(SOURCE === 'overpass' ? ['Map data © OpenStreetMap contributors (ODbL 1.0) — openstreetmap.org/copyright'] : []),
      'Terrain and heights: Environment Agency National LiDAR Programme © Environment Agency copyright and/or database right 2022. All rights reserved. (Open Government Licence v3.0)',
      'Building heights, tree crowns and terrain tiles via Exeter-3D-City-Model by Peter S (MIT)',
      'Contains OS data © Crown copyright and database right 2026 (OS OpenData, Open Government Licence v3.0)',
      'Weather data by Open-Meteo.com (CC BY 4.0)',
    ],
    built: new Date().toISOString(),
    sources: { osm: HAVE_OSM, via: SOURCE === 'overture' ? 'Overture Maps Foundation' : SOURCE === 'overpass' ? 'Overpass API' : null, overtureRelease: SRC.meta.release || null, osmFetched: SRC.meta.fetched || null, osmBase: SRC.meta.osmBase || null, fallback: !HAVE_OSM ? 'OS Open Roads + LiDAR blobs (no OSM cache at build time)' : null,
      lidar: 'Environment Agency LiDAR 2022 via petersolan/Exeter-3D-City-Model', lampsSynthetic: LAMPS_SYNTHETIC, lampsOsm: osmLamps.length, gardensInferred: INFER_GARDENS && residentialPolys.length > 0,
      landmarksBaked: HAVE_LM, counts: { buildings: buildings.length, trees: nTrees, lamps: nLamps, places: places.length, streetLabels: nStreetLabels, placeLabels: nPlaceLabels } },
  };
  fs.writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest));
  fs.writeFileSync(`${OUT}/places.json`, JSON.stringify(places));
}

// =====================================================================================================================
// 13. Stats, self-check, debug overview
// =====================================================================================================================
const kb = (n) => (n / 1024).toFixed(0).padStart(5);
console.log('\nchunk    bld   tris  loTri  hi KB  hi gz  lo KB  lo gz png KB trees  coll labels lamps walk');
const tot = { bld: 0, tris: 0, loTris: 0, hi: 0, hiGz: 0, lo: 0, loGz: 0, png: 0, trees: 0, col: 0, labels: 0, lamps: 0, walk: 0 }, warns = [];
for (const s of stats) {
  for (const k in tot) tot[k] += s[k];
  console.log(`${s.k.padEnd(7)}${String(s.bld).padStart(5)}${String(s.tris).padStart(7)}${String(s.loTris).padStart(7)} ${kb(s.hi)}  ${kb(s.hiGz)}  ${kb(s.lo)}  ${kb(s.loGz)}  ${kb(s.png)}${String(s.trees).padStart(6)}${String(s.col).padStart(6)}${String(s.labels).padStart(6)}${String(s.lamps).padStart(6)}${String(s.walk).padStart(5)}`);
  if (s.hiGz > 300 * 1024) warns.push(`WARN chunk ${s.k}: hi is ${kb(s.hiGz).trim()} KB gzip (> 300 KB budget)`);
  if (s.tris > 60000) warns.push(`WARN chunk ${s.k}: ${s.tris} triangles (> 60k budget)`);
}
console.log(`${'TOTAL'.padEnd(7)}${String(tot.bld).padStart(5)}${String(tot.tris).padStart(7)}${String(tot.loTris).padStart(7)} ${kb(tot.hi)}  ${kb(tot.hiGz)}  ${kb(tot.lo)}  ${kb(tot.loGz)}  ${kb(tot.png)}${String(tot.trees).padStart(6)}${String(tot.col).padStart(6)}${String(tot.labels).padStart(6)}${String(tot.lamps).padStart(6)}${String(tot.walk).padStart(5)}`);
const big = stats.slice().sort((a, b) => b.hiGz - a.hiGz)[0];
console.log(`largest hi chunk: ${big.k} — ${big.tris} tris, ${kb(big.hiGz).trim()} KB gzip · places ${places.length} · manifest ${kb(fs.statSync(`${OUT}/manifest.json`).size).trim()} KB · places.json ${kb(fs.statSync(`${OUT}/places.json`).size).trim()} KB (gz ${kb(gz(fs.readFileSync(`${OUT}/places.json`))).trim()} KB)`);
for (const w of warns) console.warn(w);

const problems = checkWorld(OUT);
if (problems.length) { console.error(`\nSELF-CHECK FAILED (${problems.length}):\n  ` + problems.slice(0, 40).join('\n  ')); process.exitCode = 1; } else console.log('self-check: OK');

{ // top-down debug picture, 1 m per pixel: .cache/debug/overview.png
  const W = BBOX.x1 - BBOX.x0, Hh = BBOX.z1 - BBOX.z0, { R, G, B } = rasterGround(BBOX.x0, BBOX.z0, W, Hh, 1);
  const img = new PNG({ width: W, height: Hh }), px = (x, z, c) => { const i = Math.round(x - BBOX.x0), j = Math.round(z - BBOX.z0); if (i < 0 || j < 0 || i >= W || j >= Hh) return; const o = (j * W + i) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; };
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) { const o = j * W + i, sh = 0.82 + 0.18 * Math.min(1, Math.max(0, (HG[Math.floor(j / 4) * NX + Math.floor(i / 4)] - 5) / 55));
    const c = B.d[o] ? [150, 190, 225] : R.d[o] ? [150, 150, 155] : G.d[o] ? [185, 220, 165] : [240 * sh, 234 * sh, 220 * sh]; px(i + BBOX.x0, j + BBOX.z0, c); }
  for (const b of buildings) { const m = new Mask(Math.ceil(b.bbox[2] - b.bbox[0]) + 2, Math.ceil(b.bbox[3] - b.bbox[1]) + 2, Math.floor(b.bbox[0]) - 1, Math.floor(b.bbox[1]) - 1, 1); m.fillRings([b.outer, ...b.inners]);
    const [pr, pg, pb] = hex2rgb(PALETTE[b.wallPal][1]), k = b.blob ? 0.9 : 0.6;
    for (let j = 0; j < m.H; j++) for (let i = 0; i < m.W; i++) if (m.d[j * m.W + i]) px(m.x0 + i + 0.5, m.z0 + j + 0.5, [pr * k, pg * k, pb * k]); }
  const dline = (ax, az, bx, bz, c) => { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) * 1.5)); for (let k = 0; k <= n; k++) px(ax + (bx - ax) * k / n, az + (bz - az) * k / n, c); };
  for (const b of BLOBS) for (const r of b.rings) for (let i = 1; i < r.length; i++) dline(r[i - 1][0], r[i - 1][1], r[i][0], r[i][1], [230, 150, 60]);
  for (const c of chunks.values()) {
    for (let i = 0; i < c.colliders.length; i += 4) dline(c.colliders[i], c.colliders[i + 1], c.colliders[i + 2], c.colliders[i + 3], [200, 30, 30]);
    for (let i = 0; i < c.trees.length; i += 6) px(c.trees[i], c.trees[i + 1], [30, 120, 40]);
    for (let i = 0; i < c.lamps.length; i += 3) px(c.lamps[i], c.lamps[i + 2], [255, 200, 0]);
    for (const l of c.labels) { const col = l.kind === 'street' ? [0, 60, 255] : [200, 0, 200]; for (const [a, b2] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) px(l.x + a, l.z + b2, col); }
  }
  for (let x = BBOX.x0; x <= BBOX.x1; x += CHUNK) dline(x, BBOX.z0, x, BBOX.z1, [120, 120, 120]);
  for (let z = BBOX.z0; z <= BBOX.z1; z += CHUNK) dline(BBOX.x0, z, BBOX.x1, z, [120, 120, 120]);
  for (let k = -8; k <= 8; k++) { px(k, 0, [0, 0, 0]); px(0, k, [0, 0, 0]); }
  fs.mkdirSync(DEBUG_DIR, { recursive: true }); fs.writeFileSync(`${DEBUG_DIR}/overview.png`, PNG.sync.write(img));
}
log(`done — debug picture: ${DEBUG_DIR}/overview.png`);
