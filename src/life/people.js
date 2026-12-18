// People: simple painted figures that walk the real street and path centre lines of the loaded chunks.
// Three draw calls for everyone (figures, ink outline, soft ground shadow); the walk cycle runs in the vertex shader.
// Nobody here is a real person and nothing is implied about any place: numbers follow a generic "town centre" daily rhythm.
import * as THREE from 'three';
import { COMMON_VERT, COMMON_FRAG, COMMON_UNIFORMS, U } from '../engine/glsl.js';

const MAX = 72, RADIUS = 115, FAR = 150;
const COATS = ['#6f7f8f', '#8a5a4c', '#3f4a5a', '#b9a27c', '#7d8a6a', '#a44a3f', '#d9c9a8', '#54606b', '#96705a', '#b7a9bd', '#2f3440', '#c98f4a', '#5f7f86'];
const LEGS = ['#2f3440', '#3b4658', '#4a4038', '#6b6f78', '#585246', '#27303f'];
const SKIN = ['#e9c9ac', '#d9ab86', '#b98862', '#8a5f44', '#f0d6bf'];
const HAIR = ['#2b2623', '#5a4030', '#8c8780', '#b99a62', '#3d3d45', '#7a3f2a'];
const FOOT = new Set(['footway', 'pedestrian', 'path', 'steps', 'cycleway', 'living_street', 'track', 'bridleway']);

let figures, outline, shadows, geo, people = [], lines = [], ends = new Map(), linesKey = '', lastScan = -9, filled = false;
let aP, aA, aC1, aC2, aC3;

/** 0..1 how busy a town centre is at this hour (generic rhythm, not measured data). */
export function busyness(env) {
  const h = env.hour ?? 12, k = [0.04, 0.03, 0.02, 0.02, 0.03, 0.06, 0.14, 0.34, 0.6, 0.7, 0.82, 0.92, 1, 1, 0.92, 0.86, 0.84, 0.86, 0.72, 0.56, 0.44, 0.34, 0.22, 0.1];
  const i = Math.floor(h) % 24, f = h - Math.floor(h); let b = k[i] * (1 - f) + k[(i + 1) % 24] * f;
  if (env.weekday === 6) b *= 1.12; if (env.weekday === 0) b *= (h < 10 ? 0.5 : 0.8);
  b *= 1 - 0.55 * Math.min(1, (env.rain || 0) * 1.4) - 0.3 * (env.snow || 0);
  return Math.max(0.02, Math.min(1.15, b));
}

// ---------------------------------------------------------------- geometry: one little figure, ~90 triangles
function part(g, id, role, pivotY) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = id; a[i * 3 + 1] = role; a[i * 3 + 2] = pivotY; }
  g.setAttribute('aPart', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g;
}
function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'aPart']) {
    const n = list.reduce((s, g) => s + g.attributes[name].array.length, 0), a = new Float32Array(n); let o = 0;
    for (const g of list) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(a, 3));
  }
  return out;
}
function figureGeometry() {
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), L = [];
  // parts: 0 torso, 1 head, 2/3 legs, 4/5 arms, 6 umbrella.  roles: 0 coat, 1 legs, 2 skin, 3 hair
  const torso = new THREE.CylinderGeometry(0.15, 0.2, 0.66, 6, 1).scale(1.12, 1, 0.78).translate(0, 1.1, 0); L.push(part(torso, 0, 0, 0));
  L.push(part(new THREE.CylinderGeometry(0.105, 0.095, 0.2, 6, 1).translate(0, 1.56, 0.005), 1, 2, 0));
  L.push(part(new THREE.CylinderGeometry(0.075, 0.115, 0.09, 6, 1).translate(0, 1.69, -0.012), 1, 3, 0));
  for (const s of [-1, 1]) {
    L.push(part(box(0.125, 0.84, 0.15, s * 0.085, 0.42, 0), s < 0 ? 2 : 3, 1, 0.84));
    L.push(part(box(0.085, 0.56, 0.1, s * 0.235, 1.1, 0), s < 0 ? 4 : 5, 0, 1.36));
    L.push(part(box(0.075, 0.09, 0.09, s * 0.235, 0.79, 0), s < 0 ? 4 : 5, 2, 1.36));
  }
  L.push(part(new THREE.ConeGeometry(0.56, 0.2, 8, 1).translate(0.1, 2.02, 0.05), 6, 0, 0));
  L.push(part(box(0.02, 0.62, 0.02, 0.1, 1.66, 0.05), 6, 1, 0));
  return merge(L);
}

