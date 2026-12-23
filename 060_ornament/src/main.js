// 구슬 — 실에 매달린 유리 구슬. 주변의 촛불들이 표면에 비칩니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, positionLocal, normalLocal, normalView, positionViewDirection, instancedBufferAttribute, positionGeometry, cameraPosition, mix, smoothstep, sin, cos, abs, exp, fract, floor, length, dot, atan, cross, normalize, mx_noise_float, screenUV,
} from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createSnow, createEnvironment, fitDistance, mulberry, V } from './kit.js';

const L = 2.05; // 매단 자리에서 구슬 가운데까지
const TOP = V(0, 1.72, 0);
const COLORS = ['#a5121f', '#0f5a43', '#c98b32', '#16305e', '#d9d3c8'];
const random = mulberry(60);
const renderer = await createRenderer();
renderer.toneMapping = THREE.NeutralToneMapping;
const { scene, camera, u } = createStudio({ sky: '#0b0a0a', glow: '#3a2a22', floor: false, center: [0.52, 0.42], spread: 0.85 });
const light = uniform(1);
const flicker = uniform(1);

// 구슬에 비칠 방: 아래쪽에 촛불 무리, 왼쪽에 창
const candles = Array.from({ length: 34 }, () => {
  const a = random() * Math.PI * 2;
  const r = 5 + random() * 4;
  return [0.22 + random() * 0.2, 0.42 + random() * 0.3, [Math.cos(a) * r, -3.4 + random() * 3.2, Math.sin(a) * r], '#ffb35c', 26];
});
const environment = createEnvironment(renderer, '#2b1c15', [...candles, [2.2, 4.4, [-7, 4.2, 4.5], '#cfdcf0', 2.6], [2.2, 4.4, [-4.2, 4.2, 7], '#cfdcf0', 2.6], [12, 12, [0, -8, 0], '#6b3414', 0.7]]);

// ---- 뒤쪽에 흐릿하게 번진 촛불 ----
const blurs = Array.from({ length: 46 }, () => [(random() - 0.5) * 13, -2.6 + random() ** 1.6 * 4.6, -4 - random() * 5, 0.35 + random() * 0.75]).flat();
const blur = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(blurs), 4), 'vec4');
const bokeh = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
bokeh.positionNode = blur.xyz;
bokeh.scaleNode = blur.w;
bokeh.colorNode = Fn(() => {
  const r = length(uv().sub(0.5)).mul(2);
  const beat = sin(u.time.mul(blur.w.mul(3).add(2)).add(blur.x.mul(9))).mul(0.12).add(0.88);
  const disc = smoothstep(1, 0.9, r).mul(smoothstep(0.4, 1, r).mul(0.6).add(0.5)); // 렌즈 밖 초점처럼 테두리가 밝은 원
  const tint = mix(vec3(1, 0.42, 0.13), vec3(1, 0.68, 0.36), fract(blur.x.mul(7.3)));
  return vec4(tint.mul(disc).mul(beat).mul(0.24).mul(light).mul(smoothstep(-10, -4, blur.z).mul(0.6).add(0.4)), 1);
})();
const bokehs = new THREE.Sprite(bokeh);
bokehs.count = 46;
bokehs.frustumCulled = false;
scene.add(bokehs);

