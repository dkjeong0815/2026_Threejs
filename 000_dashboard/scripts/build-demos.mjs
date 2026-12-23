// 데모를 대시보드용(상대 경로)으로 빌드합니다. 네 개씩 동시에 실행합니다.
//   npm run demos              전체
//   npm run demos -- 013_new   지정한 데모만
import { spawn } from 'node:child_process';
import path from 'node:path';
import { demos } from '../src/demos.js';
import { REPO } from './demo-builds.mjs';

const VITE = path.join(REPO, 'node_modules', 'vite', 'bin', 'vite.js'); // 저장소 맨 위에 한 번만 설치한 Vite
const only = process.argv.slice(2);
const queue = demos.map((d) => d.folder).filter((f) => !only.length || only.includes(f));

function build(folder) {
  const cwd = path.join(REPO, folder);
  return new Promise((resolve) => {
    let log = '';
    const p = spawn(process.execPath, [VITE, 'build', '--base', './'], { cwd });
    p.stdout.on('data', (d) => (log += d));
    p.stderr.on('data', (d) => (log += d));
    p.on('error', (e) => resolve({ code: 1, log: String(e) }));
    p.on('close', (code) => resolve({ code, log }));
  });
}

async function worker() {
  for (let folder; (folder = queue.shift()); ) {
    const { code, log } = await build(folder);
    console.log(`${code === 0 ? '✓' : '✗'} ${folder}`);
    if (code !== 0) {
      console.error(log);
      process.exitCode = 1;
    }
  }
}
if (!queue.length) console.error('빌드할 데모가 없습니다. src/demos.js의 폴더 이름을 확인하세요.');
await Promise.all(Array.from({ length: 4 }, worker));
