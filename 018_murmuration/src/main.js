import * as THREE from 'three/webgpu';
import { Fn, screenUV, vec2, vec3, float, mix, smoothstep, exp, uniform, mx_noise_float, mx_fractal_noise_float } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createFlock } from './flock.js';

const renderer = await createRenderer({ webgpuOnly: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
const uTime = uniform(0);
const uAspect = uniform(1);

/** 해가 진 뒤의 회색 하늘. 새의 색도 같은 식을 써서 멀수록 녹아듦 */
const sky = Fn(() => {
  const y = screenUV.y;
  const x = screenUV.x.sub(0.5).mul(uAspect);
  const base = mix(vec3(0.2, 0.215, 0.24), vec3(0.62, 0.625, 0.63), smoothstep(0.0, 0.84, y));
  const glow = exp(vec2(x.mul(0.7), y.sub(0.9).mul(2)).length().mul(-2.6)).mul(0.3);
  const cloud = mx_fractal_noise_float(vec3(x.mul(1.1).add(uTime.mul(0.006)), y.mul(4.2), 0), 4).mul(0.05);
  return base.add(vec3(1, 0.97, 0.92).mul(glow)).add(cloud);
});
scene.backgroundNode = Fn(() => {
  // 아래쪽 먼 들판과 나무 능선
  const x = screenUV.x.sub(0.5).mul(uAspect);
  const line = (h, f, s) => float(1).sub(h).sub(mx_noise_float(vec2(x.mul(f), s)).mul(0.012)).sub(mx_noise_float(vec2(x.mul(f * 14), s)).mul(0.005));
  const far = smoothstep(0, 0.004, screenUV.y.sub(line(0.085, 2.2, 3)));
  const near = smoothstep(0, 0.003, screenUV.y.sub(line(0.045, 1.4, 9)));
  return mix(mix(sky(), vec3(0.2, 0.205, 0.215), far), vec3(0.035, 0.036, 0.04), near);
})();

const flock = createFlock(sky);
scene.add(flock.mesh);
await flock.init(renderer);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.45, grain: 0.09 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  uAspect.value = aspect;
  camera.position.set(0, -2.6, Math.max(20, 24 / Math.sqrt(aspect)));
  camera.lookAt(0, 0.1, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
});

const ray = new THREE.Raycaster();
const pointer = createPointer({
  move: (p) => {
    ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
    flock.u.hawkFrom.value.copy(ray.ray.origin);
    flock.u.hawkDir.value.copy(ray.ray.direction);
  },
});
slider('count', (v) => flock.setCount(v));
slider('cohesion', (v) => { flock.u.cohesion.value = v; });

startLoop(renderer, pipeline, (dt) => {
  uTime.value += dt;
  // 매는 마우스가 움직이는 동안 나타났다가 멈추면 떠남
  const want = pointer.inside && pointer.idle < 1.2 ? (pointer.down ? 2 : 1) : 0;
  flock.u.hawk.value += (want - flock.u.hawk.value) * (1 - Math.exp(-dt * 5));
  flock.step(renderer, Math.min(dt, 1 / 30));
}, pointer);

/** 디버그: 떼의 크기와 잘못된 값의 개수 */
window.__stats = async () => {
  const d = new Float32Array(await renderer.getArrayBufferAsync(flock.buffer.value));
  let far = 0, bad = 0;
  for (let i = 0; i < flock.u.count.value * 4; i += 4) {
    const r = Math.hypot(d[i], d[i + 1], d[i + 2]);
    if (!Number.isFinite(r)) bad++;
    else far = Math.max(far, r);
  }
  return { far: +far.toFixed(1), bad };
};
