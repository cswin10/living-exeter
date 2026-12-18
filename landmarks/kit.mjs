// Build-time modelling kit for landmarks. Pieces are three.js geometries tagged with a palette KEY
// (shared/palette.mjs) and a shader `kind` (see ARCHITECTURE.md). Output is baked by tools/build-landmarks.mjs.
import * as THREE from 'three';
import { P } from '../shared/palette.mjs';
export { THREE };

export const DIRS = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1);
export function mat(x, y, z, ry = 0, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, _s);
}
const KIND = { lead: 5, slate: 5, slate_dark: 5, slate_blue: 5, clay_tile: 5, roof_flat: 5, copper_green: 5, glass: 7, glass_dark: 7 };
const PLAIN = new Set(['door', 'void', 'wood_dark', 'wood_light', 'iron', 'gold', 'white', 'figure', 'timber_black', 'timber_oak', 'boat_hull', 'rope']);
export const kindFor = (key) => KIND[key] ?? (PLAIN.has(key) || key.startsWith('fascia') ? 0 : 6);

export class Kit {
  constructor(detail = true) { this.detail = detail; this.pos = []; this.nrm = []; this.pm = []; this.n = 0; this._seed = 1; }
  /** geom: any BufferGeometry; key: palette key; m: Matrix4 (optional); opts: {kind, shade (200 neutral), seed} */
  add(geom, key, m, opts = {}) {
    let g = geom.index ? geom.toNonIndexed() : geom;
    if (m) g = g.clone().applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position, nn = g.attributes.normal, idx = P(key), kind = opts.kind ?? kindFor(key);
    const seed = opts.seed ?? ((this._seed = (this._seed * 73 + 17) % 251));
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nrm.push(nn.getX(i), nn.getY(i), nn.getZ(i));
      this.pm.push(idx, opts.shade ?? 200, seed, kind);
    }
    this.n += p.count; return this;
  }
  box(x0, x1, y0, y1, z0, z1, key, opts) {
    return this.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), key, mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), opts);
  }
  /** Box rotated about Y around its own centre. */
  rbox(cx, cy, cz, sx, sy, sz, ry, key, opts) { return this.add(new THREE.BoxGeometry(sx, sy, sz), key, mat(cx, cy, cz, ry), opts); }
}

const tri = (half, rise) => { const s = new THREE.Shape(); s.moveTo(-half, 0); s.lineTo(half, 0); s.lineTo(0, rise); s.closePath(); return s; };
/** Triangular prism (gable roof) with ridge along X. */
export const gableX = (x0, x1, zc, half, yE, yR) => new THREE.ExtrudeGeometry(tri(half, yR - yE), { depth: x1 - x0, bevelEnabled: false }).applyMatrix4(mat(x0, yE, zc, Math.PI / 2));
/** Triangular prism with ridge along Z. */
export const gableZ = (z0, z1, xc, half, yE, yR) => new THREE.ExtrudeGeometry(tri(half, yR - yE), { depth: z1 - z0, bevelEnabled: false }).applyMatrix4(mat(xc, yE, z0));
/** Thin triangular gable wall in the plane facing dir, base centre at (x,y,z). */
export const gableWall = (x, y, z, dir, half, rise, thick = 0.5) => new THREE.ExtrudeGeometry(tri(half, rise), { depth: thick, bevelEnabled: false }).applyMatrix4(mat(x, y, z, DIRS[dir]));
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
export function rect(w, h) { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath(); return s; }
/** Flat (or extruded) shape placed on a wall plane; dir = the way the wall faces; `out` metres proud of (x,y,z). */
export function onWall(shape, x, y, z, dir, out = 0.05, depth = 0, segs = 5) {
  const g = depth ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: segs }) : new THREE.ShapeGeometry(shape, segs);
  const ry = typeof dir === 'number' ? dir : DIRS[dir], ox = Math.sin(ry) * out, oz = Math.cos(ry) * out;
  return g.applyMatrix4(mat(x + ox, y, z + oz, ry));
}
export function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
/** Vertical prism: plan ring [[x,z],...] (model frame) extruded from y0 up to y1. */
export function prism(ring, y0, y1) {
  const s = new THREE.Shape(); ring.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }).applyMatrix4(mat(0, y0, 0, 0, -Math.PI / 2));
}
/** Flat polygon from 3D points [[x,y,z],...] (fan-triangulated, convex); `up` = rough direction its normal should face. */
export function poly3(pts, up = [0, 1, 0]) {
  const v = pts.map(p => new THREE.Vector3(...p)), n = new THREE.Vector3().crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0]));
  if (n.dot(new THREE.Vector3(...up)) < 0) v.reverse();
  const a = []; for (let i = 1; i < v.length - 1; i++) a.push(v[0], v[i], v[i + 1]);
  const g = new THREE.BufferGeometry().setFromPoints(a); g.computeVertexNormals(); return g;
}
