// PRIMARY source: OpenStreetMap data as distributed by the Overture Maps Foundation (fetched by tools/fetch-overture.py into
// .cache/overture/*.json). Only features whose first source is OpenStreetMap are used (ODbL); Microsoft ML buildings, TomTom
// segments and the whole `place` theme are ignored. Features are converted to the same OSM-like shape as lib/osm.mjs
// ({nodes, ways, polys} with OSM-style tags) so the rest of the pipeline does not care where the data came from.
import fs from 'node:fs';
import { toLocal, toLonLat } from '../../shared/geo.mjs';
import { ringArea, interiorPoint, lineLength } from './geom.mjs';

const r2 = (v) => Math.round(v * 100) / 100;
const loc = (c) => { const p = toLocal(c[0], c[1]); return [r2(p[0]), r2(p[1])]; };
const openRing = (pts) => { const r = pts.slice(); if (r.length > 1 && Math.abs(r[0][0] - r.at(-1)[0]) < 0.011 && Math.abs(r[0][1] - r.at(-1)[1]) < 0.011) r.pop(); return r; };
const TYPE = { w: 'way', r: 'relation', n: 'node' };
function osmRef(f) { // -> {type, id, ref:'w123'} or null when the feature is not from OpenStreetMap
  const s = f.sources?.[0]; if (!s || s.dataset !== 'OpenStreetMap' || !s.record_id) return null;
  const m = /^([wrn])(\d+)/.exec(s.record_id); return m ? { type: TYPE[m[1]], id: +m[2], ref: m[1] + m[2] } : null;
}
function polysOf(geom) { // GeoJSON -> [{outer, inners}] in local metres
  const out = [], one = (rings) => { const outer = openRing(rings[0].map(loc)); if (outer.length < 3) return; if (ringArea(outer) < 0) outer.reverse();
    const inners = rings.slice(1).map(r => openRing(r.map(loc))).filter(r => r.length >= 3).map(r => (ringArea(r) > 0 ? r.reverse() : r)); out.push({ outer, inners }); };
  if (geom.type === 'Polygon') one(geom.coordinates); else if (geom.type === 'MultiPolygon') geom.coordinates.forEach(one);
  return out;
}
const tagsOf = (f) => Object.fromEntries(f.source_tags || []);
function splitLine(pts, cuts) { // cut a polyline at length fractions -> [{pts, mid}] (mid = fraction at the piece centre)
  const L = lineLength(pts); const fr = [...new Set([0, 1, ...cuts.filter(c => c > 0.0005 && c < 0.9995)])].sort((a, b) => a - b); if (fr.length === 2 || L <= 0) return [{ pts, mid: 0.5 }];
  const out = []; let acc = 0, k = 1, cur = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1]; const b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (k < fr.length - 1 && fr[k] * L <= acc + l + 1e-9) { const t = l > 0 ? Math.min(1, Math.max(0, (fr[k] * L - acc) / l)) : 0, p = [r2(pts[i - 1][0] + (b[0] - pts[i - 1][0]) * t), r2(pts[i - 1][1] + (b[1] - pts[i - 1][1]) * t)];
      cur.push(p); if (lineLength(cur) > 0.05) out.push({ pts: cur, mid: (fr[k - 1] + fr[k]) / 2 }); cur = [p]; k++; }
    cur.push(b); acc += l;
  }
  if (lineLength(cur) > 0.05) out.push({ pts: cur, mid: (fr[k - 1] + 1) / 2 });
  return out;
}
const LANDUSE_TAGS = { grass: { landuse: 'grass' }, park: { leisure: 'park' }, garden: { leisure: 'garden' }, pitch: { leisure: 'pitch' }, playground: { leisure: 'playground' }, recreation_ground: { landuse: 'recreation_ground' },
  cemetery: { landuse: 'cemetery' }, grave_yard: { amenity: 'grave_yard' }, allotments: { landuse: 'allotments' }, meadow: { landuse: 'meadow' }, orchard: { landuse: 'meadow' }, flowerbed: { landuse: 'grass' },
  village_green: { landuse: 'village_green' }, golf_course: { leisure: 'park' }, residential: { landuse: 'residential' }, retail: { landuse: 'retail' }, commercial: { landuse: 'commercial' }, pedestrian: { highway: 'pedestrian', area: 'yes' } };
const LAND_TAGS = { wood: { natural: 'wood' }, forest: { natural: 'wood' }, scrub: { natural: 'scrub' }, grass: { landuse: 'grass' }, grassland: { natural: 'grassland' }, wetland: { natural: 'grassland' } };
const BARRIERS = new Set(['wall', 'city_wall', 'retaining_wall', 'fence', 'hedge']);
const KIND_KEYS = ['amenity', 'leisure', 'tourism', 'historic', 'man_made', 'landuse', 'natural', 'waterway', 'railway', 'public_transport', 'highway', 'bridge'];
const NO_PLACE_LANDUSE = new Set(['residential', 'construction', 'brownfield', 'highway']);
const PLACE_INFRA = new Set(['bridge', 'viaduct', 'weir', 'railway_station', 'bus_station', 'ferry_terminal', 'artwork', 'bell_tower', 'pier', 'quay', 'monument', 'memorial', 'fountain']);

