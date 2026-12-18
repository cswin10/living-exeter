// Automated walking playtests (needs the dev server; PORT env, default 5173).   node tools/playtest-walk.mjs <test> [args]
//   torture [spots=20] [seconds=30]  random teleports, then walk/run blindly into walls and corners with frame-time spikes; asserts the
//                                    walker is never in a wall, in water, off the map, NaN or off the ground, and is never left sealed in
//   route [outDir]                   walk Cathedral -> Quay along mapped ways (shortest path over the `walk` graph) with real collisions
//   input                            real keyboard, mouse, wheel and touch (joystick, look, pinch, double-tap, tap-to-place) at 1280x800 / 390x844
//   pullup [outDir]                  screenshots at zoom 0, 0.15, 0.3, 0.5, 0.8, 1 and checks the camera never sits inside a building or the ground
// Software rendering here runs at 3-10 fps: quality is forced low and nothing asserts on timing.
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
import { unpackChunk } from '../shared/chunkfile.mjs';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const [,, test = 'torture', ...args] = process.argv;
const base = process.env.BASE || `http://localhost:${process.env.PORT || 5173}/`, root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
let fails = 0; const ok = (c, msg) => { console.log((c ? '  ok   ' : '  FAIL ') + msg); if (!c) fails++; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function open(browser, query, vp = { width: 800, height: 500 }, touch = false) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 }), p = await ctx.newPage();
  // other agents edit files while this runs: stub Vite's HMR client so the page under test is never reloaded mid-walk
  await p.route('**/@vite/client', r => r.fulfill({ contentType: 'text/javascript', body: 'export const createHotContext=()=>({accept(){},dispose(){},prune(){},on(){},off(){},invalidate(){},send(){}});export const updateStyle=()=>{};export const removeStyle=()=>{};export const injectQuery=(u)=>u;' }));
  p.on('pageerror', e => { console.log('  [pageerror]', e.message.slice(0, 300)); fails++; });
  await p.goto(base + '?quality=low&t=13&weather=clear&' + query);
  await p.waitForFunction('window.__ready === true && window.__player', null, { timeout: 180000 });
  return p;
}
const state = (p) => p.evaluate('__player.state()');
async function waitReady(p, ms = 60000) { const t = Date.now(); while (Date.now() - t < ms) { if ((await state(p)).ready) return true; await sleep(150); } return false; }
const sane = (s) => [s.x, s.y, s.z].every(Number.isFinite) && !s.inWall && !s.water && s.inArea && Math.abs(s.y - s.ground) < 0.01;

function rng(seed) { return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; }

