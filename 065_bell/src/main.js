// 제야의 종 — 서른세 번. 칠 때마다 빛의 파문이 번지고, 어둠이 새벽으로 조금씩 밝아집니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uniformArray, vec2, vec3, vec4, float, uv, screenUV, positionLocal, normalLocal, normalWorld, mix, smoothstep, sin, cos, abs, exp, length, max, atan, fract, mx_noise_float, Loop, instancedBufferAttribute,
} from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createEnvironment, fitDistance, loadFont, mulberry, smooth, V } from './kit.js';
import { createBellSound } from './sound.js';

const TOTAL = 33;
const WAVES = 6;
const random = mulberry(65);
const renderer = await createRenderer();
renderer.toneMapping = THREE.NeutralToneMapping;
await loadFont();
const { scene, camera, u } = createStudio({ sky: '#0a0b10', glow: '#30323c', center: [0.5, 0.46], shade: [2.3, 0.9, 1.2], shadeAt: [0.1, 0] });
u.shade.value = 0.65;
const waves = uniformArray(Array.from({ length: WAVES }, () => new THREE.Vector4(99, 0, 0, 0)), 'vec4'); // 지난 시간, 세기
const heart = uniform(new THREE.Vector2(0.5, 0.5)); // 화면에서 종이 있는 자리
const ringing = uniform(0);

// 배경 위로 번지는 빛의 파문
const backdrop = scene.backgroundNode;
scene.backgroundNode = Fn(() => {
  const d = length(screenUV.sub(heart).mul(vec2(u.aspect, 1))).toVar();
  const sum = float(0).toVar();
  Loop(WAVES, ({ i }) => {
    const w = waves.element(i);
    const r = w.x.mul(0.3).add(0.12);
    const wide = w.x.mul(0.022).add(0.012);
    const crest = exp(d.sub(r).div(wide).pow(2).negate());
    const trail = exp(r.sub(d).max(0).mul(-7)).mul(smoothstep(r.add(0.01), r.sub(0.01), d)).mul(0.3);
    const fine = exp(d.sub(r.mul(0.82)).div(wide.mul(0.6)).pow(2).negate()).mul(0.4);
    sum.addAssign(crest.add(trail).add(fine).mul(w.y).mul(exp(w.x.mul(-0.8))));
  });
  return backdrop.add(vec3(1, 0.68, 0.4).mul(sum).mul(0.42)).add(vec3(1, 0.6, 0.32).mul(exp(d.mul(-4.2))).mul(ringing).mul(0.22));
})();

const hemi = new THREE.HemisphereLight('#c8d0e0', '#3a2c22', 0.9);
const key = new THREE.DirectionalLight('#ffe0ba', 2.2);
key.position.set(-4, 5, 4);
scene.add(hemi, key);
const environment = createEnvironment(renderer, '#15161c', [[2.6, 8, [-7, 3, 3], '#ffe2bc', 4.2], [1.4, 8, [7, 2, -1], '#8fa3c4', 2.6], [7, 1.4, [0, 8, 2], '#ffffff', 1.4], [12, 12, [0, -8, 0], '#4a3322', 0.5]]);

// ---- 종: 위는 둥글고 아래로 갈수록 살짝 오므라드는 항아리꼴 ----
const HB = 2.1; // 종의 키
const wallAt = new THREE.CatmullRomCurve3([[0.79, 0], [0.83, 0.14], [0.865, 0.45], [0.855, 0.85], [0.8, 1.3], [0.71, 1.7], [0.63, 1.92], [0.5, 2.05], [0.25, 2.1], [0.001, 2.1]].map(([x, y]) => V(x, y, 0)));
const profile = wallAt.getPoints(150).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
const radius = (y) => { let best = profile[0]; for (const p of profile) if (Math.abs(p.y - y) < Math.abs(best.y - y)) best = p; return best.x; };
const inner = [[0.7, 1.9], [0.76, 0.8], [0.72, 0.02], [0.79, 0]].map((p) => new THREE.Vector2(...p));

