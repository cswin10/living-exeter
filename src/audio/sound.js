// Subtle generated soundscape: wind, rain, river, gulls, footsteps. Everything is synthesised with
// WebAudio (no audio files, so no licences to track). Silent until the listener taps the sound button.
//
// Use: const sound = makeSound(); sound.toggle() from a user gesture; each frame sound.update(dt, state)
// with state = { wind (m/s), rain (0..1), water (0..1 nearness to river), night (0..1), outdoors (0..1), gulls (0..1) }.
// sound.step('paving'|'grass'|'road'|'wet') plays one footstep.
export function makeSound({ ContextClass = (typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null) } = {}) {
  let ctx = null, master, wind, windF, rain, rainF, river, gullT = 6, gust = 0, gustT = 0;
  const s = { on: false, available: !!ContextClass, level: 0.55,
    toggle() { return s.on ? s.disable() : s.enable(); },
    enable() {
      if (!ContextClass) return false;
      if (!ctx) build(new ContextClass());
      ctx.resume?.(); s.on = true; master.gain.setTargetAtTime(s.level, ctx.currentTime, 0.4); return true;
    },
    disable() { if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.15); s.on = false; return false; },
    /** For offline rendering in tests. */
    attach(context) { build(context); s.on = true; master.gain.value = s.level; return s; },
    update(dt, st = {}) {
      if (!ctx || !s.on) return;
      const t = ctx.currentTime, w = Math.min(1, (st.wind ?? 3) / 16), r = Math.min(1, st.rain ?? 0), out = st.outdoors ?? 1;
      gustT -= dt; if (gustT <= 0) { gust = Math.random(); gustT = 2 + Math.random() * 5; }
      const wv = (0.012 + 0.16 * w * w + 0.05 * w * gust) * out;
      wind.gain.setTargetAtTime(wv, t, 1.2); windF.frequency.setTargetAtTime(260 + 500 * w + 260 * gust * w, t, 1.5);
      rain.gain.setTargetAtTime(0.22 * Math.pow(r, 0.7) * out, t, 0.8); rainF.frequency.setTargetAtTime(2400 - 900 * r, t, 1);
      river.gain.setTargetAtTime(0.2 * Math.pow(Math.min(1, st.water ?? 0), 1.5), t, 0.8);
      gullT -= dt * (0.25 + (st.gulls ?? 0.3) * 1.2) * (1 - 0.92 * (st.night ?? 0)) * (1 - 0.6 * r);
      if (gullT <= 0) { gullT = 7 + Math.random() * 16; gull(0.05 + 0.07 * Math.random() + 0.08 * (st.gulls ?? 0.3), Math.random() * 2 - 1); }
    },
    step(surface = 'paving') {
      if (!ctx || !s.on) return;
      const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noise; src.loopStart = Math.random(); src.playbackRate.value = 0.8 + Math.random() * 0.5;
      const soft = surface === 'grass'; f.type = 'bandpass'; f.frequency.value = soft ? 380 : surface === 'wet' ? 1500 : 900 + Math.random() * 300; f.Q.value = soft ? 0.6 : 1.1;
      const peak = soft ? 0.05 : 0.085; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + (soft ? 0.16 : 0.1));
      src.connect(f).connect(g).connect(master); src.start(t, Math.random() * 1.5, 0.25);
    },
    get context() { return ctx; },
  };
  let noise;
  function build(context) {
    ctx = context; master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    // 3 s of white noise, shared by every voice
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3), ctx.sampleRate); const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (filterType, freq, q) => { const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true; const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; src.connect(f).connect(g).connect(master); src.start(0, Math.random() * 2); return [g, f]; };
    [wind, windF] = loop('bandpass', 400, 0.7);
    [rain, rainF] = loop('highpass', 2200, 0.4);
    let rf; [river, rf] = loop('lowpass', 520, 0.9);
    // slow wobble on the river so it is not a flat hiss
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.23; lg.gain.value = 120; lfo.connect(lg).connect(rf.frequency); lfo.start();
  }
  // A herring-gull-ish call: a few falling "kyow" notes with a nasal edge.
  function gull(vol, pan) {
    const t0 = ctx.currentTime + 0.05, n = 2 + Math.floor(Math.random() * 4), base = 1150 + Math.random() * 350;
    const out = ctx.createGain(); out.gain.value = vol; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 1.4;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) p.pan.value = pan;
    bp.connect(out); if (p) out.connect(p).connect(master); else out.connect(master);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.26 + Math.random() * 0.05), o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = base * (1 - i * 0.03);
      o.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = 9;
      for (const osc of [o, o2]) { osc.frequency.setValueAtTime(f * 0.82, t); osc.frequency.linearRampToValueAtTime(f * 1.18, t + 0.05); osc.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.22); }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      o.connect(g); o2.connect(g); g.connect(bp); o.start(t); o2.start(t); o.stop(t + 0.26); o2.stop(t + 0.26);
    }
  }
  s._gull = (v = 0.1) => ctx && gull(v, 0);
  return s;
}
