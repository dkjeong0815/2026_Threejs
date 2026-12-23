// 설치된 Edge/Chrome을 창 없이 띄워 데모를 실행하고 썸네일을 _assets/image/dashboard/ 에 저장합니다.
//   npm run thumbs              전체
//   npm run thumbs -- 003_dust  지정한 데모만
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { demos } from '../src/demos.js';
import { REPO } from './demo-builds.mjs';

const OUT = path.join(REPO, '_assets', 'image', 'dashboard');
const BROWSER = [
  process.env.BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && fs.existsSync(p));
if (!BROWSER) throw new Error('Chrome 또는 Edge를 찾지 못했습니다. BROWSER_PATH로 지정하세요.');

const only = process.argv.slice(2);
const queue = demos.filter((d) => !only.length || only.includes(d.folder));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HIDE = '#panel, #clock { display: none !important }';

const server = await createServer({ server: { port: 5190, strictPort: false }, logLevel: 'error' });
await server.listen();
const origin = `http://localhost:${server.httpServer.address().port}`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dashboard-thumbs-'));
const browser = spawn(BROWSER, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
  '--enable-unsafe-webgpu', '--mute-audio', '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' });
// Edge는 주소를 출력하지 않으므로 프로필 폴더에 생기는 포트 파일을 읽음 (1줄: 포트, 2줄: 경로)
const portFile = path.join(profile, 'DevToolsActivePort');
let wsUrl;
for (let i = 0; i < 100 && !wsUrl; i++) {
  await sleep(150);
  const [port, wsPath] = fs.existsSync(portFile) ? fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/) : [];
  if (wsPath) wsUrl = `ws://127.0.0.1:${port}${wsPath}`;
}
if (!wsUrl) {
  browser.kill();
  throw new Error('브라우저가 응답하지 않습니다');
}

// 최소한의 DevTools 프로토콜 클라이언트
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let nextId = 0;
const pending = new Map();
const listeners = new Map(); // sessionId → 이벤트 처리 함수
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (!m.id) return listeners.get(m.sessionId)?.(m);
  const { resolve, reject } = pending.get(m.id);
  pending.delete(m.id);
  m.error ? reject(new Error(m.error.message)) : resolve(m.result);
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  pending.set(++nextId, { resolve, reject });
  ws.send(JSON.stringify({ id: nextId, method, params, sessionId }));
});

async function shoot({ folder, shot = {} }) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => send(method, params, sessionId);
  const errors = [];
  listeners.set(sessionId, ({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map((a) => a.value ?? a.description).join(' '));
    if (method === 'Network.responseReceived' && params.response.status >= 400 && !params.response.url.endsWith('/favicon.ico')) errors.push(`${params.response.status} ${params.response.url}`);
  });
  const run = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) errors.push(`shot: ${r.exceptionDetails.exception?.description}`);
    return r.result.value;
  };
  try {
    await Promise.all([cdp('Runtime.enable'), cdp('Page.enable'), cdp('Network.enable')]);
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }); // 뒤에 있는 탭도 느려지지 않게
    await cdp('Page.navigate', { url: `${origin}/demos/${folder}/` });
    await sleep(shot.warmup ?? 4000);
    await run(`document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(HIDE)} }))`);
    if (shot.run) await run(shot.run);
    await sleep(shot.wait ?? 1000);
    const backend = await run(`document.getElementById('backend')?.textContent`);
    const { data } = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
    fs.writeFileSync(path.join(OUT, `${folder}.jpg`), Buffer.from(data, 'base64'));
    console.log(`${errors.length ? '⚠' : '✓'} ${folder} · ${backend}`);
  } catch (e) {
    errors.push(e.message);
    console.log(`✗ ${folder}`);
  }
  for (const e of errors) console.log(`    ${e}`);
  if (errors.length) process.exitCode = 1;
  await send('Target.closeTarget', { targetId });
}

fs.mkdirSync(OUT, { recursive: true });
try {
  // GPU에 무리가 가지 않도록 두 개씩만 동시에
  await Promise.all(Array.from({ length: 2 }, async () => {
    for (let demo; (demo = queue.shift()); ) await shoot(demo);
  }));
} finally {
  const closed = new Promise((r) => browser.once('exit', r));
  await send('Browser.close').catch(() => {});
  await Promise.race([closed, sleep(5000)]);
  await server.close();
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
process.exit();
