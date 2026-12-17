// Cheap ink outlines: bake, per triangle corner, a barycentric "distance to drawable edge" attribute.
// An edge is drawable when it is a boundary or a crease sharper than `thresholdDeg`.
// For edges that must NOT be drawn, that barycentric component is set to 1 on all three corners, so the
// fragment shader (min component near 0 => ink) never sees it. Zero extra triangles, zero extra draw calls.
// pos: Float32Array of non-indexed triangles (9 floats per tri). Returns Uint8Array (3 per vertex, 0..255).
// groups (optional Uint8/Uint16 per vertex): an edge between different group ids is always drawn.
export function bakeEdges(pos, thresholdDeg = 28, groups = null) {
  const nTri = pos.length / 9, out = new Uint8Array(nTri * 9), nrm = new Float32Array(nTri * 3);
  const cosT = Math.cos(thresholdDeg * Math.PI / 180), Q = 200; // 5 mm weld
  const key = (i) => `${Math.round(pos[i] * Q)},${Math.round(pos[i + 1] * Q)},${Math.round(pos[i + 2] * Q)}`;
  const map = new Map(), vk = new Array(nTri * 3);
  for (let t = 0; t < nTri; t++) {
    const o = t * 9, ax = pos[o], ay = pos[o + 1], az = pos[o + 2];
    const ux = pos[o + 3] - ax, uy = pos[o + 4] - ay, uz = pos[o + 5] - az, vx = pos[o + 6] - ax, vy = pos[o + 7] - ay, vz = pos[o + 8] - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nrm[t * 3] = nx / l; nrm[t * 3 + 1] = ny / l; nrm[t * 3 + 2] = nz / l;
    for (let c = 0; c < 3; c++) vk[t * 3 + c] = key(o + c * 3);
    for (let e = 0; e < 3; e++) { // edge e joins corner e and (e+1)%3; it is OPPOSITE corner (e+2)%3
      const a = vk[t * 3 + e], b = vk[t * 3 + (e + 1) % 3]; if (a === b) continue;
      const k = a < b ? a + '|' + b : b + '|' + a; let arr = map.get(k); if (!arr) map.set(k, arr = []); arr.push(t * 3 + e);
    }
  }
  const hard = new Uint8Array(nTri * 3);
  for (const arr of map.values()) {
    let h = arr.length !== 2;
    if (!h) { const t0 = (arr[0] / 3) | 0, t1 = (arr[1] / 3) | 0;
      h = nrm[t0 * 3] * nrm[t1 * 3] + nrm[t0 * 3 + 1] * nrm[t1 * 3 + 1] + nrm[t0 * 3 + 2] * nrm[t1 * 3 + 2] < cosT;
      if (!h && groups) h = groups[t0 * 3] !== groups[t1 * 3]; }
    if (arr.length > 2) h = true;
    if (h) for (const i of arr) hard[i] = 1;
  }
  for (let t = 0; t < nTri; t++) for (let c = 0; c < 3; c++) {
    // component j of corner c: barycentric weight of corner j => 255 at corner j, 0 on the edge opposite j.
    for (let j = 0; j < 3; j++) { const oppEdge = (j + 1) % 3; // edge opposite corner j joins (j+1),(j+2)
      out[(t * 3 + c) * 3 + j] = hard[t * 3 + oppEdge] ? (c === j ? 255 : 0) : 255; }
  }
  return out;
}
