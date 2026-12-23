// 상자 — open(0 닫힘 · 1 다 열림) 하나로 리본이 풀리고, 뚜껑이 들리고, 빛이 글자가 됩니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec3, vec4, float, uv, positionLocal, positionWorld, normalWorld, instancedDynamicBufferAttribute, instancedBufferAttribute, mix, smoothstep, sin, cos, exp, length, abs, max,
} from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createSnow, createEnvironment, fitDistance, loadFont, sampleText, ribbonGeometry, mulberry, smooth, V } from './kit.js';

const W = 1.36; // 상자 폭
const H = 1.02;
const BAND = 0.2;
const COUNT = 12000;
const random = mulberry(61);
const renderer = await createRenderer();
renderer.toneMapping = THREE.NeutralToneMapping;
await loadFont();
const { scene, camera, u } = createStudio({ sky: '#5f1a1e', glow: '#c98f80', shade: [2, 0.95, 1.2], shadeAt: [0.25, 0], soil: 0.55 });
const open = uniform(0);
const power = uniform(1);
const inside = uniform(0); // 상자에서 새어 나오는 빛
const environment = createEnvironment(renderer, '#3a1f1c', [[3, 6, [-6, 5, 5], '#fff0dc', 4], [2, 5, [7, 2, 3], '#ffd2b0', 1.8], [6, 2, [0, 8, 0], '#ffffff', 1.5]]);
const hemi = new THREE.HemisphereLight('#fff6ee', '#8a4a42', 1.7);
const key = new THREE.DirectionalLight('#fff0dd', 2.3);
key.position.set(-3, 5, 4);
scene.add(hemi, key);

// ---- 상자 ----
const paper = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, side: THREE.DoubleSide });
paper.colorNode = Fn(() => {
  const p = positionLocal;
  const shade = smoothstep(-0.1, 0.8, p.y).mul(0.22).add(0.78);
  const lit = vec3(1, 0.6, 0.25).mul(inside).mul(smoothstep(0.1, 1, p.y)).mul(smoothstep(W * 0.5 - 0.02, W * 0.5 - 0.05, max(abs(p.x), abs(p.z))));
  return vec3(0.83, 0.79, 0.72).mul(shade).add(lit);
})();
const wallGeo = [];
for (let i = 0; i < 4; i++) {
  const g = new THREE.BoxGeometry(W, H, 0.03).translate(0, H / 2, W / 2 - 0.015).rotateY((i * Math.PI) / 2);
  wallGeo.push(g);
  scene.add(new THREE.Mesh(g, paper));
}
const bottom = new THREE.Mesh(new THREE.BoxGeometry(W, 0.03, W), paper);
bottom.position.y = 0.02;
scene.add(bottom);
const lid = new THREE.Group();
scene.add(lid);
const LID = 0.24;
const cover = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 });
cover.colorNode = vec3(0.86, 0.82, 0.75).mul(smoothstep(-0.2, 0.5, normalWorld.y).mul(0.12).add(0.88)).add(vec3(1, 0.55, 0.2).mul(inside).mul(smoothstep(0, -0.8, normalWorld.y)).mul(0.6));
const top = new THREE.Mesh(new RoundedBoxGeometry(W + 0.1, LID, W + 0.1, 3, 0.018), cover);
lid.add(top);

const silk = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.34, envMap: environment, envMapIntensity: 0.55 });
silk.colorNode = mix(vec3(0.36, 0.008, 0.02), vec3(0.56, 0.03, 0.045), smoothstep(0.5, 0.34, abs(uv().y.sub(0.5))));
const flatSilk = new THREE.MeshStandardMaterial({ color: '#b3202c', roughness: 0.34, envMap: environment, envMapIntensity: 0.55 });
// 뚜껑 위 십자와 옆면의 띠
const cross = [new THREE.BoxGeometry(W + 0.12, LID + 0.014, BAND), new THREE.BoxGeometry(BAND, LID + 0.014, W + 0.12)].map((g) => {
  const m = new THREE.Mesh(g, flatSilk);
  lid.add(m);
  return m;
});
const sides = Array.from({ length: 4 }, (_, i) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(BAND, H, 0.01).translate(0, H / 2, W / 2 + 0.006).rotateY((i * Math.PI) / 2), flatSilk);
  scene.add(m);
  return m;
});

