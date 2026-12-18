// Rain and snow: one draw call of instanced ink dashes in a box that follows the camera, slanted by the wind.
import * as THREE from 'three';
import { U } from '../engine/glsl.js';
let mesh, mat, MAX = 2400;
export function init(app) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  const off = new Float32Array(MAX * 4); for (let i = 0; i < off.length; i++) off[i] = Math.random();
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = 0;
  mat = new THREE.ShaderMaterial({ name: 'rain', transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, uWind: U.uWind, uInk: U.uInk, uNight: U.uNight, uBox: { value: new THREE.Vector3(20, 16, 20) }, uSnow: { value: 0 }, uAlpha: { value: 0.4 } },
    vertexShader: /* glsl */`
      attribute vec4 aOff; uniform float uTime, uSnow; uniform vec3 uWind, uBox; varying float vA;
      void main() {
        float fall = mix(9.5 + aOff.w * 3.0, 1.1 + aOff.w * 0.6, uSnow);
        vec3 vel = vec3(uWind.x * uWind.z * 7.0, -fall, uWind.y * uWind.z * 7.0);
        if (uSnow > 0.5) vel.xz += vec2(sin(uTime * 0.9 + aOff.w * 40.0), cos(uTime * 0.7 + aOff.x * 40.0)) * 0.5;
        vec3 p = mod(aOff.xyz * uBox + vel * uTime - cameraPosition, uBox) - uBox * 0.5 + cameraPosition;
        vec3 dir = normalize(vel), side = normalize(cross(dir, p - cameraPosition));
        float d = distance(p, cameraPosition), len = mix(0.32 + aOff.w * 0.3, 0.05, uSnow) * max(1.0, d * 0.05 * uSnow), wid = max(mix(0.02, 0.028, uSnow), d * 0.0014);
        p += side * position.x * wid - dir * position.y * len;
        vA = (1.0 - smoothstep(uBox.x * 0.32, uBox.x * 0.5, d)) * smoothstep(0.6, 2.0, d) * (0.55 + 0.45 * aOff.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uInk; uniform float uNight, uSnow, uAlpha; varying float vA;
      void main() { vec3 c = mix(mix(uInk * 1.7 + vec3(0.12, 0.16, 0.24), vec3(0.72, 0.78, 0.9), uNight * 0.7), vec3(0.98), uSnow); gl_FragColor = vec4(c, vA * uAlpha); }`,
  });
  mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 900; mesh.matrixAutoUpdate = false; mesh.name = 'rain';
  app.scene.add(mesh);
}
export function update(dt, app) {
  if (!mesh) return;
  const e = app.env, snow = e.snow > 0.05, amount = Math.max(e.rain, e.snow), tier = app.quality.label.includes('low') ? 0.3 : app.quality.label.includes('medium') ? 0.6 : 1;
  const city = (app.viewHeight || 0) > 60, s = city ? Math.min(40, 1 + (app.viewHeight - 60) / 12) : 1;
  mesh.geometry.instanceCount = amount < 0.03 ? 0 : Math.round(MAX * tier * (0.25 + 0.75 * amount));
  mesh.visible = mesh.geometry.instanceCount > 0;
  mat.uniforms.uSnow.value = snow ? 1 : 0; mat.uniforms.uBox.value.set(20 * s, 16 * s, 20 * s); mat.uniforms.uAlpha.value = (snow ? 0.85 : 0.72) * (city ? 0.7 : 1);
}
