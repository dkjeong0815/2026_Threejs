// 수은 — 여러 구의 거리를 부드럽게 이어 붙인 표면을 픽셀마다 찾아가 그립니다. 비치는 것은 코드로 만든 조명뿐입니다
import * as THREE from 'three/webgpu';
import { Fn, Loop, If, Break, uniform, uniformArray, uv, vec2, vec3, float, mix, smoothstep, length, normalize, reflect, max, min, abs, dot, atan, asin, exp, pow } from 'three/tsl';
import { createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';

const MAX = 14;
const EYE = 6;
const FOCAL = 2.6;
const renderer = await createRenderer({ antialias: false, maxPixelRatio: 1.25 });
renderer.setPixelRatio(1.5); // 픽셀마다 표면을 찾는 방식이라, 조금 크게 그려 줄여야 가장자리가 매끄러움
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const drops = Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 0.3)); // 위치, 반지름
const dropNodes = uniformArray(drops, 'vec4');
const u = { aspect: uniform(1), count: uniform(9, 'int'), sticky: uniform(0.45) };

const surface = Fn(([p]) => {
  const d = float(9).toVar();
  const k = u.sticky.mul(0.75).add(0.02);
  Loop({ start: 0, end: u.count, type: 'int' }, ({ i }) => {
    const s = dropNodes.element(i);
    const e = length(p.sub(s.xyz)).sub(s.w);
    const h = max(k.sub(abs(d.sub(e))), 0).div(k);
    d.assign(min(d, e).sub(h.mul(h).mul(h).mul(k).div(6)));
  });
  return d;
});
const soft = (x, half, edge) => float(1).sub(smoothstep(half - edge, half + edge, abs(x)));
/** 검은 방의 조명: 양옆의 긴 띠, 머리 위 판, 옅은 지평선 */
const studio = Fn(([d]) => {
  const side = atan(d.x, d.z);
  const up = asin(d.y.clamp(-0.999, 0.999));
  const col = mix(vec3(0.035, 0.036, 0.04), vec3(0.5, 0.515, 0.55), smoothstep(-0.55, 1.15, up)).toVar();
  col.addAssign(vec3(1, 0.97, 0.92).mul(soft(side.add(1.35), 0.24, 0.05)).mul(soft(up.sub(0.12), 0.75, 0.12)).mul(2.1));
  col.addAssign(vec3(0.86, 0.92, 1).mul(soft(side.sub(1.75), 0.12, 0.04)).mul(soft(up.sub(0.05), 0.8, 0.12)).mul(1.5));
  col.addAssign(vec3(1).mul(smoothstep(0.86, 1.02, up)).mul(1.35));
  col.addAssign(vec3(0.5, 0.52, 0.56).mul(soft(up.add(0.3), 0.025, 0.02)).mul(0.5));
  col.addAssign(vec3(0.9, 0.93, 1).mul(soft(side.sub(0.55), 0.1, 0.03)).mul(soft(up.sub(0.45), 0.1, 0.03)).mul(0.9));
  return col;
});

scene.add(fullscreen(Fn(() => {
  const p = uv().mul(2).sub(1).mul(vec2(u.aspect, 1)).toVar();
  const eye = vec3(0, 0, EYE);
  const ray = normalize(vec3(p, -FOCAL)).toVar();
  const t = float(3.2).toVar();
  const hit = float(0).toVar();
  const close = float(9).toVar();
  Loop(64, () => {
    const d = surface(eye.add(ray.mul(t))).toVar();
    close.assign(min(close, d));
    If(d.lessThan(0.0012), () => { hit.assign(1); Break(); });
    t.addAssign(d.mul(0.94));
    If(t.greaterThan(9), () => { Break(); });
  });
  const back = mix(vec3(0.15, 0.153, 0.163), vec3(0.012, 0.0125, 0.0145), smoothstep(0.05, 1.5, length(p.sub(vec2(0, 0.12)).mul(vec2(0.8, 1))))).toVar();
  back.mulAssign(smoothstep(-0.05, 0.4, close).mul(0.3).add(0.7)); // 방울 둘레의 옅은 그늘
  const q = eye.add(ray.mul(t)).toVar();
  const e = 0.0022;
  // 정사면체 네 점으로 기울기를 구함
  const n = vec3(0).toVar();
  for (const [x, y, z] of [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]]) n.addAssign(vec3(x, y, z).mul(surface(q.add(vec3(x, y, z).mul(e)))));
  n.assign(normalize(n));
  const r = reflect(ray, n).toVar();
  // 반사된 쪽에 다른 방울이 있으면 그만큼 어둡게 비침
  const block = min(min(surface(q.add(r.mul(0.18))).div(0.18), surface(q.add(r.mul(0.45))).div(0.45)), surface(q.add(r.mul(0.9))).div(0.9)).clamp(0, 1);
  const fresnel = pow(float(1).sub(max(dot(n, ray.negate()), 0)).clamp(0, 1), 5).mul(0.35).add(0.72);
  const metal = studio(r).mul(fresnel).mul(smoothstep(0, 0.75, block).mul(0.85).add(0.15));
  return mix(back, metal, hit);
})()));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.2, radius: 0.5, threshold: 0.95, edge: 0.55, grain: 0.04 });
onResize(renderer, (aspect) => { u.aspect.value = aspect; });