const VERT = /* glsl */`
attribute vec3 aPart; attribute vec4 aP, aA; attribute vec3 aC1, aC2, aC3;
uniform float uRain, uGrow;
varying vec3 vCol; varying vec3 vN;
${COMMON_VERT}
void main() {
  vec3 p = position, n = normal; float id = aPart.x, s = sin(aA.x), amp = aA.y;
  float ang = 0.0;
  if (id > 1.5 && id < 3.5) ang = (id < 2.5 ? 1.0 : -1.0) * s * 0.52 * amp;
  else if (id > 3.5 && id < 5.5) ang = (id < 4.5 ? -1.0 : 1.0) * s * 0.36 * amp;
  if (ang != 0.0) { float c = cos(ang), k = sin(ang); p.y -= aPart.z; p.yz = vec2(p.y * c - p.z * k, p.y * k + p.z * c); n.yz = vec2(n.y * c - n.z * k, n.y * k + n.z * c); p.y += aPart.z; }
  if (id > 5.5) p *= step(0.5, fract(aA.w * 7.31)) * step(0.14, uRain);      // umbrellas: about half the people, only in rain
  p.y += abs(cos(aA.x)) * 0.028 * amp; p.z += (p.y - 0.84) * 0.035 * amp;     // bob and a slight forward lean
  p.x += sin(aA.x) * 0.012 * amp * step(0.9, p.y);
  p += n * uGrow;
  p *= aA.z; float h = aP.w; vec2 f = vec2(sin(h), -cos(h)), r = vec2(-cos(h), -sin(h));
  vec3 wp = vec3(r * p.x + f * p.z, p.y).xzy + aP.xyz; vec3 wn = vec3(r * n.x + f * n.z, n.y).xzy;
  float role = aPart.y; float sk = fract(aA.w * 3.17), hr = fract(aA.w * 5.71);
  vCol = role < 0.5 ? aC1 : role < 1.5 ? aC2 : role < 2.5 ? aC3 : mix(vec3(0.17, 0.15, 0.14), vec3(0.62, 0.52, 0.36), hr * hr);
  vN = wn; worldOut(wp, wn);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const FRAG = /* glsl */`
