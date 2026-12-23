// 종이 마을 — 시간 s(0 한낮 · 1 깊은 밤) 하나로 해가 지고 창마다 불이 켜집니다
// 빛은 갈래(하늘 · 해 · 달 · 집마다의 등불)별로 미리 계산해 두고, 여기서는 세기와 색만 섞습니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uniformArray, vec2, vec3, vec4, float, uv, attribute, texture, positionWorld, positionGeometry, instancedBufferAttribute, screenUV, mix, smoothstep, sin, cos, dot, length, normalize, cross, dFdx, dFdy, fract, step, pass, saturation, mx_noise_float,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { createTimeline, mulberry, smooth } from './time.js';
import { LIGHTS, loadModel, loadLights, paperTexture } from './load.js';

const random = mulberry(57);
const renderer = await createRenderer();
renderer.toneMapping = THREE.AgXToneMapping;
const [{ geometry, boxes, tips }, { maps, scales }] = await Promise.all([loadModel(), loadLights(renderer)]);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(25, 1, 1, 160);
const u = {
  time: uniform(0),
  light: uniformArray(LIGHTS.map(() => new THREE.Vector3()), 'vec3'), // 갈래마다의 색 × 세기
  star: uniform(0),
  moon: uniform(0),
  snow: uniform(0.5),
  flake: uniform(new THREE.Vector3()),
  focus: uniform(20),
  bloom: uniform(0.3),
};
const MOON = vec3(-5.3, 6.35, -11.4);

// ---- 종이 ----
const fibre = paperTexture(random);
const paper = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
paper.colorNode = Fn(() => {
  const sum = vec3(0).toVar();
  const w = positionWorld;
  const shade = smoothstep(2.6, 1.9, w.x.add(8.9).abs()).mul(smoothstep(1.1, 0.7, w.y.sub(5.75).abs())).mul(smoothstep(-11.6, -11.7, w.z)).mul(step(-12.2, w.z));
  const hung = step(w.z.add(11.47).abs(), 0.06).mul(step(5.6, w.y)); // 매단 구름
  maps.forEach((map, i) => {
    let v = texture(map, uv()).r;
    if (LIGHTS[i] === 'sun') v = mix(v, v.max(0.678), shade); // 구름이 산에 떨군 그림자는 지움
    const k = i > 2 ? float(1).sub(hung.mul(0.85)) : float(1);
    sum.addAssign(u.light.element(i).mul(v.mul(v).mul(scales[i]).mul(k)));
  });
  // 종이 결: 섬유의 높낮이를 비스듬한 빛으로 드러냄
  const g = attribute('grain', 'vec2').mul(0.72);
  const h = texture(fibre, g).r;
  const rise = h.sub(texture(fibre, g.add(vec2(0.0016, 0.0022))).r);
  const pulp = texture(fibre, g.mul(0.13)).r.sub(0.5);
  sum.mulAssign(rise.mul(0.95).add(h.sub(0.5).mul(0.16)).add(pulp.mul(0.22)).add(1));
  const piece = attribute('piece', 'float');
  // 별과 달은 스스로 빛남
  const n = normalize(cross(dFdx(positionWorld), dFdy(positionWorld)));
  const facet = dot(n, normalize(vec3(-0.5, 0.6, 0.62))).abs().mul(0.75).add(0.4);
  sum.addAssign(vec3(1, 0.6, 0.24).mul(u.star.mul(facet).mul(3.2)).mul(step(piece.sub(10).abs(), 0.5)));
  const d = length(positionWorld.xy.sub(MOON.xy));
  const mare = mx_noise_float(positionWorld.xy.mul(1.5).add(3)).mul(0.13).add(mx_noise_float(positionWorld.xy.mul(4)).mul(0.05)).add(1);
  sum.addAssign(vec3(1, 0.9, 0.74).mul(u.moon.mul(mare)).mul(1.25).mul(step(piece.sub(11).abs(), 0.5)));
  // 달 뒤의 종이에 번지는 달빛
  const behind = smoothstep(-11.45, -12.5, positionWorld.z);
  sum.addAssign(vec3(0.3, 0.36, 0.5).mul(u.moon).mul(d.mul(-0.52).exp()).mul(behind).mul(0.42));
  return sum;
})();
const village = new THREE.Mesh(geometry, paper);
village.frustumCulled = false;
scene.add(village);

