// Live weather for Exeter behind a small provider interface, so the source is easy to swap.
// A provider is `async () => WeatherReading`. If every provider fails we fall back to a clearly
// labelled "typical for the month" reading (never presented as live).
//
// WeatherReading = { tempC, cloud (0..1), rainMmH, snowCmH, windMs, windFromDeg, gustMs, visibilityM,
//                    code (WMO), thunder (bool), fog (bool), time (ISO), source, live (bool), credit }
import { EXETER } from './sun.js';

export const PROVIDERS = {
  // Open-Meteo: no key; free tier is for non-commercial use (see CREDITS.md). Data CC BY 4.0.
  'open-meteo': async () => {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${EXETER.lat}&longitude=${EXETER.lon}` +
      '&current=temperature_2m,precipitation,rain,showers,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility' +
      '&wind_speed_unit=ms&timezone=Europe%2FLondon';
    const r = await fetch(u, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('open-meteo HTTP ' + r.status);
    const c = (await r.json()).current; if (!c || typeof c.temperature_2m !== 'number') throw new Error('open-meteo: unexpected response');
    const code = c.weather_code ?? 0;
    return {
      tempC: c.temperature_2m, cloud: (c.cloud_cover ?? 50) / 100, rainMmH: Math.max(c.precipitation ?? 0, (c.rain ?? 0) + (c.showers ?? 0)), snowCmH: c.snowfall ?? 0,
      windMs: c.wind_speed_10m ?? 0, windFromDeg: c.wind_direction_10m ?? 225, gustMs: c.wind_gusts_10m ?? c.wind_speed_10m ?? 0,
      visibilityM: c.visibility ?? 20000, code, thunder: code >= 95, fog: code === 45 || code === 48,
      time: c.time, source: 'Open-Meteo', live: true, credit: 'Weather data by Open-Meteo.com (CC BY 4.0)',
    };
  },
};
export const PROVIDER_ORDER = ['open-meteo'];

// Rough monthly normals for Exeter, used ONLY as a labelled fallback.
const TYPICAL_TEMP = [6, 6, 8, 10, 13, 16, 18, 18, 15, 12, 9, 7];
export function typicalWeather(month = new Date().getMonth() + 1) {
  return { tempC: TYPICAL_TEMP[month - 1], cloud: 0.6, rainMmH: 0, snowCmH: 0, windMs: 4.5, windFromDeg: 225, gustMs: 7, visibilityM: 20000, code: 2, thunder: false, fog: false,
    time: null, source: 'typical for the month (not live)', live: false, credit: '' };
}
/** Fixed readings for testing every kind of weather: ?weather=clear|cloud|rain|storm|fog|snow|wind */
export const PRESETS = {
  clear: { cloud: 0.08, rainMmH: 0, windMs: 2, gustMs: 3 },
  cloud: { cloud: 0.9, rainMmH: 0, windMs: 4, gustMs: 6 },
  rain: { cloud: 0.95, rainMmH: 2.5, windMs: 6, gustMs: 10, code: 63 },
  storm: { cloud: 1, rainMmH: 9, windMs: 14, gustMs: 22, code: 95, thunder: true },
  fog: { cloud: 0.8, rainMmH: 0, windMs: 1, gustMs: 2, visibilityM: 250, code: 45, fog: true },
  snow: { cloud: 0.95, rainMmH: 0, snowCmH: 1.2, windMs: 3, gustMs: 5, tempC: 0, code: 73 },
  wind: { cloud: 0.5, rainMmH: 0, windMs: 13, gustMs: 20 },
};
const KEY = 'living-exeter:weather';
export function makeWeather({ preset = null, order = PROVIDER_ORDER, month, refreshMinutes = 10, onChange = () => {} } = {}) {
  const w = { reading: typicalWeather(month), status: 'starting', preset, lastError: null, testMonth: null,
    /** A test date in another month: show that month's typical weather (labelled) rather than today's live reading. null = back to live. */
    setTestMonth(m) { w.testMonth = m || null; if (m) month = m; if (w.preset) w.setPreset(w.preset); else w.refresh(); },
    setPreset(name) { w.preset = name || null; if (w.preset) { w.reading = { ...typicalWeather(month), ...PRESETS[w.preset], source: `test: ${w.preset}`, live: false }; w.status = 'preset'; onChange(w); } else w.refresh(); },
    async refresh() {
      if (w.preset) return w.reading;
      if (w.testMonth) { w.reading = typicalWeather(w.testMonth); w.status = 'typical'; onChange(w); return w.reading; }
      for (const name of order) {
        try { const r = await PROVIDERS[name](); w.reading = r; w.status = 'live'; w.lastError = null;
          try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), r })); } catch {}
          onChange(w); return r; } catch (e) { w.lastError = String(e?.message || e); }
      }
      // all providers failed: a reading under 2 hours old is still honest if labelled; otherwise typical
      try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.at < 2 * 3600e3) { w.reading = { ...c.r, live: false, source: `${c.r.source}, ${Math.round((Date.now() - c.at) / 60000)} min ago` }; w.status = 'stale'; onChange(w); return w.reading; } } catch {}
      w.reading = typicalWeather(month); w.status = 'fallback'; onChange(w); return w.reading;
    },
    start() { if (w.preset) w.setPreset(w.preset); else { w.refresh(); w._t = setInterval(() => w.refresh(), refreshMinutes * 60000); } return w; },
    stop() { clearInterval(w._t); },
  };
  return w;
}
