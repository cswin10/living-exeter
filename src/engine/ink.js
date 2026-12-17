// THE shared material for all baked meshes (chunk buildings, lo blocks, landmarks).
// Ink outlines come from the baked `edge` attribute (shared/edges.mjs): no extra triangles, draw calls or passes.
// Windows, shopfronts, slates and masonry are procedural from `pm.kind` + wall metres (uv), antialiased with fwidth.
import * as THREE from 'three';
import { U, COMMON_UNIFORMS, COMMON_VERT, COMMON_FRAG, pick } from './glsl.js';
import { FASCIA_FIRST, DOOR_INDEX } from './style.js';
import { P, MAX_PALETTE } from '../../shared/palette.mjs';

const VERT = /* glsl */`
attribute vec3 edge; attribute vec4 pm; attribute vec4 wd;
uniform vec3 uPalette[${MAX_PALETTE}];
varying vec3 vEdge; varying vec2 vUv; varying vec3 vN; varying float vShade;
flat varying vec4 vPm; flat varying vec4 vWall; flat varying vec3 vBase;
${COMMON_VERT}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  worldOut(wp.xyz, vN);
  vEdge = edge; vUv = uv * 0.01; vPm = pm; vWall = wd * 0.01;
  vBase = uPalette[int(pm.x + 0.5)]; vShade = pm.y / 200.0;        // palette lookup per vertex, not per pixel; shade may vary across a face
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */`
${COMMON_FRAG}
uniform vec3 uPalette[${MAX_PALETTE}]; uniform float uLit, uShopLit;
varying vec3 vEdge; varying vec2 vUv; varying vec3 vN; varying float vShade;
flat varying vec4 vPm; flat varying vec4 vWall; flat varying vec3 vBase;
vec3 pal(float i) { return uPalette[int(i + 0.5)]; }

