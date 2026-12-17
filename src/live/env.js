// STAND-IN for the live clock/sun/weather modules (stage 4 replaces this). Produces the `env` object of the runtime contract
// from URL overrides: ?t=HH.h (default 14), ?date=YYYY-MM-DD (default today), ?weather=clear|cloud|rain|storm|fog.
import * as THREE from 'three';
const D2R = Math.PI / 180, LAT = 50.7225;
const WEATHER = {
  clear: { cloud: 0.15, rain: 0, wet: 0, fog: 0, wind: { speed: 2.5, dir: 4.0, gust: 4 } },
  cloud: { cloud: 0.8, rain: 0, wet: 0, fog: 0.05, wind: { speed: 4, dir: 4.0, gust: 7 } },
  rain:  { cloud: 0.95, rain: 0.6, wet: 0.85, fog: 0.15, wind: { speed: 6, dir: 3.9, gust: 10 } },
  storm: { cloud: 1, rain: 1, wet: 1, fog: 0.25, wind: { speed: 12, dir: 3.9, gust: 20 } },
  fog:   { cloud: 0.7, rain: 0, wet: 0.3, fog: 0.9, wind: { speed: 0.8, dir: 4.0, gust: 1 } },
};
/** Direction TO the sun for Exeter. Simple declination + hour-angle model (no equation of time). +x east, +z south. */
export function sunDirection(hour, dayOfYear, out = new THREE.Vector3()) {
  const dec = -23.44 * D2R * Math.cos(2 * Math.PI * (dayOfYear + 10) / 365), ha = (hour - 12.2) * 15 * D2R, lat = LAT * D2R;   // 12.2: solar noon at 3.5°W
  const sinEl = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha), el = Math.asin(sinEl);
  const az = Math.atan2(-Math.sin(ha) * Math.cos(dec), Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(ha));   // from north, clockwise
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}
export function init(app) {
  const q = app.query, d = q.get('date') ? new Date(q.get('date') + 'T12:00:00Z') : new Date();
  const doy = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5), m = d.getUTCMonth();
  const w = WEATHER[q.get('weather')] || WEATHER.clear;
  app.env = { hour: q.has('t') ? parseFloat(q.get('t')) : 14, dayOfYear: doy, sunDir: new THREE.Vector3(), sunUp: 1, night: 0, ...structuredClone(w),
    season: m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn', tempC: 10, live: false, source: 'url-override' };
  update(0, app);
}
export function update(dt, app) {
  const e = app.env; sunDirection(e.hour, e.dayOfYear, e.sunDir);
  const el = Math.asin(e.sunDir.y) / D2R, s = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  e.sunUp = s(-2, 6, el); e.night = 1 - s(-9, -1, el);
}
