// Chunk streaming. Loads manifest.json, keeps `lo` chunks for a large radius and `hi` chunks near the focus, swaps lo->hi
// only once the hi version is on screen (no holes), disposes what is far, and never does more than a little work per frame.
import * as THREE from 'three';
import { unpackChunk } from '../../shared/chunkfile.mjs';
import { inkMesh } from '../engine/ink.js';
import { groundGeometry, groundMaterial, loadCover, blankCover, SURFACES } from './ground.js';
import { makeTrees, setTreeDensity, treeTextureBytes } from './trees.js';
import { Colliders } from './colliders.js';

const CH = 256, MAX_FETCH = 4;

export class World {
  constructor(app, base) {
    this.app = app; this.base = base.replace(/\/?$/, '/'); this.group = new THREE.Group(); this.group.name = 'world';
    this.chunks = new Map(); this.landmarks = []; this.colliders = new Colliders();
    this.queue = []; this.fetching = 0; this.activate = []; this.version = 0;       // version bumps when visible geometry changes (shadow redraw)
    this.manifest = null; this.coarse = null; this.focus = new THREE.Vector3(1e9, 0, 1e9); this.lastPlan = -1e9; this.planned = false;
    this.failed = new Set();
    this.far = { dirty: false, last: 0, trees: null, lamps: new Float32Array(0), version: 0 };   // far scenery from the lo chunks (city view)
  }
  async load() {
    const m = this.manifest = await (await fetch(this.base + 'manifest.json')).json();
    for (const c of m.chunks) this.chunks.set(c.k, { ...c, x: c.cx * CH, z: c.cz * CH, lo: null, hi: null, cover: null, coverState: 0, mats: [], want: 0 });
    for (const l of m.landmarks || []) this.landmarks.push({ ...l, loObj: null, hiObj: null, want: 0 });
    if (m.heights) {
      try { const b = await this.fetchBytes(m.heights.file); this.coarse = { ...m.heights, h: new Float32Array(b) }; } catch (e) { console.warn('heights.bin failed', e); }
    }
    // "unpainted paper": one big sheet under everything, so the edge of the mapped area (and chunks still loading) never shows sky
    let low = Infinity; if (this.coarse) for (const h of this.coarse.h) if (h < low) low = h; if (!isFinite(low)) low = 0;
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), groundMaterial(blankCover(), 0, 0));
    apron.position.y = low - 4; apron.updateMatrix(); apron.matrixAutoUpdate = false; apron.frustumCulled = false; apron.renderOrder = 900; apron.name = 'apron';
    this.apronMat = apron.material; this.group.add(apron);
    this.app.scene.add(this.group);
    return m;
  }
  get credits() { return this.manifest?.credits || []; }
  get spawn() { return this.manifest?.spawn || { x: 0, z: 0, heading: 0 }; }

  // ------------------------------------------------------------------ queries (runtime contract)
  /** Walking height. On a bridge that is the deck; pass `yRef` (the walker's present height) to stay on the ground when it is well below a deck (a path under a bridge). */
  heightAt(x, z, yRef) {
    const c = this.chunks.get(Math.floor(x / CH) + '_' + Math.floor(z / CH)), g = c && (c.hi?.ground || c.lo?.ground);
    if (g) { const h = bilinear(g.h, g.n, g.n, (x - c.x) / g.step, (z - c.z) / g.step), dk = c.hi?.decks; if (!dk) return h; const d = deckAt(dk, x, z, 2, 0.45); if (!(d > h)) return h;
      if (yRef === undefined || d - h < 1.9 || yRef > d - 1) return d;
      const m = c.cover?.userData.classes;                                   // well below the deck: under the bridge, if that is dry ground
      return m && m.c[Math.min(m.h - 1, Math.max(0, Math.floor((z - c.z + 2) / 260 * m.h))) * m.w + Math.min(m.w - 1, Math.max(0, Math.floor((x - c.x + 2) / 260 * m.w)))] === 3 ? d : h; }
    const d = this.coarse; if (d) return bilinear(d.h, d.nx, d.nz, (x - d.x0) / d.step, (z - d.z0) / d.step);
    return 0;
  }
  collide(x, z, r = 0.35) { return this.colliders.collide(x, z, r); }
  move(x0, z0, x1, z1, r = 0.35) { return this.colliders.move(x0, z0, x1, z1, r); }
  /** Inside the built area and not inside/against a wall. (Water edges are baked as collider segments.) */
  isWalkable(x, z, r = 0.3) { return this.chunks.has(Math.floor(x / CH) + '_' + Math.floor(z / CH)) && !this.colliders.collide(x, z, r).hit; }
  /** 'paving' | 'road' | 'grass' | 'water' from the ground coverage of loaded chunks ('paving' when unknown). */
  surfaceAt(x, z) { return SURFACES[this.surfaceClass(x, z)]; }
  surfaceClass(x, z) {
    const c = this.chunks.get(Math.floor(x / CH) + '_' + Math.floor(z / CH)), m = c?.cover?.userData.classes; if (!m) return 0;
    const i = Math.min(m.w - 1, Math.max(0, Math.floor((x - c.x + 2) / 260 * m.w))), j = Math.min(m.h - 1, Math.max(0, Math.floor((z - c.z + 2) / 260 * m.h)));
    const v = m.c[j * m.w + i];
    if (v === 3 && c.hi?.decks) { const k = deckAt(c.hi.decks, x, z, 7); if (k > -1) return k; }      // water under a bridge deck: the deck's own surface
    return v;
  }
  /** Is (x,z) inside the mapped area (a chunk exists there)? */
  inArea(x, z) { return this.chunks.has(Math.floor(x / CH) + '_' + Math.floor(z / CH)); }
  /** True once everything solid around (x,z) is loaded: the hi chunk (walls) and any landmark standing within `pad` metres. Walking waits for this. */
  collidersReady(x, z, pad = 4) {
    const c = this.chunks.get(Math.floor(x / CH) + '_' + Math.floor(z / CH)); if (!c) return false;
    if (!c.hi?.active && !this.failed.has(c.k)) return false;
    for (const l of this.landmarks) if (l.hi && Math.hypot(l.x - x, l.z - z) < (l.radius || 0) + pad && !l.hiObj?.active && l.hiObj?.state !== 'failed') return false;
    return true;
  }
  /** Coarse building-top height (world y) around (x,z), from the lo blocks (2 m cells; max over a (2r+1)^2 cell patch). -Infinity = open ground / unknown.
   *  Used by the camera so it never sits inside a building. */
  topAt(x, z, r = 0) {
    let top = -Infinity; const cx = Math.floor(x / CH), cz = Math.floor(z / CH);
    const probe = (g) => { if (!g || x < g.x0 - 2 * r || z < g.z0 - 2 * r || x >= g.x0 + g.nx * 2 + 2 * r || z >= g.z0 + g.nz * 2 + 2 * r) return;
      const i = Math.floor((x - g.x0) / 2), j = Math.floor((z - g.z0) / 2);
      for (let b = Math.max(0, j - r); b <= Math.min(g.nz - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(g.nx - 1, i + r); a++) { const v = g.h[b * g.nx + a]; if (v > -32768 && v / 10 > top) top = v / 10; } };
    for (let b = cz - 1; b <= cz + 1; b++) for (let a = cx - 1; a <= cx + 1; a++) { const c = this.chunks.get(a + '_' + b); if (c?.lo?.tops) for (const g of c.lo.tops) probe(g); }
    for (const l of this.landmarks) if (l.loObj?.tops) for (const g of l.loObj.tops) probe(g);
    return top;
  }
  /** Loaded hi-chunk data for other modules (people, signs, sound): [{k, cx, cz, walk, labels, lamps, trees, landmarks}] */
  hiData() { const out = []; for (const c of this.chunks.values()) if (c.hi?.active) out.push(c.hi.data); return out; }
  get loading() { return this.queue.length + this.fetching + this.activate.length; }
  nearReady(dist = 90) { // every chunk within `dist` of the focus is showing at the level we want
    if (!this.planned) return false;
    for (const c of this.chunks.values()) { if (this.failed.has(c.k)) continue; const d = chunkDist(c, this.focus.x, this.focus.z);
      if (d < dist && ((c.want >= 2 && !c.hi?.active) || (c.want >= 1 && !c.lo?.active && !c.hi?.active))) return false; }
    return true;
  }

  // ------------------------------------------------------------------ streaming
  update(dt, app) {
    const f = app.focus, q = app.quality.settings, now = performance.now();
    if (Math.hypot(f.x - this.focus.x, f.z - this.focus.z) > 6 || now - this.lastPlan > 500 || this.qv !== app.quality.version) {
      this.focus.copy(f); this.lastPlan = now; this.qv = app.quality.version; this.plan(q, app.viewHeight || 0);
    }
    this.pump();
    if (this.far.dirty && now - this.far.last > 400) this.rebuildFar(q);
    else if (this.far.trees && this.far.density !== q.treeDensity) { this.far.density = q.treeDensity; setTreeDensity(this.far.trees, q.treeDensity); }
    // put at most a couple of finished objects on screen per frame (their first render uploads the buffers)
    let budget = 2;
    while (this.activate.length && budget > 0) { const fn = this.activate.shift(); budget -= fn() || 1; }
  }
  plan(q, viewHeight) {
    const city = viewHeight > 140, hiR = city ? -1 : q.hiRadius, loR = city ? q.loRadiusCity : q.loRadius, fx = this.focus.x, fz = this.focus.z;
    for (const c of this.chunks.values()) {
      const d = chunkDist(c, fx, fz);
      const wantHi = d <= hiR || (c.want >= 2 && d <= hiR + 48), wantLo = d <= loR || (c.want >= 1 && d <= loR + 96);
      c.want = wantHi ? 2 : wantLo ? 1 : 0; c.dist = d;
      if (c.want >= 1 && !c.lo) this.enqueue(c, 'lo');
      if (c.want >= 2 && !c.hi) this.enqueue(c, 'hi');
      if (c.want >= 1 && c.coverState === 0) this.loadCoverFor(c);
      if (c.want < 2 && c.hi?.active) this.dropLevel(c, 'hi');
      if (c.want < 1 && c.lo?.active) { this.dropLevel(c, 'lo'); this.dropCover(c); }
      if (c.hi?.trees) setTreeDensity(c.hi.trees, q.treeDensity);
    }
    for (const l of this.landmarks) {
      const d = Math.max(0, Math.hypot(l.x - fx, l.z - fz) - (l.radius || 0));
      const wantHi = !city && (d <= hiR || (l.want >= 2 && d <= hiR + 48)), wantLo = d <= loR + 96;
      l.want = wantHi ? 2 : wantLo ? 1 : 0; l.dist = d;
      if (l.want >= 1 && !l.loObj && l.lo) this.enqueueLandmark(l, 'lo');
      if (l.want >= 2 && !l.hiObj && l.hi) this.enqueueLandmark(l, 'hi');
      if (l.want < 2 && l.hiObj?.active) { this.disposeObj(l.hiObj); this.colliders.remove('lm:' + l.id); l.hiObj = null; if (l.loObj?.group) l.loObj.group.visible = true; this.version++; }
      if (l.want < 1 && l.loObj?.active) { this.disposeObj(l.loObj); l.loObj = null; this.version++; }
    }
    this.planned = true;
  }
  enqueue(c, level) {
    c[level] = { state: 'queued' };
    this.queue.push({ dist: () => c.dist + (level === 'hi' ? 0 : 60), still: () => c[level]?.state === 'queued' && c.want >= (level === 'hi' ? 2 : 1),
      cancel: () => { c[level] = null; }, run: () => this.loadChunk(c, level) });
  }
  enqueueLandmark(l, level) {
    const key = level + 'Obj'; l[key] = { state: 'queued' };
    this.queue.push({ dist: () => l.dist, still: () => l[key]?.state === 'queued' && l.want >= (level === 'hi' ? 2 : 1), cancel: () => { l[key] = null; }, run: () => this.loadLandmark(l, level) });
  }
  pump() {
    if (!this.queue.length || this.fetching >= MAX_FETCH) return;
    this.queue.sort((a, b) => a.dist() - b.dist());
    while (this.queue.length && this.fetching < MAX_FETCH) {
      const t = this.queue.shift(); if (!t.still()) { t.cancel(); continue; }
      this.fetching++; t.run().catch((e) => { console.warn('[world] load failed:', e.message); }).finally(() => { this.fetching--; });
    }
  }
  async fetchBin(url) { return unpackChunk(await this.fetchBytes(url)); }
  /** Binary file as an ArrayBuffer. Hosts that only serve text and images get a base64 copy (`file.bin.txt`, made by tools/pack-site.mjs; window.__LX_B64 switches it on). */
  async fetchBytes(url) {
    const b64 = typeof window !== 'undefined' && window.__LX_B64, r = await fetch(this.base + url + (b64 ? '.txt' : '')); if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
    if (!b64) return r.arrayBuffer();
    const bin = atob(await r.text()), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out.buffer;
  }

  async loadChunk(c, level) {
    const rec = c[level]; rec.state = 'loading';
    let file; try { file = await this.fetchBin(`chunks/${c.k}.${level}.bin`); } catch (e) { rec.state = 'failed'; this.failed.add(c.k); throw e; }
    const { json, get } = file, group = new THREE.Group(); group.name = c.k + '.' + level; let tris = 0;
    if (level === 'lo') { rec.tops = (json.meshes || []).filter(d => d.count).map(d => roofGrid(d, get)); rec.farTrees = json.trees ? get(json.trees)?.slice() : null; rec.farLamps = json.lamps ? get(json.lamps)?.slice() : null; }
    for (const d of json.meshes || []) { if (!d.count) continue; const m = inkMesh(d, get); tris += d.count / 3; group.add(m); }
    const gj = json.ground; let gmesh = null;
    if (gj) {
      const h = get(gj.heights).slice(); rec.ground = { h, n: gj.n, step: gj.step };
      const mat = groundMaterial(c.cover || blankCover(), c.cx, c.cz, gj.setts); c.mats.push(mat);
      const geo = groundGeometry(c.cx, c.cz, gj.n, gj.step, h); if (gj.warp) warpGround(geo, get(gj.warp), gj.n, gj.step * 0.75 + 2);
      gmesh = new THREE.Mesh(geo, mat); gmesh.matrixAutoUpdate = false; gmesh.userData.ground = true; group.add(gmesh);
    }
    if (level === 'hi') {
      const cols = json.colliders ? get(json.colliders)?.slice() : null, trees = json.trees ? get(json.trees)?.slice() : null;
      rec.colliders = cols; rec.decks = json.decks?.length ? Float32Array.from(json.decks) : null;
      rec.data = { k: c.k, cx: c.cx, cz: c.cz, walk: json.walk || [], labels: json.labels || [], lamps: json.lamps || [], dressing: json.dressing || [], trees, landmarks: json.landmarks || [] };
      if (trees?.length) {
        const hAt = (x, z) => bilinear(rec.ground.h, rec.ground.n, rec.ground.n, (x - c.x) / rec.ground.step, (z - c.z) / rec.ground.step);
        rec.trees = makeTrees(trees, rec.ground ? hAt : (x, z) => this.heightAt(x, z), gmesh ? gmesh.geometry.boundingBox : new THREE.Box3(new THREE.Vector3(c.x, 0, c.z), new THREE.Vector3(c.x + CH, 60, c.z + CH)));
        if (rec.trees) { setTreeDensity(rec.trees, this.app.quality.settings.treeDensity); group.add(rec.trees); }
      }
    }
    rec.group = group; rec.tris = tris; rec.state = 'ready';
    this.activate.push(() => {
      if (c[level] !== rec) { this.disposeGroup(group); return 0; }
      if (c.want < (level === 'hi' ? 2 : 1)) { this.disposeGroup(group); c[level] = null; return 0; }
      this.group.add(group); rec.active = true; rec.state = 'active'; this.version++;
      this.far.dirty = true;
      if (level === 'hi') {
        this.colliders.add(c.k, rec.colliders);
        if (c.lo?.group) { const lo = c.lo.group; this.app.afterFrames(2, () => { if (c.hi === rec) lo.visible = false; this.version++; }); }
      } else if (c.hi?.active) group.visible = false;
      return level === 'hi' ? 2 : 1;
    });
  }
  dropLevel(c, level) {
    const rec = c[level]; if (!rec) return;
    if (rec.group) { this.group.remove(rec.group); c.mats = c.mats.filter(m => !rec.group.children.some(o => o.material === m)); this.disposeGroup(rec.group); }
    if (level === 'hi') { this.colliders.remove(c.k); if (c.lo?.group) c.lo.group.visible = true; }
    c[level] = null; this.version++; this.far.dirty = true;
  }
  /** Far scenery: ONE tree mesh for every chunk that shows only its lo level (so trees never double up with a hi chunk's own), and the
   *  lamp positions of all loaded lo chunks for the night glow of the city view (life/lamps.js reads `farLamps()`). */
  rebuildFar(q) {
    const F = this.far; F.dirty = false; F.last = performance.now();
    let nt = 0, nl = 0; const cs = [];
    for (const c of this.chunks.values()) { if (!c.lo?.active) continue; cs.push(c); if (!c.hi?.active && c.lo.farTrees) nt += c.lo.farTrees.length / 5; if (c.lo.farLamps) nl += c.lo.farLamps.length / 2; }
    const T = new Float32Array(nt * 6), L = new Float32Array(nl * 3); let t = 0, l = 0;
    for (const c of cs) {
      const g = c.lo.ground, hAt = (x, z) => g ? bilinear(g.h, g.n, g.n, (x - c.x) / g.step, (z - c.z) / g.step) : this.heightAt(x, z);
      const a = c.lo.farTrees, b = c.lo.farLamps;
      if (a && !c.hi?.active) for (let i = 0; i < a.length; i += 5) { T[t++] = c.x + a[i] / 100; T[t++] = c.z + a[i + 1] / 100; T[t++] = a[i + 2] / 10; T[t++] = a[i + 3] / 10; T[t++] = a[i + 4] / 65535; T[t++] = 0; }
      if (b) for (let i = 0; i < b.length; i += 2) { const x = c.x + b[i] / 10, z = c.z + b[i + 1] / 10; L[l++] = x; L[l++] = hAt(x, z); L[l++] = z; }
    }
    if (F.trees) { this.group.remove(F.trees); F.trees.geometry.dispose(); F.trees = null; }
    if (nt) {
      const d = this.coarse, box = d ? new THREE.Box3(new THREE.Vector3(d.x0, -10, d.z0), new THREE.Vector3(d.x0 + (d.nx - 1) * d.step, 120, d.z0 + (d.nz - 1) * d.step)) : new THREE.Box3(new THREE.Vector3(-4000, -10, -4000), new THREE.Vector3(4000, 120, 4000));
      F.trees = makeTrees(T, (x, z) => this.heightAt(x, z), box);
      if (F.trees) { F.trees.name = 'far-trees'; F.trees.layers.disable(2); F.density = q.treeDensity; setTreeDensity(F.trees, q.treeDensity); this.group.add(F.trees); }
    }
    F.lamps = L; F.version++; this.version++;
  }
  /** Lamp positions [x,y,z,...] of every loaded lo chunk + a version that changes when the list does. */
  farLamps() { return this.far; }
  async loadCoverFor(c) {
    c.coverState = 1;
    try { const t = await loadCover(`${this.base}ground/${c.k}.png`); if (c.coverState !== 1) { t.dispose(); return; }
      c.cover = t; c.coverState = 2; for (const m of c.mats) m.uniforms.uCover.value = t; }
    catch (e) { c.coverState = 3; console.warn('[world] ground cover failed:', e.message); }
  }
  dropCover(c) { if (c.cover) { c.cover.dispose(); c.cover = null; } if (c.coverState !== 3) c.coverState = 0; }

  async loadLandmark(l, level) {
    const key = level + 'Obj', rec = l[key]; rec.state = 'loading';
    let file; try { file = await this.fetchBin(l[level]); } catch (e) { rec.state = 'failed'; throw e; }
    const { json, get } = file, group = new THREE.Group(); group.name = 'lm:' + l.id + '.' + level; let tris = 0;
    if (level === 'lo') rec.tops = (json.meshes || []).filter(d => d.count).map(d => roofGrid(d, get));
    for (const d of json.meshes || []) { if (!d.count) continue; group.add(inkMesh(d, get)); tris += d.count / 3; }   // world space, like chunk meshes
    rec.group = group; rec.tris = tris; rec.state = 'ready';
    rec.colliders = json.colliders ? get(json.colliders)?.slice() : level === 'hi' ? wallBases(json.meshes || [], get, (x, z) => this.heightAt(x, z)) : null;
    this.activate.push(() => {
      if (l[key] !== rec || l.want < (level === 'hi' ? 2 : 1)) { this.disposeGroup(group); if (l[key] === rec) l[key] = null; return 0; }
      this.group.add(group); rec.active = true; this.version++;
      if (level === 'hi') { if (rec.colliders) this.colliders.add('lm:' + l.id, rec.colliders); if (l.loObj?.group) { const lo = l.loObj.group; this.app.afterFrames(2, () => { if (l.hiObj === rec) lo.visible = false; this.version++; }); } }
      else if (l.hiObj?.active) group.visible = false;
      return 2;
    });
  }
  disposeObj(rec) { if (rec.group) { this.group.remove(rec.group); this.disposeGroup(rec.group); } }
  disposeGroup(group) { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.userData.ground) o.material.dispose(); }); }

  /** Counts for the HUD / budget tool. */
  stats() {
    let hi = 0, lo = 0, tex = treeTextureBytes(), tris = 0;
    for (const c of this.chunks.values()) { if (c.hi?.active) { hi++; tris += c.hi.tris; } if (c.lo?.active) lo++; if (c.cover) tex += c.cover.userData.bytes; }
    return { hi, lo, total: this.chunks.size, loading: this.loading, textureBytes: tex, landmarks: this.landmarks.filter(l => l.hiObj?.active || l.loObj?.active).length };
  }
}
/** Rasterise a mesh's upward faces into a 2 m grid of top heights (int16 decimetres, -32768 = nothing there). ~32 KB per chunk. */
function roofGrid(desc, get) {
  const pos = get(desc.attrs.position), nor = get(desc.attrs.normal), s = desc.posScale, [ox, oy, oz] = desc.origin;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i], z = pos[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  x0 = ox + x0 * s; x1 = ox + x1 * s; z0 = oz + z0 * s; z1 = oz + z1 * s;
  const nx = Math.max(1, Math.ceil((x1 - x0) / 2) + 1), nz = Math.max(1, Math.ceil((z1 - z0) / 2) + 1), h = new Int16Array(nx * nz).fill(-32768);
  const put = (x, y, z) => { const o = Math.floor((z - z0) / 2) * nx + Math.floor((x - x0) / 2), v = Math.round(y * 10); if (v > h[o]) h[o] = v; };
  for (let t = 0; t < pos.length; t += 9) {
    if (nor[t + 1] < 25 && nor[t + 4] < 25 && nor[t + 7] < 25) continue;                   // walls: their top edge is covered by the roof
    const ax = ox + pos[t] * s, ay = oy + pos[t + 1] * s, az = oz + pos[t + 2] * s, bx = ox + pos[t + 3] * s, by = oy + pos[t + 4] * s, bz = oz + pos[t + 5] * s,
      cx = ox + pos[t + 6] * s, cy = oy + pos[t + 7] * s, cz = oz + pos[t + 8] * s;
    const n = Math.min(40, Math.max(1, Math.ceil(Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz)) / 1.4)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; put(ax * w + bx * u + cx * v, ay * w + by * u + cy * v, az * w + bz * u + cz * v); }
  }
  return { x0, z0, nx, nz, h };
}
/** Landmark files carry no collider list: take the foot of every tall wall in the model as solid segments [x1,z1,x2,z2] (doors included). */
function wallBases(meshes, get, heightAt) {
  const out = [], seen = new Set();
  for (const desc of meshes) {
    if (!desc.count) continue;
    const pos = get(desc.attrs.position), nor = get(desc.attrs.normal), s = desc.posScale, [ox, oy, oz] = desc.origin, P = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let t = 0; t < pos.length; t += 9) {
      if (Math.abs(nor[t + 1]) > 40 || Math.abs(nor[t + 4]) > 40 || Math.abs(nor[t + 7]) > 40) continue;          // walls only
      for (let i = 0; i < 9; i += 3) { P[i] = ox + pos[t + i] * s; P[i + 1] = oy + pos[t + i + 1] * s; P[i + 2] = oz + pos[t + i + 2] * s; }
      const g = heightAt((P[0] + P[3] + P[6]) / 3, (P[2] + P[5] + P[8]) / 3), low = [], high = [];
      for (let i = 0; i < 9; i += 3) (P[i + 1] < g + 1.0 ? low : P[i + 1] > g + 1.5 ? high : []).push(i);
      if (low.length !== 2 || high.length !== 1) continue;
      const a = low[0], b = low[1], x1 = P[a], z1 = P[a + 2], x2 = P[b], z2 = P[b + 2]; if (Math.hypot(x2 - x1, z2 - z1) < 0.55) continue;   // thin posts and column faces are not solid: a walker wedged between them (playtest 2, the Transit Shed)
      const ka = Math.round(x1 * 20) + ',' + Math.round(z1 * 20), kb = Math.round(x2 * 20) + ',' + Math.round(z2 * 20), k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      if (seen.has(k)) continue; seen.add(k); out.push(x1, z1, x2, z2);
    }
  }
  return out.length ? new Float32Array(out) : null;
}
/** Quaysides: `ground.warp` = [node, x, y, z, ...] moves drawn ground vertices (never the walking heights) onto the quay line, the bank
 *  nodes at the top and the water nodes at the foot, so the drop to the water is vertical. The skirt copies of border nodes follow. */
