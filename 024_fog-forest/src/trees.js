// 나무 — 캔버스에 가지를 재귀로 그린 실루엣 몇 장을 평면에 입혀, 깊이마다 안개 색으로 물들입니다.
import * as THREE from 'three/webgpu';
import { Fn, uniform, uv, vec2, vec3, vec4, float, texture, mix, smoothstep, exp, screenUV, positionView, positionWorld, clamp, max, mx_noise_float } from 'three/tsl';

const TEX_W = 768;
const TEX_H = 1024;
const TREE_W = 9; // 평면 크기(월드)
const TREE_H = 12;
export const DEPTH = 62; // 나무가 놓이는 깊이

function drawTree(seed) {
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const g = canvas.getContext('2d');
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineCap = 'round';

  // 가지: 조금씩 휘며 가늘어지다가 갈라짐
  const branch = (x, y, angle, len, width, depth) => {
    const steps = 7;
    for (let i = 0; i < steps; i++) {
      const w = width * (1 - (i / steps) * 0.55);
      angle += (rnd() - 0.5) * 0.24;
      const nx = x + Math.cos(angle) * (len / steps);
      const ny = y + Math.sin(angle) * (len / steps);
      g.lineWidth = Math.max(w, 0.8);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      x = nx;
      y = ny;
      if (depth > 0 && i > 1 && rnd() < 0.5) {
        const side = rnd() < 0.5 ? -1 : 1;
        branch(x, y, angle + side * (0.45 + rnd() * 0.5), len * (0.42 + rnd() * 0.22), w * 0.55, depth - 1);
      }
    }
    if (depth > 0) for (const side of [-1, 1]) branch(x, y, angle + side * (0.2 + rnd() * 0.35), len * 0.55, width * 0.42, depth - 1);
  };

  // 줄기: 뿌리께가 넓고, 위로 화면 밖까지 이어짐
  let x = TEX_W / 2;
  let lean = (rnd() - 0.5) * 0.1;
  const base = 26 + rnd() * 16;
  for (let y = TEX_H; y > -20; y -= 8) {
    const k = 1 - y / TEX_H;
    const w = base * (1 - k * 0.6) + 26 * Math.exp(-k * 26);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    lean += (rnd() - 0.5) * 0.045 - lean * 0.02;
    x += lean * 8;
    g.lineTo(x, y - 9);
    g.stroke();
    if (k > 0.34 && rnd() < 0.15) {
      const side = rnd() < 0.5 ? -1 : 1;
      branch(x, y, -Math.PI / 2 + side * (0.6 + rnd() * 0.75), 90 + rnd() * 170, w * 0.34, 2);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return map;
}

export function createForest(count = 150) {
  const u = {
    fog: uniform(1),
    time: uniform(0),
    top: uniform(new THREE.Color('#5c636b')),
    mid: uniform(new THREE.Color('#aab0b5')),
    low: uniform(new THREE.Color('#6d747a')),
  };

  /** 안개 색: 눈높이가 가장 밝은 세로 그라디언트 (배경과 나무가 같은 식을 써서 멀리서는 완전히 녹아듦) */
  const fogColor = Fn(() => {
    const y = screenUV.y;
    const c = mix(mix(u.top, u.mid, smoothstep(0.0, 0.56, y)), u.low, smoothstep(0.56, 1.0, y));
    const glow = exp(screenUV.sub(vec2(0.5, 0.52)).mul(vec2(1.7, 2.6)).length().mul(-3.4)).mul(0.24);
    return c.add(glow);
  });

  /** 거리와 높이에 따른 안개 농도 0..1 */
  const fogAmount = Fn(() => {
    const d = positionView.z.negate();
    const drift = mx_noise_float(vec3(positionWorld.x.mul(0.12).add(u.time.mul(0.07)), positionWorld.y.mul(0.22), d.mul(0.08))).mul(0.35).add(1);
    const low = exp(max(positionWorld.y, 0).mul(-0.75)).mul(1.4).add(1); // 바닥 가까이 고임
    return clamp(float(1).sub(exp(d.mul(-0.062).mul(u.fog).mul(drift).mul(low))), 0, 1);
  });

  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(TREE_W, TREE_H).translate(0, TREE_H / 2 - 0.15, 0);
  const materials = [1, 2, 3, 4, 5].map((seed) => {
    const map = drawTree(seed);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.colorNode = Fn(() => {
      const a = texture(map, uv()).a;
      const near = smoothstep(0.6, 2.6, positionView.z.negate()); // 바로 앞을 지날 때 옅어짐
      return vec4(mix(vec3(0.012, 0.014, 0.017), fogColor(), fogAmount()), a.mul(near).mul(smoothstep(0.0, 0.035, uv().y))); // 밑동은 땅으로 스며들게
    })();
    return m;
  });

  const place = (tree, z) => {
    const side = Math.random() < 0.5 ? -1 : 1;
    // 가운데에는 오솔길을 비워 두고, 멀수록 더 넓게 퍼뜨림
    tree.position.set(side * (1.5 + Math.random() ** 1.3 * (7 + -z * 0.42)), 0, z);
    const s = 0.75 + Math.random() * 0.6;
    tree.scale.set(s * (Math.random() < 0.5 ? -1 : 1), s, 1);
  };
  for (let i = 0; i < count; i++) {
    const tree = new THREE.Mesh(geometry, materials[i % materials.length]);
    tree.material.side = THREE.DoubleSide;
    place(tree, -((i + Math.random()) / count) * DEPTH);
    group.add(tree);
  }

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 90).rotateX(-Math.PI / 2).translate(0, 0, -38), new THREE.MeshBasicNodeMaterial({ depthWrite: false })); // 등불의 빛무리가 땅에 잘리지 않게
  const uWalk = uniform(0);
  ground.material.colorNode = Fn(() => {
    const p = vec3(positionWorld.x, positionWorld.z.sub(uWalk), 0);
    const leaf = mx_noise_float(p.mul(4)).mul(0.5).add(mx_noise_float(p.mul(0.8))).mul(0.016).add(0.03);
    return mix(vec3(leaf), fogColor(), fogAmount());
  })();
  group.add(ground);

  return {
    group, u, fogColor,
    /** dist만큼 앞으로 걸음: 나무를 뒤로 보내고, 지나친 나무는 맨 뒤로 */
    walk(dist) {
      uWalk.value += dist;
      for (const tree of group.children) {
        if (tree === ground) continue;
        tree.position.z += dist;
        if (tree.position.z > 5) place(tree, tree.position.z - DEPTH - 5);
      }
    },
  };
}
