// Mesh accumulation for baked chunks: non-indexed triangles with position / normal / edge / pm / uv (see ARCHITECTURE.md).
import { bakeEdges } from '../../shared/edges.mjs';

export const POS_SCALE = 0.02;
const q = (v) => Math.round(v * 50) / 50; // snap to the 2 cm storage grid so edge welding is exact

export class MeshBuilder {
  constructor() { this.pos = []; this.pm = []; this.uv = []; this.edges = []; this._start = 0; this.tris = 0; }
  /**
   * a,b,c: [x,y,z]. want: [nx,ny,nz] the side the face must point to (triangle is flipped if needed).
   * pal, kind, seed: bytes. sh: shade (number or [sa,sb,sc]). uv: [[u,v],[u,v],[u,v]] in metres or null.
   */
  tri(a, b, c, want, pal, kind, seed, sh = 200, uv = null) {
    const A = [q(a[0]), q(a[1]), q(a[2])], B = [q(b[0]), q(b[1]), q(b[2])], C = [q(c[0]), q(c[1]), q(c[2])];
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-9) return; // degenerate after snapping
    const flip = want && (nx * want[0] + ny * want[1] + nz * want[2]) < 0;
    const V = flip ? [A, C, B] : [A, B, C];
    const S = typeof sh === 'number' ? [sh, sh, sh] : (flip ? [sh[0], sh[2], sh[1]] : sh);
    const U = uv ? (flip ? [uv[0], uv[2], uv[1]] : uv) : null;
    for (let i = 0; i < 3; i++) {
      this.pos.push(V[i][0], V[i][1], V[i][2]);
      this.pm.push(pal, Math.max(0, Math.min(255, Math.round(S[i]))), seed & 255, kind);
      if (U) this.uv.push(U[i][0], U[i][1]); else this.uv.push(0, 0);
    }
    this.tris++;
  }
  quad(a, b, c, d, want, pal, kind, seed, sh = 200, uv = null) { // a-b-c-d around the quad
    const s = typeof sh === 'number' ? [sh, sh, sh, sh] : sh;
    this.tri(a, b, c, want, pal, kind, seed, [s[0], s[1], s[2]], uv && [uv[0], uv[1], uv[2]]);
    this.tri(a, c, d, want, pal, kind, seed, [s[0], s[2], s[3]], uv && [uv[0], uv[2], uv[3]]);
  }
  /** Close the current object: bake its ink edges independently of its neighbours. */
  endObject(thresholdDeg = 28) {
    const n = this.pos.length - this._start; if (n <= 0) return;
    const e = bakeEdges(Float32Array.from(this.pos.slice(this._start)), thresholdDeg);
    this.edges.push(e); this._start = this.pos.length;
  }
  get count() { return this.pos.length / 3; }
  /** -> { desc (mesh descriptor without buffer names resolved), buffers } */
  finish(name, origin, prefix = name) {
    this.endObject();
    const n = this.count, position = new Int16Array(n * 3), normal = new Int8Array(n * 3), edge = new Uint8Array(n * 3), pm = Uint8Array.from(this.pm), uv = new Int16Array(n * 2);
    let o = 0; for (const e of this.edges) { edge.set(e, o); o += e.length; }
    if (o !== n * 3) throw new Error(`mesh ${name}: edge buffer mismatch ${o} vs ${n * 3}`);
    for (let i = 0; i < n * 3; i++) {
      const v = Math.round((this.pos[i] - origin[i % 3]) / POS_SCALE);
      if (v < -32768 || v > 32767) throw new Error(`mesh ${name}: position out of int16 range (${this.pos[i]} vs origin ${origin[i % 3]})`);
      position[i] = v;
    }
    for (let t = 0; t < n / 3; t++) {
      const p = t * 9, P = this.pos;
      const ux = P[p + 3] - P[p], uy = P[p + 4] - P[p + 1], uz = P[p + 5] - P[p + 2], vx = P[p + 6] - P[p], vy = P[p + 7] - P[p + 1], vz = P[p + 8] - P[p + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
      nx = Math.round(nx / l * 127); ny = Math.round(ny / l * 127); nz = Math.round(nz / l * 127);
      for (let c = 0; c < 3; c++) { normal[p + c * 3] = nx; normal[p + c * 3 + 1] = ny; normal[p + c * 3 + 2] = nz; }
    }
    for (let i = 0; i < n * 2; i++) uv[i] = Math.max(-32768, Math.min(32767, Math.round(this.uv[i] * 100)));
    const b = (s) => `${prefix}_${s}`;
    return {
      desc: { name, count: n, origin, posScale: POS_SCALE, attrs: { position: b('position'), normal: b('normal'), edge: b('edge'), pm: b('pm'), uv: b('uv') } },
      buffers: { [b('position')]: position, [b('normal')]: normal, [b('edge')]: edge, [b('pm')]: pm, [b('uv')]: uv },
    };
  }
}
