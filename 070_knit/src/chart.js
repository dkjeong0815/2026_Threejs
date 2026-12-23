// 뜨개 도안. 한 글자가 한 코: . 바탕실, o 흰 실, x 먹색 실, + 살구색 실. 맨 윗줄이 위
const LAMB = `
..............
..oo.oo.......
.oooooooo.xx..
ooooooooooxxx.
oooooooooooxxx
oooooooooo.xx.
.oooooooo.....
..x.x..x.x....
..x.x..x.x....
..............`;
const FIR = `
......o......
.....ooo.....
....ooooo....
.....ooo.....
....ooooo....
...ooooooo...
....ooooo....
...ooooooo...
..ooooooooo..
...ooooooo...
..ooooooooo..
.ooooooooooo.
......+......
......+......`;
const FLAKE = `
.....o.....
...o.o.o...
....ooo....
.o...o...o.
..o..o..o..
ooooo+ooooo
..o..o..o..
.o...o...o.
....ooo....
...o.o.o...
.....o.....`;
const HEART = `
.oo.oo.
ooooooo
ooooooo
.ooooo.
..ooo..
...o...`;
const read = (s) => s.trim().split('\n').map((l) => [...l].map((c) => '.ox+'.indexOf(c)));
const [lamb, fir, flake, heart] = [LAMB, FIR, FLAKE, HEART].map(read);

/** 큰 양. 칸의 가운데가 몸 안이면 그 색 */
function bigSheep() {
  const [W, H] = [50, 41];
  const K = 0.8; // 한 코의 높이 ÷ 너비
  const puffs = [[9, 15, 5.2], [11, 20.5, 5.4], [16.5, 24, 5.6], [23, 25, 5.8], [29, 23.6, 5.4], [32, 19, 5.4], [31.5, 13.5, 5.2], [26, 10.6, 5], [20, 9.6, 5], [14, 10.6, 5]];
  const map = Array.from({ length: H }, () => new Array(W).fill(-1));
  const oval = (x, y, cx, cy, a, b, r = 0) => { const [u, v] = [(x - cx) * Math.cos(r) + (y - cy) * Math.sin(r), -(x - cx) * Math.sin(r) + (y - cy) * Math.cos(r)]; return (u / a) ** 2 + (v / b) ** 2 < 1; };
  // 털 한 뭉치의 소용돌이 (가로 6, 세로 6)
  const curl = ['.++++.', '+....+', '+.++.+', '+.+..+', '+..++.', '.+....'];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const [x, y] = [i + 0.5, (j + 0.5) * K];
    let c = -1;
    const leg = (a, b) => x > a && x < b && y > 0.4 && y < 10;
    if (leg(12, 15) || leg(17, 20) || leg(25, 28) || leg(30, 33)) c = y < 2 ? 3 : 2;
    if (oval(x, y, 4.2, 18, 3.3, 2.1, -0.5)) c = 1; // 꼬리
    if (puffs.some(([a, b, r]) => oval(x, y, a, b, r, r)) || oval(x, y, 21, 17, 13, 8)) {
      c = 1;
      const row = Math.floor((j - 10) / 7);
      const [u, v] = [(i - 5 + (row & 1) * 4 + 80) % 8, j - 10 - row * 7];
      if (row >= 0 && row < 4 && u < 6 && v < 6 && curl[5 - v][u] === '+' && oval(x, y, 21, 17, 14.5, 10)) c = 3;
    }
    if (oval(x, y, 34.5, 23, 5, 5.5)) c = 1; // 목덜미
    if (oval(x, y, 39, 24.2, 4.4, 4.4) || oval(x, y, 42.6, 21.8, 4.2, 2.7, -0.25)) c = 2; // 얼굴과 주둥이
    if (oval(x, y, 32.2, 25.2, 4, 1.75, 0.22)) c = 2; // 귀
    if (oval(x, y, 32, 25.1, 2.2, 0.75, 0.22)) c = 3;
    if (oval(x, y, 38.4, 28.6, 4.6, 2.7) || oval(x, y, 41.4, 27.6, 2.2, 1.7)) c = 1; // 이마의 털
    map[j][i] = c;
  }
  const eye = (i, j) => { map[j][i] = 1; };
  eye(41, 29); eye(42, 29); map[26][46] = map[26][45] = 3;
  return map; // 맨 아랫줄이 0
}