const bronze = new THREE.MeshStandardNodeMaterial({ metalness: 0.95, envMap: environment, side: THREE.DoubleSide });
/** 돋을새김 높이: 띠, 연꽃 무늬, 유곽 틀, 당좌 */
const relief = Fn(() => {
  const p = positionLocal;
  const y = p.y;
  const a = atan(p.x, p.z);
  const band = (at, w) => smoothstep(w, w * 0.65, abs(y.sub(at)));
  const wave = (n, at, w) => { // 띠 안의 꽃잎
    const k = abs(fract(a.mul(n / (Math.PI * 2))).sub(0.5)).mul(2);
    const q = y.sub(at).div(w);
    return smoothstep(0.12, 0.0, abs(length(vec2(k.mul(0.95), q.mul(0.75).add(0.45))).sub(0.82))).mul(smoothstep(1, 0.8, abs(q)));
  };
  const lower = band(0.17, 0.115).mul(0.5).add(wave(24, 0.17, 0.085).mul(0.5)).add(band(0.3, 0.013)).add(band(0.045, 0.013));
  const upper = band(1.79, 0.075).mul(0.5).add(wave(20, 1.79, 0.055).mul(0.5)).add(band(1.7, 0.012)).add(band(1.875, 0.012));
  // 네 방향의 네모 틀(유곽)
  const f = abs(fract(a.div(Math.PI / 2).add(0.5)).sub(0.5)).mul(Math.PI / 2).mul(0.76);
  const box = max(f.div(0.27), abs(y.sub(1.43)).div(0.215));
  const frame = smoothstep(1, 0.96, box).mul(smoothstep(0.8, 0.85, box));
  // 앞뒤 · 옆의 연꽃(당좌)
  const g = fract(a.div(Math.PI / 2)).sub(0.5).mul(Math.PI / 2).mul(0.86);
  const q = vec2(g, y.sub(0.68));
  const r = length(q);
  const t = atan(q.y, q.x);
  const petal = smoothstep(0.02, -0.01, r.sub(abs(cos(t.mul(4))).mul(0.06).add(0.125))).mul(smoothstep(0.055, 0.075, r)).mul(0.7);
  const lotus = petal.add(smoothstep(0.045, 0.035, r)).add(smoothstep(0.012, 0.006, abs(r.sub(0.22))));
  return lower.add(upper).add(frame).add(lotus).clamp(0, 1);
});
const raised = relief().toVar();
const patina = mx_noise_float(positionLocal.mul(vec3(4, 2.2, 4))).mul(0.5).add(mx_noise_float(positionLocal.mul(19)).mul(0.25)).add(0.4).clamp(0, 1);
bronze.positionNode = positionLocal.add(normalLocal.mul(raised.mul(0.012)));
bronze.colorNode = mix(mix(vec3(0.13, 0.135, 0.115), vec3(0.24, 0.17, 0.1), patina), vec3(0.72, 0.47, 0.22), raised.mul(0.78));
bronze.roughnessNode = mix(float(0.52), float(0.27), raised).add(patina.mul(0.1));
bronze.emissiveNode = vec3(1, 0.42, 0.12).mul(ringing).mul(raised.mul(0.5).add(0.03));
const bell = new THREE.Group();
const HANG = 3.05;
bell.position.y = HANG;
scene.add(bell);
const body = new THREE.Group();
body.position.y = -HB - 0.33;
bell.add(body);
body.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 160), bronze));
const plain = new THREE.MeshStandardMaterial({ color: '#3b3226', metalness: 0.9, roughness: 0.45, envMap: environment, side: THREE.DoubleSide });
body.add(new THREE.Mesh(new THREE.LatheGeometry(inner, 80), plain));
// 유곽 안의 아홉 꼭지 × 4
const knob = new THREE.SphereGeometry(0.034, 14, 10);
const gold = new THREE.MeshStandardMaterial({ color: '#b98146', metalness: 1, roughness: 0.3, envMap: environment });
const knobs = new THREE.InstancedMesh(knob, gold, 36);
const m4 = new THREE.Matrix4();
for (let s = 0, n = 0; s < 4; s++) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
  const y = 1.43 + j * 0.115;
  const a = (s * Math.PI) / 2 + i * 0.175;
  const r = radius(y) + 0.008;
  knobs.setMatrixAt(n++, m4.makeTranslation(Math.sin(a) * r, y, Math.cos(a) * r));
}
body.add(knobs);
// 고리(용뉴)와 소리 대롱(음통)
const hook = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.27, HB - 0.03, 0), V(-0.29, HB + 0.16, 0), V(-0.12, HB + 0.35, 0), V(0.1, HB + 0.33, 0), V(0.2, HB + 0.14, 0), V(0.17, HB - 0.03, 0)]), 50, 0.052, 14), plain);
const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.34, 24), plain);
pipe.position.set(0.32, HB + 0.13, 0);
body.add(hook, pipe);

// ---- 들보와 당목 ----
const timber = new THREE.MeshStandardMaterial({ color: '#2c1d15', roughness: 0.75 });
const beam = new THREE.Mesh(new THREE.BoxGeometry(9, 0.26, 0.34), timber);
beam.position.y = HANG + 0.17;
scene.add(beam);
const LOG = 2.05; // 줄 길이
const swing = new THREE.Group();
swing.position.set(2.35, HANG + 0.05, 0);
scene.add(swing);
const log = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 1.75, 28).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6d4a30', roughness: 0.7 }));
const rope = new THREE.MeshStandardMaterial({ color: '#a08a68', roughness: 0.95 });
const ropes = [-0.55, 0.55].map((x) => {
  const r = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, LOG, 8).translate(0, -LOG / 2, 0), rope);
  r.position.x = x - 0.62;
  swing.add(r);
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.018, 8, 28).rotateY(Math.PI / 2), rope);
  wrap.position.x = x;
  log.add(wrap);
  return r;
});
swing.add(log);

