// Automatic budget check (ARCHITECTURE.md "Budgets").   node tools/budget.mjs [--data=data|data-fixture] [--no-build]
// Builds the app, serves dist/ with `vite preview`, drives headless Chromium through each quality tier and a set of views,
// and prints a table. Exits non-zero when a budget is exceeded. (No GPU here, so frame TIME is not measured — only load.)
import { createRequire } from 'node:module'; import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const { chromium } = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright');
const ROOT = path.resolve(import.meta.dirname, '..'), arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const DATA = arg('data', fs.existsSync(ROOT + '/public/data/manifest.json') ? 'data' : 'data-fixture'), PORT = +arg('port', 4317);
const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length, KB = (n) => (n / 1024).toFixed(0) + ' KB';

const BUDGET = {
  high: { calls: 150, triangles: 450e3, textureMB: 96 }, medium: { calls: 110, triangles: 300e3, textureMB: 64 }, low: { calls: 80, triangles: 160e3, textureMB: 40 },
  firstLoadKB: 1200, hiChunkKB: 300, jsKB: 350, heapMB: 250,
};
const fails = [], check = (ok, msg) => { if (!ok) fails.push(msg); return ok ? 'ok' : 'OVER'; };

if (!process.argv.includes('--no-build')) execSync('npx vite build', { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
// ---- static sizes
const assets = fs.readdirSync(ROOT + '/dist/assets').filter(f => f.endsWith('.js')).map(f => ({ f, gz: gz(fs.readFileSync(`${ROOT}/dist/assets/${f}`)) }));
const jsTotal = assets.reduce((a, b) => a + b.gz, 0);
const dataDir = `${ROOT}/public/${DATA}`, manifest = JSON.parse(fs.readFileSync(dataDir + '/manifest.json'));
let big = { f: '-', gz: 0 }, bigLo = { f: '-', gz: 0 }, dataRaw = 0;
for (const f of fs.readdirSync(dataDir + '/chunks')) { const b = fs.readFileSync(`${dataDir}/chunks/${f}`), g = gz(b); dataRaw += b.length; if (f.includes('.hi.') && g > big.gz) big = { f, gz: g }; if (f.includes('.lo.') && g > bigLo.gz) bigLo = { f, gz: g }; }
const dense = manifest.chunks.reduce((a, c) => (c.hi > a.hi ? c : a), manifest.chunks[0]);
const sp = manifest.spawn || { x: 0, z: 0 };
const VIEWS = [
  ['walk @ spawn', `pos=${sp.x},${sp.z}`],
  ['walk @ densest chunk', `pos=${dense.cx * 256 + 128},${dense.cz * 256 + 128}`],
  ['city view', `view=city&pos=${sp.x},${sp.z}`],
];

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-server.pid); } catch {} };
process.on('exit', stop);
for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise(r => setTimeout(r, 200)); } }

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const rows = []; let firstLoad = null;
for (const tier of ['high', 'medium', 'low']) for (const [name, q] of VIEWS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });   // a phone
  const errors = []; let bytes = 0, reqs = 0, counting = true; const pending = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (!counting) return; pending.push(r.body().then(b => { bytes += b.length > 600 ? gz(b) : b.length; reqs++; }).catch(() => {})); });
  await page.goto(`http://localhost:${PORT}/?shot=1&data=${DATA}&quality=${tier}&t=14&weather=clear&${q}`);
  let ok = true;
  try { await page.waitForFunction('window.__ready === true', null, { timeout: 180000 }); } catch { ok = false; errors.push('never became ready'); }
  await Promise.all(pending); counting = false; const loadKB = bytes / 1024, loadReqs = reqs;
  if (ok) await page.waitForFunction('window.__settled === true', null, { timeout: 180000 }).catch(() => errors.push('never settled'));
  await page.waitForTimeout(1500);
  const s = ok ? await page.evaluate('window.__stats()') : {};
  // worst-case frame = a normal frame + a shadow-map redraw (the redraw only happens when the focus has moved ~20 m or chunks arrived)
  const b = BUDGET[tier], sc = s.shadowCost || { calls: 0, triangles: 0 }, calls = (s.calls || 0) + sc.calls, tris = (s.triangles || 0) + sc.triangles;
  rows.push({ tier, view: name, steady: `${s.calls}/${((s.triangles || 0) / 1000).toFixed(0)}k`, calls: `${calls} ${check(calls <= b.calls, `${tier}/${name}: ${calls} draw calls > ${b.calls}`)}`,
    triangles: `${(tris / 1000).toFixed(0)}k ${check(tris <= b.triangles, `${tier}/${name}: ${tris} triangles > ${b.triangles}`)}`,
    geometries: s.geometries, textures: s.textures, 'tex MB': `${s.textureMB} ${check((s.textureMB || 0) <= b.textureMB, `${tier}/${name}: texture ${s.textureMB} MB > ${b.textureMB}`)}`,
    'heap MB': `${s.heapMB} ${check((s.heapMB || 0) <= BUDGET.heapMB, `${tier}/${name}: heap ${s.heapMB} MB > ${BUDGET.heapMB}`)}`,
    chunks: s.chunks ? `${s.chunks.hi}hi+${s.chunks.lo}lo` : '-', 'to-ready': `${loadKB.toFixed(0)} KB/${loadReqs}`, errors: errors.length });
  if (errors.length) fails.push(`${tier}/${name}: ${errors.length} page error(s): ${errors[0].slice(0, 160)}`);
  if (tier === 'medium' && name === VIEWS[0][0]) firstLoad = loadKB;       // auto quality starts at medium
  await page.close();
}
await browser.close(); stop();

console.log(`\nLiving Exeter budget check — data: public/${DATA} (${manifest.chunks.length} chunks, ${(dataRaw / 1048576).toFixed(1)} MB raw), phone viewport 390x844 @2x\n`);
console.table(rows);
const sizes = [
  { item: 'JS bundle (gzip, all chunks)', value: KB(jsTotal), budget: BUDGET.jsKB + ' KB', status: check(jsTotal / 1024 <= BUDGET.jsKB, `JS bundle ${KB(jsTotal)} > ${BUDGET.jsKB} KB`) },
  { item: 'largest JS file (gzip)', value: KB(Math.max(...assets.map(a => a.gz))), budget: '-', status: '' },
  { item: `largest hi chunk (gzip) ${big.f}`, value: KB(big.gz), budget: BUDGET.hiChunkKB + ' KB', status: check(big.gz / 1024 <= BUDGET.hiChunkKB, `hi chunk ${big.f} ${KB(big.gz)} > ${BUDGET.hiChunkKB} KB`) },
  { item: `largest lo chunk (gzip) ${bigLo.f}`, value: KB(bigLo.gz), budget: '-', status: '' },
  { item: 'first load to ready (gzip, medium, spawn)', value: (firstLoad ?? 0).toFixed(0) + ' KB', budget: BUDGET.firstLoadKB + ' KB', status: check((firstLoad ?? 0) <= BUDGET.firstLoadKB, `first load ${firstLoad?.toFixed(0)} KB > ${BUDGET.firstLoadKB} KB`) },
];
console.table(sizes);
if (fails.length) { console.log('BUDGET FAILURES:\n - ' + fails.join('\n - ')); process.exit(1); }
console.log('All budgets met.'); process.exit(0);
