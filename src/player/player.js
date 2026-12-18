// The walker and the one continuous camera.  zoom 0 = eye level at the walker; pulling up swings the camera back and up behind the
// walker (third person) and on into a tilted view over the whole city. Everything is spring-smoothed; nothing pops.
//   walk (zoom < 0.35): move with collisions (world.move, sub-stepped), never into water / off the map / into unloaded chunks.
//   city (zoom >= 0.35): drag pans a focus point, tap puts the walker down, zooming in flies back to the walker.
// URL: ?pos=x,z  ?yaw=rad  ?view=city  ?zoom=0..1  ?h=metres (city height)  ?speed=N  ?eye=x,y,z&look=x,y,z (exact camera, no controls)
// Tests: window.__player  { state(), walkTo(x,z,{run}), sim(seconds,dt,input), input(obj|null), teleport(x,z), setZoom(z,instant), nav }
import * as THREE from 'three';
import { STYLE, sstep } from '../engine/style.js';
import { makeControls } from './controls.js';
import { makeNav } from './nav.js';

const EYE = 1.65, R = 0.35, WALK = 1.5, RUN = 4, STEP = 0.7, CITY_Z = 0.35, CITY_VIEW = 0.8, D0 = 3.48, DK = 6, NEAR_ARM = 14;
const distOf = (z) => D0 * (Math.exp(DK * z) - 1), zoomOf = (d) => Math.log(d / D0 + 1) / DK;      // 0 m .. ~1400 m, exponential
const pitchOf = (z) => (8 + 50 * sstep(0, 0.45, z)) * Math.PI / 180;                               // arm elevation: 8 deg .. 58 deg
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = (a) => ((a % 6.283185307) + 6.283185307) % 6.283185307;
const v3 = new THREE.Vector3();

const st = {                                     // = app.player (contract fields first)
  x: 0, y: 0, z: 0, heading: 0, speed: 0, mode: 'walk', stepCount: 0, surface: 'paving', zoom: 0,
  yaw: 0, pitch: 0, zoomT: 0, fixed: false, ready: false,
};
let app, world, nav, controls, cam;
const mv = { vx: 0, vz: 0, walked: 0, yS: 0, stuckT: 0, ax: 0, az: 0, checkT: 0, validate: true, auto: null, override: null, speedMul: 1 };
const rig = { cx: 0, cz: 0, cvx: 0, cvz: 0, cy: 0, cyV: 0, attached: true, zoomV: 0, d: 0, lift: 0, liftV: 0, near: 0.4,
  pan: { x: 0, z: 0, vx: 0, vz: 0, drag: false, lastT: 0 } };
let marker = null, button = null, fadeEl = null, hintEl = null;

function spring(o, key, vkey, target, omega, dt) {       // critically damped, exact for any dt
  const x = o[key] - target, v = o[vkey], e = Math.exp(-omega * dt), t = (v + omega * x) * dt;
  o[vkey] = (v - omega * t) * e; o[key] = target + (x + t) * e;
}

