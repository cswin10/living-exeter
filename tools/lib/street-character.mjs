// Street character: per-street presets for the GENERATED building fronts, keyed by the street's real (OpenStreetMap) name.
// Building outlines and heights stay real; this table only decides how the walls that face a named street are dressed:
// plot rhythm, wall colours, painted shopfront colours, and the street dressing (hanging signs, lanterns, festoons, setts).
// Sources: docs/landmarks/gandy-street.md and docs/landmarks/high-street.md (both written from photographs).
// Nothing here may carry a shop name, brand or logo.
//
// STREETS[name] = [section, ...]. A wall belongs to the first section whose `where` box (world metres, optional) holds its midpoint.
//   reach     how far from the street centre line a wall may be and still count as fronting it (metres)
//   plot      [min, max] plot width in metres: long frontages are cut into plots, each with its own colours and window rhythm
//   fronts    weighted list of front types:
//               kind   'town' (painted timber shopfront, sash windows above) | 'timber' (black-and-white timber framing over a
//                      shopfront) | 'postwar' (plain range: wide regular windows over a flat shopfront band)
//               wall   palette key of the upper floors;  brick: true draws broken brick courses
//               shop   palette keys (from SHOP_COLOURS) the painted shopfront may take
//               top    [min, max] metres the front rises above the real eave as a parapet (varies the skyline plot by plot)
//               house  true = no shopfront: windows to the ground and one panelled door in the `shop` colour
//               gable  true adds a street-facing gable over the plot (timber fronts)
//               w      weight
//   signs     { h:[min,max] }            blank hanging sign on a black bracket, one per plot, metres above the ground
//   lanterns  { every, h }               black wall lantern every N metres along the street, alternating sides
//   festoon   { every, h }               bulb strings zig-zagging across the street between the fronts
//   setts     { half, strip }            stone setts on the ground `half` metres each side of the centre line, with a smoother
//                                        central strip `strip` metres wide (0 = none)
export const SHOP_COLOURS = ['shop_navy', 'shop_teal', 'shop_mustard', 'shop_black', 'shop_green', 'shop_cream', 'shop_red', 'shop_grey']; // index = seed & 7
export const FRONT_KIND = { town: 9, timber: 10, postwar: 11 };

const GEORGIAN_SHOPS = ['shop_navy', 'shop_black', 'shop_mustard', 'shop_teal', 'shop_green', 'shop_cream'];
const SOBER_SHOPS = ['shop_black', 'shop_navy', 'shop_green', 'shop_cream', 'shop_grey', 'shop_red'];
const DOORS = ['shop_cream', 'shop_black', 'shop_green', 'shop_navy'];
const PLAIN_SHOPS = ['shop_black', 'shop_grey', 'shop_cream', 'shop_navy', 'shop_red'];

