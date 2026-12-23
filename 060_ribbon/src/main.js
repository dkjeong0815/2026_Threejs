// 비단 리본 한 줄이 허공을 감아 돌며 트리가 됩니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, mix, smoothstep, sin, cos, fract, length, abs, screenUV, positionWorld, faceDirection, normalView, positionViewDirection,
  pass, reflector, mx_noise_float, instancedBufferAttribute, saturation, attribute, cameraPosition, output, transformNormalToView, normalLocal, dot,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { createTimeline, mulberry, smooth } from './time.js';
import { createPath, HEIGHT } from './path.js';
import { createCloth } from './cloth.js';

const random = mulberry(60);
const renderer = await createRenderer();
renderer.toneMapping = THREE.AgXToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
const u = {
  time: uniform(0),
  front: uniform(new THREE.Color()),
  back: uniform(new THREE.Color()),
  hem: uniform(new THREE.Color()),
  done: uniform(0),
};

// ---- 촬영장의 조명판: 비단에 비치는 것은 이것뿐 ----
const studio = new THREE.Scene();
studio.background = new THREE.Color(0.006, 0.005, 0.005);
const panel = (w, h, x, y, z, color, power) => {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...color).multiplyScalar(power), side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.position.set(x, y, z);
  mesh.lookAt(0, 0, 0);
  studio.add(mesh);
};
panel(2.2, 9, -7, 2, 3.5, [1, 0.93, 0.84], 11);
panel(1.1, 8, 7.5, 1.5, 1, [1, 0.8, 0.6], 9);
panel(7, 3, 0, 8, 1, [1, 0.96, 0.9], 5);
panel(1.4, 6, 4, 1, -7, [1, 0.72, 0.45], 8);
panel(1.2, 6, -5, 1, -6, [0.7, 0.82, 1], 4);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(studio, 0.015).texture;
scene.environmentIntensity = 0.5;

const key = new THREE.SpotLight(new THREE.Color(1, 0.9, 0.76), 120, 30, 0.42, 0.7, 2);
key.position.set(-4.2, 7.6, 5.4);
key.target.position.set(0, 1.7, 0);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 4;
key.shadow.camera.far = 16;
key.shadow.bias = -0.0008;
key.shadow.normalBias = 0.012;
key.shadow.radius = 5;
const rim = new THREE.SpotLight(new THREE.Color(1, 0.66, 0.36), 90, 30, 0.5, 0.8, 2);
rim.position.set(4.6, 4.6, -5.2);
rim.target.position.set(0, 1.8, 0);
scene.add(key, key.target, rim, rim.target);