export function init(a) {
  app = a; world = app.world; cam = app.camera; nav = makeNav(world);
  const q = app.query, sp = world.spawn, num = (s) => s.split(',').map(Number);
  [st.x, st.z] = q.get('pos') ? num(q.get('pos')) : [sp.x, sp.z];
  if (!isFinite(st.x) || !isFinite(st.z)) { st.x = sp.x; st.z = sp.z; }
  st.yaw = q.has('yaw') ? +q.get('yaw') || 0 : !q.get('pos') && sp.lookAt ? Math.atan2(-(sp.lookAt.x - sp.x), -(sp.lookAt.z - sp.z)) : q.get('pos') ? 0 : -(sp.heading || 0);
  mv.speedMul = clamp(+q.get('speed') || 1, 0.1, 20);
  let z0 = q.get('view') === 'city' ? CITY_VIEW : 0;
  if (q.get('view') === 'city' && q.has('h')) z0 = zoomOf(Math.max(1, +q.get('h') || 300) / Math.sin(pitchOf(1)));
  if (q.has('zoom')) z0 = +q.get('zoom') || 0;
  st.zoom = st.zoomT = clamp(z0, 0, 1); st.mode = st.zoomT >= CITY_Z ? 'city' : 'walk';
  if (st.mode === 'city' && !q.has('yaw')) st.yaw = 0;
  if (q.get('eye') && q.get('look')) { st.fixed = true; st.eye = num(q.get('eye')); st.look = num(q.get('look')); }
  mv.yS = st.y = world.heightAt(st.x, st.z); mv.ax = st.x; mv.az = st.z;
  rig.cx = rig.pan.x = st.x; rig.cz = rig.pan.z = st.z; rig.cy = mv.yS; rig.d = distOf(st.zoom); rig.attached = st.mode === 'walk';

  st.teleport = teleport; st.setZoom = setZoom;
  app.player = st;
  if (!st.fixed) {
    controls = makeControls(app, { mode: () => st.mode, look, pan, panEnd, rotate: (d) => { st.yaw += d; }, zoomBy, zoomEnd: snapZoom, tap, toggleView });
    marker = makeMarker(); app.scene.add(marker);
    button = app.hud.addButton?.({ id: 'view', label: 'City view', title: 'Pull up over the city / walk (V)', onClick: toggleView });
    if (q.get('shot') !== '1') { fadeEl = overlay('background:#f4ecdc;opacity:0;transition:opacity .5s;z-index:3'); hintEl = makeHint(); }
    labelButton();
  }
  window.__player = { state, walkTo, sim, teleport, setZoom, nav, input: (o) => { mv.override = o; }, rig, mv };
  updateCamera(0);
}

