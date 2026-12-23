// 매화 — 시간 s(0 빈 가지 · 1 만개) 하나로 가지가 뻗고, 봉오리가 맺혀, 눈 속에서 꽃이 열립니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, attribute, positionGeometry, normalGeometry, instancedBufferAttribute, mix, smoothstep, sin, cos, dot, max, length, cross, normalize, fract, cameraPosition, mx_noise_float, step, hash, instanceIndex,
} from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createSnow, createTimeline, fitDistance, loadFont, textPlane, mulberry, smooth } from './kit.js';
import { growBranch } from './branch.js';

const random = mulberry(71);
const renderer = await createRenderer();
await loadFont();
const { scene, camera, u } = createStudio({ sky: '#a7a49f', glow: '#f2eee6', floor: false, center: [0.52, 0.45] });
Object.assign(u, { wind: uniform(0.6), grow: uniform(0), open: uniform(0), cover: uniform(0) });
const LIGHT = vec3(-0.4, 0.75, 0.53);
const sway = (p) => vec3(sin(u.time.mul(0.9).add(p.x)).mul(0.4), sin(u.time.mul(1.2).add(p.x.mul(1.4))), 0).mul(p.x.add(3.4).max(0).pow(1.5)).mul(0.0026).mul(u.wind);

// ---- 가지 ----
const { geometry, buds } = growBranch(random);
const bark = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
bark.positionNode = Fn(() => {
  const birth = attribute('birth', 'vec2');
  const p = mix(attribute('root', 'vec3'), positionGeometry, smoothstep(0, 1, u.grow.sub(birth.x).div(birth.y)));
  // 눈이 쌓이면 윗면이 도톰해짐
  return p.add(vec3(0, smoothstep(0.35, 0.95, normalGeometry.y).mul(u.cover).mul(0.022), 0)).add(sway(p));
})();
bark.colorNode = Fn(() => {
  const n = normalGeometry.normalize();
  const light = dot(n, LIGHT).mul(0.5).add(0.5);
  const grain = mx_noise_float(positionGeometry.mul(vec3(9, 26, 26))).mul(0.35).add(0.9);
  const wood = mix(vec3(0.022, 0.017, 0.018), vec3(0.17, 0.125, 0.11), light.mul(light)).mul(grain);
  const patch = mx_noise_float(positionGeometry.mul(5)).mul(0.28);
  const white = smoothstep(0.32, 0.5, n.y.add(patch).sub(u.cover.oneMinus().mul(1.2)));
  return mix(wood, vec3(0.9, 0.925, 0.96).mul(light.mul(0.25).add(0.77)), white);
})();
const branch = new THREE.Mesh(geometry, bark);
branch.frustumCulled = false;
scene.add(branch);

