// 유리창 빗방울 — CPU로 미끄러짐 · 합쳐짐 · 꼬리 방울을 계산하고, 결과를 "방울 지도" 캔버스에 그립니다.
//
// 방울 지도(RGBA): R, G = 방울 표면 법선 x, y (0.5 = 평평) · B = 두께 · A = 방울이 있는 정도
// 김 서림 지도(A): 1 = 완전히 서림, 0 = 닦임. 미끄러지는 방울 · 마우스가 지나간 자리는 닦이고 천천히 다시 서립니다.
import * as THREE from 'three/webgpu';

const SCALE = 0.5; // 방울 지도 해상도 (화면 CSS px 대비)
const FOG_SCALE = 0.25;
const SPRITE = 128;

function rand(a, b) {
  return a + Math.random() * (b - a);
}

/** 법선 · 두께를 색으로 담은 방울 그림 한 장 (모든 방울이 이 그림을 늘려 씀) */
function makeDropSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(SPRITE, SPRITE);
  for (let y = 0; y < SPRITE; y++) {
    for (let x = 0; x < SPRITE; x++) {
      const dx = ((x + 0.5) / SPRITE) * 2 - 1;
      const dy = ((y + 0.5) / SPRITE) * 2 - 1;
      const d = Math.hypot(dx, dy);
      const i = (y * SPRITE + x) * 4;
      if (d >= 1) continue;
      const thick = Math.sqrt(1 - d * d);
      img.data[i] = Math.round((dx * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((dy * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round(thick * 255);
      img.data[i + 3] = Math.round(Math.min(1, (1 - d) / 0.08) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace; // 색이 아니라 데이터
  return t;
}

export function createDrops() {
  const sprite = makeDropSprite();

  const dropCanvas = document.createElement('canvas');
  const dropCtx = dropCanvas.getContext('2d');
  const microCanvas = document.createElement('canvas'); // 멈춰 있는 잔 물방울 (누적)
  const microCtx = microCanvas.getContext('2d');
  const fogCanvas = document.createElement('canvas');
  const fogCtx = fogCanvas.getContext('2d');

  const dropTexture = canvasTexture(dropCanvas);
  const fogTexture = canvasTexture(fogCanvas);

  let W = 1;
  let H = 1;
  let drops = [];

  const params = {
    rain: 1, // 비 양
    fogReturn: 8, // 김이 다시 서리는 시간(초)
  };

  function resize(w, h) {
    W = w;
    H = h;
    dropCanvas.width = microCanvas.width = Math.ceil(w * SCALE);
    dropCanvas.height = microCanvas.height = Math.ceil(h * SCALE);
    fogCanvas.width = Math.ceil(w * FOG_SCALE);
    fogCanvas.height = Math.ceil(h * FOG_SCALE);
    fogCtx.fillStyle = '#fff';
    fogCtx.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
    dropTexture.dispose();
    fogTexture.dispose();
    dropTexture.image = dropCanvas;
    fogTexture.image = fogCanvas;
    drops = drops.filter((d) => d.x < w && d.y < h);
  }

  function spawn(x = rand(0, W), y = rand(-20, H), r = null) {
    const big = Math.random();
    const radius = r ?? (big < 0.7 ? rand(2.5, 5) : big < 0.95 ? rand(5, 9) : rand(9, 14));
    drops.push({
      x, y, r: radius,
      vy: 0,
      vx: 0,
      stick: rand(0.4, 1.0), // 유리에 붙어 있으려는 정도 (클수록 늦게 미끄러짐)
      trailAt: y,
      life: 0,
    });
  }

  /** 잔 물방울을 지움 (원 모양으로) */
  function eraseMicro(x, y, r) {
    microCtx.globalCompositeOperation = 'destination-out';
    microCtx.beginPath();
    microCtx.arc(x * SCALE, y * SCALE, r * SCALE, 0, Math.PI * 2);
    microCtx.fill();
    microCtx.globalCompositeOperation = 'source-over';
  }
  /** 김을 닦음 (가장자리가 부드러운 원) */
  function wipeFog(x, y, r, strength = 1) {
    const fx = x * FOG_SCALE;
    const fy = y * FOG_SCALE;
    const fr = r * FOG_SCALE;
    const g = fogCtx.createRadialGradient(fx, fy, 0, fx, fy, fr);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(0.6, `rgba(0,0,0,${strength * 0.8})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    fogCtx.globalCompositeOperation = 'destination-out';
    fogCtx.fillStyle = g;
    fogCtx.beginPath();
    fogCtx.arc(fx, fy, fr, 0, Math.PI * 2);
    fogCtx.fill();
    fogCtx.globalCompositeOperation = 'source-over';
  }

  /** 마우스로 문지르기: 김 · 잔 물방울 · 큰 방울을 함께 닦음 */
  function wipe(x, y, r = 56) {
    wipeFog(x, y, r, 1);
    eraseMicro(x, y, r * 0.85);
    drops = drops.filter((d) => Math.hypot(d.x - x, d.y - y) > r * 0.8);
  }

  function update(dt) {
    // 새 방울 · 잔 물방울
    const n = params.rain * dt;
    let k = n * 26;
    while (k > 0) { if (Math.random() < k) spawn(); k -= 1; }
    microCtx.globalAlpha = 1;
    let m = Math.round(params.rain * dt * 450);
    while (m-- > 0) {
      const r = rand(0.6, 2.0) * SCALE * (Math.random() < 0.1 ? 1.8 : 1);
      microCtx.drawImage(sprite, rand(0, microCanvas.width) - r, rand(0, microCanvas.height) - r, r * 2, r * 2);
    }
    // 잔 물방울은 아주 천천히 마름
    microCtx.globalCompositeOperation = 'destination-out';
    microCtx.fillStyle = `rgba(0,0,0,${Math.min(1, dt * 0.12)})`;
    microCtx.fillRect(0, 0, microCanvas.width, microCanvas.height);
    microCtx.globalCompositeOperation = 'source-over';

    // 김이 다시 서림: 남은 차이를 시간 상수 fogReturn/3 로 채움
    const a = 1 - Math.exp((-dt * 3) / params.fogReturn);
    fogCtx.fillStyle = `rgba(255,255,255,${a})`;
    fogCtx.fillRect(0, 0, fogCanvas.width, fogCanvas.height);

    // 큰 방울: 무거우면 미끄러짐
    const born = [];
    for (const d of drops) {
      d.life += dt;
      const heavy = d.r > 6 * d.stick + 2.5;
      if (heavy) {
        const g = 260 * (d.r / 10) * (Math.random() < 0.92 ? 1 : 0.1); // 가끔 멈칫
        d.vy = Math.min(d.vy + g * dt, 60 + d.r * 22);
        d.vx += rand(-1, 1) * 40 * dt;
        d.vx *= Math.exp(-dt * 6);
      } else {
        d.vy *= Math.exp(-dt * 8);
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;

      if (d.vy > 8) {
        // 지나간 자리: 김 · 잔 물방울을 닦고, 가끔 꼬리 방울을 떨굼
        wipeFog(d.x, d.y - d.r * 0.4, d.r * 1.0, 0.4);
        eraseMicro(d.x, d.y - d.r * 0.3, d.r * 0.95);
        if (d.y - d.trailAt > rand(d.r * 2.5, d.r * 6) && d.r > 3.5) {
          const tr = d.r * rand(0.22, 0.38);
          born.push({ x: d.x + rand(-1, 1), y: d.y - d.r * 1.2, r: tr, vy: 0, vx: 0, stick: 1, trailAt: d.y, life: 0 });
          d.r = Math.sqrt(Math.max(1, d.r * d.r - tr * tr)); // 물을 나눠 준 만큼 작아짐
          d.trailAt = d.y;
        }
      }
    }
    drops.push(...born);

    // 합쳐짐: 겹친 두 방울 → 넓이를 더한 한 방울 (x 순으로 정렬해 가까운 것만 비교)
    drops.sort((p, q) => p.x - q.x);
    for (let i = 0; i < drops.length; i++) {
      const a1 = drops[i];
      if (a1.dead) continue;
      for (let j = i + 1; j < drops.length; j++) {
        const b = drops[j];
        if (b.x - a1.x > 30) break;
        if (b.dead) continue;
        const rr = (a1.r + b.r) * 0.8;
        if (Math.abs(b.y - a1.y) < rr && Math.hypot(b.x - a1.x, b.y - a1.y) < rr) {
          const [big, small] = a1.r >= b.r ? [a1, b] : [b, a1];
          big.r = Math.min(18, Math.sqrt(big.r * big.r + small.r * small.r));
          big.vy = Math.max(big.vy, small.vy);
          big.stick *= 0.85;
          small.dead = true;
        }
      }
    }
    drops = drops.filter((d) => !d.dead && d.y - d.r < H + 10 && d.r > 0.8);
    if (drops.length > 1500) drops.splice(0, drops.length - 1500);

    // 그리기: 잔 물방울 층 위에 큰 방울 (움직이면 세로로 조금 늘어남)
    dropCtx.clearRect(0, 0, dropCanvas.width, dropCanvas.height);
    dropCtx.drawImage(microCanvas, 0, 0);
    for (const d of drops) {
      const stretch = 1 + Math.min(d.vy / 400, 0.35);
      const rx = d.r * SCALE;
      const ry = d.r * SCALE * stretch;
      dropCtx.drawImage(sprite, d.x * SCALE - rx, d.y * SCALE - ry * 1.1, rx * 2, ry * 2);
    }

    dropTexture.needsUpdate = true;
    fogTexture.needsUpdate = true;
  }

  return {
    dropTexture,
    fogTexture,
    params,
    resize,
    update,
    wipe,
    spawn,
    get count() { return drops.length; },
  };
}