// ------------------------------------------------------------------ intents (from controls.js)
function look(dx, dy) { st.yaw -= dx * 0.005; st.pitch = clamp(st.pitch - dy * 0.005, -1.25, 1.25); }
function zoomBy(dz) { st.zoomT = clamp(st.zoomT + dz, 0, 1); if (dz < 0 && st.zoomT < 0.012) st.zoomT = 0; }
function snapZoom() { if (st.zoomT < 0.035) st.zoomT = 0; }
function setZoom(z, instant = false) { st.zoomT = clamp(+z || 0, 0, 1); if (instant) { st.zoom = st.zoomT; rig.zoomV = 0; rig.d = distOf(st.zoom); } }
function toggleView() { st.zoomT = st.zoomT >= CITY_Z ? 0 : CITY_VIEW; }
function pan(dx, dy) {
  const p = rig.pan, h = Math.max(2, cam.position.y - rig.cy), dist = h / Math.max(0.2, -Math.sin(cam.rotation.x));
  const m = 2 * dist * Math.tan(cam.fov * Math.PI / 360) / innerHeight, sn = Math.sin(st.yaw), cs = Math.cos(st.yaw);
  const fx = dy * m / Math.max(0.35, -Math.sin(cam.rotation.x)), rx = -dx * m;                  // metres along the view's forward / right on the ground
  const wx = -sn * fx + cs * rx, wz = -cs * fx - sn * rx, now = performance.now(), dt = Math.max(0.008, (now - p.lastT) / 1000);
  p.x += wx; p.z += wz; p.drag = true;
  if (dt < 0.25) { const k = Math.min(1, dt * 12); p.vx += (wx / dt - p.vx) * k; p.vz += (wz / dt - p.vz) * k; } else p.vx = p.vz = 0;
  p.lastT = now; clampPan();
}
function panEnd() { const p = rig.pan; p.drag = false; if (performance.now() - p.lastT > 120) p.vx = p.vz = 0; }
function clampPan() { const b = nav.area(), p = rig.pan; p.x = clamp(p.x, b.x0, b.x1); p.z = clamp(p.z, b.z0, b.z1); }
function tap(px, py, dbl) {
  if (st.mode !== 'city') { if (dbl) st.zoomT = CITY_VIEW; return; }
  if (dbl) { st.zoomT = 0; return; }                                     // the first tap already put the walker here: walk
  const g = groundPoint(px, py); if (g) place(g.x, g.z);
}
/** Screen point -> ground point (ray marched against the terrain). */
function groundPoint(px, py) {
  v3.set(px / innerWidth * 2 - 1, -(py / innerHeight) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize();
  if (v3.y > -0.03) return null;
  let h = rig.cy, x = 0, z = 0;
  for (let i = 0; i < 5; i++) { const t = (h - cam.position.y) / v3.y; x = cam.position.x + v3.x * t; z = cam.position.z + v3.z * t; h = world.heightAt(x, z); }
  return { x, z };
}
/** Put the walker at the nearest sensible point to (x,z); the exact spot is checked again once the walls there are loaded. */
function place(x, z) {
  const p = world.collidersReady(x, z) ? (nav.findWalkable(x, z) || nav.findRough(x, z)) : nav.findRough(x, z);
  setPos(p.x, p.z); mv.validate = true;
}
function teleport(x, z) {
  if (!isFinite(x) || !isFinite(z)) return state();
  const b = nav.area(); setPos(clamp(x, b.x0 + 4, b.x1 - 4), clamp(z, b.z0 + 4, b.z1 - 4)); mv.validate = true;
  if (st.mode === 'walk') { rig.cx = st.x; rig.cz = st.z; rig.cvx = rig.cvz = 0; rig.cy = mv.yS; rig.attached = true; }
  return state();
}
function setPos(x, z) {
  st.x = x; st.z = z; mv.yS = st.y = world.heightAt(x, z); mv.vx = mv.vz = 0; mv.ax = x; mv.az = z; mv.stuckT = 0;
  if (rig.attached && st.mode === 'walk') { rig.cx = x; rig.cz = z; rig.cy = mv.yS; }
}

// ------------------------------------------------------------------ walking
function tryStep(nx, nz) {
  if (nx === st.x && nz === st.z) return false;
  const p = world.move(st.x, st.z, nx, nz, R);
  if (!isFinite(p.x) || !isFinite(p.z) || (Math.abs(p.x - st.x) < 1e-6 && Math.abs(p.z - st.z) < 1e-6)) return false;
  if (!nav.allowed(p.x, p.z)) return false;
  st.x = p.x; st.z = p.z; return true;
}
function stepWalk(dt, inp) {
  let tx = 0, tz = 0, want = 0;
  const A = mv.auto;
  if (A) {
    const dx = A.x - st.x, dz = A.z - st.z, d = Math.hypot(dx, dz), sp = (A.run ? RUN : WALK) * mv.speedMul;
    if (d < 0.35) finishAuto(true);
    else { const s = Math.min(sp, d / Math.max(dt, 0.016)); tx = dx / d * s; tz = dz / d * s; want = 1;
      if (A.face) { let da = Math.atan2(-dx, -dz) - st.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); st.yaw += clamp(da, -3 * dt, 3 * dt); }
      A.t += dt; if (d < A.best - 0.05) { A.best = d; A.t = 0; } else if (A.t > 3) finishAuto(false); }
  } else if (inp.fwd || inp.strafe) {
    const sn = Math.sin(st.yaw), cs = Math.cos(st.yaw), sp = (inp.run ? RUN : WALK) * mv.speedMul;
    tx = (-sn * inp.fwd + cs * inp.strafe) * sp; tz = (-cs * inp.fwd - sn * inp.strafe) * sp; want = Math.hypot(inp.fwd, inp.strafe);
  }
  const k = 1 - Math.exp(-dt / (want ? 0.12 : 0.08)); mv.vx += (tx - mv.vx) * k; mv.vz += (tz - mv.vz) * k;
  if (!want && Math.hypot(mv.vx, mv.vz) < 0.03) mv.vx = mv.vz = 0;
  if (!isFinite(st.x) || !isFinite(st.z)) { const s = world.spawn; setPos(s.x, s.z); mv.validate = true; }

  st.ready = world.collidersReady(st.x, st.z);
  const x0 = st.x, z0 = st.z;
  if (!st.ready) { mv.vx = mv.vz = 0; }                                   // walls around us are still loading: stand still
  else {
    if (mv.validate) validate();
    const len = Math.hypot(mv.vx, mv.vz) * dt;
    if (len > 1e-5) {
      const n = Math.min(80, Math.ceil(len / 0.3)), sx = mv.vx * dt / n, sz = mv.vz * dt / n;
      for (let i = 0; i < n; i++) if (!tryStep(st.x + sx, st.z + sz) && !tryStep(st.x + sx, st.z)) tryStep(st.x, st.z + sz);   // slide along edges of water / the map
    }
    // anti-stuck: pushing for 2 s without getting anywhere AND no way out in any direction -> gently put back on the nearest way
    if (want > 0.3) { mv.stuckT += dt; if (Math.hypot(st.x - mv.ax, st.z - mv.az) > 0.2) { mv.ax = st.x; mv.az = st.z; mv.stuckT = 0; }
      if (mv.stuckT > 2) { mv.stuckT = 0; if (trapped()) relocate(); } } else { mv.stuckT = 0; mv.ax = st.x; mv.az = st.z; }
    if ((mv.checkT -= dt) <= 0) { mv.checkT = 0.5;                         // something solid appeared on top of us (late chunk / landmark)
      if (!nav.inArea(st.x, st.z) || nav.waterBlocked(st.x, st.z) || world.colliders.penetrates(st.x, st.z, 0.12)) relocate(); }
  }
  const moved = Math.hypot(st.x - x0, st.z - z0);
  if (moved < 50) { mv.walked += moved; st.stepCount = Math.floor(mv.walked / STEP); }
  st.speed += ((dt > 0 ? Math.min(moved, 50) / dt : 0) - st.speed) * Math.min(1, dt * 10);
  if (st.speed < 0.01) st.speed = 0;
  const g = world.heightAt(st.x, st.z, st.y); spring(mv, 'yS', 'ySV', g, 16, dt); mv.yS = clamp(mv.yS, g - 0.12, g + 0.3); st.y = g;
  st.surface = world.surfaceAt(st.x, st.z); if (st.surface === 'water') st.surface = 'paving';      // on a bridge or quay edge
}
mv.ySV = 0;
function trapped() {
  for (let i = 0; i < 8; i++) { const a = i * 0.7854, p = world.move(st.x, st.z, st.x + Math.cos(a) * 1.6, st.z + Math.sin(a) * 1.6, R);
    if (Math.hypot(p.x - st.x, p.z - st.z) > 0.7 && nav.allowed(p.x, p.z)) return false; }
  return true;
}
function validate() {
  mv.validate = false; const p = nav.findWalkable(st.x, st.z);
  if (!p) { const s = world.spawn; if (Math.hypot(s.x - st.x, s.z - st.z) > 1) { fade(); setPos(s.x, s.z); mv.validate = true; } return; }
  if (p.moved > 0.01) { if (p.moved > 3 && st.mode === 'walk' && rig.attached) fade(); setPos(p.x, p.z); }
  else mv.yS = st.y = world.heightAt(st.x, st.z);          // the near chunk has arrived since the walker was put here: on a bridge, stand on its deck
}
function relocate() {
  const p = nav.findWalkable(st.x, st.z) || world.spawn;
  if (Math.hypot(p.x - st.x, p.z - st.z) < 0.01) return;
  if (st.mode === 'walk') fade(); setPos(p.x, p.z); if (p === world.spawn) mv.validate = true;
  if (mv.auto) finishAuto(false);
}
function fade() { if (!fadeEl) return; fadeEl.style.transition = 'none'; fadeEl.style.opacity = 0.9; void fadeEl.offsetWidth; fadeEl.style.transition = 'opacity .6s'; fadeEl.style.opacity = 0; }