export function createChart(cols, rows) {
  const data = new Uint8Array(cols * rows);
  const mid = Math.floor(cols / 2);
  const set = (i, j, c) => { if (i >= 0 && i < cols && j >= 0 && j < rows && c >= 0) data[j * cols + i] = c; };
  const stamp = (m, x, y, flip = false) => m.forEach((l, j) => l.forEach((c, i) => { if (c) set(x + (flip ? l.length - 1 - i : i), y + m.length - 1 - j, c); }));
  /** 가운데를 맞춰 되풀이 */
  const repeat = (m, y, period, flipHalf = false) => { const w = m[0].length; const n = Math.ceil(cols / period / 2) + 1; for (let k = -n; k <= n; k++) { const x = mid + k * period - Math.floor(w / 2); stamp(m, x, y, flipHalf && k < 0); } };
  const line = (y, fn) => { for (let i = 0; i < cols; i++) set(i, y, fn(((i - mid) % 60 + 60) % 60)); };
  const dots = (y) => { line(y, (i) => (i % 2 ? 1 : -1)); };
  const zig = (y, up) => { for (let k = 0; k < 4; k++) line(y + k, (i) => { const d = Math.abs((i % 6) - 3); return (up ? 3 - d >= k : 3 - d >= 3 - k) ? 1 : -1; }); };
  const bandHearts = (y) => { dots(y); repeat(heart, y + 2, 10); dots(y + 9); return 10; };
  const bandLambs = (y) => { zig(y, true); line(y + 5, () => 3); repeat(lamb, y + 6, 17, true); line(y + 17, () => 3); zig(y + 19, false); return 23; };
  const bandFlakes = (y) => { line(y, () => 1); line(y + 1, (i) => (i % 4 < 2 ? 3 : -1)); repeat(flake, y + 3, 15); line(y + 15, (i) => (i % 4 < 2 ? 3 : -1)); line(y + 16, () => 1); return 17; };
  // 아래 띠들 → 큰 양 → 위 띠들. 남는 높이는 띠를 더 넣어 채움
  const big = bigSheep();
  const middle = big.length + 4;
  const under = [];
  const over = [];
  let room = rows - middle;
  const kinds = [[bandLambs, 24], [bandFlakes, 18], [bandHearts, 11]];
  let k = 0;
  while (k < 12) { const side = k % 2 ? under : over; const n = k === 0 ? 1 : k; const [f, h] = kinds[n % 3]; if (room >= h) { side.push(f); room -= h; } k++; }
  let y = Math.max(0, Math.floor(room / 2)) + 1;
  if (!under.length && room >= 6) { zig(0, true); line(5, () => 3); y = 6; }
  for (const f of under) y += f(y) + 1;
  const base = y + 1;
  for (let j = 0; j < big.length; j++) for (let i = 0; i < 50; i++) set(mid - 24 + i, base + j, big[j][i]);
  // 양옆의 전나무와 눈송이
  if (cols > 74) for (const s of [-1, 1]) {
    stamp(fir, mid + s * 37 - 6, base);
    if (cols > 100) { stamp(lamb, mid + s * 50 - 7, base - 1, s > 0); stamp(flake, mid + s * 53 - 5, base + 22); }
    stamp(flake, mid + s * 38 - 5, base + 26);
  }
  for (let q = 0; q < cols * 0.5; q++) { // 성긴 눈
    const [i, j] = [(q * 37 + 11) % cols, base + 2 + ((q * 53) % (big.length - 3))];
    let free = true;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (data[(j + b) * cols + i + a]) free = false;
    if (free) set(i, j, 1);
  }
  y = base + big.length + 2;
  for (const f of over) y += f(y) + 1;
  return data;
}