async function torture(browser) {
  const spots = +(args[0] || 20), seconds = +(args[1] || 30), rand = rng(+(process.env.SEED || 7));
  const p = await open(browser, 'speed=1');
  for (let i = 0; i < spots; i++) {
    const x = i === 0 ? -78 : (rand() - 0.5) * 900, z = i === 0 ? -8 : (rand() - 0.35) * 900;
    await p.evaluate(([x, z]) => { __player.teleport(x, z); }, [x, z]);
    if (!await waitReady(p)) { ok(false, `spot ${i} (${x.toFixed(0)},${z.toFixed(0)}): colliders never loaded`); continue; }
    await p.evaluate('__player.sim(0.1, 0.05)');                          // lets the placement be validated
    const s0 = await state(p); let bad = null, dist = 0, last = s0, sealed = false;
    for (let t = 0; t < seconds && !bad; t += 2) {
      const inp = { fwd: 1, strafe: rand() < 0.3 ? (rand() < 0.5 ? -1 : 1) : 0, run: rand() < 0.6, turn: rand() < 0.35 ? (rand() - 0.5) * 2 : 0 };
      const dt = [0.016, 0.033, 0.05, 0.1, 0.1][Math.floor(rand() * 5)], mul = rand() < 0.25 ? 6 : 1;          // sometimes 24 m/s at 10 fps
      const s = await p.evaluate(([inp, dt, mul, yaw]) => { __player.mv.speedMul = mul; if (yaw !== null) __app.player.yaw = yaw; const r = __player.sim(2, dt, inp); __player.mv.speedMul = 1; return r; },
        [inp, dt, mul, rand() < 0.4 ? rand() * 6.283 : null]);
      if (s.bad || !sane(s)) bad = { ...s.bad, at: [s.x, s.z], inWall: s.inWall, water: s.water, inArea: s.inArea, dy: s.y - s.ground };
      dist += Math.hypot(s.x - last.x, s.z - last.z); last = s;
      await sleep(60);                                                   // a few rendered frames so chunks stream in
    }
    if (!bad) sealed = await p.evaluate('(() => { const s = __player.state(); return __player.nav.enclosed(s.x, s.z); })()');
    ok(!bad && !sealed, `spot ${i} start (${s0.x.toFixed(0)},${s0.z.toFixed(0)}) end (${last.x.toFixed(0)},${last.z.toFixed(0)}) moved ${dist.toFixed(0)} m` + (bad ? ' BAD ' + JSON.stringify(bad) : '') + (sealed ? ' SEALED IN' : ''));
  }
  // teleports to awkward places: far outside, NaN, middle of the river, inside the cathedral
  for (const [x, z, what] of [[1e6, -1e6, 'far outside'], [NaN, 3, 'NaN'], [-15, 5, 'inside the Cathedral'], ...riverPoints().slice(0, 3).map(r => [r[0], r[1], 'in the river'])]) {
    await p.evaluate(([x, z]) => { __player.teleport(x, z); }, [x, z]); const r = await waitReady(p); await p.evaluate('__player.sim(0.2, 0.05)');
    const s = await state(p), sealed = await p.evaluate('(() => { const s = __player.state(); return __player.nav.enclosed(s.x, s.z); })()');
    ok(r && sane(s) && !sealed, `teleport ${what} (${x},${z}) -> (${s.x.toFixed(1)},${s.z.toFixed(1)}) ${s.surface}`);
  }
}