// ---- 위쪽 전나무 가지 ----
const bases = [];
const dirs = [];
function twig(from, to, droop, width) {
  const n = Math.round(from.distanceTo(to) * 190);
  const t = to.clone().sub(from).normalize();
  for (let i = 0; i < n; i++) {
    const k = random();
    const p = from.clone().lerp(to, k);
    p.y -= droop * k * k;
    const a = random() * Math.PI * 2;
    const d = V(Math.cos(a), Math.sin(a), Math.sin(a * 2.3)).cross(t).normalize().multiplyScalar(0.85).add(t.clone().multiplyScalar(0.8)).normalize().multiplyScalar(width * (0.7 + random() * 0.5) * (1 - k * 0.35));
    bases.push(p.x, p.y, p.z, random());
    dirs.push(d.x, d.y, d.z);
  }
}
twig(V(-3.4, 2.25, -0.3), V(1.5, 1.86, 0.05), 0.12, 0.23);
for (let i = 0; i < 11; i++) {
  const x = -3 + i * 0.4;
  const s = i % 2 ? 1 : -1;
  twig(V(x, 2.2 - (x + 3.4) * 0.08, -0.25), V(x + 0.75, 2.02 - (x + 3) * 0.09 + s * 0.13, -0.25 + s * 0.5), 0.12, 0.17);
}
const nBase = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(bases), 4), 'vec4');
const nDir = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(dirs), 3), 'vec3');
const blade = new THREE.BufferGeometry();
blade.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.8, 0.8, 0, 0.8, 0.8, 0, 0, 1, 0], 3));
blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
const needle = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
needle.positionNode = Fn(() => {
  const g = positionGeometry;
  const side = normalize(cross(nDir, cameraPosition.sub(nBase.xyz)));
  return nBase.xyz.add(nDir.mul(g.y)).add(side.mul(g.x.mul(0.0085))).add(vec3(0, sin(u.time.mul(0.9).add(nBase.x)).mul(0.008), 0));
})();
needle.colorNode = Fn(() => {
  const lit = nDir.y.negate().mul(4).add(0.4).clamp(0, 1); // 아래를 향한 바늘이 촛불을 받음
  const col = mix(vec3(0.012, 0.03, 0.022), vec3(0.05, 0.1, 0.06), nBase.w);
  return col.add(vec3(0.26, 0.13, 0.04).mul(lit).mul(nBase.w).mul(light).mul(flicker)).add(vec3(0.3, 0.34, 0.4).mul(smoothstep(0.03, 0.12, nDir.y)).mul(smoothstep(0.55, 1, nBase.w)));
})();
const fir = new THREE.Mesh(blade, needle);
fir.count = bases.length / 4;
fir.frustumCulled = false;
scene.add(fir);

// ---- 구슬 ----
const swing = new THREE.Group();
swing.position.copy(TOP);
scene.add(swing);
const spin = new THREE.Group();
spin.position.y = -L;
swing.add(spin);
const tint = uniform(new THREE.Color(COLORS[0]));
const glass = new THREE.MeshPhysicalNodeMaterial({ metalness: 1, envMap: environment, clearcoat: 1, clearcoatRoughness: 0.02 });
/** 띠와 별 무늬: 1이면 서리처럼 뿌연 부분 */
const etched = Fn(() => {
  const p = normalLocal;
  const a = atan(p.z, p.x).div(Math.PI * 2).mul(12);
  const y = p.y.asin();
  const bands = smoothstep(0.012, 0.004, abs(abs(y).sub(0.33))).add(smoothstep(0.03, 0.02, abs(abs(y).sub(0.4))));
  // 띠 사이를 도는 여섯 갈래 눈꽃
  const q = vec2(fract(a).sub(0.5), y.mul(12 / (Math.PI * 2))).toVar();
  const r = length(q);
  const w = atan(q.y, q.x).div(Math.PI / 3);
  const arm = abs(fract(w).sub(0.5)).toVar();
  const spoke = smoothstep(0.024, 0.012, sin(float(0.5).sub(arm).mul(Math.PI / 3)).mul(r)).mul(smoothstep(0.4, 0.38, r));
  const barb = smoothstep(0.022, 0.01, abs(fract(r.mul(8).sub(float(0.5).sub(arm).mul(2.2))).sub(0.5)).div(8)).mul(smoothstep(0.3, 0.42, arm)).mul(smoothstep(0.34, 0.32, r)).mul(smoothstep(0.1, 0.12, r));
  return bands.add(spoke).add(barb).clamp(0, 1);
});
const frost = etched().toVar();
glass.colorNode = mix(tint, mix(tint, vec3(0.95, 0.9, 0.82), 0.82), frost);
glass.roughnessNode = mix(float(0.045), float(0.42), frost);
glass.metalnessNode = mix(float(1), float(0.35), frost);
glass.envMapIntensity = 1;
glass.emissiveNode = tint.mul(dot(normalView, positionViewDirection).clamp(0, 1).oneMinus().pow(2.5)).mul(0.28).mul(light);
spin.add(new THREE.Mesh(new THREE.SphereGeometry(0.86, 128, 96), glass));
const gold = new THREE.MeshStandardMaterial({ color: '#d2a259', metalness: 1, roughness: 0.24, envMap: environment, side: THREE.DoubleSide });
const cap = new THREE.Mesh(new THREE.LatheGeometry([[0.215, 0.8], [0.2, 0.86], [0.185, 0.94], [0.16, 0.975], [0, 0.985]].map((p) => new THREE.Vector2(...p)), 48), gold);
const crimp = cap.geometry.attributes.position;
for (let i = 0; i < crimp.count; i++) {
  const x = crimp.getX(i);
  const z = crimp.getZ(i);
  if (crimp.getY(i) < 0.9) {
    const k = 1 + Math.cos(Math.atan2(z, x) * 16) * 0.05;
    crimp.setX(i, x * k);
    crimp.setZ(i, z * k);
  }
}
cap.geometry.computeVertexNormals();
spin.add(cap);
const loop = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.013, 10, 32), gold);
loop.position.y = 1.05;
spin.add(loop);
const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, L - 1.1, 6).translate(0, -(L - 1.1) / 2, 0), new THREE.MeshBasicMaterial({ color: '#8d6a3c' }));
swing.add(thread);

