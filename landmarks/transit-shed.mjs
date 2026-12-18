// The Transit Shed on Exeter Quay — an open-sided quayside shed: a long slate roof on two rows of iron columns
// (facts: docs/landmarks/quay-warehouses.md). Model frame: origin at the centre of the shed; +x along it
// (roughly east), +z = towards the river. Plan from OSM way/367130362 (30 m x 8.8 m). No walls: you walk through.
import { THREE, mat, poly3 } from './kit.mjs';

export const meta = {
  id: 'transit-shed', name: 'Transit Shed',
  place: { x: -79.9, z: 455.6, ry: -9.6 * Math.PI / 180 }, radius: 40, door: [0, -4.4],
  // only the 14 column bases are solid (and they make the pipeline level the quay under the roof)
  footprint: [-15, -10, -5, 0, 5, 10, 15].flatMap(x => [-4.4, 4.4].map(z => [[x - 0.18, z - 0.18], [x + 0.18, z - 0.18], [x + 0.18, z + 0.18], [x - 0.18, z + 0.18]])),
  osm: ['way/367130362'],
};

export function build(K) {
  const HI = K.detail, L = 15, Wd = 4.4, yE = 4.1, yR = 5.9, o = 0.7, C = 'iron';
  const a = [-L - o, yE, Wd + o], b = [L + o, yE, Wd + o], c = [L + o, yE, -Wd - o], d = [-L - o, yE, -Wd - o], r1 = [-L + 3.2, yR, 0], r2 = [L - 3.2, yR, 0];
  K.add(poly3([a, b, r2, r1], [0, 1, 1]), 'slate'); K.add(poly3([c, d, r1, r2], [0, 1, -1]), 'slate'); K.add(poly3([b, c, r2], [1, 1, 0]), 'slate'); K.add(poly3([d, a, r1], [-1, 1, 0]), 'slate');
  K.box(-L - o, L + o, yE - 0.16, yE, -Wd - o, Wd + o, 'wood_light');                           // boarded underside
  K.box(-L - o - 0.03, L + o + 0.03, yE - 0.3, yE - 0.02, Wd + o - 0.04, Wd + o + 0.04, 'white'); K.box(-L - o - 0.03, L + o + 0.03, yE - 0.3, yE - 0.02, -Wd - o - 0.04, -Wd - o + 0.04, 'white');
  for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) {
    const x = -L + i * (2 * L / 6), z = s * Wd;
    if (HI) K.add(new THREE.CylinderGeometry(0.09, 0.12, yE + 1.5, 8, 1, true), C, mat(x, (yE - 1.5) / 2, z), { kind: 0 });
    else K.box(x - 0.1, x + 0.1, -1.5, yE, z - 0.1, z + 0.1, C);
    if (!HI) continue;
    K.box(x - 0.17, x + 0.17, -1.5, 0.35, z - 0.17, z + 0.17, C);
    for (const t of [-1, 1]) if (Math.abs(x + t * 1) < L + 0.5) K.add(new THREE.BoxGeometry(1.25, 0.07, 0.07), C, mat(x + t * 0.42, yE - 0.6, z, 0, 0, t * 0.9)); // curved brackets, drawn straight
  }
}
