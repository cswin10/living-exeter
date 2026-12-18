// Exeter Guildhall, High Street — hand-modelled landmark (facts: docs/landmarks/guildhall.md).
// Model frame: origin on the pavement at the centre of the portico front; +z = out into the High Street
// (south-east), +x = to the right as you face it (north-east, up the street), metres.
// The Elizabethan portico (x ±4.9, z 0..-3.65) stands on granite columns over the pavement and is walk-through;
// the medieval hall runs back behind it between party walls.
import { THREE, mat, gableX, gableZ, gableWall, roundArch, rect, onWall } from './kit.mjs';

export const meta = {
  id: 'guildhall', name: 'Guildhall',
  place: { x: -130.3, z: -86.7, ry: 39.2 * Math.PI / 180 }, radius: 40, door: [0, 1.5],
  // only the hall is solid: the portico is open underneath (its corner columns get small collider squares)
  footprint: [
    [[-4.9, -3.65], [5.0, -3.65], [5.5, -28.7], [-4.8, -29.1]],
    [[-4.9, -0.9], [-4.0, -0.9], [-4.0, 0], [-4.9, 0]], [[4.0, -0.9], [4.9, -0.9], [4.9, 0], [4.0, 0]],
    [[-1.9, -0.9], [-1.1, -0.9], [-1.1, 0], [-1.9, 0]], [[1.1, -0.9], [1.9, -0.9], [1.9, 0], [1.1, 0]],
  ],
  osm: ['way/287278414'],
};

const W = 4.9, DEP = 3.65, yS = 3.2, yU = 5.0, yPed = 6.25, ySill = 7.05, yHead = 9.55, yCor = 10.2, yBal = 10.45, yTop = 11.4;

/** Wall strip with round-arched openings cut from its lower edge (the arcade above the column capitals). */
function arcade(width, centres, r, depth) {
  const s = new THREE.Shape(); s.moveTo(-width / 2, yS);
  for (const c of centres) { s.lineTo(c - r, yS); s.absarc(c, yS, r, Math.PI, 0, true); }
  s.lineTo(width / 2, yS); s.lineTo(width / 2, yU); s.lineTo(-width / 2, yU); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 7 });
}