// ---- 울릴 때마다 흔들리는 먼지 ----
const COUNT = 900;
const dustSeed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from({ length: COUNT * 4 }, random), 4), 'vec4');
const mote = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
mote.positionNode = Fn(() => {
  const p = vec3(dustSeed.x.sub(0.5).mul(8), fract(dustSeed.y.add(u.time.mul(dustSeed.w.mul(0.006).add(0.004)))).mul(4.2), dustSeed.z.sub(0.5).mul(5));
  const out = p.sub(vec3(0, 1.7, 0));
  const d = length(out);
  const push = float(0).toVar();
  Loop(WAVES, ({ i }) => { const w = waves.element(i); push.addAssign(exp(d.sub(w.x.mul(1.45).add(0.6)).mul(3).pow(2).negate()).mul(w.y).mul(exp(w.x.mul(-0.5)))); });
  return p.add(out.div(d.add(0.01)).mul(push).mul(0.22));
})();
mote.scaleNode = dustSeed.w.mul(0.012).add(0.008);
mote.colorNode = vec4(vec3(1, 0.75, 0.5).mul(smoothstep(0.5, 0.1, length(uv().sub(0.5)))).mul(sin(u.time.mul(0.8).add(dustSeed.x.mul(30))).mul(0.2).add(0.35)).mul(ringing.mul(1.2).add(0.6)), 1);
const motes = new THREE.Sprite(mote);
motes.count = COUNT;
motes.frustumCulled = false;
scene.add(motes);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.35, radius: 0.65, threshold: 0.9, edge: 0.6, grain: 0.04 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  const far = fitDistance(camera, 3.4, 3.95);
  camera.position.set(0, 1.5, far);
  camera.lookAt(0, 1.62, 0);
  camera.updateMatrixWorld();
  const c = V(0, 1.6, 0).project(camera);
  heart.value.set(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
});

let count = 0;
let gap = 8;
let wait = 5;
let phase = -1; // 당목: -1 쉼, 0..1 당겼다 밀기
let recoil = 0;
let shudder = 0;
let slot = 0;
let sound = null;
const PULL = 1.15; // 당겼다 치기까지 걸리는 시간
const caption = $('caption');
const NUM = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'];
const TENS = ['', '열', '스물', '서른'];
const say = () => {
  caption.textContent = count === 0 ? '' : count >= TOTAL ? '새해 복 많이 받으세요' : TENS[Math.floor(count / 10)] + NUM[count % 10];
};
const swingLog = () => { if (phase < 0) phase = 0; };
function strike() {
  if (count >= TOTAL) count = 0;
  count++;
  waves.array[slot++ % WAVES].set(0, 1, 0, 0);
  ringing.value = 1;
  shudder = 1;
  recoil = 0;
  wait = 0;
  sound?.strike();
  say();
}
const pointer = createPointer({ up: swingLog });
slider('gap', (v) => { gap = v; });
$('sound').addEventListener('click', () => {
  if (sound) { sound.close(); sound = null; } else sound = createBellSound();
  $('sound').textContent = sound ? '소리 끄기' : '소리 켜기';
});
$('again').addEventListener('click', () => { count = 0; wait = gap - 1.5; say(); });
// 한밤 → 새벽
const SKY = [['#0a0b10', '#30323c'], ['#3b2730', '#d98a5c']].map((c) => c.map((v) => new THREE.Color(v)));
let dawn = 0;

startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  wait += dt;
  if (wait > (count >= TOTAL ? 24 : gap)) swingLog();
  for (const w of waves.array) w.x += dt;
  ringing.value *= Math.exp(-dt * 0.85);
  shudder *= Math.exp(-dt * 1.1);
  // 당목이 닿는 자리(각도 0에서 종 옆면에 닿음)
  let angle = 0.13 + Math.sin(t * 0.8) * 0.006;
  if (phase >= 0) {
    phase += dt / PULL;
    angle = phase < 0.62 ? 0.13 + 0.3 * smooth(phase, 0, 0.62) : 0.43 * (1 - ((phase - 0.62) / 0.38) ** 2);
    if (phase >= 1) { phase = -1; angle = 0; strike(); }
  } else if (count && recoil < 5) {
    recoil += dt;
    angle = 0.13 + (Math.sin(recoil * 2.2 - 0.9) * 0.17) * Math.exp(-recoil * 0.75);
    angle = Math.max(0.004, angle);
  }
  ropes.forEach((r) => { r.rotation.z = angle; });
  log.position.set(Math.sin(angle) * LOG - 0.62, -Math.cos(angle) * LOG, 0);
  bell.rotation.z = Math.sin(t * 2.4) * 0.006 * shudder - 0.008 * shudder;
  body.position.x = Math.sin(t * 95) * 0.0035 * shudder ** 2;
  dawn += (count / TOTAL - dawn) * (1 - Math.exp(-dt * 0.7));
  u.sky.value.copy(SKY[0][0]).lerp(SKY[1][0], dawn);
  u.glow.value.copy(SKY[0][1]).lerp(SKY[1][1], dawn ** 1.5);
  u.warm.value.setRGB(0.24, 0.12, 0.05).multiplyScalar(ringing.value);
  hemi.intensity = 0.9 + dawn * 1.2;
}, pointer);
window.__strike = (n) => { if (n !== undefined) count = n - 1; strike(); };
