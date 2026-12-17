// PLACEHOLDER trees (a later stage replaces this file): crossed, alpha-tested quads with a small canvas-drawn ink tree.
// One instanced draw call per hi chunk. Input: Float32Array x6 [x, z, height, crownRadius, seed, kind] in world metres.
import * as THREE from 'three';
import { COMMON_UNIFORMS, COMMON_VERT, COMMON_FRAG } from '../engine/glsl.js';

let tex = null, mat = null, depthMat = null, baseGeo = null;
const TU = { uTree: { value: null }, uBare: { value: 0 }, uWind: { value: 0.3 } };

function drawAtlas() {
  const W = 256, H = 256, c = document.createElement('canvas'); c.width = W * 2; c.height = H; const g = c.getContext('2d');
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const ink = '#3a2c26';
  // --- tile 0: summer crown
  g.lineCap = g.lineJoin = 'round';
  g.fillStyle = '#8f7763'; g.strokeStyle = ink; g.lineWidth = 3;
  g.beginPath(); g.moveTo(118, 254); g.lineTo(122, 150); g.lineTo(134, 150); g.lineTo(140, 254); g.closePath(); g.fill(); g.stroke();
  const blobs = []; for (let i = 0; i < 13; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 62; blobs.push([128 + Math.cos(a) * d * 1.05, 96 + Math.sin(a) * d * 0.82, 30 + r() * 26]); }
  g.fillStyle = ink; for (const [x, y, q] of blobs) { g.beginPath(); g.arc(x, y, q + 3, 0, 6.3); g.fill(); }
  const greens = ['#93bf7d', '#a9cc86', '#7fb07b', '#bcd38d'];
  blobs.sort((a, b) => b[1] - a[1]).forEach(([x, y, q], i) => { g.fillStyle = greens[i % 4]; g.beginPath(); g.arc(x, y, q, 0, 6.3); g.fill(); });
  g.strokeStyle = 'rgba(58,44,38,0.55)'; g.lineWidth = 2;
  for (let i = 0; i < 9; i++) { const [x, y, q] = blobs[(r() * blobs.length) | 0], a = 0.4 + r() * 1.6; g.beginPath(); g.arc(x, y, q * 0.8, a, a + 0.9 + r()); g.stroke(); }
  // --- tile 1: bare winter branches
  g.strokeStyle = ink;
  const branch = (x, y, a, len, w, depth) => {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + x2) / 2 + (r() - 0.5) * len * 0.3, (y + y2) / 2, x2, y2); g.stroke();
    if (depth > 0) { const n = depth > 3 ? 2 : 2 + (r() < 0.5 ? 1 : 0); for (let i = 0; i < n; i++) branch(x2, y2, a + (r() - 0.5) * 1.5, len * (0.62 + r() * 0.2), Math.max(1.6, w * 0.62), depth - 1); }
  };
  g.save(); g.translate(W, 0); branch(128, 254, -Math.PI / 2, 74, 11, 5);
  g.strokeStyle = '#8f7763'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 252); g.lineTo(128, 186); g.stroke(); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2;
  t.userData.bytes = c.width * c.height * 4 * 1.34;
  return t;
}

