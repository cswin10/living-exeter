// Headless screenshot helper:  node tools/shot.mjs out.png "query" [w h dsf]     (PORT env, default 5173)
// e.g. node tools/shot.mjs /tmp/a.png "quality=high&t=14&pos=-70,-8" 390 844 2
// Waits for window.__ready (near chunks) then window.__settled (everything streamed), prints window.__stats() + console errors.
// No GPU here: Chromium renders with SwiftShader, so fps numbers are meaningless — always force ?quality=.
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const [,, out, query = '', w = '1440', h = '900', dsf = '1'] = process.argv;
if (!out) { console.error('usage: node tools/shot.mjs out.png "query" [w h dsf]'); process.exit(2); }
const port = process.env.PORT || 5173, base = process.env.BASE || `http://localhost:${port}/`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
let code = 0;
try {
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dsf });
  const seen = new Map();
  p.on('console', m => { if (m.type() !== 'error' && m.type() !== 'warning') return; const t = m.text(); if (/GL Driver Message|THREE.Clock/.test(t)) return;
    if (/Shader Error|program not valid/.test(t)) code = 1; const k = t.slice(0, 60), n = (seen.get(k) || 0) + 1; seen.set(k, n); if (n <= 2) console.log('[console]', t.slice(0, 900)); });
  let fatal; const dead = new Promise((_, rej) => { fatal = rej; });
  p.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 800)); code = 1; fatal(new Error('page error: ' + e.message)); });
  const q = new URLSearchParams(query); if (!q.has('shot')) q.set('shot', '1');
  await p.goto(base + '?' + q);
  await Promise.race([p.waitForFunction('window.__ready === true', null, { timeout: 180000 }), dead]);
  await p.waitForFunction('window.__settled === true', null, { timeout: 120000 }).catch(() => console.log('[shot] not settled after 120 s; shooting anyway'));
  await p.waitForTimeout(+(process.env.WAIT || 700));
  await p.screenshot({ path: out });
  console.log(out, JSON.stringify(await p.evaluate('window.__stats()')));
} catch (e) { console.log('[shot] failed:', e.message.slice(0, 500)); code = 1; }
await b.close(); process.exit(code);
