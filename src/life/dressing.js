// Street dressing for the "street character" presets (tools/lib/street-character.mjs): BLANK hanging signs on black brackets,
// black wall lanterns and festoon strings across the lane. Never any text or logo. Three draw calls in all:
// solids (signs + lanterns, instanced), festoons (wire + bulbs, one instance per string), glow (additive halos + light pools, dark hours only).
// Placement is baked by the pipeline into each hi chunk's json `dressing` list: 8 numbers per item [type, x, y, z, a, b, c, d]
//   0 sign     a = heading of the wall normal (atan2(nx, nz)), b = board shape (0 round, 1 square, 2 tall), c = palette index, d = seed
//   1 lantern  a = heading of the wall normal, b = height above the ground, d = seed
//   2 festoon  (x,y,z) -> (a,b,c) end points, d = sag as a share of the span
import * as THREE from 'three';
import { COMMON_VERT, COMMON_FRAG, COMMON_UNIFORMS, U, pick } from '../engine/glsl.js';
import { MAX_PALETTE } from '../../shared/palette.mjs';

const MAX_SOLID = 110, MAX_STR = 36, BULBS = 9, MAX_GLOW = 40 + MAX_STR * BULBS, RANGE = 120, STRIDE = 8;
let solids, strings, glows, aI, aJ, aA, aB, aG, key = '', last = -9;

function solidGeometry() {
  const pos = [], nor = [], part = [];   // part: x = 0 sign / 1 lantern, y = role (0 iron, 1 board, 2 lantern glass)
  const add = (g, p, role) => { const q = g.index ? g.toNonIndexed() : g; pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); for (let k = 0; k < q.attributes.position.count; k++) part.push(p, role); };
  // local frame: +z out of the wall, +y up, origin on the wall at bracket height
  add(new THREE.BoxGeometry(0.035, 0.035, 0.95).translate(0, 0, 0.475), 0, 0);                                    // sign bracket
  add(new THREE.BoxGeometry(0.02, 0.2, 0.02).translate(0, -0.1, 0.3), 0, 0); add(new THREE.BoxGeometry(0.02, 0.2, 0.02).translate(0, -0.1, 0.8), 0, 0);   // hangers
  add(new THREE.CylinderGeometry(1, 1, 0.05, 8).rotateZ(Math.PI / 2), 0, 1);                 // board (unit size; shaped and placed in the shader)
  add(new THREE.BoxGeometry(0.035, 0.035, 0.42).translate(0, 0, 0.21), 1, 0);                                     // lantern bracket
  add(new THREE.BoxGeometry(0.03, 0.3, 0.03).rotateX(0.9).translate(0, -0.12, 0.17), 1, 0);                       // scrolled stay (a plain strut)
  add(new THREE.CylinderGeometry(0.15, 0.09, 0.34, 4).rotateY(Math.PI / 4).translate(0, 0.21, 0.42), 1, 2);       // four-sided lantern
  add(new THREE.ConeGeometry(0.2, 0.15, 4).rotateY(Math.PI / 4).translate(0, 0.455, 0.42), 1, 0);                 // cap
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
  return g;
}
function stringGeometry() {
  const pos = [], role = [], SEG = 10;   // position.x = t along the string, .y/.z = local offset; role 0 wire, 1 bulb
  for (let i = 0; i < SEG; i++) { const a = i / SEG, b = (i + 1) / SEG; pos.push(a, -1, 0, b, -1, 0, b, 1, 0, a, -1, 0, b, 1, 0, a, 1, 0); for (let k = 0; k < 6; k++) role.push(0); }
  const o = new THREE.OctahedronGeometry(1, 0).attributes.position.array;
  for (let i = 0; i < BULBS; i++) { const t = (i + 0.5) / BULBS; for (let k = 0; k < o.length; k += 3) { pos.push(t, o[k + 1], o[k] + 3 * o[k + 2]); role.push(1); } }   // .z packs the bulb's local x and z (x + 3z)
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aRole', new THREE.Float32BufferAttribute(role, 1));
  return g;
}

