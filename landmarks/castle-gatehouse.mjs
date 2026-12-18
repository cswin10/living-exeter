// Rougemont Castle gatehouse (early Norman, c.1068) with the later castellated gateway beside it —
// hand-modelled landmark (facts: docs/landmarks/castle-gatehouse.md).
// Model frame: origin on the ground at the middle of the gatehouse front; +z = out, down Castle Street
// (south-south-east), +x = to the right as you face it (where the road now passes), metres.
import { THREE, mat, roundArch, rect, onWall } from './kit.mjs';

const GX = 7.4, GZ = -11.3; // the road gate (OSM barrier node) in model coordinates
export const meta = {
  id: 'castle-gatehouse', name: 'Rougemont Castle Gatehouse',
  place: { x: 5.35, z: -369.15, ry: 30 * Math.PI / 180 }, radius: 45, door: [5.5, -2],
  footprint: [
    [[-3.3, 0], [-2.0, 0], [-2.0, -2.2], [2.0, -2.2], [2.0, 0], [3.3, 0], [3.3, -12.1], [-3.7, -12]], // tower with its two forward spurs
    // gateway piers (the arch stays open). The left one is drawn as a wedge reaching forward along the tower flank so that it
    // swallows the stub of generic OSM city wall that would otherwise stand in the road in front of the arch.
    [[3.3, -6.0], [6.5, -9.6], [6.5, -10.5], [GX - 1.9, GZ + 0.4], [GX - 1.9, GZ - 0.4], [3.3, GZ - 0.4]],
    [[GX + 1.9, GZ - 0.4], [GX + 1.9, GZ + 0.4], [11.6, GZ + 0.4], [11.6, GZ - 0.4]],
  ],
  osm: ['way/191449762'],
};

