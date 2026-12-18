// Quality tiers (budgets in ARCHITECTURE.md) + AUTO mode driven by a 2 s frame-time average with hysteresis.
// ?quality=low|medium|high forces a tier (always do this in headless tests: software GL frame times mean nothing).
export const TIERS = {
  //        pixel ratio cap, shadow map, shadow box half-size (m), hi/lo streaming radii (m, to the chunk edge), trees
  low:    { pixelRatio: 1,   shadow: 0,    shadowRange: 0,   hiRadius: 60,  loRadius: 420,  loRadiusCity: 800,  treeDensity: 0.5, lowDetail: true },
  medium: { pixelRatio: 1.5, shadow: 1024, shadowRange: 95,  hiRadius: 110, loRadius: 620,  loRadiusCity: 1200, treeDensity: 0.8 },
  high:   { pixelRatio: 2,   shadow: 2048, shadowRange: 130, hiRadius: 170, loRadius: 1100, loRadiusCity: 1700, treeDensity: 1 },
};
const ORDER = ['low', 'medium', 'high'];

export class Quality {
  constructor(forced) {
    this.auto = !ORDER.includes(forced); this.tier = this.auto ? 'medium' : forced; this.version = 0;
    this.acc = 0; this.frames = 0; this.goodWindows = 0; this.holdUntil = 0; this.penalty = 20; this.lastUp = -1e9; this.avgMs = 16.7; this.onChange = null;
  }
  get settings() { return TIERS[this.tier]; }
  get label() { return (this.auto ? 'auto·' : '') + this.tier; }
  set(tier, auto = false) { this.auto = auto; if (tier !== this.tier && TIERS[tier]) { this.tier = tier; this.version++; this.onChange?.(this); } else if (this.onChange) this.onChange(this); }
  cycle() { const modes = ['auto', 'low', 'medium', 'high'], cur = this.auto ? 'auto' : this.tier, next = modes[(modes.indexOf(cur) + 1) % 4];
    if (next === 'auto') { this.auto = true; this.goodWindows = 0; this.holdUntil = 0; this.onChange?.(this); } else this.set(next, false); }
  /** Call once per frame with the real frame delta (seconds). `busy` = chunks still streaming in (do not judge those frames). */
  frame(dt, busy, now = performance.now() / 1000) {
    if (dt > 0.25) return;                                      // tab was hidden / a one-off hitch
    this.acc += dt; this.frames++;
    if (this.acc < 2) return;
    const ms = this.acc / this.frames * 1000; this.avgMs = ms; this.acc = 0; this.frames = 0;
    if (!this.auto || busy) { this.goodWindows = 0; return; }
    const i = ORDER.indexOf(this.tier);
    if (ms > 22 && i > 0) {                                     // too slow: step down now
      if (now - this.lastUp < 12) this.penalty = Math.min(300, this.penalty * 2.5);   // we had just stepped up: it did not hold, back off for longer
      this.holdUntil = now + this.penalty; this.goodWindows = 0; this.set(ORDER[i - 1], true);
    } else if (i < 2 && now > this.holdUntil && ms < this.upThreshold) {
      // comfortably fast for 3 windows (6 s) in a row: try one step up
      if (++this.goodWindows >= 3) { this.goodWindows = 0; this.lastUp = now; this.set(ORDER[i + 1], true); }
    } else this.goodWindows = 0;
  }
  // "Fast" is < 12 ms on high-refresh screens. On a 60 Hz screen rAF never reports less than 16.7 ms, so a rock-solid 60 counts.
  get upThreshold() { return this.refreshMs && this.refreshMs > 14 ? this.refreshMs * 1.04 : 12; }
  /** Feed the first second of frames to learn the display's refresh interval (minimum frame time seen). */
  calibrate(dt) { const ms = dt * 1000; if (ms > 4 && ms < 50) this.refreshMs = Math.min(this.refreshMs || 50, ms); }
}
