import * as THREE from 'three/webgpu';
import { Fn, uniform, uv, vec2, vec3, vec4, float, mix, smoothstep, exp, length, abs, sin, attribute, positionGeometry, mx_noise_float, step } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { Bolt } from './bolt.js';
import { createThunder } from './thunder.js';

// 눈이 부담스럽지 않도록: 번쩍임은 부드럽게 켜지고, 아무리 눌러도 1초에 두 번을 넘지 않음
const REST = 0.55;
const SEA = -0.6;
const BOLTS = 3;
const renderer = await createRenderer({ maxPixelRatio: 1.5 });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const u = { aspect: uniform(1), time: uniform(0), flash: uniform(0), at: uniform(new THREE.Vector2(0, 0.6)), land: uniform(new THREE.Vector2(0, SEA)) };

const cloud = Fn(([p]) => {
  const t = u.time.mul(0.018);
  const q = vec3(p.x.mul(0.85).add(t), p.y.mul(1.7), t.mul(1.4)).toVar();
  const warp = mx_noise_float(q.mul(1.3).add(5)).mul(0.5);
  q.addAssign(vec3(warp, warp.mul(0.6), 0));
  return mx_noise_float(q.mul(1.1)).mul(0.55).add(mx_noise_float(q.mul(2.5)).mul(0.28)).add(mx_noise_float(q.mul(5.6)).mul(0.14)).add(mx_noise_float(q.mul(12)).mul(0.065)).add(0.5);
});
const sky = Fn(([p]) => {
  const c = cloud(p).toVar();
  const lit = c.sub(cloud(p.add(vec2(0.05, 0.09)))).mul(2.2).clamp(-0.5, 0.8); // 윗면이 살짝 밝은 결
  const low = smoothstep(-0.6, 0.9, p.y);
  const base = mix(vec3(0.05, 0.056, 0.07), vec3(0.012, 0.0135, 0.018), low).mul(c.mul(0.9).add(0.35)).mul(lit.mul(0.7).add(1));
  // 구름 속에서 번지는 빛: 번개가 나온 곳에서 멀수록 약함
  const d = length(p.sub(u.at).mul(vec2(0.75, 1)));
  const inner = exp(d.mul(-2.1)).mul(c.mul(c).mul(1.7).add(0.1)).mul(lit.mul(0.9).add(1));
  return base.add(vec3(0.5, 0.56, 0.78).mul(inner).mul(u.flash).mul(0.62)).add(vec3(0.16, 0.18, 0.25).mul(c).mul(u.flash).mul(0.12));
});
scene.add(fullscreen(Fn(() => {
  const p = uv().mul(2).sub(1).mul(vec2(u.aspect, 1)).toVar();
  const deep = float(SEA).sub(p.y).max(0).toVar();
  // 바다: 하늘을 뒤집어 물결만큼 흔들어 비춤
  const wave = mx_noise_float(vec3(p.x.mul(5), deep.mul(46).div(deep.mul(1.6).add(0.25)), u.time.mul(0.5))).toVar();
  const seen = vec2(p.x.add(wave.mul(deep).mul(0.35)), mix(p.y, float(SEA).add(deep.mul(2.2)).add(wave.mul(0.1)), step(p.y, SEA)));
  const water = step(p.y, SEA);
  const above = sky(seen);
  const glint = exp(abs(p.x.sub(u.land.x)).mul(-3.2)).mul(exp(deep.mul(-2.4))).mul(wave.mul(0.8).add(0.55).max(0)).mul(u.flash);
  const sea = above.mul(0.5).mul(wave.mul(0.22).add(0.95)).add(vec3(0.5, 0.56, 0.75).mul(glint).mul(0.4));
  const haze = exp(abs(p.y.sub(SEA)).mul(-16)).mul(0.03);
  return mix(above, sea, water).add(vec3(0.5, 0.56, 0.7).mul(haze).mul(u.flash.mul(1.4).add(0.5)));
})()));

// ---- 번개 줄기와 물에 비친 모습 ----
const bolts = Array.from({ length: BOLTS }, () => {
  const bolt = new Bolt();
  const head = uniform(0);
  const power = uniform(0);
  const make = (mirror) => {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const info = attribute('info', 'vec3');
    if (mirror) {
      const y = float(SEA * 2).sub(positionGeometry.y);
      const drop = float(SEA).sub(y);
      material.positionNode = vec3(positionGeometry.x.add(sin(y.mul(70).add(u.time.mul(5))).mul(drop.mul(0.05).add(0.004))), float(SEA).sub(drop.mul(0.55)), 0);
    }
    material.colorNode = Fn(() => {
      const s = info.x;
      const core = exp(s.mul(s).mul(-90)).mul(1.9);
      const halo = exp(abs(s).mul(-5)).sub(0.0067).max(0).mul(0.2);
      const seen = step(info.y, head);
      const col = vec3(0.95, 0.96, 1).mul(core).add(vec3(0.45, 0.53, 0.95).mul(halo));
      return vec4(col.mul(info.z.mul(0.85).add(0.15)).mul(seen).mul(power).mul(mirror ? 0.2 : 1), 1);
    })();
    const mesh = new THREE.Mesh(bolt.geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  };
  return { bolt, head, power, age: 9, meshes: [make(false), make(true)] };
});
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.4, radius: 0.7, threshold: 0.7, edge: 0.45, grain: 0.05 });
onResize(renderer, (aspect) => {
  u.aspect.value = aspect;
  camera.left = -aspect;
  camera.right = aspect;
  camera.updateProjectionMatrix();
});

let next = 0;
let since = 9;
let due = 1.2;
let thunder = null;
function strike(x, y = SEA) {
  if (since < REST) return;
  since = 0;
  const b = bolts[next];
  next = (next + 1) % BOLTS;
  const top = x + (Math.random() - 0.5) * 0.9;
  b.bolt.strike(top, 1.08, x, y);
  b.age = 0;
  u.at.value.set(top * 0.7 + x * 0.3, 0.62);
  u.land.value.set(x, y);
  thunder?.roll(Math.random() * 0.8);
}
let rate = 0.4;
slider('rate', (v) => { rate = v; });
$('sound').addEventListener('click', () => {
  if (thunder) {
    thunder.close();
    thunder = null;
  } else thunder = createThunder();
  $('sound').textContent = thunder ? '소리 끄기' : '소리 켜기';
});
const pointer = createPointer({ up: (p) => strike(p.x * u.aspect.value, Math.max(SEA, Math.min(0.5, p.y))) });

startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  since += dt;
  if (rate > 0) due -= dt;
  if (due < 0) {
    strike((Math.random() * 1.5 - 0.75) * u.aspect.value);
    due = (13 - rate * 10) * (0.55 + Math.random() * 0.9);
  }
  let light = 0;
  for (const b of bolts) {
    b.age += dt;
    const t = b.age;
    b.head.value = Math.min(1.01, t / 0.13); // 길이 먼저 내려오고
    const main = t < 0.13 ? 0.28 : Math.min(1, (t - 0.13) / 0.05) * Math.exp(-Math.max(0, t - 0.2) * 4.2);
    const again = t > 0.42 ? 0.3 * Math.min(1, (t - 0.42) / 0.08) * Math.exp(-(t - 0.42) * 4) : 0; // 약하게 한 번 더
    b.power.value = t < 2.6 ? main + again : 0;
    for (const m of b.meshes) m.visible = t < 2.6;
    light = Math.max(light, b.power.value);
  }
  u.flash.value += (light - u.flash.value) * (1 - Math.exp(-dt * 16));
}, pointer);
window.__strike = (x) => { since = 9; strike(x); };
