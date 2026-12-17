// Registry of hand-modelled landmarks. Each module exports `meta` and `build(K)`.
// meta: { id, name, place:{x,z,ry} (world metres / radians; model +x rotated by ry about +y), radius,
//         door?:[x,z] model-frame point whose ground height sets the base level,
//         footprint:[rings of [x,z] in MODEL frame], osm?:['way/123', ...] buildings to suppress }
export const LANDMARKS = [
  () => import('./cathedral.mjs'),
];