// ------------------------------------------------------------------ frame
export function update(dt) {
  if (st.fixed) { placeFixed(); return; }
  const inp = mv.override ? { fwd: 0, strafe: 0, turn: 0, run: false, zoom: 0, ...mv.override } : controls.poll();
  if (inp.zoom) zoomBy(inp.zoom * dt * 0.45); else if (st.zoomT < 0.035 && st.zoomT > 0 && !inp.zoom) snapZoomSoon(dt);
  const mode = st.zoomT >= CITY_Z ? 'city' : 'walk';
  if (mode !== st.mode) { st.mode = mode; const p = rig.pan;
    if (mode === 'city') { p.x = rig.cx; p.z = rig.cz; p.vx = p.vz = 0; rig.attached = false; } labelButton(); }
  spring(st, 'zoom', 'zoomV_', st.zoomT, 4.2, dt); st.zoom = clamp(st.zoom, 0, 1); if (st.zoomT === 0 && st.zoom < 2e-4) st.zoom = 0;
  st.yaw -= inp.turn * 1.7 * dt;
  if (st.mode === 'walk') stepWalk(dt, inp);
  else {                                                                   // city: keys pan the view; the walker waits
    stepWalk(dt, { fwd: 0, strafe: 0 });
    if (inp.fwd || inp.strafe) { const s = (40 + rig.d * 0.6) * (inp.run ? 2.5 : 1) * dt, sn = Math.sin(st.yaw), cs = Math.cos(st.yaw);
      rig.pan.x += (-sn * inp.fwd + cs * inp.strafe) * s; rig.pan.z += (-cs * inp.fwd - sn * inp.strafe) * s; clampPan(); }
  }
  st.heading = wrap(-st.yaw);
  updateCamera(dt);
  if (hintEl && controls.used) { hintEl.style.opacity = 0; const h = hintEl; hintEl = null; setTimeout(() => h.remove(), 1200); }
}
st.zoomV_ = 0;
let snapT = 0;
function snapZoomSoon(dt) { snapT += dt; if (snapT > 0.4) { st.zoomT = 0; snapT = 0; } }

