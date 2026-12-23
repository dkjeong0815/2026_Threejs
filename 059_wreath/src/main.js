// 리스 — 아래에서 시작한 잎이 양쪽으로 원을 따라 돋아 꼭대기에서 만납니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, positionGeometry, normalLocal, transformNormalToView, positionLocal, instancedBufferAttribute, instancedDynamicBufferAttribute, mix, smoothstep, sin, exp, length, abs, cross, normalize,
} from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createSnow, createEnvironment, createTimeline, fitDistance, loadFont, textPlane, ribbonGeometry, mulberry, smooth, V } from './kit.js';

const R = 1.16; // 리스의 반지름
const random = mulberry(59);
const renderer = await createRenderer();
renderer.toneMapping = THREE.NeutralToneMapping;
await loadFont();
const { scene, camera, u } = createStudio({ sky: '#a79c8b', glow: '#f1eadc', floor: false, center: [0.5, 0.5] });
Object.assign(u, { grow: uniform(0), wind: uniform(0.6), glint: uniform(0) });
const environment = createEnvironment(renderer, '#4a4038', [[3, 6, [-6, 5, 5], '#fff4e0', 4], [2, 5, [7, 1, 4], '#ffe2bd', 1.6]]);
scene.add(new THREE.HemisphereLight('#fffaf0', '#8a7d6c', 1.5));
const key = new THREE.DirectionalLight('#fff1dc', 2.4);
key.position.set(-3, 5, 4);
scene.add(key);

// 벽에 드리운 그림자
const wall = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }));
wall.material.colorNode = Fn(() => {
  const p = uv().sub(0.5).mul(6).sub(vec2(0.13, -0.17)).toVar();
  const ring = smoothstep(0.42, 0.06, abs(length(p).sub(R)));
  const here = smoothstep(0, 0.12, u.grow.sub(abs(p.x.atan(p.y.negate())).div(Math.PI)));
  return vec4(vec3(0.2, 0.15, 0.1), ring.mul(here).mul(0.42));
})();
wall.position.z = -0.3;
scene.add(wall);

/** 둘레 k(0 아래 · 1 위), 쪽 side(-1 왼쪽 · 1 오른쪽)의 방향 */
const around = (k, side) => { const a = k * Math.PI; return V(Math.sin(a) * side, -Math.cos(a), 0); };
const along = (k, side) => { const a = k * Math.PI; return V(Math.cos(a) * side, Math.sin(a), 0); };

// ---- 잔가지 고리 ----
for (const side of [-1, 1]) {
  for (let t = 0; t < 3; t++) {
    const points = Array.from({ length: 41 }, (_, i) => around(i / 40, side).multiplyScalar(R + Math.sin(i * 0.9 + t * 2.1) * 0.035).setZ(Math.cos(i * 0.9 + t * 2.1) * 0.035));
    const twig = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 120, 0.013, 6), new THREE.MeshStandardMaterial({ color: '#4a3122', roughness: 0.9 }));
    twig.userData.total = twig.geometry.index.count;
    twig.name = 'twig';
    scene.add(twig);
  }
}

