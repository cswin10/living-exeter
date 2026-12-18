// Street lamps: slim ink posts with a lantern, and a warm glow plus a pool of light on the ground after dark.
// Two draw calls (posts, glows) for the nearest lamps. Positions come from the chunk data (see manifest: most are generated
// along streets because few are mapped; they are scenery, not a survey).
import * as THREE from 'three';
import { COMMON_VERT, COMMON_FRAG, COMMON_UNIFORMS, U } from '../engine/glsl.js';

const MAX = 160, RANGE = 150, H = 4.6;
let posts, glows, aL, key = '', last = -9, far = null, farVersion = -1;

export function init(app) {
  const parts = [new THREE.CylinderGeometry(0.045, 0.07, H, 5).translate(0, H / 2, 0), new THREE.CylinderGeometry(0.1, 0.1, 0.5, 5).translate(0, 0.25, 0),
    new THREE.CylinderGeometry(0.17, 0.11, 0.34, 6).translate(0, H + 0.17, 0), new THREE.ConeGeometry(0.22, 0.16, 6).translate(0, H + 0.42, 0)];
  const pos = [], nor = [], role = [];
  parts.forEach((g, i) => { const q = g.toNonIndexed(); pos.push(...q.attributes.position.array); nor.push(...q.attributes.normal.array); for (let k = 0; k < q.attributes.position.count; k++) role.push(i === 2 ? 1 : 0); });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aRole', new THREE.Float32BufferAttribute(role, 1));
  aL = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); g.setAttribute('aL', aL); g.instanceCount = 0;
  posts = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'lamps', uniforms: { ...COMMON_UNIFORMS, uLit: U.uLit },
    vertexShader: /* glsl */`attribute vec3 aL; attribute float aRole; varying float vRole; varying vec3 vN; ${COMMON_VERT}
      void main(){ vec3 wp = position + aL; vRole = aRole; vN = normal; worldOut(wp, normal); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
    fragmentShader: /* glsl */`${COMMON_FRAG} uniform float uLit; varying float vRole; varying vec3 vN;
      void main(){ float lit = smoothstep(-0.2, 0.5, dot(normalize(vN), uSunDir)); vec3 c = mix(uInk * 1.5, uInk * 2.6, lit) * mix(uShadeCol, uSunCol, lit);
        if (vRole > 0.5) c = mix(vec3(0.86, 0.88, 0.86) * mix(uShadeCol, uSunCol, lit), uGlow * 1.25, uLit);
        gl_FragColor = vec4(finish(c), 1.0); }` }));
  // glow: a camera-facing halo round the lantern and a flat pool on the ground, both additive
  const gg = new THREE.InstancedBufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, -1, 1, 1, 1, 1, -1, 1, 1], 3));
  gg.setAttribute('aL', aL); gg.instanceCount = 0;
  glows = new THREE.Mesh(gg, new THREE.ShaderMaterial({ name: 'lamp-glow', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uGlow: U.uGlow, uLit: U.uLit, uFog: U.uFog, uRain: U.uRain, uWet: U.uWet },
    vertexShader: /* glsl */`attribute vec3 aL; varying vec2 vQ; varying float vPool, vFade;
      void main(){ vQ = position.xy; vPool = position.z; vec3 wp;
        if (position.z > 0.5) wp = aL + vec3(position.x * 5.5, 0.07, position.y * 5.5);
        else { vec3 c = aL + vec3(0.0, ${(H + 0.2).toFixed(2)}, 0.0); vec3 f = normalize(cameraPosition - c), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), u = cross(f, r); wp = c + (r * position.x + u * position.y) * 1.25 + f * 0.3; }
        vFade = 1.0 - smoothstep(90.0, ${RANGE.toFixed(1)}, distance(wp, cameraPosition));
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uGlow; uniform float uLit, uRain, uWet; varying vec2 vQ; varying float vPool, vFade;
      void main(){ float d = length(vQ); float a = vPool > 0.5 ? pow(max(0.0, 1.0 - d), 1.8) * (0.26 + 0.14 * uWet) : pow(max(0.0, 1.0 - d), 2.4) * (0.5 + 0.35 * uRain);
        gl_FragColor = vec4(uGlow * a * uLit * vFade, 1.0); }` }));
  // city view after dark: one flat warm pool per lamp of every loaded lo chunk (positions from world.farLamps()), ONE additive draw call
  const fg = new THREE.InstancedBufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, 1, 1, 0, -1, -1, 0, -1, -1, 0, 1, 1, 0, 1], 3)); fg.instanceCount = 0;
  far = new THREE.Mesh(fg, new THREE.ShaderMaterial({ name: 'city-glow', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uGlow: U.uGlow, uLit: U.uLit, uUp: { value: 0 } },
    vertexShader: /* glsl */`attribute vec3 aL; uniform float uUp; varying vec2 vQ; varying float vS;
      void main(){ vQ = position.xz; float h = fract(sin(dot(aL.xz, vec2(12.9898, 78.233))) * 43758.5453); vS = 0.75 + 0.5 * h;
        vec3 wp = aL + vec3(position.x * 11.0, 0.8, position.z * 11.0); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uGlow; uniform float uLit, uUp; varying vec2 vQ; varying float vS;
      void main(){ float d = length(vQ), pool = pow(max(0.0, 1.0 - d), 2.0) * 0.5, core = (1.0 - smoothstep(0.04, 0.15, d)) * 0.55;
        gl_FragColor = vec4((uGlow * vec3(1.0, 0.72, 0.42) * pool + uGlow * vec3(1.0, 0.9, 0.7) * core) * vS * uLit * uUp, 1.0); }` }));
  far.frustumCulled = false; far.matrixAutoUpdate = false; far.name = 'city-glow'; far.renderOrder = 951; far.visible = false; app.scene.add(far);
  for (const m of [posts, glows]) { m.frustumCulled = false; m.matrixAutoUpdate = false; app.scene.add(m); } posts.name = 'lamps'; glows.name = 'lamp-glow'; glows.renderOrder = 950;
}

export function update(dt, app) {
  if (!posts || !app.world) return;
  glows.visible = U.uLit.value > 0.02 && (app.viewHeight || 0) < 400; posts.visible = (app.viewHeight || 0) < 200;
  const up = Math.min(1, Math.max(0, ((app.viewHeight || 0) - 120) / 80)); far.visible = U.uLit.value > 0.02 && up > 0; far.material.uniforms.uUp.value = up;
  const F = far.visible && app.world.farLamps?.();
  if (F && F.version !== farVersion) { farVersion = F.version; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', far.geometry.attributes.position);   // a fresh geometry: three.js fixes the instance limit at first use
    g.setAttribute('aL', new THREE.InstancedBufferAttribute(F.lamps, 3)); g.instanceCount = F.lamps.length / 3; far.geometry.dispose(); far.geometry = g; }
  const t = app.time || 0; if (t - last < 1) return; last = t;
  const p = app.player || {}, fx = p.x ?? app.world.focus.x, fz = p.z ?? app.world.focus.z, data = app.world.hiData();
  const k = data.length + ':' + Math.round(fx / 15) + ',' + Math.round(fz / 15); if (k === key) return; key = k;
  const all = []; for (const d of data) { const l = d.lamps || []; for (let i = 0; i < l.length; i += 3) { const dd = Math.hypot(l[i] - fx, l[i + 2] - fz); if (dd < RANGE) all.push([dd, l[i], l[i + 1], l[i + 2]]); } }
  all.sort((a, b) => a[0] - b[0]); const n = Math.min(MAX, all.length, app.quality?.label?.includes('low') ? 60 : MAX);
  for (let i = 0; i < n; i++) { aL.array[i * 3] = all[i][1]; aL.array[i * 3 + 1] = all[i][2]; aL.array[i * 3 + 2] = all[i][3]; }
  aL.needsUpdate = true; posts.geometry.instanceCount = n; glows.geometry.instanceCount = n;
}
