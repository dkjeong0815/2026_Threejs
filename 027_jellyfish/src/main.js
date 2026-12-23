import * as THREE from 'three/webgpu';
import { Fn, screenUV, uniform, vec2, vec3, vec4, mix, smoothstep, exp, length, hash, instanceIndex, sin, uv, fract, mx_noise_float } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createJellies } from './jelly.js';

const renderer = await createRenderer();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
const uTime = uniform(0);
const uAspect = uniform(1);

// 깊은 물: 위에서 희미하게 스며드는 빛줄기
scene.backgroundNode = Fn(() => {
  const y = screenUV.y;
  const x = screenUV.x.sub(0.5).mul(uAspect);
  const base = mix(vec3(0.012, 0.034, 0.062), vec3(0.001, 0.003, 0.009), smoothstep(0, 0.95, y));
  const fan = x.sub(0.12).div(y.add(0.55));
  const ray = mx_noise_float(vec2(fan.mul(7).add(uTime.mul(0.05)), uTime.mul(0.08))).mul(0.5).add(0.5);
  return base.add(vec3(0.05, 0.095, 0.14).mul(ray.mul(ray)).mul(exp(y.mul(-3))).mul(exp(fan.mul(fan).mul(-2))).mul(0.6));
})();

const jellies = createJellies();
scene.add(jellies.group);

// 떠다니는 작은 알갱이
const dust = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const r = (n) => hash(instanceIndex.add(n));
dust.positionNode = vec3(
  r(0).sub(0.5).mul(16).add(sin(uTime.mul(0.2).add(r(9).mul(20))).mul(0.3)),
  fract(r(500).add(uTime.mul(r(77).mul(0.006).add(0.002)))).sub(0.5).mul(10),
  r(1000).mul(-9).add(4),
);
dust.scaleNode = r(1500).mul(0.022).add(0.008);
dust.colorNode = Fn(() => vec4(vec3(0.5, 0.7, 0.9).mul(smoothstep(0.5, 0, length(uv().sub(0.5)))).mul(r(2000).mul(0.3).add(0.04)), 1))();
const motes = new THREE.Sprite(dust);
motes.count = 420;
motes.frustumCulled = false;
scene.add(motes);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.42, radius: 0.75, threshold: 0.35, edge: 0.5, grain: 0.07 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  uAspect.value = aspect;
  camera.position.set(0, 0, Math.max(9, 9 / Math.sqrt(aspect)));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
});
const pointer = createPointer();
let glow = 1;
slider('glow', (v) => { glow = v; });
slider('count', (v) => jellies.setCount(v));

const ray = new THREE.Raycaster();
const nearest = new THREE.Vector3();
/** 마우스가 가리키는 시선에서 멀어지는 방향. 가까울수록 김 */
const flee = (position, out) => {
  out.set(0, 0, 0);
  if (!pointer.inside || pointer.idle > 2.5) return;
  ray.ray.closestPointToPoint(position, nearest);
  out.copy(position).sub(nearest);
  const d = out.length();
  out.multiplyScalar(Math.exp(-((d / 1.5) ** 2)) / Math.max(d, 0.05));
};
startLoop(renderer, pipeline, (dt) => {
  uTime.value += dt;
  ray.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
  jellies.update(dt, flee, glow);
}, pointer);