// ---- 잎 ----
const LEAVES = 3000;
const bases = new Float32Array(LEAVES * 4); // 자리, 돋는 때
const dirs = new Float32Array(LEAVES * 4); // 뻗는 방향, 난수
const ups = new Float32Array(LEAVES * 4); // 잎 앞면, 종류(0 솔잎 같은 긴 잎 · 1 둥근 잎)
for (let i = 0; i < LEAVES; i++) {
  const k = random();
  const side = random() < 0.5 ? -1 : 1;
  const out = around(k, side);
  const tangent = along(k, side);
  const a = random() * Math.PI * 2;
  const r = 0.05 + random() * 0.1;
  const p = out.clone().multiplyScalar(R + Math.cos(a) * r).setZ(Math.sin(a) * r);
  const spread = out.clone().multiplyScalar(Math.cos(a)).setZ(Math.sin(a) * 0.75 + 0.15);
  const d = tangent.clone().multiplyScalar(0.85 + random() * 0.4).add(spread.clone().multiplyScalar(0.5 + random() * 0.6)).add(V(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.5)).normalize();
  const n = V(random() - 0.5, random() - 0.5, 1.1).add(spread.multiplyScalar(0.6)).normalize();
  bases.set([p.x, p.y, p.z, k * 0.92], i * 4);
  dirs.set([d.x, d.y, d.z, random()], i * 4);
  ups.set([n.x, n.y, n.z, i % 5 < 2 ? 1 : 0], i * 4);
}
const attr = (a) => instancedBufferAttribute(new THREE.InstancedBufferAttribute(a, 4), 'vec4');
const base = attr(bases);
const dir = attr(dirs);
const up = attr(ups);
const blade = new THREE.PlaneGeometry(1, 1, 4, 6).translate(0, 0.5, 0);
const leaf = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.55 });
const born = smoothstep(0, 1, u.grow.sub(base.w).div(0.07));
const across = normalize(cross(dir.xyz, up.xyz));
const face = normalize(cross(across, dir.xyz));
leaf.positionNode = Fn(() => {
  const g = positionGeometry;
  const y = g.y;
  const round = up.w;
  const wide = sin(y.mul(Math.PI).pow(float(0.9))).max(0).mul(mix(float(0.05), float(0.115), round)).add(0.003);
  const long = mix(float(0.27), float(0.19), round).mul(dir.w.mul(0.5).add(0.75));
  const curl = y.mul(y).mul(-0.24).add(abs(g.x).mul(wide).mul(1.1));
  const shiver = sin(u.time.mul(2.1).add(dir.w.mul(40))).mul(0.045).mul(u.wind).mul(y);
  return base.xyz.add(dir.xyz.mul(y.mul(long)).add(across.mul(g.x.mul(wide).add(shiver.mul(long)))).add(face.mul(curl.mul(long).add(shiver.mul(0.05)))).mul(born));
})();
leaf.normalNode = transformNormalToView(normalize(face.add(across.mul(positionGeometry.x.mul(-0.9))).add(dir.xyz.mul(positionGeometry.y.mul(0.35)))));
leaf.colorNode = Fn(() => {
  const pine = mix(vec3(0.035, 0.1, 0.06), vec3(0.1, 0.2, 0.1), dir.w);
  const olive = mix(vec3(0.16, 0.24, 0.16), vec3(0.32, 0.38, 0.27), dir.w);
  const vein = smoothstep(0.05, 0.015, abs(uv().x.sub(0.5))).mul(0.25);
  const depth = smoothstep(-0.16, 0.2, base.z).mul(0.6).add(0.4); // 안쪽 잎은 어둡게
  return mix(pine, olive, up.w).mul(vein.add(1)).mul(depth);
})();
const leaves = new THREE.Mesh(blade, leaf);
leaves.count = LEAVES;
leaves.frustumCulled = false;
scene.add(leaves);

// ---- 열매: 정해진 자리 + 클릭해서 단 것 ----
const MAX = 420;
const berryData = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
const berryInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); // 돋는 때, 지금 크기, 색
let berryCount = 0;
function addBerry(p, birth, r, tone = 0) {
  const i = berryCount % MAX;
  berryData.setXYZW(i, p.x, p.y, p.z, r);
  berryInfo.setXYZW(i, birth, 0, tone, 0);
  berryCount++;
}
for (let c = 0; c < 26; c++) {
  const k = 0.07 + (c / 25) * 0.9;
  const side = c % 2 ? 1 : -1;
  const at = around(k, side).multiplyScalar(R + (random() - 0.5) * 0.2).setZ(0.15 + random() * 0.05);
  const n = 3 + Math.floor(random() * 4);
  const tone = c % 5 === 3 ? 1 : 0;
  for (let i = 0; i < n; i++) addBerry(at.clone().add(V((random() - 0.5) * 0.13, (random() - 0.5) * 0.13, random() * 0.05)), k * 0.92 + 0.05, 0.026 + random() * 0.014, tone);
}
const FIXED = berryCount;
const bd = instancedDynamicBufferAttribute(berryData, 'vec4');
const bi = instancedDynamicBufferAttribute(berryInfo, 'vec4');
const berry = new THREE.MeshStandardNodeMaterial({ roughness: 0.2, envMap: environment });
berry.positionNode = positionLocal.mul(bd.w).mul(bi.y).add(bd.xyz);
berry.colorNode = mix(vec3(0.42, 0.012, 0.02), vec3(0.62, 0.4, 0.14), bi.z).mul(smoothstep(-1, 0.6, normalLocal.y).mul(0.6).add(0.4));
berry.metalnessNode = bi.z.mul(0.9);
const berries = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), berry);
berries.frustumCulled = false;
scene.add(berries);

// ---- 작은 전구 ----
const glints = Array.from({ length: 90 }, (_, i) => {
  const k = (i + 0.5) / 90;
  const p = around(k, i % 2 ? 1 : -1).multiplyScalar(R + Math.sin(i * 2.4) * 0.17);
  return [p.x, p.y, 0.17 + Math.cos(i * 1.7) * 0.05, k];
}).flat();
const glint = attr(new Float32Array(glints));
const spark = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
spark.positionNode = glint.xyz;
spark.scaleNode = float(0.16).mul(smoothstep(0, 0.08, u.glint.mul(1.1).sub(glint.w)));
spark.colorNode = Fn(() => {
  const r = length(uv().sub(0.5)).mul(2);
  const beat = sin(u.time.mul(1.3).add(glint.w.mul(300))).mul(0.35).add(0.65);
  return vec4(vec3(1, 0.66, 0.3).mul(exp(r.mul(r).mul(-80)).mul(6).add(exp(r.mul(-5)).mul(0.3))).mul(smoothstep(1, 0.6, r)).mul(beat), 1);
})();
const sparks = new THREE.Sprite(spark);
sparks.count = 90;
sparks.frustumCulled = false;
scene.add(sparks);

