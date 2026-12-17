// Synthetic test world in the real chunk format (ARCHITECTURE.md), for developing the engine without the data pipeline.
// node tools/make-fixture.mjs  ->  public/data-fixture/   (use with ?data=data-fixture)
import fs from 'node:fs'; import path from 'node:path'; import { PNG } from 'pngjs';
import { packChunk } from '../shared/chunkfile.mjs'; import { bakeEdges } from '../shared/edges.mjs'; import { P } from '../shared/palette.mjs';

const OUT = path.resolve(import.meta.dirname, '../public/data-fixture'), CH = 256, R = 2; // chunks -R..R-1
fs.mkdirSync(OUT + '/chunks', { recursive: true }); fs.mkdirSync(OUT + '/ground', { recursive: true });
let s = 12345; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const hasCath = fs.existsSync(path.resolve(import.meta.dirname, '../public/data/landmarks/cathedral.hi.bin'));   // borrow the real landmark bin when it exists
const H0 = (x, z) => 32 + 5 * Math.sin(x / 110) + 4 * Math.cos(z / 85) - Math.max(0, z - 150) * 0.06;
const H = (x, z) => { const t = Math.min(1, Math.max(0, (Math.hypot(x - 15, z - 10) - 110) / 80)); return 34.6 * (1 - t) + H0(x, z) * t; };
const inCath = (x, z) => hasCath && x > -75 && x < 110 && z > -45 && z < 65;
// land use: a road grid, a lawn round the origin, a river in the south
const road = (x, z) => Math.min(Math.abs(((x + 64) % 128 + 128) % 128 - 64), Math.abs(((z + 40) % 96 + 96) % 96 - 48)) - 4;   // <0 inside
const lawn = (x, z) => Math.max(Math.abs(x + 40) - 75, Math.abs(z + 50) - 28);
const river = (x, z) => Math.abs(z - 300 - 25 * Math.sin(x / 120)) - 22;
const cov = (d) => Math.max(0, Math.min(255, Math.round((0.5 - d) * 255)));

class Mesh {
  constructor() { this.p = []; this.n = []; this.pm = []; this.uv = []; this.g = []; this.gid = 0; }
  tri(a, b, c, pm, ua = [0, 0], ub = [0, 0], uc = [0, 0]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.n.push(nx, ny, nz); this.pm.push(...pm); this.g.push(this.gid); }
    this.uv.push(...ua, ...ub, ...uc);
  }
  quad(a, b, c, d, pm, L, h0, h1) { this.tri(a, b, c, pm, [0, h0], [L, h0], [L, h1]); this.tri(a, c, d, pm, [0, h0], [L, h1], [0, h1]); }
  pack(name, origin, buffers) {
    const n = this.p.length / 3, pos = new Int16Array(n * 3), nor = new Int8Array(n * 3), pm = new Uint8Array(this.pm), uv = new Int16Array(n * 2);
    for (let i = 0; i < n * 3; i++) { pos[i] = Math.round((this.p[i] - origin[i % 3]) / 0.02); nor[i] = Math.round(this.n[i] * 127); }
    for (let i = 0; i < n * 2; i++) uv[i] = Math.max(-32768, Math.min(32767, Math.round(this.uv[i] * 100)));
    const edge = bakeEdges(new Float32Array(this.p), 28, new Uint16Array(this.g));
    Object.assign(buffers, { [name + '_p']: pos, [name + '_n']: nor, [name + '_e']: edge, [name + '_m']: pm, [name + '_u']: uv });
    return { name, count: n, origin, posScale: 0.02, attrs: { position: name + '_p', normal: name + '_n', edge: name + '_e', pm: name + '_m', uv: name + '_u' } };
  }
}
const WALLS = ['wall_cream', 'wall_white', 'wall_yellow', 'wall_pink', 'wall_blue', 'wall_sage', 'brick_red', 'brick_orange', 'heavitree', 'render_ochre'];
const ROOFS = ['slate', 'slate_dark', 'slate_blue', 'clay_tile'];
function house(m, lo, cols, b) {
  const { x, z, w, d, h, rot, kind } = b, c = Math.cos(rot), sn = Math.sin(rot), seed = (rnd() * 255) | 0;
  const pt = (lx, lz) => [x + lx * c - lz * sn, z + lx * sn + lz * c];
  const cs = [pt(-w / 2, -d / 2), pt(w / 2, -d / 2), pt(w / 2, d / 2), pt(-w / 2, d / 2)]; // clockwise seen from above (+z south)
  const g = Math.min(...cs.map(q => H(q[0], q[1]))) - 0.2, wp = [P(b.wall), 200, seed, kind], rp = [P(b.roof), 200, seed, 5], rise = kind === 4 ? 1.2 : Math.min(w, d) * 0.4;
  m.gid++; lo.gid++;
  for (let i = 0; i < 4; i++) {
    const a = cs[(i + 1) % 4], q = cs[i], L = Math.hypot(a[0] - q[0], a[1] - q[1]);
    m.quad([a[0], g, a[1]], [q[0], g, q[1]], [q[0], g + h, q[1]], [a[0], g + h, a[1]], wp, L, 0, h);
    lo.quad([a[0], g, a[1]], [q[0], g, q[1]], [q[0], g + h + rise * 0.5, q[1]], [a[0], g + h + rise * 0.5, a[1]], [P(b.wall), 200, seed, 0], L, 0, h);
    cols.push(q[0], q[1], a[0], a[1]);
  }
  const T = (q, y) => [q[0], g + y, q[1]];
  lo.quad(T(cs[3], h + rise * 0.5), T(cs[2], h + rise * 0.5), T(cs[1], h + rise * 0.5), T(cs[0], h + rise * 0.5), [P(b.roof), 200, seed, 5], w, 0, 0);
  // gable roof, ridge along the long local axis
  const alongX = w >= d, r0 = alongX ? pt(-w / 2, 0) : pt(0, -d / 2), r1 = alongX ? pt(w / 2, 0) : pt(0, d / 2), top = h + rise;
  m.gid++;
  if (alongX) {
    m.quad(T(cs[3], h), T(cs[2], h), T(r1, top), T(r0, top), rp, w, 0, 0); m.quad(T(cs[1], h), T(cs[0], h), T(r0, top), T(r1, top), rp, w, 0, 0);
    m.gid++; m.tri(T(cs[0], h), T(cs[3], h), T(r0, top), wp, [0, h], [d, h], [d / 2, top]); m.tri(T(cs[2], h), T(cs[1], h), T(r1, top), wp, [0, h], [d, h], [d / 2, top]);
  } else {
    m.quad(T(cs[0], h), T(cs[3], h), T(r1, top), T(r0, top), rp, d, 0, 0); m.quad(T(cs[2], h), T(cs[1], h), T(r0, top), T(r1, top), rp, d, 0, 0);
    m.gid++; m.tri(T(cs[1], h), T(cs[0], h), T(r0, top), wp, [0, h], [w, h], [w / 2, top]); m.tri(T(cs[3], h), T(cs[2], h), T(r1, top), wp, [0, h], [w, h], [w / 2, top]);
  }
}

