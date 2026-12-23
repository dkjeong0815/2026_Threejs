// 눈 결정 하나 — 실제 눈이 자라는 규칙으로 모양을 계산하고, 어두운 곳에서 옆으로 빛을 비춰 찍는 현미경 사진처럼 그립니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, texture, vec2, vec3, vec4, float, uv, mix, smoothstep, sin, cos, dot, length, normalize, fwidth, atan, reflect, screenUV, viewportSize,
  positionLocal, positionViewDirection, transformNormalToView, pass, hash, mx_noise_float, instancedBufferAttribute, saturation,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { createTimeline, mulberry, smooth } from './time.js';
import { createWool } from './wool.js';

const random = mulberry(59);
const renderer = await createRenderer();
renderer.toneMapping = THREE.AgXToneMapping;
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
const u = {
  time: uniform(0),
  grown: uniform(0),
  prism: uniform(1),
  melt: uniform(0),
  focus: uniform(6),
  plane: uniform(new THREE.Vector4(0, 0, 1, 0)), // 결정이 놓인 면 (카메라 기준)
  lens: uniform(new THREE.Vector2(1, 1)),
};

// ---- 결정 그림: 다음 결정은 미리 계산해 둠 ----
const blank = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
blank.needsUpdate = true;
const worker = new Worker(new URL('./grow.js', import.meta.url), { type: 'module' });
let seed = Number(new URLSearchParams(location.search).get('seed')) || 2; // 첫 결정만 정해 두고, 다음부터는 무작위
let ready = null;
let waiting = null;
worker.onmessage = ({ data }) => {
  const map = new THREE.DataTexture(data.pixels, data.size, data.size, THREE.RGBAFormat, THREE.HalfFloatType);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  window.__info = { seed: data.seed, area: data.area, tries: data.tries, steps: data.steps };
  ready = map;
  waiting?.();
  waiting = null;
};
const order = () => {
  worker.postMessage(seed);
  seed = Math.floor(Math.random() * 1e6);
};
const take = async () => {
  if (!ready) await new Promise((r) => { waiting = r; });
  const map = ready;
  ready = null;
  order();
  return map;
};
order();

// ---- 뒤쪽: 털실과 흐린 눈발 ----
const back = new THREE.Scene();
back.background = new THREE.Color(0x000000);
back.add(createWool(random));
const DUST = 70;
const dustSeed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(DUST * 4).map(() => random()), 4), 'vec4');
const dust = new THREE.SpriteNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
dust.positionNode = Fn(() => {
  const s = dustSeed;
  const y = s.y.sub(u.time.mul(s.w.mul(0.012).add(0.008))).fract().sub(0.5).mul(5);
  return vec3(s.x.sub(0.5).mul(8).add(sin(u.time.mul(0.2).add(s.w.mul(40))).mul(0.15)), y, s.z.mul(1.6).sub(1.4));
})();
dust.scaleNode = dustSeed.w.mul(dustSeed.w).mul(0.16).add(0.02);
dust.colorNode = Fn(() => {
  const r = length(uv().sub(0.5)).mul(2);
  const disc = smoothstep(1, 0.86, r).mul(r.mul(0.5).add(0.6));
  return mix(vec3(0.3, 0.5, 0.95), vec3(1, 0.62, 0.36), dustSeed.x).mul(disc).mul(float(0.0011).div(dustSeed.w.mul(dustSeed.w).mul(0.16).add(0.03)));
})();
const flecks = new THREE.Sprite(dust);
flecks.count = DUST;
flecks.frustumCulled = false;
back.add(flecks);
const backdrop = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