function warpGround(geo, w, n, drop) {
  const pos = geo.attributes.position.array, skirt = new Map(); let b = 0;
  for (let i = 0; i < n - 1; i++) skirt.set(i, b++); for (let j = 0; j < n - 1; j++) skirt.set(j * n + n - 1, b++);
  for (let i = n - 1; i > 0; i--) skirt.set((n - 1) * n + i, b++); for (let j = n - 1; j > 0; j--) skirt.set(j * n, b++);
  for (let k = 0; k + 3 < w.length; k += 4) { const v = w[k], x = w[k + 1], y = w[k + 2], z = w[k + 3]; pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    const s = skirt.get(v); if (s !== undefined) { const o = (n * n + s) * 3; pos[o] = x; pos[o + 1] = y - drop; pos[o + 2] = z; } }
  geo.attributes.position.needsUpdate = true;
}
/** Bridge decks: hi chunk json `decks` = [ax, az, ay, bx, bz, by, halfWidth, road 0/1] x count, straight pieces of deck with round ends.
 *  Returns the highest deck top over (x,z) (field 2) or its surface class 0 paving / 1 road (field 7); -Infinity / -1 when not on a deck. */
function deckAt(d, x, z, field, pad = 0) {   // pad: walking height reaches a little past the deck edge, so the slot between two side-by-side decks is not a hole
  let best = -Infinity, out = field === 2 ? -Infinity : -1;
  for (let i = 0; i + 7 < d.length; i += 8) {
    const ax = d[i], az = d[i + 1], dx = d[i + 3] - ax, dz = d[i + 4] - az, r = d[i + 6] + pad;
    if (x < Math.min(ax, ax + dx) - r || x > Math.max(ax, ax + dx) + r || z < Math.min(az, az + dz) - r || z > Math.max(az, az + dz) + r) continue;
    const l2 = dx * dx + dz * dz; let t = l2 > 1e-9 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t - x, pz = az + dz * t - z; if (px * px + pz * pz > r * r) continue;
    const y = d[i + 2] + (d[i + 5] - d[i + 2]) * t; if (y > best) { best = y; out = field === 2 ? y : d[i + 7]; }
  }
  return out;
}
function chunkDist(c, x, z) { const dx = Math.max(c.x - x, 0, x - c.x - CH), dz = Math.max(c.z - z, 0, z - c.z - CH); return Math.hypot(dx, dz); }
function bilinear(h, nx, nz, fx, fz) {
  fx = Math.min(Math.max(fx, 0), nx - 1.001); fz = Math.min(Math.max(fz, 0), nz - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * nx + i;
  return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + nx] * (1 - u) + h[o + nx + 1] * u) * v;
}