function updateCamera(dt) {
  const col = world.colliders, p = rig.pan;
  // -- the point the camera orbits: the walker, or the pan target over the city
  if (st.mode === 'city') {
    if (!p.drag && (p.vx || p.vz)) { p.x += p.vx * dt; p.z += p.vz * dt; const e = Math.exp(-4 * dt); p.vx *= e; p.vz *= e; if (Math.hypot(p.vx, p.vz) < 0.5) p.vx = p.vz = 0; clampPan(); }
    spring(rig, 'cx', 'cvx', p.x, 14, dt); spring(rig, 'cz', 'cvz', p.z, 14, dt);
  } else if (rig.attached) { rig.cx = st.x; rig.cz = st.z; }
  else { spring(rig, 'cx', 'cvx', st.x, 4.5, dt); spring(rig, 'cz', 'cvz', st.z, 4.5, dt);
    if (Math.hypot(rig.cx - st.x, rig.cz - st.z) < 0.03) { rig.attached = true; rig.cx = st.x; rig.cz = st.z; rig.cvx = rig.cvz = 0; } }
  const off = Math.hypot(rig.cx - st.x, rig.cz - st.z);
  if (rig.attached && st.mode === 'walk') { rig.cy = mv.yS; rig.cyV = 0; } else spring(rig, 'cy', 'cyV', world.heightAt(rig.cx, rig.cz), 8, dt);

  // -- the arm: length and elevation from zoom (never first-person while the view is still flying back to the walker)
  let dWant = distOf(st.zoom); if (st.mode === 'walk' && !rig.attached) dWant = Math.max(dWant, off * 0.6);
  const zE = zoomOf(dWant), pit = pitchOf(zE), cp = Math.cos(pit), sp = Math.sin(pit), bx = Math.sin(st.yaw), bz = Math.cos(st.yaw);
  const k0 = sstep(0.3, 2.5, rig.d), bob = Math.sin(mv.walked / STEP * 6.2832) * 0.028 * Math.min(1, st.speed / WALK) * (1 - k0);
  const eyeH = (EYE + (1.35 - EYE) * k0) * (1 - sstep(20, 120, rig.d));
  const Lx = rig.cx, Ly = rig.cy + eyeH + bob, Lz = rig.cz;
  let dT = dWant, liftT = 0;
  const nearArm = dWant < NEAR_ARM && world.collidersReady(Lx, Lz, 0);
  if (nearArm) {                                                            // close in: a spring arm that stops in front of walls it cannot see over
    if (dWant > 0.05) { const hx = dWant * cp + 0.6, t = col.raycast(Lx, Lz, Lx + bx * hx, Lz + bz * hx);
      if (t < 1) { const hit = t * hx, top = world.topAt(Lx + bx * (hit + 1.5), Lz + bz * (hit + 1.5), 1);
        if (!(Ly + hit * sp / cp > top + 1)) dT = Math.max(0, hit - 0.6) / cp; } }
  } else {                                                                  // further out: stay above the roofs under the camera
    const m = clamp(Math.ceil(Math.abs(dWant - rig.d) / 3), 1, 10);
    for (let i = 0; i <= m; i++) { const s = rig.d + (dWant - rig.d) * i / m, top = world.topAt(Lx + bx * s * cp, Lz + bz * s * cp, 2);
      if (top > -Infinity) liftT = Math.max(liftT, top + 2.5 - (Ly + s * sp)); }
  }
  let dNew = dT <= rig.d || dt === 0 ? dT : rig.d + (dT - rig.d) * (1 - Math.exp(-dt * 9));
  if (!nearArm && dNew > rig.d && dt > 0) { const top = world.topAt(Lx + bx * dNew * cp, Lz + bz * dNew * cp, 1); if (Ly + dNew * sp + rig.lift < top + 1.2) dNew = rig.d; }   // wait for the lift
  rig.d = dNew;
  if (dt === 0) rig.lift = liftT; else spring(rig, 'lift', 'liftV', liftT, liftT > rig.lift ? 8 : 1.6, dt);
  if (rig.lift < 0) { rig.lift = 0; rig.liftV = 0; }

  const k = sstep(0.3, 2.5, rig.d), hd = rig.d * cp, X = Lx + bx * hd, Z = Lz + bz * hd;
  let Y = Ly + rig.d * sp + rig.lift * k;
  if (rig.d > 0.3) Y = Math.max(Y, world.heightAt(X, Z) + 0.4 + 0.8 * k);
  const pitLook = Math.atan2(Y - Ly, Math.max(1e-3, hd));
  cam.position.set(X, Y, Z); cam.rotation.set(st.pitch * (1 - k) - pitLook * k * (0.6 + 0.4 * sstep(8, 70, rig.d)), st.yaw, 0, 'YXZ');      // close behind the walker, look past them down the street
  const near = clamp((Y - rig.cy) * 0.04, 0.25, 25); if (Math.abs(near - rig.near) > rig.near * 0.08) { rig.near = cam.near = near; cam.updateProjectionMatrix(); }
  app.focus.set(rig.cx, rig.cy, rig.cz); app.viewHeight = Math.max(0, Y - rig.cy - EYE);
  if (marker) {
    const dm = Math.hypot(X - st.x, Y - mv.yS, Z - st.z), s = Math.max(1, dm / 42), o = sstep(1.6, 4, rig.d);
    marker.visible = o > 0.01; marker.position.set(st.x, mv.yS, st.z); marker.scale.setScalar(s); marker.rotation.y = st.yaw; marker.updateMatrix(); marker.updateMatrixWorld(true);
    const far = rig.d > 30; for (const m of marker.userData.mats) { m.opacity = o * m.userData.o; if (m.depthTest === far) { m.depthTest = !far; m.needsUpdate = true; } }
  }
}
function placeFixed() {       // ?eye=x,y,z&look=x,y,z : exact camera for screenshots (y relative to the ground under each point)
  const w = world, [ex, ey, ez] = st.eye, [lx, ly, lz] = st.look; cam.position.set(ex, ey + w.heightAt(ex, ez), ez); cam.lookAt(lx, ly + w.heightAt(lx, lz), lz);
  app.focus.set(ex, 0, ez); app.viewHeight = Math.max(0, ey - 30);
  if (ey > 140) { const t = (cam.position.y - w.heightAt(lx, lz)) / Math.max(0.05, -cam.getWorldDirection(v3).y); app.focus.set(ex + v3.x * t, 0, ez + v3.z * t); app.viewHeight = ey; }
  st.x = ex; st.z = ez; st.y = w.heightAt(ex, ez);
}

