// 2D geometry helpers for the build pipeline. Points are [x,z]; rings are open (no duplicated closing point).
export const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
export const ringBBox = (r, b = [Infinity, Infinity, -Infinity, -Infinity]) => { for (const p of r) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; } return b; };
export function ringCentroid(r) {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]; a += f; cx += (r[j][0] + r[i][0]) * f; cz += (r[j][1] + r[i][1]) * f; }
  if (Math.abs(a) < 1e-9) { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; }
  return [cx / (3 * a), cz / (3 * a)];
}
export function pointInRing(x, z, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const zi = r[i][1], zj = r[j][1];
    if ((zi > z) !== (zj > z) && x < (r[j][0] - r[i][0]) * (z - zi) / (zj - zi) + r[i][0]) inside = !inside;
  }
  return inside;
}
/** poly = {outer, inners} */
export function pointInPoly(x, z, poly) {
  if (!pointInRing(x, z, poly.outer)) return false;
  for (const h of poly.inners) if (pointInRing(x, z, h)) return false;
  return true;
}
/** A point guaranteed to be inside the polygon (centroid if it is inside, else middle of the widest scanline span). */
export function interiorPoint(poly) {
  const c = ringCentroid(poly.outer);
  if (pointInPoly(c[0], c[1], poly)) return c;
  const b = ringBBox(poly.outer); let best = null, bw = 0;
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const z = b[1] + (b[3] - b[1]) * f + 1e-4, xs = [];
    for (const r of [poly.outer, ...poly.inners]) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const zi = r[i][1], zj = r[j][1]; if ((zi > z) !== (zj > z)) xs.push((r[j][0] - r[i][0]) * (z - zi) / (zj - zi) + r[i][0]);
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > bw) { bw = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, z]; }
    if (best && f === 0.5) break;
  }
  return best || c;
}
export function distPointSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
export function closestOnSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + dx * t, z = az + dz * t; return { x, z, t, d: Math.hypot(px - x, pz - z) };
}
export function distToRing(x, z, r) { let d = Infinity; for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, distPointSeg(x, z, r[j][0], r[j][1], r[i][0], r[i][1])); return d; }

// ---- simplification -------------------------------------------------------------------------------------------
function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop(); const a = pts[s], b = pts[e]; let dm = 0, idx = -1;
    for (let i = s + 1; i < e; i++) { const d = distPointSeg(pts[i][0], pts[i][1], a[0], a[1], b[0], b[1]); if (d > dm) { dm = d; idx = i; } }
    if (dm > eps && idx > 0) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
export const simplifyLine = dp;
/** Simplify a closed ring; returns null when it degenerates. Removes duplicate/collinear points. */
export function simplifyRing(ring, eps) {
  let r = ring.slice();
  if (r.length > 1 && Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < 1e-6) r.pop();
  r = r.filter((p, i) => { const q = r[(i + r.length - 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  if (r.length < 3) return null;
  // start DP at the two mutually farthest-ish points so the closed ring is handled symmetrically
  let i0 = 0; { let m = -Infinity; for (let i = 0; i < r.length; i++) { const v = r[i][0] * 0.7071 + r[i][1] * 0.7133; if (v > m) { m = v; i0 = i; } } }
  r = r.slice(i0).concat(r.slice(0, i0));
  let far = 0, fd = 0; for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > fd) { fd = d; far = i; } }
  const a = dp(r.slice(0, far + 1), eps), b = dp(r.slice(far).concat([r[0]]), eps);
  r = a.slice(0, -1).concat(b.slice(0, -1));
  // drop collinear leftovers at the two seams
  for (let pass = 0; pass < 2 && r.length > 3; pass++) r = r.filter((p, i) => {
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length];
    return distPointSeg(p[0], p[1], a[0], a[1], b[0], b[1]) > Math.min(eps, 0.08) || Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6;
  });
  return r.length >= 3 && Math.abs(ringArea(r)) > 0.5 ? r : null;
}
function segsCross(a, b, c, d) { // proper intersection (shared endpoints do not count)
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return ((o1 > 1e-9 && o2 < -1e-9) || (o1 < -1e-9 && o2 > 1e-9)) && ((o3 > 1e-9 && o4 < -1e-9) || (o3 < -1e-9 && o4 > 1e-9));
}
export function ringSelfIntersects(r) {
  const n = r.length; if (n > 400) return false;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (segsCross(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n])) return true; }
  return false;
}

