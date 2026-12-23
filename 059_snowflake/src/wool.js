// 결정이 내려앉은 어두운 털실. 초점에서 멀수록 올이 넓고 흐려집니다
import * as THREE from 'three/webgpu';
import { Fn, attribute, uv, vec3, float, smoothstep, mix, positionGeometry } from 'three/tsl';

export function createWool(random) {
  const SEG = 26;
  const COUNT = 760;
  const n = COUNT * (SEG + 1) * 2;
  const position = new Float32Array(n * 3);
  const look = new Float32Array(n * 4); // 옆 · 밝기 · 빛을 받는 정도 · 난수
  const along = new Float32Array(n * 2);
  const index = [];
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  let v = 0;
  for (let f = 0; f < COUNT; f++) {
    // 굵은 실 가닥이 비스듬히 놓이고, 그 위로 잔털이 삐져나옴
    const stray = random() < 0.24;
    const lane = Math.floor(random() * 9) - 4;
    const depth = stray ? -0.35 - random() * 0.8 : -1.1 - random() * 1.1;
    const blur = 0.012 + Math.max(0, -depth - 0.25) * 0.03;
    const phase = random() * Math.PI * 2;
    const radius = 0.3 * Math.sqrt(random());
    const turn = stray ? random() * Math.PI : 0.52;
    const cx = (random() - 0.5) * 7;
    const cy = (random() - 0.5) * 4.6;
    const length = stray ? 0.8 + random() * 1.8 : 9;
    const curl = (random() - 0.5) * 1.6;
    const glow = (stray ? 0.75 : 0.5) * (0.35 + random() * 0.9);
    const at = (t, out) => {
      if (stray) {
        const a = turn + curl * t;
        return out.set(cx + Math.cos(a) * t * length, cy + Math.sin(a) * t * length + Math.sin(t * 5 + phase) * 0.06, depth);
      }
      const x = t * length;
      const twist = phase + x * 2.7;
      const y = lane * 0.74 + Math.cos(twist) * radius + Math.sin(x * 1.3 + lane) * 0.05;
      return out.set(x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn), depth + Math.sin(twist) * 0.3);
    };
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG - 0.5;
      at(t, p);
      at(t + 0.01, q);
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      for (const side of [-1, 1]) {
        position.set([p.x - Math.sin(a) * side * blur, p.y + Math.cos(a) * side * blur, p.z], v * 3);
        look.set([side, (glow * 0.02) / blur, Math.abs(Math.sin(a - 0.6)), random()], v * 4);
        along.set([i / SEG, stray ? 1 : 0], v * 2);
        if (i < SEG && side === 1) index.push(v - 1, v, v + 1, v + 1, v, v + 2);
        v++;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('look', new THREE.BufferAttribute(look, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(along, 2));
  g.setIndex(index);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const l = attribute('look', 'vec4');
  m.colorNode = Fn(() => {
    const across = l.x;
    const soft = across.mul(across).mul(-3.2).exp().sub(0.04).max(0);
    const ends = mix(float(1), smoothstep(0, 0.12, uv().x).mul(smoothstep(1, 0.8, uv().x)), uv().y);
    // 왼쪽 위의 푸른 빛, 오른쪽 아래의 따뜻한 빛
    const lit = l.z;
    const x = positionGeometry.x.mul(0.22).sub(positionGeometry.y.mul(0.16));
    const hue = mix(vec3(0.16, 0.3, 0.62), vec3(0.62, 0.34, 0.2), smoothstep(-0.7, 0.8, x));
    const fall = positionGeometry.xy.length().mul(-0.34).exp();
    return hue.mul(soft).mul(ends).mul(l.y).mul(lit.mul(0.75).add(0.25)).mul(fall.mul(0.3));
  })();
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