// ---- 매듭: 묶인 모양과 바닥에 흘러내린 모양 사이를 오감 ----
const Y = H + LID;
const strands = [];
function strand(tied, loose, wTied, dirTied) {
  const geometry = ribbonGeometry(tied, wTied, dirTied, 70);
  const mesh = new THREE.Mesh(geometry, silk);
  mesh.frustumCulled = false;
  scene.add(mesh);
  strands.push({ tied, loose, wTied, dirTied, geometry });
}
for (const s of [-1, 1]) {
  strand(
    [V(0, Y, 0), V(0.17 * s, Y + 0.17, 0.03), V(0.4 * s, Y + 0.33, 0.05), V(0.58 * s, Y + 0.22, 0.02), V(0.44 * s, Y + 0.08, 0), V(0.19 * s, Y + 0.04, 0), V(0, Y + 0.03, 0.01)],
    [V(0.86 * s, 0.03, 0.55), V(1.0 * s, 0.1, 0.72), V(1.18 * s, 0.03, 0.62), V(1.36 * s, 0.09, 0.74), V(1.5 * s, 0.025, 0.95), V(1.7 * s, 0.06, 0.86), V(1.86 * s, 0.02, 1.02)],
    (k) => 0.08 + 0.17 * Math.sin(k * Math.PI), V(0, 0.28, 0.96).normalize(),
  );
  strand(
    [V(0, Y + 0.02, 0.02), V(0.1 * s, Y + 0.07, 0.17), V(0.21 * s, Y + 0.03, 0.36), V(0.27 * s, Y + 0.05, 0.56), V(0.32 * s, Y - 0.02, 0.76), V(0.34 * s, Y - 0.18, 0.8), V(0.38 * s, Y - 0.36, 0.83)],
    [V(0.3 * s, 0.03, 0.95), V(0.42 * s, 0.11, 1.12), V(0.36 * s, 0.03, 1.3), V(0.52 * s, 0.08, 1.42), V(0.74 * s, 0.025, 1.38), V(0.84 * s, 0.07, 1.52), V(1.05 * s, 0.02, 1.6)],
    (k) => 0.09 + 0.09 * Math.min(1, k * 2.5), V(0.95, 0.05 * s, -0.25 * s).normalize(),
  );
}
const knot = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16).scale(1.05, 0.85, 1.05), flatSilk);
scene.add(knot);
const flat = V(0.35, 0, -0.94).normalize();
let shown = -1;
function tieRibbon(k) {
  if (Math.abs(k - shown) < 1e-4) return;
  shown = k;
  strands.forEach(({ tied, loose, wTied, dirTied, geometry }, n) => {
    const pts = tied.map((p, i) => {
      // 안쪽부터 풀리며 상자 밖으로 포물선을 그림
      const q = smooth(k * 1.35 - (i / tied.length) * 0.35, 0, 1);
      const at = p.clone().lerp(loose[i], q);
      at.y = p.y + (loose[i].y - p.y) * q * q + Math.sin(q * Math.PI) * 0.18;
      const push = Math.sin(q * Math.PI) * 0.4;
      at.x += Math.sign(loose[i].x) * push * (n % 2 ? 0.3 : 1);
      at.z += push * 0.6;
      return at;
    });
    const d = dirTied.clone().lerp(flat, k).normalize();
    ribbonGeometry(pts, (t) => THREE.MathUtils.lerp(wTied(t), 0.17, k), d, 70, geometry);
  });
}

// ---- 빛의 입자: 상자 안 → 글자 ----
const seeds = instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from({ length: COUNT * 4 }, random), 4), 'vec4');
const goalAttr = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2);
const goal = instancedDynamicBufferAttribute(goalAttr, 'vec2');
let words = 'Merry Christmas';
const write = () => { goalAttr.array.set(sampleText(words, COUNT, 3.3, 0.62, mulberry(5))); goalAttr.needsUpdate = true; };
write();
const motes = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const fly = smoothstep(0, 1, open.sub(seeds.x.mul(0.2).add(0.5)).div(0.28));
motes.positionNode = Fn(() => {
  const k = fly;
  const from = vec3(seeds.y.sub(0.5).mul(W * 0.8), seeds.z.mul(0.5).add(0.15), seeds.w.sub(0.5).mul(W * 0.8));
  const to = vec3(goal.x, goal.y.add(2.52), seeds.w.sub(0.5).mul(0.07));
  const breath = vec3(sin(u.time.mul(0.9).add(seeds.y.mul(6.3))), cos(u.time.mul(1.1).add(seeds.z.mul(6.3))), 0).mul(0.008);
  const swirl = sin(k.mul(Math.PI)).mul(0.5);
  const turn = seeds.y.mul(6.28).add(k.mul(7));
  return vec3(mix(from.x, to.x, k.mul(k)), mix(from.y, to.y, k), mix(from.z, to.z, k)).add(vec3(cos(turn).mul(swirl), 0, sin(turn).mul(swirl))).add(breath);
})();
motes.scaleNode = seeds.z.mul(0.016).add(0.014).mul(smoothstep(0.42, 0.55, open));
motes.colorNode = Fn(() => {
  const r = length(uv().sub(0.5)).mul(2);
  const blink = sin(u.time.mul(seeds.w.mul(2).add(1)).add(seeds.x.mul(40))).mul(0.3).add(0.8);
  return vec4(mix(vec3(1, 0.62, 0.28), vec3(1, 0.86, 0.66), seeds.y).mul(smoothstep(1, 0.2, r)).mul(blink).mul(power).mul(0.58), 1);
})();
const dust = new THREE.Sprite(motes);
dust.count = COUNT;
dust.frustumCulled = false;
scene.add(dust);

