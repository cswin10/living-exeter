// Makes a copy of the built site (dist/) for hosts that serve only text and images: every .bin becomes base64 text
// (.bin.txt) and the page is told to read those. Usage: npm run build && node tools/pack-site.mjs [outDir=dist-packed]
import fs from 'fs'; import path from 'path';
const src = 'dist', out = process.argv[2] || 'dist-packed', list = [];
fs.rmSync(out, { recursive: true, force: true });
(function walk(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) { if (n !== 'data-fixture') walk(p); continue; }
  const rel = path.relative(src, p), to = path.join(out, rel); fs.mkdirSync(path.dirname(to), { recursive: true });
  if (n.endsWith('.bin')) { fs.writeFileSync(to + '.txt', fs.readFileSync(p).toString('base64')); list.push(rel + '.txt'); }
  else if (rel === 'index.html') { fs.writeFileSync(to, fs.readFileSync(p, 'utf8').replace('<script type="module"', '<script>window.__LX_B64=true</script>\n  <script type="module"')); list.push(rel); }
  else { fs.copyFileSync(p, to); list.push(rel); } } })(src);
list.sort((a, b) => (a !== 'index.html') - (b !== 'index.html') || a.localeCompare(b));
fs.writeFileSync(path.join(out, 'files.json'), JSON.stringify(list.map(a => ({ as: a, path: path.resolve(out, a) }))));
const bytes = list.reduce((s, a) => s + fs.statSync(path.join(out, a)).size, 0);
console.log(`${list.length} files, ${(bytes / 1048576).toFixed(1)} MB in ${out}/`);
