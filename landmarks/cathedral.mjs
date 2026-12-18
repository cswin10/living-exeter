// Exeter Cathedral (Cathedral Church of St Peter) — hand-modelled landmark.
// Model frame: origin on the ground at the crossing between the two Norman towers,
// +x = liturgical east, +z = south, metres. K.detail=false => low-detail skyline version.
import { THREE, mat, gableX, gableZ, pointedArch, roundArch, onWall } from './kit.mjs';

export const meta = {
  id: 'cathedral', name: 'Exeter Cathedral',
  place: { x: 2, z: 1, ry: 2.83 * Math.PI / 180 }, radius: 110, door: [-58, 0],
  // model-frame footprint rings (x,z) used for colliders and for suppressing OSM buildings underneath
  footprint: [[[-55.6, -12.7], [-55.6, 12.7], [-50.4, 14.5], [-8, 14.5], [-6.9, 25], [-7.2, 46.2], [7.2, 46.2], [6.9, 25], [8, 14.5], [62, 14.5], [69, 11.7], [77, 11.7], [77, 7], [90.5, 7], [90.5, -7], [77, -7], [77, -11.7], [69, -11.7], [62, -14.5], [8, -14.5], [6.9, -25], [-6.9, -25], [-8, -14.5], [-25.3, -14.5], [-25.3, -17.2], [-32.7, -17.2], [-32.7, -14.5], [-50.4, -14.5]]],
};