export function init(app) {
  const sg = solidGeometry();
  aI = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SOLID * 4), 4); aJ = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SOLID * 4), 4);
  sg.setAttribute('aI', aI); sg.setAttribute('aJ', aJ); sg.instanceCount = 0;
  solids = new THREE.Mesh(sg, new THREE.ShaderMaterial({ name: 'dressing', uniforms: { ...COMMON_UNIFORMS, ...pick('uPalette', 'uLit', 'uShopLit') },
    vertexShader: /* glsl */`attribute vec4 aI, aJ; attribute vec2 aPart; uniform vec3 uPalette[${MAX_PALETTE}];
      varying vec3 vN, vCol; varying float vRole; varying vec3 vB; ${COMMON_VERT}
      void main(){ vec3 p = position, n = normal; vRole = aPart.y; vB = vec3(0.0);
        if (abs(aPart.x - aJ.x) > 0.5) p = vec3(0.0);                                  // the other kind's parts collapse to nothing
        else if (aPart.y > 0.5 && aPart.y < 1.5) {                                      // sign board: round, square or tall, hanging under the bracket
          if (aJ.y > 0.5) p.yz /= max(abs(p.y), abs(p.z)) + 1e-4;
          vB = vec3(p.yz, step(0.5, aJ.y)); vec2 sz = aJ.y > 1.5 ? vec2(0.33, 0.22) : aJ.y > 0.5 ? vec2(0.24, 0.24) : vec2(0.27, 0.27);
          p = vec3(p.x, p.y * sz.x - 0.2 - sz.x, p.z * sz.y + 0.55); }
        float c = cos(aI.w), s = sin(aI.w);
        vec3 wp = aI.xyz + vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); vN = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
        vCol = uPalette[int(aJ.z + 0.5)]; worldOut(wp, vN); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
    fragmentShader: /* glsl */`${COMMON_FRAG} uniform float uLit, uShopLit; varying vec3 vN, vCol; varying float vRole; varying vec3 vB;
      void main(){ float lit = smoothstep(-0.2, 0.5, dot(normalize(vN), uSunDir)); vec3 lc = mix(uShadeCol, uSunCol, lit);
        vec3 c = mix(uInk * 0.8, uInk * 1.35, lit) * lc;                                 // black ironwork
        if (vRole > 1.5) c = mix(vec3(0.88, 0.9, 0.86) * lc, uGlow * 1.3, min(1.0, uShopLit * 1.6));
        else if (vRole > 0.5) { float rim = smoothstep(0.76, 0.82, mix(length(vB.xy), max(abs(vB.x), abs(vB.y)), vB.z));
          c = mix(vCol * (0.9 + 0.1 * lit) * lc, uInk * 1.4 * lc, rim * 0.85); }
        gl_FragColor = vec4(finish(c), 1.0); }` }));

  const tg = stringGeometry();
  aA = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STR * 3), 3); aB = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STR * 4), 4);
  tg.setAttribute('aA', aA); tg.setAttribute('aB', aB); tg.instanceCount = 0;
  strings = new THREE.Mesh(tg, new THREE.ShaderMaterial({ name: 'festoon', side: THREE.DoubleSide, uniforms: { ...COMMON_UNIFORMS, ...pick('uShopLit') },
    vertexShader: /* glsl */`attribute vec3 aA; attribute vec4 aB; attribute float aRole; varying float vRole; ${COMMON_VERT}
      void main(){ float t = position.x; vec3 d = aB.xyz - aA; float len = length(d);
        vec3 wp = aA + d * t; wp.y -= aB.w * len * 4.0 * t * (1.0 - t);                 // a shallow catenary
        float dist = distance(wp, cameraPosition); vRole = aRole;
        if (aRole < 0.5) wp.y += position.y * max(0.009, dist * 0.0011);                // wire: never thinner than about a pixel
        else { float r = max(0.055, dist * 0.0028), lz = floor((position.z + 4.5) / 3.0) - 1.0, lx = position.z - 3.0 * lz; wp += vec3(lx, position.y - 1.6, lz) * r; }
        worldOut(wp, vec3(0.0, 1.0, 0.0)); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
    fragmentShader: /* glsl */`${COMMON_FRAG} uniform float uShopLit; varying float vRole;
      void main(){ vec3 c = uInk * 1.5 * mix(uShadeCol, uSunCol, 0.6);
        if (vRole > 0.5) c = mix(vec3(0.96, 0.93, 0.84) * mix(uShadeCol, uSunCol, 0.7), uGlow * 1.35 + 0.1, min(1.0, uShopLit * 1.6));
        gl_FragColor = vec4(finish(c), 1.0); }` }));

  // glow: a camera-facing halo round each lantern and bulb, and a pool of light under each lantern (as in lamps.js)
  const gg = new THREE.InstancedBufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, -1, 1, 1, 1, 1, -1, 1, 1], 3));
  aG = new THREE.InstancedBufferAttribute(new Float32Array(MAX_GLOW * 4), 4); gg.setAttribute('aG', aG); gg.instanceCount = 0;   // x, y, z, drop to the ground (0 = bulb: small halo, no pool)
  glows = new THREE.Mesh(gg, new THREE.ShaderMaterial({ name: 'dressing-glow', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: pick('uGlow', 'uShopLit', 'uRain', 'uWet'),
    vertexShader: /* glsl */`attribute vec4 aG; varying vec2 vQ; varying float vPool, vFade;
      void main(){ vQ = position.xy; vPool = position.z; vec3 wp; float big = step(0.5, aG.w);
        if (position.z > 0.5) wp = aG.xyz + vec3(position.x * 3.6, 0.07 - aG.w, position.y * 3.6) * big;
        else { vec3 f = normalize(cameraPosition - aG.xyz), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r); wp = aG.xyz + (r * position.x + u * position.y) * mix(0.3, 0.95, big) + f * 0.25; }
        vFade = (1.0 - smoothstep(${(RANGE * 0.6).toFixed(1)}, ${RANGE.toFixed(1)}, distance(wp, cameraPosition))) * mix(0.75, 1.0, big);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uGlow; uniform float uShopLit, uRain, uWet; varying vec2 vQ; varying float vPool, vFade;
      void main(){ float d = length(vQ); float a = vPool > 0.5 ? pow(max(0.0, 1.0 - d), 1.8) * (0.22 + 0.12 * uWet) : pow(max(0.0, 1.0 - d), 2.4) * (0.5 + 0.3 * uRain);
        gl_FragColor = vec4(uGlow * a * min(1.0, uShopLit * 1.6) * vFade, 1.0); }` }));
  for (const m of [solids, strings, glows]) { m.frustumCulled = false; m.matrixAutoUpdate = false; app.scene.add(m); }
  solids.name = 'dressing'; strings.name = 'festoon'; glows.name = 'dressing-glow'; glows.renderOrder = 951;
}

