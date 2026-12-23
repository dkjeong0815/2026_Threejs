// 진동판 — 가루 9만 알갱이가 판의 떨림이 큰 곳에서 튀어 나가 떨리지 않는 선(마디선)에 모입니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, float, vec2, vec3, vec4, instancedArray, instanceIndex, hash, cos, sin, abs, sign, length, mix, smoothstep, exp, uv, positionLocal, clamp, select,
} from 'three/tsl';

// 정사각 판의 무늬 번호 [n, m, 부호]. 뒤로 갈수록 높은 음, 촘촘한 무늬
export const MODES = [[1, 2, -1], [1, 3, 1], [2, 3, -1], [1, 4, 1], [2, 5, 1], [3, 4, -1], [3, 5, 1], [2, 7, -1], [4, 6, 1], [3, 8, -1], [5, 7, 1], [6, 9, -1]];
const COUNT = 90000;

export function createPlate() {
  const u = {
    from: uniform(new THREE.Vector3(...MODES[3])),
    to: uniform(new THREE.Vector3(...MODES[3])),
    blend: uniform(1),
    amp: uniform(1),
    time: uniform(0),
    dt: uniform(0),
    seed: uniform(0),
    kickAt: uniform(new THREE.Vector2()),
    kick: uniform(0),
  };

  const mode = (p, k) => {
    const a = p.mul(Math.PI / 2).add(Math.PI / 2); // -1..1 → 0..π
    return cos(a.x.mul(k.x)).mul(cos(a.y.mul(k.y))).add(cos(a.x.mul(k.y)).mul(cos(a.y.mul(k.x))).mul(k.z)).mul(0.5);
  };
  const shake = Fn(([p]) => mix(mode(p, u.from), mode(p, u.to), u.blend));

  const grains = instancedArray(COUNT, 'vec4'); // x, z, 높이, 튀는 속도
  const init = Fn(() => {
    grains.element(instanceIndex).assign(vec4(hash(instanceIndex).mul(2).sub(1), hash(instanceIndex.add(COUNT)).mul(2).sub(1), 0, 0));
  })().compute(COUNT);

  const update = Fn(() => {
    const g = grains.element(instanceIndex);
    const id = float(instanceIndex);
    const r1 = hash(id.add(u.seed)).toVar();
    const r2 = hash(id.add(u.seed).add(131071)).toVar();
    const p = g.xy.toVar();
    const s = shake(p).toVar();
    const e = 0.004;
    const slope = vec2(shake(p.add(vec2(e, 0))).sub(s), shake(p.add(vec2(0, e))).sub(s)).div(e);
    const rest = hash(id.add(77)).pow(2).mul(0.1); // 알갱이마다 멈추는 자리가 조금씩 달라 선에 두께가 생김
    const strong = smoothstep(rest, 0.55, abs(s)).mul(u.amp);
    // 마디선 쪽으로 미끄러지면서, 떨림이 클수록 아무 방향으로나 튐
    const drift = slope.mul(sign(s)).negate().div(length(slope).add(0.6)).mul(smoothstep(rest, rest.add(0.2), abs(s))).mul(u.amp).mul(0.34);
    const angle = r1.mul(6.2832);
    const hop = vec2(cos(angle), sin(angle)).mul(r2.mul(strong.mul(1.1).add(u.amp.mul(0.05)).add(u.blend.oneMinus().mul(3.4)) /* 음이 바뀌는 동안 고르게 흩어짐 */));
    const d = p.sub(u.kickAt);
    const near = exp(d.dot(d).mul(-14)).mul(u.kick);
    p.addAssign(drift.add(hop).mul(u.dt));
    p.addAssign(d.div(length(d).add(0.05)).mul(near).mul(r2.add(0.2)).mul(u.dt).mul(5));
    p.assign(select(abs(p).greaterThan(vec2(0.995)), sign(p).mul(1.99).sub(p), p)); // 가장자리에서 되돌아옴
    // 높이: 판에 닿아 있을 때 떨림만큼 튀어 오름
    const vy = g.w.sub(u.dt.mul(3.2)).toVar();
    const y = g.z.add(vy.mul(u.dt)).toVar();
    const launch = strong.mul(r2).mul(0.55).add(near.mul(r1).mul(1.3));
    vy.assign(select(y.lessThanEqual(0), launch, vy));
    g.assign(vec4(clamp(p, -0.998, 0.998), y.max(0), vy));
  })().compute(COUNT);

  const group = new THREE.Group();
  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  const g = grains.element(instanceIndex);
  material.positionNode = vec3(g.x, g.z.add(0.006), g.y);
  material.scaleNode = hash(instanceIndex.add(7)).mul(0.0045).add(0.0055);
  material.colorNode = Fn(() => {
    const shade = hash(instanceIndex.add(19)).mul(0.45).add(0.5);
    return vec4(vec3(1, 0.985, 0.95).mul(shade), smoothstep(0.5, 0.28, length(uv().sub(0.5))).mul(0.92));
  })();
  const sprite = new THREE.Sprite(material);
  sprite.count = COUNT;
  sprite.frustumCulled = false;

  // 검은 금속판: 떨림이 큰 곳이 숨 쉬듯 아주 옅게 밝아짐
  const metal = new THREE.MeshStandardNodeMaterial({ color: '#0b0b0d', metalness: 0.7, roughness: 0.42 });
  metal.emissiveNode = Fn(() => {
    const p = positionLocal.xz;
    const wave = shake(p).mul(sin(u.time.mul(9))).mul(0.5).add(0.5);
    return vec3(0.5, 0.56, 0.68).mul(abs(shake(p))).mul(wave).mul(u.amp).mul(0.028);
  })();
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.02, 2.04).translate(0, -0.01, 0), metal);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 1.6, 24).translate(0, -0.82, 0), metal);
  group.add(board, post, sprite);

  return {
    group, u,
    init: (renderer) => renderer.computeAsync(init),
    /** 다음 무늬로 천천히 넘어감 */
    setMode(i) {
      if (u.blend.value >= 0.5) u.from.value.copy(u.to.value);
      u.to.value.set(...MODES[i]);
      u.blend.value = 0;
    },
    step(renderer, dt) {
      u.dt.value = dt;
      u.time.value += dt;
      u.seed.value = Math.random() * 1e5;
      u.blend.value = Math.min(1, u.blend.value + dt / 1.3);
      u.kick.value *= Math.exp(-dt * 5);
      renderer.compute(update);
    },
  };
}
