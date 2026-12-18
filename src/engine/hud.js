// Minimal HUD: FPS / quality / draw-call counter (tap to cycle auto→low→medium→high), a loading note, and Credits.
// Hidden entirely with ?shot=1. Plain DOM, no dependencies.
let el = {}, acc = 0, frames = 0, fps = 0, shown = false;
const css = `
#hud{position:fixed;inset:0;pointer-events:none;font:12px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#3a2c26;z-index:5;-webkit-user-select:none;user-select:none}
#hud .chip{pointer-events:auto;position:absolute;background:rgba(250,246,236,.82);border:1px solid rgba(58,44,38,.35);border-radius:8px;padding:5px 9px;cursor:pointer}
#hud-perf{left:calc(8px + env(safe-area-inset-left));top:calc(8px + env(safe-area-inset-top));white-space:pre}
#hud-credits-btn{left:calc(8px + env(safe-area-inset-left));bottom:calc(8px + env(safe-area-inset-bottom));font-family:Georgia,serif;font-size:13px}
#hud-load{position:absolute;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translateX(-50%);background:rgba(250,246,236,.82);border-radius:8px;padding:4px 10px;font-family:Georgia,serif;font-style:italic;transition:opacity .4s}
#hud-credits{pointer-events:auto;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,86vw);max-height:76vh;overflow:auto;background:#faf6ec;border:1.5px solid #3a2c26;border-radius:10px;
  padding:16px 20px;font:14px/1.5 Georgia,serif;display:none;box-shadow:0 6px 30px rgba(40,30,20,.25)}
#hud-buttons{position:absolute;right:calc(8px + env(safe-area-inset-right));top:calc(8px + env(safe-area-inset-top));display:flex;flex-direction:column;gap:6px;align-items:flex-end}
#hud-buttons .chip{position:static;font-family:Georgia,serif;font-size:13px}
#hud-status{position:absolute;left:50%;bottom:calc(10px + env(safe-area-inset-bottom));transform:translateX(-50%);background:rgba(250,246,236,.82);border-radius:8px;padding:4px 10px;font:13px Georgia,serif;white-space:nowrap;max-width:70vw;overflow:hidden;text-overflow:ellipsis}
#hud-status:empty{display:none}
@media (max-width:640px){#hud-status{bottom:calc(50px + env(safe-area-inset-bottom));max-width:92vw;white-space:normal;text-align:center}}
@media (pointer:coarse){#hud .chip{padding:9px 13px} #hud-buttons{gap:8px}}
#hud-credits h2{margin:0 0 8px;font-size:18px} #hud-credits li{margin:5px 0} #hud-credits ul{padding-left:18px;margin:0 0 10px}
#hud-credits button{font:inherit;background:none;border:1px solid #3a2c26;border-radius:6px;padding:3px 12px;cursor:pointer}`;

export function init(app) {
  if (app.query.get('shot') === '1') return;
  shown = true;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const root = document.createElement('div'); root.id = 'hud';
  root.innerHTML = `<div id="hud-perf" class="chip" title="Tap to change quality"></div><div id="hud-load">sketching Exeter…</div>
    <div id="hud-credits-btn" class="chip">Credits</div><div id="hud-buttons"></div><div id="hud-status"></div><div id="hud-credits"></div>`;
  document.body.appendChild(root);
  el = { root, perf: root.querySelector('#hud-perf'), load: root.querySelector('#hud-load'), btn: root.querySelector('#hud-credits-btn'), credits: root.querySelector('#hud-credits') };
  if (app.query.get('fps') === '0') el.perf.style.display = 'none';
  const stop = (e) => e.stopPropagation();
  for (const n of [el.perf, el.btn, el.credits]) for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart']) n.addEventListener(t, stop);
  el.perf.addEventListener('click', () => app.quality.cycle());
  el.btn.addEventListener('click', () => {
    const open = el.credits.style.display !== 'block';
    if (open) {
      const items = (app.world.credits || []).map(c => `<li>${esc(typeof c === 'string' ? c : (c.text || c.name || JSON.stringify(c)))}</li>`).join('');
      el.credits.innerHTML = `<h2>Living Exeter — sources &amp; credits</h2><ul>${items || '<li>No credits listed in the data manifest.</li>'}</ul>
        <p style="font-size:12px;opacity:.75">Built with three.js (MIT). No Google data or imagery is used.</p><button>Close</button>`;
      el.credits.querySelector('button').addEventListener('click', () => { el.credits.style.display = 'none'; });
    }
    el.credits.style.display = open ? 'block' : 'none';
  });
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Other modules add their controls here. Returns the element (or a detached dummy when the HUD is hidden). */
export function addButton({ id, label, title = '', onClick }) {
  const b = document.createElement('div'); b.className = 'chip'; b.id = 'hud-btn-' + id; b.textContent = label; b.title = title;
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart']) b.addEventListener(t, (e) => e.stopPropagation());
  b.addEventListener('click', (e) => onClick?.(e, b));
  el.root?.querySelector('#hud-buttons')?.appendChild(b); return b;
}
/** One quiet status line at the bottom centre (time, weather, place). */
export function setStatus(text) { const n = el.root?.querySelector('#hud-status'); if (n && n.textContent !== text) n.textContent = text; }
/** Root element for modules that need their own HUD panel (pointer-events are off on the root; enable on your element). */
export function root() { return el.root || null; }
export function update(dt, app) {
  acc += dt; frames++;
  if (acc >= 0.5) { fps = frames / acc; acc = 0; frames = 0; app.fps = fps;
    if (shown) {
      const s = app.frameStats;
      el.perf.textContent = `${fps.toFixed(0)} fps · ${app.quality.label}\n${s.calls} calls · ${(s.triangles / 1000).toFixed(0)}k tris`;
      const busy = app.world.loading > 0; el.load.style.opacity = busy ? 1 : 0; if (busy && app.ready) el.load.textContent = 'drawing more streets…';
    }
  }
}
