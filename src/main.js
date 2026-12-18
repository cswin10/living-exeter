// Living Exeter — entry point. Creates the `app` object and runs the single animation loop.
// Modules follow the contract in ARCHITECTURE.md: export init(app) and update(dt, app); none starts its own loop.
import * as THREE from 'three';
import { makeRenderer, applySize } from './engine/renderer.js';
import { Quality } from './engine/quality.js';
import { makeSky } from './engine/sky.js';
import * as lights from './engine/lights.js';
import * as hud from './engine/hud.js';
import { World } from './world/world.js';
import * as env from './live/live.js';
import * as player from './player/player.js';
import * as people from './life/people.js';
import * as gulls from './life/gulls.js';
import * as signs from './life/signs.js';
import * as lamps from './life/lamps.js';
import * as dressing from './life/dressing.js';
import * as rain from './live/rain.js';
import * as audio from './audio/audio.js';

const query = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const app = window.__app = {
  query, renderer: makeRenderer(canvas, { shot: query.get('shot') === '1' }), scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(50, 1, 0.4, 7000),
  world: null, env: null, quality: new Quality(query.get('quality')), player: null, hud,
  focus: new THREE.Vector3(), viewHeight: 0, time: 0, fps: 0, ready: false, frame: 0,
  frameStats: { calls: 0, triangles: 0 }, later: [],
  afterFrames(n, fn) { this.later.push({ at: this.frame + n, fn }); },
};
app.scene.matrixAutoUpdate = false;
app.sky = makeSky(); app.scene.add(app.sky);
app.world = new World(app, query.get('data') || 'data');
app.quality.onChange = () => applySize(app);
addEventListener('resize', () => applySize(app)); applySize(app);

// update order matters: env -> player (sets focus) -> world (streams around focus) -> lights (uniforms + shadow) -> hud
const modules = [env, player, app.world, people, gulls, signs, lamps, dressing, rain, lights, audio, hud];

async function start() {
  try { await app.world.load(); } catch (e) { fail('Could not load the city data (' + e.message + ').'); throw e; }
  for (const m of [hud, env, player, people, gulls, signs, lamps, dressing, rain, lights, audio]) m.init?.(app);
  let readyFrames = 0, last = performance.now(), settled = 0;
  app.renderer.setAnimationLoop((now) => {
    const rawDt = (now - last) / 1000, dt = Math.min(rawDt, 0.1); last = now; app.time += dt; app.frame++;
    const info = app.renderer.info; info.reset();
    for (let i = app.later.length - 1; i >= 0; i--) if (app.later[i].at <= app.frame) app.later.splice(i, 1)[0].fn();
    for (const m of modules) m.update?.(dt, app);
    app.renderer.render(app.scene, app.camera);
    const fs = app.frameStats; fs.calls = info.render.calls; fs.triangles = info.render.triangles;      // includes any shadow pass this frame
    if (app.frame < 90) app.quality.calibrate(rawDt);
    app.quality.frame(rawDt, app.world.loading > 0);
    if (!app.ready && app.world.nearReady() && ++readyFrames >= 2) { app.ready = window.__ready = true; }
    settled = app.world.loading === 0 && app.world.planned ? settled + 1 : 0; window.__settled = app.ready && settled > 4;
    
  });
}
function fail(msg) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;font:16px Georgia,serif;color:#3a2c26;background:#f4ecdc;padding:24px;text-align:center'; d.textContent = msg; document.body.appendChild(d); }

window.__stats = () => {
  const i = app.renderer.info, w = app.world.stats();
  return { calls: app.frameStats.calls, triangles: app.frameStats.triangles,
    geometries: i.memory.geometries, textures: i.memory.textures, fps: +app.fps.toFixed(1), frameMs: +app.quality.avgMs.toFixed(1), quality: app.quality.label,
    chunks: { hi: w.hi, lo: w.lo, total: w.total, loading: w.loading }, landmarks: w.landmarks,
    textureMB: +((w.textureBytes + lights.shadowBytes()) / 1048576).toFixed(1), heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    pixelRatio: app.renderer.getPixelRatio(), shadowDraws: app.shadowDraws || 0, shadowCost: app.shadowCost || { calls: 0, triangles: 0 } };
};
start();
