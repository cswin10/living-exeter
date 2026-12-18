// Mol's Coffee House, Cathedral Close — hand-modelled landmark (facts: docs/landmarks/mols.md).
// Model frame: origin on the ground at the centre of the front; +z = out into the Close (south-west),
// +x = to the right as you face it, metres. Plan is the OSM outline: 6.2 m front, the left wall runs back at an
// angle because it is the south wall of St Martin's Church.
import { THREE, mat, rect, onWall, prism, poly3 } from './kit.mjs';

export const meta = {
  id: 'mols', name: "Mol's Coffee House",
  place: { x: -11.25, z: -97.65, ry: -43.8 * Math.PI / 180 }, radius: 40, door: [0, 2],
  footprint: [[[-3.1, 0], [3.1, 0], [3.4, -8.2], [-0.6, -7.7]]],
  osm: ['way/287694614'],
};

/** Half-profile of the shaped ("Dutch") gable: concave sweep, ear, convex sweep, ear, concave sweep, round cap. */
function dutchGable(hw, k = 1) {
  const pts = [[3.1, 0], [3.1, 0.3]], q = (c, e, n = 6) => { const a = pts[pts.length - 1]; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * e[0], u * u * a[1] + 2 * u * t * c[1] + t * t * e[1]]); } };
  q([2.25, 0.4], [2.1, 1.05]); pts.push([2.3, 1.2], [1.85, 1.25]); q([1.75, 2.0], [0.95, 2.0]); pts.push([1.05, 2.15], [0.7, 2.15]); q([0.55, 2.4], [0.36, 2.55], 3);
  for (let i = 1; i < 5; i++) pts.push([0.36 * Math.cos(i * Math.PI / 10), 2.55 + 0.36 * Math.sin(i * Math.PI / 10)]);
  const all = [...pts, [0, 2.91], ...pts.slice().reverse().map(([x, y]) => [-x, y])], s = new THREE.Shape();
  all.forEach(([x, y], i) => (i ? s.lineTo(x * hw / 3.1 * k, y * k) : s.moveTo(x * hw / 3.1 * k, y * k))); s.closePath();
  return s;
}

