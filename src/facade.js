// Procedural façade tile: a 4x4 grid of sash windows (one cell = 3 m bay x 3 m storey).
// Alpha = 1 where the texture owns the colour (window), 0 where the wall's own tint shows.
import * as THREE from 'three';
import { hash } from './kit.js';
export const FACADE_METRES = 12;

export function makeFacade(look) {
  const N = 512, C = N / 4;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const a = mk(), e = mk(), g = a.getContext('2d'), ge = e.getContext('2d');
  ge.fillStyle = '#000'; ge.fillRect(0, 0, N, N);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const k = r * 4 + c, jx = look.wobble ? (hash(k) - 0.5) * 5 : 0, jy = look.wobble ? (hash(k + 9) - 0.5) * 5 : 0;
    const w = 44, h = 72, x = c * C + (C - w) / 2 + jx, y = r * C + 22 + jy;
    g.fillStyle = look.frame; g.fillRect(x - 5, y - 5, w + 10, h + 10);
    g.fillRect(x - 9, y + h + 4, w + 18, 6); // sill
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, look.glassTop); gr.addColorStop(1, look.glassBottom);
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = look.frame; g.fillRect(x, y + h / 2 - 2, w, 4); g.fillRect(x + w / 2 - 1.5, y, 3, h);
    if (look.bars) { g.fillRect(x, y + h / 4 - 1, w, 2); g.fillRect(x, y + h * 3 / 4 - 1, w, 2); }
    if (look.ink) { g.strokeStyle = look.ink; g.lineWidth = 2.2; g.strokeRect(x - 5, y - 5, w + 10, h + 10); g.lineWidth = 1.2; g.strokeRect(x, y, w, h);
      g.beginPath(); g.moveTo(x - 9, y + h + 10); g.lineTo(x + w + 9, y + h + 10); g.stroke(); }
    if (hash(k * 3.7 + 1) < 0.42) { ge.fillStyle = hash(k) < 0.5 ? '#ffc56b' : '#ffdf9e'; ge.fillRect(x, y, w, h); ge.fillStyle = '#000'; ge.fillRect(x, y + h / 2 - 2, w, 4); ge.fillRect(x + w / 2 - 1.5, y, 3, h); }
  }
  const tex = (cv) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return { map: tex(a), emissiveMap: tex(e) };
}

/** Patch a built-in material so `map` replaces the vertex tint only where its alpha is 1. */
export function facadeMaterial(material) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', 'vec4 facadeTex = texture2D( map, vMapUv );')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix( vColor.rgb, facadeTex.rgb, facadeTex.a );');
  };
  material.customProgramCacheKey = () => key + 'facade';
  return material;
}
