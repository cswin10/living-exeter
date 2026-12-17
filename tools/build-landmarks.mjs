// Bakes landmarks/*.mjs into public/data/landmarks/{id}.hi.bin / .lo.bin (world-space meshes, see ARCHITECTURE.md).
// Usable standalone (`node tools/build-landmarks.mjs`) or from build-world via bakeLandmarks().
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Kit } from '../landmarks/kit.mjs';
import { LANDMARKS } from '../landmarks/index.mjs';
import { packChunk } from '../shared/chunkfile.mjs';
import { bakeEdges } from '../shared/edges.mjs';

const SCALE = 0.02;
function bake(mod, detail, y0) {
  const K = new Kit(detail); mod.build(K);
  const { x, z, ry } = mod.meta.place, c = Math.cos(ry), s = Math.sin(ry), n = K.n;
  const wp = new Float32Array(n * 3), pos = new Int16Array(n * 3), nrm = new Int8Array(n * 3), pm = new Uint8Array(K.pm), uv = new Int16Array(n * 2), grp = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const px = K.pos[i * 3], py = K.pos[i * 3 + 1], pz = K.pos[i * 3 + 2];
    const lx = px * c + pz * s, lz = -px * s + pz * c; // rotate about +y
    wp[i * 3] = lx; wp[i * 3 + 1] = py; wp[i * 3 + 2] = lz;
    for (const [k, v] of [[0, lx], [1, py], [2, lz]]) { const q = Math.round(v / SCALE); if (q < -32768 || q > 32767) throw new Error(mod.meta.id + ': vertex out of int16 range'); pos[i * 3 + k] = q; }
    const nx = K.nrm[i * 3], ny = K.nrm[i * 3 + 1], nz = K.nrm[i * 3 + 2];
    nrm[i * 3] = Math.round((nx * c + nz * s) * 127); nrm[i * 3 + 1] = Math.round(ny * 127); nrm[i * 3 + 2] = Math.round((-nx * s + nz * c) * 127);
    uv[i * 2] = Math.round((px + pz) * 100) | 0; uv[i * 2 + 1] = Math.round(py * 100); grp[i] = pm[i * 4];
  }
  const edge = bakeEdges(wp, 28, grp);
  const json = { v: 1, id: mod.meta.id, meshes: [{ name: mod.meta.id, count: n, origin: [x, y0, z], posScale: SCALE, attrs: { position: 'pos', normal: 'nrm', edge: 'edge', pm: 'pm', uv: 'uv' } }] };
  return { bin: packChunk(json, { pos, nrm, edge, pm, uv }), tris: n / 3 };
}

export async function bakeLandmarks({ heightAt, outDir = 'public/data/landmarks', log = true }) {
  fs.mkdirSync(outDir, { recursive: true });
  const entries = [], colliders = [], suppressOsm = [];
  for (const load of LANDMARKS) {
    const mod = await load(), { id, name, place, radius, footprint = [], osm = [] } = mod.meta;
    const c = Math.cos(place.ry), s = Math.sin(place.ry), W = ([px, pz]) => [place.x + px * c + pz * s, place.z - px * s + pz * c];
    const rings = footprint.map(r => r.map(W));
    // base level = ground at the main door (meta.door, model frame) else the median ground under the footprint.
    // build-world flattens the terrain inside the footprint to this level; walls extend below it to cover slopes.
    const hs = rings.flat().map(p => heightAt(p[0], p[1])).sort((a, b) => a - b);
    let y = mod.meta.door ? heightAt(...W(mod.meta.door)) : hs.length ? hs[hs.length >> 1] : heightAt(place.x, place.z); y = Math.round(y * 100) / 100;
    const hi = bake(mod, true, y), lo = bake(mod, false, y);
    fs.writeFileSync(`${outDir}/${id}.hi.bin`, hi.bin); fs.writeFileSync(`${outDir}/${id}.lo.bin`, lo.bin);
    for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; colliders.push(a[0], a[1], b[0], b[1]); }
    suppressOsm.push(...osm);
    entries.push({ id, name, x: place.x, y, z: place.z, ry: 0, radius, hi: `landmarks/${id}.hi.bin`, lo: `landmarks/${id}.lo.bin`, footprint: rings.map(r => r.map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]))[0] ?? null, footprints: rings.map(r => r.map(p => [+p[0].toFixed(2), +p[1].toFixed(2)])) });
    if (log) console.log(`landmark ${id}: hi ${hi.tris} tris ${(zlib.gzipSync(hi.bin).length / 1024).toFixed(0)} KB gz · lo ${lo.tris} tris ${(zlib.gzipSync(lo.bin).length / 1024).toFixed(0)} KB gz`);
  }
  return { entries, colliders, suppressOsm };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const D = JSON.parse(fs.readFileSync('.cache/extract/dtm.json'));
  const heightAt = (x, z) => { const i = Math.min(D.nx - 1, Math.max(0, Math.round((x - D.x0) / D.step))), j = Math.min(D.nz - 1, Math.max(0, Math.round((z - D.z0) / D.step))); return D.h[j * D.nx + i]; };
  await bakeLandmarks({ heightAt });
}