// ------------------------------------------------------------------ small things on screen
function makeMarker() {       // the walker seen from above: a little ink figure on a warm ring (style colours only)
  const g = new THREE.Group(); g.matrixAutoUpdate = false; g.renderOrder = 950;
  const mat = (c, o) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace), transparent: true, opacity: o, fog: false, depthWrite: false }); m.userData.o = o; return m; };
  const ink = mat(STYLE.ink, 0.92), glow = mat(STYLE.glow, 0.95), paper = mat(STYLE.ground.paving, 0.9);
  const add = (geo, m, y, order) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.renderOrder = order; o.frustumCulled = false; g.add(o); return o; };
  add(new THREE.RingGeometry(0.62, 0.9, 28).rotateX(-Math.PI / 2), glow, 0.12, 950);
  add(new THREE.RingGeometry(0.9, 1.0, 28).rotateX(-Math.PI / 2), ink, 0.12, 951);
  add(new THREE.ConeGeometry(0.3, 1.25, 10), ink, 0.63, 952);
  add(new THREE.SphereGeometry(0.2, 10, 8), ink, 1.45, 953);
  add(new THREE.SphereGeometry(0.11, 8, 6), paper, 1.45, 954);
  g.userData.mats = [ink, glow, paper]; g.visible = false;
  return g;
}
function overlay(css) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;pointer-events:none;' + css; document.body.appendChild(d); return d; }
function makeHint() {
  const touch = matchMedia('(pointer: coarse)').matches, d = document.createElement('div');
  d.textContent = touch ? 'Left thumb walks · right thumb looks · pinch to pull up over the city' : 'W A S D to walk · drag to look · scroll to pull up over the city';
  d.style.cssText = 'position:fixed;left:50%;bottom:calc(' + (touch ? 104 : 52) + 'px + env(safe-area-inset-bottom));transform:translateX(-50%);max-width:84vw;text-align:center;pointer-events:none;z-index:4;' +
    'font:italic 14px Georgia,serif;color:#3a2c26;background:rgba(250,246,236,.82);border-radius:8px;padding:5px 12px;transition:opacity 1s';
  document.body.appendChild(d); setTimeout(() => { d.style.opacity = 0; }, 14000); return d;
}
function labelButton() { if (hintEl && st.mode === 'city') hintEl.style.opacity = 0;   // the walking hint is wrong over the city
  if (button) button.textContent = st.mode === 'city' ? 'Walk' : 'City view'; }