// Windows / doors / shopfronts on a wall. u: metres along the wall, v: metres above the building's ground.
void facade(int kind, float seed, float px, float n2, inout vec3 base, inout float inkA, inout float em, inout vec3 emCol) {
  float L = vWall.y - vWall.x, top = vWall.w, u = vUv.x - vWall.x, v = vUv.y;
  if (vWall.z > 1.0) return;                                   // gable / upper fragments: plain wall
  float h1 = hash12(vec2(seed, 7.0)), h2 = hash12(vec2(seed, 19.0));
  float bayT = 2.6 + 0.8 * h1, stT = 2.9 + 0.3 * h2, ww = 1.0, wh = 1.55, sill = 0.95, v0 = 0.0;
  if (kind == 3) { bayT = 3.1 + 0.6 * h1; stT = 3.8 + 0.5 * h2; ww = 1.25; wh = 2.3; sill = 1.0; }
  if (kind == 4) { bayT = 4.2 + 1.2 * h1; stT = 3.6 + 0.6 * h2; ww = 1.15; wh = 1.0; sill = 1.7; }
  float fade = 1.0 - smoothstep(0.10, 0.42, px), fadeLit = 1.0 - smoothstep(0.5, 1.8, px);
  float lw = max(0.016, px * 0.75), wob = (n2 - 0.5) * 0.05;
  vec3 white = pal(${P('white')}.0), glass = mix(pal(${P('glass')}.0), white, 0.42);

  if (kind == 2) {                                             // ---- ground-floor shopfront
    v0 = min(3.3, top - 0.2);
    if (v < v0) {
      float nu = max(1.0, floor(L / 6.0 + 0.5)), unit = L / nu, ui = floor(u / unit), ux = u - (ui + 0.5) * unit;
      if (unit < 1.8) return;
      float hu = hash12(vec2(ui + seed * 1.7, seed + 3.0));
      vec3 fc = uPalette[${FASCIA_FIRST} + int(hu * 5.99)];
      float hw = unit * 0.5, fTop = v0 - 0.12, fBot = v0 - 0.78;
      // fascia band
      vec2 qf = abs(vec2(ux, v - (fTop + fBot) * 0.5)) - vec2(hw - 0.12, (fTop - fBot) * 0.5);
      float sf = max(qf.x, qf.y) + wob * 0.5;
      base = mix(base, mix(fc, white, 0.12), (1.0 - smoothstep(-px, px, sf)) * mix(0.5, 1.0, fade));
      inkA = max(inkA, (1.0 - smoothstep(lw, lw + px, abs(sf))) * 0.8 * fade);
      // glazing + door
      float doorX = (hash12(vec2(ui, seed + 9.0)) < 0.5 ? 0.0 : (hw - 1.05) * (hu < 0.5 ? -1.0 : 1.0));
      vec2 qg = abs(vec2(ux, v - (0.5 + fBot - 0.16) * 0.5)) - vec2(hw - 0.34, (fBot - 0.16 - 0.5) * 0.5);
      vec2 qd = abs(vec2(ux - doorX, v - (0.04 + fBot - 0.16) * 0.5)) - vec2(0.52, (fBot - 0.16 - 0.04) * 0.5);
      float sg = max(qg.x, qg.y) + wob, sdoor = max(qd.x, qd.y) + wob * 0.5, s = min(sg, sdoor);
      float inside = 1.0 - smoothstep(-px, px, s);
      vec3 g = mix(glass, white, 0.25 * smoothstep(0.4, 2.4, v)) * (0.9 + 0.1 * hu);
      base = mix(base, g, inside * mix(0.55, 1.0, fade));
      base = mix(base, mix(fc, white, 0.35), (1.0 - smoothstep(-px, px, max(abs(ux) - hw + 0.3, v - 0.5) )) * (1.0 - inside) * 0.8 * fade); // stall riser
      float mull = abs(fract((ux + hw) / 1.45 + 0.5) - 0.5) * 1.45;
      float lines = max(1.0 - smoothstep(lw, lw + px, abs(s)), (1.0 - smoothstep(lw * 0.7, lw * 0.7 + px, min(mull, abs(sdoor)))) * inside * 0.55);
      lines = max(lines, (1.0 - smoothstep(lw, lw + px, abs(abs(ux) - hw))) * 0.7);    // pilasters between units
      inkA = max(inkA, lines * 0.8 * fade);
      em = max(em, inside * uShopLit * 0.9 * fadeLit); emCol = mix(uGlow, vec3(1.0, 0.93, 0.78), 0.45);
      return;
    }
  }
  float nb = floor(L / bayT + 0.5); if (nb < 1.0) nb = L > 1.7 ? 1.0 : 0.0;
  float hAvail = top - v0 - 0.3, ns = floor(hAvail / stT + 0.5); if (ns < 1.0) ns = hAvail > 2.3 ? 1.0 : 0.0;
  if (nb < 1.0 || ns < 1.0 || v < v0) return;
  float bay = L / nb, st = hAvail / ns, ci = floor(u / bay), si = floor((v - v0) / st);
  if (si >= ns) return;
  float fx = u - (ci + 0.5) * bay, fy = (v - v0) - si * st, hc = hash12(vec2(ci + seed * 3.0, si * 5.0 + seed));
  if (kind == 4 && hc > 0.62) return;
  wh = min(wh, st - sill - 0.35); ww = min(min(ww, bay * 0.46), wh * 0.8);
  bool door = kind != 2 && si < 0.5 && hash12(vec2(ci * 3.0 + 1.0, seed + 3.0)) < (kind == 1 ? 0.34 : 0.12);
  float cy = door ? 1.06 : sill + wh * 0.5, hh = door ? 1.04 : wh * 0.5, hwd = door ? 0.5 : ww * 0.5;
  vec2 q = abs(vec2(fx, fy - cy)) - vec2(hwd, hh);
  float sd = max(q.x, q.y) + wob, inside = 1.0 - smoothstep(-px, px, sd);
  float surround = 1.0 - smoothstep(0.09 - px, 0.09 + px, sd);
  base = mix(base, white, surround * 0.8 * fade);                                      // painted reveal
  vec3 fill = door ? mix(uPalette[${FASCIA_FIRST} + int(hc * 5.99)], pal(${DOOR_INDEX}.0), step(0.6, hc))
                   : mix(glass, white, 0.3 * smoothstep(-hh, hh, fy - cy)) * (0.93 + 0.1 * hc);
  base = mix(base, fill, inside * mix(0.5, 1.0, fade));
  float line = 1.0 - smoothstep(lw, lw + px, abs(sd));
  float bars = door ? 1.0 - smoothstep(lw, lw + px, abs(fy - 1.75)) : 1.0 - smoothstep(lw * 0.6, lw * 0.6 + px, min(abs(fy - cy), abs(fx)));
  line = max(line, bars * inside * 0.5 * (1.0 - smoothstep(0.03, 0.12, px)));
  float sl = max(abs(fy - (cy - hh - 0.11)), abs(fx) - hwd - 0.13 + lw);                // sill stroke
  if (!door) line = max(line, (1.0 - smoothstep(lw, lw + px, sl)) * 0.9);
  inkA = max(inkA, line * 0.82 * fade * (1.0 - 0.75 * smoothstep(0.03, 0.14, px)));
  if (!door) {
    float on = step(hc, uLit);
    em = max(em, on * (inside * 0.95 * fadeLit + exp(-max(sd, 0.0) * 4.0) * 0.16 * (1.0 - inside) * fade));
    emCol = mix(uGlow, vec3(1.0, 0.9, 0.7), fract(hc * 7.3) * 0.6);
  }
}

