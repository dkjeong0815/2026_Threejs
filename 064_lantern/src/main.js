// 풍등 — 물가에서 떠오르는 등불들. 물에 비친 모습은 위아래를 뒤집어 한 번 더 그립니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, positionGeometry, positionLocal, normalView, instancedBufferAttribute, screenUV, mix, smoothstep, sin, cos, abs, exp, fract, length, max, step, texture, mx_noise_float, hash, floor,
} from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { loadFont, drawText, mulberry, smooth, V } from './kit.js';

const MAX = 240;
const HEROES = 8;
const random = mulberry(64);
const renderer = await createRenderer();
await loadFont();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
const u = { time: uniform(0), aspect: uniform(1), wind: uniform(0.2), count: uniform(140), horizon: uniform(0.3) };

// ---- 하늘 · 산 · 물 ----
const ridge = (x, k, h) => mx_noise_float(vec2(x.mul(k), h * 37)).mul(0.5).add(mx_noise_float(vec2(x.mul(k * 3.1), h * 91)).mul(0.16)).add(0.35).mul(h);
scene.backgroundNode = Fn(() => {
  const p = vec2(screenUV.x.sub(0.5).mul(u.aspect), screenUV.y.oneMinus().sub(u.horizon)).toVar();
  const wet = step(p.y, 0);
  const h = abs(p.y).toVar();
  const x = p.x.add(sin(h.mul(260).sub(u.time.mul(1.6))).mul(h).mul(0.05).mul(wet)); // 물결에 흔들림
  const sky = mix(vec3(0.42, 0.2, 0.13), vec3(0.1, 0.075, 0.115), smoothstep(0, 0.28, h)).toVar();
  sky.assign(mix(sky, vec3(0.012, 0.016, 0.034), smoothstep(0.12, 0.72, h)));
  sky.mulAssign(smoothstep(1.3, 0.1, abs(x)).mul(0.5).add(0.5));
  const cell = floor(vec2(x, h).mul(90));
  const star = step(0.9965, hash(cell.x.add(cell.y.mul(431)).add(9000))).mul(smoothstep(0.45, 0.05, length(fract(vec2(x, h).mul(90)).sub(0.5))));
  sky.addAssign(vec3(0.7, 0.75, 0.9).mul(star).mul(smoothstep(0.15, 0.5, h)).mul(sin(u.time.add(cell.x)).mul(0.3).add(0.6)).mul(wet.oneMinus()));
  const far = smoothstep(0.004, 0, h.sub(ridge(x, 2.1, 0.13)));
  const near = smoothstep(0.004, 0, h.sub(ridge(x.add(3), 1.4, 0.085)));
  sky.assign(mix(sky, vec3(0.115, 0.062, 0.062), far));
  sky.assign(mix(sky, vec3(0.03, 0.022, 0.032), near));
  const shore = exp(h.mul(-55)).mul(0.05);
  return mix(sky, sky.mul(vec3(0.5, 0.52, 0.62)), wet).add(vec3(1, 0.55, 0.3).mul(shore));
})();

// ---- 풍등 모양: 아래가 좁고 위가 둥근 종이 자루 ----
const shape = new THREE.LatheGeometry([[0.27, 0], [0.31, 0.12], [0.37, 0.42], [0.4, 0.72], [0.385, 0.88], [0.31, 0.985], [0.16, 1.03], [0, 1.04]].map((p) => new THREE.Vector2(...p)), 28);
/** 종이에 비친 불빛. y 0..1, 앞을 보는 정도로 밝기를 정함 */
const paper = (y, seed) => {
  const flame = exp(y.mul(-2.3)).mul(1.5).add(0.16);
  const beat = sin(u.time.mul(5.1).add(seed.mul(50))).mul(0.05).add(sin(u.time.mul(8.7).add(seed.mul(90))).mul(0.04)).add(1);
  const body = abs(normalView.z).mul(0.5).add(0.5);
  const seam = smoothstep(0.03, 0.0, abs(fract(uv().x.mul(4)).sub(0.5))).mul(0.18).oneMinus();
  return mix(vec3(0.95, 0.24, 0.05), vec3(1.3, 0.68, 0.26), flame.clamp(0, 1)).mul(flame).mul(beat).mul(body).mul(seam);
};

