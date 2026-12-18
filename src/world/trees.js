// Hand-drawn trees. Each season's trees are DRAWN procedurally (seeded, so always the same) onto one canvas atlas of
// 8 distinct tree shapes; only the current season's atlas is in memory. Each tree is one camera-facing card (billboard
// about the vertical axis, leaning back a little when seen from above so trees still read in a raised view), 12 triangles,
// instanced: ONE draw call per hi chunk. No blending and no sorting: coverage is a hashed alpha test, so fine twigs and
// pale washes dissolve into a dry-brush stipple instead of vanishing or going solid with distance.
// Input: Float32Array x6 [x, z, height, crownRadius, seed, kind] in world metres (height and crown from LiDAR are honoured).
import * as THREE from 'three';
import { U, COMMON_UNIFORMS, COMMON_VERT, COMMON_FRAG } from '../engine/glsl.js';

// ---- look (tree-only colours; display space like the rest of the style) -------------------------------------------
const TREE_STYLE = {
  ink: '#3a2c26', bark: '#a79a8d',
  winterWash: [158, 150, 178],                                   // very faint grey-violet haze where the crown is
  springWash: [196, 216, 160], springDabs: ['#b4d484', '#cbe29c', '#a3cb7c', '#dcebb4'],
  summer: ['#7ea86e', '#8fb873', '#a5c880', '#b9d48c'], summerShade: '#6a9562',
  autumn: ['#b8a24a', '#c9793a', '#d9a441', '#e2bd5e', '#ad6536'], autumnShade: '#98693a',
};
// 8 shapes in a 512-unit tile (base of the trunk at y 498, top of the crown near y 20). env = crown envelope.
const SHAPES = [
  { name: 'plane (broad, spreading)', trunk: 118, w: 25, bough: 104, spread: 1.5, env: [256, 188, 236, 172] },
  { name: 'lime (round)', trunk: 132, w: 21, bough: 92, spread: 1.25, env: [256, 200, 204, 184] },
  { name: 'tall oval', trunk: 108, w: 18, bough: 100, spread: 0.95, env: [256, 214, 150, 202] },
  { name: 'tall narrow', trunk: 88, w: 14, bough: 104, spread: 0.62, env: [256, 224, 106, 212] },
  { name: 'small street tree', trunk: 196, w: 11, bough: 72, spread: 1.2, depth: 5, env: [256, 168, 158, 142] },
  { name: 'multi-stem', trunk: 58, w: 12, bough: 108, spread: 0.95, stems: 3, env: [256, 214, 200, 200] },
  { name: 'leaning, open', trunk: 138, w: 18, bough: 100, spread: 1.35, lean: 0.17, env: [288, 194, 190, 170] },
  { name: 'ovoid', trunk: 124, w: 17, bough: 90, spread: 1.1, env: [256, 204, 176, 190] },
];
const ART_H = 478;                                // tree height in tile units (498 - 20)
const COLS = 4, ROWS = 2, TRIS = 12;

