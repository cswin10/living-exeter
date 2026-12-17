// Sun and moon position for Exeter. Pure maths, no dependencies. Angles in degrees.
// azimuth: clockwise from north; elevation: above the horizon.
export const EXETER = { lat: 50.7236, lon: -3.5275 };
const R = Math.PI / 180, D = 180 / Math.PI;
const jd = (date) => date.getTime() / 86400000 + 2440587.5;

export function sunPosition(date, lat = EXETER.lat, lon = EXETER.lon) {
  const n = jd(date) - 2451545.0;
  const L = (280.460 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * R;
  const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * R, eps = (23.439 - 0.0000004 * n) * R;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  return altAz(n, ra, dec, lat, lon);
}
function altAz(n, ra, dec, lat, lon) {
  const gmst = (280.46061837 + 360.98564736629 * n) % 360, H = ((gmst + lon) * R - ra);
  const la = lat * R, el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return { azimuth: (az * D + 360) % 360, elevation: el * D };
}
/** Low-precision moon (about 1 degree): good enough for a stylised sky. phase: 0 new, 0.5 full. */
export function moonPosition(date, lat = EXETER.lat, lon = EXETER.lon) {
  const n = jd(date) - 2451545.0;
  const L = (218.316 + 13.176396 * n) * R, M = (134.963 + 13.064993 * n) * R, F = (93.272 + 13.229350 * n) * R;
  const lam = L + 6.289 * R * Math.sin(M), bet = 5.128 * R * Math.sin(F), eps = 23.439 * R;
  const ra = Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(bet) * Math.sin(eps), Math.cos(lam));
  const dec = Math.asin(Math.sin(bet) * Math.cos(eps) + Math.cos(bet) * Math.sin(eps) * Math.sin(lam));
  const p = altAz(n, ra, dec, lat, lon);
  const sunL = ((280.460 + 0.9856474 * n) % 360) * R;
  p.phase = ((((lam - sunL) / (2 * Math.PI)) % 1) + 1) % 1;
  return p;
}
/** Unit vector pointing TO the body. World: +x east, +y up, +z south. */
export function toVector({ azimuth, elevation }) {
  const a = azimuth * R, e = elevation * R;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}
