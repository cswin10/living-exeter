// The one palette. Baked data stores INDICES into this list, never colours, so the look can be
// retuned without rebuilding data. APPEND ONLY: never reorder or remove (indices are baked into chunks).
// Style: "Ink & Wash" — pale watercolour washes; warm light and glow come from lighting, not from here.
export const PALETTE = [
  // -- stone & landmark roles
  ['stone', '#e3dccb'], ['stone_light', '#f1ecdf'], ['stone_dark', '#b9ae99'], ['stone_warm', '#e0cfa8'],
  ['heavitree', '#b9705f'], ['heavitree_dark', '#96574a'], ['limestone_grey', '#c9c5b8'], ['granite', '#a9a9a6'],
  ['lead', '#a9b6bd'], ['glass', '#7f97a8'], ['glass_dark', '#5d7282'], ['void', '#5b5a60'], ['door', '#8b5e4b'], ['figure', '#f6f1e4'],
  // -- ordinary walls (Devon: lime render in creams/pastels, red brick, red Heavitree stone)
  ['wall_cream', '#f5f0e3'], ['wall_white', '#faf7ef'], ['wall_yellow', '#efe2bd'], ['wall_pink', '#ecd2c6'], ['wall_blue', '#d5e0e0'],
  ['wall_sage', '#dde3cf'], ['wall_grey', '#e0dcd2'], ['brick_red', '#c98672'], ['brick_orange', '#d39a7a'], ['brick_brown', '#b08a78'],
  ['brick_buff', '#dcc7a0'], ['concrete', '#d3d1ca'], ['timber_black', '#4a423d'], ['timber_oak', '#9a7a5c'],
  // -- roofs
  ['slate', '#8d9aa6'], ['slate_dark', '#7f8c99'], ['slate_blue', '#9aa5ae'], ['clay_tile', '#c58a70'], ['roof_flat', '#b9bbb8'], ['copper_green', '#9fc3b0'],
  // -- details
  ['white', '#fbf8f0'], ['wood_dark', '#6f5648'], ['wood_light', '#c4a27c'], ['iron', '#55575c'], ['gold', '#d9b65a'],
  ['fascia_green', '#5f7f6a'], ['fascia_blue', '#56708f'], ['fascia_red', '#a5554a'], ['fascia_black', '#45464c'], ['fascia_cream', '#e9dfc5'], ['fascia_teal', '#5c8f92'],
  ['awning_stripe', '#d98a6a'], ['boat_hull', '#d6d9dc'], ['rope', '#b9a27c'], ['cobble', '#bdb5a6'], ['quay_stone', '#cfc6b3'],
  ['leaf', '#93bf7d'], ['leaf_dark', '#7fb07b'], ['hedge', '#86a878'], ['trunk', '#8f7763'], ['brick_dark', '#9a5f52'], ['render_ochre', '#e3c58a'], ['door_oak', '#5c4a3c'],
  // -- street character (tools/lib/street-character.mjs). The eight shop_* entries are contiguous and in this order on purpose:
  //    the facade shader picks a plot's painted shopfront as shop_navy + (seed & 7).
  ['shop_navy', '#2b475d'], ['shop_teal', '#2f6a72'], ['shop_mustard', '#dfb740'], ['shop_black', '#2c2c30'],
  ['shop_green', '#33594a'], ['shop_cream', '#ece3c8'], ['shop_red', '#8e3d35'], ['shop_grey', '#878b90'],
  ['brick_deep', '#ad5d46'], ['brick_postwar', '#c6ad90'], ['portland', '#e9e5d8'],
];
export const PALETTE_INDEX = Object.fromEntries(PALETTE.map(([k], i) => [k, i]));
export const P = (name) => { const i = PALETTE_INDEX[name]; if (i === undefined) throw new Error('unknown palette key: ' + name); return i; };
export const MAX_PALETTE = 96;
