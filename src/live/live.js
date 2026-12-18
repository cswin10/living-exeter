// LIVE EXETER: the real clock, sun, moon, season and weather, turned into the `env` object the rest of the app reads.
// Sources are swappable: see weather.js (PROVIDERS / PROVIDER_ORDER). If no provider answers, the reading is
// "typical for the month" and the status line says so plainly. Nothing here can throw into the frame loop.
import * as THREE from 'three';
import { makeClock } from './clock.js';
import { sunPosition, moonPosition, toVector } from './sun.js';
import { makeWeather, PRESETS } from './weather.js';
import { U } from '../engine/glsl.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const SEASON_DATES = { winter: [1, 15], spring: [4, 20], summer: [7, 1], autumn: [10, 20] };
let clock, weather, target = null, first = true, statusT = 0, panel = null;

/** WMO weather code -> plain words. */
export function describe(r) {
  const c = r.code ?? 0, mm = r.rainMmH ?? 0;
  if (c >= 95) return 'thunderstorm'; if (r.snowCmH > 0 || (c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (mm > 0.05 || (c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return mm >= 6 ? 'heavy rain' : mm >= 1.2 ? 'rain' : mm >= 0.3 ? 'light rain' : 'drizzle';
  if (r.fog || c === 45 || c === 48) return 'fog';
  return r.cloud > 0.85 ? 'overcast' : r.cloud > 0.55 ? 'cloudy' : r.cloud > 0.2 ? 'partly cloudy' : 'clear';
}
function targets(r) {
  const mm = r.rainMmH || 0, vis = r.visibilityM ?? 20000;
  return { cloud: Math.min(1, Math.max(0, r.cloud ?? 0.5)), rain: mm <= 0.02 ? 0 : Math.min(1, Math.pow(mm / 8, 0.5)), snow: Math.min(1, (r.snowCmH || 0) / 1.5),
    fog: Math.min(0.95, Math.max(r.fog ? 0.75 : 0, vis < 4000 ? 1 - vis / 4000 : 0)), speed: r.windMs ?? 3, gustMs: r.gustMs ?? r.windMs ?? 3,
    dir: (((r.windFromDeg ?? 225) + 180) % 360) * Math.PI / 180, tempC: r.tempC ?? 10, thunder: !!r.thunder };
}

export function init(app) {
  const q = app.query;
  clock = app.exeterClock = makeClock(q);
  weather = app.weather = makeWeather({ preset: q.get('weather') && PRESETS[q.get('weather')] ? q.get('weather') : null, month: clock.month, onChange: () => { target = targets(weather.reading); if (weather.reading.credit) addCredit(app, weather.reading.credit); } });
  app.env = { hour: 12, dayOfYear: 1, sunDir: new THREE.Vector3(0, 1, 0), moonDir: new THREE.Vector3(0, -1, 0), moonPhase: 0, sunElevation: 0, sunUp: 1, night: 0,
    cloud: 0.5, rain: 0, snow: 0, wet: 0, fog: 0, wind: { speed: 3, dir: 0.8, gust: 1 }, season: clock.season, weekday: clock.weekday, date: clock.date, clockLabel: clock.label,
    tempC: 10, thunder: false, live: false, source: '', status: 'starting', description: '' };
  target = targets(weather.reading);
  try { weather.start(); } catch { /* fallback reading already in place */ }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !weather.preset) weather.refresh(); });
  update(0, app);
  if (app.hud?.addButton) app.hud.addButton({ id: 'live', label: 'Time & weather', title: 'Try any time of day, season or weather', onClick: () => togglePanel(app) });
}
function addCredit(app, c) { const a = app.world && (app.world.credits ||= []); if (a && !a.includes(c)) a.push(c); }

export function update(dt, app) {
  const e = app.env; clock.update();
  e.hour = clock.hour; e.dayOfYear = clock.dayOfYear; e.season = clock.season; e.weekday = clock.weekday; e.date = clock.date; e.clockLabel = clock.label;
  const sp = sunPosition(clock.date), mp = moonPosition(clock.date);
  e.sunDir.fromArray(toVector(sp)); e.moonDir.fromArray(toVector(mp)); e.moonPhase = mp.phase; e.sunElevation = sp.elevation;
  e.sunUp = sstep(-2, 6, sp.elevation); e.night = 1 - sstep(-9, -1, sp.elevation);
  // ease weather towards the latest reading (instant on the first frame and for test presets)
  const t = target, k = first || weather.preset ? 1 : 1 - Math.exp(-dt / 12); first = false;
  e.cloud += (t.cloud - e.cloud) * k; e.rain += (t.rain - e.rain) * k; e.snow += (t.snow - e.snow) * k; e.fog += (Math.max(t.fog, 0.12 * t.rain) - e.fog) * k;
  e.tempC = t.tempC; e.thunder = t.thunder;
  const w = e.wind; w.speed += (t.speed - w.speed) * k; let dd = t.dir - w.dir; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); w.dir += dd * k;
  const gustiness = Math.max(0, t.gustMs - t.speed) / Math.max(2, t.speed);
  w.gust = 1 + gustiness * (0.5 + 0.5 * Math.sin(app.time * 0.37) * Math.sin(app.time * 0.13 + 1.7));
  // wet ground: soaks fast in rain, dries over ~20 minutes (quicker in sun and wind)
  if (weather.preset && k === 1 && e._wetPreset !== weather.preset) { e.wet = t.rain > 0.05 ? 1 : t.fog > 0.5 ? 0.3 : 0; e._wetPreset = weather.preset; }
  if (e.rain > 0.04) e.wet = Math.min(1, e.wet + dt * (0.03 + 0.25 * e.rain)); else e.wet = Math.max(0, e.wet - dt / 1200 * (1 + e.sunUp * (1 - e.cloud) + w.speed / 8));
  const r = weather.reading; e.live = !!r.live && clock.live; e.source = r.source; e.status = weather.status; e.description = describe(r);
  U.uWind.value.set(Math.sin(w.dir), -Math.cos(w.dir), Math.min(1, w.speed * w.gust / 15)); U.uRain.value = e.rain;
  statusT -= dt; if (statusT <= 0) { statusT = 1; app.hud?.setStatus?.(statusText(e, r)); if (panel) syncPanel(); }
}
function statusText(e, r) {
  const mph = Math.round(e.wind.speed * 2.237), from = COMPASS[Math.round((((e.wind.dir * 180 / Math.PI) + 180) % 360) / 45) % 8];
  const wx = `${Math.round(e.tempC)}° ${e.description} · wind ${from} ${mph} mph`;
  const tail = weather.status === 'live' ? (clock.live ? 'live' : 'live weather, test time')
    : weather.status === 'preset' ? `test weather: ${weather.preset}`
    : weather.status === 'stale' ? `last reading (${r.source})`
    : weather.status === 'typical' ? `typical for ${MONTHS[clock.month - 1]} (test date)`
    : weather.status === 'starting' ? 'checking the weather…' : `typical for ${MONTHS[clock.month - 1]} (live weather unavailable)`;
  return `Exeter ${e.clockLabel} · ${wx} · ${tail}`;
}