const chunks = [], hx0 = -R * CH, hn = (2 * R * CH) / 16 + 1, coarse = new Float32Array(hn * hn);
for (let j = 0; j < hn; j++) for (let i = 0; i < hn; i++) coarse[j * hn + i] = H(hx0 + i * 16, hx0 + j * 16);
fs.writeFileSync(OUT + '/heights.bin', Buffer.from(coarse.buffer));

for (let cz = -R; cz < R; cz++) for (let cx = -R; cx < R; cx++) {
  const k = `${cx}_${cz}`, x0 = cx * CH, z0 = cz * CH, m = new Mesh(), lo = new Mesh(), cols = [], trees = [], lamps = [];
  // terraces along the roads + scattered houses
  for (let i = 0; i < 70; i++) {
    const w = 6 + rnd() * 10, d = 7 + rnd() * 5, x = x0 + 12 + rnd() * (CH - 24), z = z0 + 12 + rnd() * (CH - 24);
    const b = { x, z, w, d, h: 5.5 + Math.floor(rnd() * 3) * 3, rot: rnd() < 0.8 ? 0 : rnd() * 3, kind: [1, 1, 1, 2, 2, 3, 4][(rnd() * 7) | 0], wall: WALLS[(rnd() * WALLS.length) | 0], roof: ROOFS[(rnd() * ROOFS.length) | 0] };
    const rr = Math.hypot(w, d) / 2 + 1; let ok = true;
    for (let a = 0; a < 8 && ok; a++) { const px = x + Math.cos(a * 0.785) * rr, pz = z + Math.sin(a * 0.785) * rr; if (road(px, pz) < 1.5 || lawn(px, pz) < 2 || river(px, pz) < 6) ok = false; }
    if (river(x, z) < 8 || lawn(x, z) < 8 || road(x, z) < rr || inCath(x, z)) ok = false;
    for (const o of m.placed || []) if (Math.hypot(o.x - x, o.z - z) < o.r + rr) ok = false;
    if (!ok) continue; (m.placed ||= []).push({ x, z, r: rr }); house(m, lo, cols, b);
  }
  if (cx === 1 && cz === -1) { // a stone "landmark-like" block with glass, to exercise kinds 6/7/8
    const g = H(240, -140), q = (x, y, z) => [x + 200, g + y, z - 100];
    m.gid++; m.quad(q(60, 0, -30), q(30, 0, -30), q(30, 18, -30), q(60, 18, -30), [P('stone'), 200, 3, 6], 30, 0, 18);
    m.quad(q(30, 0, -30), q(30, 0, -50), q(30, 18, -50), q(30, 18, -30), [P('stone_warm'), 200, 3, 8], 20, 0, 18);
    m.quad(q(30, 0, -50), q(60, 0, -50), q(60, 18, -50), q(30, 18, -50), [P('stone'), 200, 3, 6], 30, 0, 18);
    m.quad(q(60, 0, -50), q(60, 0, -30), q(60, 18, -30), q(60, 18, -50), [P('stone'), 200, 3, 6], 20, 0, 18);
    m.quad(q(30, 18, -30), q(30, 18, -50), q(60, 18, -50), q(60, 18, -30), [P('lead'), 200, 3, 5], 30, 0, 0);
    m.gid++; for (let i = 0; i < 4; i++) m.quad(q(54 - i * 6, 4, -29.9), q(51 - i * 6, 4, -29.9), q(51 - i * 6, 13, -29.9), q(54 - i * 6, 13, -29.9), [P('glass'), 200, i, 7], 3, 0, 9);
    cols.push(230, -130, 260, -130, 260, -130, 260, -150, 260, -150, 230, -150, 230, -150, 230, -130);
  }
  for (let i = 0; i < 60; i++) { const x = x0 + rnd() * CH, z = z0 + rnd() * CH; if (road(x, z) > 1 && river(x, z) > 3 && !inCath(x, z) && !(m.placed || []).some(o => Math.hypot(o.x - x, o.z - z) < o.r + 1)) trees.push(x, z, 7 + rnd() * 9, 2.5 + rnd() * 3, rnd(), 0); }
  for (let x = x0 + 16; x < x0 + CH; x += 32) for (let z = z0 + 16; z < z0 + CH; z += 32) if (Math.abs(road(x, z) - 1) < 1.5) lamps.push(x, H(x, z), z);
  const buffers = {}, origin = [x0 + 128, Math.round(H(x0 + 128, z0 + 128)), z0 + 128];
  const gh = new Float32Array(65 * 65); for (let j = 0; j < 65; j++) for (let i = 0; i < 65; i++) gh[j * 65 + i] = H(x0 + i * 4, z0 + j * 4);
  const gl = new Float32Array(17 * 17); for (let j = 0; j < 17; j++) for (let i = 0; i < 17; i++) gl[j * 17 + i] = H(x0 + i * 16, z0 + j * 16);
  buffers.gh = gh; buffers.trees = new Float32Array(trees); buffers.cols = new Float32Array(cols);
  const hi = packChunk({ v: 1, cx, cz, meshes: [m.pack('buildings', origin, buffers)], ground: { n: 65, step: 4, heights: 'gh' }, trees: 'trees', colliders: 'cols',
    walk: [{ id: 'fx' + k, kind: 'residential', name: 'Fixture Street', w: 8, pts: [x0, z0 + 56, x0 + CH, z0 + 56] }],
    labels: [{ t: 'Fixture Street', kind: 'street', x: x0 + 128, y: H(x0 + 128, z0 + 56) + 3, z: z0 + 56, ry: 0, placeId: null }], lamps, landmarks: [] }, buffers);
  const lb = { gl }; const lob = packChunk({ v: 1, cx, cz, meshes: [lo.pack('blocks', origin, lb)], ground: { n: 17, step: 16, heights: 'gl' } }, lb);
  fs.writeFileSync(`${OUT}/chunks/${k}.hi.bin`, hi); fs.writeFileSync(`${OUT}/chunks/${k}.lo.bin`, lob);
  const png = new PNG({ width: 256, height: 256, colorType: 2 });
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const x = x0 - 2 + (i + 0.5) * 260 / 256, z = z0 - 2 + (j + 0.5) * 260 / 256, o = (j * 256 + i) * 4, w = river(x, z);
    png.data[o] = w < 2 ? 0 : cov(road(x, z)); png.data[o + 1] = cov(Math.max(lawn(x, z), -(road(x, z) - 1))); png.data[o + 2] = cov(w); png.data[o + 3] = 255; }
  fs.writeFileSync(`${OUT}/ground/${k}.png`, PNG.sync.write(png, { colorType: 2 }));
  chunks.push({ k, cx, cz, hi: hi.length, lo: lob.length });
}
fs.writeFileSync(OUT + '/manifest.json', JSON.stringify({ v: 1, origin: { lon: -3.52985, lat: 50.7225 }, chunk: 256, chunks, spawn: { x: -99, z: -40, heading: -2.1 },
  heights: { file: 'heights.bin', x0: hx0, z0: hx0, step: 16, nx: hn, nz: hn }, landmarks: hasCath ? [{ id: 'cathedral', name: 'Exeter Cathedral', x: 15, y: 34.6, z: 10, ry: 0, radius: 80, hi: '../data/landmarks/cathedral.hi.bin', lo: '../data/landmarks/cathedral.lo.bin' }] : [], credits: ['FIXTURE DATA — synthetic test world, not Exeter.'], built: new Date().toISOString(), sources: {} }));
fs.writeFileSync(OUT + '/places.json', '[]');
console.log('fixture:', chunks.length, 'chunks ->', OUT);