export function build(K) {
  const HI = K.detail, D = -2, WH = 'wall_white', BK = 'timber_black', G = 'glass_dark', pl = { kind: 0 };
  const y1 = 2.8, y2 = 4.8, y3 = 7.6, yG = 9.4, set = -0.9;
  // glazing bars as thin white planes proud of the glass: nx lights wide, ny panes high
  const bars = (x0, x1, y0, yy1, z, nx, ny, key = 'white') => { if (!HI) return;
    for (let i = 1; i < nx; i++) K.add(new THREE.PlaneGeometry(0.045, yy1 - y0), key, mat(x0 + (x1 - x0) * i / nx, (y0 + yy1) / 2, z));
    for (let j = 1; j < ny; j++) K.add(new THREE.PlaneGeometry(x1 - x0, 0.045), key, mat((x0 + x1) / 2, y0 + (yy1 - y0) * j / ny, z)); };
  /** Canted bay window: black frame prism with glass on its three faces. */
  const bay = (c, y0, yy1, wB, wF, zB, zF, nx, ny) => {
    K.add(prism([[c - wB / 2, zB], [c + wB / 2, zB], [c + wF / 2, zF], [c - wF / 2, zF]], y0, yy1), BK, undefined, pl);
    K.add(new THREE.PlaneGeometry(wF - 0.16, yy1 - y0 - 0.24), G, mat(c, (y0 + yy1) / 2, zF + 0.03));
    bars(c - wF / 2 + 0.08, c + wF / 2 - 0.08, y0 + 0.12, yy1 - 0.12, zF + 0.05, nx, ny);
    const sl = Math.hypot((wB - wF) / 2, zF - zB), a = Math.atan2(zF - zB, (wB - wF) / 2);
    for (const s of [-1, 1]) K.add(new THREE.PlaneGeometry(sl - 0.12, yy1 - y0 - 0.24), G, mat(c + s * (wB + wF) / 4 + s * 0.02, (y0 + yy1) / 2, (zB + zF) / 2 + 0.02, s * a));
  };

  // ---- body (white render) up to the balcony, then the set-back top floor
  K.add(prism([[-3.1, 0], [3.1, 0], [3.4, -8.2], [-0.6, -7.7]], D, y3), WH, undefined, pl);
  K.add(prism([[-2.8, set], [3.13, set], [3.4, -8.2], [-0.6, -7.7]], y3, yG), WH, undefined, pl);
  // slate roof running back from the gable (skewed plan), white rear gable, brick chimney behind the gable on the left
  const rf = [0.2, 11.2, set - 0.1], rb = [1.4, 11.2, -7.95];
  K.add(poly3([[-2.9, yG, set - 0.1], rf, rb, [-0.7, yG, -7.7]], [-1, 1, 0]), 'slate');
  K.add(poly3([[3.2, yG, set - 0.1], [3.5, yG, -8.2], rb, rf], [1, 1, 0]), 'slate');
  K.add(poly3([[-0.6, yG, -7.72], rb, [3.4, yG, -8.22]], [0, 0, -1]), WH, undefined, pl);
  K.box(-1.9, -1.2, 9.3, 12.0, -3.4, -2.7, 'brick_red');

  // ---- ground floor: one wide shopfront, black frame, white glazing bars, central half-glazed door
  K.box(-3.1, 3.1, 0, y1, 0, 0.14, BK, pl);
  K.box(-3.1, 3.1, 0, 0.45, 0.14, 0.2, BK, pl);
  for (const s of [-1, 1]) {
    K.add(onWall(rect(2.15, 2.0), s * 1.85, 0.55, 0.14, 'S', 0.04), 'glass');
    bars(s * 1.85 - 1.075, s * 1.85 + 1.075, 0.55, 2.55, 0.2, 6, 4);
  }
  K.add(onWall(rect(0.95, 2.2), 0, 0.05, 0.14, 'S', 0.04), 'white', undefined, pl);
  K.add(onWall(rect(0.7, 1.2), 0, 0.95, 0.14, 'S', 0.07), 'glass'); bars(-0.35, 0.35, 0.95, 2.15, 0.23, 2, 3, BK);

  // ---- first floor: a continuous band of small-paned windows in a black grid, bowing forward as two shallow bays
  K.box(-3.25, 3.25, y1 - 0.12, y1 + 0.16, -0.1, 0.5, BK, pl);                // moulded jetty fascia
  K.box(-3.2, 3.2, y1 + 0.16, y2 - 0.12, -0.1, 0.3, BK, pl);
  K.add(new THREE.PlaneGeometry(0.5, y2 - y1 - 0.5), G, mat(0, (y1 + y2) / 2, 0.33)); bars(-0.25, 0.25, y1 + 0.25, y2 - 0.25, 0.35, 2, 3);
  for (const s of [-1, 1]) bay(s * 1.72, y1 + 0.16, y2 - 0.12, 2.9, 2.45, 0.3, 0.62, 8, 3);
  K.box(-3.3, 3.3, y2 - 0.12, y2 + 0.12, -0.1, 0.68, BK, pl);

  // ---- second floor: white render, two canted oriels on swelling coved bases, the painted arms between them
  const n0 = K.n;
  for (const s of [-1, 1]) {
    const c = s * 1.8;
    bay(c, 5.95, 7.45, 2.3, 1.7, 0, 0.6, 4, 3);
    K.add(prism([[c - 1.15, 0], [c + 1.15, 0], [c + 0.85, 0.6], [c - 0.85, 0.6]], 5.55, 5.95), WH, undefined, pl);
    K.add(prism([[c - 1.0, 0], [c + 1.0, 0], [c + 0.65, 0.36], [c - 0.65, 0.36]], 5.15, 5.55), WH, undefined, { kind: 0, shade: 188 });
    K.add(prism([[c - 1.2, 0], [c + 1.2, 0], [c + 0.9, 0.66], [c - 0.9, 0.66]], 7.45, 7.56), BK, undefined, pl);
  }
  K.box(-0.55, 0.55, 5.9, 7.5, 0, 0.1, BK, pl);                               // black panel with the royal arms (no lettering)
  if (HI) {
    K.box(-0.2, 0.2, 6.45, 6.95, 0.1, 0.15, 'fascia_blue'); K.box(-0.2, 0.2, 6.3, 6.45, 0.1, 0.15, 'fascia_red');
    K.box(-0.16, 0.16, 6.95, 7.15, 0.1, 0.15, 'gold'); K.box(-0.07, 0.07, 7.15, 7.27, 0.1, 0.15, 'gold');
    for (const s of [-1, 1]) { K.box(s * 0.24, s * 0.44, 6.3, 6.95, 0.1, 0.15, 'gold'); K.box(s * 0.3, s * 0.46, 6.95, 7.1, 0.1, 0.15, 'gold'); }
    K.box(-0.4, 0.4, 6.12, 6.22, 0.1, 0.14, 'gold');
  }
  K.box(-0.45, 0.45, 5.3, 5.7, 0, 0.08, BK, pl);                              // small black name board (left blank)
  for (let i = n0; i < K.n; i++) K.pos[i * 3 + 1] -= 0.2;                     // (second-floor heights above were drawn for a 5.0 m sill line)

  // ---- balcony across the full width, black balustrade
  K.box(-3.35, 3.35, y3 - 0.3, y3, set, 0.75, BK, pl);
  K.box(-3.3, 3.3, y3 + 0.92, y3 + 1.0, 0.6, 0.7, BK, pl);
  for (const s of [-1, 1]) K.box(s * 3.22 - 0.05, s * 3.22 + 0.05, y3 + 0.92, y3 + 1.0, set, 0.7, BK, pl);
  if (HI) {
    for (let i = 0; i <= 26; i++) K.add(new THREE.PlaneGeometry(0.07, 0.95), BK, mat(-3.25 + i * 0.25, y3 + 0.47, 0.65));
    for (const s of [-1, 1]) for (let i = 1; i <= 5; i++) K.add(new THREE.PlaneGeometry(0.07, 0.95), BK, mat(s * 3.22, y3 + 0.47, 0.65 - i * 0.26, s * Math.PI / 2));
    for (const x of [-3.25, -1.1, 1.1, 3.25]) K.add(new THREE.ConeGeometry(0.05, 0.4, 4), BK, mat(x, y3 + 1.2, 0.65));
  } else K.add(new THREE.PlaneGeometry(6.5, 0.95), BK, mat(0, y3 + 0.47, 0.65));
  // three two-light windows behind the balcony
  for (const x of [-1.95, 0, 1.95]) {
    K.add(onWall(rect(1.2, 1.35), x, y3 + 0.15, set, 'S', 0.04), BK, undefined, pl);
    K.add(onWall(rect(0.9, 1.0), x, y3 + 0.3, set, 'S', 0.07), G); bars(x - 0.45, x + 0.45, y3 + 0.3, y3 + 1.3, set + 0.09, 2, 2);
    K.box(x - 0.7, x + 0.7, y3 + 1.5, y3 + 1.6, set, set + 0.15, BK, pl);
  }

  // ---- the shaped gable: white, thick black coping, black quatrefoil, green finial
  const ex = { depth: 0.3, bevelEnabled: false, curveSegments: 6 };
  K.add(new THREE.ExtrudeGeometry(dutchGable(3.2, 0.93), ex), WH, mat(0, yG, set - 0.3), pl);
  K.add(new THREE.ExtrudeGeometry(dutchGable(3.2, 1.0), { ...ex, depth: 0.5 }), BK, mat(0, yG - 0.02, set - 0.56), pl);
  K.box(-3.6, 3.6, yG - 0.14, yG + 0.06, set - 0.6, set + 0.16, BK, pl);
  for (const [dx, dy] of [[0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]]) K.add(new THREE.RingGeometry(0.1, 0.17, 10), BK, mat(dx, yG + 1.25 + dy, set + 0.03));
  K.add(new THREE.ConeGeometry(0.1, 0.9, 5), 'copper_green', mat(0, yG + 3.3, set - 0.3));
  K.add(new THREE.SphereGeometry(0.14, 6, 4), 'copper_green', mat(0, yG + 3.02, set - 0.3));
}