// ---- 방울의 움직임 ----
const bodies = drops.map((d, i) => {
  const r = 0.44 * (0.55 + ((i * 0.618) % 1) * 0.75);
  d.set(Math.cos(i * 2.4) * (0.5 + i * 0.09), Math.sin(i * 2.4) * (0.4 + i * 0.05), Math.sin(i * 1.7) * 0.4, r);
  return { v: new THREE.Vector3(), r, phase: i * 1.9 };
});
let count = 9;
let sticky = 0.45;
slider('count', (v) => { count = v; u.count.value = v; });
slider('sticky', (v) => { sticky = v; u.sticky.value = v; });
const at = new THREE.Vector3();
const place = (p) => at.set((p.x * u.aspect.value * EYE) / FOCAL, (p.y * EYE) / FOCAL, 0);
const pointer = createPointer({
  up: (p) => {
    if (p.moved > 0.02) return;
    place(p);
    for (let i = 0; i < count; i++) {
      const d = drops[i];
      const push = new THREE.Vector3(d.x, d.y, d.z).sub(at);
      const far = push.length();
      push.z += (Math.random() - 0.5) * 0.4;
      bodies[i].v.addScaledVector(push.normalize(), 6.5 / (0.6 + far));
    }
    calm = 1.1;
  },
});
let calm = 0; // 흩어진 직후에는 끌어당기지 않음
let time = 0;
const a = new THREE.Vector3();
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  calm = Math.max(0, calm - dt);
  const pull = pointer.inside && pointer.idle < 6;
  if (pull) place(pointer);
  else at.set(Math.sin(time * 0.31) * 0.5, Math.sin(time * 0.23) * 0.25, 0);
  const wide = Math.min(2.6, u.aspect.value * 1.75);
  for (let i = 0; i < count; i++) {
    const b = bodies[i];
    const d = drops[i];
    a.set(at.x - d.x, at.y - d.y, at.z - d.z * 1.4);
    const grip = (pull ? 2.6 : 1.05) * (1 - Math.min(1, calm)) * (0.6 + sticky);
    b.v.addScaledVector(a, grip * dt);
    // 저마다의 느린 헤엄
    b.v.x += Math.sin(time * 0.6 + b.phase) * 0.75 * dt;
    b.v.y += Math.cos(time * 0.47 + b.phase * 1.7) * 0.75 * dt;
    b.v.z += Math.sin(time * 0.53 + b.phase * 2.3) * 0.5 * dt;
    for (let j = 0; j < count; j++) {
      if (i === j) continue;
      const o = drops[j];
      a.set(d.x - o.x, d.y - o.y, d.z - o.z);
      const gap = Math.max(a.length(), 1e-3);
      const rest = (b.r + bodies[j].r) * 1.05;
      if (gap < rest) b.v.addScaledVector(a, ((rest - gap) / gap) * 9 * dt);
    }
    if (Math.abs(d.x) > wide) b.v.x -= Math.sign(d.x) * (Math.abs(d.x) - wide) * 8 * dt;
    if (Math.abs(d.y) > 1.6) b.v.y -= Math.sign(d.y) * (Math.abs(d.y) - 1.6) * 8 * dt;
    b.v.multiplyScalar(Math.exp(-dt * 1.7));
    d.x += b.v.x * dt;
    d.y += b.v.y * dt;
    d.z = THREE.MathUtils.clamp(d.z + b.v.z * dt, -1.1, 1.1);
  }
}, pointer);
