// Tiny binary-mask rasteriser (supersampled coverage for the ground PNGs and the debug overview).
export class Mask {
  /** W x H cells; cell (i,j) centre = (x0 + (i+.5)*s, z0 + (j+.5)*s) */
  constructor(W, H, x0, z0, s) { this.W = W; this.H = H; this.x0 = x0; this.z0 = z0; this.s = s; this.d = new Uint8Array(W * H); }
  /** even-odd fill of a set of rings */
  fillRings(rings, v = 1) {
    const { W, H, x0, z0, s, d } = this; let zmin = Infinity, zmax = -Infinity;
    for (const r of rings) for (const p of r) { if (p[1] < zmin) zmin = p[1]; if (p[1] > zmax) zmax = p[1]; }
    const j0 = Math.max(0, Math.floor((zmin - z0) / s - 0.5)), j1 = Math.min(H - 1, Math.ceil((zmax - z0) / s - 0.5));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) * s; xs.length = 0;
      for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
        const zi = r[i][1], zk = r[k][1]; if ((zi > z) !== (zk > z)) xs.push((r[k][0] - r[i][0]) * (z - zi) / (zk - zi) + r[i][0]);
      }
      if (xs.length < 2) continue; xs.sort((a, b) => a - b);
      for (let n = 0; n + 1 < xs.length; n += 2) {
        const a = Math.max(0, Math.ceil((xs[n] - x0) / s - 0.5)), b = Math.min(W - 1, Math.floor((xs[n + 1] - x0) / s - 0.5));
        if (b >= a) d.fill(v, j * W + a, j * W + b + 1);
      }
    }
  }
  /** round-capped thick segment */
  seg(ax, az, bx, bz, hw, v = 1) {
    const { W, H, x0, z0, s, d } = this;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw - x0) / s)), i1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + hw - x0) / s));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw - z0) / s)), j1 = Math.min(H - 1, Math.ceil((Math.max(az, bz) + hw - z0) / s));
    if (i1 < i0 || j1 < j0) return;
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, h2 = hw * hw;
    for (let j = j0; j <= j1; j++) { const z = z0 + (j + 0.5) * s;
      for (let i = i0; i <= i1; i++) { const x = x0 + (i + 0.5) * s;
        let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = x - ax - dx * t, ez = z - az - dz * t; if (ex * ex + ez * ez <= h2) d[j * W + i] = v; } }
  }
  line(pts, hw, v = 1) { for (let i = 1; i < pts.length; i++) this.seg(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], hw, v); }
  /** box-filter down by factor f -> Uint8Array (W/f * H/f) of 0..255 coverage */
  down(f) {
    const w = this.W / f, h = this.H / f, out = new Uint8Array(w * h), k = 255 / (f * f);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let n = 0; for (let b = 0; b < f; b++) { const o = (j * f + b) * this.W + i * f; for (let a = 0; a < f; a++) n += this.d[o + a]; } out[j * w + i] = Math.round(n * k); }
    return out;
  }
}