// ---- 비단 ----
const path = createPath();
const cloth = createCloth(path);
const silk = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, roughness: 0.4, sheen: 1, sheenRoughness: 0.35 });
const across = uv().y;
const along = uv().x;
const thread = mx_noise_float(vec2(along.mul(3), across.mul(170))).mul(0.5).add(mx_noise_float(vec2(along.mul(9), across.mul(420))).mul(0.5)); // 길이 방향으로 흐르는 올
const hem = smoothstep(0.9, 0.93, across.abs());
const tint = mix(u.back, u.front, faceDirection.mul(0.5).add(0.5));
silk.colorNode = Fn(() => {
  // 끝은 제비 꼬리로 자름
  along.sub(across.abs().oneMinus().mul(0.17)).lessThan(0).discard();
  const seam = smoothstep(0.012, 0.0, across.abs().sub(0.915).abs());
  return mix(tint.mul(nook.mul(0.6).add(0.4)).mul(thread.mul(0.16).add(1)), u.hem, hem.mul(0.85)).mul(seam.mul(-0.45).add(1));
})();
silk.roughnessNode = float(0.4).add(thread.mul(0.07)).sub(hem.mul(0.12));
silk.metalnessNode = mix(float(0.72), float(0.95), hem);
silk.sheenNode = tint.mul(0.2);
silk.normalNode = Fn(() => {
  // 손으로 쥐었던 듯한 잔주름
  const fold = (s) => mx_noise_float(vec2(s.x.mul(1.9).add(s.y.mul(0.35)), s.y.mul(0.3))).mul(0.5).add(mx_noise_float(vec2(s.x.mul(4.2).sub(s.y.mul(0.9)), s.y.mul(0.4).add(7))).mul(0.1));
  const e = 0.01;
  const s = vec2(along, across);
  const dx = fold(s.add(vec2(e, 0))).sub(fold(s.sub(vec2(e, 0)))).div(e * 2);
  const n = transformNormalToView(normalLocal);
  const t = transformNormalToView(attribute('flow', 'vec3'));
  return n.add(t.mul(dx.mul(0.075))).normalize().mul(faceDirection);
})();
const outward = normalLocal.normalize().mul(faceDirection).xz.dot(positionWorld.xz.normalize());
const nook = mix(smoothstep(-0.3, 0.4, outward).mul(0.76).add(0.24), float(1), smoothstep(1.9, 2.4, length(positionWorld.xz))); // 감긴 안쪽은 그늘
silk.aoNode = nook;
// 새틴의 광택: 올과 직각으로 길게 퍼지는 빛띠
silk.emissiveNode = Fn(() => {
  const t = attribute('flow', 'vec3').normalize();
  const n = normalLocal.normalize().mul(faceDirection);
  const v = cameraPosition.sub(positionWorld).normalize();
  const band = (dir, tight) => {
    const l = vec3(...new THREE.Vector3(...dir).normalize().toArray());
    const h = l.add(v).normalize();
    const th = dot(t, h).add(thread.mul(0.05));
    return th.mul(th).oneMinus().max(0).pow(tight).mul(dot(n, l).max(0).pow(0.7)).mul(dot(n, h).max(0).pow(3));
  };
  const lustre = vec3(1, 0.93, 0.82).mul(band([-4.2, 3.6, 5.4], 60).mul(0.62).add(band([-4.2, 3.6, 5.4], 9).mul(0.16)))
    .add(vec3(1, 0.8, 0.58).mul(band([6, 2, 3], 46).mul(0.5)))
    .add(vec3(1, 0.7, 0.42).mul(band([4.6, 2.6, -5.2], 30).mul(0.6)));
  return lustre.mul(tint.mul(1.25).add(0.05)).mul(nook);
})();
silk.outputNode = vec4(output.rgb.mul(smoothstep(-7.4, -5.2, positionWorld.x)), output.a); // 꼬리는 어둠 속으로
const ribbon = new THREE.Mesh(cloth.geometry, silk);
ribbon.frustumCulled = false;
ribbon.castShadow = ribbon.receiveShadow = true;
scene.add(ribbon);

// ---- 꼭대기의 별 ----
const starShape = new THREE.BufferGeometry();
{
  const v = [];
  const tip = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 + Math.PI / 2; const r = i % 2 ? 0.42 : 1; return [Math.cos(a) * r, Math.sin(a) * r, 0]; });
  tip.forEach((a, i) => { const b = tip[(i + 1) % 10]; v.push(0, 0, 0.36, ...a, ...b, 0, 0, -0.36, ...b, ...a); });
  starShape.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  starShape.computeVertexNormals();
}
const star = new THREE.Mesh(starShape, new THREE.MeshPhysicalNodeMaterial({ color: new THREE.Color(1, 0.7, 0.32), metalness: 1, roughness: 0.22, emissive: new THREE.Color(0.2, 0.1, 0.025) }));
star.castShadow = true;
star.position.set(0, HEIGHT + 0.24, 0);
scene.add(star);

// ---- 검은 유리 바닥 ----
const mirror = reflector({ resolutionScale: 0.6, generateMipmaps: true, bounces: false });
mirror.target.rotateX(-Math.PI / 2);
scene.add(mirror.target);
const glass = new THREE.MeshBasicNodeMaterial();
glass.colorNode = Fn(() => {
  const d = length(positionWorld.xz);
  const ripple = vec2(mx_noise_float(positionWorld.xz.mul(1.3)), mx_noise_float(positionWorld.xz.mul(1.3).add(9))).mul(0.0035);
  const sum = vec3(0).toVar();
  for (let i = 0; i < 12; i++) {
    const a = float(i * 2.4);
    sum.addAssign(mirror.sample(mirror.uvNode.add(ripple).add(vec2(cos(a), sin(a)).mul(0.0012 * Math.sqrt(i + 0.5)))).rgb);
  }
  const slant = float(1).sub(dot(normalView, positionViewDirection).abs()).pow(2).mul(0.75).add(0.16);
  return sum.div(12).mul(slant).mul(smoothstep(8, 2, d)).add(vec3(0.011, 0.007, 0.0045).mul(smoothstep(6, 0, d)));
})();
glass.transparent = true;
glass.opacityNode = smoothstep(15, 5, length(positionWorld.xz)); // 멀리서는 어둠에 녹음
const floor = new THREE.Mesh(new THREE.CircleGeometry(26, 64), glass);
floor.rotateX(-Math.PI / 2);
scene.add(floor);

