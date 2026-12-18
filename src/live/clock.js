// Exeter's real local time (Europe/London, so GMT/BST is handled), with overrides for testing.
// ?t=HH.h fixes the hour of day; ?date=YYYY-MM-DD fixes the date; ?speed=N runs time N times faster.
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' });
function londonParts(date) {
  const o = {}; for (const p of fmt.formatToParts(date)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, hh: +o.hour, mm: +o.minute, ss: +o.second, weekday: o.weekday };
}
/** UTC Date for a given London wall-clock time on a given London calendar day. */
function londonToDate(y, m, d, hourFloat) {
  let t = Date.UTC(y, m - 1, d, 0, 0, 0) + hourFloat * 3600000;
  for (let i = 0; i < 2; i++) { const p = londonParts(new Date(t)); const got = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss); t += (Date.UTC(y, m - 1, d, 0, 0, 0) + hourFloat * 3600000) - got; }
  return new Date(t);
}
export function seasonOf(month, day) { // meteorological-ish, with leaf state in mind
  const md = month * 100 + day;
  return md >= 1120 || md < 315 ? 'winter' : md < 520 ? 'spring' : md < 925 ? 'summer' : 'autumn';
}
export function makeClock(params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')) {
  const speed = +params.get('speed') || 1, tOver = params.get('t'), dOver = params.get('date');
  const realStart = Date.now(); let base = new Date();
  const p0 = londonParts(base);
  let [y, m, d] = dOver ? dOver.split('-').map(Number) : [p0.y, p0.m, p0.d];
  const live = tOver === null && !dOver && speed === 1;
  if (!live) base = londonToDate(y, m, d, tOver !== null ? +tOver : p0.hh + p0.mm / 60);
  const clock = {
    live, date: base, hour: 0, minute: 0, weekday: 'Mon', dayOfYear: 1, month: 1, day: 1, season: 'winter', label: '',
    /** Jump to an hour of day (0..24) on the current date: used by the debug panel. */
    setHour(h) { base = londonToDate(clock.year, clock.month, clock.day, h); clock._start = Date.now(); clock.live = false; clock.update(); },
    /** Jump to another calendar day (keeps the time of day): used by the season buttons. */
    setDate(y, m, d) { base = londonToDate(y, m, d, clock.hour); clock._start = Date.now(); clock.live = false; clock.update(); },
    setLive() { clock.live = true; clock.update(); },
    _start: realStart,
    update() {
      const now = clock.live ? new Date() : new Date(base.getTime() + (Date.now() - clock._start) * (speed === 1 && tOver !== null ? 0 : speed));
      const p = londonParts(now);
      clock.date = now; clock.hour = p.hh + p.mm / 60 + p.ss / 3600; clock.minute = p.mm; clock.weekday = p.weekday;
      clock.year = p.y; clock.month = p.m; clock.day = p.d; clock.season = seasonOf(p.m, p.d);
      clock.dayOfYear = Math.floor((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(p.y, 0, 0)) / 86400000);
      clock.label = `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`;
      return clock;
    },
  };
  return clock.update();
}