export function build(K) {
  const HI = K.detail, D = -3, R = 'heavitree_dark', RD = 'heavitree_dark', P = 'stone_warm', k8 = { kind: 8, shade: 205 };
  const TOP = 13.3, yS = 9.4, ar = 2.0, zb = -2.2;
  // ---- tower body and the two spur walls that carry the great arch
  K.box(-3.3, 3.3, D, TOP, -12, zb, RD, { kind: 8, shade: 178 });
  for (const s of [-1, 1]) {
    K.box(s > 0 ? ar : -3.3, s > 0 ? 3.3 : -ar, D, yS, zb, 0, R, k8);
    K.box(s > 0 ? ar - 0.15 : -3.45, s > 0 ? 3.45 : -ar + 0.15, D, 2.6, zb, 0.18, R, { kind: 8, shade: 185 }); // battered footing
    K.box(s > 0 ? ar - 0.1 : -3.4, s > 0 ? 3.4 : -ar + 0.1, yS - 0.3, yS, zb, 0.1, P, { shade: 185 });       // impost
    if (HI) for (let y = 3.0; y < yS - 0.6; y += 1.3) K.box(s > 0 ? 2.75 : -3.34, s > 0 ? 3.34 : -2.75, y, y + 0.5, -0.55, 0.04, P, { shade: 165 }); // pale quoins
    K.box(s * 3.3 - 0.2, s * 3.3 + 0.2, D, 8.0, -7.2, -6.0, R, k8);                                        // pilaster buttress on each flank
  }
  { const s = new THREE.Shape(); s.moveTo(-3.3, yS); s.lineTo(-ar, yS); s.absarc(0, yS, ar, Math.PI, 0, true); s.lineTo(3.3, yS); s.lineTo(3.3, TOP); s.lineTo(-3.3, TOP); s.closePath();
    K.add(new THREE.ExtrudeGeometry(s, { depth: -zb, bevelEnabled: false, curveSegments: 8 }), R, mat(0, 0, zb), k8); }
  K.add(new THREE.RingGeometry(ar, ar + 0.5, 14, 1, 0, Math.PI), P, mat(0, yS, 0.04), { shade: 185 });       // pale voussoirs of the great arch
  // inside the recess: the blocked Norman gate arch with two slits, and the pair of triangular-headed windows
  K.box(-ar, ar, D, 3.4, zb, zb + 0.5, RD, { kind: 8, shade: 175 });
  K.add(new THREE.RingGeometry(1.45, 1.85, 12, 1, 0, Math.PI), P, mat(0, 5.2, zb + 0.06), { shade: 180 });
  K.add(new THREE.CircleGeometry(1.45, 12, 0, Math.PI), R, mat(0, 5.2, zb + 0.05), k8);
  K.add(onWall(rect(2.9, 1.8), 0, 3.4, zb, 'S', 0.05), R, undefined, k8);
  for (const s of [-1, 1]) {
    K.add(onWall(rect(0.4, 1.8), s * 1.65, 3.4, zb, 'S', 0.06), P, undefined, { shade: 180 });
    K.add(onWall(rect(0.2, 0.75), s * 0.42, 4.9, zb, 'S', 0.08), 'void');
    const tw = (w, h, a) => { const t = new THREE.Shape(); t.moveTo(-w / 2, 0); t.lineTo(w / 2, 0); t.lineTo(w / 2, h); t.lineTo(0, h + a); t.lineTo(-w / 2, h); t.closePath(); return t; };
    K.add(onWall(tw(1.15, 0.95, 0.85), s * 0.62, 9.35, zb, 'S', 0.05), P, undefined, { shade: 185 });
    K.add(onWall(tw(0.7, 0.8, 0.6), s * 0.62, 9.55, zb, 'S', 0.09), 'void');
  }
  // ragged remains of the parapet
  const mer = [[-3.3, -2.1, 1.0], [-0.9, 0.2, 0.7], [2.0, 3.3, 1.1]];
  for (const [a, b, h] of mer) K.box(a, b, TOP, TOP + h, -0.6, 0, R, k8);
  if (HI) for (const s of [-1, 1]) for (const [a, b, h] of [[-11.9, -10.6, 0.9], [-8.2, -6.9, 0.6], [-4.3, -3.0, 0.9], [-1.6, -0.6, 0.8]]) K.box(s > 0 ? 2.7 : -3.3, s > 0 ? 3.3 : -2.7, TOP, TOP + h, a, b, RD, { kind: 8, shade: 190 });
  K.box(-3.3, 3.3, TOP, TOP + 0.5, -12, -11.4, RD, { kind: 8, shade: 190 });

  // ---- the later embattled gateway over the road, right of the tower and set back level with its rear
  const gw0 = 3.3, gw1 = 11.6, gy = 3.1, gr = 1.9, gt = 6.2;
  { const s = new THREE.Shape(); s.moveTo(gw0, D); s.lineTo(GX - gr, D); s.lineTo(GX - gr, gy); s.absarc(GX, gy, gr, Math.PI, 0, true); s.lineTo(GX + gr, D); s.lineTo(gw1, D); s.lineTo(gw1, gt); s.lineTo(gw0, gt); s.closePath();
    K.add(new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: false, curveSegments: 8 }), R, mat(0, 0, GZ - 0.4), { kind: 8, shade: 215 }); }
  K.add(new THREE.RingGeometry(gr, gr + 0.4, 14, 1, 0, Math.PI), P, mat(GX, gy, GZ + 0.44), { shade: 185 });
  K.box(gw0, gw1, gt, gt + 0.25, GZ - 0.5, GZ + 0.5, R, { kind: 8, shade: 215 });
  for (let x = gw0 + 0.45; x < gw1; x += 1.3) K.box(x - 0.38, x + 0.38, gt + 0.25, gt + 1.05, GZ - 0.4, GZ + 0.4, R, { kind: 8, shade: 215 });
  if (HI) { // iron grille in the head of the arch (the gates below stand open)
    for (let i = -3; i <= 3; i++) { const o = i * 0.5, h = Math.sqrt(gr * gr - o * o); K.add(new THREE.PlaneGeometry(0.05, h), 'iron', mat(GX + o, gy + h / 2, GZ)); }
    K.box(GX - gr, GX + gr, gy - 0.05, gy + 0.05, GZ - 0.03, GZ + 0.03, 'iron');
  }
}