export const STREETS = {
  'Gandy Street': [{
    id: 'gandy', reach: 11, plot: [4.5, 7],
    fronts: [
      { kind: 'town', wall: 'brick_deep', brick: true, shop: GEORGIAN_SHOPS, top: [0, 0.7], w: 40 },
      { kind: 'town', wall: 'brick_dark', brick: true, shop: GEORGIAN_SHOPS, top: [0, 0.7], w: 18 },
      { kind: 'town', wall: 'brick_red', brick: true, shop: GEORGIAN_SHOPS, top: [0, 0.5], w: 10 },
      { kind: 'town', wall: 'wall_cream', shop: GEORGIAN_SHOPS, top: [0.2, 0.9], w: 20 },
      { kind: 'town', wall: 'wall_white', shop: GEORGIAN_SHOPS, top: [0.2, 0.9], w: 10 },
    ],
    signs: { h: [3.5, 4.1] }, lanterns: { every: 17, h: 3.7 }, festoon: { every: 9, h: 6.4 }, setts: { half: 7, strip: 1.5 },
  }],
  // High Street has two characters (docs/landmarks/high-street.md). The split at x = 27 is the Bedford Street junction:
  // an approximation of where the 1942 bombing and post-war rebuilding begin.
  'High Street': [{
    id: 'high-west', where: { x: [-9999, 27] }, reach: 17, plot: [5.5, 9],
    fronts: [
      { kind: 'town', wall: 'wall_white', shop: SOBER_SHOPS, top: [0.2, 1.0], w: 20 },
      { kind: 'town', wall: 'wall_cream', shop: SOBER_SHOPS, top: [0.2, 1.0], w: 18 },
      { kind: 'town', wall: 'wall_yellow', shop: SOBER_SHOPS, top: [0.2, 0.8], w: 5 },
      { kind: 'town', wall: 'brick_deep', brick: true, shop: SOBER_SHOPS, top: [0.2, 0.9], w: 18 },
      { kind: 'town', wall: 'brick_red', brick: true, shop: SOBER_SHOPS, top: [0.2, 0.9], w: 8 },
      { kind: 'town', wall: 'stone', shop: SOBER_SHOPS, top: [0.3, 1.0], w: 12 },
      { kind: 'timber', wall: 'wall_white', shop: ['shop_black', 'shop_green', 'shop_red'], gable: true, w: 9 },
    ],
  }, {
    id: 'high-east', where: { x: [27, 9999] }, reach: 19, plot: [16, 28],
    fronts: [
      { kind: 'postwar', wall: 'brick_postwar', brick: true, shop: PLAIN_SHOPS, top: [0.2, 0.6], w: 50 },
      { kind: 'postwar', wall: 'portland', shop: PLAIN_SHOPS, top: [0.2, 0.6], w: 28 },
      { kind: 'postwar', wall: 'brick_brown', brick: true, shop: PLAIN_SHOPS, top: [0.2, 0.6], w: 22 },
    ],
  }],
  // Cathedral Yard: the tall stucco and brick fronts facing the Green from the north-west (photos: royal-clarence 01-02, cathedral 13).
  'Cathedral Yard': [{
    id: 'cathedral-yard', reach: 16, plot: [6, 10],
    fronts: [
      { kind: 'town', wall: 'wall_white', shop: SOBER_SHOPS, top: [0.3, 1.0], w: 40 },
      { kind: 'town', wall: 'wall_cream', shop: SOBER_SHOPS, top: [0.3, 1.0], w: 14 },
      { kind: 'town', wall: 'brick_deep', brick: true, shop: SOBER_SHOPS, top: [0.2, 0.8], w: 22 },
      { kind: 'town', wall: 'brick_red', brick: true, shop: SOBER_SHOPS, top: [0.2, 0.8], w: 8 },
      { kind: 'town', wall: 'stone', shop: SOBER_SHOPS, top: [0.3, 1.0], w: 8 },
      { kind: 'timber', wall: 'wall_white', shop: ['shop_black', 'shop_green'], gable: true, w: 8 },
    ],
  }],
  // Cathedral Close: Georgian red-brick houses with white sashes, no shops (photos: high-street 10-11).
  'Cathedral Close': [{
    id: 'cathedral-close', reach: 16, plot: [8, 14],
    fronts: [
      { kind: 'town', house: true, wall: 'brick_deep', brick: true, shop: DOORS, top: [0, 0.3], w: 55 },
      { kind: 'town', house: true, wall: 'brick_red', brick: true, shop: DOORS, top: [0, 0.3], w: 20 },
      { kind: 'town', house: true, wall: 'wall_white', shop: DOORS, top: [0, 0.4], w: 10 },
      { kind: 'town', house: true, wall: 'heavitree', shop: DOORS, top: [0, 0.3], w: 8 },
    ],
  }],
  // The streets below are set from general knowledge of the streets, not from a photo fact sheet (DECISIONS.md 28). They are kept
  // deliberately plain: only the broad character each street is well known for, no dressing, nothing specific to one building.
  // South Street was largely destroyed in the 1942 bombing and rebuilt after the war as plain brick ranges of shops.
  'South Street': [{
    id: 'south-street', reach: 17, plot: [12, 22],
    fronts: [
      { kind: 'postwar', wall: 'brick_postwar', brick: true, shop: PLAIN_SHOPS, top: [0.2, 0.6], w: 55 },
      { kind: 'postwar', wall: 'brick_brown', brick: true, shop: PLAIN_SHOPS, top: [0.2, 0.6], w: 25 },
      { kind: 'postwar', wall: 'portland', shop: PLAIN_SHOPS, top: [0.2, 0.6], w: 20 },
    ],
  }],
  // Fore Street: narrow mixed Georgian and Victorian shop fronts running down the hill, brick and painted render.
  'Fore Street': [{
    id: 'fore-street', reach: 15, plot: [5, 8.5],
    fronts: [
      { kind: 'town', wall: 'brick_deep', brick: true, shop: GEORGIAN_SHOPS, top: [0.1, 0.8], w: 28 },
      { kind: 'town', wall: 'brick_red', brick: true, shop: GEORGIAN_SHOPS, top: [0.1, 0.8], w: 14 },
      { kind: 'town', wall: 'wall_cream', shop: GEORGIAN_SHOPS, top: [0.2, 0.9], w: 26 },
      { kind: 'town', wall: 'wall_white', shop: GEORGIAN_SHOPS, top: [0.2, 0.9], w: 22 },
      { kind: 'town', wall: 'wall_yellow', shop: GEORGIAN_SHOPS, top: [0.2, 0.8], w: 6 },
    ],
  }],
  // Palace Gate: a short residential street of Georgian houses between South Street and the Bishop's Palace gate.
  'Palace Gate': [{
    id: 'palace-gate', reach: 13, plot: [7, 12],
    fronts: [
      { kind: 'town', house: true, wall: 'brick_deep', brick: true, shop: DOORS, top: [0, 0.3], w: 45 },
      { kind: 'town', house: true, wall: 'wall_cream', shop: DOORS, top: [0, 0.4], w: 30 },
      { kind: 'town', house: true, wall: 'wall_white', shop: DOORS, top: [0, 0.4], w: 25 },
    ],
  }],
  // Southernhay: the long Georgian red-brick terraces with white sashes, facing the gardens.
  ...Object.fromEntries(['Southernhay West', 'Southernhay East', 'Southernhay'].map(n => [n, [{
    id: n.toLowerCase().replace(/ /g, '-'), reach: 22, plot: [7, 9.5],
    fronts: [
      { kind: 'town', house: true, wall: 'brick_deep', brick: true, shop: DOORS, top: [0, 0.2], w: 70 },
      { kind: 'town', house: true, wall: 'brick_red', brick: true, shop: DOORS, top: [0, 0.2], w: 30 },
    ],
  }]])),
};
export const MAX_REACH = Math.max(...Object.values(STREETS).flat().map(s => s.reach));