// ---- 큰 나무 끝의 꼬마전구 ----
const bulb = new Float32Array(tips.length * 4);
tips.forEach((t, i) => bulb.set([...t, random()], i * 4));
const at = instancedBufferAttribute(new THREE.InstancedBufferAttribute(bulb, 4), 'vec4');
const beads = new THREE.SpriteNodeMaterial();
const twinkle = sin(u.time.mul(at.w.mul(1.6).add(0.7)).add(at.w.mul(60))).mul(0.35).add(0.75);
beads.positionNode = at.xyz;
beads.scaleNode = mix(float(0.05), float(0.034), smoothstep(1.5, 4, at.y));
beads.colorNode = Fn(() => {
  const r = length(uv().sub(0.5));
  r.greaterThan(0.5).discard();
  const lit = smoothstep(at.w.mul(0.6), at.w.mul(0.6).add(0.4), u.star).mul(twinkle);
  const glass = u.flake.mul(smoothstep(0.55, 0.1, length(uv().sub(vec2(0.38, 0.66)))).mul(0.8).add(0.35));
  return glass.add(vec3(1, 0.62, 0.27).mul(lit.mul(6)));
})();
const lamps = new THREE.Sprite(beads);
lamps.count = tips.length;
lamps.frustumCulled = false;
scene.add(lamps);

// ---- 펀치로 오려 낸 동그란 종이 눈 ----
const FLAKES = 420;
const seeds = new Float32Array(FLAKES * 4).map(() => random());
const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4), 'vec4');
const punch = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
const spin = u.time.mul(seed.w.mul(1.1).add(0.5)).add(seed.x.mul(40));
const tumble = Fn(([p]) => {
  const a = spin;
  const b = spin.mul(0.61).add(2);
  const q = vec3(p.x, p.y.mul(cos(a)), p.y.mul(sin(a)));
  return vec3(q.x.mul(cos(b)).add(q.z.mul(sin(b))), q.y, q.z.mul(cos(b)).sub(q.x.mul(sin(b))));
});
punch.positionNode = Fn(() => {
  const fall = fract(seed.y.sub(u.time.mul(seed.w.mul(0.014).add(0.022))));
  const x = seed.x.sub(0.5).mul(23).add(sin(u.time.mul(0.33).add(seed.w.mul(30))).mul(0.42));
  const z = seed.z.mul(15).sub(9);
  const size = seed.w.mul(0.022).add(0.026).mul(step(seed.w, u.snow)).mul(smoothstep(0, 0.03, fall));
  return vec3(x, fall.mul(9.5).add(0.05), z).add(tumble(positionGeometry).mul(size));
})();
punch.colorNode = u.flake.mul(tumble(vec3(0, 0, 1)).y.abs().mul(0.45).add(0.65));
const flakes = new THREE.Mesh(new THREE.CircleGeometry(1, 14), punch);
flakes.count = FLAKES;
flakes.frustumCulled = false;
scene.add(flakes);

// ---- 카메라의 얕은 초점과 빛 번짐 ----
const beauty = pass(scene, camera);
const soft = dof(beauty.getTextureNode(), beauty.getViewZNode(), u.focus, float(12), float(1.5));
const glow = bloom(soft, 0.34, 0.75, 1.0);
glow.strength = u.bloom;
const vignette = smoothstep(1.15, 0.25, length(screenUV.sub(vec2(0.5, 0.52)).mul(vec2(1.2, 1))));
const pipeline = new THREE.RenderPipeline(renderer);
const graded = saturation(soft.rgb.add(glow.rgb), 1.32).max(0);
pipeline.outputNode = film(vec4(graded.pow(vec3(1.12)).mul(mix(float(0.62), float(1), vignette)), 1), float(0.028));

// ---- 하루의 빛 ----
const KEYS = [ // 시각, 하늘빛, 햇빛, 달빛
  [0.0, [0.31, 0.38, 0.48], [1.3, 1.15, 0.95], [0, 0, 0]],
  [0.22, [0.29, 0.345, 0.47], [1.62, 1.2, 0.76], [0, 0, 0]],
  [0.4, [0.16, 0.215, 0.37], [1.5, 0.72, 0.31], [0, 0, 0]],
  [0.54, [0.075, 0.125, 0.25], [0.2, 0.095, 0.065], [0.02, 0.03, 0.06]],
  [0.7, [0.028, 0.043, 0.09], [0, 0, 0], [0.055, 0.085, 0.17]],
  [1.0, [0.013, 0.022, 0.05], [0, 0, 0], [0.075, 0.115, 0.21]],
];
const mixKey = (s, c, out) => {
  let i = 0;
  while (i < KEYS.length - 2 && s > KEYS[i + 1][0]) i++;
  const k = smooth(s, KEYS[i][0], KEYS[i + 1][0]);
  return out.set(...KEYS[i][c].map((v, j) => v + (KEYS[i + 1][c][j] - v) * k));
};
const WARM = { church: [1, 0.52, 0.19], tree: [1, 0.48, 0.14] };
const lamp = LIGHTS.slice(3).map((name) => ({
  name,
  // 집은 하나씩, 그다음 교회, 마지막에 광장의 나무
  when: name === 'tree' ? 0.86 : name === 'church' ? 0.76 : 0.43 + [3, 0, 5, 1, 6, 4, 2][Number(name.at(-1)) - 1] * 0.042,
  tint: WARM[name] ?? [1, 0.45 + random() * 0.06, 0.12 + random() * 0.05],
  gain: name === 'tree' ? 0.62 : name === 'church' ? 0.86 : 0.84,
  flip: false,
  value: 0,
}));

