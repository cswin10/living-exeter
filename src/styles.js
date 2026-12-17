// The three candidate art directions. A style = palette + materials + light + sky.
import * as THREE from 'three';
const C = (h) => new THREE.Color(h);
const toon3 = () => { const d = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]); const t = new THREE.DataTexture(d, 3, 1); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };

// Style C: world-space stone/plaster mottling + cool bounce in shadowed, downward-ish faces. Cheap (two noise taps).
function rich(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP;
      float rh(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float rn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(rh(i),rh(i+vec3(1,0,0)),f.x), mix(rh(i+vec3(0,1,0)),rh(i+vec3(1,1,0)),f.x), f.y),
                   mix(mix(rh(i+vec3(0,0,1)),rh(i+vec3(1,0,1)),f.x), mix(rh(i+vec3(0,1,1)),rh(i+vec3(1,1,1)),f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 wn = normalize(cross(dFdx(vWP), dFdy(vWP)));
      float wall = 1.0 - smoothstep(0.35, 0.75, abs(wn.y));
      float gA = rn(vWP * vec3(0.16, 0.4, 0.16)), gB = rn(vWP * 2.3), gC = rn(vWP * vec3(7.0, 7.0, 7.0));
      // weathering blotches + fine grain
      diffuseColor.rgb *= 0.8 + 0.3 * gA + 0.1 * gB;
      diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.94, 0.97, 1.04), diffuseColor.rgb * vec3(1.08, 1.0, 0.86), gA);
      // masonry courses on walls: thin darker bed joints, staggered perpends
      float row = floor(vWP.y * 1.6), bed = smoothstep(0.0, 0.1, fract(vWP.y * 1.6));
      float along = (abs(wn.x) > abs(wn.z) ? vWP.z : vWP.x) * 0.9 + mod(row, 2.0) * 0.5;
      float perp = smoothstep(0.0, 0.06, fract(along));
      diffuseColor.rgb *= mix(1.0, 0.86 + 0.14 * bed * perp, wall);
      diffuseColor.rgb *= mix(1.0, 0.93 + 0.14 * rh(vec3(row, floor(along), 3.0)), wall);
      // lawn / paving speckle on flat ground
      diffuseColor.rgb *= mix(0.9 + 0.2 * gC, 1.0, wall);`);
  };
  m.customProgramCacheKey = () => 'rich';
  return m;
}

export const STYLES = {
  a: {
    name: 'A — Paper Model', blurb: 'Bright, flat-shaded low-poly. Clean pastel shapes, crisp shadows.',
    material: (o = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...o }),
    toneMapping: THREE.NoToneMapping, exposure: 1, outline: null, paper: false, treeDetail: 0, baseShade: 0.86,
    stone: { stone: '#dccfb2', stoneLight: '#ece2c8', stoneDark: '#b3a385', lead: '#8fa0ad', glass: '#3f5d7c', door: '#7a4a35', figure: '#f2ead6', void: '#3a3f4a' },
    walls: ['#f6efe0', '#f3e3b5', '#eec9b8', '#c96f5a', '#f6efe0', '#cfdfe2', '#e2d8c6', '#b9654f', '#f1d9a8'],
    roofs: ['#6f7f92', '#7d8b9a', '#5f6e82', '#b5674b', '#6f7f92'],
    grass: '#9fcf74', paving: '#e2d6bf', path: '#eadfc9', trunk: '#8a6a50', leaves: ['#6fb65a', '#8cc765', '#5aa35a', '#a3cf6b'],
    facade: { frame: '#ffffff', glassTop: '#4f7196', glassBottom: '#6d8fb0', bars: false },
    times: {
      day: { sun: [238, 34], sunCol: '#fff3dd', sunI: 2.5, skyCol: '#cfe6ff', groundCol: '#e9dcc0', hemiI: 1.15, top: '#4f9fe0', horizon: '#d7eefb', glow: '#fff0c8', cloud: '#ffffff', cloudShade: '#c9dcee', cover: 0.27, soft: 0.03, fog: ['#d7eefb', 250, 1500], lit: 0 },
      dusk: { sun: [262, 5], sunCol: '#ff9a55', sunI: 2.0, skyCol: '#7f8fd0', groundCol: '#6a5766', hemiI: 0.85, top: '#2e3f7a', horizon: '#ffb98a', glow: '#ff8a4a', cloud: '#f6a58f', cloudShade: '#6c5f95', cover: 0.27, soft: 0.03, fog: ['#e6a98c', 200, 1300], lit: 1.6 },
    },
  },
  b: {
    name: 'B — Ink & Wash', blurb: 'A hand-drawn sketchbook: ink outlines, watercolour washes, paper grain.',
    material: (o = {}) => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toon3(), ...o }),
    toneMapping: THREE.NoToneMapping, exposure: 1, outline: { color: '#3a2c26', width: 1.7 }, paper: true, treeDetail: 0, baseShade: 0.93,
    stone: { stone: '#e3dccb', stoneLight: '#f1ecdf', stoneDark: '#b9ae99', lead: '#a9b6bd', glass: '#7f97a8', door: '#8b5e4b', figure: '#f6f1e4', void: '#5b5a60' },
    walls: ['#f5f0e3', '#efe2bd', '#ecd2c6', '#cf8f7c', '#f5f0e3', '#d5e0e0', '#e6decd', '#c98672', '#f0e0b9'],
    roofs: ['#8d9aa6', '#9aa5ae', '#7f8c99', '#c58a70', '#8d9aa6'],
    grass: '#b9d49a', paving: '#ece4d2', path: '#f2ebdc', trunk: '#8f7763', leaves: ['#93bf7d', '#a9cc86', '#7fb07b', '#bcd38d'],
    facade: { frame: '#fbf8f0', glassTop: '#9fb4c0', glassBottom: '#c1d0d6', bars: false, ink: '#3a2c26', wobble: true },
    times: {
      day: { sun: [238, 34], sunCol: '#fff6e8', sunI: 2.1, skyCol: '#ffffff', groundCol: '#efe6d6', hemiI: 1.35, top: '#9cc3d8', horizon: '#f4ecdc', glow: '#fff3d6', cloud: '#fbf7ee', cloudShade: '#d4dde0', cover: 0.3, soft: 0.14, fog: ['#f4ecdc', 180, 1100], lit: 0 },
      dusk: { sun: [262, 5], sunCol: '#ffb27a', sunI: 1.8, skyCol: '#a9b2d6', groundCol: '#8a7a80', hemiI: 0.95, top: '#5d6c96', horizon: '#f3cfa8', glow: '#f7a770', cloud: '#eebfa8', cloudShade: '#8a86ad', cover: 0.3, soft: 0.14, fog: ['#e9c7a8', 160, 1000], lit: 1.4 },
    },
  },
  c: {
    name: 'C — Golden Diorama', blurb: 'Rich and cinematic: warm sun, cool shadows, haze, glowing windows.',
    material: (o = {}) => rich(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, ...o })),
    toneMapping: THREE.ACESFilmicToneMapping, exposure: 1.12, outline: null, paper: false, treeDetail: 1, baseShade: 0.7, grain: true,
    stone: { stone: '#dcc08c', stoneLight: '#f0dcae', stoneDark: '#9c8258', lead: '#7b858c', glass: '#243a5a', door: '#5b3424', figure: '#ead9b4', void: '#22242c' },
    walls: ['#efe2c6', '#e8cf8d', '#dfae97', '#a9503f', '#f1e8d6', '#b9cbd0', '#cdbf9f', '#9c4a3a', '#e3c58a'],
    roofs: ['#4f5d70', '#5c6878', '#444f61', '#9a4f37', '#4f5d70'],
    grass: '#8fb85a', paving: '#d6c6a4', path: '#e3d4b2', trunk: '#6a4e3a', leaves: ['#5c9a45', '#74ad4e', '#4a8746', '#93b855'],
    facade: { frame: '#f3ead6', glassTop: '#1d2c40', glassBottom: '#3f5a74', bars: true },
    times: {
      day: { sun: [238, 34], sunCol: '#ffc77a', sunI: 4.4, skyCol: '#86aeff', groundCol: '#c9a070', hemiI: 1.25, top: '#2a6fcb', horizon: '#ffe3b6', glow: '#ffcf8a', cloud: '#fff1d6', cloudShade: '#aebbe0', cover: 0.22, soft: 0.05, fog: ['#f6ddb6', 60, 750], lit: 0 },
      dusk: { sun: [262, 5], sunCol: '#ff7d3a', sunI: 3.6, skyCol: '#5a6ec0', groundCol: '#4a3648', hemiI: 1.0, top: '#161d44', horizon: '#ff8a4f', glow: '#ff6a2f', cloud: '#ff9f7a', cloudShade: '#4a3f73', cover: 0.3, soft: 0.09, fog: ['#c9806a', 90, 800], lit: 3.2 },
    },
  },
};
export const col = C;
