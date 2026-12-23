// 선 그리기 도구: 선분을 한꺼번에 그리고, 같은 내용을 SVG 파일로도 내보냄
import * as THREE from 'three/webgpu';
import { attribute, uniform, positionLocal, varying, vec2, vec3, float, mix, max, min, abs, length, normalize, smoothstep } from 'three/tsl';

export const COLORS = { white: ['#f5f6f6', '#15171b'], black: ['#101216', '#eef0ef'], red: '#e2321f' };
export const view = {
  px: uniform(0.011), // 화면 한 픽셀의 크기
  unit: uniform(0.0111), // 굵기 1의 크기
  paper: uniform(new THREE.Color(COLORS.white[0])),
  ink: uniform(new THREE.Color(COLORS.white[1])),
  red: uniform(new THREE.Color(COLORS.red)),
};

/** 선분 묶음. 매번 clear() 후 다시 채우거나, 한 번만 채워 그대로 둠 */
export function createLines(scene, order, max_ = 4000) {
  const ends = new Float32Array(max_ * 4);
  const look = new Float32Array(max_ * 4); // 굵기, 붉은 정도, 진하기, 둥근 끝
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new THREE.InstancedBufferAttribute(ends, 4).setUsage(THREE.DynamicDrawUsage);
  const B = new THREE.InstancedBufferAttribute(look, 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('ends', A);
  g.setAttribute('look', B);
  g.instanceCount = 0;

  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const e = attribute('ends', 'vec4');
  const l = attribute('look', 'vec4');
  const d = e.zw.sub(e.xy);
  const len = length(d);
  const dir = normalize(d.add(vec2(1e-6, 0)));
  const want = l.x.mul(view.unit).mul(0.5);
  const half = max(want, view.px.mul(0.5));
  const pad = half.add(view.px);
  const along = positionLocal.x.mul(len.add(pad.mul(2))).sub(pad);
  const side = positionLocal.y.mul(pad);
  m.positionNode = vec3(e.xy.add(dir.mul(along)).add(vec2(dir.y.negate(), dir.x).mul(side)), 0);
  const q = varying(vec3(along, side, len), 'vQ');
  const h = varying(vec3(half, l.w, l.z.mul(want.div(half).clamp(0.35, 1))), 'vH');
  const over = max(q.x.negate(), q.x.sub(q.z)); // 선 끝을 넘어간 거리
  const round = length(vec2(max(over, 0), q.y)).sub(h.x);
  const flat = max(over, abs(q.y).sub(h.x));
  const sd = mix(flat, round, h.y);
  m.colorNode = mix(view.ink, view.red, varying(l.y, 'vRed'));
  m.opacityNode = smoothstep(view.px.mul(0.5), view.px.mul(-0.5), sd).mul(h.z);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  scene.add(mesh);

  let n = 0;
  const api = {
    mesh,
    order,
    clear() { n = 0; },
    line(x1, y1, x2, y2, w = 1, alpha = 1, red = 0, cap = 0) {
      if (n >= max_ || alpha <= 0.004) return;
      ends.set([x1, y1, x2, y2], n * 4);
      look.set([w, red, alpha, cap], n * 4);
      n++;
    },
    dot(x, y, r, alpha = 1, red = 0) { api.line(x, y, x + 1e-5, y, (r * 2) / 0.0111, alpha, red, 1); },
    path(pts, w, alpha, red) { for (let i = 1; i < pts.length; i++) api.line(...pts[i - 1], ...pts[i], w, alpha, red, 1); },
    arc(x, y, r, a = 0, b = Math.PI * 2, w = 1, alpha = 1, red = 0) {
      const k = Math.max(3, Math.ceil(Math.abs(b - a) * Math.min(26, 8 + r * 9)));
      for (let i = 0; i < k; i++) {
        const p = a + ((b - a) * i) / k;
        const q = a + ((b - a) * (i + 1)) / k;
        api.line(x + Math.cos(p) * r, y + Math.sin(p) * r, x + Math.cos(q) * r, y + Math.sin(q) * r, w, alpha, red, 0);
      }
    },
    flush() { g.instanceCount = n; A.needsUpdate = B.needsUpdate = true; mesh.visible = n > 0; },
    get count() { return n; },
    svg(f) {
      const groups = new Map();
      for (let i = 0; i < n; i++) {
        const [w, red, alpha, cap] = look.subarray(i * 4, i * 4 + 4);
        const key = [w.toFixed(2), red > 0.5 ? 1 : 0, alpha.toFixed(2), cap].join();
        if (!groups.has(key)) groups.set(key, []);
        const [a, b, c, d2] = ends.subarray(i * 4, i * 4 + 4);
        groups.get(key).push(`M${f(a, b)}L${f(c, d2)}`);
      }
      return [...groups].map(([key, d2]) => {
        const [w, red, alpha, cap] = key.split(',');
        return `<path d="${d2.join('')}" stroke="${red === '1' ? COLORS.red : 'INK'}" stroke-width="${w}" stroke-opacity="${alpha}"${cap === '1' ? ' stroke-linecap="round"' : ''}/>`;
      }).join('\n');
    },
  };
  return api;
}

/** 뒤의 선을 가리는 종이색 면 */
export function createCover(scene, order, polygons) {
  const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide });
  m.colorNode = view.paper;
  for (const pts of polygons) {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))), m);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  return { order, svg: (f) => polygons.map((p) => `<path d="M${p.map(([x, y]) => f(x, y)).join('L')}Z" fill="PAPER" stroke="none"/>`).join('\n') };
}