// ---- 조작 ----
const ray = new THREE.Raycaster();
const hit = new THREE.Vector3();
const pick = () => {
  ray.setFromCamera(pointer, camera);
  return boxes.map((b) => ({ ...b, d: ray.ray.intersectBox(b.box, hit) ? hit.distanceTo(camera.position) : Infinity })).sort((a, b) => a.d - b.d).find((b) => b.d < Infinity);
};
let time;
let allOff = false;
const pointer = createPointer({
  wheel: (dy) => time.scroll(dy),
  move: () => { $('canvas').style.cursor = pick() ? 'pointer' : 'ns-resize'; },
  up: (p) => {
    if (p.moved > 0.03) return;
    const b = pick();
    const l = lamp.find((v) => v.name === b?.name);
    if (l) l.flip = !l.flip;
  },
});
time = createTimeline({ max: 1, seconds: 34, rest: 18, pointer, wheel: 0.0008 });
slider('snow', (v) => { u.snow.value = v; });
$('lights').addEventListener('click', () => {
  allOff = !allOff;
  lamp.forEach((l) => { l.flip = false; });
  $('lights').textContent = allOff ? '불 다시 켜기' : '불 모두 끄기';
  pointer.idle = 0;
});

let far = 20;
let tall = 0;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  // 좁은 화면에서는 광장의 나무와 교회가 화면을 채우게
  far = Math.max(20.5, 20.5 * (0.92 / aspect));
  tall = smooth(1.2 - aspect, 0, 0.7);
});
const eye = { x: 0, y: 0 };
const sky = new THREE.Vector3();
const sun = new THREE.Vector3();
const moon = new THREE.Vector3();
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  const s = time.step(dt);
  u.light.array[0].copy(mixKey(s, 1, sky));
  u.light.array[1].copy(mixKey(s, 2, sun));
  u.light.array[2].copy(mixKey(s, 3, moon));
  lamp.forEach((l, i) => {
    const on = (s > l.when && !allOff) !== l.flip ? 1 : 0;
    l.value += (on - l.value) * (1 - Math.exp(-dt * (on ? 1.7 : 4)));
    const breath = 1 + 0.035 * Math.sin(t * 2.3 + i * 2.1) + 0.02 * Math.sin(t * 5.7 + i);
    u.light.array[i + 3].set(...l.tint).multiplyScalar(l.value * l.gain * breath);
    if (l.name === 'tree') u.star.value = l.value;
  });
  u.moon.value = smooth(s, 0.5, 0.8);
  u.bloom.value = 0.05 + 0.29 * smooth(s, 0.3, 0.6);
  u.flake.value.copy(sky).multiplyScalar(0.9).addScaledVector(sun, 0.42).addScaledVector(moon, 0.8);
  // 밤이 깊을수록 한 걸음 다가섬
  const k = 1 - Math.exp(-dt * 1.6);
  eye.x += ((pointer.inside ? pointer.x : 0) - eye.x) * k;
  eye.y += ((pointer.inside ? pointer.y : 0) - eye.y) * k;
  const near = smooth(s, 0.35, 1);
  const dist = far * (1 - near * 0.13);
  const yaw = Math.sin(t * 0.07) * 0.07 + eye.x * 0.12;
  const lookX = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.35, 0.1, near), -0.35, tall);
  const lookY = THREE.MathUtils.lerp(2.75 - near * 0.12, 2.6, tall);
  camera.position.set(lookX + Math.sin(yaw) * dist, 4.75 - eye.y * 0.7 - near * 0.35 + tall * 0.6, -1 + Math.cos(yaw) * dist);
  camera.lookAt(lookX, lookY, -1);
  camera.updateMatrixWorld();
  u.focus.value = dist - 2.6;
}, pointer);
window.__time = time.set;
window.__lamps = () => lamp.map((l) => [l.name, Number(l.value.toFixed(2))]);
await renderer.compileAsync(scene, camera);
document.body.classList.add('ready');