// ---- data helpers (read the baked chunks directly)
function chunks() {
  const m = JSON.parse(fs.readFileSync(root + '/public/data/manifest.json', 'utf8'));
  return m.chunks.map(c => { const b = fs.readFileSync(`${root}/public/data/chunks/${c.k}.hi.bin`); return { ...c, ...unpackChunk(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }; });
}
function riverPoints() {       // points in the water just off the Quay (checked with world.surfaceAt)
  return [[-39, 476], [-34, 477], [-41, 474]];
}
function routeToQuay() {
  const nodes = new Map(), key = (x, z) => Math.round(x * 2) + ',' + Math.round(z * 2), quay = [], all = chunks();
  // every wall segment (chunks + landmarks) in a coarse grid, to find mapped ways that a wall cuts across
  const grid = new Map(), G = 16, m = JSON.parse(fs.readFileSync(root + '/public/data/manifest.json', 'utf8'));
  const sets = all.map(c => c.json.colliders && c.get(c.json.colliders)).filter(Boolean);
  for (const l of m.landmarks || []) { try { const b = fs.readFileSync(`${root}/public/data/${l.hi}`), f = unpackChunk(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); if (f.json.colliders) sets.push(f.get(f.json.colliders)); } catch (e) { /* none */ } }
  for (const s of sets) for (let o = 0; o < s.length; o += 4) for (let i = Math.floor(Math.min(s[o], s[o + 2]) / G); i <= Math.floor(Math.max(s[o], s[o + 2]) / G); i++)
    for (let j = Math.floor(Math.min(s[o + 1], s[o + 3]) / G); j <= Math.floor(Math.max(s[o + 1], s[o + 3]) / G); j++) { const k = i + ',' + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([s[o], s[o + 1], s[o + 2], s[o + 3]]); }
  const crossed = (ax, az, bx, bz) => { for (let i = Math.floor(Math.min(ax, bx) / G); i <= Math.floor(Math.max(ax, bx) / G); i++) for (let j = Math.floor(Math.min(az, bz) / G); j <= Math.floor(Math.max(az, bz) / G); j++)
    for (const [cx, cz, x2, z2] of grid.get(i + ',' + j) || []) { const ex = x2 - cx, ez = z2 - cz, dx = bx - ax, dz = bz - az, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * ez - (cz - az) * ex) / den, u = ((cx - ax) * dz - (cz - az) * dx) / den; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true; } return false; };
  const node = (x, z) => { const k = key(x, z); if (!nodes.has(k)) nodes.set(k, { x, z, e: [] }); return nodes.get(k); };
  const cut = new Map(); let legs = 0;
  for (const c of all) for (const w of c.json.walk || []) { const p = w.pts;
    for (let i = 0; i + 3 < p.length; i += 2) { const a = node(p[i], p[i + 1]), b = node(p[i + 2], p[i + 3]), d = Math.hypot(a.x - b.x, a.z - b.z); legs++;
      if (crossed(a.x, a.z, b.x, b.z)) { const n = (w.name || w.kind) + ' #' + w.id; if (!cut.has(n)) cut.set(n, [Math.round((a.x + b.x) / 2), Math.round((a.z + b.z) / 2)]); continue; }
      a.e.push([b, d]); b.e.push([a, d]); }
    if (/quay/i.test(w.name || '')) for (let i = 0; i < p.length; i += 2) quay.push({ n: node(p[i], p[i + 1]), name: w.name }); }
  console.log(`  data: ${legs} way legs, ${cut.size} ways are cut by a wall somewhere` + (process.env.CUTS ? ':\n    ' + [...cut].map(([n, p]) => `${n} @ ${p}`).join('\n    ') : ' (CUTS=1 lists them)'));
  const nearest = (x, z, list) => list.reduce((b, n) => { const d = Math.hypot((n.n || n).x - x, (n.n || n).z - z); return d < b.d ? { d, n } : b; }, { d: Infinity }).n;
  const start = nearest(-70, -6, [...nodes.values()].filter(n => n.e.length)), goal = nearest(-110, 560, quay.filter(q => q.n.e.length));
  if (!goal) throw new Error('no way named *Quay* in the data');
  const dist = new Map([[start, 0]]), prev = new Map(), open = [start], done = new Set();
  while (open.length) { open.sort((a, b) => dist.get(a) - dist.get(b)); const n = open.shift(); if (done.has(n)) continue; done.add(n); if (n === goal.n) break;
    for (const [m2, d] of n.e) { const nd = dist.get(n) + d; if (nd < (dist.get(m2) ?? Infinity)) { dist.set(m2, nd); prev.set(m2, n); open.push(m2); } } }
  if (!dist.has(goal.n)) throw new Error('no unblocked chain of mapped ways connects the Cathedral to ' + goal.name);
  const pts = []; for (let n = goal.n; n; n = prev.get(n)) pts.unshift([n.x, n.z]);
  return { pts, length: dist.get(goal.n), name: goal.name };
}

