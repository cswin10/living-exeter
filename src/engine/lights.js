// Turns `app.env` (time, sun, weather) into the shared shader uniforms: warm sun, cool shade, sky, fog, lit windows,
// and one directional shadow map that follows the focus and is only redrawn when something actually changed.
import * as THREE from 'three';
import { U } from './glsl.js';
import { STYLE, mix3, sstep } from './style.js';
import { inkMaterial, inkDepthMaterial } from './ink.js';
import { treeDepthMaterial, treeMaterial, updateTrees } from '../world/trees.js';

const D2R = Math.PI / 180, MOON = new THREE.Vector3(0.45, 0.62, 0.64).normalize();
const KEYS = [[-10, 'night'], [-3, 'dusk'], [6, 'golden'], [24, 'day']];
function keyed(table, el) {
  if (el <= KEYS[0][0]) return table[KEYS[0][1]]; const last = KEYS[KEYS.length - 1]; if (el >= last[0]) return table[last[1]];
  for (let i = 0; i < KEYS.length - 1; i++) if (el < KEYS[i + 1][0]) { const t = sstep(KEYS[i][0], KEYS[i + 1][0], el), a = table[KEYS[i][1]], b = table[KEYS[i + 1][1]];
    return Object.fromEntries(Object.keys(a).map(k => [k, mix3(a[k], b[k], t)])); }
}
const S = { rt: null, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1800), size: 0, centre: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3(), range: 0, version: -1, last: 0, materials: [] };
const lightDir = new THREE.Vector3(), tmp = new THREE.Vector3(), m4 = new THREE.Matrix4();

export function init(app) { S.materials = [inkMaterial()]; }

export function update(dt, app) {
  const env = app.env, el = Math.asin(Math.max(-1, Math.min(1, env.sunDir.y))) / D2R;
  const day = sstep(-6, 8, el), cloud = env.cloud * day, gloom = Math.max(env.rain, env.fog * 0.6) * day;
  let L = keyed(STYLE.light, el), K = keyed(STYLE.sky, el);
  const oc = Math.min(1, cloud * 0.85 + gloom * 0.4);
  L = { sun: mix3(L.sun, STYLE.light.overcast.sun, oc), shade: mix3(L.shade, STYLE.light.overcast.shade, oc * 0.8) };
  K = Object.fromEntries(Object.keys(K).map(k => [k, mix3(K[k], STYLE.sky.overcast[k], Math.min(1, sstep(0.45, 1, env.cloud) * day * 0.9 + gloom * 0.5))]));
  // direct light: the sun (elevation clamped so shadows never run to infinity), afterglow through dusk, then the moon
  const kSun = sstep(-5, 1, el), kMoon = sstep(-6, -11, el), useSun = el > -5.5, contrast = Math.max(kSun, kMoon) * (1 - 0.1 * gloom);
  if (useSun) { const minEl = 11 * D2R, h = Math.hypot(env.sunDir.x, env.sunDir.z) || 1, e = Math.max(Math.asin(Math.max(-1, env.sunDir.y)), minEl);
    lightDir.set(env.sunDir.x / h * Math.cos(e), Math.sin(e), env.sunDir.z / h * Math.cos(e)); }
  else if (env.moonDir && env.moonDir.y > 0.05) { const m = env.moonDir, h = Math.hypot(m.x, m.z) || 1, e = Math.max(Math.asin(m.y), 24 * D2R); lightDir.set(m.x / h * Math.cos(e), Math.sin(e), m.z / h * Math.cos(e)); }
  else lightDir.copy(MOON);
  U.uSunDir.value.copy(lightDir);
  const dim = 1 - 0.1 * env.rain * day;
  U.uSunCol.value.fromArray(mix3(L.shade, L.sun, contrast)).multiplyScalar(dim); U.uShadeCol.value.fromArray(L.shade).multiplyScalar(dim);
  U.uSkyTint.value.fromArray(mix3(K.horizon, K.top, 0.55));
  U.uInk.value.fromArray(mix3(STYLE.ink, STYLE.inkNight, env.night));
  U.uNight.value = env.night; U.uWet.value = env.wet; U.uTime.value = app.time;
  // lit windows: darker => more; late => fewer
  const hr = env.hour, dark = sstep(7, -5, el);
  const awake = hr >= 16 && hr < 22.5 ? 0.6 : hr >= 22.5 ? 0.6 - (hr - 22.5) / 1.5 * 0.42 : hr < 5 ? 0.07 : hr < 8 ? 0.07 + (hr - 5) / 3 * 0.38 : 0.4;
  U.uLit.value = Math.max(dark * awake, gloom * 0.14);
  U.uShopLit.value = Math.max(dark * (hr >= 7 && hr < 20 ? 1 : 0.3), gloom * 0.5);
  // fog follows the horizon colour; lifts with the camera so the city view stays clear
  const lift = Math.max(0, app.viewHeight || 0), fogK = env.fog;
  U.uFogCol.value.fromArray(mix3(K.horizon, K.top, 0.12));
  U.uFog.value.set(THREE.MathUtils.lerp(STYLE.fog.near, 8, fogK) + lift * 1.1, THREE.MathUtils.lerp(STYLE.fog.far * (1 - 0.35 * env.rain), 190, fogK) + lift * 2.6);
  // sky
  const su = app.sky.material.uniforms;
  for (const k of ['top', 'horizon', 'glow', 'cloud', 'cloudShade']) su[k].value.fromArray(K[k]);
  su.sun.value.copy(env.sunDir); su.moon.value.copy(env.moonDir || MOON); su.cover.value = 0.02 + env.cloud * 0.86; su.soft.value = 0.10 + env.cloud * 0.12;
  const w = env.wind || { speed: 2, dir: 0 }; su.drift.value.x += Math.sin(w.dir) * w.speed * dt * 0.002; su.drift.value.y -= Math.cos(w.dir) * w.speed * dt * 0.002;
  app.sky.position.copy(app.camera.position); app.sky.scale.setScalar(app.camera.far * 0.9); app.sky.updateMatrix(); app.sky.updateMatrixWorld(true);
  updateTrees(env);
  shadows(app, contrast * (1 - 0.8 * cloud) * (1 - 0.5 * gloom) * (useSun ? 1 : 0.75));
}

