// Shared geodesy for the data pipeline and the app.
// World frame: origin at Exeter Cathedral, +x = east, +z = SOUTH (three.js), y = up, metres.
export const ORIGIN = { lon: -3.52985, lat: 50.72250 };
const R = 6378137;
const D2R = Math.PI / 180;
const KX = R * D2R * Math.cos(ORIGIN.lat * D2R);
const KZ = R * D2R;
export const toLocal = (lon, lat) => [(lon - ORIGIN.lon) * KX, -(lat - ORIGIN.lat) * KZ];
export const toLonLat = (x, z) => [ORIGIN.lon + x / KX, ORIGIN.lat - z / KZ];
export const CHUNK = 256; // metres
export const chunkOf = (x, z) => [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];
export const lon2tile = (lon, z) => (lon + 180) / 360 * 2 ** z;
export const lat2tile = (lat, z) => (1 - Math.asinh(Math.tan(lat * D2R)) / Math.PI) / 2 * 2 ** z;
export const tile2lon = (x, z) => x / 2 ** z * 360 - 180;
export const tile2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) / D2R;