export function update(dt, app) {
  if (!solids || !app.world) return;
  const near = (app.viewHeight || 0) < 160;
  solids.visible = strings.visible = near; glows.visible = near && U.uShopLit.value > 0.03;
  const t = app.time || 0; if (t - last < 1) return; last = t;
  const p = app.player || {}, fx = p.x ?? app.world.focus.x, fz = p.z ?? app.world.focus.z, data = app.world.hiData();
  const k = data.length + ':' + Math.round(fx / 12) + ',' + Math.round(fz / 12); if (k === key) return; key = k;
  const sol = [], str = [];
  for (const d of data) { const l = d.dressing || [];
    for (let i = 0; i + STRIDE <= l.length; i += STRIDE) { const dd = Math.hypot(l[i + 1] - fx, l[i + 3] - fz); if (dd < RANGE) (l[i] === 2 ? str : sol).push([dd, i, l]); } }
  const low = app.quality?.label?.includes('low'), byD = (a, b) => a[0] - b[0]; sol.sort(byD); str.sort(byD);
  const ns = Math.min(sol.length, low ? 50 : MAX_SOLID), nt = Math.min(str.length, low ? 14 : MAX_STR); let ng = 0;
  const glow = (x, y, z, drop) => { if (ng < MAX_GLOW) { aG.array.set([x, y, z, drop], ng * 4); ng++; } };
  for (let n = 0; n < ns; n++) { const [, i, l] = sol[n];
    aI.array.set([l[i + 1], l[i + 2], l[i + 3], l[i + 4]], n * 4); aJ.array.set([l[i], l[i + 5], l[i + 6], l[i + 7]], n * 4);
    if (l[i] === 1) glow(l[i + 1] + Math.sin(l[i + 4]) * 0.42, l[i + 2] + 0.22, l[i + 3] + Math.cos(l[i + 4]) * 0.42, l[i + 5] || 3.7); }
  for (let n = 0; n < nt; n++) { const [, i, l] = str[n], ax = l[i + 1], ay = l[i + 2], az = l[i + 3], bx = l[i + 4], by = l[i + 5], bz = l[i + 6], sag = l[i + 7], len = Math.hypot(bx - ax, by - ay, bz - az);
    aA.array.set([ax, ay, az], n * 3); aB.array.set([bx, by, bz, sag], n * 4);
    if (!low) for (let b = 0; b < BULBS; b++) { const u = (b + 0.5) / BULBS; glow(ax + (bx - ax) * u, ay + (by - ay) * u - sag * len * 4 * u * (1 - u) - 0.1, az + (bz - az) * u, 0); } }
  aI.needsUpdate = aJ.needsUpdate = aA.needsUpdate = aB.needsUpdate = aG.needsUpdate = true;
  solids.geometry.instanceCount = ns; strings.geometry.instanceCount = nt; glows.geometry.instanceCount = ng;
}