// ---- 자로 그은 숫자 ----
const GLYPH = {
  0: [[0, 0.15], [0, 0.85], [0.15, 1], [0.45, 1], [0.6, 0.85], [0.6, 0.15], [0.45, 0], [0.15, 0], [0, 0.15]],
  1: [[0.12, 0.82], [0.34, 1], [0.34, 0]],
  2: [[0, 0.85], [0.15, 1], [0.45, 1], [0.6, 0.85], [0.6, 0.62], [0, 0], [0.6, 0]],
  3: [[0, 1], [0.6, 1], [0.27, 0.6], [0.45, 0.6], [0.6, 0.45], [0.6, 0.15], [0.45, 0], [0.15, 0], [0, 0.15]],
  4: [[0.45, 0], [0.45, 1], [0, 0.28], [0.6, 0.28]],
  5: [[0.56, 1], [0.05, 1], [0.05, 0.58], [0.45, 0.58], [0.6, 0.43], [0.6, 0.15], [0.45, 0], [0.15, 0], [0, 0.13]],
  6: [[0.42, 1], [0, 0.42], [0, 0.15], [0.15, 0], [0.45, 0], [0.6, 0.15], [0.6, 0.42], [0.45, 0.57], [0.11, 0.57]],
  7: [[0, 1], [0.6, 1], [0.2, 0]],
  8: [[0.15, 0.55], [0.04, 0.66], [0.04, 0.89], [0.15, 1], [0.45, 1], [0.56, 0.89], [0.56, 0.66], [0.45, 0.55], [0.6, 0.4], [0.6, 0.15], [0.45, 0], [0.15, 0], [0, 0.15], [0, 0.4], [0.15, 0.55], [0.45, 0.55]],
  9: [[0.18, 0], [0.6, 0.58], [0.6, 0.85], [0.45, 1], [0.15, 1], [0, 0.85], [0, 0.58], [0.15, 0.43], [0.49, 0.43]],
  D: [[0, 0], [0, 1], [0.4, 1], [0.6, 0.8], [0.6, 0.2], [0.4, 0], [0, 0]],
  '-': [[0.12, 0.5], [0.48, 0.5]],
};
const WIDE = { ':': 0.36, ' ': 0.7 };
export function textWidth(text, size) {
  return [...text].reduce((s, c) => s + (WIDE[c] ?? 0.86) * size, 0) - 0.26 * size;
}
export function writeText(lines, text, cx, y, size, w = 1.2, alpha = 1, red = 0) {
  let x = cx - textWidth(text, size) / 2;
  for (const c of text) {
    if (c === ':') for (const k of [0.28, 0.72]) lines.dot(x + 0.05 * size, y + k * size, 0.04 * size + 0.004, alpha, red);
    else if (GLYPH[c]) lines.path(GLYPH[c].map(([a, b]) => [x + a * size, y + b * size]), w, alpha, red);
    x += (WIDE[c] ?? 0.86) * size;
  }
}