// ---- triangulation (ear clipping, holes bridged) -----------------------------------------------------------
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function inTri(p, a, b, c) { const d1 = cross(a, b, p), d2 = cross(b, c, p), d3 = cross(c, a, p); return d1 >= -1e-12 && d2 >= -1e-12 && d3 >= -1e-12; }
/** Triangulate a simple ring (any winding). Returns array of [a,b,c] point triples wound like a positive-area ring. */
export function earclip(ring) {
  let pts = ring.slice(); if (ringArea(pts) < 0) pts.reverse();
  const out = []; let guard = pts.length * pts.length + 10;
  while (pts.length > 3 && guard-- > 0) {
    let done = false, bestI = -1, bestA = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length], cr = cross(a, b, c);
      if (cr <= 1e-10) { if (Math.abs(cr) <= 1e-10) { pts.splice(i, 1); done = true; break; } continue; } // collinear: drop
      let ok = true;
      for (let k = 0; k < pts.length; k++) { const p = pts[k]; if (p === a || p === b || p === c) continue;
        if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue;
        if (inTri(p, a, b, c)) { ok = false; break; } }
      if (ok) { out.push([a, b, c]); pts.splice(i, 1); done = true; break; }
      if (cr > bestA) { bestA = cr; bestI = i; }
    }
    if (!done) { // degenerate input: clip the most convex corner anyway so we always terminate
      if (bestI < 0) break; const i = bestI; out.push([pts[(i + pts.length - 1) % pts.length], pts[i], pts[(i + 1) % pts.length]]); pts.splice(i, 1);
    }
  }
  if (pts.length === 3 && Math.abs(cross(pts[0], pts[1], pts[2])) > 1e-10) out.push([pts[0], pts[1], pts[2]]);
  return out;
}
/** Triangulate polygon with holes. Result triangles are wound with positive ringArea (CCW in x,z maths sense). */
export function triangulate(outer, inners = []) {
  let ring = outer.slice(); if (ringArea(ring) < 0) ring.reverse();
  const holes = inners.filter(h => h && h.length >= 3).map(h => { const r = h.slice(); if (ringArea(r) > 0) r.reverse(); return r; });
  holes.sort((a, b) => Math.max(...b.map(p => p[0])) - Math.max(...a.map(p => p[0])));
  for (let hi = 0; hi < holes.length; hi++) {
    const h = holes[hi]; let best = null;
    const cand = [];
    for (let i = 0; i < h.length; i++) for (let j = 0; j < ring.length; j++) cand.push([(h[i][0] - ring[j][0]) ** 2 + (h[i][1] - ring[j][1]) ** 2, i, j]);
    cand.sort((a, b) => a[0] - b[0]);
    const blockers = [ring, ...holes.slice(hi)];
    for (const [, i, j] of cand.slice(0, 400)) {
      const a = h[i], b = ring[j]; let ok = true;
      for (const r of blockers) { for (let k = 0, m = r.length - 1; k < r.length; m = k++) if (segsCross(a, b, r[m], r[k])) { ok = false; break; } if (!ok) break; }
      if (ok) { best = [i, j]; break; }
    }
    if (!best) continue; // could not bridge: ignore the hole (roof covers the courtyard)
    const [i, j] = best;
    ring = ring.slice(0, j + 1).concat(h.slice(i), h.slice(0, i + 1), [ring[j]], ring.slice(j + 1));
  }
  return earclip(ring);
}

// ---- spatial index -------------------------------------------------------------------------------------------
export class Grid {
  constructor(cell = 32) { this.cell = cell; this.map = new Map(); }
  _k(i, j) { return i * 65536 + j; }
  insertBBox(x0, z0, x1, z1, item) {
    const c = this.cell;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
      const k = this._k(i + 4096, j + 4096); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(item);
    }
  }
  at(x, z) { return this.map.get(this._k(Math.floor(x / this.cell) + 4096, Math.floor(z / this.cell) + 4096)) || EMPTY; }
  /** unique items whose cells intersect the box */
  query(x0, z0, x1, z1) {
    const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(z0 / c), j1 = Math.floor(z1 / c);
    if (i0 === i1 && j0 === j1) return this.map.get(this._k(i0 + 4096, j0 + 4096)) || EMPTY;
    const s = new Set();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.map.get(this._k(i + 4096, j + 4096)); if (a) for (const it of a) s.add(it); }
    return [...s];
  }
}
const EMPTY = [];

// ---- polyline helpers ------------------------------------------------------------------------------------------
export const lineLength = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };
/** point + unit tangent at distance d along the polyline */
export function pointAlong(pts, d) {
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (d <= l || i === pts.length - 1) { const t = l > 0 ? Math.min(1, Math.max(0, d / l)) : 0, tx = l > 0 ? (pts[i][0] - pts[i - 1][0]) / l : 1, tz = l > 0 ? (pts[i][1] - pts[i - 1][1]) / l : 0;
      return { x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, z: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t, tx, tz }; }
    d -= l;
  }
  return { x: pts[0][0], z: pts[0][1], tx: 1, tz: 0 };
}
/** Clip a polyline to an axis-aligned box; returns array of polylines. */
export function clipLine(pts, x0, z0, x1, z1) {
  const out = []; let cur = null;
  for (let i = 1; i < pts.length; i++) {
    let [ax, az] = pts[i - 1], [bx, bz] = pts[i]; let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az; let ok = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } } else { const r = q / p; if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; } }
    }
    if (!ok || t1 - t0 <= 1e-9) { if (cur) { out.push(cur); cur = null; } continue; }
    const s = [ax + dx * t0, az + dz * t0], e = [ax + dx * t1, az + dz * t1];
    if (!cur) cur = [s]; else if (t0 > 0) { out.push(cur); cur = [s]; }
    cur.push(e);
    if (t1 < 1) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out.filter(l => l.length >= 2);
}
/** deterministic hash -> uint32 */
export function hash32(n) { let h = (Number(n) % 4294967296) >>> 0; h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return h >>> 0; }
export function rng(seed) { let s = hash32(seed) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
