// 성에가 자라는 규칙: 창틀에서 줄기가 뻗고, 줄기는 깃을, 깃은 잔깃을 냄. 이미 언 자리에 닿으면 멈춤
// 결과는 짧은 선분 목록 [x, y, 길이, 방향, 폭, 높이, 언 때, 층] (화면 높이 = 1, 가운데 = 0)
const CELL = 0.0026;

export function growFrost(aspect, random) {
  const W = Math.ceil((aspect + 0.2) / CELL);
  const H = Math.ceil(1.2 / CELL);
  const grid = new Int32Array(W * H);
  const cell = (x, y) => {
    const i = Math.floor((x + aspect / 2 + 0.1) / CELL);
    const j = Math.floor((y + 0.6) / CELL);
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
  };
  const out = [];
  let id = 1;
  let tips = [];
  const waiting = [];
  const spine = (x, y, a, length, time, bend) => waiting.push({ x, y, a, level: 0, length, gone: 0, bend, time, start: time, id: id++, parent: 0, turn: 0, size: 0.75 + random() * 0.6 });

  // 창틀을 따라 돋는 줄기. 아래와 모서리가 더 차가움
  const edge = (n, at, inward, reach) => {
    for (let i = 0; i < n; i++) {
      const k = (i + random()) / n;
      const [x, y] = at(k);
      spine(x, y, inward + (random() - 0.5) * 1.5, reach(k) * (0.55 + random() * 0.75), random() * 0.3, (random() - 0.5) * 5.5);
    }
  };
  const corner = (k) => 0.24 + 0.4 * Math.abs(k - 0.5) ** 1.5 * 2.8;
  const w = aspect / 2 + 0.02;
  edge(Math.round(15 * aspect), (k) => [(k - 0.5) * aspect, -0.52], Math.PI / 2, (k) => corner(k) * 1.35);
  edge(Math.round(10 * aspect), (k) => [(k - 0.5) * aspect, 0.52], -Math.PI / 2, corner);
  edge(11, (k) => [-w, k - 0.5], 0, () => 0.42);
  edge(11, (k) => [w, k - 0.5], Math.PI, () => 0.42);
  // 유리 한가운데의 티끌에서 뒤늦게 돋는 별 모양
  for (let i = 0; i < Math.round(34 * aspect); i++) {
    const x = (random() - 0.5) * aspect;
    const y = random() - 0.5;
    const rim = Math.max(Math.abs(x) / (aspect / 2), Math.abs(y) * 2);
    const time = 0.42 + (1 - rim) * 0.62 + random() * 0.16;
    const arms = 2 + Math.floor(random() * 3);
    const a = random() * 6.28;
    for (let j = 0; j < arms; j++) spine(x, y, a + (j / arms) * 6.28 + (random() - 0.5) * 0.5, 0.09 + random() * 0.24, time, (random() - 0.5) * 7);
  }
  waiting.sort((a, b) => a.time - b.time);

  const STEP = [0.0052, 0.0044, 0.0036];
  const SPEED = [0.95, 0.42, 0.24];
  const dt = 0.0042;
  let next = 0;
  for (let time = 0; time < 1.9 && (tips.length || next < waiting.length) && out.length < 330000 * 8; time += dt) {
    while (next < waiting.length && waiting[next].time <= time) {
      const t = waiting[next++];
      if (grid[cell(t.x, t.y)] <= 0 || t.y < -0.5 || t.y > 0.5) tips.push(t);
    }
    const alive = [];
    for (const t of tips) {
      const step = STEP[t.level];
      t.time += dt * SPEED[t.level];
      while (t.time - t.start > t.gone * 1.0 && !t.dead) {
        const left = 1 - t.gone / t.length;
        t.a += (t.bend + (random() - 0.5) * [16, 7, 9][t.level]) * step;
        const nx = t.x + Math.cos(t.a) * step;
        const ny = t.y + Math.sin(t.a) * step;
        const c = cell(nx, ny);
        const who = c < 0 ? 0 : grid[c];
        if (who && who !== t.id && who !== t.parent) { t.dead = true; break; }
        if (c >= 0) grid[c] = t.id;
        const width = [0.0034, 0.00205, 0.00125][t.level] * (0.5 + 0.5 * left) * t.size;
        const high = [1, 0.74, 0.5][t.level] * (0.6 + 0.4 * left);
        out.push((t.x + nx) / 2, (t.y + ny) / 2, step * 1.25, t.a, width, high, time, t.level);
        t.x = nx;
        t.y = ny;
        t.gone += step;
        t.turn++;
        if (t.gone >= t.length) { t.dead = true; break; }
        if (t.level === 0 && t.turn % 2 === 0 && t.gone > 0.008) {
          // 깃: 줄기 가운데에서 가장 길고 끝으로 갈수록 짧아짐
          const reach = t.length * 0.36 * Math.sin(Math.min(1, t.gone / t.length + 0.12) * Math.PI * 0.96) ** 0.8 * t.size;
          for (const s of [-1, 1]) {
            const a = t.a + s * (0.86 + random() * 0.14);
            alive.push({ x: nx, y: ny, a, level: 1, length: Math.max(0.008, reach * (0.75 + random() * 0.4)), gone: 0, bend: -s * 3.2 + t.bend * 0.4, time: t.time, start: t.time, id: id++, parent: t.id, turn: Math.floor(random() * 2), size: t.size });
          }
        } else if (t.level === 1 && t.gone > 0.004) {
          const s = t.turn % 2 ? 1 : -1;
          alive.push({ x: nx, y: ny, a: t.a + s * (0.95 + random() * 0.12), level: 2, length: (0.005 + 0.016 * left) * (0.6 + random() * 0.7), gone: 0, bend: -s * 6, time: t.time, start: t.time, id: id++, parent: t.id, turn: 0, size: t.size });
        }
      }
      if (!t.dead) alive.push(t);
    }
    tips = alive;
  }
  return new Float32Array(out);
}
