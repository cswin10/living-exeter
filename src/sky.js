import * as THREE from 'three';
/** Direction TO the sun. az = degrees clockwise from north, el = degrees above horizon. World: +x east, +z south. */
export function sunDir(azDeg, elDeg) {
  const a = azDeg * Math.PI / 180, e = elDeg * Math.PI / 180;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, glow: { value: new THREE.Color() },
      cloud: { value: new THREE.Color() }, cloudShade: { value: new THREE.Color() },
      sun: { value: new THREE.Vector3(0, 1, 0) }, cover: { value: 0.4 }, soft: { value: 0.2 }, time: { value: 0 }, sunSize: { value: 0.9994 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = (projectionMatrix * p).xyww; }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 top, horizon, glow, cloud, cloudShade, sun; uniform float cover, soft, time, sunSize;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.1; a*=0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir); float y = max(d.y, 0.0);
        vec3 col = mix(horizon, top, pow(y, 0.55));
        float sd = max(dot(d, sun), 0.0);
        col += glow * (pow(sd, 6.0) * 0.45 + pow(sd, 60.0) * 0.5) * (1.0 - smoothstep(0.0, 0.8, y) * 0.6);
        col = mix(col, vec3(1.0, 0.97, 0.88), smoothstep(sunSize, sunSize + 0.0003, sd));
        if (d.y > 0.01) {
          vec2 uv = d.xz / (d.y + 0.12) * 1.1 + vec2(time * 0.01, 0.0);
          float c = fbm(uv), c2 = fbm(uv + sun.xz * 0.12);
          float m = smoothstep(1.0 - cover - soft, 1.0 - cover + soft, c + 0.22);
          vec3 cc = mix(cloud, cloudShade, smoothstep(-0.05, 0.25, c - c2) * 0.8 + 0.1);
          cc += glow * pow(sd, 4.0) * 0.25;
          col = mix(col, cc, m * smoothstep(0.01, 0.16, d.y));
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -1000;
  return mesh;
}
