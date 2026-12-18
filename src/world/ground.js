// Terrain mesh per chunk + the ground wash shader. Land use comes from ground/{k}.png coverage (R road, G green, B water),
// thresholded at 0.5 with fwidth so edges stay crisp at any zoom, with a wobbly ink line on class boundaries.
import * as THREE from 'three';
import { COMMON_UNIFORMS, COMMON_VERT, COMMON_FRAG } from '../engine/glsl.js';
import { STYLE } from '../engine/style.js';

const V3 = (a) => new THREE.Vector3(...a);
const SETTS = [0.64, 0.63, 0.61];   // grey stone setts (Gandy Street sheet #8d8a86, lifted to a wash). TODO owner: move to STYLE.ground
const GU = { uPaving: { value: V3(STYLE.ground.paving) }, uRoad: { value: V3(STYLE.ground.road) }, uGrass: { value: V3(STYLE.ground.grass) },
  uWater: { value: V3(STYLE.ground.water) }, uSetts: { value: V3(SETTS) }, uGrassInk: { value: V3(STYLE.ground.grassInk) }, uWaterInk: { value: V3(STYLE.ground.waterInk) } };

const VERT = /* glsl */`
varying vec3 vN; varying vec2 vG;
uniform vec4 uChunk;   // min x, min z, 1/260, direction (radians) of this chunk's sett-paved street
${COMMON_VERT}
void main() {
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; worldOut(p, normal);
  vG = (p.xz - uChunk.xy + 2.0) * uChunk.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG = /* glsl */`
