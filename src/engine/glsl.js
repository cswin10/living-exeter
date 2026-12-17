// Shared GLSL for every painted surface (buildings, ground, trees, sky): noise, paper grain, wash lighting, shadow, fog.
import { STYLE, paletteArray } from './style.js';
import * as THREE from 'three';

// One set of uniform objects shared by reference across all materials; lights.js writes them once per frame.
export const U = {
  uPalette: { value: paletteArray() },
  uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.3).normalize() },
  uSunCol: { value: new THREE.Vector3(1.05, 1, 0.93) }, uShadeCol: { value: new THREE.Vector3(0.74, 0.78, 0.93) },
  uSkyTint: { value: new THREE.Vector3(0.8, 0.88, 0.95) },
  uInk: { value: new THREE.Vector3(...STYLE.ink) }, uGlow: { value: new THREE.Vector3(...STYLE.glow) },
  uFogCol: { value: new THREE.Vector3(0.96, 0.93, 0.86) }, uFog: { value: new THREE.Vector2(160, 1500) },
  uNight: { value: 0 }, uLit: { value: 0 }, uShopLit: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 },
  uPx: { value: 1 }, uInkW: { value: 1 },
  uWind: { value: new THREE.Vector3(1, 0, 0.3) },   // xy = unit direction the wind blows TOWARDS (world x,z), z = strength 0..1 (live.js writes it)
  uRain: { value: 0 },                               // 0..1 rain intensity (live.js writes it)
  uShadowMap: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadow: { value: 0 }, uShadowTexel: { value: 1 / 1024 },
};
export const pick = (...names) => Object.fromEntries(names.map(n => [n, U[n]]));
export const COMMON_UNIFORMS = pick('uSunDir', 'uSunCol', 'uShadeCol', 'uSkyTint', 'uInk', 'uGlow', 'uFogCol', 'uFog', 'uNight', 'uWet', 'uTime', 'uPx', 'uInkW',
  'uShadowMap', 'uShadowMat', 'uShadow', 'uShadowTexel');

export const COMMON_VERT = /* glsl */`
uniform mat4 uShadowMat;
varying vec3 vWp; varying vec3 vSh; varying float vDist;
void worldOut(vec3 wp, vec3 n) {
  vWp = wp; vDist = distance(wp, cameraPosition);
  vec4 s = uShadowMat * vec4(wp + n * 0.22, 1.0); vSh = s.xyz;
}`;

export const COMMON_FRAG = /* glsl */`
uniform vec3 uSunDir, uSunCol, uShadeCol, uSkyTint, uInk, uGlow, uFogCol; uniform vec2 uFog;
uniform float uNight, uWet, uTime, uPx, uInkW, uShadow, uShadowTexel;
varying vec3 vWp; varying vec3 vSh; varying float vDist;
#ifdef USE_SHADOW
uniform highp sampler2DShadow uShadowMap;
#endif
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }
// 1 = lit, 0 = in cast shadow. Two hardware-PCF taps, wobbled by n2 so shadow edges look brushed rather than ruled.
float castShadow(float n2) {
#ifdef USE_SHADOW
  vec3 s = vSh; vec2 e = abs(s.xy - 0.5);
  float inside = 1.0 - smoothstep(0.44, 0.5, max(e.x, e.y));
  s.xy += (vec2(n2, 1.0 - n2) - 0.5) * uShadowTexel * 2.5;
  float a = texture(uShadowMap, vec3(s.xy + vec2(uShadowTexel * 0.6), s.z)) + texture(uShadowMap, vec3(s.xy - vec2(uShadowTexel * 0.6), s.z));
  return mix(1.0, a * 0.5, inside * uShadow);
#else
  return 1.0;
#endif
}
// Watercolour wash: soft tonal steps, warm on lit faces, cool glaze in shade, large mottling + pigment granulation.
// n1 = slow noise (metres), n2 = medium noise (decimetres): computed once by the caller and shared with the ink code.
vec3 wash(vec3 base, vec3 n, vec2 p2, float n1, float n2, out float litOut) {
  float ndl = dot(n, uSunDir);
  float lit = smoothstep(-0.08, 0.14, ndl) * 0.62 + smoothstep(0.36, 0.6, ndl) * 0.38;
  lit *= castShadow(n2);
  float mot = mix(n1, 0.5, smoothstep(120.0, 500.0, vDist) * 0.75);
#ifdef LOW_DETAIL
  float gran = n2;
#else
  float gran = vnoise(p2 * 6.3);
#endif
  gran = mix(gran, 0.5, smoothstep(20.0, 110.0, vDist));          // fine grain would only alias far away
  lit = clamp(lit + (mot - 0.5) * 0.10 * lit, 0.0, 1.0);
  vec3 c = base * mix(uShadeCol, uSunCol, lit);
  c *= 1.0 + (mot - 0.5) * 0.09;                       // uneven wash
  c *= 1.0 - gran * (0.025 + 0.045 * (1.0 - lit));    // granulation settles in the shadows
  c = mix(c, c * (0.6 + 0.6 * uSkyTint), max(n.y, 0.0) * 0.18);  // a little sky on upward faces
  litOut = lit; return c;
}
vec3 paper(vec3 c) {
  vec2 f = gl_FragCoord.xy / uPx;
  float g = hash12(floor(f));
#ifdef LOW_DETAIL
  float fib = 0.5;
#else
  float fib = vnoise(f * vec2(0.22, 0.31));
#endif
  return c * (0.962 + 0.028 * g + 0.034 * fib) * vec3(1.0, 0.993, 0.972);
}
vec3 finish(vec3 c) {
  float f = smoothstep(uFog.x, uFog.y, vDist);
  c = mix(c, uFogCol, f * 0.92);
  return paper(c);
}`;