// ---- 얼음 ----
const scene = new THREE.Scene();
scene.backgroundNode = texture(backdrop.texture, screenUV);
const shape = texture(blank);
const look = (p, level) => (level === undefined ? shape.sample(p.abs().min(0.9995)) : shape.sample(p.abs().min(0.9995)).level(level));
/** 지금까지 자란 만큼의 두께 */
const heightOf = Fn(([p]) => {
  const s = look(p);
  const age = u.grown.sub(s.z).mul(170).max(0);
  const d = s.w.min(age);
  const body = float(1).sub(d.mul(-0.85).exp()).mul(0.5).add(float(1).sub(d.mul(-0.13).exp()).mul(0.42));
  return body.add(s.x.mul(0.62).mul(smoothstep(0, 5, d)));
});
// 어두운 곳에서 비스듬히 비추는 빛: 곧게 지나간 눈길은 검고, 꺾인 눈길만 빛을 만남
const lamp = Fn(([d]) => {
  const m = length(d);
  const a = atan(d.y, d.x);
  const cold = cos(a.sub(2.35)).mul(0.5).add(0.5).pow(2.2);
  const warm = cos(a.add(0.75)).mul(0.5).add(0.5).pow(5);
  const top = cos(a.sub(0.9)).mul(0.5).add(0.5).pow(14);
  const ring = smoothstep(0.05, 0.26, m).mul(smoothstep(1.15, 0.45, m));
  return vec3(0.34, 0.6, 1.12).mul(cold.mul(1.5)).add(vec3(1.35, 0.68, 0.3).mul(warm.mul(1.6))).add(vec3(1, 0.96, 0.92).mul(top.mul(0.9))).add(vec3(0.05, 0.08, 0.16)).mul(ring);
});
const ice = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false });
const flake = Fn(() => {
  const p = positionLocal.xy;
  const s = look(p);
  // 자란 곳까지만. 녹을 때는 가장자리부터 사라짐
  const soft = (v, most) => { const w = fwidth(v).clamp(1e-4, most).mul(0.75); return smoothstep(w.negate(), w, v); };
  const melting = (s.w.add(s.y).sub(u.melt.mul(15)).add(float(1).sub(u.melt.mul(1000).min(1)).mul(20)));
  const cover = soft(s.y.sub(0.33), 0.3).mul(soft(u.grown.sub(s.z).mul(170), 1.5)).mul(soft(melting, 1.5));
  cover.lessThan(0.004).discard();

  const e = 1.3 / 1024;
  const slope = (q) => vec2(heightOf(q.add(vec2(e, 0))).sub(heightOf(q.sub(vec2(e, 0)))), heightOf(q.add(vec2(0, e))).sub(heightOf(q.sub(vec2(0, e))))).div(e * 2).mul(0.0074);
  const top = slope(p).toVar();
  const thick = heightOf(p).toVar();
  const tilt = positionViewDirection.xy;
  const under = slope(p.sub(top.mul(0.006)).add(tilt.mul(thick.mul(0.012)))).toVar(); // 얼음 속으로 비쳐 보이는 뒷면
  const n = transformNormalToView(vec3(top.negate(), 1)).normalize();
  const nb = transformNormalToView(vec3(under.mul(0.8), 1)).normalize();
  const flat = transformNormalToView(vec3(0, 0, 1)).normalize();
  const bend = n.xy.sub(flat.xy).sub(nb.xy.sub(flat.xy)).toVar(); // 앞뒷면이 이루는 쐐기

  // 빛깔마다 꺾이는 정도가 달라 무지개가 생김
  const light = vec3(0).toVar();
  const sky = vec3(0).toVar();
  const SPECTRUM = [[1.0, 0.05, 0.0], [0.85, 0.42, 0.0], [0.3, 0.95, 0.05], [0.0, 0.75, 0.6], [0.05, 0.25, 1.0], [0.45, 0.0, 0.95]];
  const total = [0, 1, 2].map((c) => SPECTRUM.reduce((v, k) => v + k[c], 0));
  SPECTRUM.forEach((c, i) => {
    const power = float(0.36).mul(u.prism.mul((i / 5 - 0.5) * 1.05).add(1));
    const w = vec3(...c.map((v, k) => v / total[k]));
    const d = bend.mul(power);
    const swing = u.prism.mul((i / 5 - 0.5) * 0.9); // 빛깔마다 조금씩 다른 쪽에서 비침
    const e2 = d.sub(tilt.mul(0.1));
    const seen = vec2(e2.x.mul(cos(swing)).sub(e2.y.mul(sin(swing))), e2.x.mul(sin(swing)).add(e2.y.mul(cos(swing))));
    light.addAssign(lamp(seen).mul(w));
    sky.addAssign(texture(backdrop.texture, screenUV.add(d.mul(0.09))).rgb.mul(w));
  });

  const v = positionViewDirection;
  const fresnel = float(1).sub(dot(n, v).abs()).pow(4).mul(0.9).add(0.05);
  const bounce = reflect(v.negate(), n);
  const glint = (dir, sharp) => dot(bounce, normalize(vec3(...dir))).max(0).pow(sharp);
  const shine = vec3(0.75, 0.88, 1.1).mul(glint([-0.55, 0.6, 0.6], 160).mul(1.6)).add(vec3(1.2, 0.82, 0.55).mul(glint([0.62, -0.42, 0.66], 120).mul(1.2))).add(vec3(1).mul(glint([0.25, 0.75, 0.6], 420).mul(9)));
  // 얇은 판에서 두께에 따라 겹치는 빛깔
  const film1 = thick.mul(0.35).add(dot(n, v).mul(1.6)).add(mx_noise_float(p.mul(1.7)).mul(0.5)).add(length(p).mul(0.9));
  const wave = (shift) => cos(film1.add(shift).mul(6.283)).mul(0.5).add(0.5);
  const oil = mix(mix(vec3(0.0, 0.3, 1.1), vec3(1.05, 0.1, 0.6), smoothstep(0.2, 0.8, wave(0))), vec3(1.15, 0.62, 0.08), smoothstep(0.55, 0.95, wave(0.33)));
  const sheen = oil.pow(1.8).mul(glint([-0.5, 0.45, 0.74], 9)).mul(0.085).mul(u.prism.mul(0.7).add(0.3));
  // 갇힌 공기 방울
  const grit = mx_noise_float(p.mul(150)).sub(0.62).max(0).mul(mx_noise_float(p.mul(9)).add(0.3).max(0)).mul(1.4);
  const heart = vec3(0.1, 0.2, 0.42).mul(float(1).sub(s.w.mul(-0.12).exp())).mul(0.08);
  const col = heart.add(sky.mul(1.1)).add(light.mul(light.length().mul(0.7).add(0.35)).mul(0.72)).add(shine.mul(fresnel.mul(1.2).add(0.075))).add(sheen).add(vec3(0.7, 0.85, 1).mul(grit)).add(vec3(0.012, 0.02, 0.036).mul(thick));
  return vec4(col, cover);
})();
ice.colorNode = flake.rgb;
ice.opacityNode = flake.a;
const crystal = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ice);
crystal.frustumCulled = false;
scene.add(crystal);

