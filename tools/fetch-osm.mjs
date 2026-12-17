// Fetches OpenStreetMap data (ODbL, © OpenStreetMap contributors) for the world bbox with ONE Overpass request.
// Result is cached in .cache/osm/osm.json and never refetched while the cache exists (delete the file to refresh).
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { toLonLat } from '../shared/geo.mjs';

export const BBOX = { x0: -1280, z0: -1024, x1: 1024, z1: 1024 };
const MARGIN = 50;
const OUT_DIR = '.cache/osm', OUT = `${OUT_DIR}/osm.json`;
const ENDPOINT = 'https://overpass-api.de/api/interpreter';

const [w, n] = toLonLat(BBOX.x0 - MARGIN, BBOX.z0 - MARGIN);
const [e, s] = toLonLat(BBOX.x1 + MARGIN, BBOX.z1 + MARGIN);
const bbox = [s, w, n, e].map(v => v.toFixed(6)).join(',');
const POI_KEYS = '^(amenity|shop|tourism|historic|leisure|office|craft|public_transport|place)$';

const query = `[out:json][timeout:240][maxsize:536870912][bbox:${bbox}];
(
  way["building"]; relation["building"];
  way["building:part"]; relation["building:part"];
  way["highway"];
  node["highway"="street_lamp"];
  way["waterway"]; relation["waterway"="riverbank"];
  way["natural"="water"]; relation["natural"="water"]; way["water"]; relation["water"];
  way["landuse"~"^(grass|meadow|recreation_ground|village_green|cemetery|allotments|forest)$"];
  relation["landuse"~"^(grass|meadow|recreation_ground|village_green|cemetery|allotments|forest)$"];
  way["leisure"~"^(park|garden|pitch|playground)$"]; relation["leisure"~"^(park|garden|pitch|playground)$"];
  way["natural"~"^(wood|scrub|grassland)$"]; relation["natural"~"^(wood|scrub|grassland)$"];
  way["amenity"="grave_yard"]; relation["amenity"="grave_yard"];
  way["landuse"="residential"]; relation["landuse"="residential"];
  way["barrier"~"^(wall|city_wall|retaining_wall|fence|hedge)$"];
  way["historic"="citywalls"];
  node["natural"="tree"]; way["natural"="tree_row"];
  node["name"][~"${POI_KEYS}"~"."];
  way["name"][~"${POI_KEYS}"~"."];
  relation["name"][~"${POI_KEYS}"~"."];
  node["name"]["railway"="station"]; way["name"]["railway"="station"];
);
out geom;`;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function fetchOsm() {
  if (fs.existsSync(OUT) && fs.statSync(OUT).size > 1000) {
    console.log(`[fetch-osm] cached: ${OUT} (${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB) — not refetching`);
    return OUT;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  let wait = 15000;
  for (let attempt = 1; attempt <= 6; attempt++) {
    console.log(`[fetch-osm] request ${attempt} bbox ${bbox}`);
    // Uses curl (honours HTTPS_PROXY / CA env in sandboxes; Node's built-in fetch does not use proxies).
    const tmp = `${OUT_DIR}/response.tmp`;
    const r = spawnSync('curl', ['-sS', '--max-time', '300', '-o', tmp, '-w', '%{http_code}', '-A', 'living-exeter-build/0.1',
      '-H', 'Accept: application/json', '--data-urlencode', 'data@-', ENDPOINT], { input: query, encoding: 'utf8' });
    const status = +(r.stdout || '').trim().slice(-3) || 0;
    if (r.status !== 0 || status === 0) { console.log('[fetch-osm] network error:', (r.stderr || '').trim()); await sleep(wait); wait *= 2; continue; }
    if ([429, 502, 503, 504].includes(status)) { console.log(`[fetch-osm] HTTP ${status}, backing off ${wait / 1000}s`); await sleep(wait); wait *= 2; continue; }
    const text = fs.readFileSync(tmp, 'utf8'); fs.rmSync(tmp, { force: true });
    if (status !== 200) throw new Error(`[fetch-osm] HTTP ${status}: ${text.slice(0, 400)}`);
    let json; try { json = JSON.parse(text); } catch { throw new Error('[fetch-osm] response is not JSON: ' + text.slice(0, 300)); }
    if (json.remark && /error|timed out/i.test(json.remark)) {
      console.log('[fetch-osm] overpass remark:', json.remark); await sleep(wait); wait *= 2; continue;
    }
    json.fetched = new Date().toISOString(); json.bbox = { s, w, n, e };
    fs.writeFileSync(OUT, JSON.stringify(json));
    console.log(`[fetch-osm] saved ${json.elements.length} elements, ${(text.length / 1e6).toFixed(1)} MB, osm_base ${json.osm3s?.timestamp_osm_base}`);
    return OUT;
  }
  throw new Error('[fetch-osm] gave up after retries');
}

if (import.meta.url === `file://${process.argv[1]}`) await fetchOsm();