// ------------------------------------------------------------------ hooks for automated playtests
function state() {
  const g = world.heightAt(st.x, st.z, st.y);
  return { x: st.x, y: st.y, z: st.z, ground: g, heading: st.heading, speed: st.speed, mode: st.mode, zoom: st.zoom, zoomT: st.zoomT, surface: st.surface, stepCount: st.stepCount,
    ready: world.collidersReady(st.x, st.z), inWall: world.colliders.penetrates(st.x, st.z, 0.12), water: world.surfaceAt(st.x, st.z) === 'water' && !nav.onWay(st.x, st.z),
    inArea: nav.inArea(st.x, st.z), cam: cam.position.toArray(), camGround: world.heightAt(cam.position.x, cam.position.z), camTop: world.topAt(cam.position.x, cam.position.z, 0),
    focus: app.focus.toArray(), viewHeight: app.viewHeight, armD: rig.d, attached: rig.attached };
}
function finishAuto(arrived) { const A = mv.auto; mv.auto = null; A?.resolve({ x: st.x, z: st.z, arrived }); }
/** Walk in a straight line to (x,z) with normal collisions. Resolves {x,z,arrived} on arrival or after 3 s without progress. */
function walkTo(x, z, { run = false, face = true } = {}) {
  if (mv.auto) finishAuto(false);
  return new Promise((resolve) => { mv.auto = { x, z, run, face, resolve, t: 0, best: Infinity }; });
}
/** Run the walking simulation without rendering (fast, deterministic): `seconds` of time in steps of `dt` with a fixed input. */
function sim(seconds, dt = 0.05, inp = {}) {
  const i = { fwd: 0, strafe: 0, turn: 0, run: false, ...inp }; let bad = null;
  for (let t = 0; t < seconds; t += dt) { st.yaw -= i.turn * 1.7 * dt; stepWalk(dt, i);
    if (!bad && (world.colliders.penetrates(st.x, st.z, 0.12) || !isFinite(st.x + st.z + st.y) || !nav.inArea(st.x, st.z) || nav.waterBlocked(st.x, st.z))) bad = { x: st.x, z: st.z, t }; }
  return { ...state(), bad };
}
