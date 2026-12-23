// 카운트다운 — 이 컴퓨터의 시계로 2027년 1월 1일 0시까지 남은 시간을 셉니다
import * as THREE from 'three/webgpu';
import { Fn, uniform, uniformArray, vec3, vec4, float, uv, instancedDynamicBufferAttribute, instancedBufferAttribute, mix, smoothstep, sin, exp, length, int } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, fitDistance, loadFont, mulberry } from './kit.js';
import { Digits, COUNT } from './digits.js';

const MIDNIGHT = new Date(2027, 0, 1).getTime();
const SHELLS = 12;
const EMBERS = 850;
const random = mulberry(66);
const renderer = await createRenderer();
await loadFont();
const { scene, camera, u } = createStudio({ sky: '#090a11', glow: '#4a2d2a', center: [0.5, 0.78], spread: 0.95, floor: false });
const heat = uniform(0);

// ---- 숫자 ----
const digits = new Digits(random);
const dotAttr = new THREE.InstancedBufferAttribute(digits.out, 4);
const dot = instancedDynamicBufferAttribute(dotAttr, 'vec4');
const grain = instancedBufferAttribute(new THREE.InstancedBufferAttribute(digits.seed, 1), 'float');
const ink = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
ink.positionNode = dot.xyz;
ink.scaleNode = grain.mul(0.014).add(0.015);
ink.colorNode = Fn(() => {
  const calm = mix(vec3(1, 0.86, 0.72), vec3(1, 0.62, 0.36), smoothstep(0.9, -0.9, dot.y)); // 위는 흰빛, 아래는 노을빛
  const hot = vec3(1.6, 0.62, 0.22);
  const blink = sin(u.time.mul(grain.mul(2).add(1)).add(grain.mul(90))).mul(0.18).add(0.72);
  return vec4(mix(calm, hot, dot.w).mul(blink).mul(heat.mul(0.4).add(0.62)).mul(smoothstep(0.5, 0.15, length(uv().sub(0.5)))), 1);
})();
const dots = new THREE.Sprite(ink);
dots.count = COUNT;
dots.frustumCulled = false;
scene.add(dots);

// ---- 불꽃: 터진 자리와 지난 시간만으로 모든 불티의 자리를 계산 ----
const shells = uniformArray(Array.from({ length: SHELLS }, () => new THREE.Vector4(0, 0, -4, 99)), 'vec4'); // 자리, 지난 시간
const paints = uniformArray(Array.from({ length: SHELLS }, () => new THREE.Vector4(1, 1, 1, 1)), 'vec4'); // 색, 크기
const total = SHELLS * EMBERS;
const rays = new Float32Array(total * 4);
const own = new Float32Array(total * 2);
for (let i = 0; i < total; i++) {
  const z = random() * 2 - 1;
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  rays.set([Math.cos(a) * r, Math.sin(a) * r, z, 0.86 + random() ** 3 * 0.2 - (random() < 0.25 ? 0.45 : 0)], i * 4);
  own.set([Math.floor(i / EMBERS), random()], i * 2);
}
const ray = instancedBufferAttribute(new THREE.InstancedBufferAttribute(rays, 4), 'vec4');
const shell = instancedBufferAttribute(new THREE.InstancedBufferAttribute(own, 2), 'vec2');
const which = int(shell.x.add(0.5));
const age = shells.element(which).w.toVarying();
const fire = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
fire.positionNode = Fn(() => {
  const s = shells.element(which);
  const c = paints.element(which);
  const reach = s.w.mul(-1.9).exp().oneMinus().mul(ray.w).mul(c.w);
  const fall = s.w.mul(s.w).mul(0.17).add(s.w.mul(0.05));
  return s.xyz.add(ray.xyz.mul(reach)).sub(vec3(0, fall, 0));
})();
const life = age.div(shell.y.mul(0.9).add(1.9));
fire.scaleNode = float(0.055).mul(smoothstep(1, 0.4, life)).mul(smoothstep(0, 0.02, age));
fire.colorNode = Fn(() => {
  const c = paints.element(which).xyz.toVarying();
  const r = length(uv().sub(0.5)).mul(2);
  const flicker = sin(age.mul(38).add(shell.y.mul(300))).mul(0.45).mul(smoothstep(0.35, 0.8, life)).add(1);
  const white = exp(age.mul(-4)).mul(1.6);
  return vec4(c.add(white).mul(exp(r.mul(r).mul(-7))).mul(smoothstep(1, 0.35, life)).mul(flicker).mul(smoothstep(0, 0.3, age).mul(0.92).add(0.08)).mul(1.5), 1);
})();
const embers = new THREE.Sprite(fire);
embers.count = total;
embers.frustumCulled = false;
scene.add(embers);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.5, radius: 0.7, threshold: 0.75, edge: 0.55, grain: 0.04 });

