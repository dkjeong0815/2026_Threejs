// 갈대밭 — 가는 띠 하나가 갈대 한 줄기. 뿌리는 고정하고 바람만큼 원호로 휘게 합니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, attribute, vec2, vec3, vec4, float, sin, cos, pow, abs, max, min, mix, smoothstep, texture, varying, positionGeometry, screenUV, exp, length, step,
  mx_noise_float, mx_fractal_noise_float,
} from 'three/tsl';
import { AREA } from './wind.js';

export const MAX_REEDS = 42000;
const PLUME = 0.7; // 이 높이부터 이삭

export function createField(windMap) {
  const u = { time: uniform(0), wind: uniform(1), aspect: uniform(1), moon: uniform(new THREE.Vector2(0.64, 0.36)) };

  const toMoon = Fn(() => length(screenUV.sub(u.moon).mul(vec2(u.aspect, 1))));
  const sky = Fn(() => {
    const y = screenUV.y;
    const base = mix(vec3(0.008, 0.012, 0.024), vec3(0.05, 0.062, 0.088), smoothstep(0.0, 0.7, y));
    const d = toMoon();
    const halo = exp(d.mul(-5)).mul(0.2).add(exp(d.mul(-16)).mul(0.22));
    const cloud = mx_fractal_noise_float(vec3(screenUV.x.mul(u.aspect).mul(1.5).add(u.time.mul(0.012)), y.mul(7), 1), 4).mul(0.5).add(0.5);
    return base.mul(cloud.mul(0.4).add(0.8)).add(vec3(0.8, 0.88, 1).mul(halo).mul(cloud.mul(0.6).add(0.6)));
  });
  const background = Fn(() => {
    const p = screenUV.sub(u.moon).mul(vec2(u.aspect, 1)).div(0.095).toVar();
    const disc = smoothstep(1.02, 0.97, length(p));
    const maria = smoothstep(-0.1, 0.5, mx_fractal_noise_float(vec3(p.mul(1.1), 4), 4)).mul(0.4);
    return mix(sky(), vec3(0.86, 0.84, 0.78).mul(float(1).sub(maria)), disc);
  })();

  const geometry = new THREE.InstancedBufferGeometry();
  const ribbon = new THREE.PlaneGeometry(2, 1, 1, 10).translate(0, 0.5, 0); // x: -1..1 폭, y: 0..1 높이
  geometry.index = ribbon.index;
  geometry.setAttribute('position', ribbon.attributes.position);
  const info = new Float32Array(MAX_REEDS * 4);
  for (let i = 0; i < MAX_REEDS; i++) {
    const z = -0.4 - Math.random() ** 1.25 * 34;
    info.set([(Math.random() * 2 - 1) * (2.2 + -z * 0.6), z, 1.35 + Math.random() ** 1.5 * 1.15, Math.random()], i * 4);
  }
  geometry.setAttribute('info', new THREE.InstancedBufferAttribute(info, 4));

  const a = attribute('info', 'vec4');
  const v = positionGeometry.y;
  const leaf = step(0.62, a.w); // 일부는 이삭 없는 잎
  const seed = a.w.mul(97);
  const ground = vec2(a.x, a.y);
  // 큰 바람결이 밭을 가로질러 지나감
  const gust = smoothstep(-0.25, 0.6, mx_noise_float(vec3(ground.x.mul(0.13).sub(u.time.mul(0.42)), ground.y.mul(0.2).add(u.time.mul(0.1)), u.time.mul(0.07))));
  const path = texture(windMap, vec2(a.x.div(AREA.x).mul(0.5).add(0.5), a.y.negate().div(AREA.z))).level(0).xy.mul(255).sub(128).div(127);
  const flutter = sin(u.time.mul(a.w.mul(2).add(2.4)).add(seed)).mul(gust.mul(0.09).add(0.025)).mul(u.wind.mul(0.7).add(0.3));
  const lean = vec2(gust.mul(0.72).add(0.06).mul(u.wind).add(flutter).add(sin(seed).mul(0.1)), sin(seed.mul(3)).mul(0.1).add(flutter.mul(0.5))).add(path.mul(1.25)).toVar();
  const theta = min(length(lean), 1.45).add(1e-3).toVar();
  const way = lean.div(max(length(lean), 1e-3));
  const h = a.z.mul(mix(float(1), float(0.8), leaf));
  const droop = theta.mul(v.mul(0.5).add(0.6)); // 끝으로 갈수록 더 휨
  const out = float(1).sub(cos(droop.mul(v))).div(droop).mul(h);
  const up = sin(droop.mul(v)).div(droop).mul(h);
  const s = v.sub(PLUME).div(1 - PLUME).clamp(0, 1);
  const plumeWidth = pow(sin(pow(s, 0.8).mul(Math.PI)).max(0), 0.7).mul(0.085);
  const width = mix(max(float(0.0065), plumeWidth), v.oneMinus().mul(0.019).add(0.001), leaf);
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
  material.positionNode = vec3(a.x.add(way.x.mul(out)).add(positionGeometry.x.mul(width)), up, a.y.add(way.y.mul(out)));

  const st = varying(vec2(positionGeometry.x, positionGeometry.y));
  const vSeed = varying(seed);
  const vLeaf = varying(leaf);
  const vBend = varying(theta);
  const depth = varying(a.y.negate());
  material.colorNode = Fn(() => {
    const plume = smoothstep(PLUME, PLUME + 0.03, st.y).mul(vLeaf.oneMinus()).toVar();
    // 이삭: 위로 비스듬히 뻗은 솜털 사이로 하늘이 비침
    const hair = mx_noise_float(vec2(abs(st.x).mul(2.4).sub(st.y.mul(30)), vSeed.add(st.x.mul(5)))).mul(0.5).add(0.5);
    const solid = mix(float(1), step(abs(st.x).mul(0.62).add(0.14), hair), plume);
    const moon = exp(toMoon().mul(-2.5));
    const silver = vec3(0.68, 0.74, 0.86).mul(moon.mul(moon).mul(1.25).add(0.035)).mul(hair.mul(0.6).add(0.5)).mul(vBend.mul(0.55).add(0.65));
    const stalk = vec3(0.035, 0.04, 0.05).mul(st.y).mul(moon.mul(2.2).add(0.2));
    const col = mix(stalk, silver, plume);
    const haze = smoothstep(5, 36, depth);
    return vec4(mix(col, sky().mul(0.7), haze.mul(0.8)), solid);
  })();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, background, u, setDensity(k) { geometry.instanceCount = Math.round(MAX_REEDS * k); } };
}
