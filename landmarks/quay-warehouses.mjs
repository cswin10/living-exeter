// The two great quay warehouses of 1835 on Exeter Quay — hand-modelled landmark (facts: docs/landmarks/quay-warehouses.md).
// Model frame: origin at the front right-hand corner of the pale (west) warehouse; +z = out across the quay to the river
// (south-west), +x = along the frontage to the right (east-south-east), metres. Plan from OSM way/200071256:
// pale limestone warehouse x -21.5..0, a recessed glazed link x 0..5.3, red warehouse x 5.3..36.
import { THREE, mat, roundArch, rect, onWall, prism, poly3 } from './kit.mjs';

export const meta = {
  id: 'quay-warehouses', name: 'Quay Warehouses',
  place: { x: -42.9, z: 451.1, ry: -37.7 * Math.PI / 180 }, radius: 70, door: [8, 3],
  footprint: [[[-15.2, -13.1], [-19.1, -13.1], [-21.5, 0], [0, 0], [-0.2, -2.4], [5.3, -2], [5.3, 0], [36, -0.2], [36.9, -7.4], [34.6, -7.8], [6.1, -11.4], [6.2, -18.5], [0.7, -18.5], [0.5, -12], [-7.9, -12.8], [-7.7, -19.2], [-14.4, -19.5]]],
  osm: ['way/200071256'],
};

export function build(K) {
  const HI = K.detail, D = -2, pl = { kind: 0 }, k8 = { kind: 8 };
  const hip = (x0, x1, z0, z1, yE, yR, key = 'slate') => { // hipped roof, ridge along x
    const zm = (z0 + z1) / 2, i = (z1 - z0) / 2, a = [x0, yE, z1], b = [x1, yE, z1], c = [x1, yE, z0], d = [x0, yE, z0], r1 = [x0 + i, yR, zm], r2 = [x1 - i, yR, zm];
    K.add(poly3([a, b, r2, r1], [0, 1, 1]), key); K.add(poly3([c, d, r1, r2], [0, 1, -1]), key); K.add(poly3([b, c, r2], [1, 1, 0]), key); K.add(poly3([d, a, r1], [-1, 1, 0]), key);
  };
  const FL = 2.75; // storey height

  // ---- west warehouse: pale limestone rubble, red brick quoins and round-headed brick surrounds; five bays, two with loading doors
  const aE = 13.4, A = 'limestone_grey', BR = 'brick_red';
  K.add(prism([[-21.5, 0], [0, 0], [0, -13], [-19.1, -13.1]], D, aE), A, undefined, k8);
  K.box(-14.4, -7.7, D, 10.5, -19.4, -13, A, k8); K.box(-14.5, -7.6, 10.5, 10.7, -19.5, -13, 'slate');
  K.box(-21.9, 0.3, aE, aE + 0.25, -13.4, 0.35, 'wall_grey', pl); hip(-22, 0.4, -13.5, 0.45, aE + 0.25, aE + 2.6);
  for (const x of [-21.5, 0]) K.add(onWall(rect(0.7, aE), x + (x < -1 ? 0.35 : -0.35), 0, 0, 'S', 0.04), BR, undefined, { shade: 185 });
  for (let i = 0; i < 5; i++) {
    const x = -21.5 + 4.3 * (i + 0.5), load = i === 1 || i === 3;
    for (let f = 0; f < 5; f++) {
      const y = f * FL + (f ? 0.75 : 0), w = f ? (load ? 1.5 : 1.25) : 2.1, h = f ? (load ? 1.9 : 1.55) : 2.5, yy = load && f ? f * FL + 0.15 : y;
      K.add(onWall(roundArch(w + 0.5, h + 0.3), x, yy, 0, 'S', 0.04), BR, undefined, { shade: 185 });
      K.add(onWall(roundArch(w, h), x, yy, 0, 'S', 0.08), f === 0 ? 'glass_dark' : load ? 'void' : 'glass');
      if (load && f && HI) { K.box(x - 0.95, x + 0.95, yy - 0.08, yy, 0, 0.55, 'iron'); K.box(x - 0.95, x + 0.95, yy + 0.85, yy + 0.9, 0.5, 0.55, 'iron'); }
    }
  }

  // ---- the modern glazed link, set back between the two
  K.box(0, 5.3, D, 12.6, -18.4, -2.2, 'concrete', pl); K.box(-0.1, 5.4, 12.6, 12.75, -18.5, -2.1, 'roof_flat');
  K.add(onWall(rect(5.1, 12.2), 2.65, 0.2, -2.2, 'S', 0.05), 'glass');
  if (HI) { for (const x of [1.4, 2.65, 3.9]) K.add(new THREE.PlaneGeometry(0.07, 12.2), 'iron', mat(x, 6.3, -2.12)); for (let f = 1; f < 5; f++) K.add(new THREE.PlaneGeometry(5.1, 0.07), 'iron', mat(2.65, f * FL, -2.12)); }

  // ---- east warehouse: dark red stone/brick, six bays, two columns of loading doors with pale shutters
  const bE = 14.6, Bc = 'heavitree_dark', n = 6, bw = (36 - 5.3) / n;
  K.add(prism([[5.3, 0], [36, -0.2], [36.9, -7.4], [6.1, -11.4]], D, bE), Bc, undefined, { kind: 8, shade: 205 });
  K.box(5.0, 37.2, bE, bE + 0.25, -11.6, 0.3, 'wall_grey', pl); hip(4.9, 37.3, -11.7, 0.4, bE + 0.25, bE + 2.3);
  for (let i = 0; i < n; i++) {
    const x = 5.3 + bw * (i + 0.5), load = i === 2 || i === 4;
    K.add(onWall(rect(3.0, 2.3), x, 0, 0, 'S', 0.05), 'void');                                  // wide ground-floor openings
    K.box(x - 1.6, x + 1.6, 2.3, 2.5, -0.05, 0.08, BR, { shade: 175 });
    for (let f = 1; f < 5; f++) {
      const y = f * FL + 0.8;
      if (load) {
        K.add(onWall(rect(1.3, 1.9), x, y - 0.5, 0, 'S', 0.07), f === 4 ? 'void' : 'glass');
        if (f < 4) for (const s of [-1, 1]) K.add(onWall(rect(0.7, 1.9), x + s * 1.02, y - 0.5, 0, 'S', 0.09), 'wall_blue', undefined, pl); // opened shutters
        if (HI) K.box(x - 0.8, x + 0.8, y - 0.58, y - 0.5, 0, 0.45, 'iron');
      } else {
        K.add(onWall(rect(1.5, 1.75), x, y - 0.12, 0, 'S', 0.04), BR, undefined, { shade: 175 });
        K.add(onWall(rect(1.15, 1.45), x, y, 0, 'S', 0.08), 'glass');
        if (HI) { K.add(new THREE.PlaneGeometry(0.05, 1.45), 'white', mat(x, y + 0.72, 0.1)); K.add(new THREE.PlaneGeometry(1.15, 0.05), 'white', mat(x, y + 0.72, 0.1)); }
      }
    }
  }
}