const places = new Float32Array(MAX * 4);
const traits = new Float32Array(MAX * 4);
for (let i = 0; i < MAX; i++) {
  const z = -7 - random() ** 1.3 * 26;
  places.set([(random() - 0.5) * 1.9 * (8 - z * 0.8), random(), z, 0.5 + random() * 0.35], i * 4);
  traits.set([random(), random(), random(), i], i * 4);
}
const place = instancedBufferAttribute(new THREE.InstancedBufferAttribute(places, 4), 'vec4');
const trait = instancedBufferAttribute(new THREE.InstancedBufferAttribute(traits, 4), 'vec4');
const CEILING = 15;
function flock(mirror) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: !mirror });
  const life = fract(place.y.add(u.time.mul(trait.x.mul(0.006).add(0.009))));
  m.positionNode = Fn(() => {
    const y = life.mul(CEILING);
    const size = place.w.mul(step(trait.w, u.count)).mul(smoothstep(0, 0.03, life));
    const tilt = sin(u.time.mul(0.6).add(trait.y.mul(6.3))).mul(0.09).add(u.wind.mul(0.12));
    const g = positionGeometry.mul(size);
    const p = vec3(g.x.add(g.y.mul(tilt)), g.y.sub(g.x.mul(tilt)), g.z);
    const drift = vec3(sin(u.time.mul(0.23).add(trait.z.mul(6.3))).mul(0.5).add(u.wind.mul(y).mul(0.42)), y.add(0.06), 0);
    const w = place.xyz.mul(vec3(1, 0, 1)).add(drift).add(p).toVar();
    if (!mirror) return w;
    const shake = sin(w.y.mul(9).add(u.time.mul(2.2)).add(place.z)).mul(0.05).mul(w.y.mul(0.35).add(0.6));
    return vec3(w.x.add(shake), w.y.negate(), w.z);
  })();
  const haze = exp(place.z.add(7).mul(0.035)).mul(smoothstep(1, 0.7, life)); // 멀고 높을수록 흐려짐
  m.colorNode = vec4(paper(uv().y, trait.x).mul(haze.mul(0.75).add(0.25)), (mirror ? float(0.32) : float(1)).mul(haze));
  const mesh = new THREE.Mesh(shape, m);
  mesh.count = MAX;
  mesh.frustumCulled = false;
  scene.add(mesh);
  // 등불 둘레의 번짐
  const g = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const y = life.mul(CEILING).add(0.35);
  g.positionNode = vec3(place.x.add(sin(u.time.mul(0.23).add(trait.z.mul(6.3))).mul(0.5)).add(u.wind.mul(y).mul(0.42)), mirror ? y.negate() : y, place.z);
  g.scaleNode = vec2(1, mirror ? 1.9 : 1).mul(place.w.mul(4.2)).mul(step(trait.w, u.count)).mul(smoothstep(0, 0.03, life));
  g.colorNode = vec4(vec3(1, 0.42, 0.13).mul(exp(length(uv().sub(0.5)).mul(-9)).mul(smoothstep(0.5, 0.2, length(uv().sub(0.5))))).mul(mirror ? 0.12 : 0.24).mul(haze), 1);
  const halo = new THREE.Sprite(g);
  halo.count = MAX;
  halo.frustumCulled = false;
  scene.add(halo);
}
flock(true);
flock(false);

