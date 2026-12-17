// Chunk streaming. Loads manifest.json, keeps `lo` chunks for a large radius and `hi` chunks near the focus, swaps lo->hi
// only once the hi version is on screen (no holes), disposes what is far, and never does more than a little work per frame.
import * as THREE from 'three';
import { unpackChunk } from '../../shared/chunkfile.mjs';
import { inkMesh } from '../engine/ink.js';
import { groundGeometry, groundMaterial, loadCover, blankCover } from './ground.js';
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
  }
  async load() {
    const m = this.manifest = await (await fetch(this.base + 'manifest.json')).json();
    for (const c of m.chunks) this.chunks.set(c.k, { ...c, x: c.cx * CH, z: c.cz * CH, lo: null, hi: null, cover: null, coverState: 0, mats: [], want: 0 });
    for (const l of m.landmarks || []) this.landmarks.push({ ...l, loObj: null, hiObj: null, want: 0 });
    if (m.heights) {
      try { const b = await (await fetch(this.base + m.heights.file)).arrayBuffer(); this.coarse = { ...m.heights, h: new Float32Array(b) }; } catch (e) { console.warn('heights.bin failed', e); }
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
  heightAt(x, z) {
    const c = this.chunks.get(Math.floor(x / CH) + '_' + Math.floor(z / CH)), g = c && (c.hi?.ground || c.lo?.ground);
    if (g) return bilinear(g.h, g.n, g.n, (x - c.x) / g.step, (z - c.z) / g.step);
    const d = this.coarse; if (d) return bilinear(d.h, d.nx, d.nz, (x - d.x0) / d.step, (z - d.z0) / d.step);
    return 0;
  }
  collide(x, z, r = 0.35) { return this.colliders.collide(x, z, r); }
  move(x0, z0, x1, z1, r = 0.35) { return this.colliders.move(x0, z0, x1, z1, r); }
  /** Inside the built area and not inside/against a wall. (Water edges are baked as collider segments.) */
  isWalkable(x, z, r = 0.3) { return this.chunks.has(Math.floor(x / CH) + '_' + Math.floor(z / CH)) && !this.colliders.collide(x, z, r).hit; }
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
  async fetchBin(url) { const r = await fetch(this.base + url); if (!r.ok) throw new Error(url + ' HTTP ' + r.status); return unpackChunk(await r.arrayBuffer()); }

  async loadChunk(c, level) {
    const rec = c[level]; rec.state = 'loading';
    let file; try { file = await this.fetchBin(`chunks/${c.k}.${level}.bin`); } catch (e) { rec.state = 'failed'; this.failed.add(c.k); throw e; }
    const { json, get } = file, group = new THREE.Group(); group.name = c.k + '.' + level; let tris = 0;
    for (const d of json.meshes || []) { if (!d.count) continue; const m = inkMesh(d, get); tris += d.count / 3; group.add(m); }
    const gj = json.ground; let gmesh = null;
    if (gj) {
      const h = get(gj.heights).slice(); rec.ground = { h, n: gj.n, step: gj.step };
      const mat = groundMaterial(c.cover || blankCover(), c.cx, c.cz); c.mats.push(mat);
      gmesh = new THREE.Mesh(groundGeometry(c.cx, c.cz, gj.n, gj.step, h), mat); gmesh.matrixAutoUpdate = false; gmesh.userData.ground = true; group.add(gmesh);
    }
    if (level === 'hi') {
      const cols = json.colliders ? get(json.colliders)?.slice() : null, trees = json.trees ? get(json.trees)?.slice() : null;
      rec.colliders = cols;
      rec.data = { k: c.k, cx: c.cx, cz: c.cz, walk: json.walk || [], labels: json.labels || [], lamps: json.lamps || [], trees, landmarks: json.landmarks || [] };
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
    c[level] = null; this.version++;
  }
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
    for (const d of json.meshes || []) { if (!d.count) continue; group.add(inkMesh(d, get)); tris += d.count / 3; }   // world space, like chunk meshes
    rec.group = group; rec.tris = tris; rec.colliders = json.colliders ? get(json.colliders)?.slice() : null; rec.state = 'ready';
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
function chunkDist(c, x, z) { const dx = Math.max(c.x - x, 0, x - c.x - CH), dz = Math.max(c.z - z, 0, z - c.z - CH); return Math.hypot(dx, dz); }
function bilinear(h, nx, nz, fx, fz) {
  fx = Math.min(Math.max(fx, 0), nx - 1.001); fz = Math.min(Math.max(fz, 0), nz - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * nx + i;
  return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + nx] * (1 - u) + h[o + nx + 1] * u) * v;
}