function setDefines(shadow, low) {
  for (const m of [inkMaterial(), treeMaterial(), ...S.groundMats()]) for (const [k, on] of [['USE_SHADOW', shadow], ['LOW_DETAIL', low]]) {
    if (!!m.defines[k] !== on) { if (on) m.defines[k] = 1; else delete m.defines[k]; m.needsUpdate = true; } }
}
function shadows(app, strength) {
  const size = app.quality.settings.shadow, on = size > 0 && strength > 0.02;
  S.groundMats = () => { const a = app.world.apronMat ? [app.world.apronMat] : []; for (const c of app.world.chunks.values()) a.push(...c.mats); return a; };
  setDefines(size > 0, !!app.quality.settings.lowDetail);
  U.uShadow.value = on ? Math.min(1, strength) : 0;
  if (!on) { if (size === 0 && S.rt) { S.rt.dispose(); S.rt.depthTexture.dispose(); S.rt = null; U.uShadowMap.value = null; S.size = 0; } return; }
  if (S.size !== size) {
    S.rt?.dispose(); S.rt?.depthTexture.dispose();
    const dt = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter;
    S.rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: dt, format: THREE.RedFormat, type: THREE.UnsignedByteType, generateMipmaps: false, stencilBuffer: false });
    S.size = size; S.version = -1; U.uShadowMap.value = dt; U.uShadowTexel.value = 1 / size;
  }
  const city = (app.viewHeight || 0) > 140, range = city ? Math.min(900, Math.max(320, app.viewHeight * 1.15)) : app.quality.settings.shadowRange;
  const now = performance.now(), f = app.focus;
  const moved = Math.hypot(f.x - S.centre.x, f.z - S.centre.z) > range * 0.22, turned = S.dir.dot(lightDir) < 0.99997, changed = S.version !== app.world.version && now - S.last > 150;
  if (!(moved || turned || changed || range !== S.range)) return;
  S.range = range; S.dir.copy(lightDir); S.version = app.world.version; S.last = now;
  const cam = S.cam; cam.left = -range; cam.right = range; cam.top = range; cam.bottom = -range; cam.near = 1; cam.far = 1800; cam.updateProjectionMatrix();
  // snap the centre to whole texels in light space so the map does not swim as the focus moves
  cam.position.set(0, 0, 0); cam.up.set(0, 1, 0); cam.lookAt(tmp.copy(lightDir).negate()); cam.updateMatrixWorld(true);
  const texel = 2 * range / size * 4, c = tmp.set(f.x, app.world.heightAt(f.x, f.z), f.z).applyMatrix4(m4.copy(cam.matrixWorld).invert());
  c.x = Math.round(c.x / texel) * texel; c.y = Math.round(c.y / texel) * texel; c.applyMatrix4(cam.matrixWorld);
  S.centre.copy(c); cam.position.copy(c).addScaledVector(lightDir, 900); cam.updateMatrixWorld(true); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  U.uShadowMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5 - 0.00012, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  const r = app.renderer, scene = app.scene, prevRT = r.getRenderTarget(), prevAuto = r.autoClear;
  const c0 = r.info.render.calls, t0 = r.info.render.triangles;
  r.setRenderTarget(S.rt); r.autoClear = false; r.clear(true, true, false);
  scene.overrideMaterial = inkDepthMaterial(); cam.layers.set(1); r.render(scene, cam);
  scene.overrideMaterial = treeDepthMaterial(); cam.layers.set(2); r.render(scene, cam);
  scene.overrideMaterial = null; r.setRenderTarget(prevRT); r.autoClear = prevAuto;
  app.shadowDraws = (app.shadowDraws || 0) + 1; app.shadowCost = { calls: r.info.render.calls - c0, triangles: r.info.render.triangles - t0 };
}
export const shadowBytes = () => S.rt ? S.size * S.size * 5 : 0;