/** The section of `name` that holds (x,z), or null. */
export function sectionFor(name, x, z) {
  const list = STREETS[name]; if (!list) return null;
  for (const s of list) { const w = s.where; if (!w || ((!w.x || (x >= w.x[0] && x < w.x[1])) && (!w.z || (z >= w.z[0] && z < w.z[1])))) return s; }
  return null;
}

/** Cut a frontage of `len` metres into plots. r: rng. -> [[d0, d1], ...] (metres along the frontage). */
export function cutPlots(len, range, r) {
  const mid = (range[0] + range[1]) / 2; if (len < range[1] + 1) return [[0, len]];
  const n = Math.max(2, Math.round(len / (range[0] + (range[1] - range[0]) * r())));
  const w = []; let sum = 0; for (let i = 0; i < n; i++) { const v = mid * (0.78 + 0.44 * r()); w.push(v); sum += v; }
  const out = []; let d = 0; for (let i = 0; i < n; i++) { const e = i === n - 1 ? len : d + w[i] * len / sum; out.push([d, e]); d = e; }
  return out;
}

/** Pick one front type and its colours for a plot. prev: the previous plot on the same frontage (to avoid repeats). */
export function pickFront(section, r, prev, P) {
  let total = 0; for (const f of section.fronts) total += f.w;
  let f = section.fronts[0];
  for (let tries = 0; tries < 3; tries++) { let v = r() * total; for (const c of section.fronts) { v -= c.w; if (v <= 0) { f = c; break; } } if (!prev || f.wall !== prev.wall || section.fronts.length < 2) break; }
  let shop = f.shop[Math.floor(r() * f.shop.length) % f.shop.length];
  if (prev && shop === prev.shop && f.shop.length > 1) shop = f.shop[(f.shop.indexOf(shop) + 1 + Math.floor(r() * (f.shop.length - 1))) % f.shop.length];
  const ci = SHOP_COLOURS.indexOf(shop); if (ci < 0) throw new Error('street-character: unknown shopfront colour ' + shop);
  const top = f.top ? f.top[0] + (f.top[1] - f.top[0]) * r() : 0;
  return { kind: FRONT_KIND[f.kind], wall: f.wall, pal: P(f.wall), shop, shopPal: P(shop), gable: !!f.gable,
    seed: ci | (f.brick ? 8 : 0) | (Math.floor(r() * 8) << 4) | (f.house ? 128 : 0),   // seed byte: bits 0-2 shopfront / door colour, bit 3 brick, bits 4-6 variety, bit 7 house
    shade: 200 + Math.round((r() - 0.5) * 22), top: Math.round(top * 10) / 10 };
}