const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ---- drawing ------------------------------------------------------------------------------------------------------
function skeleton(r, V, depth) {
  const segs = [], tips = [], [ex, ey, erx, ery] = V.env;
  const grow = (x, y, a, len, w, d) => {
    const n = 3, bend = (r() - 0.5) * 0.55;
    for (let i = 0; i < n; i++) {
      a += bend / n + (r() - 0.5) * 0.24;
      if (d < depth) a += (-Math.PI / 2 - a) * 0.05;                                   // reach for the light
      const l = len / n, nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l, w1 = w * 0.9;
      segs.push([x, y, nx, ny, w, w1, (r() - 0.5) * l * 0.16]); x = nx; y = ny; w = w1;
    }
    if (d <= 0 || len < 8) { tips.push([x, y, a]); return; }
    const k = d >= depth - 1 ? (r() < 0.6 ? 3 : 2) : (r() < 0.38 ? 3 : 2);
    for (let i = 0; i < k; i++) {
      const t = i / (k - 1) - 0.5;
      grow(x, y, a + t * V.spread * (0.75 + r() * 0.5) + (r() - 0.5) * 0.4, len * (0.64 + r() * 0.24), Math.max(0.9, w * (k === 2 ? 0.7 : 0.6)), d - 1);
    }
    if (d >= 2 && d < depth && r() < 0.5) { const s = segs[segs.length - 1 - ((r() * 2) | 0)]; if (s) grow(s[0], s[1], a + (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.5), len * 0.55, Math.max(0.9, w * 0.4), Math.min(d - 1, 2)); }
  };
  const lean = V.lean || 0, stems = V.stems || 1;
  for (let s = 0; s < stems; s++) {
    const t = stems === 1 ? 0 : s / (stems - 1) - 0.5;
    grow(256 + t * 16, 498, -Math.PI / 2 + lean + t * 0.75 + (r() - 0.5) * 0.08, s === 0 || stems === 1 ? V.trunk : V.trunk * (0.8 + r() * 0.5), V.w, depth);
  }
  // fit the grown tree to its crown envelope (about the foot of the trunk), so every shape fills its tile and its real size
  let top = 1e9, half = 1, low = 0; const cx0 = 256 + (ex - 256) * 0.5;
  for (const s of segs) { top = Math.min(top, s[3]); half = Math.max(half, Math.abs(s[2] - cx0)); if (s[4] < 4) low = Math.max(low, s[3]); }
  const ky = (498 - (ey - ery)) / (498 - top), kx = erx * 0.97 / half, fx = (x, y) => cx0 + (x - cx0) * kx * Math.min(1, (498 - y) / 60 + 0.45), fy = (y) => Math.min(498 - (498 - y) * ky, 496);
  for (const s of segs) { const y0 = s[1], y1 = s[3]; s[0] = fx(s[0], y0); s[2] = fx(s[2], y1); s[1] = fy(y0); s[3] = fy(y1); }
  for (const t of tips) { const y = t[1]; t[0] = fx(t[0], y); t[1] = fy(y); }
  return { segs, tips };
}
function inkSkeleton(g, r, sk, S, twigAlpha = 0.82) {
  g.lineCap = g.lineJoin = 'round';
  const stroke = (s, w, dx) => { const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2, l = Math.hypot(s[2] - s[0], s[3] - s[1]) || 1, px = -(s[3] - s[1]) / l * s[6], py = (s[2] - s[0]) / l * s[6];
    g.lineWidth = w; g.beginPath(); g.moveTo(s[0] + dx, s[1]); g.quadraticCurveTo(mx + px + dx, my + py, s[2] + dx, s[3]); g.stroke(); };
  g.strokeStyle = S.ink;
  for (const s of sk.segs) { const w = (s[4] + s[5]) / 2; g.globalAlpha = w < 1.5 ? twigAlpha : 1; stroke(s, Math.max(w, 1.15), 0); }
  g.globalAlpha = 1; g.strokeStyle = S.bark;                              // pale bark inside the thick limbs: the ink stays as a loose double line, heavier on the right
  for (const s of sk.segs) { const w = (s[4] + s[5]) / 2; if (w > 4.6) stroke(s, w - Math.min(3.6, 1.7 + w * 0.09), -0.75); }
  g.strokeStyle = S.ink; g.lineWidth = 1.1; g.globalAlpha = 0.7;          // a few bark ticks on the trunk
  for (const s of sk.segs) if (s[4] > 13 && r() < 0.7) { const x = (s[0] + s[2]) / 2 + (r() - 0.5) * s[4] * 0.5, y = (s[1] + s[3]) / 2 + (r() - 0.5) * 20; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y + 7 + r() * 9); g.stroke(); }
  g.globalAlpha = 1;
}
function twigHaze(g, r, sk, S, amount) {
  g.strokeStyle = S.ink; g.lineCap = 'round';
  for (const [x, y, a] of sk.tips) {
    const n = 1 + ((r() * 3 * amount) | 0);
    for (let i = 0; i < n; i++) { const b = a + (r() - 0.5) * 1.5, l = 7 + r() * 15; g.globalAlpha = 0.4 + r() * 0.35; g.lineWidth = 0.85 + r() * 0.35;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(b) * l * 0.5 + (r() - 0.5) * 5, y + Math.sin(b) * l * 0.5 + (r() - 0.5) * 5, x + Math.cos(b) * l, y + Math.sin(b) * l - 2); g.stroke(); }
  }
  g.globalAlpha = 1;
}
function blobPts(r, x, y, rx, ry, wob = 0.2, n = 11) { const p = [], a0 = r() * 6.28; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, k = 1 + (r() - 0.5) * 2 * wob; p.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]); } return p; }
function tracePts(g, p, i0 = 0, cnt = p.length, close = true) {
  const n = p.length, m = (i) => { const a = p[(i + n) % n], b = p[(i + 1 + n) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  g.beginPath(); let s = m(i0 - 1); g.moveTo(s[0], s[1]);
  for (let i = i0; i < i0 + cnt; i++) { const c = p[(i + n) % n], e = m(i); g.quadraticCurveTo(c[0], c[1], e[0], e[1]); }
  if (close) g.closePath();
}
function washHaze(g, r, V, rgb, alpha) {
  const [ex, ey, erx, ery] = V.env;
  for (let i = 0; i < 10; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 0.62;
    g.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha * (0.7 + r() * 0.6)})`;
    tracePts(g, blobPts(r, ex + Math.cos(a) * d * erx, ey + Math.sin(a) * d * ery - 6, erx * (0.3 + r() * 0.24), ery * (0.28 + r() * 0.22), 0.25)); g.fill(); }
}
function scribble(g, r, V, S, n, alpha) {                                // loose looping pen marks round the crown
  const [ex, ey, erx, ery] = V.env; g.strokeStyle = S.ink; g.lineWidth = 0.95;
  for (let i = 0; i < n; i++) { let a = r() * 6.28; const d = 0.3 + r() * 0.55; let x = ex + Math.cos(a) * erx * d, y = ey + Math.sin(a) * ery * d - ery * 0.08; if (y > ey + ery * 0.6) continue;
    g.globalAlpha = alpha * (0.6 + r() * 0.6); g.beginPath(); g.moveTo(x, y); let t = a + 1.57;
    const turn = (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.4); for (let k = 0; k < 3 + r() * 3; k++) { t += turn + (r() - 0.5) * 0.5; const l = 9 + r() * 12, nx = x + Math.cos(t) * l, ny = y + Math.sin(t) * l; g.quadraticCurveTo((x + nx) / 2 + (r() - 0.5) * 6, (y + ny) / 2 + (r() - 0.5) * 6, nx, ny); x = nx; y = ny; }
    g.stroke(); }
  g.globalAlpha = 1;
}
function leafCrown(g, r, V, S, cols, shade, density, sk) {
  const [ex, ey, erx, ery] = V.env, lobes = [], n = Math.round((13 + erx * ery / 3200) * density), q = Math.min(erx, ery), k = density < 1 ? 0.88 : 1;
  // stratified so the crown is always full: an outer ring (open underneath, where the trunk comes in), an inner ring, a heart
  const add = (a, d) => { const rx = q * (0.3 + r() * 0.13) * k, ry = rx * (0.74 + r() * 0.26); if (density < 1 && r() < 0.16) return;
    lobes.push({ x: ex + Math.cos(a) * d * (erx - rx * 0.8), y: Math.max(ey + Math.sin(a) * d * (ery - ry * 0.8), ey - ery + ry + 4), rx, ry }); };
  const m = Math.max(7, Math.round(n * 0.55)), a0 = r() * 6.28;
  for (let i = 0; i < m; i++) { const a = a0 + (i + (r() - 0.5) * 0.7) / m * 6.283; if (Math.sin(a) > 0.86) continue; add(a, 0.86 + r() * 0.14); }
  for (let i = 0; i < n - m; i++) add(a0 + (i + r()) / (n - m) * 6.283, i < 2 ? r() * 0.2 : 0.35 + r() * 0.25);
  lobes.sort((a, b) => b.y - a.y);
  g.lineCap = g.lineJoin = 'round';
  lobes.forEach((L, i) => {
    const p = blobPts(r, L.x, L.y, L.rx, L.ry, 0.24, 9), t = 1 - i / lobes.length;         // t: 1 = lowest lobe
    g.fillStyle = shade; g.save(); g.translate(3.5, 5); tracePts(g, p); g.fill(); g.restore();   // darker crescent underneath, lower right
    g.fillStyle = cols[Math.min(cols.length - 1, Math.max(0, Math.round((1 - t) * (cols.length - 1) + (r() - 0.5) * 1.6)))];
    tracePts(g, p); g.fill();
    // broken, wobbly contour on the side facing out of the crown
    const out = Math.atan2(L.y - ey, L.x - ex), edge = Math.hypot((L.x - ex) / erx, (L.y - ey) / ery);
    if (edge > 0.3 || r() < 0.35) {
      let best = 0, bd = -1e9; p.forEach((q2, j) => { const d = Math.cos(out) * (q2[0] - L.x) + Math.sin(out) * (q2[1] - L.y); if (d > bd) { bd = d; best = j; } });
      const cnt = 2 + ((r() * 4) | 0); g.strokeStyle = S.ink; g.globalAlpha = 0.9; g.lineWidth = 1.5 + r() * 1.1;
      g.save(); g.translate((r() - 0.5) * 3, (r() - 0.5) * 3); tracePts(g, p, best - (cnt >> 1) + ((r() * 3) | 0) - 1, cnt, false); g.stroke(); g.restore(); g.globalAlpha = 1;
    }
    if (r() < 0.6) { g.strokeStyle = S.ink; g.globalAlpha = 0.5; g.lineWidth = 1.1; const x = L.x + (r() - 0.5) * L.rx, y = L.y + (r() - 0.3) * L.ry * 0.8, w = 6 + r() * 9;   // interior "u" squiggles
      g.beginPath(); g.moveTo(x - w, y - 2); g.quadraticCurveTo(x - w * 0.5, y + 6, x, y); g.quadraticCurveTo(x + w * 0.5, y + 6, x + w, y - 3); g.stroke(); g.globalAlpha = 1; }
  });
  for (let i = 0; i < 26 * density; i++) { const a = r() * 6.28, d = 0.9 + r() * 0.22, x = ex + Math.cos(a) * erx * d, y = ey + Math.sin(a) * ery * d; if (y > ey + ery * 0.75) continue;   // stray leaf dabs off the rim
    g.fillStyle = cols[(r() * cols.length) | 0]; g.beginPath(); g.ellipse(x, y, 2.5 + r() * 4, 2 + r() * 2.5, r() * 3, 0, 6.3); g.fill(); }
}
function drawTree(g, season, v) {
  const V = SHAPES[v], S = TREE_STYLE, r = mulberry(1013 * (v + 1) + 77), depth = V.depth || 6;
  if (season === 'winter') {
    washHaze(g, r, V, S.winterWash, 0.17);
    const sk = skeleton(r, V, depth); inkSkeleton(g, r, sk, S); twigHaze(g, r, sk, S, 1); scribble(g, r, V, S, 16, 0.42);
  } else if (season === 'spring') {
    washHaze(g, r, V, S.springWash, 0.2);
    const sk = skeleton(r, V, depth); inkSkeleton(g, r, sk, S, 0.7); twigHaze(g, r, sk, S, 0.5);
    for (const [x, y] of sk.tips) for (let i = 0; i < 2; i++) if (r() < 0.8) { g.fillStyle = S.springDabs[(r() * 4) | 0]; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(x + (r() - 0.5) * 22, y + (r() - 0.5) * 20, 2.6 + r() * 4.2, 2 + r() * 2.6, r() * 3, 0, 6.3); g.fill(); }
    g.globalAlpha = 1;
  } else if (season === 'summer') {
    const sk = skeleton(r, { ...V, env: [V.env[0], V.env[1] + V.env[3] * 0.3, V.env[2] * 0.62, V.env[3] * 0.7] }, 3); inkSkeleton(g, r, sk, S); leafCrown(g, r, V, S, S.summer, S.summerShade, 1, sk);
  } else {
    const sk = skeleton(r, V, 5); inkSkeleton(g, r, sk, S, 0.75); leafCrown(g, r, V, S, S.autumn, S.autumnShade, 0.62, sk); twigHaze(g, r, sk, S, 0.4);
  }
}
// Straight-alpha atlas pixels: spread colour a few texels into the transparent surround and fill the rest with the tile's
// mean colour, so bilinear filtering and mipmaps never pull in black (no dark or white halos).
function bleed(d, W, H, T) {
  const known = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) known[i] = d[i * 4 + 3] >= 40 ? 1 : 0;
  for (let pass = 1; pass <= 3; pass++) for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
    if (known[i]) continue;
    const j = known[i - 1] && known[i - 1] <= pass ? i - 1 : known[i + 1] && known[i + 1] <= pass ? i + 1 : known[i - W] && known[i - W] <= pass ? i - W : known[i + W] && known[i + W] <= pass ? i + W : -1;
    if (j >= 0) { d[i * 4] = d[j * 4]; d[i * 4 + 1] = d[j * 4 + 1]; d[i * 4 + 2] = d[j * 4 + 2]; known[i] = pass + 1; }
  }
  for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) {
    let sr = 0, sg = 0, sb = 0, sa = 0;
    for (let y = ty * T; y < (ty + 1) * T; y += 2) for (let x = tx * T, i = (y * W + x) * 4; x < (tx + 1) * T; x += 2, i += 8) { const a = d[i + 3]; if (a >= 40) { sr += d[i] * a; sg += d[i + 1] * a; sb += d[i + 2] * a; sa += a; } }
    sa = sa || 1; sr /= sa; sg /= sa; sb /= sa;
    for (let y = ty * T; y < (ty + 1) * T; y++) for (let x = tx * T, i = y * W + x; x < (tx + 1) * T; x++, i++) if (!known[i]) { d[i * 4] = sr; d[i * 4 + 1] = sg; d[i * 4 + 2] = sb; }
  }
}
/** Paint one season's atlas. Exported so tools can inspect the art; returns { canvas (pre-bleed art), data, width, height }. */
export function paintAtlas(season, T = 512) {
  const W = T * COLS, H = T * ROWS, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (let v = 0; v < 8; v++) { g.save(); g.beginPath(); g.rect((v % COLS) * T + 2, ((v / COLS) | 0) * T + 2, T - 4, T - 4); g.clip(); g.translate((v % COLS) * T, ((v / COLS) | 0) * T); g.scale(T / 512, T / 512); drawTree(g, season, v); g.restore(); }
  const img = g.getImageData(0, 0, W, H); bleed(img.data, W, H, T);
  return { canvas: c, data: img.data, width: W, height: H };
}

// ---- material -----------------------------------------------------------------------------------------------------
let tex = null, mat = null, depthMat = null, baseGeo = null, season = null;
const TU = { uTree: { value: null } };
const tileSize = () => (typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 4) ? 384 : 512;
const guessSeason = () => { const m = new Date().getMonth(); return m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn'; };
function ensureAtlas(s) {
  if (tex && season === s) return;
  const a = paintAtlas(s, tileSize()); tex?.dispose();
  tex = new THREE.DataTexture(new Uint8Array(a.data.buffer), a.width, a.height, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 2; tex.needsUpdate = true;
  tex.onUpdate = () => { tex.image.data = null; a.canvas.width = a.canvas.height = 0; };   // drop the CPU copy once it is on the GPU
  tex.userData.bytes = a.width * a.height * 4 * 1.34; season = s; TU.uTree.value = tex;
}

const VERT = (depth) => /* glsl */`
attribute vec4 aTree; attribute vec4 aTree2;          // base xyz + card height | card width, seed, tile, flip
uniform vec3 uWind; uniform float uTime; uniform vec3 uSunDir;
varying vec2 vTuv; varying float vSeed; varying vec3 vN;
${depth ? '' : COMMON_VERT}
void main() {
  vec3 base = aTree.xyz; float H = aTree.w, W = aTree2.x, seed = aTree2.y, x = position.x, y = position.y;
  vec3 toC = cameraPosition - base;
  vec2 f2 = normalize(toC.xz + vec2(1e-4, 0.0)); vec3 f = vec3(f2.x, 0.0, f2.y), rt = vec3(f2.y, 0.0, -f2.x);
  ${depth ? 'vec3 up = vec3(0.0, 1.0, 0.0);' : `
  float tilt = smoothstep(0.34, 0.9, toC.y / max(length(toC), 1.0)) * 0.7;      // seen from above: lean back like trees on a drawn map
  vec3 up = vec3(0.0, cos(tilt), 0.0) - f * sin(tilt);`}
  vec3 wp = base + rt * (x * W) + up * ((y - 0.03) * H);
  float ph = seed * 43.0, s = uWind.z, y2 = y * y;
  float sw = 0.35 + sin(uTime * 1.15 + ph) * 0.6 + sin(uTime * 2.63 + ph * 1.7) * 0.3;        // lean with the wind + slow sway
  wp.xz += uWind.xy * (sw * s * y2 * (0.22 + 0.022 * H));
  wp += rt * (sin(uTime * 3.7 + ph + y * 9.0 + x * 5.0) * s * y * 0.03 * W);                  // crown and twigs flutter; the trunk barely moves
  wp.y += cos(uTime * 3.1 + ph * 2.0 + x * 7.0) * s * y2 * 0.008 * H;
  float tile = aTree2.z, col = mod(tile, ${COLS}.0), row = floor(tile / ${COLS}.0), u = x + 0.5;
  vTuv = vec2((col + (aTree2.w < 0.0 ? 1.0 - u : u)) / ${COLS}.0, (row + 1.0 - y) / ${ROWS}.0); vSeed = seed;
  ${depth ? '' : `vN = normalize(rt * (x * 1.7) + vec3(0.0, (y - 0.55) * 1.5, 0.0) + f * 0.5);
  worldOut(wp, vN);
  vSh = (uShadowMat * vec4(wp + uSunDir * (W * 0.55 + 1.5), 1.0)).xyz;       // sample the shadow map sunward of the card: buildings shade trees, a tree does not stripe itself`}
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const FRAG = /* glsl */`
${COMMON_FRAG}
uniform sampler2D uTree; varying vec2 vTuv; varying float vSeed; varying vec3 vN;
void main() {
  vec4 t = texture2D(uTree, vTuv);
  float lum = dot(t.rgb, vec3(0.3, 0.5, 0.2)), isInk = 1.0 - smoothstep(0.30, 0.46, lum);
  // hashed + hatched coverage (no blending, no sorting): pale washes become pencil hatching; ink is weighted up so pen lines stay whole.
  // (Alpha-to-coverage was tried and dropped: it left paper-white samples in the software renderer and could not be checked on a real GPU.)
  vec2 fc = gl_FragCoord.xy / uPx;
  float hatch = fract((fc.x * 0.8 + fc.y * 0.5) / 3.2 + vnoise(fc * 0.03 + vSeed * 9.0) * 1.6 + vSeed * 7.0);       // loose diagonal pencil hatching
  if (t.a * (1.0 + 1.6 * isInk) * smoothstep(1.2, 4.0, vDist) < 0.1 + 0.8 * mix(hash12(gl_FragCoord.xy + vSeed * 91.0), hatch, 0.6)) discard;
  vec3 base = t.rgb * mix(vec3(0.95, 0.99, 0.93), vec3(1.06, 1.02, 0.92), fract(vSeed * 7.31));
  float n1 = vnoise(vWp.xz * 0.19 + vWp.y * 0.13), n2 = vnoise(vTuv * 90.0), lit;
  vec3 c = wash(base, normalize(vN), vTuv * 30.0, n1, n2, lit);
  c *= 1.0 - uWet * 0.08;
  c = mix(c, uInk, isInk * mix(0.92, 0.55, smoothstep(60.0, 600.0, vDist)));
  gl_FragColor = vec4(finish(c), 1.0);
}`;
const DFRAG = /* glsl */`uniform sampler2D uTree; varying vec2 vTuv; varying float vSeed; varying vec3 vN;
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main(){ if (texture2D(uTree, vTuv).a < 0.2 + 0.5 * h12(gl_FragCoord.xy)) discard; }`;

function setup() {
  const wind = { uWind: U.uWind };
  mat = new THREE.ShaderMaterial({ name: 'trees', vertexShader: VERT(false), fragmentShader: FRAG, side: THREE.DoubleSide, defines: {}, uniforms: { ...COMMON_UNIFORMS, ...TU, ...wind } });
  depthMat = new THREE.ShaderMaterial({ name: 'trees-depth', vertexShader: VERT(true), fragmentShader: DFRAG, side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
    uniforms: { uTree: TU.uTree, ...wind, uTime: U.uTime, uSunDir: U.uSunDir } });
  baseGeo = new THREE.BufferGeometry();                       // one card: 2 columns x 3 rows, so it can bend in the wind
  const p = [], idx = [], NX = 2, NY = 3;
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) p.push(i / NX - 0.5, j / NY, 0);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); baseGeo.setIndex(idx);
}
export const treeMaterial = () => { if (!mat) setup(); return mat; };
export const treeDepthMaterial = () => { if (!mat) setup(); return depthMat; };
export const treeTextureBytes = () => tex ? tex.userData.bytes : 0;

const pickShape = (q, h, s) => {                              // q = crown width / height, s = 0..1 random
  const set = h < 6.5 ? [4, 4, 7, 5] : q < 0.5 ? [3, 3, 2] : q < 0.72 ? [2, 7, 3, 6] : q < 0.95 ? [7, 1, 6, 4, 5, 2] : [0, 1, 5, 6, 0, 7];
  return set[Math.min(set.length - 1, (s * set.length) | 0)];
};
/** trees: Float32Array x6; heightAt(x,z) gives the ground. Returns a Mesh (layer 2 = alpha-tested shadow casters) or null. */
export function makeTrees(trees, heightAt, bounds) {
  if (!mat) setup();
  if (!tex) ensureAtlas(season || guessSeason());
  const n = (trees.length / 6) | 0; if (!n) return null;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => trees[a * 6 + 4] - trees[b * 6 + 4]);  // seed order => density cut is spatially even
  const A = new Float32Array(n * 4), B = new Float32Array(n * 4);
  order.forEach((t, i) => {
    const o = t * 6, x = trees[o], z = trees[o + 1], h = Math.max(3, trees[o + 2]), cr = Math.max(1, trees[o + 3]), seed = trees[o + 4];
    const r = mulberry((seed * 1e6) | 0 ^ (x * 31 + z * 17)), v = pickShape(2 * cr / h, h, r()), V = SHAPES[v];
    const H = h * 512 / ART_H, W = H * Math.min(1.5, Math.max(0.72, (2 * cr / (2 * V.env[2] / 512)) / H));          // real height always; crown width within what the drawing can stretch to
    A.set([x, heightAt(x, z) - 0.1, z, H], i * 4); B.set([W, seed, v, r() < 0.5 ? -1 : 1], i * 4);
  });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', baseGeo.attributes.position); g.setIndex(baseGeo.index);
  g.setAttribute('aTree', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aTree2', new THREE.InstancedBufferAttribute(B, 4));
  g.instanceCount = n; g.boundingBox = bounds.clone(); g.boundingBox.max.y += 38; g.boundingBox.expandByVector(new THREE.Vector3(14, 0, 14)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  const m = new THREE.Mesh(g, mat); m.userData.treeCount = n; m.layers.enable(2); m.matrixAutoUpdate = false; m.renderOrder = 5;   // after the other opaque things: soft coverage then always lies over finished background
  return m;
}
export function setTreeDensity(mesh, density) { mesh.geometry.instanceCount = Math.max(1, Math.round(mesh.userData.treeCount * density)); mesh.userData.triangles = mesh.geometry.instanceCount * TRIS; }
export function updateTrees(env) { if (!mat) return; if (env.season && (tex || season === null) && env.season !== season) { if (tex) ensureAtlas(env.season); else season = env.season; } }
