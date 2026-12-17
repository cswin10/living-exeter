// DEGRADED source used ONLY when the OpenStreetMap cache (.cache/osm/osm.json) is missing:
// streets from OS Open Roads (OGL v3, via Exeter-3D-City-Model `roads.geojson`) and building footprints from the
// EA-LiDAR blobs. No places, water, green or barriers exist in this mode (nothing is invented). The manifest records it.
import fs from 'node:fs';
import { toLocal } from '../../shared/geo.mjs';
import { ringArea, pointInRing, ringCentroid } from './geom.mjs';

const CLASS = { motorway: 'motorway', a_road: 'primary', b_road: 'secondary', minor: 'tertiary', local: 'residential', access: 'service', restricted: 'service' };
export function loadFallback(bbox, margin = 50) {
  const ways = [], polys = []; let id = 1;
  const g = JSON.parse(fs.readFileSync('.cache/solan/site/data/roads.geojson', 'utf8'));
  for (const f of g.features) {
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [];
    for (const l of lines) {
      const pts = l.map(c => toLocal(c[0], c[1]).map(v => Math.round(v * 100) / 100));
      if (!pts.some(p => p[0] > bbox.x0 - margin && p[0] < bbox.x1 + margin && p[1] > bbox.z0 - margin && p[1] < bbox.z1 + margin)) continue;
      const tags = { highway: CLASS[f.properties.c] || 'unclassified' }; if (f.properties.n) tags.name = f.properties.n;
      if (f.properties.c === 'restricted') tags.access = 'private';
      ways.push({ type: 'way', id: id++, tags, pts, closed: false });
    }
  }
  const blobs = JSON.parse(fs.readFileSync('.cache/extract/lidar_buildings.json', 'utf8')), seen = new Set();
  for (const b of blobs) {
    const rings = b.rings.map(r => { const o = r.slice(); if (o.length > 1 && o[0][0] === o.at(-1)[0] && o[0][1] === o.at(-1)[1]) o.pop(); return o; }).filter(r => r.length >= 3 && Math.abs(ringArea(r)) > 12);
    rings.sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a)));
    const outers = [];
    for (const r of rings) { const o = outers.find(o => pointInRing(r[0][0], r[0][1], o.outer)); if (o) o.inners.push(r); else outers.push({ outer: r, inners: [] }); }
    for (const o of outers) {
      const c = ringCentroid(o.outer), k = `${Math.round(c[0])}_${Math.round(c[1])}_${Math.round(Math.abs(ringArea(o.outer)) / 5)}`; if (seen.has(k)) continue; seen.add(k);
      if (ringArea(o.outer) < 0) o.outer.reverse(); for (const h of o.inners) if (ringArea(h) > 0) h.reverse();
      polys.push({ type: 'lidar', id: id++, tags: { building: 'yes' }, outer: o.outer, inners: o.inners });
    }
  }
  return { nodes: [], ways, polys, meta: { fallback: true } };
}
