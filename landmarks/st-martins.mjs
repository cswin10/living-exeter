// St Martin's Church, Cathedral Close — hand-modelled landmark (facts: docs/landmarks/st-martins.md).
// Model frame: origin on the ground at the centre of the west front (the gable that faces the Close);
// +z = out into the Close (west-south-west), +x = to the right as you face it (towards Mol's), metres.
// Plan follows the OSM outline: a 7 m wide nave running 21 m back, tower on the left (lane) side set 6 m back.
import { THREE, mat, gableZ, gableWall, pointedArch, rect, onWall, prism } from './kit.mjs';

export const meta = {
  id: 'st-martins', name: "St Martin's Church",
  place: { x: -14.9, z: -102.9, ry: -60.6 * Math.PI / 180 }, radius: 40, door: [-1, 3.5],
  footprint: [
    [[-3.2, -3.5], [-3.4, -0.3], [-0.4, 0.1], [3.4, 0.3], [3.6, -7.7], [3.5, -13.5], [3.3, -22.4], [-3.6, -19.7], [-4.1, -10.3], [-5.6, -10.2], [-5.9, -6], [-4.5, -5.5], [-4.6, -3.7]],
    [[-2.4, 0], [-2.4, 1.7], [-1.9, 1.7], [-1.9, 0]], [[-0.1, 0], [-0.1, 1.7], [0.4, 1.7], [0.4, 0]], // porch side walls (the doorway stays open)
  ],
  osm: ['way/177964266'],
};

export function build(K) {
  const HI = K.detail, D = -2, R = 'heavitree_dark', yE = 5.7, yR = 9.0, C = 'stone_warm';
  // ---- nave: red Heavitree rubble, gable end to the Close
  K.add(prism([[-3.5, 0], [3.45, 0], [3.4, -22.2], [-3.6, -19.8]], D, yE), R, undefined, { kind: 8, shade: 180 });
  K.add(gableZ(-20.6, -0.3, 0, 3.75, yE, yR), 'slate_dark');
  K.add(gableWall(0, yE, -0.45, 'S', 3.6, yR - yE + 0.45, 0.45), R, undefined, { kind: 8, shade: 180 });
  K.add(gableWall(0, yE, -20.9, 'S', 3.6, yR - yE, 0.4), R, undefined, { kind: 8, shade: 180 });
  for (const s of [-1, 1]) { // raking stone coping on the west gable
    const L = Math.hypot(3.75, yR - yE + 0.5);
    K.add(new THREE.BoxGeometry(L, 0.22, 0.6), 'heavitree_dark', mat(s * 1.85, (yE + yR) / 2 + 0.38, -0.25, 0, 0, -s * Math.atan2(yR - yE + 0.45, 3.7)));
  }
  // the big five-light Perpendicular west window in cream-painted stone
  const wx = 0.35, wy = 2.9, ww = 2.9, wh = 4.7;
  const archY = (o) => { const r = ww / 2, sp = wh - ww * 0.85, t = Math.sqrt(Math.max(0, 1 - Math.abs(o) / r)), c = sp + (wh - sp) * 0.62; return sp * (1 - t) * (1 - t) + 2 * (1 - t) * t * c + t * t * wh; };
  K.add(onWall(pointedArch(ww + 0.8, wh + 0.65), wx, wy - 0.3, 0, 'S', 0.05), C);
  K.add(onWall(pointedArch(ww, wh), wx, wy, 0, 'S', 0.1), 'glass_dark');
  if (HI) {
    for (let i = 1; i < 5; i++) { const o = -ww / 2 + i * ww / 5; K.box(wx + o - 0.055, wx + o + 0.055, wy, wy + archY(o) - 0.05, 0.1, 0.2, C, { kind: 0 }); }
    K.box(wx - ww / 2, wx + ww / 2, wy + 1.75, wy + 1.88, 0.1, 0.2, C, { kind: 0 });
    K.box(wx - ww / 2 + 0.1, wx + ww / 2 - 0.1, wy + 3.0, wy + 3.1, 0.1, 0.2, C, { kind: 0 });   // springing of the panel tracery
    for (const o of [-ww * 0.2, 0, ww * 0.2]) K.box(wx + o - 0.04, wx + o + 0.04, wy + 3.1, wy + archY(o) - 0.05, 0.1, 0.18, C, { kind: 0 });
  }
  // small square two-light window low on the right; glazed notice case left of the porch (no text)
  K.add(onWall(rect(1.3, 1.1), 2.3, 1.2, 0, 'S', 0.05), C); K.add(onWall(rect(1.0, 0.8), 2.3, 1.35, 0, 'S', 0.1), 'glass_dark');
  if (HI) { K.box(2.27, 2.33, 1.35, 2.15, 0.1, 0.16, C, { kind: 0 }); K.box(-3.3, -2.5, 1.2, 2.0, 0, 0.12, 'wood_dark'); }

  // ---- little gabled porch, left of centre
  const px = -1.0, pd = 1.7;
  K.box(px - 1.4, px + 1.4, D, 2.3, 0, pd, R, { kind: 8, shade: 180 });
  K.add(gableZ(0, pd + 0.2, px, 1.65, 2.3, 4.0), 'slate_dark');
  K.add(gableWall(px, 2.3, pd - 0.15, 'S', 1.4, 1.5, 0.2), R, undefined, { kind: 8, shade: 180 });
  K.add(onWall(pointedArch(1.9, 2.75), px, 0, pd, 'S', 0.06), C);
  K.add(onWall(pointedArch(1.45, 2.45), px, 0, pd, 'S', 0.11), 'void');
  K.add(new THREE.CircleGeometry(0.2, 10), C, mat(px, 3.15, pd + 0.07));
  if (HI) for (let i = 0; i <= 6; i++) K.add(new THREE.PlaneGeometry(0.04, 1.9), 'iron', mat(px - 0.66 + i * 0.22, 0.95, pd + 0.14)); // iron gates

  // ---- tower: plain, flat-topped, salmon colour-wash; banded half-round stair turret on its front-left corner
  const T = 'brick_red', tx0 = -5.9, tx1 = -1.4, tz0 = -10.3, tz1 = -5.8, tH = 14.6;
  K.box(tx0, tx1, D, tH, tz0, tz1, T, { kind: 8 });
  K.box(tx0 - 0.12, tx1 + 0.12, tH - 1.0, tH - 0.8, tz0 - 0.12, tz1 + 0.12, T, { kind: 0, shade: 180 });
  K.box(tx0 + 0.35, tx1 - 0.35, tH - 0.3, tH - 0.2, tz0 + 0.35, tz1 - 0.35, 'lead');
  const lz = (tz0 + tz1) / 2, lx = (tx0 + tx1) / 2;
  for (const [dir, x, z] of [['S', lx + 0.5, tz1], ['N', lx, tz0], ['W', tx0, lz - 0.4], ['E', tx1, lz]]) K.add(onWall(rect(0.7, 1.5), x, 11.3, z, dir, 0.06), 'void');
  const cx = tx0 + 0.25, cz = tz1 - 0.15, tr = 1.05, trH = 15.7;
  K.add(new THREE.CylinderGeometry(tr, tr, trH - D, HI ? 16 : 8), T, mat(cx, (trH + D) / 2, cz), { kind: 0 });
  for (let y = 1.5; HI && y < trH - 0.5; y += 1.45) K.add(new THREE.CylinderGeometry(tr + 0.05, tr + 0.05, 0.14, 16, 1, true), R, mat(cx, y, cz), { kind: 0, shade: 185 });
}
