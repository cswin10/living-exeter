// Where the walker may stand. Pure queries on the world (colliders, ground coverage, `walk` ways); no state of its own.
// Rules: inside the mapped area · not in a wall · not in water unless on a mapped way (bridges, quaysides) · not sealed inside a footprint.
const CH = 256, EDGE = 3;       // keep this far inside the edge of the mapped area

export function makeNav(world) {
  const col = world.colliders;
  let bounds = null;
  function area() {
    if (bounds) return bounds; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const c of world.chunks.values()) { x0 = Math.min(x0, c.x); z0 = Math.min(z0, c.z); x1 = Math.max(x1, c.x + CH); z1 = Math.max(z1, c.z + CH); }
    if (!isFinite(x0)) { x0 = z0 = -CH; x1 = z1 = CH; }
    return bounds = { x0, z0, x1, z1 };
  }
  const inArea = (x, z) => world.inArea(x - EDGE, z - EDGE) && world.inArea(x + EDGE, z + EDGE) && world.inArea(x - EDGE, z + EDGE) && world.inArea(x + EDGE, z - EDGE);

  /** Way segments near a point: [ax,az,bx,bz,halfWidth,...] */
  function waysNear(x, z, r) {
    const out = [];
    for (const d of world.hiData()) {
      if (x + r < d.cx * CH || x - r > d.cx * CH + CH || z + r < d.cz * CH || z - r > d.cz * CH + CH) continue;
      for (const w of d.walk) { const p = w.pts, hw = (w.w || 2) / 2;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
          if (Math.min(ax, bx) - r > x || Math.max(ax, bx) + r < x || Math.min(az, bz) - r > z || Math.max(az, bz) + r < z) continue;
          out.push(ax, az, bx, bz, hw);
        } }
    }
    return out;
  }
  function segDist2(x, z, s, o, out) {
    const ax = s[o], az = s[o + 1], dx = s[o + 2] - ax, dz = s[o + 3] - az, l2 = dx * dx + dz * dz;
    let t = l2 > 1e-9 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t, pz = az + dz * t; if (out) { out.x = px; out.z = pz; }
    return (x - px) * (x - px) + (z - pz) * (z - pz);
  }
  function onWay(x, z, extra = 0.6, segs = waysNear(x, z, 8)) {
    for (let o = 0; o < segs.length; o += 5) { const r = segs[o + 4] + extra; if (segDist2(x, z, segs, o) < r * r) return true; }
    return false;
  }
  /** Water that is not under a mapped way. */
  const waterBlocked = (x, z) => world.surfaceClass(x, z) === 3 && !onWay(x, z);
  /** One step's worth of "may I be here?" (walls are handled by world.move). */
  const allowed = (x, z) => inArea(x, z) && world.collidersReady(x, z, 1) && !waterBlocked(x, z);
  const free = (x, z) => inArea(x, z) && !col.penetrates(x, z, 0.45) && !waterBlocked(x, z);

  /** Sealed in? Flood out over a 0.5 m grid; true only if the reachable space runs out (under ~4000 m2) before touching a mapped way. */
  function enclosed(x, z, cap = 16000) {
    const segs = waysNear(x, z, 90); if (onWay(x, z, 0.3, segs)) return false;
    const G = 0.5, seen = new Set([0]), qx = [0], qz = [0];
    for (let h = 0; h < qx.length; h++) {
      const ix = qx[h], iz = qz[h], ax = x + ix * G, az = z + iz * G;
      if (qx.length >= cap || Math.abs(ix) > 170 || Math.abs(iz) > 170) return false;
      for (let k = 0; k < 4; k++) {
        const jx = ix + (k === 0) - (k === 1), jz = iz + (k === 2) - (k === 3), key = jx * 1024 + jz; if (seen.has(key)) continue;
        const bx = x + jx * G, bz = z + jz * G; seen.add(key);
        if (col.blocked(ax, az, bx, bz) || col.penetrates(bx, bz, 0.2) || !world.inArea(bx, bz)) continue;
        if (onWay(bx, bz, 0.3, segs)) return false;
        qx.push(jx); qz.push(jz);
      }
    }
    return true;
  }

  /** Nearest good standing point to (x,z). Needs colliders loaded there (see world.collidersReady). Prefers the point itself, then the
   *  nearest mapped way, then a spiral search; null if nothing within 120 m. */
  function findWalkable(x, z) {
    if (free(x, z) && !enclosed(x, z)) return { x, z, moved: 0 };
    const segs = waysNear(x, z, 160), cand = [], p = {};
    for (let o = 0; o < segs.length; o += 5) {
      const d2 = segDist2(x, z, segs, o, p); cand.push({ d2, x: p.x, z: p.z });
      const mx = (segs[o] + segs[o + 2]) / 2, mz = (segs[o + 1] + segs[o + 3]) / 2; cand.push({ d2: (mx - x) ** 2 + (mz - z) ** 2, x: mx, z: mz });
    }
    cand.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < cand.length && i < 400; i++) { const c = cand[i]; if (world.collidersReady(c.x, c.z, 1) && free(c.x, c.z)) return { x: c.x, z: c.z, moved: Math.sqrt(c.d2) }; }
    let tests = 0;
    for (let r = 1; r <= 120; r += r < 20 ? 1 : 3) { const n = Math.max(8, Math.round(r * 4));
      for (let i = 0; i < n; i++) { const a = i / n * 6.2832, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
        if (!free(cx, cz) || !world.collidersReady(cx, cz, 1)) continue;
        if (tests++ < 10 && enclosed(cx, cz)) continue;
        return { x: cx, z: cz, moved: r }; } }
    return null;
  }
  /** Before the walls are loaded (tapping in the city view): nearest point that is inside the area, not on a roof and not in water. */
  function findRough(x, z) {
    const b = area(); x = Math.min(b.x1 - EDGE - 1, Math.max(b.x0 + EDGE + 1, x)); z = Math.min(b.z1 - EDGE - 1, Math.max(b.z0 + EDGE + 1, z));
    const ok = (px, pz) => inArea(px, pz) && world.surfaceClass(px, pz) !== 3 && world.topAt(px, pz, 1) === -Infinity;
    if (ok(x, z)) return { x, z };
    for (let r = 2; r <= 300; r += r < 40 ? 2 : 6) { const n = Math.max(8, Math.round(r * 2));
      for (let i = 0; i < n; i++) { const a = i / n * 6.2832, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r; if (ok(cx, cz)) return { x: cx, z: cz }; } }
    return { x, z };
  }
  return { area, inArea, onWay, waterBlocked, allowed, free, enclosed, findWalkable, findRough };
}