${COMMON_FRAG}
varying vec3 vCol; varying vec3 vN; uniform float uFlat;
void main() {
  vec3 n = normalize(vN); float lit = smoothstep(-0.1, 0.35, dot(n, uSunDir)) * 0.8 + 0.1 * n.y;
  vec3 c = vCol * mix(uShadeCol, uSunCol, clamp(lit, 0.0, 1.0));
  c = mix(c, uInk, uFlat);
  gl_FragColor = vec4(finish(c), 1.0);
}`;

export function init(app) {
  geo = new THREE.InstancedBufferGeometry(); const base = figureGeometry();
  for (const k of ['position', 'normal', 'aPart']) geo.setAttribute(k, base.attributes[k]);
  aP = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); aA = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  aC1 = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); aC2 = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); aC3 = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  for (const a of [aP, aA]) a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aP', aP); geo.setAttribute('aA', aA); geo.setAttribute('aC1', aC1); geo.setAttribute('aC2', aC2); geo.setAttribute('aC3', aC3); geo.instanceCount = 0;
  const mk = (grow, flat, side) => new THREE.ShaderMaterial({ name: 'people', vertexShader: VERT, fragmentShader: FRAG, side,
    uniforms: { ...COMMON_UNIFORMS, uRain: U.uRain, uGrow: { value: grow }, uFlat: { value: flat } } });
  figures = new THREE.Mesh(geo, mk(0, 0, THREE.FrontSide)); outline = new THREE.Mesh(geo, mk(0.022, 1, THREE.BackSide));
  // soft contact shadow so figures sit on the ground even where the sun shadow map is off
  const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.CircleGeometry(0.42, 10).rotateX(-Math.PI / 2).attributes.position);
  sg.setIndex(new THREE.CircleGeometry(0.42, 10).index); sg.setAttribute('aP', aP); sg.setAttribute('aA', aA); sg.instanceCount = 0;
  shadows = new THREE.Mesh(sg, new THREE.ShaderMaterial({ name: 'people-shadow', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uInk: U.uInk, uNight: U.uNight },
    vertexShader: `attribute vec4 aP, aA; varying float vR; void main(){ vR = length(position.xz) / 0.42; vec3 p = position * aA.z * vec3(1.0, 1.0, 0.8) + aP.xyz + vec3(0.0, 0.03, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 uInk; uniform float uNight; varying float vR; void main(){ gl_FragColor = vec4(uInk, (1.0 - smoothstep(0.35, 1.0, vR)) * mix(0.3, 0.16, uNight)); }` }));
  for (const m of [figures, outline, shadows]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.name = 'people'; app.scene.add(m); }
  shadows.renderOrder = 5;
}

// ---------------------------------------------------------------- walk network from the loaded hi chunks
function scan(app) {
  const data = app.world?.hiData?.() || [], key = data.map(d => d.cx + '_' + d.cz).sort().join(',');
  if (key === linesKey) return; linesKey = key; lines = []; ends = new Map();
  for (const d of data) for (const w of d.walk || []) {
    const p = w.pts, n = p.length / 2; if (n < 2) continue;
    const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
    const len = cum[n - 1]; if (len < 1) continue;
    const foot = FOOT.has(w.kind), l = { p, cum, len, n, w: w.w || 3, foot, steps: w.kind === 'steps', weight: len * (w.kind === 'pedestrian' ? 3 : foot ? 1.4 : w.kind === 'service' ? 0.35 : 1) };
    lines.push(l);
    for (const e of [0, 1]) { const i = e ? n - 1 : 0, k = Math.round(p[i * 2] / 3) + ',' + Math.round(p[i * 2 + 1] / 3); (ends.get(k) || ends.set(k, []).get(k)).push({ l, e }); }
  }
  for (const q of people) if (q.alive && !lines.includes(q.l)) q.orphan = true;    // keep walking the stored line until out of range
}
function at(l, d, out) {
  let i = 1; while (i < l.n - 1 && l.cum[i] < d) i++;
  const a = (i - 1) * 2, seg = l.cum[i] - l.cum[i - 1] || 1, t = Math.min(1, Math.max(0, (d - l.cum[i - 1]) / seg));
  const dx = l.p[a + 2] - l.p[a], dz = l.p[a + 3] - l.p[a + 1], il = 1 / (Math.hypot(dx, dz) || 1);
  out.x = l.p[a] + dx * t; out.z = l.p[a + 1] + dz * t; out.dx = dx * il; out.dz = dz * il; return out;
}
const T = {}, rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
function spawn(i, app, fx, fz, anywhere) {
  let total = 0; const near = [];
  for (const l of lines) { const m = at(l, l.len / 2, T), d = Math.hypot(m.x - fx, m.z - fz); if (d < RADIUS) { near.push(l); total += l.weight; } }
  if (!near.length) return false;
  for (let tries = 0; tries < 6; tries++) {
    let r = Math.random() * total, l = near[0]; for (const c of near) { r -= c.weight; if (r <= 0) { l = c; break; } }
    const d = Math.random() * l.len; at(l, d, T); const dist = Math.hypot(T.x - fx, T.z - fz);
    if (dist > RADIUS || (!anywhere && dist < 42)) continue;
    const q = people[i] || (people[i] = {}), seed = Math.random(), idle = Math.random() < 0.1 && !l.steps;
    Object.assign(q, { alive: true, orphan: false, l, d, dir: Math.random() < 0.5 ? 1 : -1, seed, phase: Math.random() * 6.28, scale: rnd(0.9, 1.08) * (Math.random() < 0.07 ? 0.7 : 1),
      speed: idle ? 0 : rnd(1.05, 1.55), idle, amp: idle ? 0 : 1, heading: Math.random() * 6.28, x: T.x, z: T.z, y: undefined, grow: anywhere ? 1 : 0 });
    const half = l.w / 2; q.off = l.foot ? rnd(-1, 1) * Math.max(0, half - 0.45) : (Math.random() < 0.5 ? -1 : 1) * (half + rnd(0.5, 1.2));
    if (idle) q.off = l.foot ? (Math.random() < 0.5 ? -1 : 1) * Math.max(0.2, half - 0.5) : q.off;
    const c1 = new THREE.Color(pick(COATS)), c2 = new THREE.Color(pick(LEGS)), c3 = new THREE.Color(pick(SKIN));
    c1.offsetHSL(rnd(-0.02, 0.02), rnd(-0.05, 0.05), rnd(-0.05, 0.05));
    for (const [a, c] of [[aC1, c1], [aC2, c2], [aC3, c3]]) { c.convertLinearToSRGB(); a.setXYZ(i, c.r, c.g, c.b); a.needsUpdate = true; }   // the painters work in display space
    return true;
  }
  return false;
}
function turn(q) {     // reached an end of the line: carry on along a connected line, or turn round
  const i = q.dir > 0 ? q.l.n - 1 : 0, x = q.l.p[i * 2], z = q.l.p[i * 2 + 1], gx = Math.round(x / 3), gz = Math.round(z / 3), opts = [];
  if (!q.orphan) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const c of ends.get((gx + a) + ',' + (gz + b)) || []) {
    if (c.l === q.l) continue; const j = c.e ? c.l.n - 1 : 0; if (Math.hypot(c.l.p[j * 2] - x, c.l.p[j * 2 + 1] - z) < 2.5) opts.push(c);
  }
  if (opts.length && Math.random() < 0.9) {
    const c = pick(opts), side = Math.sign(q.off) || 1, half = c.l.w / 2;
    q.l = c.l; q.dir = c.e ? -1 : 1; q.d = c.e ? c.l.len : 0;
    q.offTarget = c.l.foot ? Math.max(-1, Math.min(1, q.off / 2)) * Math.max(0, half - 0.45) : side * (half + rnd(0.5, 1.2));
  } else { q.dir = -q.dir; q.d = Math.max(0, Math.min(q.l.len, q.d)); }
}

export function update(dt, app) {
  if (!figures) return;
  const w = app.world, env = app.env || {}, pl = app.player || {}, t = app.time || 0;
  const fx = pl.x ?? w?.focus?.x ?? 0, fz = pl.z ?? w?.focus?.z ?? 0;
  const high = (app.viewHeight || 0) > 220; figures.visible = outline.visible = shadows.visible = !high;
  if (t - lastScan > 1.5) { lastScan = t; scan(app); }
  const label = app.quality?.label || '', tier = label.includes('low') ? 0.36 : label.includes('medium') ? 0.66 : 1;
  outline.visible = outline.visible && !label.includes('low');
  const busy = app.busyness = busyness(env), want = lines.length ? Math.max(2, Math.round(MAX * tier * busy)) : 0;
  let alive = 0; for (const q of people) if (q?.alive) alive++;
  // top up (a few per frame); the first fill may place people anywhere, later arrivals appear away from the viewer
  if (lines.length && alive < want) { for (let k = 0; k < (filled ? 1 : 12) && alive < want; k++) { let i = 0; while (i < MAX && people[i]?.alive) i++; if (i >= MAX || !spawn(i, app, fx, fz, !filled)) break; alive++; } if (alive >= want * 0.9) filled = true; }
  let top = 0, over = alive - want;
  for (let i = 0; i < MAX; i++) {
    const q = people[i]; if (!q?.alive) { aA.array[i * 4 + 2] = 0; continue; }
    const dist = Math.hypot(q.x - fx, q.z - fz);
    if (dist > FAR || (over > 0 && dist > 60 && Math.random() < dt * 0.5)) { q.alive = false; over--; aA.array[i * 4 + 2] = 0; continue; }
    if (!q.idle) {
      const sp = q.speed * (q.l.steps ? 0.6 : 1) * (1 + 0.25 * Math.min(1, env.rain || 0));
      q.d += q.dir * sp * dt; q.phase += sp * dt * 3.5;
      if (q.d > q.l.len || q.d < 0) turn(q);
      if (q.offTarget !== undefined) { q.off += (q.offTarget - q.off) * Math.min(1, dt * 0.8); if (Math.abs(q.offTarget - q.off) < 0.02) q.offTarget = undefined; }
    }
    at(q.l, q.d, T);
    let x = T.x - T.dz * q.off * q.dir, z = T.z + T.dx * q.off * q.dir;
    if (w?.collide) { const c = w.collide(x, z, 0.3); x = c.x; z = c.z; }
    // keep a polite gap from the player
    if (pl.mode === 'walk') { const dx = x - pl.x, dz = z - pl.z, dd = Math.hypot(dx, dz); if (dd < 0.7 && dd > 1e-3) { x += dx / dd * (0.7 - dd); z += dz / dd * (0.7 - dd); } }
    { const cp = app.camera?.position; if (cp && pl.mode === 'walk') { const dx = x - cp.x, dz = z - cp.z, dd = Math.hypot(dx, dz); if (dd < 1.2 && dd > 1e-3) { x += dx / dd * (1.2 - dd); z += dz / dd * (1.2 - dd); } } }   // and step round the camera, not through it
    q.x += (x - q.x) * Math.min(1, dt * 6); q.z += (z - q.z) * Math.min(1, dt * 6); q.y = w ? w.heightAt(q.x, q.z, q.y) : 0;
    const want_h = q.idle ? q.heading : Math.atan2(T.dx * q.dir, -T.dz * q.dir); let dh = want_h - q.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); q.heading += dh * Math.min(1, dt * 5);
    q.grow = Math.min(1, q.grow + dt * 1.5);
    const o = i * 4; aP.array[o] = q.x; aP.array[o + 1] = q.y; aP.array[o + 2] = q.z; aP.array[o + 3] = q.heading;
    aA.array[o] = q.phase; aA.array[o + 1] = q.amp; aA.array[o + 2] = q.scale * q.grow; aA.array[o + 3] = q.seed; top = i + 1;
  }
  aP.needsUpdate = aA.needsUpdate = true; geo.instanceCount = top; shadows.geometry.instanceCount = top;
  app.peopleCount = alive;
}