// ---- 뒤쪽의 은은한 빛 ----
scene.backgroundNode = Fn(() => {
  const d = length(screenUV.sub(vec2(0.52, 0.5)).mul(vec2(1.5, 1)));
  return mix(vec3(0.05, 0.03, 0.019), vec3(0.0035, 0.003, 0.0035), smoothstep(0, 0.72, d).pow(0.7));
})();

// ---- 금가루 ----
const MOTES = 260;
const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(MOTES * 4).map(() => random()), 4), 'vec4');
const mote = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
mote.positionNode = Fn(() => {
  const rise = fract(seed.y.add(u.time.mul(seed.w.mul(0.016).add(0.008))));
  const a = seed.x.mul(6.283).sub(u.time.mul(seed.z.mul(0.12).add(0.05)));
  const r = mix(float(0.7), float(3.6), seed.z.pow(0.7)).mul(rise.mul(-0.45).add(1));
  return vec3(cos(a).mul(r), rise.mul(5.2), sin(a).mul(r));
})();
mote.scaleNode = seed.w.pow(4).mul(0.03).add(0.009);
mote.colorNode = Fn(() => {
  const r = length(uv().sub(0.5)).mul(2);
  const rise = fract(seed.y.add(u.time.mul(seed.w.mul(0.016).add(0.008))));
  const wink = sin(u.time.mul(seed.x.mul(2.4).add(0.8)).add(seed.z.mul(60))).mul(0.5).add(0.5).pow(5);
  return vec3(1, 0.68, 0.32).mul(smoothstep(1, 0.3, r)).mul(wink.mul(2.6).add(0.1)).mul(smoothstep(0, 0.1, rise)).mul(smoothstep(1, 0.8, rise)).mul(u.done.mul(0.75).add(0.25));
})();
const motes = new THREE.Sprite(mote);
motes.count = MOTES;
motes.frustumCulled = false;
scene.add(motes);

// ---- 후처리 ----
const beauty = pass(scene, camera).getTextureNode();
const glow = bloom(beauty, 0.3, 0.65, 0.85);
const pipeline = new THREE.RenderPipeline(renderer);
const vignette = smoothstep(1.25, 0.3, length(screenUV.sub(0.5).mul(vec2(1.2, 1))));
pipeline.outputNode = film(vec4(saturation(beauty.rgb.add(glow.rgb), 1.2).max(0).mul(1.06).pow(vec3(1.2)).mul(mix(float(0.5), float(1), vignette)), 1), float(0.026));

// ---- 비단의 빛깔 ----
const SILKS = [
  { name: '금빛', front: [0.9, 0.52, 0.17], back: [0.62, 0.27, 0.07], hem: [1, 0.76, 0.4] },
  { name: '진홍', front: [0.56, 0.012, 0.022], back: [0.8, 0.5, 0.2], hem: [1, 0.72, 0.36] },
  { name: '전나무', front: [0.012, 0.15, 0.075], back: [0.78, 0.52, 0.22], hem: [1, 0.74, 0.38] },
  { name: '달빛', front: [0.72, 0.76, 0.84], back: [0.42, 0.5, 0.66], hem: [0.95, 0.95, 1] },
];
let chosen = 0;
const shade = SILKS.map((s) => ({ front: new THREE.Color(...s.front), back: new THREE.Color(...s.back), hem: new THREE.Color(...s.hem) }));
for (const k of ['front', 'back', 'hem']) u[k].value.copy(shade[0][k]);
$('silk').addEventListener('click', () => {
  chosen = (chosen + 1) % SILKS.length;
  $('silk').textContent = `비단: ${SILKS[chosen].name}`;
});

