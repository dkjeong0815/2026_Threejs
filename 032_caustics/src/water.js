// 빛 그물 — 수면을 촘촘한 격자로 나누고, 격자점마다 꺾인 빛이 바닥 어디에 닿는지 계산해 그 자리로 옮깁니다.
// 격자 칸이 좁아진 곳은 빛이 모여 밝고, 넓어진 곳은 어둡습니다. 겹친 칸은 빛을 더합니다.
import * as THREE from 'three/webgpu';
import {
  Fn, Loop, uniform, uniformArray, vec2, vec3, vec4, float, sin, cos, exp, max, length, abs, dFdx, dFdy, varying, positionGeometry, instanceIndex, select, texture,
  smoothstep,
} from 'three/tsl';

export const AREA = new THREE.Vector2(16, 11); // 빛을 계산하는 바닥의 크기
const RIPPLES = 18;

export function createWater() {
  const ripples = Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, 99, 0)); // x, z, 지난 시간, 세기
  const u = {
    time: uniform(0),
    wave: uniform(1),
    depth: uniform(1),
    ripples: uniformArray(ripples, 'vec4'),
    sun: uniform(new THREE.Vector2(0.32, 0.2)), // 물속에서 빛이 기운 정도
  };
  // 방향과 길이가 다른 잔물결들
  const waves = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.399 + 0.4;
    const k = 1.15 + i * 0.42;
    return { x: Math.cos(a) * k, y: Math.sin(a) * k, speed: Math.sqrt(9.8 * k) * 0.36, amp: 0.05 / k ** 0.75, phase: i * 1.7 };
  });

  /** 수면의 기울기 */
  const slope = Fn(([p]) => {
    const g = vec2(0).toVar();
    const bent = p.add(vec2(sin(p.y.mul(0.7).add(u.time.mul(0.2))), sin(p.x.mul(0.6).sub(u.time.mul(0.17)))).mul(0.5)); // 줄무늬가 규칙적이지 않게
    for (const w of waves) {
      g.addAssign(vec2(w.x, w.y).mul(cos(bent.x.mul(w.x).add(bent.y.mul(w.y)).sub(u.time.mul(w.speed)).add(w.phase))).mul(w.amp));
    }
    g.mulAssign(u.wave);
    Loop(RIPPLES, ({ i }) => {
      const r = u.ripples.element(i);
      const d = p.sub(r.xy);
      const l = max(length(d), 1e-3);
      const front = l.sub(r.z.mul(1.25));
      const amount = cos(front.mul(8.5)).mul(exp(front.mul(front).mul(-3.2))).mul(exp(r.z.mul(-0.75))).mul(r.w);
      g.addAssign(d.div(l).mul(amount));
    });
    return g;
  });

  // ---- 바닥에 닿는 빛의 양을 그림 한 장에 모음 ----
  const target = new THREE.RenderTarget(1536, 1056, { type: THREE.HalfFloatType, depthBuffer: false });
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter;
  const geometry = new THREE.InstancedBufferGeometry();
  const grid = new THREE.PlaneGeometry(1, 1, 400, 275);
  geometry.index = grid.index;
  geometry.setAttribute('position', grid.attributes.position);
  geometry.instanceCount = 3; // 빨강 · 초록 · 파랑이 조금씩 다르게 꺾임
  const from = positionGeometry.xy.mul(vec2(AREA.x, AREA.y)).mul(1.08);
  const bend = select(instanceIndex.equal(0), float(0.235), select(instanceIndex.equal(1), float(0.25), float(0.268)));
  const to = from.sub(slope(from).mul(bend).mul(u.depth).mul(5.2));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  material.vertexNode = vec4(to.div(vec2(AREA.x / 2, AREA.y / 2)), 0, 1);
  const vFrom = varying(from);
  const vTo = varying(to);
  const tint = varying(select(instanceIndex.equal(0), vec3(1, 0, 0), select(instanceIndex.equal(1), vec3(0, 1, 0), vec3(0, 0, 1))));
  material.colorNode = Fn(() => {
    const area = (q) => {
      const a = dFdx(q);
      const b = dFdy(q);
      return abs(a.x.mul(b.y).sub(a.y.mul(b.x)));
    };
    return vec4(tint.mul(area(vFrom).div(max(area(vTo), 1e-7)).min(14)), 1);
  })();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);

  /** 바닥의 점(x, z)에 닿는 빛. 평평한 물이면 1 */
  const light = Fn(([p]) => {
    const st = p.div(vec2(AREA.x, AREA.y)).add(0.5);
    const inside = smoothstep(0.5, 0.36, abs(st.x.sub(0.5))).mul(smoothstep(0.5, 0.3, abs(st.y.sub(0.5))));
    const c = texture(target.texture, vec2(st.x, st.y.oneMinus())).rgb;
    return c.mul(inside).add(inside.oneMinus().mul(0.75));
  });

  let next = 0;
  return {
    u, light, slope,
    drop(x, z, strength) {
      ripples[next].set(x, z, 0, strength);
      next = (next + 1) % RIPPLES;
    },
    step(dt) {
      u.time.value += dt;
      for (const r of ripples) r.z += dt;
    },
    render(renderer) {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    },
  };
}