// 상자 위로 퍼지는 빛기둥
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, W * 0.46, 2.3, 48, 1, true).translate(0, H + 1.1, 0), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
beam.material.colorNode = Fn(() => {
  const n = abs(normalWorld.z); // 옆 가장자리가 부드럽게
  const up = uv().y.oneMinus();
  return vec4(vec3(1, 0.55, 0.24).mul(up.mul(up)).mul(smoothstep(0.15, 1, n).pow(1.6)).mul(inside).mul(0.2), 1);
})();
scene.add(beam);
const glowCard = new THREE.Sprite(new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
glowCard.material.colorNode = vec4(vec3(1, 0.56, 0.22).mul(exp(length(uv().sub(0.5)).mul(-8)).mul(smoothstep(0.5, 0.15, length(uv().sub(0.5))))).mul(inside).mul(0.75), 1);
glowCard.position.y = H + 0.05;
glowCard.scale.set(4.4, 3, 1);
scene.add(glowCard);
const lamp = new THREE.PointLight('#ff9a44', 0, 5, 1.6);
lamp.position.set(0, H * 0.75, 0);
scene.add(lamp);

const snow = createSnow(u, { count: 700, box: [9, 4.8, 5], size: 0.018, opacity: 0.55 });
snow.amount.value = 1;
scene.add(snow.mesh);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.4, radius: 0.65, threshold: 0.95, edge: 0.6, grain: 0.03 });

let far = 8;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = fitDistance(camera, 3.9, 3.9);
});
let target = 0;
let value = 0;
let held = 0;
const toggle = () => { target = target ? 0 : 1; held = 0; };
const pointer = createPointer({ up: toggle });
slider('glow', (v) => { power.value = v; });
$('text').value = words;
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  words = $('text').value.trim() || words;
  $('text').blur();
  write();
  target = 1;
  value = Math.min(value, 0.48);
  held = 0;
});
const SKY = [['#5f1a1e', '#c98f80'], ['#16090b', '#5a2420']].map((c) => c.map((v) => new THREE.Color(v)));

startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  held += dt;
  if (target === 0 && held > 4 && pointer.idle > 4) toggle(); // 가만히 두면 스스로 열리고 닫힘
  if (target === 1 && held > 20 && pointer.idle > 8) toggle();
  value = THREE.MathUtils.clamp(value + Math.sign(target - value) * dt * (target ? 0.19 : 0.34), 0, 1);
  if (Math.abs(target - value) < 0.004) value = target;
  open.value = value;
  const untie = smooth(value, 0, 0.36);
  tieRibbon(untie);
  knot.position.set(0, Y + 0.05 + untie * 0.02, 0);
  knot.scale.setScalar(Math.max(1e-4, 1 - smooth(value, 0.03, 0.12)));
  const strip = smooth(value, 0.14, 0.34);
  for (const m of sides) m.scale.y = Math.max(1e-4, 1 - strip);
  cross[0].scale.x = cross[1].scale.z = Math.max(1e-4, 1 - smooth(value, 0.08, 0.24));
  cross[0].visible = cross[1].visible = value < 0.24;
  const raise = smooth(value, 0.34, 0.6);
  const lean = smooth(value, 0.42, 0.64);
  lid.position.set(1.3 * lean, H + LID / 2 - 0.02 + Math.sin(raise * Math.PI) * 0.85 - 0.5 * lean, -0.12 * lean);
  lid.rotation.z = -1.13 * lean;
  const light = smooth(value, 0.38, 0.7) * power.value * (1 + Math.sin(u.time.value * 1.7) * 0.05);
  inside.value = light;
  lamp.intensity = light * 7;
  hemi.intensity = 1.7 - 1.2 * smooth(value, 0.4, 0.8);
  key.intensity = 2.3 - 1.7 * smooth(value, 0.4, 0.8);
  u.warm.value.setRGB(0.16, 0.055, 0.02).multiplyScalar(light);
  const night = smooth(value, 0.36, 0.8);
  u.sky.value.copy(SKY[0][0]).lerp(SKY[1][0], night);
  u.glow.value.copy(SKY[0][1]).lerp(SKY[1][1], night);
  const yaw = -0.32 + night * 0.24 + Math.sin(u.time.value * 0.11) * 0.09;
  camera.position.set(Math.sin(yaw) * far, 2.75, Math.cos(yaw) * far);
  camera.lookAt(0, 1.38, 0);
  camera.updateMatrixWorld();
}, pointer);
window.__open = (v) => { value = target = v; held = 0; pointer.idle = 0; };