// ---- 꽃: 꽃잎 다섯 장이 봉오리에서 펼쳐짐 ----
const F = buds.length;
const seats = new Float32Array(F * 5 * 4); // 꽃자리, 몇 번째 꽃잎의 각도
const faces = new Float32Array(F * 5 * 4); // 꽃이 보는 쪽, 피는 때
const looks = new Float32Array(F * 5 * 4); // 크기, 난수, 색, 돋는 때
buds.forEach((b, i) => {
  const turn = random() * 6.28;
  const size = 0.082 + random() * 0.035;
  const when = 0.08 + random() * 0.62;
  const tone = random();
  const full = random() < 0.16 ? 0.25 : 1; // 몇 송이는 봉오리로 남음
  for (let k = 0; k < 5; k++) {
    const j = (i * 5 + k) * 4;
    seats.set([b.p.x, b.p.y, b.p.z, turn + (k / 5) * Math.PI * 2 + (random() - 0.5) * 0.12], j);
    faces.set([b.n.x, b.n.y, b.n.z, when], j);
    looks.set([size, full, tone, b.t], j);
  }
});
const attr = (a, n = 4) => instancedBufferAttribute(new THREE.InstancedBufferAttribute(a, n), `vec${n}`);
const flower = (seat, face, look) => {
  const z = normalize(face.xyz);
  const x = normalize(cross(vec3(0.13, 0.95, 0.29), z));
  const y = cross(z, x);
  const born = smoothstep(0, 0.1, u.grow.sub(look.w).sub(0.06));
  const open = smoothstep(0, 0.3, u.open.mul(1.02).sub(face.w)).mul(look.y);
  return { x, y, z, born, open };
};
const seat = attr(seats);
const face = attr(faces);
const look = attr(looks);
const blade = new THREE.PlaneGeometry(1, 1, 6, 7).translate(0, 0.5, 0);
const petal = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
/** 꽃잎 위의 점 (꽃의 좌표: xy 펼친 면, z 꽃이 보는 쪽) */
const petalAt = (g, open, spin) => {
  const k = g.y;
  const w = sin(k.mul(0.86).add(0.1).pow(0.72).mul(Math.PI)).max(0).pow(0.62).mul(0.56);
  const side = g.x.mul(2).mul(w);
  const lift = mix(float(1.42), float(0.2), open).add(k.mul(mix(float(0.75), float(0.2), open))); // 접혀 있다가 눕는 각도
  const r = k.mul(cos(lift)).mul(mix(float(0.5), float(1), open)).add(mix(sin(k.mul(Math.PI)).mul(0.36), float(0.05), open));
  const h = k.mul(sin(lift)).mul(mix(float(0.62), float(0.8), open)).add(side.mul(side).mul(0.5));
  const s = side.mul(mix(float(0.75), float(1), open));
  return vec3(r.mul(cos(spin)).sub(s.mul(sin(spin))), r.mul(sin(spin)).add(s.mul(cos(spin))), h);
};
const f = flower(seat, face, look);
const place = (q) => f.x.mul(q.x).add(f.y.mul(q.y)).add(f.z.mul(q.z));
petal.positionNode = Fn(() => {
  const q = petalAt(positionGeometry, f.open, seat.w);
  const size = look.x.mul(f.born).mul(mix(float(0.55), float(1), f.open));
  const flutter = sin(u.time.mul(2.3).add(seat.w.mul(5)).add(seat.x.mul(6))).mul(0.05).mul(u.wind).mul(positionGeometry.y);
  return seat.xyz.add(sway(seat.xyz)).add(place(q.add(vec3(0, 0, flutter))).mul(size));
})();
petal.colorNode = Fn(() => {
  const k = uv().y;
  const e = 0.04;
  const g = positionGeometry;
  const q = petalAt(g, f.open, seat.w).toVar();
  const du = petalAt(g.add(vec3(e, 0, 0)), f.open, seat.w).sub(q);
  const dv = petalAt(g.add(vec3(0, e, 0)), f.open, seat.w).sub(q);
  const n = normalize(place(cross(du, dv))).toVarying();
  const light = dot(n, LIGHT).abs().mul(0.5).add(0.56);
  const red = mix(vec3(0.62, 0.02, 0.05), vec3(0.82, 0.07, 0.1), look.z);
  const pale = mix(red, vec3(0.95, 0.42, 0.4), smoothstep(0.55, 1, k).mul(0.3).mul(f.open));
  const vein = sin(uv().x.sub(0.5).mul(34)).mul(0.04).add(1);
  return mix(red.mul(0.42), pale, smoothstep(0, 0.42, k)).mul(light).mul(vein);
})();
const petals = new THREE.Mesh(blade, petal);
petals.count = F * 5;
petals.frustumCulled = false;
scene.add(petals);

// ---- 꽃술 ----
const STAMENS = 16;
const pick = (from, extra) => {
  const out = new Float32Array(F * STAMENS * 4);
  for (let i = 0; i < F; i++) for (let k = 0; k < STAMENS; k++) {
    const j = i * 20;
    out.set([from[j], from[j + 1], from[j + 2], extra ? (k / STAMENS) * Math.PI * 2 + random() * 0.4 : from[j + 3]], (i * STAMENS + k) * 4);
  }
  return out;
};
const sSeat = attr(pick(seats, true));
const sFace = attr(pick(faces));
const sLook = attr(pick(looks));
const sf = flower(sSeat, sFace, sLook);
const wide = fract(sSeat.w.mul(7.13)).mul(0.3).add(0.17);
const tipOf = sf.x.mul(cos(sSeat.w)).add(sf.y.mul(sin(sSeat.w))).mul(wide).add(sf.z.mul(fract(sSeat.w.mul(3.7)).mul(0.16).add(0.5)));
const sSize = sLook.x.mul(sf.born).mul(smoothstep(0.35, 0.9, sf.open));
const sBase = sSeat.xyz.add(sway(sSeat.xyz)).add(sf.z.mul(sLook.x.mul(0.06)));
const thread = new THREE.BufferGeometry();
thread.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
thread.setIndex([0, 1, 2, 1, 3, 2]);
const silk = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
silk.positionNode = Fn(() => {
  const side = normalize(cross(tipOf, cameraPosition.sub(sBase)));
  return sBase.add(tipOf.mul(positionGeometry.y).mul(sSize)).add(side.mul(positionGeometry.x).mul(0.0011).mul(step(0.001, sSize)));
})();
silk.colorNode = vec3(0.93, 0.62, 0.55);
const threads = new THREE.Mesh(thread, silk);
threads.count = F * STAMENS;
threads.frustumCulled = false;
scene.add(threads);
const pollen = new THREE.SpriteNodeMaterial({ alphaTest: 0.5 });
pollen.positionNode = sBase.add(tipOf.mul(sSize).mul(1.03));
pollen.scaleNode = sSize.mul(0.11);
pollen.colorNode = vec4(mix(vec3(0.95, 0.66, 0.2), vec3(1, 0.86, 0.45), uv().y), smoothstep(0.5, 0.42, length(uv().sub(0.5))));
const anthers = new THREE.Sprite(pollen);
anthers.count = F * STAMENS;
anthers.frustumCulled = false;
scene.add(anthers);