// ---- 소원을 적은 큰 풍등 ----
const heroes = [];
const blank = new THREE.CanvasTexture(document.createElement('canvas'));
for (let i = 0; i < HEROES; i++) {
  const map = texture(blank);
  const seed = uniform(random());
  const show = uniform(0);
  const make = (mirror) => {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true });
    m.colorNode = Fn(() => {
      const base = paper(uv().y, seed);
      // 정면(u = 0.25)을 가운데로 글자를 펼침
      const st = vec2(uv().x.sub(0.25).mul(3.4).add(0.5), positionGeometry.y.sub(0.5).mul(1.4).add(0.5));
      const inside = step(abs(st.x.sub(0.5)), 0.5).mul(step(abs(st.y.sub(0.5)), 0.5));
      const ink = map.sample(st.clamp(0, 1)).a.mul(inside).mul(0.88);
      return vec4(mix(base, vec3(0.08, 0.012, 0.004), ink), show.mul(mirror ? 0.3 : 1));
    })();
    if (mirror) m.positionNode = Fn(() => {
      const p = positionLocal;
      return vec3(p.x.add(sin(p.y.mul(11).add(u.time.mul(2.4))).mul(0.03)), p.y.negate(), p.z);
    })();
    const mesh = new THREE.Mesh(shape, m);
    mesh.rotation.order = 'ZYX'; // 제자리에서 돈 뒤 화면 안에서 기울어짐
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  };
  heroes.push({ map, show, mesh: make(false), mirror: make(true), age: -1, x: 0, z: -4.6, phase: random() * 6 });
}
/** 짧으면 세로로, 길면 낱말마다 줄을 바꿔 정사각형 캔버스 가운데에 씀 */
function wishTexture(text) {
  const chars = [...text];
  const lines = chars.length <= 5 && !text.includes(' ') ? chars.join('\n') : text.trim().split(/\s+/).join('\n');
  const drawn = drawText(lines, { size: 120, spacing: 1.2 });
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
  const k = Math.min(490 / drawn.width, 470 / drawn.height, 1.2);
  canvas.getContext('2d').drawImage(drawn, 256 - (drawn.width * k) / 2, 256 - (drawn.height * k) / 2, drawn.width * k, drawn.height * k);
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return map;
}
let turn = 0;
function launch(text, x = 0, z = -4.6, age = 0) {
  const h = heroes[turn++ % HEROES];
  if (h.map.value !== blank) h.map.value.dispose();
  h.map.value = wishTexture(text);
  Object.assign(h, { age, x, z });
}
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.45, radius: 0.7, threshold: 0.85, edge: 0.62, grain: 0.04 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  camera.position.set(0, 0.95, 1.2);
  camera.lookAt(0, 2.35, -6);
  camera.updateMatrixWorld();
  u.horizon.value = V(0, 0.95, -1e4).project(camera).y * 0.5 + 0.5; // 물과 하늘이 만나는 높이
});
let wish = '모두 평안하기를';
const ray = new THREE.Raycaster();
const pointer = createPointer({
  down: (p) => {
    ray.setFromCamera(p, camera);
    const { origin, direction } = ray.ray;
    launch(wish, origin.x + direction.x * ((-4.6 - origin.z) / direction.z), -4.6);
  },
});
slider('count', (v) => { u.count.value = v; });
slider('wind', (v) => { u.wind.value = v; });
$('text').value = wish;
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  wish = $('text').value.trim() || wish;
  $('text').blur();
  launch(wish);
});
const WISHES = ['모두 평안하기를', '건강', '고마웠어 2026', '행복', '다시 만나자'];
let next = 0;
let wait = 0;
launch(wish);
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  wait += dt;
  if (wait > 11 && pointer.idle > 8) {
    wait = 0;
    next = (next + 1) % WISHES.length;
    launch(WISHES[next], (next % 2 ? 1 : -1) * (0.6 + Math.random() * 1.2));
  }
  for (const h of heroes) {
    h.mesh.visible = h.mirror.visible = h.age >= 0 && h.age < 40;
    if (!h.mesh.visible) continue;
    h.age += dt;
    const rise = smooth(h.age, 0.4, 3.5);
    const y = 0.05 + Math.max(0, h.age - 0.4) * 0.24 * rise;
    h.show.value = smooth(h.age, 0, 1.2) * (1 - smooth(h.age, 32, 40));
    const x = h.x + Math.sin(t * 0.4 + h.phase) * 0.14 + u.wind.value * y * 0.25;
    for (const m of [h.mesh, h.mirror]) {
      m.position.set(x, m === h.mesh ? y : -y, h.z - h.age * 0.13);
      m.rotation.set(0, -Math.PI / 2 + Math.sin(t * 0.33 + h.phase) * 0.28, (Math.sin(t * 0.7 + h.phase) * 0.05 - u.wind.value * 0.12) * (m === h.mesh ? 1 : -1));
      m.scale.setScalar(1.25 * (0.6 + 0.4 * smooth(h.age, 0, 1.4)));
    }
  }
}, pointer);
window.__launch = launch;
