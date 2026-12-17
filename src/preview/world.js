// Art-direction preview scene: Cathedral + LiDAR blocks + trees + terrain, styled.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { Bucket, mat, hash } from '../kit.js';
import { buildCathedral, CATHEDRAL_PLACEMENT } from '../landmarks/cathedral.js';
import { makeFacade, facadeMaterial, FACADE_METRES } from '../facade.js';

const C = (h) => new THREE.Color(h);

export function terrainSampler(d) {
  return (x, z) => {
    const fx = Math.min(Math.max((x - d.x0) / d.step, 0), d.nx - 1.001), fz = Math.min(Math.max((z - d.z0) / d.step, 0), d.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, h = d.h, n = d.nx;
    return (h[j * n + i] * (1 - u) + h[j * n + i + 1] * u) * (1 - v) + (h[(j + 1) * n + i] * (1 - u) + h[(j + 1) * n + i + 1] * u) * v;
  };
}

// PLACEHOLDER until OpenStreetMap landuse is in: rough extent of the Cathedral Green lawn.
function isGreen(x, z) {
  const north = x > -128 && x < 70 && z > -62 && z < -17;
  const west = x > -128 && x < -62 && z > -62 && z < 34;
  const path = (Math.abs(z - 1) < 2.6 && x < -55) || Math.abs((x + 60) * 0.55 + (z + 17)) < 2.2 && x < -55 && z < 0;
  return (north || west) && !path ? 1 : (north || west) ? 2 : 0;
}

export function buildWorld(data, style, renderer) {
  const group = new THREE.Group(), ground = terrainSampler(data.dtm), outlineSrc = [];
  const M = style.material;

  // ---- terrain
  {
    const d = data.dtm, g = new THREE.PlaneGeometry((d.nx - 1) * d.step, (d.nz - 1) * d.step, d.nx - 1, d.nz - 1);
    g.rotateX(-Math.PI / 2); g.translate(d.x0 + (d.nx - 1) * d.step / 2, 0, d.z0 + (d.nz - 1) * d.step / 2);
    const p = g.attributes.position, c = new Float32Array(p.count * 3), grass = C(style.grass), pav = C(style.paving), path = C(style.path), t = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      p.setY(i, d.h[i]); const x = p.getX(i), z = p.getZ(i), k = isGreen(x, z);
      t.copy(k === 1 ? grass : k === 2 ? path : pav).multiplyScalar(0.93 + hash(i) * 0.06 + 0.07 * Math.sin(x * 0.07 + Math.sin(z * 0.05) * 2) * Math.sin(z * 0.09)); t.toArray(c, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals();
    const tm = M(); if ('flatShading' in tm) tm.flatShading = false; const m = new THREE.Mesh(g, tm); m.receiveShadow = true; group.add(m);
  }

  // ---- ordinary buildings: walls (textured façade) + skeleton roofs
  {
    const wp = [], wn = [], wc = [], wu = [], rp = [], rc = [];
    const wallCols = style.walls.map(C), roofCols = style.roofs.map(C), t = new THREE.Color();
    data.buildings.forEach((b, bi) => {
      const r = b.ring, n = r.length; let gmin = 1e9, gsum = 0;
      for (const q of r) { const h = ground(q[0], q[1]); gmin = Math.min(gmin, h); gsum += h; }
      const g0 = gsum / n, cap = 4.5, pitch = 0.8;
      const maxT = b.roof ? Math.min(cap, Math.max(...b.roof.v.map(v => v[2]))) : 0;
      const eave = g0 + Math.max(3, b.h - maxT * pitch * 0.45), y0 = gmin - 1.5;
      const wcol = wallCols[Math.floor(hash(bi * 7.3 + 1) * wallCols.length)], rcol = roofCols[Math.floor(hash(bi * 3.1 + 5) * roofCols.length)];
      let run = hash(bi) * FACADE_METRES;
      for (let i = 0; i < n; i++) {
        const a = r[i], c = r[(i + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.01) continue;
        const nx = dz / L, nz = -dx / L; // ring is CCW in (x,z): outward = right of travel
        const u0 = run / FACADE_METRES, u1 = (run + L) / FACADE_METRES, v1 = (eave - g0) / FACADE_METRES, v0 = (y0 - g0) / FACADE_METRES; run += L;
        const P = [[a[0], y0, a[1], u0, v0, style.baseShade], [c[0], y0, c[1], u1, v0, style.baseShade], [c[0], eave, c[1], u1, v1, 1], [a[0], eave, a[1], u0, v1, 1]];
        // winding so that the front face matches the outward normal
        const e1 = [P[1][0] - P[0][0], 0, P[1][2] - P[0][2]], cr = [e1[1] * 0 - e1[2] * (eave - y0), 0, e1[0] * (eave - y0)];
        const order = (cr[0] * nx + cr[2] * nz) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        for (const k of order) { const q = P[k]; wp.push(q[0], q[1], q[2]); wn.push(nx, 0, nz); wu.push(q[3], q[4]); wc.push(wcol.r * q[5], wcol.g * q[5], wcol.b * q[5]); }
      }
      // roof
      const tri = (A, B, Cc) => {
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2];
        const ny = uz * vx - ux * vz; const o = ny >= 0 ? [A, B, Cc] : [A, Cc, B];
        const nxr = uy * vz - uz * vy, nzr = ux * vy - uy * vx, len = Math.hypot(nxr, ny, nzr) || 1;
        const sh = 0.9 + 0.1 * Math.abs(ny) / len + (hash(A[0] + Cc[2]) - 0.5) * 0.04;
        for (const q of o) { rp.push(q[0], q[1], q[2]); rc.push(rcol.r * sh, rcol.g * sh, rcol.b * sh); }
      };
      if (b.roof) {
        const V = b.roof.v.map(v => [v[0], eave + Math.min(v[2], cap) * pitch, v[1]]);
        for (const poly of b.roof.p) {
          const tris = THREE.ShapeUtils.triangulateShape(poly.map(i => new THREE.Vector2(b.roof.v[i][0], b.roof.v[i][1])), []);
          for (const f of tris) tri(V[poly[f[0]]], V[poly[f[1]]], V[poly[f[2]]]);
        }
      } else {
        const tris = THREE.ShapeUtils.triangulateShape(r.map(q => new THREE.Vector2(q[0], q[1])), []);
        for (const f of tris) tri([r[f[0]][0], eave, r[f[0]][1]], [r[f[1]][0], eave, r[f[1]][1]], [r[f[2]][0], eave, r[f[2]][1]]);
      }
    });
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3));
    wg.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2)); wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
    const fac = makeFacade(style.facade); fac.map.anisotropy = fac.emissiveMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const wm = facadeMaterial(M({ map: fac.map, emissiveMap: fac.emissiveMap, emissive: C('#ffffff'), emissiveIntensity: 0 }));
    const walls = new THREE.Mesh(wg, wm); walls.castShadow = walls.receiveShadow = true; group.add(walls); group.userData.windows = wm;
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); rg.computeVertexNormals();
    const roofs = new THREE.Mesh(rg, M()); roofs.castShadow = roofs.receiveShadow = true; group.add(roofs);
    outlineSrc.push(wg, rg);
  }

  // ---- Cathedral
  {
    const P = Object.fromEntries(Object.entries(style.stone).map(([k, v]) => [k, C(v)]));
    const { solid, glass } = buildCathedral(P), pl = CATHEDRAL_PLACEMENT;
    const g = new THREE.Group(); g.position.set(pl.x, ground(pl.x, pl.z), pl.z); g.rotation.y = pl.rotY;
    const sm = new THREE.Mesh(solid, M()); sm.castShadow = sm.receiveShadow = true;
    const gm = M({ emissive: C('#ffc873'), emissiveIntensity: 0 }); const gl = new THREE.Mesh(glass, gm);
    g.add(sm, gl); group.add(g); group.userData.glass = gm; g.updateMatrixWorld(true);
    outlineSrc.push(solid.clone().applyMatrix4(g.matrixWorld));
  }

  // ---- trees (real LiDAR crown positions/heights)
  {
    const B = new Bucket(), leaves = style.leaves.map(C), trunk = C(style.trunk);
    const blob = new THREE.IcosahedronGeometry(1, style.treeDetail);
    data.trees.forEach((t, i) => {
      const [x, z, h, d] = t; if (h < 3) return;
      const y = ground(x, z), r = Math.max(1.2, h * 0.24, Math.min(d, 14) / 2), col = leaves[Math.floor(hash(i * 1.7) * leaves.length)].clone().offsetHSL(0, 0, (hash(i) - 0.5) * 0.06);
      B.add(new THREE.CylinderGeometry(0.12 + r * 0.06, 0.2 + r * 0.09, h * 0.5, 5), trunk, mat(x, y + h * 0.25, z));
      const k = style.treeDetail ? 3 : 3;
      for (let j = 0; j < k; j++) {
        const a = hash(i * 9 + j) * 6.28, o = j ? r * 0.45 : 0, s = j ? r * (0.55 + hash(i + j) * 0.2) : r * 0.85;
        const g = blob.clone().scale(s, s * (0.8 + (h / (2 * r)) * 0.18), s).rotateY(a);
        B.add(g, col.clone().multiplyScalar(j ? 0.93 + j * 0.05 : 1), mat(x + Math.cos(a) * o, y + h * (j ? 0.55 + hash(i * 3 + j) * 0.12 : 0.68), z + Math.sin(a) * o));
      }
    });
    const g = B.build();
    if (style.treeDetail) { // soft vertical gradient: darker underside
      g.computeVertexNormals(); const n = g.attributes.normal, c = g.attributes.color;
      for (let i = 0; i < c.count; i++) { const f = 0.72 + 0.34 * (n.getY(i) * 0.5 + 0.5); c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f); }
    }
    const m = new THREE.Mesh(g, M()); m.castShadow = m.receiveShadow = true; group.add(m);
    if (style.outline) outlineSrc.push(g);
  }

  // ---- people (simple static figures for the preview)
  {
    const B = new Bucket(), cloth = ['#c8553d', '#2f5d8a', '#e0b84a', '#4f7f5a', '#7a4f8a', '#333a4a', '#d98a5a', '#e8e2d2'].map(C), skin = ['#f0c9a5', '#c98f6a', '#8a5a3c', '#e8b48f'].map(C);
    const spots = [[-78, -6], [-76.6, -5.5], [-92, -22], [-66, 3], [-88, 12], [-70, -30], [-100, -8], [-84, -40], [-60, -24], [-96, 2.5], [-73, 16], [-62, -12], [-90, -30.5], [-89, -31.4]];
    spots.forEach(([x, z], i) => {
      const y = ground(x, z), s = 0.92 + hash(i) * 0.16;
      B.add(new THREE.CapsuleGeometry(0.21 * s, 0.75 * s, 2, 8), cloth[i % cloth.length], mat(x, y + 0.8 * s, z));
      B.add(new THREE.BoxGeometry(0.3 * s, 0.75 * s, 0.22 * s), cloth[(i * 3 + 5) % cloth.length].clone().multiplyScalar(0.6), mat(x, y + 0.36 * s, z));
      B.add(new THREE.SphereGeometry(0.16 * s, 8, 6), skin[i % skin.length], mat(x, y + 1.55 * s, z));
    });
    const g = B.build(); const m = new THREE.Mesh(g, M()); m.castShadow = true; group.add(m);
  }

  // ---- ink outlines (style B)
  if (style.outline) {
    const arrs = outlineSrc.map(g => new THREE.EdgesGeometry(g, 28).attributes.position.array);
    const pos = new Float32Array(arrs.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of arrs) { pos.set(a, o); o += a.length; }
    const lg = new LineSegmentsGeometry().setPositions(pos);
    const lm = new LineMaterial({ color: C(style.outline.color), linewidth: style.outline.width, worldUnits: false, transparent: true, opacity: 0.85 });
    const lines = new LineSegments2(lg, lm); lines.frustumCulled = false; group.add(lines); group.userData.lineMat = lm;
  }
  group.userData.ground = ground;
  return group;
}