export function build(K) {
  const S = K, G = K, HI = K.detail;
  const XW = -52, XE = 62, CW = 5.8, AW = 11.5, yA = 10.5, yAr = 13.6, yC = 22, yR = 30, D = -2.5;

  const win = (x, y, z, dir, w, h, mull = 1) => {
    S.add(onWall(pointedArch(w + 0.7, h + 0.5), x, y - 0.25, z, dir, 0.04), 'stone_light');
    G.add(onWall(pointedArch(w, h), x, y, z, dir, 0.09), 'glass');
    const ry = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }[dir];
    for (let i = 1; HI && i <= mull; i++) {
      const o = -w / 2 + (w * i) / (mull + 1), hh = h - w * 0.55;
      const g = new THREE.BoxGeometry(0.16, hh, 0.14);
      S.add(g, 'stone_light', mat(x + Math.cos(ry) * o + Math.sin(ry) * 0.12, y + hh / 2, z - Math.sin(ry) * o + Math.cos(ry) * 0.12, ry));
    }
  };
  const pinnacle = (x, y, z, s = 0.9, h = 2.2, spire = 2.6) => {
    S.box(x - s / 2, x + s / 2, y, y + h, z - s / 2, z + s / 2, 'stone');
    S.add(new THREE.ConeGeometry(s * 0.72, spire, 4), 'stone_light', mat(x, y + h + spire / 2, z, Math.PI / 4));
  };

  // ---- Main vessel (nave + quire under one unbroken roof: the famous long ridge)
  S.box(XW, XE, D, yC, -CW, CW, 'stone');
  S.add(gableX(XW + 0.3, XE - 0.3, 0, CW + 0.35, yC + 0.2, yR), 'lead');
  for (const s of [-1, 1]) {
    S.box(XW, XE, yC, yC + 1.0, s * CW - 0.25, s * CW + 0.25, 'stone_light'); // parapet
    // aisles + lean-to roofs
    S.box(XW + 1.5, XE, D, yA, s > 0 ? CW : -AW, s > 0 ? AW : -CW, 'stone');
    const L = Math.hypot(AW - CW, yAr - yA);
    S.add(new THREE.BoxGeometry(XE - XW - 1.5, 0.3, L + 0.4), 'lead',
      mat((XW + 1.5 + XE) / 2, (yA + yAr) / 2 + 0.2, s * (CW + AW) / 2, 0, s * Math.atan2(yAr - yA, AW - CW)));
    S.box(XW + 1.5, XE, yA, yA + 0.9, s * AW - 0.2, s * AW + 0.2, 'stone_light');
  }
  // ---- Bays: windows, buttresses, flying buttresses
  const bays = [], butts = [];
  for (let x = -47; x <= -11; x += 6) bays.push(x);
  for (let x = 11; x <= 59; x += 6) bays.push(x);
  for (let x = -50; x <= -8; x += 6) butts.push(x);
  for (let x = 8; x <= 62; x += 6) butts.push(x);
  for (const s of [-1, 1]) {
    const dir = s > 0 ? 'S' : 'N';
    for (const x of bays) {
      if (!(s < 0 && Math.abs(x + 29) < 1)) win(x, 3.2, s * AW, dir, 3.3, 5.8, 2);
      if (HI) win(x, 14.8, s * CW, dir, 3.6, 5.8, 2);
    }
    for (const x of butts) {
      S.box(x - 0.6, x + 0.6, D, 12.2, s > 0 ? AW : -AW - 2.3, s > 0 ? AW + 2.3 : -AW, 'stone');
      S.box(x - 0.6, x + 0.6, D, 8, s > 0 ? AW + 2.3 : -AW - 3.1, s > 0 ? AW + 3.1 : -AW - 2.3, 'stone');
      pinnacle(x, 12.2, s * (AW + 1.5), 1.0, 2.6, 3.0);
      // flying buttress: from the aisle pinnacle up to the clerestory wall
      const z0 = AW + 1.4, y0 = 13.8, z1 = CW, y1 = 19.6, L = Math.hypot(z1 - z0, y1 - y0);
      S.add(new THREE.BoxGeometry(0.55, 0.7, L), 'stone_light',
        mat(x, (y0 + y1) / 2, s * (z0 + z1) / 2, 0, s * Math.atan2(y1 - y0, z0 - z1) * 1));
      if (HI) pinnacle(x, yC + 1, s * CW, 0.6, 0.8, 1.8);
    }
  }

  // ---- The two Norman towers (unique: they stand as the transepts)
  const TH = 6.7, TZ = AW + TH, TOP = 40;
  for (const s of [-1, 1]) {
    const zc = s * TZ, out = s > 0 ? 'S' : 'N';
    S.box(-TH, TH, D, TOP, zc - TH, zc + TH, 'stone');
    for (const y of [14, 20.4, 26.6, 32.8, 39.2]) S.box(-TH - 0.25, TH + 0.25, y, y + 0.45, zc - TH - 0.25, zc + TH + 0.25, 'stone_light');
    // clasping corner turrets with spirelets
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) {
      const x = cx * (TH - 0.9), z = zc + cz * (TH - 0.9);
      S.box(x - 1.5, x + 1.5, D, TOP + 3.2, z - 1.5, z + 1.5, 'stone');
      S.box(x - 1.7, x + 1.7, TOP + 3.2, TOP + 3.7, z - 1.7, z + 1.7, 'stone_light');
      S.add(new THREE.ConeGeometry(1.75, 4.6, 8), 'stone_light', mat(x, TOP + 3.7 + 2.3, z, Math.PI / 8));
    }
    // battlements
    for (let i = -3; HI && i <= 3; i++) {
      const o = i * 1.5; if (i % 2) continue;
      for (const [x, z] of [[o, zc - TH], [o, zc + TH]]) S.box(x - 0.55, x + 0.55, TOP, TOP + 1.3, z - 0.25, z + 0.25, 'stone_light');
      for (const [x, z] of [[-TH, zc + o], [TH, zc + o]]) S.box(x - 0.25, x + 0.25, TOP, TOP + 1.3, z - 0.55, z + 0.55, 'stone_light');
    }
    S.box(-TH, TH, TOP, TOP + 0.5, zc - TH, zc + TH, 'stone_light');
    S.add(new THREE.ConeGeometry(TH * 1.1, 2.6, 4), 'lead', mat(0, TOP + 1.3, zc, Math.PI / 4));
    // Norman blind arcading in tiers on each free face; top tier = belfry openings
    const faces = [[out, 0, zc + s * TH], ['W', -TH, zc], ['E', TH, zc], [s > 0 ? 'N' : 'S', 0, zc - s * TH]];
    for (const [dir, fx, fz] of faces) {
      const alongX = dir === 'N' || dir === 'S';
      for (const [y, n, w, h, col] of [[14.9, 7, 0.9, 4.6, 'stone_dark'], [21.3, 7, 0.9, 4.4, 'stone_dark'], [27.5, 5, 1.2, 4.5, 'stone_dark'], [33.7, 3, 1.9, 4.8, 'void']]) {
        if (dir !== out && alongX && y < 27) continue; // inner face hidden by the roof
        for (let i = 0; i < n; i++) {
          const o = (i - (n - 1) / 2) * (8.6 / n);
          S.add(onWall(roundArch(w, h), alongX ? fx + o : fx, y, alongX ? fz : fz + o, dir, 0.06), col);
        }
      }
    }
    win(0, 5, zc + s * TH, out, 5.4, 8.4, 3); // large later window in the transept end
  }

  // ---- West front
  // gable wall + great west window
  S.box(XW - 0.5, XW, D, yC, -CW - 0.4, CW + 0.4, 'stone');
  { const sh = new THREE.Shape(); sh.moveTo(-CW - 0.4, 0); sh.lineTo(CW + 0.4, 0); sh.lineTo(0, yR + 1.6 - yC); sh.closePath();
    S.add(new THREE.ExtrudeGeometry(sh, { depth: 0.7, bevelEnabled: false }), 'stone', mat(XW - 0.5, yC, 0, Math.PI / 2)); }
  win(XW - 0.5, 10.6, 0, 'W', 8.4, 11.2, 7);
  // rose-like tracery head
  S.add(new THREE.RingGeometry(2.0, 2.35, 20), 'stone_light', mat(XW - 0.5 - 0.16, 18.2, 0, -Math.PI / 2));
  S.add(new THREE.RingGeometry(0.7, 0.95, 12), 'stone_light', mat(XW - 0.5 - 0.16, 18.2, 0, -Math.PI / 2));
  for (let i = 0; HI && i < 8; i++) S.add(new THREE.BoxGeometry(0.13, 1.25, 0.1), 'stone_light', mat(XW - 0.66, 18.2 + Math.cos(i * Math.PI / 4) * 1.5, Math.sin(i * Math.PI / 4) * 1.5, -Math.PI / 2, 0, -i * Math.PI / 4));
  win(XW - 0.5, 24.2, 0, 'W', 2.6, 3.4, 1); // gable window
  S.box(XW - 0.45, XW - 0.15, yR + 1.4, yR + 3.2, -0.15, 0.15, 'stone_light'); S.box(XW - 0.45, XW - 0.15, yR + 2.3, yR + 2.6, -0.6, 0.6, 'stone_light');
  for (const s of [-1, 1]) {
    // gable turrets
    S.box(XW - 1.2, XW + 0.6, D, 25.5, s * (CW + 0.4) - 0.9, s * (CW + 0.4) + 0.9, 'stone');
    pinnacle(XW - 0.3, 25.5, s * (CW + 0.4), 1.5, 1.2, 4.2);
    // aisle-end screen walls with raking embattled parapets
    S.box(XW + 0.9, XW + 1.6, D, 13, s > 0 ? CW : -AW - 0.6, s > 0 ? AW + 0.6 : -CW, 'stone');
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(AW + 0.6 - CW, 0); sh.lineTo(0, 7.5); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.7, bevelEnabled: false });
    S.add(g, 'stone', s > 0 ? mat(XW + 1.6, 13, CW, -Math.PI / 2) : mat(XW + 0.9, 13, -CW, Math.PI / 2));
    for (let i = 0; i < 4; i++) { const t = (i + 0.5) / 4, z = s * (CW + t * (AW + 0.6 - CW)), y = 13 + (1 - t) * 7.5; S.box(XW + 0.85, XW + 1.65, y - 0.3, y + 0.9, z - 0.35, z + 0.35, 'stone_light'); }
    win(XW + 0.9, 10.6, s * (CW + AW) / 2 + s * 0.2, 'W', 2.8, 4.6, 1);
    pinnacle(XW + 1.2, 13, s * (AW + 0.6), 1.3, 1.2, 3.2);
  }
  // the Image Screen: low wall of sculpture across the whole front
  const SX = XW - 3.4, SH = 9.6, SZ = 12.6;
  S.box(SX, XW + 0.9, D, SH, -SZ, SZ, 'stone');
  S.box(SX - 0.15, XW + 0.9, SH, SH + 0.35, -SZ - 0.15, SZ + 0.15, 'stone_light');
  for (let z = -SZ + 0.5; HI && z <= SZ - 0.4; z += 1.5) S.box(SX - 0.1, SX + 0.4, SH + 0.35, SH + 1.15, z - 0.4, z + 0.4, 'stone_light');
  for (const z of [-3.3, 3.3, -SZ + 0.6, SZ - 0.6]) { S.box(SX - 0.9, SX, D, SH + 0.3, z - 0.65, z + 0.65, 'stone'); pinnacle(SX - 0.45, SH + 0.3, z, 0.8, 0.5, 1.6); }
  // doors
  S.add(onWall(pointedArch(3.6, 5.9), SX, 0, 0, 'W', 0.05), 'stone_light');
  S.add(onWall(pointedArch(2.9, 5.3), SX, 0, 0, 'W', 0.1), 'door_oak');
  for (const z of [-7.6, 7.6]) { S.add(onWall(pointedArch(2.3, 3.9), SX, 0, z, 'W', 0.05), 'stone_light'); S.add(onWall(pointedArch(1.7, 3.4), SX, 0, z, 'W', 0.1), 'door_oak'); }
  // three tiers of figures in narrow canopied niches (about 0.9 m centres), with string courses between the tiers.
  // Figures are the same stone as the wall, standing in shadowed recesses, so the screen reads as carving, not windows.
  for (const y of HI ? [1.25, 3.7, 6.45, 9.05] : []) S.box(SX - 0.12, SX, y, y + 0.14, -SZ, SZ, 'stone_light');
  const nicheTall = pointedArch(0.62, 2.25), nicheLow = pointedArch(0.62, 1.55);
  for (const [y, fig, low] of HI ? [[1.5, 0.8, true], [4.0, 1.35, false], [6.75, 1.35, false]] : []) for (let i = 0; i < 26; i++) {
    const z = -11.4 + i * (22.8 / 25);
    if (Math.abs(Math.abs(z) - 3.3) < 0.85) continue;
    if (y < 6 && Math.abs(z) < 2.1) continue;
    if (y < 4.5 && Math.abs(Math.abs(z) - 7.6) < 1.45) continue;
    S.add(onWall(low ? nicheLow : nicheTall, SX, y, z, 'W', 0.05), 'stone_dark');
    S.box(SX - 0.24, SX - 0.05, y + 0.08, y + 0.08 + fig * 0.62, z - 0.19, z + 0.19, 'stone');           // robe
    S.box(SX - 0.22, SX - 0.05, y + 0.08 + fig * 0.62, y + 0.08 + fig * 0.86, z - 0.15, z + 0.15, 'stone'); // shoulders
    S.box(SX - 0.2, SX - 0.05, y + 0.08 + fig * 0.86, y + 0.08 + fig, z - 0.09, z + 0.09, 'stone_light');   // head
  }

  // ---- East end: gable, ambulatory, Lady Chapel
  { const sh = new THREE.Shape(); sh.moveTo(-CW - 0.4, 0); sh.lineTo(CW + 0.4, 0); sh.lineTo(0, yR + 1.4 - yC); sh.closePath();
    S.add(new THREE.ExtrudeGeometry(sh, { depth: 0.7, bevelEnabled: false }), 'stone', mat(XE - 0.2, yC, 0, Math.PI / 2)); }
  win(XE + 0.5, 12.8, 0, 'E', 7.6, 8.6, 5);
  for (const s of [-1, 1]) { S.box(XE - 0.9, XE + 0.9, D, 25, s * (CW + 0.4) - 0.9, s * (CW + 0.4) + 0.9, 'stone'); pinnacle(XE, 25, s * (CW + 0.4), 1.4, 1, 3.6); }
  S.box(XE, XE + 7, D, 9.5, -AW, AW, 'stone'); S.box(XE, XE + 7.2, 9.5, 10.3, -AW - 0.2, AW + 0.2, 'stone_light');
  S.box(XE + 7, XE + 28, D, 11.5, -5, 5, 'stone');
  S.add(gableX(XE + 0.5, XE + 28.2, 0, 5.3, 11.5, 15.8), 'lead');
  { const sh = new THREE.Shape(); sh.moveTo(-5.3, 0); sh.lineTo(5.3, 0); sh.lineTo(0, 5.2); sh.closePath();
    S.add(new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }), 'stone', mat(XE + 27.9, 11.5, 0, Math.PI / 2)); }
  win(XE + 28.4, 3, 0, 'E', 5.2, 7.6, 4);
  for (const s of [-1, 1]) {
    for (const x of [XE + 11, XE + 17, XE + 23]) win(x, 3.4, s * 5, s > 0 ? 'S' : 'N', 2.8, 6, 2);
    for (const x of [XE + 14, XE + 20, XE + 27.4]) { S.box(x - 0.5, x + 0.5, D, 10, s > 0 ? 5 : -6.8, s > 0 ? 6.8 : -5, 'stone'); pinnacle(x, 10, s * 6, 0.8, 1.6, 2.2); }
    S.box(XE + 7, XE + 15, D, 8.6, s > 0 ? 5 : -AW, s > 0 ? AW : -5, 'stone');
    win(XE + 15, 2.6, s * 8.2, 'E', 3, 4.8, 2); win(XE + 3.5, 2.8, s * AW, s > 0 ? 'S' : 'N', 3, 5, 2);
  }

  // ---- Chapter House (south of the south tower)
  const CZ0 = TZ + TH, CZ1 = CZ0 + 21;
  S.box(-5.6, 5.6, D, 12.5, CZ0, CZ1, 'stone');
  S.add(gableZ(CZ0, CZ1 + 0.2, 0, 5.9, 12.5, 17), 'lead');
  { const sh = new THREE.Shape(); sh.moveTo(-5.9, 0); sh.lineTo(5.9, 0); sh.lineTo(0, 5.3); sh.closePath();
    S.add(new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }), 'stone', mat(0, 12.5, CZ1 - 0.1)); }
  win(0, 4, CZ1 + 0.4, 'S', 5, 7.4, 3);
  for (const z of [CZ0 + 4, CZ0 + 10.5, CZ0 + 17]) { win(-5.6, 5, z, 'W', 2.6, 5.6, 1); win(5.6, 5, z, 'E', 2.6, 5.6, 1); }
  for (const z of [CZ0 + 7.2, CZ0 + 13.8, CZ1]) for (const s of [-1, 1]) S.box(s > 0 ? 5.6 : -7, s > 0 ? 7 : -5.6, D, 11, z - 0.5, z + 0.5, 'stone');

  // ---- North porch
  S.box(-32.5, -25.5, D, 8.6, -AW - 5.5, -AW, 'stone');
  S.add(gableZ(-AW - 5.7, -AW, -29, 3.8, 8.6, 11.6), 'lead');
  { const sh = new THREE.Shape(); sh.moveTo(-3.8, 0); sh.lineTo(3.8, 0); sh.lineTo(0, 3.6); sh.closePath();
    S.add(new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }), 'stone', mat(-29, 8.6, -AW - 5.9)); }
  S.add(onWall(pointedArch(3.4, 5.6), -29, 0, -AW - 5.5, 'N', 0.06), 'stone_light');
  S.add(onWall(pointedArch(2.6, 5), -29, 0, -AW - 5.5, 'N', 0.12), 'void');

}
