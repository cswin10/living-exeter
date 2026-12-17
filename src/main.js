// Art-direction preview. ?style=a|b|c  &time=day|dusk
import * as THREE from 'three';
import { STYLES } from './styles.js';
import { makeSky, sunDir } from './sky.js';
import { buildWorld } from './preview/world.js';

const q = new URLSearchParams(location.search);
const style = STYLES[q.get('style') || 'a'], T = style.times[q.get('time') || 'day'];
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = style.toneMapping; renderer.toneMappingExposure = style.exposure;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(T.fog[0], T.fog[1], T.fog[2]);
const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 4000);

const sky = makeSky(); sky.scale.setScalar(3000); scene.add(sky);
const sd = sunDir(...T.sun), u = sky.material.uniforms;
u.top.value.set(T.top); u.horizon.value.set(T.horizon); u.glow.value.set(T.glow); u.cloud.value.set(T.cloud); u.cloudShade.value.set(T.cloudShade);
u.sun.value.copy(sd); u.cover.value = T.cover; u.soft.value = T.soft;

const hemi = new THREE.HemisphereLight(T.skyCol, T.groundCol, T.hemiI); scene.add(hemi);
const sun = new THREE.DirectionalLight(T.sunCol, T.sunI);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.25;
const sc = sun.shadow.camera; sc.left = -150; sc.right = 150; sc.top = 150; sc.bottom = -150; sc.near = 10; sc.far = 900;
scene.add(sun, sun.target);

const data = await (await fetch('/data/preview.json')).json();
const world = buildWorld(data, style, renderer); scene.add(world);
world.userData.windows.emissiveIntensity = T.lit; world.userData.glass.emissiveIntensity = T.lit * 0.45;

const g = world.userData.ground;
const eye = new THREE.Vector3(...(q.get('eye') || '-99,2.2,-40').split(',').map(Number)); eye.y += g(eye.x, eye.z);
const look = new THREE.Vector3(...(q.get('look') || '-22,17.5,1').split(',').map(Number)); look.y += g(0, 0);
camera.position.copy(eye); camera.lookAt(look);
sun.target.position.set(-30, g(0, 0), 0); sun.position.copy(sun.target.position).addScaledVector(sd, 400);

if (style.paper) { // paper grain + soft vignette, multiplied over the frame
  const p = document.getElementById('paper'); p.style.display = 'block'; p.width = 512; p.height = 512; p.style.width = '100vw'; p.style.height = '100vh';
  const c = p.getContext('2d'), im = c.createImageData(512, 512);
  for (let i = 0; i < 512 * 512; i++) { const x = i % 512, y = (i / 512) | 0, v = 236 + Math.random() * 19, d = Math.hypot(x - 256, y - 256) / 362, k = 1 - Math.max(0, d - 0.55) * 0.5; im.data.set([v * k, v * 0.985 * k, v * 0.95 * k, 255], i * 4); }
  c.putImageData(im, 0, 0);
}
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 68 : 48; camera.updateProjectionMatrix();
  world.userData.lineMat?.resolution.set(w, h);
}
addEventListener('resize', resize); resize();
let t0 = performance.now(), frames = 0;
renderer.setAnimationLoop((t) => { u.time.value = t / 1000; renderer.render(scene, camera); if (++frames === 5) window.__ready = true; });
window.__info = () => ({ ...renderer.info.render, ms: (performance.now() - t0) / frames });