export function build(K) {
  const HI = K.detail, D = -2;
  const box = (M, x0, x1, y0, y1, z0, z1, key, opts) =>
    K.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), key, M.clone().multiply(mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), opts);

  // ---- the hall behind (hidden between taller neighbours; plain)
  K.box(-W, 5.0, D, 9.0, -29, -DEP, 'stone', { kind: 8 });
  K.add(gableZ(-29, -DEP - 0.1, 0.05, 5.15, 9.0, 12.6), 'slate');
  K.add(gableWall(0.05, 9.0, -DEP - 0.5, 'S', 5.0, 3.5, 0.5), 'stone', undefined, { kind: 8 });
  // street wall seen under the portico: big round-arched doorway, a window each side
  K.add(onWall(roundArch(2.5, 3.9), 0, 0, -DEP, 'S', 0.05), 'stone_dark');
  K.add(onWall(roundArch(1.9, 3.5), 0, 0, -DEP, 'S', 0.1), 'door', undefined, { shade: 150 });
  for (const x of [-3.05, 3.05]) {
    K.add(onWall(rect(1.6, 2.1), x, 1.45, -DEP, 'S', 0.05), 'stone_dark');
    K.add(onWall(rect(1.3, 1.8), x, 1.6, -DEP, 'S', 0.1), 'glass_dark');
  }

  // ---- ground storey: granite columns carrying round arches (three to the street, one over the pavement each side)
  const colX = [-4.45, -1.5, 1.5, 4.45], cz = -0.45, bz = -3.25;
  const column = (x, z, half = false) => {
    K.box(x - 0.5, x + 0.5, D, 0.55, z - 0.5, z + 0.5, 'granite');
    K.box(x - 0.42, x + 0.42, 0.55, 0.75, z - 0.42, z + 0.42, 'granite', { shade: 215 });
    if (HI) K.add(new THREE.CylinderGeometry(0.3, 0.35, 2.2, 18, 1, true), 'granite', mat(x, 1.85, z), { kind: 0, shade: 172 });
    else K.box(x - 0.3, x + 0.3, 0.75, 2.95, z - 0.3, z + 0.3, 'granite', { kind: 0 });
    K.box(x - 0.44, x + 0.44, 2.95, yS, z - 0.44, z + 0.44, 'granite', { shade: 215 });
  };
  for (const x of colX) column(x, cz);
  for (const x of [-4.45, 4.45]) column(x, bz);
  K.add(arcade(2 * W, [-2.975, 0, 2.975], 1.12, 0.7), 'stone_light', mat(0, 0, -0.8));
  for (const s of [-1, 1]) K.add(arcade(DEP, [0.02 * s], 1.05, 0.7), 'stone_light', mat(s > 0 ? W - 0.8 : -W + 0.1, 0, -DEP / 2, Math.PI / 2));

  // ---- upper storey body + roof
  K.box(-W + 0.1, W - 0.1, yU, yCor, -DEP, -0.1, 'stone_light');
  K.add(gableX(-4.0, 4.0, -2.0, 1.75, yBal, 13.0), 'slate');
  for (const x of [-2.1, 2.1]) { // the two boarded gablets facing the street
    K.add(gableZ(-2.0, -0.35, x, 1.95, yBal, 13.1), 'slate');
    K.add(gableWall(x, yBal, -0.36, 'S', 1.7, 2.3, 0.1), 'wall_grey', undefined, { kind: 0 });
  }
  K.box(-W, W, yBal - 0.05, yBal + 0.05, -DEP, 0, 'lead');
  for (const x of [-3.3, 3.3]) { // two white flagpoles raking out over the street
    const L = 7.5, a = 0.24; K.add(new THREE.BoxGeometry(0.1, L, 0.1), 'white', mat(x, yBal + Math.cos(a) * L / 2, -1.6 + Math.sin(a) * L / 2, 0, a));
  }

  // ---- the encrusted faces: front and both returns share one recipe (u = along the face, +z local = outwards)
  const face = (M, half, pairs, wins, winW) => {
    const e = 0.6; // run bands past the corners so they mitre visually
    // heavy bracket zone
    if (HI) box(M, -half - 0.14, half + 0.14, 4.8, 5.05, -0.1, 0.14, 'stone_light', { shade: 190 });
    box(M, -half - 0.5, half + 0.5, 5.95, yPed, -0.1, 0.5, 'stone_light', { shade: 208 });
    box(M, -half - 0.1, half + 0.1, 5.05, 5.95, -0.1, 0.02, 'stone_light', { shade: 178 });   // shadowed strap-work frieze
    for (const u of pairs) {
      if (HI) box(M, u - 0.3, u + 0.3, yS, 4.8, -0.1, 0.12, 'stone_light');                             // pilaster strip over the capital
      if (HI) box(M, u - 0.36, u + 0.36, 4.7, 5.3, -0.1, 0.26, 'stone_light');
      box(M, u - 0.4, u + 0.4, 5.3, 5.95, -0.1, 0.46, 'stone_light', { shade: 190 });           // console
      if (HI) K.add(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 8, 1, false, 0, Math.PI), 'stone_light', M.clone().multiply(mat(u, 5.3, 0.2, 0, 0, Math.PI / 2)), { shade: 185 }); // scroll
      box(M, u - 0.5, u + 0.5, yPed, ySill, -0.1, 0.5, 'stone_light');                          // pedestal under the column pair
      if (HI) box(M, u - 0.3, u + 0.3, yPed + 0.2, ySill - 0.2, 0.5, 0.54, 'stone_dark');       // carved panel
      for (const o of [-0.22, 0.22]) {
        if (HI) K.add(new THREE.CylinderGeometry(0.095, 0.115, yHead - ySill - 0.2, 7, 1, true), 'stone_light', M.clone().multiply(mat(u + o, (ySill + yHead - 0.2) / 2, 0.3)), { kind: 0 });
        else box(M, u + o - 0.1, u + o + 0.1, ySill, yHead, 0.2, 0.4, 'stone_light', { kind: 0 });
      }
      if (HI) box(M, u - 0.42, u + 0.42, yHead - 0.2, yHead + 0.08, -0.1, 0.46, 'stone_light', { shade: 190 }); // capitals
      box(M, u - 0.48, u + 0.48, yHead + 0.08, yCor, -0.1, 0.5, 'stone_light');                 // entablature block
      if (HI) box(M, u - 0.42, u + 0.42, yBal, yTop, 0.12, 0.52, 'stone_light');                        // balustrade pedestal
    }
    if (HI) box(M, -half - 0.1, half + 0.1, ySill - 0.12, ySill + 0.08, -0.1, 0.16, 'stone_light', { shade: 212 });
    if (HI) box(M, -half - 0.2, half + 0.2, yHead + 0.1, yCor, -0.1, 0.2, 'stone_light', { shade: 190 });
    box(M, -half - e, half + e, yCor, yBal, -0.1, e, 'stone_light', { shade: 212 });            // bold cornice
    // balustrade
    if (HI) box(M, -half - 0.4, half + 0.4, yTop - 0.16, yTop, 0.2, 0.46, 'stone_light');
    if (HI) box(M, -half - 0.4, half + 0.4, yBal, yBal + 0.14, 0.2, 0.46, 'stone_light');
    if (HI) for (let i = 0; i < pairs.length - 1; i++) {
      const a = pairs[i] + 0.42, b = pairs[i + 1] - 0.42, n = Math.round((b - a) / 0.3);
      for (let j = 0; j < n; j++) K.add(new THREE.CylinderGeometry(0.06, 0.1, yTop - yBal - 0.3, 4, 1, true), 'stone_light', M.clone().multiply(mat(a + (j + 0.5) * (b - a) / n, (yBal + yTop) / 2 - 0.01, 0.33, Math.PI / 4)), { kind: 0 });
    } else box(M, -half - 0.4, half + 0.4, yBal, yTop, 0.24, 0.42, 'stone_light', { kind: 0 });
    // mullion-and-transom windows: four lights wide, two high
    for (const u of wins) {
      const y0 = ySill + 0.2, h = yHead - 0.1 - y0;
      if (HI) box(M, u - winW / 2 - 0.12, u + winW / 2 + 0.12, y0 - 0.12, y0 + h + 0.12, -0.1, 0.05, 'stone_light', { shade: 190 });
      K.add(new THREE.PlaneGeometry(winW, h), 'glass_dark', M.clone().multiply(mat(u, y0 + h / 2, 0.07)));
      if (!HI) continue;
      for (let i = 1; i < 4; i++) box(M, u - winW / 2 + i * winW / 4 - 0.05, u - winW / 2 + i * winW / 4 + 0.05, y0, y0 + h, 0.05, 0.13, 'stone_light', { kind: 0 });
      box(M, u - winW / 2, u + winW / 2, y0 + h * 0.48, y0 + h * 0.48 + 0.1, 0.05, 0.13, 'stone_light', { kind: 0 });
    }
  };
  face(mat(0, 0, 0), W, colX, [-2.975, 0, 2.975], 1.95);
  face(mat(W, 0, -DEP / 2, Math.PI / 2), DEP / 2, [-1.4, 1.4], [0], 1.7);
  face(mat(-W, 0, -DEP / 2, -Math.PI / 2), DEP / 2, [-1.4, 1.4], [0], 1.7);

  // ---- street furniture that belongs to the building: iron railings before the hall wall, hanging baskets in the arches
  if (HI) {
    for (const s of [-1, 1]) {
      const a = s * 1.55, b = s * 4.1, z = -2.85;
      K.box(Math.min(a, b), Math.max(a, b), 1.3, 1.36, z - 0.03, z + 0.03, 'iron'); K.box(Math.min(a, b), Math.max(a, b), 0.12, 0.18, z - 0.03, z + 0.03, 'iron');
      for (let i = 0; i <= 12; i++) { const x = a + (b - a) * i / 12; K.add(new THREE.PlaneGeometry(0.05, 1.45), 'iron', mat(x, 0.72, z)); }
    }
    for (const x of [-2.975, 0, 2.975]) {
      K.add(new THREE.SphereGeometry(0.34, 9, 6), 'leaf_dark', mat(x, 3.45, -0.45), { kind: 0 });
      K.add(new THREE.PlaneGeometry(0.03, 0.6), 'iron', mat(x, 4.0, -0.45));
    }
  }
}
