// Small geometry kit: build many primitive pieces, bake a vertex colour into each,
// merge into one BufferGeometry (one draw call per material role).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const DIRS = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
export function mat(x, y, z, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, _s);
}

export class Bucket {
  constructor() { this.parts = []; }
  add(geom, color, m) {
    let g = geom.index ? geom.toNonIndexed() : geom;
    if (m) g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.parts.push(g);
    return this;
  }
  box(x0, x1, y0, y1, z0, z1, color) {
    return this.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), color, mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  }
  build() { const g = mergeGeometries(this.parts, false); this.parts = []; return g; }
}

/** Triangular prism with ridge along X. */
export function gableX(x0, x1, zc, half, yE, yR) {
  const s = new THREE.Shape(); s.moveTo(-half, 0); s.lineTo(half, 0); s.lineTo(0, yR - yE); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: x1 - x0, bevelEnabled: false });
  return g.applyMatrix4(mat(x0, yE, zc, Math.PI / 2));
}
/** Triangular prism with ridge along Z. */
export function gableZ(z0, z1, xc, half, yE, yR) {
  const s = new THREE.Shape(); s.moveTo(-half, 0); s.lineTo(half, 0); s.lineTo(0, yR - yE); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false });
  return g.applyMatrix4(mat(xc, yE, z0));
}
export function pointedArch(w, h) {
  const r = w / 2, sp = Math.max(0.1, h - w * 0.85), s = new THREE.Shape();
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, sp);
  s.quadraticCurveTo(r, sp + (h - sp) * 0.62, 0, h); s.quadraticCurveTo(-r, sp + (h - sp) * 0.62, -r, sp); s.closePath();
  return s;
}
export function roundArch(w, h) {
  const r = w / 2, s = new THREE.Shape();
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.closePath();
  return s;
}
/** Flat shape placed on a wall plane; dir = which way the wall faces (N/S/E/W); `out` metres proud. */
export function onWall(shape, x, y, z, dir, out = 0.05, depth = 0) {
  const g = depth ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 5 }) : new THREE.ShapeGeometry(shape, 5);
  const ry = DIRS[dir], ox = Math.sin(ry) * out, oz = Math.cos(ry) * out;
  return g.applyMatrix4(mat(x + ox, y, z + oz, ry));
}
export function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
