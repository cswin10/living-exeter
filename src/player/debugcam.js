// STAND-IN camera/controls (stage 3 replaces this with player/controls.js + camera.js).
// ?pos=x,z  eye 1.7 m above ground · drag to look · WASD/arrows to walk (with world collision) · ?view=city high over the city
// ?eye=x,y,z&look=x,y,z  exact camera for screenshots (y relative to the ground under that point).
import * as THREE from 'three';
const keys = new Set(), st = { yaw: 0, pitch: 0, x: 0, z: 0, mode: 'walk', fixed: false, city: { x: 0, z: 0, h: 520 } };
const v = new THREE.Vector3();

export function init(app) {
  const q = app.query, sp = app.world.spawn, num = (s) => s.split(',').map(Number);
  [st.x, st.z] = q.get('pos') ? num(q.get('pos')) : [sp.x, sp.z]; st.yaw = q.has('yaw') ? +q.get('yaw') : !q.get('pos') && sp.lookAt ? Math.atan2(-(sp.lookAt.x - sp.x), -(sp.lookAt.z - sp.z)) : (sp.heading || 0);
  st.mode = q.get('view') === 'city' ? 'city' : 'walk'; st.city.x = st.x; st.city.z = st.z; if (q.has('h')) st.city.h = +q.get('h');
  if (q.get('eye') && q.get('look')) { st.fixed = true; st.eye = num(q.get('eye')); st.look = num(q.get('look')); }
  const c = app.renderer.domElement; let drag = null;
  c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (st.mode === 'city') { const k = st.city.h / 600; st.city.x -= dx * k; st.city.z -= dy * k; }
    else { st.yaw -= dx * 0.005; st.pitch = Math.max(-1.3, Math.min(1.3, st.pitch - dy * 0.005)); } });
  c.addEventListener('pointerup', () => { drag = null; });
  c.addEventListener('wheel', (e) => { if (st.mode === 'city') st.city.h = Math.max(150, Math.min(1500, st.city.h * (1 + e.deltaY * 0.001))); }, { passive: true });
  addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'KeyV') { st.mode = st.mode === 'city' ? 'walk' : 'city'; st.city.x = st.x; st.city.z = st.z; } });
  addEventListener('keyup', (e) => keys.delete(e.code));
  app.player = st; place(app);
}
function place(app) {
  const cam = app.camera, w = app.world;
  if (st.fixed) {
    const [ex, ey, ez] = st.eye, [lx, ly, lz] = st.look; cam.position.set(ex, ey + w.heightAt(ex, ez), ez); cam.lookAt(lx, ly + w.heightAt(lx, lz), lz);
    app.focus.set(ex, 0, ez); app.viewHeight = Math.max(0, ey - 30);
    if (ey > 140) { // high shots: focus where the camera looks
      const t = (cam.position.y - w.heightAt(lx, lz)) / Math.max(0.05, -cam.getWorldDirection(v).y); app.focus.set(ex + v.x * t, 0, ez + v.z * t); app.viewHeight = ey; }
  } else if (st.mode === 'city') {
    const c = st.city, g = w.heightAt(c.x, c.z), back = c.h / Math.tan(55 * Math.PI / 180);
    cam.position.set(c.x, g + c.h, c.z + back); cam.lookAt(c.x, g, c.z);
    app.focus.set(c.x, g, c.z); app.viewHeight = c.h;
  } else {
    cam.position.set(st.x, w.heightAt(st.x, st.z) + 1.7, st.z); cam.rotation.set(st.pitch, st.yaw, 0, 'YXZ');
    app.focus.set(st.x, cam.position.y - 1.7, st.z); app.viewHeight = 0;
  }
}
export function update(dt, app) {
  if (!st.fixed && st.mode === 'walk') {
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    if (keys.has('ArrowLeft')) st.yaw += dt * 1.8; if (keys.has('ArrowRight')) st.yaw -= dt * 1.8;
    if (f || s) { const sp = (keys.has('ShiftLeft') ? 9 : 3.2) * dt, sn = Math.sin(st.yaw), cs = Math.cos(st.yaw);
      const p = app.world.move(st.x, st.z, st.x + (-sn * f + cs * s) * sp, st.z + (-cs * f - sn * s) * sp, 0.35); st.x = p.x; st.z = p.z; }
  }
  place(app);
}