// ---- test panel: any time, season, weather -------------------------------------------------
function togglePanel(app) {
  if (panel) { panel.remove(); panel = null; return; }
  const root = app.hud.root(); if (!root) return;
  panel = document.createElement('div');
  panel.style.cssText = 'pointer-events:auto;position:absolute;right:calc(8px + env(safe-area-inset-right));top:calc(120px + env(safe-area-inset-top));width:min(270px,78vw);background:#faf6ec;border:1.5px solid #3a2c26;border-radius:10px;padding:10px 12px;font:13px/1.4 Georgia,serif;color:#3a2c26;box-shadow:0 6px 24px rgba(40,30,20,.22)';
  const btn = (label, data) => `<button data-k="${data}" style="font:inherit;background:#fff;border:1px solid #3a2c26;border-radius:6px;padding:9px 13px;margin:3px;min-width:44px;cursor:pointer">${label}</button>`;
  panel.innerHTML = `<div><b>Time</b> <span data-id="t"></span></div><input data-id="h" type="range" min="0" max="24" step="0.05" style="width:100%;height:34px">
    <div>${btn('Live time', 'livetime')}</div><div style="margin-top:6px"><b>Season</b></div><div>${Object.keys(SEASON_DATES).map(s => btn(s[0].toUpperCase() + s.slice(1), 'season:' + s)).join('')}</div>
    <div style="margin-top:6px"><b>Weather</b></div><div>${btn('Live', 'wx:')}${Object.keys(PRESETS).map(p => btn(p[0].toUpperCase() + p.slice(1), 'wx:' + p)).join('')}</div>`;
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart', 'touchmove', 'keydown']) panel.addEventListener(t, (ev) => ev.stopPropagation());
  panel.querySelector('[data-id=h]').addEventListener('input', (ev) => { clock.setHour(+ev.target.value); statusT = 0; });
  panel.addEventListener('click', (ev) => {
    const k = ev.target.dataset?.k; if (!k) return;
    if (k === 'livetime') { clock.setLive(); weather.setTestMonth(null); }
    else if (k.startsWith('season:')) { const [m, d] = SEASON_DATES[k.slice(7)]; clock.setDate(clock.year, m, d); weather.setTestMonth(m === new Date().getMonth() + 1 ? null : m); }
    else if (k.startsWith('wx:')) { first = true; weather.setPreset(k.slice(3) || null); }
    statusT = 0;
  });
  root.appendChild(panel); syncPanel();
}
function syncPanel() {
  const h = panel.querySelector('[data-id=h]'); if (document.activeElement !== h) h.value = clock.hour;
  panel.querySelector('[data-id=t]').textContent = `${clock.label} · ${clock.day} ${MONTHS[clock.month - 1]} · ${clock.season}${clock.live ? ' · live' : ''}`;
}
