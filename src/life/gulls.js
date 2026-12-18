// Gulls: a few birds wheeling over the city, more of them towards the river and Quay, none at night. One draw call;
// the flapping and gliding are in the vertex shader. app.gulls (0..1) tells the sound module how many are about.
import * as THREE from 'three';
import { U } from '../engine/glsl.js';

const MAX = 22;
let mesh, aB, birds = [];

export function init(app) {
  const g = new THREE.InstancedBufferGeometry();
  // body + two wings; position.x = along the wing (-1..1), z = fore/aft; aW marks wing tips for flapping
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.32, 0, 0, 0.3, -0.5, 0, 0.02, 0, 0, -0.32, 0.5, 0, 0.02, 0, 0, 0.3,
    -0.5, 0, 0.02, -0.5, 0, -0.16, 0, 0, -0.2, -0.5, 0, 0.02, -1.15, 0, 0.12, -0.5, 0, -0.16, 0.5, 0, 0.02, 0, 0, -0.2, 0.5, 0, -0.16, 0.5, 0, 0.02, 0.5, 0, -0.16, 1.15, 0, 0.12], 3));
  aB = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); aB.setUsage(THREE.DynamicDrawUsage);
  const aS = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2); for (let i = 0; i < MAX * 2; i++) aS.array[i] = Math.random();
  g.setAttribute('aB', aB); g.setAttribute('aS', aS); g.instanceCount = 0;
  mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'gulls', side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uInk: U.uInk, uNight: U.uNight, uFogCol: U.uFogCol, uSunCol: U.uSunCol },
    vertexShader: /* glsl */`attribute vec4 aB; attribute vec2 aS; uniform float uTime; varying float vTip;
      void main(){ vec3 p = position; float w = abs(p.x); vTip = smoothstep(0.75, 1.15, w);
        float glide = smoothstep(0.2, 0.6, sin(uTime * 0.23 + aS.x * 40.0));                       // glide part of the time
        float flap = sin(uTime * (6.0 + aS.y * 2.0) + aS.x * 30.0) * mix(0.55, 0.06, glide) + 0.16;
        p.y += w * flap * (0.6 + 0.4 * w); p.x *= 1.0 - 0.12 * abs(flap);
        float h = aB.w, c = cos(h), s = sin(h); float bank = 0.35; p.y += p.x * bank;
        vec3 wp = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) * 1.25 + aB.xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uInk, uFogCol, uSunCol; uniform float uNight; varying float vTip;
      void main(){ vec3 c = mix(vec3(0.93, 0.94, 0.95) * uSunCol, uInk * 1.4, vTip); c = mix(c, uFogCol, 0.25); gl_FragColor = vec4(c * (1.0 - 0.5 * uNight), 1.0); }` }));
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = 'gulls'; app.scene.add(mesh);
  for (let i = 0; i < MAX; i++) birds.push({ cx: 0, cz: 0, r: 20 + Math.random() * 45, a: Math.random() * 6.28, sp: (0.12 + Math.random() * 0.12) * (Math.random() < 0.5 ? 1 : -1), y: 28 + Math.random() * 30, drift: Math.random() * 6.28, set: false });
}

export function update(dt, app) {
  if (!mesh || !app.world) return;
  const env = app.env || {}, p = app.player || {}, fx = p.x ?? app.world.focus.x, fz = p.z ?? app.world.focus.z;
  // the Exe runs south-west of the centre: more gulls the nearer the viewer is to the river and Quay (z grows southwards)
  const river = Math.min(1, Math.max(0, (fz - 150) / 350)), day = Math.max(0, 1 - (env.night || 0) * 1.4), storm = 1 - 0.5 * Math.min(1, env.rain || 0);
  const amount = day * storm * (0.3 + 0.7 * river), n = Math.round(MAX * amount);
  app.gulls = amount; mesh.geometry.instanceCount = n; mesh.visible = n > 0; if (!n) return;
  const g = app.world.heightAt(fx, fz), t = app.time || 0;
  for (let i = 0; i < n; i++) {
    const b = birds[i];
    if (!b.set || Math.hypot(b.cx - fx, b.cz - fz) > 170) { const a = Math.random() * 6.28, d = b.set ? 120 : Math.random() * 110; b.cx = fx + Math.cos(a) * d; b.cz = fz + Math.sin(a) * d; b.set = true; }
    b.a += b.sp * dt; b.cx += Math.cos(b.drift + t * 0.02) * dt * 1.5; b.cz += Math.sin(b.drift + t * 0.017) * dt * 1.5;
    const r = b.r * (1 + 0.25 * Math.sin(t * 0.11 + i)), x = b.cx + Math.cos(b.a) * r, z = b.cz + Math.sin(b.a) * r;
    const tx = -Math.sin(b.a) * Math.sign(b.sp), tz = Math.cos(b.a) * Math.sign(b.sp), o = i * 4;
    aB.array[o] = x; aB.array[o + 1] = g + b.y + Math.sin(t * 0.3 + i * 1.7) * 3; aB.array[o + 2] = z; aB.array[o + 3] = Math.atan2(tx, tz);
  }
  aB.needsUpdate = true;
}