const dust = createSnow(u, { count: 420, box: [8, 5, 4], size: 0.016, color: [1, 0.72, 0.42], speed: 0.35, opacity: 0.5 });
dust.mesh.position.y = -2.5;
dust.amount.value = 1;
scene.add(dust.mesh);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.35, radius: 0.6, threshold: 1, edge: 0.55, grain: 0.04 });

let far = 7;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = fitDistance(camera, 2.6, 3.5);
  camera.position.set(0, 0.05, far);
  camera.lookAt(0, 0.12, 0);
  camera.updateMatrixWorld();
});

// 앞뒤 · 좌우로 흔들리는 진자, 실의 꼬임은 따로 풀림
let ax = 0.16;
let az = 0.05;
let vx = 0;
let vz = 0;
let turn = 0.6;
let twist = 0;
let color = 0;
const goal = new THREE.Color(COLORS[0]);
const next = () => { color = (color + 1) % COLORS.length; goal.set(COLORS[color]); twist += 3.2; };
const pointer = createPointer({
  move: (p, { dx, dy }) => {
    if (!p.down || p.moved < 0.02) return;
    const span = Math.tan((camera.fov * Math.PI) / 360) * far;
    ax = THREE.MathUtils.clamp(ax + (dx * span * camera.aspect) / L, -0.75, 0.75);
    az = THREE.MathUtils.clamp(az - (dy * span * 0.7) / L, -0.45, 0.45);
    vx = vz = 0;
    twist += dx * 5;
  },
  up: (p) => { if (p.moved < 0.02) next(); },
});
$('color').addEventListener('click', next);
slider('light', (v) => { light.value = v; });
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  if (!(pointer.down && pointer.moved > 0.02)) {
    vx += (-4.2 * Math.sin(ax) - vx * 0.16 + Math.sin(t * 0.7) * 0.03) * dt;
    vz += (-4.2 * Math.sin(az) - vz * 0.2) * dt;
    ax += vx * dt;
    az += vz * dt;
  }
  twist += -turn * 0.25 * dt - twist * 0.5 * dt;
  turn += twist * dt;
  swing.rotation.set(az, 0, ax);
  spin.rotation.y = turn + t * 0.06;
  flicker.value = 1 + Math.sin(t * 8.3) * 0.05 + Math.sin(t * 13.7 + 1) * 0.04;
  glass.envMapIntensity = light.value * flicker.value;
  tint.value.lerp(goal, 1 - Math.exp(-dt * 3));
}, pointer);
window.__color = (i) => { color = i; goal.set(COLORS[i]); tint.value.copy(goal); };