// ---- 얕은 초점 · 빛 번짐 ----
const beauty = pass(scene, camera).getTextureNode();
const focused = Fn(() => {
  // 결정은 평평하므로, 화면의 자리에서 바로 초점 거리를 셈
  const ray = vec3(screenUV.x.mul(2).sub(1).mul(u.lens.x), float(1).sub(screenUV.y.mul(2)).mul(u.lens.y), -1);
  const z = u.plane.w.div(dot(u.plane.xyz, ray)).abs();
  const r = z.sub(u.focus).abs().sub(0.1).max(0).mul(0.0125).min(0.012);
  const spin = hash(screenUV.x.mul(viewportSize.x).floor().add(screenUV.y.mul(viewportSize.y).floor().mul(3571))).mul(6.283);
  const sum = beauty.sample(screenUV).rgb.toVar();
  for (let i = 1; i <= 22; i++) {
    const a = spin.add(i * 2.39996);
    sum.addAssign(beauty.sample(screenUV.add(vec2(cos(a), sin(a).mul(u.lens.x.div(u.lens.y))).mul(r.mul(Math.sqrt(i / 22))))).rgb);
  }
  return vec4(sum.div(23), 1);
})();
const pipeline = new THREE.RenderPipeline(renderer);
const glow = bloom(beauty, 0.2, 0.5, 0.9);
const vignette = smoothstep(1.2, 0.2, length(screenUV.sub(0.5).mul(vec2(1.25, 1))));
const image = focused.rgb.add(glow.rgb);
pipeline.outputNode = film(vec4(saturation(image, 1.36).max(0).mul(1.25).pow(vec3(1.12)).mul(mix(float(0.45), float(1), vignette)), 1), float(0.035));

