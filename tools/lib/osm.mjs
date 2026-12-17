// Loads the cached Overpass JSON (out geom) and converts it to local-metre features.
import fs from 'node:fs';
import { toLocal } from '../../shared/geo.mjs';
import { ringArea, pointInRing } from './geom.mjs';

const r2 = (v) => Math.round(v * 100) / 100;
const loc = (g) => { const p = toLocal(g.lon, g.lat); return [r2(p[0]), r2(p[1])]; };
const same = (a, b) => Math.abs(a[0] - b[0]) < 0.011 && Math.abs(a[1] - b[1]) < 0.011;
const openRing = (pts) => { const r = pts.slice(); if (r.length > 1 && same(r[0], r.at(-1))) r.pop(); return r; };

/** Join way fragments into closed rings. */
function assemble(lines) {
  const rings = [], open = lines.filter(l => l.length >= 2).map(l => l.slice());
  while (open.length) {
    let cur = open.pop(), grew = true;
    while (!same(cur[0], cur.at(-1)) && grew) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const l = open[i];
        if (same(l[0], cur.at(-1))) cur = cur.concat(l.slice(1));
        else if (same(l.at(-1), cur.at(-1))) cur = cur.concat(l.slice(0, -1).reverse());
        else if (same(l.at(-1), cur[0])) cur = l.concat(cur.slice(1));
        else if (same(l[0], cur[0])) cur = l.slice().reverse().concat(cur.slice(1));
        else continue;
        open.splice(i, 1); grew = true; break;
      }
    }
    if (cur.length >= 4 && same(cur[0], cur.at(-1))) rings.push(openRing(cur));
  }
  return rings;
}

/**
 * Returns { nodes:[{id,tags,x,z,lon,lat}], ways:[{id,tags,pts,closed}], polys:[{type,id,tags,outer,inners}] , meta }
 * polys = every closed way and every multipolygon relation, as polygons (one entry per outer ring).
 */
export function loadOsm(file = '.cache/osm/osm.json') {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const nodes = [], ways = [], polys = [];
  for (const e of raw.elements) {
    const tags = e.tags || {};
    if (e.type === 'node') { const [x, z] = toLocal(e.lon, e.lat); nodes.push({ type: 'node', id: e.id, tags, x: r2(x), z: r2(z), lon: e.lon, lat: e.lat }); }
    else if (e.type === 'way') {
      if (!e.geometry || e.geometry.length < 2) continue;
      const pts = e.geometry.filter(Boolean).map(loc), closed = pts.length >= 4 && same(pts[0], pts.at(-1));
      ways.push({ type: 'way', id: e.id, tags, pts, closed });
      if (closed) polys.push({ type: 'way', id: e.id, tags, outer: openRing(pts), inners: [] });
    } else if (e.type === 'relation') {
      if (tags.type && tags.type !== 'multipolygon') continue;
      const outerLines = [], innerLines = [];
      for (const m of e.members || []) {
        if (m.type !== 'way' || !m.geometry) continue;
        (m.role === 'inner' ? innerLines : outerLines).push(m.geometry.filter(Boolean).map(loc));
      }
      const outers = assemble(outerLines), inners = assemble(innerLines);
      for (const outer of outers) {
        const mine = inners.filter(h => pointInRing(h[0][0], h[0][1], outer) || pointInRing((h[0][0] + h[1][0]) / 2, (h[0][1] + h[1][1]) / 2, outer));
        polys.push({ type: 'relation', id: e.id, tags, outer, inners: mine, part: outers.length > 1 });
      }
    }
  }
  for (const p of polys) { if (ringArea(p.outer) < 0) p.outer.reverse(); for (const h of p.inners) if (ringArea(h) > 0) h.reverse(); }
  return { nodes, ways, polys, meta: { fetched: raw.fetched, osmBase: raw.osm3s?.timestamp_osm_base, elements: raw.elements.length } };
}
