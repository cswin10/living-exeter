// Input: keyboard, mouse and touch (pointer events), turned into intents for player.js. No camera or world logic here.
//   walk  : WASD / arrows (left/right turn) · Shift run · Q/E turn · drag = look · wheel / pinch = pull up
//           touch: left half = floating joystick, right half = look, two fingers = pinch (zoom) + twist (turn), double-tap = city view
//   city  : drag = pan (inertia) · right-drag / Shift-drag / twist / Q E = rotate · wheel / pinch = zoom · tap = put the walker there
const JOY_R = 56, TAP_MS = 350, TAP_PX = 10, DOUBLE_MS = 500;

export function makeControls(app, api) {
  const el = app.renderer.domElement, keys = new Set(), ptrs = new Map();
  const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
  let lastTap = null, pinch = null, used = false, ui = null;
  el.style.touchAction = 'none';
  if (app.query.get('shot') !== '1') ui = makeJoystickUi();

  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    keys.add(e.code); used = true;
    if (e.repeat) return;
    if (e.code === 'KeyV' || e.code === 'Tab') { api.toggleView(); e.preventDefault(); }
    if (/^Arrow|^Space$/.test(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); release(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { keys.clear(); release(); } });
  function release() { ptrs.clear(); joy.id = null; pinch = null; ui?.hide(); api.panEnd?.(); }

  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => {
    e.preventDefault(); used = true;
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1, dy = Math.max(-240, Math.min(240, e.deltaY * unit));
    api.zoomBy(dy * (e.ctrlKey ? 0.004 : 0.0006));
  }, { passive: false });

  el.addEventListener('pointerdown', (e) => {
    used = true; try { el.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointers */ }
    const now = e.timeStamp, touch = e.pointerType === 'touch', city = api.mode() === 'city';
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t0: now, travel: 0, touch, role: 'look' };
    if (!touch) p.role = city ? (e.button === 2 || e.shiftKey ? 'rot' : 'pan') : 'look';
    else {
      const others = [...ptrs.values()].filter(o => o.touch);
      const fresh = others.length === 1 && now - others[0].t0 < 260 && others[0].travel < 12;
      if (others.length >= 1 && (city || fresh || (others.length === 1 && others[0].role === 'look' && e.clientX >= innerWidth / 2) || others.some(o => o.role === 'pinch'))) {
        if (others.length === 1) {                                   // two fingers down together: pinch + twist
          const o = others[0]; if (o.role === 'joy') { joy.id = null; ui?.hide(); } if (o.role === 'pan') api.panEnd?.();
          o.role = p.role = 'pinch'; pinch = { a: o, b: p, d: dist(o, p), ang: angle(o, p) };
        } else p.role = 'none';
      } else if (city) p.role = 'pan';
      else if (e.clientX < innerWidth / 2 && joy.id === null) { p.role = 'joy'; joy.id = p.id; joy.ox = p.x; joy.oy = p.y; joy.x = joy.y = 0; ui?.show(p.x, p.y); }
    }
    ptrs.set(p.id, p);
  });
  el.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; p.travel += Math.abs(dx) + Math.abs(dy);
    if (p.role === 'look') api.look(dx, dy);
    else if (p.role === 'pan') api.pan(dx, dy);
    else if (p.role === 'rot') api.rotate(-dx * 0.006);
    else if (p.role === 'joy') {
      let jx = p.x - joy.ox, jy = p.y - joy.oy; const l = Math.hypot(jx, jy);
      if (l > JOY_R) { joy.ox += jx * (1 - JOY_R / l); joy.oy += jy * (1 - JOY_R / l); jx *= JOY_R / l; jy *= JOY_R / l; }   // the base follows a thumb that drifts
      joy.x = jx / JOY_R; joy.y = jy / JOY_R; ui?.move(joy.ox, joy.oy, jx, jy);
    } else if (p.role === 'pinch' && pinch) {
      const d = dist(pinch.a, pinch.b), a = angle(pinch.a, pinch.b);
      if (d > 8 && pinch.d > 8) api.zoomBy(-Math.log(d / pinch.d) / 5);
      let da = a - pinch.ang; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) < 0.5) api.rotate(da);
      pinch.d = d; pinch.ang = a;
    }
  });
  const up = (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(p.id);
    const now = e.timeStamp;                       // event time, not handler time: taps stay taps when frames are slow
    if (p.role === 'joy') { joy.id = null; joy.x = joy.y = 0; ui?.hide(); }
    if (p.role === 'pan') api.panEnd?.();
    if (p.role === 'pinch') { pinch = null; for (const o of ptrs.values()) if (o.role === 'pinch') o.role = 'none'; api.zoomEnd?.(); return; }
    if (e.type === 'pointercancel' || p.role === 'none') return;
    if (now - p.t0 < TAP_MS && Math.hypot(p.x - p.sx, p.y - p.sy) < TAP_PX) {
      const dbl = lastTap && now - lastTap.t < DOUBLE_MS && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 40;
      lastTap = dbl ? null : { t: now, x: p.x, y: p.y };
      api.tap(p.x, p.y, !!dbl);
    }
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
  return {
    get used() { return used; },
    /** Current movement intent: fwd/strafe in -1..1, turn in -1..1 (positive = clockwise), run flag, zoom keys. */
    poll() {
      let fwd = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), strafe = k('KeyD') - k('KeyA');
      const turn = k('KeyE', 'ArrowRight') - k('KeyQ', 'ArrowLeft'), zoom = k('Minus', 'NumpadSubtract', 'PageUp') - k('Equal', 'NumpadAdd', 'PageDown');
      let run = k('ShiftLeft', 'ShiftRight') === 1;
      if (joy.id !== null) {
        const l = Math.hypot(joy.x, joy.y), dead = 0.14;
        if (l > dead) { const m = Math.min(1, (l - dead) / (0.86 - dead)); fwd = -joy.y / l * m; strafe = joy.x / l * m; run = l > 0.97; }
      }
      const n = Math.hypot(fwd, strafe); if (n > 1) { fwd /= n; strafe /= n; }
      return { fwd, strafe, turn, run, zoom };
    },
  };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

// Two soft ink circles: a ring where the thumb landed and a filled dot that follows it.
function makeJoystickUi() {
  const mk = (size, css) => { const d = document.createElement('div');
    d.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;border-radius:50%;pointer-events:none;z-index:4;opacity:0;transition:opacity .18s;will-change:transform;${css}`;
    document.body.appendChild(d); return d; };
  const base = mk(JOY_R * 2 + 12, 'border:1.5px solid rgba(58,44,38,.5);background:radial-gradient(closest-side,rgba(250,246,236,.10),rgba(250,246,236,.30));box-shadow:0 0 14px rgba(58,44,38,.12)');
  const knob = mk(48, 'background:radial-gradient(closest-side,rgba(58,44,38,.50),rgba(58,44,38,.26) 70%,rgba(58,44,38,0));');
  const at = (d, x, y) => { d.style.transform = `translate(${x}px,${y}px)`; };
  return {
    show(x, y) { at(base, x, y); at(knob, x, y); base.style.opacity = knob.style.opacity = 1; },
    move(ox, oy, jx, jy) { at(base, ox, oy); at(knob, ox + jx, oy + jy); },
    hide() { base.style.opacity = knob.style.opacity = 0; },
  };
}
