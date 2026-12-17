import * as THREE from 'three';
import { U } from './glsl.js';

export function makeRenderer(canvas, { shot = false } = {}) {
  // MSAA only where pixels are big (desktop); on dense phone screens the shader-antialiased ink carries the edges.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: (window.devicePixelRatio || 1) < 1.75, powerPreference: 'high-performance', preserveDrawingBuffer: shot, stencil: false, alpha: false });
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;   // shaders write display-space colour directly
  renderer.info.autoReset = false; renderer.sortObjects = true; renderer.setClearColor(0xf4ecdc, 1);
  return renderer;
}
export function applySize(app) {
  const r = app.renderer, w = window.innerWidth, h = window.innerHeight, pr = Math.min(window.devicePixelRatio || 1, app.quality.settings.pixelRatio);
  r.setPixelRatio(pr); r.setSize(w, h, false);
  const cam = app.camera; cam.aspect = w / h; cam.fov = w < h ? 66 : 50; cam.updateProjectionMatrix();
  U.uPx.value = pr; const dpr = window.devicePixelRatio || 1;
  U.uInkW.value = 0.8 * Math.max(1, pr) * (w < 700 ? 0.9 : 1) * (dpr > pr * 1.3 ? 0.72 : 1);   // thinner when the canvas is upscaled (low tier on a dense screen)
}
