// 효과 레이어 — three.js WebGPURenderer + TSL
// 투명 캔버스로 3DGS 레이어 위에 겹쳐서 그립니다.
//  1) 원작(CSS glowing border)을 TSL 셰이더로 옮긴 애니메이션 네온 테두리
//  2) TSL 컴퓨트 셰이더로 GPU에서 위치를 갱신하는 파티클 (원작의 particles.js 눈 효과)
import * as THREE from 'three/webgpu';
import {
  Fn, If, uniform, uv, vec2, vec3, float, color, abs, max, min, length,
  smoothstep, exp, atan, fract, mix, sin, pow, select, clamp, time,
  instancedArray, instanceIndex, hash, varying,
} from 'three/tsl';

const TAU = Math.PI * 2;

export const FRAME_W = 2.4;
export const FRAME_H = 3.0;

function createGlowFrame() {
  const pad = 0.8;
  const planeW = FRAME_W + pad * 2;
  const planeH = FRAME_H + pad * 2;

  const uThickness = uniform(0.025);
  const uFalloff = uniform(9.0);
  const uSpeed = uniform(0.12);
  const uRadius = uniform(0.14);

  // 원작 style.css 의 그라디언트 색상: #89ff00 → #060c21 → #00bcd4
  const cGreen = color('#89ff00');
  const cCyan = color('#00bcd4');
  const cDeep = color('#2b3dff');

  const p = uv().sub(0.5).mul(vec2(planeW, planeH));

  // 둥근 사각형 SDF
  const half = vec2(FRAME_W / 2, FRAME_H / 2);
  const q = abs(p).sub(half.sub(uRadius));
  const d = length(max(q, 0.0)).add(min(max(q.x, q.y), 0.0)).sub(uRadius);
  const ad = abs(d);

  // 둘레를 따라 흐르는 그라디언트
  const around = atan(p.y, p.x).div(TAU).add(0.5);
  const t = fract(around.add(time.mul(uSpeed)));
  const wave = sin(t.mul(TAU)).mul(0.5).add(0.5);
  const base = mix(mix(cGreen, cDeep, smoothstep(0.55, 1.0, wave)), cCyan, smoothstep(0.0, 0.45, wave));

  // 둘레를 도는 밝은 하이라이트 두 개
  const pulse = pow(sin(fract(around.sub(time.mul(0.25))).mul(TAU * 2)).mul(0.5).add(0.5), 12.0);

  const core = float(1.0).sub(smoothstep(0.0, uThickness, ad));
  const glow = exp(ad.mul(uFalloff).negate()).mul(select(d.lessThan(0.0), 0.35, 1.0));
  const intensity = core.add(glow.mul(0.9)).mul(pulse.mul(1.5).add(0.6));

  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  material.colorNode = mix(base, vec3(1.0), clamp(core.mul(pulse).mul(0.8), 0.0, 1.0));
  material.opacityNode = clamp(intensity, 0.0, 1.0);

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(planeW, planeH), material);
  return mesh;
}

function createParticles(count) {
  const positions = instancedArray(count, 'vec3');
  const velocities = instancedArray(count, 'vec3');
  const uDt = uniform(0);
  const BOX = vec3(10, 8, 7);

  const rnd = (offset) => hash(instanceIndex.add(offset));

  const init = Fn(() => {
    const pos = positions.element(instanceIndex);
    const vel = velocities.element(instanceIndex);
    pos.assign(vec3(rnd(0), rnd(count), rnd(count * 2)).sub(0.5).mul(BOX));
    vel.assign(vec3(0, rnd(count * 3).mul(0.35).add(0.15).negate(), 0));
  })().compute(count);

  const update = Fn(() => {
    const pos = positions.element(instanceIndex);
    const vel = velocities.element(instanceIndex);
    const seed = rnd(count * 4).mul(TAU);
    // 살랑거리며 떨어지는 움직임
    const sway = vec3(
      sin(time.mul(0.8).add(pos.y.mul(1.7)).add(seed)),
      0,
      sin(time.mul(0.6).add(pos.x.mul(1.3)).add(seed)).mul(0.6),
    ).mul(0.25);
    pos.addAssign(vel.add(sway).mul(uDt));

    If(pos.y.lessThan(BOX.y.mul(-0.5)), () => {
      pos.y.assign(BOX.y.mul(0.5));
    });
  })().compute(count);

  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const uSize = uniform(0.022);
  material.positionNode = positions.toAttribute();
  material.scaleNode = uSize.mul(rnd(count * 5).mul(1.2).add(0.4));

  const tint = varying(rnd(count * 6));
  const disc = float(1.0).sub(smoothstep(0.0, 0.5, length(uv().sub(0.5))));
  material.colorNode = mix(mix(color('#ffffff'), color('#89ff00'), smoothstep(0.6, 0.85, tint)), color('#00bcd4'), smoothstep(0.85, 1.0, tint));
  material.opacityNode = pow(disc, 1.6).mul(0.85);

  const sprite = new THREE.Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;

  return { sprite, init, update, uDt };
}

export async function createFxLayer(canvas, { particleCount = 6000 } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  await renderer.init();

  const scene = new THREE.Scene();
  const frame = createGlowFrame();
  scene.add(frame);

  const particles = createParticles(particleCount);
  scene.add(particles.sprite);
  await renderer.computeAsync(particles.init);

  return {
    renderer,
    scene,
    frame,
    particles: particles.sprite,
    isWebGPU: renderer.backend.isWebGPUBackend === true,
    setSize(w, h) {
      renderer.setSize(w, h, false);
    },
    render(camera, dt) {
      if (particles.sprite.visible) {
        particles.uDt.value = dt;
        renderer.compute(particles.update);
      }
      renderer.render(scene, camera);
    },
  };
}
