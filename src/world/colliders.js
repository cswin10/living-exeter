// Collision against baked wall segments [x1,z1,x2,z2]. Each loaded hi chunk (or landmark) registers one set with its own
// uniform grid, so unloading is O(1). collide() = circle-vs-segments push-out, iterated so corners resolve cleanly.
const CELL = 8;
export class Colliders {
  constructor() { this.sets = new Map(); }
  add(id, segs) {
    if (!segs || segs.length < 4) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < segs.length; i += 2) { const x = segs[i], z = segs[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const nx = Math.max(1, Math.ceil((x1 - x0) / CELL) + 1), nz = Math.max(1, Math.ceil((z1 - z0) / CELL) + 1), cells = new Array(nx * nz);
    for (let s = 0; s < segs.length; s += 4) {
      const ax = segs[s], az = segs[s + 1], bx = segs[s + 2], bz = segs[s + 3];
      const i0 = Math.floor((Math.min(ax, bx) - x0) / CELL), i1 = Math.floor((Math.max(ax, bx) - x0) / CELL), j0 = Math.floor((Math.min(az, bz) - z0) / CELL), j1 = Math.floor((Math.max(az, bz) - z0) / CELL);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (cells[j * nx + i] ||= []).push(s);
    }
    this.sets.set(id, { segs, x0, z0, x1, z1, nx, nz, cells });
  }
  remove(id) { this.sets.delete(id); }
  /** Visit segments near (x,z) within r. fn(segs, offset). */
  near(x, z, r, fn) {
    for (const S of this.sets.values()) {
      if (x + r < S.x0 || x - r > S.x1 || z + r < S.z0 || z - r > S.z1) continue;
      const i0 = Math.max(0, Math.floor((x - r - S.x0) / CELL)), i1 = Math.min(S.nx - 1, Math.floor((x + r - S.x0) / CELL));
      const j0 = Math.max(0, Math.floor((z - r - S.z0) / CELL)), j1 = Math.min(S.nz - 1, Math.floor((z + r - S.z0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = S.cells[j * S.nx + i]; if (c) for (let k = 0; k < c.length; k++) fn(S.segs, c[k]); }
    }
  }
  /** Push a circle out of all solid segments. Returns {x, z, hit}. */
  collide(x, z, r) {
    let hit = false;
    for (let it = 0; it < 5; it++) {
      let moved = false;
      this.near(x, z, r, (s, o) => {
        const ax = s[o], az = s[o + 1], dx = s[o + 2] - ax, dz = s[o + 3] - az, l2 = dx * dx + dz * dz;
        let t = l2 > 1e-9 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        let px = x - (ax + dx * t), pz = z - (az + dz * t); const d2 = px * px + pz * pz;
        if (d2 >= r * r) return;
        let d = Math.sqrt(d2);
        if (d < 1e-5) { const l = Math.sqrt(l2) || 1; px = -dz / l; pz = dx / l; d = 0; } else { px /= d; pz /= d; }
        x += px * (r - d + 1e-3); z += pz * (r - d + 1e-3); moved = hit = true;
      });
      if (!moved) break;
    }
    return { x, z, hit };
  }
  /** Is a circle at (x,z) overlapping any wall? */
  penetrates(x, z, r) {
    let hit = false;
    this.near(x, z, r, (s, o) => {
      if (hit) return; const ax = s[o], az = s[o + 1], dx = s[o + 2] - ax, dz = s[o + 3] - az, l2 = dx * dx + dz * dz;
      let t = l2 > 1e-9 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = x - (ax + dx * t), pz = z - (az + dz * t); if (px * px + pz * pz < r * r) hit = true;
    });
    return hit;
  }
  /** Move from (x0,z0) towards (x1,z1) in sub-steps of at most half the radius, sliding along walls. A sub-step is refused (and the
   *  move ends there) if its push-out would cross a wall or cannot be resolved (acute corners), so nothing can be tunnelled or squeezed into. */
  move(x0, z0, x1, z1, r) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (!(len > 0) || !isFinite(len)) return { x: x0, z: z0, hit: false };
    const n = Math.min(400, Math.max(1, Math.ceil(len / (r * 0.5))));
    let x = x0, z = z0, hit = false;
    for (let i = 0; i < n; i++) {
      const p = this.collide(x + dx / n, z + dz / n, r);
      if (p.hit) { hit = true; if (this.blocked(x, z, p.x, p.z) || this.penetrates(p.x, p.z, r - 0.02)) break; }
      x = p.x; z = p.z;
    }
    return { x, z, hit };
  }
  /** First wall hit along a->b as a fraction 0..1 of the way (1 = clear). */
  raycast(ax, az, bx, bz) {
    let best = 1; const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz); if (len < 1e-6) return 1;
    const n = Math.max(1, Math.ceil(len / 12));                                    // walk the ray in 12 m pieces so each grid query stays small
    for (let i = 0; i < n && best >= 1; i++) {
      const t0 = i / n, t1 = (i + 1) / n, mx = ax + dx * (t0 + t1) / 2, mz = az + dz * (t0 + t1) / 2;
      this.near(mx, mz, len / n / 2 + 0.01, (s, o) => {
        const cx = s[o], cz = s[o + 1], ex = s[o + 2] - cx, ez = s[o + 3] - cz, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) return;
        const t = ((cx - ax) * ez - (cz - az) * ex) / den, u = ((cx - ax) * dz - (cz - az) * dx) / den;
        if (t >= 0 && t <= t1 + 1e-6 && u >= 0 && u <= 1 && t < best) best = t;
      });
    }
    return best;
  }
  /** Does the straight segment a->b cross any wall? (line of sight / spawn checks) */
  blocked(ax, az, bx, bz) {
    let hit = false; const mx = (ax + bx) / 2, mz = (az + bz) / 2, r = Math.hypot(bx - ax, bz - az) / 2 + 0.01;
    this.near(mx, mz, r, (s, o) => {
      if (hit) return; const cx = s[o], cz = s[o + 1], ex = s[o + 2] - cx, ez = s[o + 3] - cz, dx = bx - ax, dz = bz - az, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) return; const t = ((cx - ax) * ez - (cz - az) * ex) / den, u = ((cx - ax) * dz - (cz - az) * dx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) hit = true;
    });
    return hit;
  }
}