export function loadOverture(dir = '.cache/overture') {
  const read = (n) => { const f = `${dir}/${n}.json`; return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { features: [] }; };
  const nodes = [], ways = [], polys = [], pois = [], bridgePolys = []; let release = null, dropped = 0;
  const poi = (ref, name, kind, tags, x, z, extra) => { const ll = toLonLat(x, z); pois.push({ id: ref.ref, name, kind, tags: { name, ...tags }, x: r2(x), z: r2(z), lon: +ll[0].toFixed(7), lat: +ll[1].toFixed(7), ...extra }); };

  // ---- buildings
  const B = read('building'); release = B.release || release;
  for (const f of B.features) {
    const ref = osmRef(f); if (!ref) { dropped++; continue; }
    const tags = { building: f.class || 'yes' };
    if (f.subtype) tags._subtype = f.subtype;
    if (f.names?.primary) tags.name = f.names.primary;
    if (f.num_floors > 0) tags['building:levels'] = String(f.num_floors);
    if (f.roof_shape) tags['roof:shape'] = f.roof_shape;
    if (f.roof_material) tags['roof:material'] = f.roof_material;
    if (f.roof_color) tags['roof:colour'] = f.roof_color;
    if (f.facade_color) tags['building:colour'] = f.facade_color;
    if (f.facade_material) tags['building:material'] = f.facade_material;
    if (f.is_underground) tags.location = 'underground';
    if (f.has_parts) tags._has_parts = 'yes';
    const ps = polysOf(f.geom);
    ps.forEach((p, i) => polys.push({ type: ref.type, id: ref.id, tags, outer: p.outer, inners: p.inners, part: ps.length > 1 }));
    if (tags.name && ps.length && !f.is_underground) { const big = ps.slice().sort((a, b) => ringArea(b.outer) - ringArea(a.outer))[0], c = interiorPoint(big);
      const t = { building: tags.building }; if (tags['building:levels']) t['building:levels'] = tags['building:levels'];
      poi(ref, tags.name, `building=${f.class || f.subtype || 'yes'}`, t, c[0], c[1], { building: `${ref.type}/${ref.id}` }); }
  }
  // ---- streets
  for (const f of read('segment').features) {
    if (f.subtype !== 'road') continue; const ref = osmRef(f); if (!ref) { dropped++; continue; }
    if (f.geom.type !== 'LineString') continue;
    const flags = f.road_flags || []; if (flags.some(g => !g.between && g.values.includes('is_under_construction'))) continue;
    const pts = f.geom.coordinates.map(loc), cuts = [];
    for (const g of [...flags, ...(f.level_rules || [])]) if (g.between) cuts.push(g.between[0], g.between[1]);
    const base = { highway: f.class && f.class !== 'unknown' ? f.class : 'path' };
    if (f.names?.primary) base.name = f.names.primary;
    if (f.subclass === 'crosswalk') base.footway = 'crossing'; else if (f.subclass === 'sidewalk') base.footway = 'sidewalk'; else if (f.subclass) base.service = f.subclass;
    const w = f.width_rules?.find(r => !r.between)?.value; if (w > 0) base.width = String(w);
    const ar = f.access_restrictions || [];
    if (ar.some(a => (a.access_type === 'allowed' && a.when?.recognized?.includes('as_private') && !a.when?.mode) || (a.access_type === 'denied' && !a.when))) {
      base.access = 'private'; if (ar.some(a => ['allowed', 'designated'].includes(a.access_type) && a.when?.mode?.includes('foot') && !a.when?.recognized)) base.foot = 'yes'; }
    if (f.road_surface?.[0]?.value) base.surface = f.road_surface[0].value;
    splitLine(pts, cuts).forEach((piece) => {
      const on = (g) => !g.between || (piece.mid >= g.between[0] && piece.mid <= g.between[1]), tags = { ...base };
      for (const g of flags) if (on(g)) { if (g.values.includes('is_bridge')) tags.bridge = 'yes'; if (g.values.includes('is_tunnel')) tags.tunnel = 'yes'; if (g.values.includes('is_covered')) tags.covered = 'yes'; if (g.values.includes('is_under_construction')) tags._skip = 'yes'; }
      for (const g of f.level_rules || []) if (on(g)) tags.layer = String(g.value);
      if (!tags._skip) ways.push({ type: 'way', id: ref.id, tags, pts: piece.pts, closed: false });
    });
  }
  // ---- land use / land cover
  for (const [file, table] of [['land_use', LANDUSE_TAGS], ['land', LAND_TAGS]]) for (const f of read(file).features) {
    const ref = osmRef(f); if (!ref) { dropped++; continue; }
    const st = tagsOf(f), name = f.names?.primary;
    if (f.geom.type === 'Point') { if (f.class === 'tree') { const p = loc(f.geom.coordinates); nodes.push({ type: 'node', id: ref.id, tags: { natural: 'tree' }, x: p[0], z: p[1], lon: f.geom.coordinates[0], lat: f.geom.coordinates[1] }); } continue; }
    const ps = polysOf(f.geom); if (!ps.length) continue;
    const t = table[f.class]; if (t) for (const p of ps) polys.push({ type: ref.type, id: ref.id, tags: { ...t, ...(name ? { name } : {}) }, outer: p.outer, inners: p.inners });
    if (name && f.class !== 'island' && !(file === 'land_use' && NO_PLACE_LANDUSE.has(f.class))) {
      const big = ps.slice().sort((a, b) => ringArea(b.outer) - ringArea(a.outer))[0], c = interiorPoint(big), k = KIND_KEYS.find(k => st[k]);
      poi(ref, name, k ? `${k}=${st[k]}` : `${f.subtype}=${f.class}`, st, c[0], c[1], { area: big, plaza: f.class === 'pedestrian' });
    }
  }
  // ---- water
  const waterNames = new Map();
  for (const f of read('water').features) {
    const ref = osmRef(f); if (!ref) { dropped++; continue; }
    const st = tagsOf(f), name = f.names?.primary;
    if (f.class === 'swimming_pool' || f.class === 'fish_pass') continue;
    if (f.geom.type === 'LineString') { const tags = { waterway: f.class }; if (st.tunnel) tags.tunnel = st.tunnel; if (st.width) tags.width = st.width; if (name) tags.name = name;
      const pts = f.geom.coordinates.map(loc); ways.push({ type: 'way', id: ref.id, tags, pts, closed: false });
      if (name && !st.tunnel) { const m = pts[pts.length >> 1], prev = waterNames.get(name); if (!prev || (!prev.poly && lineLength(pts) > prev.len)) waterNames.set(name, { ref, st, x: m[0], z: m[1], len: lineLength(pts), poly: false, cls: f.class }); }
    } else for (const p of polysOf(f.geom)) { polys.push({ type: ref.type, id: ref.id, tags: { natural: 'water', water: f.class, ...(name ? { name } : {}) }, outer: p.outer, inners: p.inners });
      if (name) { const a = ringArea(p.outer), prev = waterNames.get(name); if (!prev || !prev.poly || a > prev.len) { const c = interiorPoint(p); waterNames.set(name, { ref, st, x: c[0], z: c[1], len: a, poly: true, cls: f.class }); } } }
  }
  for (const [name, w] of waterNames) poi(w.ref, name, w.st.waterway ? `waterway=${w.st.waterway}` : `water=${w.st.water || w.cls}`, w.st, w.x, w.z, { water: true });
  // ---- infrastructure: barriers, bridge decks, street lamps, a few named features
  const seenInfra = [];
  for (const f of read('infrastructure').features) {
    const ref = osmRef(f); if (!ref) { dropped++; continue; }
    const st = tagsOf(f), name = f.names?.primary, g = f.geom;
    if (f.subtype === 'barrier' && BARRIERS.has(f.class) && g.type !== 'Point') {
      const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'Polygon' ? g.coordinates : [];
      for (const l of lines) ways.push({ type: 'way', id: ref.id, tags: { barrier: f.class, ...(st.height ? { height: st.height } : {}) }, pts: l.map(loc), closed: false });
    }
    if (f.subtype === 'bridge' && (g.type === 'Polygon' || g.type === 'MultiPolygon')) for (const p of polysOf(g)) bridgePolys.push(p);
    if (f.class === 'street_lamp' && g.type === 'Point') { const p = loc(g.coordinates); nodes.push({ type: 'node', id: ref.id, tags: { highway: 'street_lamp' }, x: p[0], z: p[1], lon: g.coordinates[0], lat: g.coordinates[1] }); }
    if (name && PLACE_INFRA.has(f.class) && !(g.type === 'LineString' && f.subtype === 'bridge')) { // bridge LINES carry the road's name, not the bridge's
      let x, z, extra = {};
      if (g.type === 'Point') [x, z] = loc(g.coordinates);
      else if (g.type === 'LineString') { const pts = g.coordinates.map(loc); [x, z] = pts[pts.length >> 1]; extra.line = true; }
      else { const ps = polysOf(g); if (!ps.length) continue; [x, z] = interiorPoint(ps[0]); extra.area = ps[0]; }
      if (seenInfra.some(o => o.name === name && Math.hypot(o.x - x, o.z - z) < 80)) continue; seenInfra.push({ name, x, z });
      const k = KIND_KEYS.find(k => st[k]); poi(ref, name, k ? `${k}=${st[k]}` : `${f.subtype}=${f.class}`, st, x, z, extra);
    }
  }
  // one place per OSM object
  const seen = new Set(), uniq = []; for (const p of pois) { if (seen.has(p.id)) continue; seen.add(p.id); uniq.push(p); }
  uniq.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const p of polys) { if (ringArea(p.outer) < 0) p.outer.reverse(); }
  return { nodes, ways, polys, pois: uniq, bridgePolys, meta: { overture: true, release, droppedNonOsm: dropped, fetched: null, osmBase: null } };
}
