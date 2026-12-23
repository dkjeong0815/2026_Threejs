// 데모들의 빌드 결과(../<폴더>/dist)를 서버 하나로 보여주는 Vite 플러그인
//   개발: /demos/<폴더>/...     →  ../<폴더>/dist/...
//         /demos/status.json   →  데모별 빌드 상태 { "<폴더>": "ready" | "missing" | "absolute" }
//   빌드: 위 파일들을 dist/demos/ 에 복사
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { demos } from '../src/demos.js';

export const REPO = fileURLToPath(new URL('../../', import.meta.url));
const folders = new Set(demos.map((d) => d.folder));
const distOf = (folder) => path.join(REPO, folder, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg',
};

function buildState(folder) {
  const html = path.join(distOf(folder), 'index.html');
  if (!fs.existsSync(html)) return 'missing';
  // 데모 폴더에서 그냥 npm run build 하면 '/assets/...' 절대 경로가 되어 하위 경로에서 열리지 않음
  return /(?:src|href)="\/assets\//.test(fs.readFileSync(html, 'utf8')) ? 'absolute' : 'ready';
}
const status = () => JSON.stringify(Object.fromEntries([...folders].map((f) => [f, buildState(f)])));

function serve(req, res, next) {
  let url;
  try {
    url = decodeURIComponent((req.url ?? '').split('?')[0]);
  } catch {
    return next();
  }
  res.setHeader('Cache-Control', 'no-cache');
  if (url === '/status.json') {
    res.setHeader('Content-Type', MIME['.json']);
    return res.end(status());
  }
  const [, folder, ...rest] = url.split('/');
  if (!folders.has(folder)) return next();

  const root = distOf(folder);
  const file = path.join(root, rest.join('/') || 'index.html');
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  res.setHeader('Content-Type', MIME[path.extname(file)] ?? 'application/octet-stream');
  res.setHeader('Content-Length', fs.statSync(file).size);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

export function demoBuilds() {
  let outDir;
  return {
    name: 'demo-builds',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/demos', serve);
    },
    writeBundle() {
      for (const folder of folders) {
        const state = buildState(folder);
        if (state !== 'ready') {
          console.warn(`[demo-builds] ⚠ ${folder}: ${state} — npm run demos 를 먼저 실행하세요`);
          continue;
        }
        fs.cpSync(distOf(folder), path.join(outDir, 'demos', folder), { recursive: true });
      }
      fs.mkdirSync(path.join(outDir, 'demos'), { recursive: true });
      fs.writeFileSync(path.join(outDir, 'demos', 'status.json'), status());
    },
  };
}
