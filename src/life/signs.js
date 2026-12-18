// Plain name signs: real street names (white plates, as on British streets) and real place names from OpenStreetMap
// (cream boards). Text only, no logos. One draw call and one small canvas atlas for the nearest signs.
import * as THREE from 'three';
import { COMMON_VERT, COMMON_FRAG, COMMON_UNIFORMS } from '../engine/glsl.js';

const SLOTS = 48, COLS = 2, ROWS = SLOTS / COLS, CW = 512, CH = 42, RANGE = 85;
let mesh, mat, tex, canvas, ctx, key = '', last = -9;

export function init(app) {
  canvas = document.createElement('canvas'); canvas.width = CW * COLS; canvas.height = 1024; ctx = canvas.getContext('2d');
  tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  mat = new THREE.ShaderMaterial({ name: 'signs', uniforms: { ...COMMON_UNIFORMS, uMap: { value: tex } },
    vertexShader: /* glsl */`
      attribute vec3 aInfo; varying vec2 vUv; varying vec3 vInfo; varying vec3 vN;
      ${COMMON_VERT}
      void main() { vUv = uv; vInfo = aInfo; vN = normal; worldOut(position, normal); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      ${COMMON_FRAG}
      uniform sampler2D uMap; varying vec2 vUv; varying vec3 vInfo; varying vec3 vN;
      void main() {
        vec3 plate = vInfo.x > 1.5 ? uInk * 1.6 : vInfo.x > 0.5 ? vec3(0.93, 0.89, 0.78) : vec3(0.96, 0.96, 0.93);
        vec3 c = vInfo.x < 1.5 ? texture2D(uMap, vUv).rgb : plate;
        float lit = 0.55 + 0.45 * smoothstep(-0.2, 0.5, dot(normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), uSunDir));
        c *= mix(uShadeCol, uSunCol, lit); c = mix(c, c * 1.35 + 0.04, uNight * 0.5);       // stay legible after dark
        gl_FragColor = vec4(finish(c), 1.0);
      }` });
  mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = 'signs'; mesh.visible = false;
  app.scene.add(mesh);
}

function drawSlot(i, label) {
  const x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH, street = label.kind === 'street';
  ctx.fillStyle = street ? '#f5f5ee' : '#ede3c6'; ctx.fillRect(x, y, CW, CH);
  const text = street ? label.t.toUpperCase() : label.t;
  ctx.font = street ? '700 25px "Helvetica Neue", Arial, sans-serif' : '600 25px Georgia, "Times New Roman", serif';
  let w = ctx.measureText(text).width; const max = CW - 28, sx = w > max ? max / w : 1; w = Math.min(w, max);
  const pw = w + 26;                                                   // plate width in pixels (left-aligned in the slot)
  ctx.strokeStyle = street ? '#1d1d22' : '#4a4038'; ctx.lineWidth = street ? 3 : 2; ctx.strokeRect(x + 3, y + 3, pw - 6, CH - 6);
  ctx.fillStyle = street ? '#16161a' : '#3a322c'; ctx.textBaseline = 'middle'; ctx.save(); ctx.translate(x + 13, y + CH / 2 + 1); ctx.scale(sx, 1); ctx.fillText(text, 0, 0); ctx.restore();
  return { u0: x / canvas.width, u1: (x + pw) / canvas.width, v0: 1 - (y + CH) / canvas.height, v1: 1 - y / canvas.height, aspect: pw / CH };
}

function rebuild(app, list) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const pos = [], nor = [], uv = [], info = [], idx = []; let n = 0;
  const quad = (c, r, u, nx, nz, s, kind) => {   // c centre, r right vector (half), u up half-height
    const b = n; for (const [a, d, U, V] of [[-1, -1, s.u0, s.v0], [1, -1, s.u1, s.v0], [1, 1, s.u1, s.v1], [-1, 1, s.u0, s.v1]]) { pos.push(c[0] + r[0] * a, c[1] + u * d, c[2] + r[1] * a); nor.push(nx, 0, nz); uv.push(U, V); info.push(kind, 0, 0); n++; }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  list.forEach((l, i) => {
    const s = drawSlot(i, l), street = l.kind === 'street', h = street ? 0.4 : 0.4, w = Math.min(h * s.aspect, 4.2), hh = w / s.aspect;
    const nx = Math.sin(l.ry), nz = Math.cos(l.ry), rx = nz, rz = -nx;            // quad front (+z) turned by ry about y
    const y = street ? l.y - 1.25 : l.y, c = [l.x + nx * 0.06, y, l.z + nz * 0.06];
    quad(c, [rx * w / 2, rz * w / 2], hh / 2, nx, nz, s, street ? 0 : 1);
    if (street) quad([l.x - nx * 0.06, y, l.z - nz * 0.06], [-rx * w / 2, -rz * w / 2], hh / 2, -nx, -nz, s, 0);     // readable from both sides
    if (street) for (const e of [-0.8, 0.8]) {                                        // two short posts, like a pavement nameplate
      const px = l.x + rx * w / 2 * e, pz = l.z + rz * w / 2 * e, g = app.world.heightAt(px, pz);
      for (const f of [1, -1]) quad([px, (g + y + hh / 2) / 2, pz], [rx * 0.035 * f, rz * 0.035 * f], (y + hh / 2 - g) / 2, nx * f, nz * f, s, 2);
    }
  });
  const g = mesh.geometry; g.dispose(); const ng = mesh.geometry = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ng.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3)); ng.setIndex(idx);
  tex.needsUpdate = true; mesh.visible = list.length > 0;
}

export function update(dt, app) {
  if (!mesh || !app.world) return; const t = app.time || 0; if (t - last < 0.8) return; last = t;
  if ((app.viewHeight || 0) > 120) { mesh.visible = false; key = ''; return; }
  const p = app.player || {}, fx = p.x ?? app.world.focus.x, fz = p.z ?? app.world.focus.z, all = [];
  for (const d of app.world.hiData()) for (const l of d.labels || []) { const dd = Math.hypot(l.x - fx, l.z - fz); if (dd < RANGE) all.push([dd, l]); }
  all.sort((a, b) => a[0] - b[0]); const list = all.slice(0, SLOTS).map(a => a[1]);
  const k = list.map(l => l.t + '|' + l.x + '|' + l.z).sort().join(';'); if (k === key) { mesh.visible = list.length > 0; return; }
  key = k; rebuild(app, list);
}