const VERT = (depth) => /* glsl */`
attribute vec4 aTree; attribute vec2 aTree2;
uniform float uBare, uWind, uTime;
varying vec2 vTuv; varying float vSeed;
${depth ? '' : COMMON_VERT}
void main() {
  float a = aTree2.y * 6.283 + position.z * 1.5708, w = max(aTree2.x * 2.5, aTree.w * 0.5), sway = uv.y * uv.y * uWind * sin(uTime * 1.3 + aTree2.y * 40.0) * 0.25;
  vec3 wp = aTree.xyz + vec3(cos(a) * position.x * w + sway, position.y * aTree.w, sin(a) * position.x * w);
  vTuv = vec2((uv.x + uBare) * 0.5, uv.y); vSeed = aTree2.y;
  ${depth ? '' : 'worldOut(wp, vec3(0.0, 1.0, 0.0));'}
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const FRAG = /* glsl */`
${COMMON_FRAG}
uniform sampler2D uTree; varying vec2 vTuv; varying float vSeed;
void main() {
  vec4 t = texture2D(uTree, vTuv); if (t.a < 0.45) discard;
  float lum = dot(t.rgb, vec3(0.33)), isInk = 1.0 - smoothstep(0.25, 0.4, lum);
  vec3 c = t.rgb * mix(vec3(0.92, 0.98, 0.9), vec3(1.08, 1.04, 0.9), fract(vSeed * 7.31));
  c *= mix(uShadeCol, uSunCol, 0.45 + 0.4 * smoothstep(0.2, 0.9, vTuv.y)) * (1.0 - uWet * 0.1);
  c = mix(c, uInk, isInk * mix(0.9, 0.45, smoothstep(60.0, 600.0, vDist)));
  gl_FragColor = vec4(finish(c), 1.0);
}`;
const DFRAG = /* glsl */`uniform sampler2D uTree; varying vec2 vTuv; varying float vSeed; void main(){ if (texture2D(uTree, vTuv).a < 0.45) discard; }`;

function setup() {
  tex = drawAtlas(); TU.uTree.value = tex;
  mat = new THREE.ShaderMaterial({ name: 'trees', vertexShader: VERT(false), fragmentShader: FRAG, side: THREE.DoubleSide, defines: {}, uniforms: { ...COMMON_UNIFORMS, ...TU } });
  depthMat = new THREE.ShaderMaterial({ name: 'trees-depth', vertexShader: VERT(true), fragmentShader: DFRAG, side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2, uniforms: { uTree: TU.uTree, uBare: TU.uBare, uWind: TU.uWind, uTime: COMMON_UNIFORMS.uTime } });
  baseGeo = new THREE.BufferGeometry(); // two crossed quads; position.z selects the plane
  const p = [], uv = []; for (const pl of [0, 1]) for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]]) { p.push(x, y, pl); uv.push(x + 0.5, y); }
  baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); baseGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}
export const treeMaterial = () => { if (!mat) setup(); return mat; };
export const treeDepthMaterial = () => { if (!mat) setup(); return depthMat; };
export const treeTextureBytes = () => tex ? tex.userData.bytes : 0;

/** trees: Float32Array x6; heightAt(x,z) gives the ground. Returns a Mesh (layer 2 = alpha-tested shadow casters) or null. */
export function makeTrees(trees, heightAt, bounds) {
  if (!mat) setup();
  const n = (trees.length / 6) | 0; if (!n) return null;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => trees[a * 6 + 4] - trees[b * 6 + 4]);  // seed order => density cut is spatially even
  const A = new Float32Array(n * 4), B = new Float32Array(n * 2);
  order.forEach((t, i) => { const o = t * 6, x = trees[o], z = trees[o + 1]; A.set([x, heightAt(x, z) - 0.15, z, trees[o + 2]], i * 4); B.set([trees[o + 3], trees[o + 4]], i * 2); });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', baseGeo.attributes.position.clone()); g.setAttribute('uv', baseGeo.attributes.uv.clone());
  g.setAttribute('aTree', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aTree2', new THREE.InstancedBufferAttribute(B, 2));
  g.instanceCount = n; g.boundingBox = bounds.clone(); g.boundingBox.max.y += 30; g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  const m = new THREE.Mesh(g, mat); m.userData.treeCount = n; m.layers.enable(2); m.matrixAutoUpdate = false;
  return m;
}
export function setTreeDensity(mesh, density) { mesh.geometry.instanceCount = Math.max(1, Math.round(mesh.userData.treeCount * density)); mesh.userData.triangles = mesh.geometry.instanceCount * 4; }
export function updateTrees(env) { if (!mat) return; TU.uBare.value = env.season === 'winter' ? 1 : 0; TU.uWind.value = Math.min(1.5, 0.15 + (env.wind?.speed || 0) / 8); }