// ---- 조작 ----
let time;
let changing = false;
const turn = { x: 0.32, y: -0.3, z: 0.18, vx: 0, vy: 0 };
const pointer = createPointer({
  wheel: (dy) => time.scroll(dy),
  move: (p, d) => {
    if (!p.down) return;
    turn.vy = d.dx * 1.1;
    turn.vx = -d.dy * 0.9;
    turn.y += turn.vy;
    turn.x += turn.vx;
  },
  up: (p) => { if (p.moved < 0.02) again(); },
});
time = createTimeline({ max: 1, seconds: 26, rest: 16, pointer, wheel: 0.0007 });
slider('prism', (v) => { u.prism.value = v; });
let hidden = true; // 첫 결정을 계산하는 동안
async function again() {
  if (changing || hidden) return;
  changing = true;
  const next = take();
  await new Promise((r) => { melted = r; });
  const map = await next;
  shape.value.dispose();
  shape.value = map;
  time.set(0);
  turn.z = Math.random() * Math.PI;
  u.melt.value = 0;
  melted = null;
  changing = false;
}
let melted = null;
$('again').addEventListener('click', again);

let far = 5;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  far = 4.7 / Math.min(1, Math.max(aspect, 0.42));
  const size = renderer.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(0.5).floor();
  backdrop.setSize(size.x, size.y);
  u.lens.value.set(Math.tan(THREE.MathUtils.degToRad(12)) * aspect, Math.tan(THREE.MathUtils.degToRad(12)));
});
const normal = new THREE.Vector3();
const center = new THREE.Vector3();
const lean = { x: 0, y: 0 };
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  const s = time.step(dt);
  if (hidden) time.set(0);
  u.grown.value = hidden ? -1 : 0.035 + s * 0.985;
  if (changing && melted) {
    u.melt.value = Math.min(1.2, u.melt.value + dt * 0.9);
    if (u.melt.value >= 1.2) melted();
  }
  const k = 1 - Math.exp(-dt * 2);
  if (!pointer.down) {
    turn.x += turn.vx;
    turn.y += turn.vy;
    turn.vx *= Math.exp(-dt * 4);
    turn.vy *= Math.exp(-dt * 4);
    turn.x += (0.32 - turn.x) * k * 0.22;
    turn.y += (-0.3 - turn.y) * k * 0.22;
  }
  turn.x = THREE.MathUtils.clamp(turn.x, -1.05, 1.05);
  turn.y = THREE.MathUtils.clamp(turn.y, -1.05, 1.05);
  lean.x += ((pointer.inside ? pointer.x : 0) - lean.x) * k;
  lean.y += ((pointer.inside ? pointer.y : 0) - lean.y) * k;
  crystal.rotation.set(-turn.x - lean.y * 0.1 + Math.sin(t * 0.23) * 0.07, turn.y + lean.x * 0.14 + Math.sin(t * 0.17) * 0.09, turn.z + t * 0.012);
  // 작을 때는 바짝 다가가고, 자랄수록 물러남
  const near = THREE.MathUtils.lerp(0.36, 1, smooth(s, 0, 0.85));
  camera.position.set(0, 0, far * near);
  camera.updateMatrixWorld();
  crystal.updateMatrixWorld();
  normal.set(0, 0, 1).transformDirection(crystal.matrixWorld).transformDirection(camera.matrixWorldInverse);
  center.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
  u.plane.value.set(normal.x, normal.y, normal.z, normal.dot(center));
  u.focus.value = far * near;
  renderer.setRenderTarget(backdrop);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.render(back, camera);
  renderer.toneMapping = tone;
  renderer.setRenderTarget(null);
}, pointer);
window.__time = time.set;
window.__again = again;
window.__seed = (n) => { seed = n; ready = null; order(); };
shape.value = await take();
hidden = false;
time.set(0);
window.__ready = true;
document.body.classList.add('ready');