const snow = createSnow(u, { count: 1500, box: [9, 5, 4], size: 0.021, wind: 0.5 });
snow.mesh.position.set(0, -1.3, 0.4);
scene.add(snow.mesh);
const drift = createSnow(u, { count: 26, box: [6.5, 4, 1.6], size: 0.075, speed: 0.9, wind: 1.6 }); // 이따금 지는 꽃잎
const own = hash(instanceIndex.add(777));
drift.mesh.material.rotationNode = u.time.mul(own.add(0.4)).add(own.mul(40));
drift.mesh.material.colorNode = vec4(mix(vec3(0.6, 0.02, 0.05), vec3(0.85, 0.12, 0.13), uv().y), smoothstep(0.5, 0.42, length(uv().sub(0.5).mul(vec2(1.7, 1)).mul(uv().y.mul(-0.5).add(1.25)))));
drift.mesh.position.set(-0.4, -1.3, 0.5);
scene.add(drift.mesh);

// ---- 새해 인사와 붉은 도장 ----
let words;
let greeting = '새해 복 많이 받으세요';
function write() {
  if (words) {
    scene.remove(words.mesh);
    words.mesh.geometry.dispose();
    words.mesh.material.dispose();
  }
  const list = greeting.split(/\s+/);
  let lines = [greeting];
  // 두 줄로 나눴을 때 길이가 가장 고른 자리
  if (list.length > 1) lines = list.slice(1).map((_, i) => [list.slice(0, i + 1).join(' '), list.slice(i + 1).join(' ')]).sort((a, b) => Math.max(...a.map((l) => l.length)) - Math.max(...b.map((l) => l.length)))[0];
  words = textPlane(lines.join('\n'), 0.42 * lines.length + 0.05, '#2b2220', { spacing: 1.45 });
  const width = words.mesh.geometry.parameters.width;
  if (width > 2.6) words.mesh.scale.setScalar(2.6 / width);
  words.mesh.position.set(1.72, -0.3, 0.1);
  scene.add(words.mesh);
}
write();
const seal = textPlane('정미', 0.2, '#fbf3ea', { spacing: 1.1, pad: 0.35 });
const stamp = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.27), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }));
stamp.material.colorNode = Fn(() => {
  const p = uv().sub(0.5).abs().mul(vec2(0.4, 0.27));
  const q = max(p.sub(vec2(0.165, 0.1)), 0);
  const worn = smoothstep(-0.42, -0.2, mx_noise_float(uv().mul(vec2(16, 11))));
  return vec4(vec3(0.6, 0.035, 0.04), smoothstep(0.034, 0.028, length(q)).mul(worn.mul(0.25).add(0.75)).mul(seal.opacity));
})();
stamp.position.set(1.72, -0.98, 0.1);
seal.mesh.position.set(1.72, -0.98, 0.12);
stamp.renderOrder = 1;
seal.mesh.renderOrder = 2;
scene.add(stamp, seal.mesh);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.74, grain: 0.035 });

let far = 8;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = fitDistance(camera, 6.1, 3.9);
});
let time;
const pointer = createPointer({ wheel: (dy) => time.scroll(dy) });
time = createTimeline({ max: 1, seconds: 26, rest: 16, pointer, wheel: 0.0008 });
slider('wind', (v) => { u.wind.value = v; });
$('text').value = greeting;
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  greeting = $('text').value.trim() || greeting;
  $('text').blur();
  write();
  time.target = 1;
  pointer.idle = 0;
});
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const s = time.step(dt);
  u.grow.value = smooth(s, -0.05, 0.42) * 1.25;
  u.cover.value = smooth(s, 0.3, 0.6);
  u.open.value = smooth(s, 0.42, 0.95) * 1.02;
  snow.amount.value = smooth(s, 0.2, 0.45) * 0.75;
  drift.amount.value = smooth(s, 0.88, 1);
  words.opacity.value = smooth(s, 0.8, 0.95);
  seal.opacity.value = smooth(s, 0.93, 1);
  const yaw = Math.sin(u.time.value * 0.1) * 0.09 + (pointer.inside ? pointer.x * 0.08 : 0);
  camera.position.set(Math.sin(yaw) * far, 0.75, Math.cos(yaw) * far);
  camera.lookAt(-0.1, 0.72, 0);
  camera.updateMatrixWorld();
}, pointer);
window.__time = time.set;