async function route(browser) {
  const out = args[0], r = routeToQuay(); console.log(`  route: ${r.pts.length} points, ${r.length.toFixed(0)} m, to "${r.name}"`);
  const p = await open(browser, 'speed=4&shot=1'); await waitReady(p);
  let walked = 0, shots = 0, detours = 0, lastShot = -1e9;
  for (let i = 0; i < r.pts.length; i++) {
    const [x, z] = r.pts[i];
    let res = await p.evaluate(([x, z]) => __player.walkTo(x, z, { run: true }), [x, z]);
    if (!res.arrived && Math.hypot(res.x - x, res.z - z) > 2.5) {         // blocked on the straight line: give it one more go (chunk may have been loading)
      await waitReady(p); res = await p.evaluate(([x, z]) => __player.walkTo(x, z, { run: true }), [x, z]); }
    const s = await state(p), off = Math.hypot(s.x - x, s.z - z);
    if (!sane(s)) { ok(false, `insane state at point ${i}: ${JSON.stringify(s).slice(0, 300)}`); break; }
    if (off > 2.5) { detours++; console.log(`  blocked before point ${i} (${x.toFixed(1)},${z.toFixed(1)}): stopped ${off.toFixed(1)} m short at (${s.x.toFixed(1)},${s.z.toFixed(1)}) on ${s.surface}`);
      if (off > 25) { ok(false, 'route broken here'); break; } await p.evaluate(([x, z]) => { __player.teleport(x, z); }, [x, z]); await waitReady(p); }
    if (i) walked += Math.hypot(x - r.pts[i - 1][0], z - r.pts[i - 1][1]);
    if (out && walked - lastShot > r.length / 6) { lastShot = walked; fs.mkdirSync(out, { recursive: true }); await sleep(1500); await p.screenshot({ path: `${out}/route-${String(shots++).padStart(2, '0')}.png` }); }
  }
  const s = await state(p), end = r.pts[r.pts.length - 1];
  ok(Math.hypot(s.x - end[0], s.z - end[1]) < 3, `arrived at ${r.name} (${s.x.toFixed(0)},${s.z.toFixed(0)}), ${walked.toFixed(0)} m walked, ${s.stepCount} footsteps, ${detours} blocked legs`);
  ok(detours === 0, 'no leg of the mapped route is blocked by a wall or water');
  if (out) { await sleep(2500); await p.screenshot({ path: `${out}/route-end.png` }); }
}

