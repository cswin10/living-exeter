// Self-check of the baked world: re-reads every file and validates it against ARCHITECTURE.md.
//   node tools/lib/check.mjs [dir]
import fs from 'node:fs';
import { PNG } from 'pngjs';
import { unpackChunk } from '../../shared/chunkfile.mjs';
import { PALETTE } from '../../shared/palette.mjs';

export function checkWorld(dir = 'public/data') {
  const bad = [], fail = (m) => bad.push(m);
  const ab = (f) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  let manifest; try { manifest = JSON.parse(fs.readFileSync(`${dir}/manifest.json`, 'utf8')); } catch (e) { return ['manifest.json unreadable: ' + e.message]; }
  const finite = (a, what) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) { fail(`${what}: non-finite value at ${i}`); return false; } return true; };
  const checkMesh = (c, m, what) => {
    const pos = c.get(m.attrs.position), nrm = c.get(m.attrs.normal), edge = c.get(m.attrs.edge), pm = c.get(m.attrs.pm), uv = c.get(m.attrs.uv), n = m.count;
    if (!pos || !nrm || !edge || !pm || !uv) return fail(`${what}: missing attribute buffer`);
    if (n % 3) fail(`${what}: count ${n} is not a multiple of 3`);
    if (!(pos instanceof Int16Array) || pos.length !== n * 3) fail(`${what}: position length ${pos.length} != ${n * 3}`);
    if (!(nrm instanceof Int8Array) || nrm.length !== n * 3) fail(`${what}: normal length`);
    if (!(edge instanceof Uint8Array) || edge.length !== n * 3) fail(`${what}: edge length`);
    if (!(pm instanceof Uint8Array) || pm.length !== n * 4) fail(`${what}: pm length`);
    if (!(uv instanceof Int16Array) || uv.length !== n * 2) fail(`${what}: uv length`);
    if (m.posScale !== 0.02 || !Array.isArray(m.origin) || m.origin.length !== 3 || !m.origin.every(Number.isFinite)) fail(`${what}: bad origin/posScale`);
    let zeroN = 0;
    for (let i = 0; i < n; i++) {
      if (pm[i * 4] >= PALETTE.length) { fail(`${what}: palette index ${pm[i * 4]} out of range`); break; }
      if (pm[i * 4 + 3] > 11) { fail(`${what}: kind ${pm[i * 4 + 3]} out of range`); break; }
      if (!nrm[i * 3] && !nrm[i * 3 + 1] && !nrm[i * 3 + 2]) zeroN++;
      const y = m.origin[1] + pos[i * 3 + 1] * 0.02; if (y < -30 || y > 250) { fail(`${what}: vertex y ${y.toFixed(1)} out of range`); break; }
    }
    if (zeroN) fail(`${what}: ${zeroN} zero normals`);
    return n / 3;
  };
  const seen = new Set();
  for (const e of manifest.chunks) {
    seen.add(e.k);
    for (const lod of ['hi', 'lo']) {
      const f = `${dir}/chunks/${e.k}.${lod}.bin`; let c;
      try { c = unpackChunk(ab(f)); } catch (err) { fail(`${f}: ${err.message}`); continue; }
      if (fs.statSync(f).size !== e[lod]) fail(`${f}: size differs from manifest`);
      const j = c.json; if (j.cx !== e.cx || j.cz !== e.cz || j.v !== 1) fail(`${f}: wrong cx/cz/v`);
      for (const m of j.meshes) {
        checkMesh(c, m, `${f}:${m.name}`);
        const pos = c.get(m.attrs.position); // stays near its chunk
        for (let i = 0; i < pos.length; i += 3) { const x = m.origin[0] + pos[i] * 0.02, z = m.origin[2] + pos[i + 2] * 0.02; if (x < e.cx * 256 - 300 || x > e.cx * 256 + 556 || z < e.cz * 256 - 300 || z > e.cz * 256 + 556) { fail(`${f}: vertex far outside chunk (${x.toFixed(0)},${z.toFixed(0)})`); break; } }
      }
      const g = c.get(j.ground.heights), n = lod === 'hi' ? 65 : 17;
      if (j.ground.n !== n || j.ground.step !== (lod === 'hi' ? 4 : 16) || !g || g.length !== n * n) fail(`${f}: ground grid wrong size`); else { finite(g, `${f}: ground`); for (const v of g) if (v < -20 || v > 200) { fail(`${f}: ground height ${v}`); break; } }
      if (lod === 'lo') continue;
      const t = c.get(j.trees), col = c.get(j.colliders);
      if (!t || t.length % 6) fail(`${f}: trees length`); else finite(t, `${f}: trees`);
      if (!col || col.length % 4) fail(`${f}: colliders length`); else { finite(col, `${f}: colliders`);
        for (let i = 0; i < col.length; i += 4) { if (Math.hypot(col[i + 2] - col[i], col[i + 3] - col[i + 1]) < 0.015) { fail(`${f}: zero-length collider`); break; }
          const mx = (col[i] + col[i + 2]) / 2, mz = (col[i + 1] + col[i + 3]) / 2; if (mx < e.cx * 256 - 0.6 || mx > e.cx * 256 + 256.6 || mz < e.cz * 256 - 0.6 || mz > e.cz * 256 + 256.6) { fail(`${f}: collider outside chunk`); break; } } }
      for (let i = 0; t && i < t.length; i += 6) if (Math.floor(t[i] / 256) !== e.cx || Math.floor(t[i + 1] / 256) !== e.cz || t[i + 2] < 3 || t[i + 3] <= 0) { fail(`${f}: bad tree at ${i / 6}`); break; }
      if (!Array.isArray(j.walk) || !Array.isArray(j.labels) || !Array.isArray(j.lamps) || !Array.isArray(j.landmarks)) fail(`${f}: missing walk/labels/lamps/landmarks`);
      else {
        for (const w of j.walk) if (!w.kind || !(w.w > 0) || !Array.isArray(w.pts) || w.pts.length < 4 || w.pts.length % 2 || !w.pts.every(Number.isFinite)) { fail(`${f}: bad walk way ${w.id}`); break; }
        if (j.dressing && (!Array.isArray(j.dressing) || j.dressing.length % 8 || !j.dressing.every(Number.isFinite) || j.dressing.some((v, i) => i % 8 === 0 && ![0, 1, 2].includes(v)))) fail(`${f}: bad dressing list`);
        for (const l of j.labels) if (typeof l.t !== 'string' || !l.t || !['street', 'place'].includes(l.kind) || ![l.x, l.y, l.z, l.ry].every(Number.isFinite) || (l.kind === 'place' && !l.placeId)) { fail(`${f}: bad label ${JSON.stringify(l)}`); break; }
        if (j.lamps.length % 3 || !j.lamps.every(Number.isFinite)) fail(`${f}: bad lamps`);
      }
    }
    try { const p = PNG.sync.read(fs.readFileSync(`${dir}/ground/${e.k}.png`)); if (p.width !== 256 || p.height !== 256) fail(`ground/${e.k}.png: not 256x256`); } catch (err) { fail(`ground/${e.k}.png: ${err.message}`); }
  }
  const hb = fs.readFileSync(`${dir}/heights.bin`), H = manifest.heights;
  if (hb.length !== H.nx * H.nz * 4) fail('heights.bin: size does not match manifest.heights'); else finite(new Float32Array(hb.buffer.slice(hb.byteOffset, hb.byteOffset + hb.length)), 'heights.bin');
  for (const lm of manifest.landmarks || []) for (const lod of ['hi', 'lo']) { try { const c = unpackChunk(ab(`${dir}/${lm[lod]}`)); for (const m of c.json.meshes) checkMesh(c, m, `${lm[lod]}:${m.name}`); } catch (err) { fail(`landmark ${lm.id} ${lod}: ${err.message}`); } }
  let places; try { places = JSON.parse(fs.readFileSync(`${dir}/places.json`, 'utf8')); } catch (e) { fail('places.json unreadable'); places = []; }
  const ids = new Set();
  for (const p of places) { if (!p.id || ids.has(p.id)) { fail(`places.json: missing/duplicate id ${p.id}`); break; } ids.add(p.id);
    if (!p.name || !p.kind || !Number.isFinite(p.x) || !Number.isFinite(p.z) || !seen.has(p.chunk)) { fail(`places.json: bad place ${p.id}`); break; } }
  for (const e of manifest.chunks) { const c = unpackChunk(ab(`${dir}/chunks/${e.k}.hi.bin`)); for (const l of c.json.labels || []) if (l.placeId && !ids.has(l.placeId)) { fail(`chunk ${e.k}: label placeId ${l.placeId} not in places.json`); break; } }
  if (!manifest.spawn || !Array.isArray(manifest.credits) || !manifest.credits.length) fail('manifest: spawn/credits missing');
  return bad;
}
if (import.meta.url === `file://${process.argv[1]}`) { const p = checkWorld(process.argv[2] || 'public/data'); if (p.length) { console.error(p.join('\n')); process.exit(1); } console.log('self-check: OK'); }
