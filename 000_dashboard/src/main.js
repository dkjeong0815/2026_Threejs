import { demos, TAGS } from './demos.js';

const $ = (id) => document.getElementById(id);
const BASE = import.meta.env.BASE_URL;
new FontFace('Dashboard Serif', `url(${BASE}assets/font/NotoSerifKR-SemiBold.woff2)`, { weight: '600' })
  .load().then((face) => document.fonts.add(face)).catch(() => {}); // 폰트가 없으면 시스템 명조체
const demoUrl = (d) => `${BASE}demos/${d.folder}/`;
const number = (d) => d.folder.slice(0, 3);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const PROBLEM = {
  missing: '빌드 필요',
  absolute: '대시보드용 빌드 필요',
};
const status = await fetch(`${BASE}demos/status.json`).then((r) => r.json()).catch(() => ({}));

// ── 목록 ──
let filter = null;
let playing = null;
const visible = () => demos.filter((d) => !filter || d.tags.includes(filter));

const cards = new Map(demos.map((d) => {
  const img = el('img', { src: `${BASE}assets/image/dashboard/${d.folder}.jpg`, alt: '', width: 1280, height: 720 });
  img.addEventListener('error', () => img.remove()); // 썸네일이 없는 PC에서는 빈 칸으로 둠
  const notes = el('p', { className: 'how' }, d.how);
  const badges = el('span', { className: 'badges' });
  if (d.webgpu) badges.append(el('span', {}, 'WebGPU 전용'));
  const problem = PROBLEM[status[d.folder]];
  if (problem) badges.append(el('span', { className: 'warn', title: `npm run demos -- ${d.folder}` }, problem));

  const link = el('a', { href: `#${d.folder}` },
    el('div', { className: 'thumb' }, img),
    el('h2', {}, el('span', { className: 'num' }, number(d)), ` ${d.name}`, badges),
    el('p', {}, d.desc),
    notes);
  const card = el('li', {}, link);
  $('grid').append(card);
  return [d, card];
}));

function setFilter(tag) {
  filter = tag;
  for (const [d, card] of cards) card.hidden = !visible().includes(d);
  for (const b of $('filters').children) b.setAttribute('aria-pressed', String(b.value === (tag ?? '')));
}
for (const tag of [null, ...TAGS]) {
  const count = tag ? demos.filter((d) => d.tags.includes(tag)).length : demos.length;
  const b = el('button', { type: 'button', value: tag ?? '' }, tag ?? '전체', el('span', { className: 'count' }, String(count)));
  b.addEventListener('click', () => setFilter(tag));
  $('filters').append(b);
}
setFilter(null);

// ── 실행 ── (주소의 #폴더 이름이 곧 상태: 뒤로 가기와 즐겨찾기가 그대로 동작)
function show() {
  const demo = demos.find((d) => d.folder === decodeURIComponent(location.hash.slice(1))) ?? null;
  if (demo === playing) return;
  const last = playing;
  playing = demo;
  $('stage').replaceChildren(); // 이전 데모를 없애 GPU를 비움
  $('viewer').hidden = !demo;
  $('list').inert = Boolean(demo);
  document.body.classList.toggle('playing', Boolean(demo));
  document.title = demo ? `${demo.name} — 2026 Three.js` : '2026 Three.js — 대시보드';
  if (!demo) {
    cards.get(last)?.querySelector('a').focus({ preventScroll: true });
    return;
  }
  if (!visible().includes(demo)) setFilter(null);
  $('current').textContent = `${number(demo)} ${demo.name}`;
  $('external').href = demoUrl(demo);
  const problem = PROBLEM[status[demo.folder]];
  if (problem) {
    $('stage').append(el('p', { className: 'problem' }, `${problem}: 000_dashboard 폴더에서 `, el('code', {}, `npm run demos -- ${demo.folder}`), ' 를 실행한 뒤 새로고침하세요.'));
    return;
  }
  const frame = el('iframe', { src: demoUrl(demo), title: demo.name, allow: 'microphone; fullscreen' });
  frame.addEventListener('load', () => {
    // 데모가 키 입력을 가져가므로 같은 단축키를 데모 창에도 연결
    frame.contentWindow.addEventListener('keydown', onKey);
    frame.contentWindow.addEventListener('pointermove', wakeBar);
    frame.contentWindow.focus();
  });
  $('stage').append(frame);
  wakeBar();
}

const close = () => { location.hash = ''; };
function step(dir) {
  const list = visible();
  const i = list.indexOf(playing);
  // 넘겨 본 데모가 뒤로 가기에 쌓이지 않도록 replace
  location.replace(`#${list[(i + dir + list.length) % list.length].folder}`);
}
function onKey(e) {
  if (!playing || e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === 'Escape') return close();
  // 슬라이더, 입력창, 선택 상자에서는 화살표를 원래 용도로 둠
  if (e.target.closest?.('input, select, textarea')) return;
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
}

let barTimer;
function wakeBar() {
  $('bar').classList.remove('idle');
  clearTimeout(barTimer);
  barTimer = setTimeout(() => $('bar').classList.add('idle'), 2500);
}

$('close').addEventListener('click', close);
$('prev').addEventListener('click', () => step(-1));
$('next').addEventListener('click', () => step(1));
addEventListener('keydown', onKey);
addEventListener('pointermove', wakeBar);
addEventListener('hashchange', show);
show();