async function input(browser) {
  // ---- desktop: keyboard, mouse, wheel
  let p = await open(browser, 'speed=3', { width: 1280, height: 800 }); await waitReady(p);
  let a = await state(p);
  await p.keyboard.down('KeyW'); await sleep(2500); await p.keyboard.up('KeyW'); let b = await state(p);
  ok(Math.hypot(b.x - a.x, b.z - a.z) > 1 && b.stepCount > a.stepCount, `W walks (${Math.hypot(b.x - a.x, b.z - a.z).toFixed(1)} m, ${b.stepCount} steps)`);
  await p.keyboard.down('ArrowDown'); await sleep(1500); await p.keyboard.up('ArrowDown'); let c = await state(p);
  ok(Math.hypot(c.x - a.x, c.z - a.z) < Math.hypot(b.x - a.x, b.z - a.z), 'Arrow-down walks back');
  await p.mouse.move(640, 400); await p.mouse.down(); await p.mouse.move(840, 400, { steps: 5 }); await p.mouse.up(); let d = await state(p);
  ok(Math.abs(d.heading - c.heading) > 0.5, `mouse drag looks (heading ${c.heading.toFixed(2)} -> ${d.heading.toFixed(2)})`);
  await p.keyboard.down('KeyE'); await sleep(800); await p.keyboard.up('KeyE'); let e = await state(p); ok(e.heading !== d.heading, 'E turns');
  for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 120); await sleep(40); } await sleep(4000); let f = await state(p);
  ok(f.zoomT > 0.6 && f.mode === 'city' && f.cam[1] - f.ground > 100, `wheel pulls up to the city view (zoom ${f.zoom.toFixed(2)}, camera ${(f.cam[1] - f.ground).toFixed(0)} m up)`);
  await p.mouse.move(640, 400); await p.mouse.down(); await p.mouse.move(500, 300, { steps: 6 }); await p.mouse.up(); await sleep(1500); let g = await state(p);
  ok(Math.hypot(g.focus[0] - f.focus[0], g.focus[2] - f.focus[2]) > 20, `city drag pans (${Math.hypot(g.focus[0] - f.focus[0], g.focus[2] - f.focus[2]).toFixed(0)} m)`);
  await p.mouse.click(900, 520); await sleep(600); let h = await state(p);
  ok(Math.hypot(h.x - g.x, h.z - g.z) > 20, `click puts the walker down (${h.x.toFixed(0)},${h.z.toFixed(0)})`);
  await p.keyboard.press('KeyV'); await sleep(500); await waitReady(p, 90000); await sleep(6000); let i = await state(p);
  ok(i.mode === 'walk' && i.zoom < 0.01 && i.attached && sane(i) && Math.abs(i.cam[1] - i.ground - 1.65) < 0.2, `V flies down to the walker at eye level (zoom ${i.zoom.toFixed(3)}, at ${i.x.toFixed(0)},${i.z.toFixed(0)}, ${i.surface})`);
  const btn = await p.$('#hud-btn-view'); ok(!!btn && (await btn.textContent()) === 'City view', 'HUD button says "City view"');
  if (btn) { await btn.click(); await sleep(300); ok((await state(p)).zoomT > 0.7 && (await btn.textContent()) === 'Walk', 'HUD button pulls up and now says "Walk"'); }
  await p.context().close();

  // ---- phone: touch
  p = await open(browser, 'speed=3', { width: 390, height: 844 }, true); await waitReady(p);
  const cdp = await p.context().newCDPSession(p);
  const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 8, radiusY: 8, force: 1 })) });
  a = await state(p);
  await T('touchStart', [[90, 650, 1]]); for (let k = 1; k <= 6; k++) await T('touchMove', [[90, 650 - k * 10, 1]]); await sleep(2500);
  const joyShown = await p.evaluate('[...document.querySelectorAll("body > div")].filter(d => d.style.borderRadius === "50%" && d.style.opacity === "1").length');
  await T('touchStart', [[90, 590, 1], [300, 400, 2]]); for (let k = 1; k <= 6; k++) await T('touchMove', [[90, 590, 1], [300 - k * 15, 400, 2]]);   // look while walking
  await sleep(600); await T('touchEnd', []); b = await state(p);
  ok(Math.hypot(b.x - a.x, b.z - a.z) > 1, `joystick walks (${Math.hypot(b.x - a.x, b.z - a.z).toFixed(1)} m)`); ok(joyShown === 2, 'joystick circles are drawn');
  ok(Math.abs(b.heading - a.heading) > 0.2, 'right-thumb drag looks while walking'); ok(b.zoomT === 0, 'no accidental zoom');
  await T('touchStart', [[150, 400, 1], [250, 400, 2]]); for (let k = 1; k <= 20; k++) { await T('touchMove', [[150 + k * 2.4, 400, 1], [250 - k * 2.4, 400, 2]]); await sleep(20); }
  await T('touchEnd', []);
  await T('touchStart', [[80, 400, 1], [320, 400, 2]]); for (let k = 1; k <= 20; k++) { await T('touchMove', [[80 + k * 5.5, 400, 1], [320 - k * 5.5, 400, 2]]); await sleep(20); }
  await T('touchEnd', []); await sleep(3000); c = await state(p);
  ok(c.zoomT > 0.35 && c.mode === 'city', `pinch pulls up (zoom target ${c.zoomT.toFixed(2)})`);
  await T('touchStart', [[200, 500, 1]]); for (let k = 1; k <= 6; k++) await T('touchMove', [[200 - k * 12, 500 - k * 8, 1]]); await T('touchEnd', []); await sleep(1200); d = await state(p);
  ok(Math.hypot(d.focus[0] - c.focus[0], d.focus[2] - c.focus[2]) > 5, 'one-finger drag pans the city');
  await T('touchStart', [[120, 420, 1], [270, 420, 2]]); for (let k = 1; k <= 10; k++) { const an = k * 0.07; await T('touchMove', [[195 - 75 * Math.cos(an), 420 - 75 * Math.sin(an), 1], [195 + 75 * Math.cos(an), 420 + 75 * Math.sin(an), 2]]); }
  await T('touchEnd', []); e = await state(p); ok(Math.abs(e.heading - d.heading) > 0.3, 'two-finger twist rotates the city');
  await sleep(500); await T('touchStart', [[260, 300, 1]]); await T('touchEnd', []); await sleep(500); f = await state(p);
  ok(Math.hypot(f.x - e.x, f.z - e.z) > 5, `tap puts the walker down (${f.x.toFixed(0)},${f.z.toFixed(0)})`);
  await sleep(500); await T('touchStart', [[200, 600, 1]]); await T('touchEnd', []); await T('touchStart', [[200, 600, 1]]); await T('touchEnd', []);
  await sleep(500); g = await state(p);
  for (let k = 0; k < 3 && g.zoomT > 0.5; k++) {   // software GL can stretch the two taps past the double-tap window: that is the test rig, not the controls, so try again
    await sleep(900); await Promise.all([T('touchStart', [[200, 600, 1]]), T('touchEnd', []), T('touchStart', [[200, 600, 1]]), T('touchEnd', [])]); await sleep(500); g = await state(p); }   // sent together, not one round trip each
  await waitReady(p, 90000); await sleep(7000); g = await state(p);
  ok(g.mode === 'walk' && g.zoom < 0.01 && sane(g), `double-tap lands at the walker (${g.x.toFixed(0)},${g.z.toFixed(0)} on ${g.surface})` + (g.zoom < 0.01 && sane(g) ? '' : ' ' + JSON.stringify(g)));
  await T('touchStart', [[300, 300, 1]]); await T('touchEnd', []); await T('touchStart', [[300, 300, 1]]); await T('touchEnd', []); await sleep(200);
  ok((await state(p)).zoomT > 0.7, 'double-tap from the street pulls up');
}

