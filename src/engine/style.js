// THE LOOK, in one place: "Ink & Wash" with warm light and glowing windows. Everything here is display-space (sRGB) colour;
// the shaders paint in display space on purpose (watercolour glazes are multiplies of what you see), so nothing is converted.
// Building colours come from shared/palette.mjs; the colours here are the ones data never refers to (ground, light, sky, ink).
import { PALETTE, MAX_PALETTE } from '../../shared/palette.mjs';

export const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function paletteArray() {
  const a = new Float32Array(MAX_PALETTE * 3).fill(1);
  PALETTE.forEach(([, h], i) => a.set(hex(h), i * 3));
  return a;
}
export const FASCIA_FIRST = PALETTE.findIndex(([k]) => k === 'fascia_green'), FASCIA_COUNT = 6;
export const DOOR_INDEX = PALETTE.findIndex(([k]) => k === 'door');

export const STYLE = {
  ink: hex('#3a2c26'), inkNight: hex('#161a30'),
  glow: hex('#ffc873'),                    // lit windows
  ground: { paving: hex('#ebe1cb'), road: hex('#c5c4c4'), grass: hex('#bfd6aa'), water: hex('#a4cbcd'), grassInk: hex('#6f9a63'), waterInk: hex('#5f8f9c') },
  // Light keyframes: [sun tint on lit faces, tint in shade / cast shadow]. Blended by sun elevation in lights.js.
  light: {
    day:    { sun: [1.04, 1.00, 0.95], shade: [0.82, 0.83, 0.93] },
    golden: { sun: [1.10, 0.99, 0.85], shade: [0.78, 0.78, 0.91] },   // low warm sun, violet shadows (from direction C)
    dusk:   { sun: [1.14, 0.84, 0.62], shade: [0.60, 0.58, 0.80] },
    night:  { sun: [0.50, 0.59, 0.84], shade: [0.31, 0.38, 0.62] },    // moonlit deep-blue wash: readable, never black
    overcast: { sun: [0.90, 0.91, 0.93], shade: [0.76, 0.79, 0.86] },
  },
  sky: {
    day:    { top: hex('#9cc3d8'), horizon: hex('#f4ecdc'), glow: hex('#fff3d6'), cloud: hex('#fbf7ee'), cloudShade: hex('#d4dde0') },
    golden: { top: hex('#8fb2d2'), horizon: hex('#f8e6c6'), glow: hex('#ffe2a8'), cloud: hex('#fdf1dc'), cloudShade: hex('#c9cfe0') },
    dusk:   { top: hex('#5d6c96'), horizon: hex('#f6c79a'), glow: hex('#f9a060'), cloud: hex('#f0b79c'), cloudShade: hex('#8a86ad') },
    night:  { top: hex('#1b2750'), horizon: hex('#46578a'), glow: hex('#8fa3d8'), cloud: hex('#3b4a78'), cloudShade: hex('#273358') },
    overcast: { top: hex('#b9c3c9'), horizon: hex('#e6e3da'), glow: hex('#f1efe6'), cloud: hex('#e9e8e2'), cloudShade: hex('#b4bcc2') },
  },
  fog: { near: 160, far: 1500 },
};