// ---- 리본 ----
const silk = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.38, envMap: environment, envMapIntensity: 0.6 });
silk.colorNode = mix(vec3(0.42, 0.018, 0.03), vec3(0.62, 0.05, 0.06), smoothstep(0.5, 0.36, abs(uv().y.sub(0.5)))).mul(sin(uv().y.mul(90)).mul(0.03).add(1));
const bow = new THREE.Group();
bow.position.set(0, -R + 0.02, 0.24);
for (const s of [-1, 1]) {
  bow.add(new THREE.Mesh(ribbonGeometry([V(0, 0, 0), V(0.15 * s, 0.11, 0.07), V(0.36 * s, 0.17, 0.05), V(0.45 * s, 0.05, 0), V(0.34 * s, -0.05, -0.03), V(0.14 * s, -0.02, 0), V(0, 0, 0.01)], (k) => 0.07 + 0.13 * Math.sin(k * Math.PI), V(-0.16 * s, 0.62, 0.77).normalize()), silk));
  bow.add(new THREE.Mesh(ribbonGeometry([V(0, 0, 0), V(0.07 * s, -0.16, 0.05), V(0.15 * s, -0.33, 0), V(0.17 * s, -0.5, 0.05), V(0.27 * s, -0.66, 0.02)], (k) => 0.07 + 0.08 * k, V(0.96, 0.2 * s, 0.2).normalize()), silk));
}
const knot = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 14).scale(1, 1.1, 0.75), silk);
knot.position.z = 0.03;
bow.add(knot);
scene.add(bow);

const words = textPlane('Merry\nChristmas', 0.72, '#5d1a1c', { spacing: 1.15 });
scene.add(words.mesh);
const snow = createSnow(u, { count: 1100, box: [8, 5, 2.4], size: 0.02 });
snow.mesh.position.set(0, -2.4, 0.9);
snow.amount.value = 0.55;
scene.add(snow.mesh);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.3, radius: 0.5, threshold: 1, edge: 0.72, grain: 0.03 });

let far = 7;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = fitDistance(camera, 3.4, 3.7);
});
const ray = new THREE.Raycaster();
const front = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.2);
const hit = V(0, 0, 0);
let time;
const pointer = createPointer({
  wheel: (dy) => time.scroll(dy),
  down: (p) => {
    ray.setFromCamera(p, camera);
    if (!ray.ray.intersectPlane(front, hit)) return;
    const r = Math.hypot(hit.x, hit.y);
    if (Math.abs(r - R) > 0.4) return;
    hit.multiplyScalar((R + THREE.MathUtils.clamp(r - R, -0.17, 0.17)) / r).setZ(0.2);
    if (berryCount >= MAX) berryCount = FIXED; // 가득 차면 먼저 단 것부터 바꿈
    for (let i = 0; i < 3; i++) addBerry(hit.clone().add(V((Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1, Math.random() * 0.04)), -1, 0.028 + Math.random() * 0.014, Math.random() < 0.2 ? 1 : 0);
    drawn = Math.max(drawn, berryCount);
  },
});
let drawn = berryCount;
time = createTimeline({ max: 1, seconds: 16, rest: 14, pointer, wheel: 0.0009 });
slider('wind', (v) => { u.wind.value = v; });
const twigs = scene.children.filter((c) => c.name === 'twig');

startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const s = time.step(dt);
  const g = smooth(s, 0, 0.72) * 1.05;
  u.grow.value = g;
  for (const t of twigs) t.geometry.setDrawRange(0, Math.floor((Math.min(1, g + 0.03) * t.userData.total) / 36) * 36);
  berries.count = Math.max(1, drawn);
  for (let i = 0; i < drawn; i++) {
    const want = smooth(g, berryInfo.getX(i), berryInfo.getX(i) + 0.05);
    berryInfo.setY(i, berryInfo.getY(i) + (want - berryInfo.getY(i)) * (1 - Math.exp(-dt * 8)));
  }
  berryData.needsUpdate = berryInfo.needsUpdate = true;
  const tie = smooth(s, 0.7, 0.82);
  bow.scale.setScalar(Math.max(1e-4, tie * (1 + Math.sin(tie * Math.PI) * 0.15)));
  bow.rotation.z = Math.sin(u.time.value * 1.1) * 0.02 * u.wind.value;
  words.opacity.value = smooth(s, 0.8, 0.95) * 0.92;
  u.glint.value = smooth(s, 0.84, 1);
  const yaw = Math.sin(u.time.value * 0.13) * 0.14 + (pointer.inside ? pointer.x * 0.1 : 0);
  camera.position.set(Math.sin(yaw) * far, 0.12, Math.cos(yaw) * far);
  camera.lookAt(0, -0.08, 0);
  camera.updateMatrixWorld();
}, pointer);
window.__time = time.set;