async function pullup(browser) {
  const out = args[0] || 'docs/stage3'; fs.mkdirSync(out, { recursive: true });
  for (const [name, q] of [['green', 'pos=-78,-8&yaw=-1.27'], ['street', process.env.STREET || 'pos=-150,-60&yaw=0.7']]) {
    const p = await open(browser, q + '&shot=1'); await waitReady(p); await p.evaluate('__player.sim(0.1,0.05)');
    let worst = Infinity, worstTop = Infinity;
    const watch = async (ms) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await state(p); worst = Math.min(worst, s.cam[1] - s.camGround); if (s.armD > 14 && s.camTop !== null && s.camTop > -1e9) worstTop = Math.min(worstTop, s.cam[1] - s.camTop); await sleep(80); } };
    for (const z of [0, 0.15, 0.3, 0.5, 0.8, 1]) {
      await p.evaluate((z) => __player.setZoom(z), z); await watch(4500);
      await p.waitForFunction('window.__settled === true', null, { timeout: 60000 }).catch(() => {}); await sleep(600);
      await p.screenshot({ path: `${out}/pullup-${name}-${String(z).replace('.', '')}.png` });
    }
    await p.evaluate('__player.setZoom(0)'); await watch(9000); const s = await state(p);
    ok(worst > 0.39, `${name}: camera never below ground + 0.4 m (min ${worst.toFixed(2)})`);
    ok(worstTop > 0.5 || worstTop === Infinity, `${name}: camera never under a roof top (min clearance ${worstTop.toFixed(1)} m)`);
    ok(s.zoom < 0.01 && Math.abs(s.cam[1] - s.ground - 1.65) < 0.2, `${name}: back at eye level after zooming in`);
    await p.context().close();
  }
}

const browser = await chromium.launch({ args: FLAGS });
try { await ({ torture, route, input, pullup })[test](browser); } catch (e) { console.log('  [error]', e.message.slice(0, 600)); fails++; }
await browser.close(); console.log(fails ? `FAILED (${fails})` : 'PASSED'); process.exit(fails ? 1 : 0);
