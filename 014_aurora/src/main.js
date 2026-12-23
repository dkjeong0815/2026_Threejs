import * as THREE from 'three/webgpu';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createSky } from './sky.js';

const renderer = await createRenderer({ antialias: false, maxPixelRatio: 1 }); // 픽셀마다 계산이 많아 해상도를 1배로 제한
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10);
const sky = createSky();
scene.add(fullscreen(sky.color));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.35, radius: 0.8, threshold: 0.45, edge: 0.65 });
onResize(renderer, (aspect) => { sky.u.aspect.value = aspect; });

// 색: 한 번에 한 가지 색만. 위로 갈수록 이웃한 색으로 살짝 기울어짐
let hue = 0.42;
let hueTarget = hue;
slider('hue', (v) => { hueTarget = v; });
slider('gain', (v) => { sky.u.gain.value = v; });

const pointer = createPointer({
  move: (p) => sky.aim(p.x, p.y),
  wheel: (delta) => {
    hueTarget += delta * 0.00025;
    $('hue').value = THREE.MathUtils.euclideanModulo(hueTarget, 1);
  },
});

startLoop(renderer, pipeline, (dt) => {
  sky.u.time.value += dt;
  hue += (hueTarget - hue) * (1 - Math.exp(-dt * 4));
  const h = THREE.MathUtils.euclideanModulo(hue, 1);
  sky.u.low.value.setHSL(h, 0.75, 0.5);
  sky.u.high.value.setHSL((h + 0.13) % 1, 0.7, 0.42);
  const want = pointer.inside && pointer.idle < 3 ? 1 : 0;
  sky.u.push.value += (want - sky.u.push.value) * (1 - Math.exp(-dt * (want ? 2.5 : 0.8)));
}, pointer);
