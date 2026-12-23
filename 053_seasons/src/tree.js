// 나무 — 줄기에서 시작해 가지가 거듭 갈라집니다. 정점마다 "돋는 때"를 적어 두어 자라는 모습을 셰이더로 그립니다
import * as THREE from 'three/webgpu';

const SIDES = 7;
const LEVELS = 9;

export function growTree(random) {
  const position = [];
  const normal = [];
  const root = []; // 이 마디가 시작한 자리
  const birth = []; // 돋기 시작하는 때, 자라는 데 걸리는 시간
  const index = [];
  const twigs = []; // 잎이 달릴 자리
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const back = new THREE.Vector3();

  function limb(start, dir, length, radius, level, time) {
    const steps = level === 0 ? 7 : 3;
    const p = start.clone();
    const d = dir.clone();
    const tip = radius * (level === 0 ? 0.68 : 0.72);
    const took = 0.16 * (length / 1.1) ** 0.5;
    const base = position.length / 3;
    for (let s = 0; s <= steps; s++) {
      const k = s / steps;
      let r = radius + (tip - radius) * k;
      if (level === 0) r *= 1 + 0.75 * Math.exp(-k * 9); // 뿌리 쪽이 벌어짐
      side.crossVectors(d, Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize();
      back.crossVectors(side, d).normalize();
      for (let i = 0; i <= SIDES; i++) {
        const a = (i / SIDES) * Math.PI * 2;
        const nx = side.x * Math.cos(a) + back.x * Math.sin(a);
        const ny = side.y * Math.cos(a) + back.y * Math.sin(a);
        const nz = side.z * Math.cos(a) + back.z * Math.sin(a);
        position.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
        normal.push(nx, ny, nz);
        root.push(start.x, start.y, start.z);
        birth.push(time, took);
      }
      if (s < steps) {
        for (let i = 0; i < SIDES; i++) {
          const a = base + s * (SIDES + 1) + i;
          const b = a + SIDES + 1;
          index.push(a, b, a + 1, b, b + 1, a + 1);
        }
        if (level >= 5) for (let n = 0; n < 2; n++) twigs.push([p.clone().addScaledVector(d, (length / steps) * random()), time + took]);
        p.addScaledVector(d, length / steps);
        // 조금씩 휘면서 하늘 쪽으로
        const bend = level === 0 ? 0.1 : 0.2;
        d.x += (random() - 0.5) * bend;
        d.y += (random() - 0.5) * bend + (level > 1 ? 0.05 : 0);
        d.z += (random() - 0.5) * bend;
        d.normalize();
      }
    }
    if (level >= LEVELS - 1 || radius < 0.0026) {
      twigs.push([p, time + took], [p.clone().addScaledVector(d, 0.02), time + took]);
      return;
    }
    const count = level === 0 ? 4 : random() < 0.32 ? 3 : 2;
    const turn = random() * 6.28;
    for (let c = 0; c < count; c++) {
      const a = turn + (c / count) * Math.PI * 2 + (random() - 0.5) * 0.7;
      const open = (level === 0 ? 0.62 : 0.5) * (0.62 + random() * 0.65);
      side.crossVectors(d, Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize();
      back.crossVectors(side, d).normalize();
      const next = d.clone().multiplyScalar(Math.cos(open)).addScaledVector(side.clone(), Math.cos(a) * Math.sin(open)).addScaledVector(back.clone(), Math.sin(a) * Math.sin(open));
      next.y = Math.max(next.y, -0.05);
      next.normalize();
      const long = level === 0 ? 0.62 : 0.79;
      limb(p, next, length * long * (0.82 + random() * 0.34), tip * (count === 2 ? 0.82 : 0.72), level + 1, time + took * 0.9);
    }
  }
  limb(new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0.05, 1, 0.02).normalize(), 0.92, 0.078, 0, 0);

  const end = Math.max(...birth.filter((_, i) => i % 2 === 0)) + 0.1;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('root', new THREE.Float32BufferAttribute(root, 3));
  geometry.setAttribute('birth', new THREE.Float32BufferAttribute(birth.map((v) => v / end), 2));
  geometry.setIndex(index);
  return { geometry, twigs: twigs.map(([p, t]) => [p, t / end]) };
}
