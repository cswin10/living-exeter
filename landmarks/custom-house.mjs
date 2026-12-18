// The Custom House, Exeter Quay (1680-81) — hand-modelled landmark (facts: docs/landmarks/custom-house.md).
// Model frame: origin on the quay at the middle of the OSM front line; +z = out towards the river (south),
// +x = to the right as you face it (east), metres.
// Seven-bay brick range (five arcaded bays under the pediment + two plain bays to the east) and a short west
// wing that steps forward of it. Hipped slate roofs over a white modillion cornice.
import { THREE, mat, gableZ, gableWall, roundArch, rect, onWall, prism, poly3 } from './kit.mjs';

const X0 = -6.2, X1 = 10.7, ZF = -0.6, WX0 = -10.7, WZF = 1.9, BAY = (5.85 - X0) / 5, XJ = 5.85;
export const meta = {
  id: 'custom-house', name: 'The Custom House',
  place: { x: -119.3, z: 408.65, ry: 12.7 * Math.PI / 180 }, radius: 50, door: [-0.2, 2],
  footprint: [[[WX0, WZF], [X0, WZF], [X0, ZF], [X1, ZF], [11.1, -8.8], [-10.8, -13.6]]],
  osm: ['way/200071228'],
};

export function build(K) {
  const HI = K.detail, D = -2, B = 'brick_red', bk = { shade: 186 }, W = 'white', pl = { kind: 0 };
  const yBand = 3.55, yCor = 6.95, yE = 7.45, yR = 10.3, PX = X0 + BAY * 2.5; // PX = centre of the pediment / door
  const eastRy = Math.atan2(8.2, 0.4);
  /** Sash window with a broad white architrave on a wall facing `dir` (name or angle). */
  const sash = (x, y, z, dir, w = 1.05, h = 1.95, frame = 0.3) => {
    const ry = typeof dir === 'number' ? dir : { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }[dir];
    if (frame) K.add(onWall(rect(w + 2 * frame, h + 2 * frame), x, y - frame, z, ry, 0.05), W, undefined, pl);
    K.add(onWall(rect(w, h), x, y, z, ry, 0.09), 'glass');
    if (!HI) return;
    const M = mat(x + Math.sin(ry) * 0.12, y, z + Math.cos(ry) * 0.12, ry);
    for (const o of [-w / 6, w / 6]) K.add(new THREE.PlaneGeometry(0.04, h), W, M.clone().multiply(mat(o, h / 2, 0)));
    for (let j = 1; j < 4; j++) K.add(new THREE.PlaneGeometry(w, j === 2 ? 0.08 : 0.04), W, M.clone().multiply(mat(0, h * j / 4, 0)));
  };
  const quoins = (x, z, dir, side) => { // alternating long/short white blocks up a corner; side = which way they run (-1 left, +1 right)
    const ry = { S: 0, E: Math.PI / 2, W: -Math.PI / 2 }[dir];
    if (!HI) { K.add(onWall(rect(0.4, yCor), x + (dir === 'S' ? side * 0.2 : 0), 0, z + (dir === 'S' ? 0 : -side * 0.2 * Math.sin(ry)), ry, 0.05), W, undefined, pl); return; }
    for (let i = 0, y = 0.1; y < yCor - 0.3; i++, y += 0.44) { const w = i % 2 ? 0.34 : 0.56, o = side * w / 2;
      K.add(onWall(rect(w, 0.36), x + (dir === 'S' ? o : 0), y, z + (dir === 'S' ? 0 : -o * Math.sin(ry)), ry, 0.06), W, undefined, pl); }
  };
  const pipe = (x, z) => { K.box(x - 0.07, x + 0.07, 0, yCor, z, z + 0.14, 'fascia_blue'); K.box(x - 0.14, x + 0.14, yCor - 0.45, yCor - 0.1, z, z + 0.22, 'fascia_blue'); };

  // ---- brick carcass
  K.add(prism([[X0, ZF], [X1, ZF], [11.1, -8.8], [X0, -12.6]], D, yCor), B, undefined, bk);
  K.add(prism([[WX0, WZF], [X0, WZF], [X0, -12.6], [-10.8, -13.6]], D, yCor), B, undefined, bk);

  // ---- white modillion cornice and hipped slate roofs
  const o = 0.45;
  K.box(X0, X1 + o, yCor, yE, ZF, ZF + o, W, pl); K.box(X1, 11.1 + o, yCor, yE, -9.0, ZF + o, W, pl);
  K.box(WX0 - o, X0 + o, yCor, yE, WZF, WZF + o, W, pl); K.box(X0, X0 + o, yCor, yE, ZF, WZF + o, W, pl); K.box(WX0 - o, WX0, yCor, yE, -13.8, WZF + o, W, pl);
  if (HI) {
    for (let x = X0 + 0.75; x < X1 + 0.3; x += 0.62) K.box(x - 0.11, x + 0.11, yCor - 0.2, yCor, ZF, ZF + 0.32, W, pl);
    for (let x = WX0 + 0.1; x < X0 + 0.3; x += 0.62) K.box(x - 0.11, x + 0.11, yCor - 0.2, yCor, WZF, WZF + 0.32, W, pl);
    for (let z = ZF - 0.3; z > -8.8; z -= 0.62) K.box(X1 + 0.1, X1 + 0.5, yCor - 0.2, yCor, z - 0.11, z + 0.11, W, pl);
  }
  const E = yE, F1 = [X0, E, ZF + o], F2 = [X1 + o, E, ZF + o], B2 = [11.1 + o, E, -9.3], B1 = [X0, E, -13.0], r1 = [X0, yR, -6.4], r2 = [7.0, yR, -5.0];
  K.add(poly3([F1, F2, r2, r1], [0, 1, 1]), 'slate'); K.add(poly3([F2, B2, r2], [1, 1, 0]), 'slate'); K.add(poly3([B2, B1, r1, r2], [0, 1, -1]), 'slate');
  const a = [WX0 - o, E, WZF + o], b = [X0 + o, E, WZF + o], c = [X0 + o, E, -12.8], d = [WX0 - o, E, -14.0], p1 = [-8.45, yR - 0.5, -1.2], p2 = [-8.5, yR - 0.5, -10.4];
  K.add(poly3([a, b, p1], [0, 1, 1]), 'slate'); K.add(poly3([b, c, p2, p1], [1, 1, 0]), 'slate'); K.add(poly3([a, p1, p2, d], [-1, 1, 0]), 'slate'); K.add(poly3([c, d, p2], [0, 1, -1]), 'slate');
  // chimneys, the one front dormer, flagpole
  for (const [x, z] of [[3.6, -5.6], [-8.4, -6.5], [9.4, -6.0]]) { K.box(x - 0.55, x + 0.55, yE, yR + 1.5, z - 0.4, z + 0.4, B, bk); K.box(x - 0.62, x + 0.62, yR + 1.5, yR + 1.65, z - 0.47, z + 0.47, B, { shade: 160 }); }
  K.box(7.7, 9.1, yE + 0.9, yE + 2.1, -3.6, -2.0, W, pl); K.add(gableZ(-3.7, -1.85, 8.4, 0.85, yE + 2.1, yE + 2.55), 'slate');
  K.add(onWall(rect(0.9, 0.85), 8.4, yE + 1.15, -2.0, 'S', 0.03), 'glass');
  K.add(new THREE.CylinderGeometry(0.035, 0.06, 9.5, 5, 1, true), W, mat(PX, yR + 3.6, -4.9), pl);

  // ---- pediment over the three middle bays, gilded royal arms in the tympanum
  const ph = BAY * 1.62, pr = 1.75;
  K.add(gableZ(-5.2, ZF, PX, ph, yE, yE + pr), 'slate');
  K.add(gableWall(PX, yE, ZF, 'S', ph + 0.25, pr + 0.14, o + 0.05), W, undefined, pl);
  K.add(gableWall(PX, yE + 0.18, ZF + o + 0.04, 'S', ph - 0.55, pr - 0.42, 0.02), 'wall_grey', undefined, pl);
  K.box(PX - ph - 0.3, PX + ph + 0.3, yCor, yE + 0.06, ZF, ZF + o + 0.12, W, pl);
  if (HI) { const z0 = ZF + o + 0.06, z1 = z0 + 0.08;
    K.box(PX - 0.22, PX + 0.22, yE + 0.35, yE + 0.85, z0, z1, 'gold'); K.box(PX - 0.14, PX + 0.14, yE + 0.85, yE + 1.08, z0, z1, 'gold');
    for (const s of [-1, 1]) K.box(PX + s * 0.28, PX + s * 0.55, yE + 0.3, yE + 0.8, z0, z1, 'gold', { shade: 180 }); }

  // ---- front of the main range
  K.box(X0, X1, yBand, yBand + 0.24, ZF, ZF + 0.08, W, pl);                         // white band between the storeys
  for (let i = 0; i < 7; i++) {
    const x = X0 + BAY * (i + 0.5) + (i > 4 ? 0.05 : 0);
    sash(x, 4.5, ZF, 'S');
    if (i > 4) { sash(x, 0.95, ZF, 'S'); continue; }
    // arcade bay: white archivolt on white piers, the opening walled up in brick with a sash (centre bay: the blue door)
    K.add(onWall(roundArch(1.95, 3.15), x, 0, ZF, 'S', 0.06), W, undefined, pl);
    K.add(onWall(roundArch(1.5, 2.9), x, 0, ZF, 'S', 0.09), B, undefined, { shade: 165 });
    if (i === 2) { K.add(onWall(roundArch(1.25, 2.65), x, 0, ZF, 'S', 0.12), 'fascia_blue', undefined, { shade: 215 }); if (HI) K.add(new THREE.PlaneGeometry(0.03, 2.1), 'fascia_black', mat(x, 1.05, ZF + 0.14)); }
    else sash(x, 0.85, ZF + 0.07, 'S', 0.95, 1.75, 0.1);
    if (i < 4) K.box(x + 0.97, x + BAY - 0.97, 1.55, 1.75, ZF, ZF + 0.08, W, pl);     // impost band linking the arches
  }
  K.box(X0, X0 + BAY / 2 - 0.97, 1.55, 1.75, ZF, ZF + 0.08, W, pl); K.box(XJ - BAY / 2 + 0.97, XJ, 1.55, 1.75, ZF, ZF + 0.08, W, pl);
  quoins(XJ, ZF, 'S', -1); quoins(X1, ZF, 'S', -1); pipe(XJ + 0.2, ZF); pipe(X0 + 0.2, ZF);

  // ---- east side (to the lane): three bays, door at the far end
  const ez = (t) => [X1 + 0.4 * t, ZF - 8.2 * t];
  for (const t of [0.2, 0.47]) { const [x, z] = ez(t); sash(x, 4.5, z, eastRy); sash(x, 0.95, z, eastRy); }
  { const [x, z] = ez(0.8); sash(x, 4.5, z, eastRy, 0.8, 1.2, 0.2); K.add(onWall(rect(1.3, 2.5), x, 0, z, eastRy, 0.05), W, undefined, pl); K.add(onWall(rect(1.0, 2.2), x, 0, z, eastRy, 0.09), 'fascia_blue', undefined, { shade: 215 }); }
  quoins(X1, ZF, 'E', 1);

  // ---- west wing: one window over a blind arched recess on its front, small lights on the return
  sash((WX0 + X0) / 2, 4.5, WZF, 'S');
  K.add(onWall(roundArch(1.7, 2.4), (WX0 + X0) / 2, 0, WZF, 'S', 0.05), B, undefined, { shade: 160 });
  K.box(WX0, X0, yBand, yBand + 0.24, WZF, WZF + 0.08, W, pl);
  quoins(WX0, WZF, 'S', 1); quoins(X0, WZF, 'S', -1); pipe(WX0 + 0.75, WZF);
  sash(X0, 4.9, (ZF + WZF) / 2, 'E', 0.6, 1.0, 0.12); sash(X0, 1.4, (ZF + WZF) / 2, 'E', 0.6, 1.0, 0.12);
  sash(WX0, 4.5, -2.5, 'W', 0.7, 1.2, 0.15);

  // ---- the two old cannon on the quay in front (iron, on iron garrison carriages)
  if (HI) for (const x of [1.6, 6.0]) {
    K.add(new THREE.CylinderGeometry(0.15, 0.24, 2.7, 10), 'iron', mat(x, 0.82, 4.2, 0, 0, Math.PI / 2 - 0.05), pl);
    K.box(x - 0.2, x + 1.1, -0.4, 0.6, 3.85, 4.55, 'iron', { shade: 170 });
  }
}