// ---- 조작 ----
let time;
let wind = 1;
const gust = { x: 0, y: 2, z: 0, dx: 0, dy: 0, dz: 0, burst: 0 };
const ray = new THREE.Raycaster();
const wall = new THREE.Plane();
const spot = new THREE.Vector3();
const right = new THREE.Vector3();
const turn = { a: 0, v: 0, h: 0 };
const pointer = createPointer({
  wheel: (dy) => time.scroll(dy),
  move: (p, d) => {
    if (p.down) {
      turn.v = -d.dx * 1.6;
      turn.a += turn.v;
      turn.h = THREE.MathUtils.clamp(turn.h - d.dy * 1.4, -0.7, 2.2);
      return;
    }
    // 마우스가 지나간 쪽으로 바람이 붊
    camera.getWorldDirection(wall.normal).negate();
    wall.constant = -wall.normal.dot(spot.set(0, 2, 0));
    ray.setFromCamera(p, camera);
    if (!ray.ray.intersectPlane(wall, spot)) return;
    gust.x = spot.x + wall.normal.x * 0.8;
    gust.y = spot.y;
    gust.z = spot.z + wall.normal.z * 0.8;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    const k = 1100;
    gust.dx = THREE.MathUtils.clamp(gust.dx + right.x * d.dx * k, -120, 120);
    gust.dz = THREE.MathUtils.clamp(gust.dz + right.z * d.dx * k, -120, 120);
    gust.dy = THREE.MathUtils.clamp(gust.dy + d.dy * k, -90, 90);
  },
  up: (p) => { if (p.moved < 0.02) gust.burst = 24; },
});
time = createTimeline({ max: 1, seconds: 24, rest: 18, pointer, wheel: 0.0007 });
slider('wind', (v) => { wind = v; });

let far = 13;
let tall = 0;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  far = 12.9 * Math.max(1, 0.8 / aspect);
  tall = aspect < 1 ? 1 : 0;
});
const headAt = (s) => path.total - path.winding - 5.2 + (path.winding + 5.2) * s;
const swing = { x: 0, y: 0 };
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  const s = time.step(dt);
  const fade = Math.exp(-dt * 3.2);
  gust.dx *= fade;
  gust.dy *= fade;
  gust.dz *= fade;
  gust.burst *= Math.exp(-dt * 4);
  for (let i = 0; i < 2; i++) cloth.step(dt / 2, t + (i * dt) / 2, headAt(s), wind, gust);
  cloth.draw();
  for (const k of ['front', 'back', 'hem']) u[k].value.lerp(shade[chosen][k], 1 - Math.exp(-dt * 3));
  const lit = smooth(s, 0.95, 1);
  u.done.value = lit;
  star.scale.setScalar(Math.max(0.0001, 0.24 * (1 + 0.25 * Math.sin(lit * Math.PI)) * lit));
  star.rotation.y = turn.a + Math.sin(t * 0.5) * 0.55 + (1 - lit) * 5; // 늘 얼굴이 보이게 좌우로만

  const k = 1 - Math.exp(-dt * 2);
  if (!pointer.down) { turn.a += turn.v; turn.v *= Math.exp(-dt * 3.5); }
  swing.x += ((pointer.inside ? pointer.x : 0) - swing.x) * k;
  swing.y += ((pointer.inside ? pointer.y : 0) - swing.y) * k;
  const a = turn.a + Math.sin(t * 0.08) * 0.16 + swing.x * 0.05;
  const dist = far * (1.06 - 0.06 * smooth(s, 0, 1));
  camera.position.set(Math.sin(a) * dist, 1.75 + turn.h - swing.y * 0.12, Math.cos(a) * dist);
  camera.lookAt(0, 1.8 - tall * 0.25, 0);
  camera.updateMatrixWorld();
}, pointer);
cloth.reset(headAt(0));
cloth.normals();
window.__time = (v) => { time.set(v); cloth.reset(headAt(v)); };
document.body.classList.add('ready');
window.__ready = true;