${COMMON_FRAG}
uniform sampler2D uCover; uniform vec3 uPaving, uRoad, uGrass, uWater, uGrassInk, uWaterInk, uSetts; uniform vec4 uChunk;
varying vec3 vN; varying vec2 vG;
void main() {
  vec3 n = normalize(vN); vec2 p2 = vWp.xz;
  float far = smoothstep(60.0, 500.0, vDist);
  float n1 = vnoise(p2 * 0.19), n2 = vnoise(p2 * 1.1 + 7.0), nw = vnoise(p2 * 0.31);
  vec4 cv4 = texture2D(uCover, vG + (vec2(nw, 1.0 - nw) - 0.5) * (0.7 / 260.0)); vec3 cv = cv4.rgb;      // hand-wobbled boundaries (~0.5 m)
  float sett = (1.0 - texture2D(uCover, vG).a) * 3.1875;                                                    // alpha: 0 none, 1 stone setts, 2 their smooth central strip
  vec3 fw = max(fwidth(cv), vec3(1e-4)), d = (cv - 0.5) / fw;                              // signed pixels from each boundary
  vec3 m = clamp(d + 0.5, 0.0, 1.0);
  float mpp = max(fwidth(vWp.x), fwidth(vWp.z));                                           // ground metres per pixel
  float detail = 1.0 - smoothstep(0.12, 0.5, mpp), hard = (1.0 - m.g) * (1.0 - m.b);

  // -- washes
  vec3 base = mix(uPaving * (0.97 + 0.05 * n2), uRoad * (0.95 + 0.07 * nw), m.r);
  float inkA = 0.0; vec3 inkCol = uInk;
  if (sett > 0.02) {                                                                       // stone setts in rows across the lane, smoother slabs down the middle
    float sm = smoothstep(0.35, 0.65, sett) * (1.0 - m.r) * hard, strip = smoothstep(1.4, 1.6, sett);
    float ca = cos(uChunk.w), sa = sin(uChunk.w); vec2 q = vec2(ca * p2.x + sa * p2.y, -sa * p2.x + ca * p2.y);    // q.x along the street, q.y across
    vec2 cell = mix(vec2(0.17, 0.27), vec2(0.5, 0.8), strip);
    vec2 pj = vec2(q.x / cell.x, q.y / cell.y + 0.5 * floor(q.x / cell.x)), pf = fwidth(pj), id = floor(pj);
    float tone = hash12(id + 3.0), near = 1.0 - smoothstep(0.03, 0.12, mpp);
    vec3 sc = uSetts * mix(1.0, 1.07, strip) * (0.94 + 0.1 * nw) * mix(1.0, 0.93 + 0.14 * tone, near * (1.0 - 0.5 * strip));
    sc = mix(sc, sc * vec3(1.05, 0.99, 0.93), smoothstep(0.5, 0.8, n2));                    // warmer brown-grey patches
    base = mix(base, sc, sm);
    vec2 pl = smoothstep(vec2(0.44) - pf, vec2(0.44), abs(fract(pj) - 0.5));
    float joints = max(pl.x * 0.9, pl.y * 0.6) * (0.5 + 0.5 * smoothstep(0.3, 0.6, vnoise(q * 1.3)));
    float edge2 = 1.0 - smoothstep(0.0, 0.05, abs(sett - 1.5));                             // a thin line along the edges of the central strip
    inkA = max(joints * 0.4 * (1.0 - smoothstep(0.1, 0.42, max(pf.x, pf.y))), edge2 * 0.07 * (1.0 - smoothstep(0.05, 0.3, mpp))) * sm;
  } else if (hard * (1.0 - m.r) > 0.01 && mpp < 0.09) {                                    // paving: faint, broken flagstone joints close to the eye
    vec2 pj = p2 / vec2(1.2, 0.8) + vec2(0.5 * floor(p2.y / 0.8), 0.0), pf = fwidth(pj);
    vec2 pl = smoothstep(vec2(0.465) - pf, vec2(0.465), abs(fract(pj) - 0.5));
    inkA = max(pl.x, pl.y) * smoothstep(0.45, 0.7, vnoise(p2 * 0.55 + 9.0)) * (1.0 - smoothstep(0.02, 0.09, mpp)) * 0.16 * (1.0 - m.r) * hard;
  }
  if (m.g > 0.001) {                                                                       // grass wash + loose hatching strokes
    vec3 grass = uGrass * mix(vec3(0.93, 0.97, 0.92), vec3(1.05, 1.03, 0.94), vnoise(p2 * 0.07));
    base = mix(base, grass, m.g); inkCol = mix(inkCol, uGrassInk, m.g);
    if (mpp < 0.14) {
      float ga = dot(p2, vec2(0.78, 0.62)) * 2.4 + nw * 5.0, gl = dot(p2, vec2(-0.62, 0.78));
      float stroke = smoothstep(0.36, 0.5, abs(fract(ga) - 0.5)) * smoothstep(0.66, 0.74, vnoise(vec2(gl * 1.1, floor(ga + 0.5) * 3.7)));
      inkA = mix(inkA, stroke * 0.26 * (1.0 - smoothstep(0.04, 0.14, mpp)), m.g);
    } else inkA *= 1.0 - m.g;
  }
  if (m.b > 0.001) {                                                                       // water: flat wash with slow drifting ink ripples
    float t = uTime * 0.06;
    vec3 wat = uWater * (0.93 + 0.1 * vnoise(p2 * 0.05 + vec2(t, 0.0))) * (1.0 - 0.42 * uNight);   // the river goes dark at night
    float rc = p2.y * 0.55 + vnoise(p2 * vec2(0.08, 0.3) + vec2(t * 2.0, t)) * 3.0, rf = fwidth(rc);
    float rip = smoothstep(0.44 - rf, 0.44, abs(fract(rc) - 0.5)) * smoothstep(0.55, 0.7, vnoise(vec2(p2.x * 0.16 - t * 5.0, floor(rc + 0.5) * 9.1)));
    rip *= 1.0 - smoothstep(0.2, 0.6, rf);
    base = mix(base, wat, m.b); inkA = mix(inkA, rip * 0.4, m.b); inkCol = mix(inkCol, uWaterInk, m.b);
  }
  float lit; vec3 c = wash(base, n, p2, n1, n2, lit);
  if (m.b > 0.001) {                                                                       // water takes cast shadows only faintly: at full strength the long winter
    float ndl = dot(n, uSunDir), sun = smoothstep(-0.08, 0.14, ndl) * 0.62 + smoothstep(0.36, 0.6, ndl) * 0.38;   // shadows of the far bank left hard bands and pale
    vec3 cw = base * mix(uShadeCol, uSunCol, mix(sun, lit, 0.3));                          // "paths" of sun across the river (between two buildings)
    c = mix(c, mix(cw, cw * (0.6 + 0.6 * uSkyTint), max(n.y, 0.0) * 0.18), m.b);
  }
  c *= 1.0 - 0.26 * uNight * hard;                                                          // pale paving read as snow at night: take it down, lawns and lamp pools keep their value
  if (uWet > 0.01) {                                                                       // wet: darker paving/road with sky-tinted puddles
    float puddle = smoothstep(0.52, 0.68, vnoise(p2 * 0.13 + 4.0)) * hard;
    c *= 1.0 - uWet * (0.16 * hard + 0.06);
    c = mix(c, uSkyTint * (0.82 + 0.18 * lit), uWet * (0.2 * hard + 0.6 * puddle) * (0.6 + 0.4 * detail));
  }
  // boundary ink: road kerbs, lawn edges, water's edge
  float w = uInkW * mix(0.95, 0.5, far) * (0.5 + 1.0 * n2);
  vec3 l3 = 1.0 - smoothstep(w - 0.6, w + 0.6, abs(d));
  l3 *= 1.0 - smoothstep(0.25, 0.5, fw);                                                    // boundaries narrower than a few pixels: fade
  float edge = max(l3.r * 0.6, max(l3.g * 0.7, l3.b));
  edge *= 1.0 - 0.6 * smoothstep(0.42, 0.62, abs(n1 - n2));
  edge *= mix(0.85, 0.3, smoothstep(70.0, 800.0, vDist));
  c = mix(c, inkCol, inkA);
  c = mix(c, uInk, edge);
  gl_FragColor = vec4(finish(c), 1.0);
}`;

/** Material for one chunk's ground (the program is shared; only the coverage texture + chunk rect differ). */
export function groundMaterial(tex, cx, cz, settAngle = 0) {
  return new THREE.ShaderMaterial({ name: 'ground', vertexShader: VERT, fragmentShader: FRAG, defines: {},
    uniforms: { ...COMMON_UNIFORMS, ...GU, uCover: { value: tex }, uChunk: { value: new THREE.Vector4(cx * 256, cz * 256, 1 / 260, settAngle || 0) } } });
}
let blank = null;
export function blankCover() { // all paving, used until (or if never) the PNG arrives
  if (!blank) { blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true; }
  return blank;
}
export async function loadCover(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp); t.userData.classes = coverClasses(bmp); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true; t.userData.bytes = bmp.width * bmp.height * 4 * 1.34;
  t.onUpdate = () => { bmp.close?.(); };
  return t;
}

/** CPU copy of the coverage as surface classes (0 paving, 1 road, 2 grass, 3 water; road wins over water = bridges), 1 byte per texel,
 *  for world.surfaceAt (walking, footsteps, sound). Decoded once at load; freed with the texture. */
let cvs = null;
function coverClasses(bmp) {
  try {
    const w = bmp.width, h = bmp.height;
    if (!cvs) cvs = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
    const g = cvs.getContext('2d', { willReadFrequently: true }); g.globalCompositeOperation = 'copy'; g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h);
    for (let i = 0, o = 0; o < out.length; i += 4, o++) out[o] = d[i] > 127 ? 1 : d[i + 2] > 127 ? 3 : d[i + 1] > 127 ? 2 : 0;
    return { w, h, c: out };
  } catch (e) { return null; }
}
export const SURFACES = ['paving', 'road', 'grass', 'water'];

/** Heightfield -> mesh with a skirt (hides cracks between hi and lo neighbours). heights: Float32Array n*n, world y. */
export function groundGeometry(cx, cz, n, step, heights) {
  const x0 = cx * 256, z0 = cz * 256, ring = 4 * (n - 1), nv = n * n + ring;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint16Array(((n - 1) * (n - 1) * 2 + ring * 2) * 3);
  const H = (i, j) => heights[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 3, h = heights[j * n + i]; pos[o] = x0 + i * step; pos[o + 1] = h; pos[o + 2] = z0 + j * step;
    const dx = (H(i + 1, j) - H(i - 1, j)) / ((Math.min(n - 1, i + 1) - Math.max(0, i - 1)) * step), dz = (H(i, j + 1) - H(i, j - 1)) / ((Math.min(n - 1, j + 1) - Math.max(0, j - 1)) * step);
    const l = 1 / Math.hypot(dx, 1, dz); nor[o] = -dx * l; nor[o + 1] = l; nor[o + 2] = -dz * l;
    if (h < lo) lo = h; if (h > hi) hi = h;
  }
  let k = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
  // skirt: walk the border clockwise, duplicate each vertex dropped by `drop`
  const border = []; for (let i = 0; i < n - 1; i++) border.push(i); for (let j = 0; j < n - 1; j++) border.push(j * n + n - 1);
  for (let i = n - 1; i > 0; i--) border.push((n - 1) * n + i); for (let j = n - 1; j > 0; j--) border.push(j * n);
  const drop = step * 0.75 + 2;
  border.forEach((v, b) => { const o = (n * n + b) * 3; pos[o] = pos[v * 3]; pos[o + 1] = pos[v * 3 + 1] - drop; pos[o + 2] = pos[v * 3 + 2]; nor[o] = nor[v * 3]; nor[o + 1] = nor[v * 3 + 1]; nor[o + 2] = nor[v * 3 + 2]; });
  for (let b = 0; b < ring; b++) { const a = border[b], c = border[(b + 1) % ring], sa = n * n + b, sc = n * n + (b + 1) % ring; idx[k++] = a; idx[k++] = c; idx[k++] = sa; idx[k++] = c; idx[k++] = sc; idx[k++] = sa; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, lo - drop, z0), new THREE.Vector3(x0 + 256, hi, z0 + 256));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}