let half = 4;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  const far = fitDistance(camera, 7.2, 4.6);
  camera.position.set(0, 0, far);
  camera.lookAt(0, -0.12, 0);
  camera.updateMatrixWorld();
  half = Math.tan((camera.fov * Math.PI) / 360) * (far + 3) * aspect;
});

const PAINT = [[1, 0.62, 0.28], [1, 0.34, 0.16], [1, 0.86, 0.66], [0.95, 0.24, 0.2]];
let spark = 1;
let slot = 0;
function burst(x = (Math.random() - 0.5) * half * 1.5, y = 0.7 + Math.random() * 1.5, size = 1.5 + Math.random() * 1.1) {
  const i = slot++ % SHELLS;
  shells.array[i].set(x, y, -3 - Math.random() * 1.5, 0);
  const c = PAINT[Math.floor(Math.random() * PAINT.length)];
  paints.array[i].set(c[0], c[1], c[2], size * spark);
  heat.value = Math.min(1, heat.value + 0.4);
}

// ---- 시계 ----
let mode = 'clock'; // clock 실제 시각 · preview 다섯부터 세기 · year 2027
let end = 0; // 미리 보기의 0시
let since = 0;
let nextBurst = 0;
const caption = $('caption');
const two = (n) => String(n).padStart(2, '0');
const say = (text) => { if (caption.textContent !== text) caption.textContent = text; };
function newYear() {
  mode = 'year';
  since = 0;
  nextBurst = 0;
  digits.word('2027', 7);
  say('새해 복 많이 받으세요');
}
function preview() {
  if (mode === 'preview') return;
  mode = 'preview';
  end = 5.99;
}
const pointer = createPointer({
  up: (p) => { if (mode === 'year') burst(p.x * half, p.y * (half / camera.aspect), 2); else preview(); },
});
$('preview').addEventListener('click', preview);
slider('spark', (v) => { spark = v; });

startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const left = MIDNIGHT - Date.now();
  if (mode === 'year') {
    since += dt;
    if (since > nextBurst && (since < 13 || left <= 0)) {
      burst();
      nextBurst = since + (since < 13 ? 0.35 + Math.random() * 0.55 : 2.5 + Math.random() * 3);
    }
    if (since > 17 && left > 0) { mode = 'clock'; digits.text = ''; }
  } else {
    let sec = Math.max(0, Math.ceil(left / 1000));
    if (mode === 'preview') {
      end -= dt;
      sec = Math.max(0, Math.floor(end));
      say('자정 미리 보기');
    } else {
      const days = Math.floor(sec / 86400);
      say(days ? `2027년까지 ${days}일` : '2027년까지');
    }
    const text = `${two(Math.floor((sec % 86400) / 3600))}:${two(Math.floor((sec % 3600) / 60))}:${two(sec % 60)}`;
    if (text !== digits.text) { digits.time(text); heat.value = Math.min(1, heat.value + (sec < 11 ? 0.35 : 0.05)); }
    if ((mode === 'preview' && end <= 0) || (mode === 'clock' && sec === 0)) newYear();
  }
  heat.value *= Math.exp(-dt * 1.3);
  for (const s of shells.array) s.w += dt;
  digits.step(dt, u.time.value);
  dotAttr.needsUpdate = true;
  u.glow.value.setRGB(0.07 + heat.value * 0.09, 0.026 + heat.value * 0.03, 0.023 + heat.value * 0.014);
  const lean = pointer.inside ? pointer.x * 0.06 : 0;
  dots.rotation.y += (lean + Math.sin(u.time.value * 0.2) * 0.05 - dots.rotation.y) * (1 - Math.exp(-dt * 3));
}, pointer);
window.__year = newYear;
