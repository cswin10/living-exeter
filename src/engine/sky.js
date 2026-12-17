// Painted sky: wash gradient, soft-edged clouds, sun glow; at night a deep blue wash with a few stars and a moon disc.
import * as THREE from 'three';
import { U } from './glsl.js';

export function makeSky() {
  const C = () => ({ value: new THREE.Vector3() });
  const mat = new THREE.ShaderMaterial({
    name: 'sky', side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth,
    uniforms: { top: C(), horizon: C(), glow: C(), cloud: C(), cloudShade: C(), sun: { value: new THREE.Vector3(0, 1, 0) }, moon: { value: new THREE.Vector3(0.5, 0.6, 0.6).normalize() },
      cover: { value: 0.3 }, soft: { value: 0.14 }, drift: { value: new THREE.Vector2() }, night: U.uNight, uPx: U.uPx },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir; uniform vec3 top, horizon, glow, cloud, cloudShade, sun, moon; uniform float cover, soft, night, uPx; uniform vec2 drift;
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.1; a*=0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir); float y = max(d.y, 0.0);
        vec3 col = mix(horizon, top, pow(y, 0.55));
        float sd = max(dot(d, sun), 0.0), up = smoothstep(-0.12, 0.02, sun.y);
        col += glow * (pow(sd, 6.0) * 0.4 + pow(sd, 60.0) * 0.45) * (1.0 - smoothstep(0.0, 0.8, y) * 0.6) * up * (1.0 - night * 0.7);
        col = mix(col, vec3(1.0, 0.97, 0.88), smoothstep(0.9994, 0.9997, sd) * smoothstep(-0.02, 0.01, sun.y));
        if (night > 0.01 && d.y > 0.0) {
          vec2 sp = d.xz / (d.y + 0.35) * 90.0; vec2 id = floor(sp); float r = h(id);
          float star = step(0.988, r) * smoothstep(0.35, 0.0, length(fract(sp) - 0.5 - (vec2(h(id + 3.1), h(id + 7.7)) - 0.5) * 0.5));
          col += vec3(0.95, 0.95, 0.85) * star * night * (0.4 + 0.6 * h(id + 1.3)) * smoothstep(0.02, 0.25, d.y);
          float md = dot(d, moon); col = mix(col, vec3(0.96, 0.95, 0.86), smoothstep(0.99955, 0.9997, md) * night);
          col += vec3(0.25, 0.3, 0.42) * pow(max(md, 0.0), 40.0) * night * 0.5;
        }
        if (d.y > 0.01) {
          vec2 uv = d.xz / (d.y + 0.12) * 1.1 + drift;
          float c = fbm(uv), c2 = fbm(uv + sun.xz * 0.12);
          float m = smoothstep(1.0 - cover - soft, 1.0 - cover + soft, c + 0.22);
          vec3 cc = mix(cloud, cloudShade, smoothstep(-0.05, 0.25, c - c2) * 0.8 + 0.1);
          cc += glow * pow(sd, 4.0) * 0.22 * up * (1.0 - night);
          m *= 1.0 - 0.25 * smoothstep(0.3, 0.7, n(uv * 9.0));          // dry-brush edge
          col = mix(col, cc, m * smoothstep(0.01, 0.16, d.y));
        }
        vec2 f = gl_FragCoord.xy / uPx;                                  // paper grain (same recipe as glsl.js paper())
        col *= (0.95 + 0.028 * h(floor(f)) + 0.03 * n(f * vec2(0.22, 0.31)) + 0.03 * n(f * 0.012)) * vec3(1.0, 0.993, 0.972);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 1000; mesh.matrixAutoUpdate = false; mesh.name = 'sky';   // drawn last: only fills pixels nothing else covered
  return mesh;
}
