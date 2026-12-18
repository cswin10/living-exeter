// Wires the generated soundscape (sound.js) to the world. Silent until the Sound button is tapped.
import { makeSound } from './sound.js';
let sound, btn, lastStep = 0, water = 0, t = 0;
export function init(app) {
  sound = app.sound = makeSound();
  if (!sound.available) return;
  btn = app.hud.addButton?.({ id: 'sound', label: 'Sound: off', title: 'Turn the soundscape on or off', onClick: () => { const on = sound.toggle(); btn.textContent = on ? 'Sound: on' : 'Sound: off'; } });
}
export function update(dt, app) {
  if (!sound?.on) return;
  const p = app.player || {}, e = app.env || {}, w = app.world;
  t -= dt;
  if (t <= 0 && w.surfaceAt && p.x !== undefined) { // how much river is nearby: sample two rings around the listener twice a second
    t = 0.5; let n = 0, hit = 0;
    for (const r of [8, 22, 45]) for (let a = 0; a < 8; a++) { n++; if (w.surfaceAt(p.x + Math.cos(a * 0.785) * r, p.z + Math.sin(a * 0.785) * r) === 'water') hit += r < 10 ? 2.5 : r < 30 ? 1.2 : 0.6; }
    water = Math.min(1, hit / 9);
  }
  const city = p.mode === 'city';
  sound.update(dt, { wind: (e.wind?.speed ?? 3) * (city ? 1.5 : 1), rain: e.rain ?? 0, water: city ? 0 : water, night: e.night ?? 0, outdoors: 1, gulls: app.gulls ?? Math.min(1, 0.25 + water * 1.2) });
  if (p.stepCount !== undefined && p.stepCount !== lastStep) { lastStep = p.stepCount; if (!city) sound.step((e.wet ?? 0) > 0.5 && p.surface !== 'grass' ? 'wet' : p.surface === 'grass' ? 'grass' : 'paving'); }
}