void main() {
  vec3 n = normalize(vN), an = abs(n);
  vec2 p2 = an.y > 0.6 ? vWp.xz : (an.x > an.z ? vWp.zy : vWp.xy);
  int kind = int(vPm.w + 0.5); float seed = vPm.z;
  vec3 base = vBase * vShade, emCol = uGlow;
  float inkA = 0.0, em = 0.0;
  vec2 fwu = fwidth(vUv); float px = max(max(fwu.x, fwu.y), 1e-4);

  float n1 = vnoise(p2 * 0.19), n2 = vnoise(p2 * 1.4 + 11.0);
  if (kind >= 1 && kind <= 4) facade(kind, seed, px, n2, base, inkA, em, emCol);
  else if (kind == 5) {                                       // roof: broken slate-course strokes following the slope
    float sl = sqrt(max(1.0 - n.y * n.y, 0.0));
    if (sl > 0.2) {
      float c = vWp.y / sl / 0.55 + vnoise(p2 * 0.5) * 0.5, fw = fwidth(c), along = (n.z * vWp.x - n.x * vWp.z) / sl;
      float l = smoothstep(0.42 - fw, 0.42, abs(fract(c) - 0.5)) * smoothstep(0.42, 0.62, vnoise(vec2(along * 0.45, floor(c + 0.5) * 7.13)));
      inkA = l * 0.32 * (1.0 - smoothstep(0.18, 0.5, fw));
    }
  } else if (kind == 6 || kind == 8) {                        // dressed stone: faint broken bed joints + sparse perpends
    if (an.y < 0.5) {
      float c = vWp.y / 0.62, fw = fwidth(c), row = floor(c + 0.5), al = p2.x;
      float l = smoothstep(0.44 - fw, 0.44, abs(fract(c) - 0.5)) * smoothstep(0.38, 0.6, vnoise(vec2(al * 0.4, row * 5.7)));
      float a = al / 1.3 + mod(row, 2.0) * 0.5 + hash12(vec2(row, 3.0)), fa = fwidth(a);
      float pp = smoothstep(0.46 - fa, 0.46, abs(fract(a) - 0.5)) * step(0.72, hash12(vec2(floor(a + 0.5), row))) * step(abs(fract(c + 0.5) - 0.5), 0.42);
      inkA = max(l, pp) * 0.13 * (1.0 - smoothstep(0.08, 0.3, max(fw, fa)));
      base *= 0.985 + 0.03 * hash12(vec2(floor(a + 0.5), row)) * (1.0 - smoothstep(0.1, 0.4, max(fw, fa)));   // block-to-block tone
    }
  } else if (kind == 7) {                                     // glass: pale wash by day, glowing after dark
    base = mix(base, pal(${P('white')}.0), 0.25 + 0.15 * vnoise(p2 * 1.7));
    em = min(1.0, uLit * 2.2) * (0.72 + 0.2 * vnoise(p2 * 0.8 + seed)); emCol = mix(uGlow, vec3(1.0, 0.9, 0.72), 0.3);
  }

  float lit; vec3 c = wash(base, n, p2, n1, n2, lit);
  c *= 1.0 - uWet * (0.10 + 0.08 * max(n.y, 0.0));
  c = mix(c, uSkyTint, uWet * max(n.y, 0.0) * 0.22);
  c = mix(c, emCol, em);

  // ---- baked-edge ink: screen-constant width, hand-varied weight, gaps, fading with distance
  vec3 fe = fwidth(vEdge), d = vEdge / max(fe, vec3(1e-5));
  vec3 keep = 1.0 - smoothstep(0.22, 0.55, fe);              // triangles only a few pixels across: no ink (no black blobs)
  float far = smoothstep(50.0, 420.0, vDist);
  float w = uInkW * mix(1.0, 0.55, far) * (0.5 + 1.0 * n2);
  vec3 l3 = (1.0 - smoothstep(w - 0.6, w + 0.6, d)) * keep;
  float edgeInk = max(l3.x, max(l3.y, l3.z));
  edgeInk *= 1.0 - 0.7 * smoothstep(0.42, 0.62, abs(n1 - n2));            // the pen lifts now and then
  edgeInk *= mix(0.92, 0.38, smoothstep(70.0, 800.0, vDist));
  float pool = 1.0 - smoothstep(0.0, 7.0 * uPx, min(d.x, min(d.y, d.z)));    // wash pools darker beside the line
  c *= 1.0 - pool * 0.05 * (1.0 - far);
  c = mix(c, uInk, max(edgeInk, inkA * (1.0 - em * 0.6)));
  gl_FragColor = vec4(finish(c), 1.0);
}`;

let inkMat = null, depthMat = null;
export function inkMaterial() {
  return inkMat ||= new THREE.ShaderMaterial({ name: 'ink', vertexShader: VERT, fragmentShader: FRAG, defines: {},
    uniforms: { ...COMMON_UNIFORMS, ...pick('uPalette', 'uLit', 'uShopLit') } });
}
/** Depth-only material for the shadow pass (same geometry buffers). */
export function inkDepthMaterial() {
  return depthMat ||= new THREE.ShaderMaterial({ name: 'ink-depth', colorWrite: false, side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2,   // back faces only: lit faces can never self-shadow (no acne at low sun)
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main(){}' });
}
/** Turn a mesh descriptor + container accessor into a THREE.Mesh using the shared ink material. */
export function inkMesh(desc, get) {
  const g = new THREE.BufferGeometry(), a = desc.attrs, pos = get(a.position), nor = get(a.normal), pm = get(a.pm), uv = get(a.uv);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute('edge', new THREE.BufferAttribute(get(a.edge), 3, true));
  g.setAttribute('pm', new THREE.BufferAttribute(pm, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('wd', new THREE.BufferAttribute(wallExtents(pos, nor, pm, uv), 4));
  // bounds straight from the int16 data (cheap), in mesh-local units; the mesh's scale/position place it in the world
  let x0 = 32767, y0 = 32767, z0 = 32767, x1 = -32768, y1 = -32768, z1 = -32768;
  for (let i = 0; i < pos.length; i += 3) { const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  for (const k in g.attributes) g.attributes[k].onUpload(dropArray);   // free the CPU copy once it is on the GPU
  const m = new THREE.Mesh(g, inkMaterial());
  m.position.fromArray(desc.origin); m.scale.setScalar(desc.posScale); m.updateMatrix(); m.updateMatrixWorld(true); m.matrixAutoUpdate = false;
  m.userData.triangles = desc.count / 3; m.layers.enable(1);            // layer 1 = shadow casters
  return m;
}
function dropArray() { this.array = null; }

// Per-wall extents (uMin, uMax, vMin, vMax in cm), so the shader can centre whole bays and storeys on each wall and never
// cut a window in half at a corner or eave. A "wall" = a run of consecutive triangles with the same normal + pm.
function wallExtents(pos, nor, pm, uv) {
  const nv = pm.length / 4, out = new Int16Array(nv * 4);
  let start = 0;
  const flush = (end) => {
    if (end <= start) return; const kind = pm[start * 4 + 3];
    if (kind < 1 || kind > 4) { start = end; return; }
    let a = 32767, b = -32768, c = 32767, d = -32768;
    for (let i = start; i < end; i++) { const u = uv[i * 2], v = uv[i * 2 + 1]; if (u < a) a = u; if (u > b) b = u; if (v < c) c = v; if (v > d) d = v; }
    for (let i = start; i < end; i++) { out[i * 4] = a; out[i * 4 + 1] = b; out[i * 4 + 2] = c; out[i * 4 + 3] = d; }
    start = end;
  };
  for (let t = 3; t < nv; t += 3) {
    const i = t, j = start;
    if (nor[i * 3] !== nor[j * 3] || nor[i * 3 + 1] !== nor[j * 3 + 1] || nor[i * 3 + 2] !== nor[j * 3 + 2] ||
        pm[i * 4] !== pm[j * 4] || pm[i * 4 + 2] !== pm[j * 4 + 2] || pm[i * 4 + 3] !== pm[j * 4 + 3]) flush(t);
  }
  flush(nv);
  return out;
}
