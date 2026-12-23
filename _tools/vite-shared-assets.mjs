// 저장소 공용 에셋 폴더(../_assets)를 데모에서 쓰기 위한 Vite 플러그인
//
// 원본 폴더 구조를 그대로 URL과 배포 폴더에 씁니다.
//   _assets/splat/butterfly.spz  →  /assets/splat/butterfly.spz  →  dist/assets/splat/butterfly.spz
//
// - 개발(npm run dev): _assets 폴더 전체를 /assets/ 경로로 제공합니다.
// - 빌드(npm run build): 그 데모가 실제로 쓰는 에셋만 dist/assets/<종류>/에 복사합니다.
//   · 데모 소스(src, index.html, css 등)에서 'assets/3d/car.glb' 같은 경로를 찾아 자동으로 포함
//   · 코드에서 경로를 조합하는 경우 include 옵션에 assets 기준 경로를 적습니다(파일 또는 폴더)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_DIR = fileURLToPath(new URL('..', import.meta.url));
export const ASSETS_DIR = fileURLToPath(new URL('../_assets', import.meta.url));
export const ASSET_TYPES = ['3d', 'splat', 'image', 'texture', 'hdri', 'video', 'audio', 'font'];
const URL_PREFIX = 'assets';

const SOURCE_EXT = new Set(['.js', '.mjs', '.ts', '.jsx', '.tsx', '.html', '.css', '.json', '.vue', '.svelte', '.glsl', '.wgsl']);
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'public']);
const SKIP_FILES = new Set(['.gitkeep', 'README.md']);
// 'assets/3d/car.glb' → 그룹 1: '3d/car.glb'
const REF_RE = new RegExp(`${URL_PREFIX}/((?:${ASSET_TYPES.join('|')})/[\\w\\-./%]+\\.[A-Za-z0-9]+)`, 'g');

const MIME = {
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.obj': 'text/plain', '.fbx': 'application/octet-stream',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.gif': 'image/gif', '.avif': 'image/avif', '.ktx2': 'image/ktx2', '.hdr': 'application/octet-stream',
  '.exr': 'application/octet-stream', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.json': 'application/json', '.txt': 'text/plain',
};

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) walk(full, out);
    } else out.push(full);
  }
  return out;
}

function findReferences(root) {
  const refs = new Set();
  for (const file of walk(root)) {
    const base = path.basename(file);
    if (!SOURCE_EXT.has(path.extname(file)) || base === 'package-lock.json' || base.startsWith('vite.config.')) continue;
    for (const m of fs.readFileSync(file, 'utf8').matchAll(REF_RE)) refs.add(decodeURIComponent(m[1]));
  }
  return refs;
}

// 개발 서버: /assets/<종류>/... 요청을 공용 _assets 폴더의 파일로 응답 (Range 지원: 비디오 탐색용)
function serveAssets(req, res, next) {
  const url = decodeURIComponent((req.url ?? '').split('?')[0]);
  const rel = url.replace(/^\/+/, '');
  if (!ASSET_TYPES.some((t) => rel.startsWith(`${t}/`))) return next();

  const abs = path.join(ASSETS_DIR, rel);
  if (!abs.startsWith(ASSETS_DIR + path.sep) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    res.statusCode = 404;
    return res.end('Not found');
  }

  const size = fs.statSync(abs).size;
  res.setHeader('Content-Type', MIME[path.extname(abs).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-cache');

  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0;
  let end = size - 1;
  if (range) {
    start = range[1] ? Number(range[1]) : size - Number(range[2]);
    end = range[1] && range[2] ? Number(range[2]) : size - 1;
    if (start > end || end >= size) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${size}`);
      return res.end();
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.setHeader('Content-Length', end - start + 1);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(abs, { start, end }).pipe(res);
}

export function sharedAssets({ include = [] } = {}) {
  let root;
  return {
    name: 'shared-assets',
    config(config) {
      // 전체 복사(publicDir)는 쓰지 않고, 개발은 미들웨어로 / 빌드는 골라서 복사합니다.
      // Vite 캐시도 맨 위 node_modules 안에 데모별로 모아, 데모 폴더에 node_modules가 생기지 않게 합니다.
      const name = path.basename(path.resolve(config.root ?? process.cwd()));
      return { publicDir: false, cacheDir: path.join(REPO_DIR, 'node_modules', '.vite', name) };
    },
    configResolved(config) {
      root = config.root;
    },
    configureServer(server) {
      server.middlewares.use(`/${URL_PREFIX}`, serveAssets);
    },
    generateBundle() {
      const wanted = new Set([...findReferences(root), ...include.map((p) => p.replace(/^\/?(assets\/)?/, ''))]);
      const files = new Set();
      const missing = [];

      for (const rel of wanted) {
        const abs = path.join(ASSETS_DIR, rel);
        if (!abs.startsWith(ASSETS_DIR) || !fs.existsSync(abs)) {
          missing.push(rel);
        } else if (fs.statSync(abs).isDirectory()) {
          for (const f of walk(abs)) files.add(path.relative(ASSETS_DIR, f));
        } else files.add(rel);
      }

      let bytes = 0;
      let count = 0;
      for (const rel of [...files].sort()) {
        const relUrl = rel.split(path.sep).join('/');
        if (SKIP_FILES.has(path.basename(relUrl))) continue;
        const source = fs.readFileSync(path.join(ASSETS_DIR, rel));
        const fileName = `${URL_PREFIX}/${relUrl}`;
        bytes += source.length;
        count++;
        this.emitFile({ type: 'asset', fileName, source });
        console.log(`[shared-assets]   ${fileName}`);
      }

      const mb = (bytes / 1024 / 1024).toFixed(2);
      console.log(`[shared-assets] ${count}개 에셋 복사 → dist/${URL_PREFIX}/ (${mb} MB)`);
      for (const rel of missing) {
        console.warn(`[shared-assets] ⚠ _assets/${rel} 없음 — 코드에서 참조하지만 복사하지 못했습니다`);
      }
    },
  };
}
