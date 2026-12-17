// Footprint -> walls + hipped roof (straight skeleton). Build-time only.
// straight-skeleton ships a web-only wasm build: give it the globals it probes for.
globalThis.self ??= globalThis; globalThis.window ??= globalThis;
const { SkeletonBuilder } = (await import('straight-skeleton')).default;
let ready = null;
export const initRoofs = () => (ready ??= SkeletonBuilder.init());

export function area(r) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] * r[i][1] - r[i][0] * r[j][1]); return a / 2; }
function dp(pts, eps) { // Douglas-Peucker on open polyline
  if (pts.length < 3) return pts;
  let dm = 0, idx = 0; const [a, b] = [pts[0], pts[pts.length - 1]]; const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((pts[i][0] - a[0]) * dy - (pts[i][1] - a[1]) * dx) / L; if (d > dm) { dm = d; idx = i; } }
  if (dm <= eps) return [a, b];
  return dp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(dp(pts.slice(idx), eps));
}
export function cleanRing(ring, eps = 0.6) {
  let r = ring.slice(); if (r.length > 1 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1]) r.pop();
  r = r.filter((p, i) => { const q = r[(i + r.length - 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  if (r.length < 3) return null;
  // split at farthest pair so DP works on a closed ring
  let far = 0, fd = 0; for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > fd) { fd = d; far = i; } }
  const a = dp(r.slice(0, far + 1), eps), b = dp(r.slice(far).concat([r[0]]), eps);
  r = a.slice(0, -1).concat(b.slice(0, -1));
  return r.length >= 3 ? r : null;
}
/** ring: [[x,z],...] in metres (any winding). Returns {ring (CCW in x,z-as-y), roof:{v:[[x,z,t]], p:[[i..]]}} or null roof. */
export function roofFor(ring) {
  let r = cleanRing(ring); if (!r) return null;
  if (area(r) < 0) r.reverse();
  if (Math.abs(area(r)) < 12) return null;
  let roof = null;
  try {
    const sk = SkeletonBuilder.buildFromPolygon([[...r, r[0]]]);
    if (sk) roof = { v: sk.vertices.map(v => [+v[0].toFixed(2), +v[1].toFixed(2), +v[2].toFixed(2)]), p: sk.polygons };
  } catch { /* fall back to flat */ }
  return { ring: r.map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]), roof };
}

/** Straight skeleton of a polygon with holes. outer: CCW (positive ringArea), inners: CW. Open rings.
 *  Returns { v:[[x,z,t]], p:[[i..]], maxT } or null when CGAL rejects the polygon or the result looks wrong. */
export function skeleton(outer, inners = []) {
  try {
    const sk = SkeletonBuilder.buildFromPolygon([[...outer, outer[0]], ...inners.map(h => [...h, h[0]])]);
    if (!sk || !sk.polygons?.length) return null;
    let maxT = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (const v of sk.vertices) {
      if (!Number.isFinite(v[0]) || !Number.isFinite(v[1]) || !Number.isFinite(v[2]) || v[2] < -1e-6) return null;
      if (v[0] < x0 - 0.5 || v[0] > x1 + 0.5 || v[1] < z0 - 0.5 || v[1] > z1 + 0.5) return null;
      if (v[2] > maxT) maxT = v[2];
    }
    if (maxT <= 0.05 || maxT > Math.min(x1 - x0, z1 - z0) / 2 + 0.5) return null;
    return { v: sk.vertices, p: sk.polygons, maxT };
  } catch { return null; }
}
