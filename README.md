# 2026_Threejs

three.js r187(WebGPU + TSL)로 만든 데모 모음입니다.

| 폴더 | 내용 |
| --- | --- |
| [`001_text-particles/`](001_text-particles/) | Google 폰트로 그린 "대한민국"을 10,000개 파티클로 만들어 3초 폭발 → 3초 복귀(S 커브)를 반복 |
| [`002_webgpu-3dgs-demo/`](002_webgpu-3dgs-demo/) | WebGPU TSL 네온 테두리·GPU 파티클 위에 Spark 2.4 3D Gaussian Splatting을 겹쳐 보여주는 데모 |
| [`003_dust/`](003_dust/) | "이 또한 지나가리!"를 먼지 입자 8만 개로 띄우고, 바람에 흩어졌다 다시 모이는 흑백 아트 페이지 (GPU 컴퓨트 curl noise · 마우스 반응) |
| [`004_ink/`](004_ink/) | 미색 종이 위, 물속에 먹이 떨어져 소용돌이치며 번지고 20초에 걸쳐 사라지는 수묵 페이지 (GPU 유체 시뮬레이션 · WebGPU 전용) |
| [`005_breath/`](005_breath/) | 검은 공간에 떠 있는 무광 도자기 구체가 6초 주기로 숨 쉬듯 부풀고, 마우스 쪽으로 당겨지며, 클릭하면 깊은 숨을 쉬는 페이지 (TSL 정점 변형) |
| [`006_horizon/`](006_horizon/) | 가는 선으로 된 지형이 끝없이 흘러오고, 스크롤하면 새벽 → 아침 → 낮 → 해질녘 → 밤으로 하늘 그라디언트가 바뀌는 페이지 |
| [`007_monolith/`](007_monolith/) | 어둠 속 검은 광택 기둥(1:4:9) 둘레를 가는 빛줄기가 24초에 한 바퀴 돌며 반사와 그림자를 만드는 페이지 · 드래그로 빛 각도 조절 |
| [`008_rain/`](008_rain/) | 흐린 밤 도시 불빛이 번지는 김 서린 유리창에 빗방울이 맺혔다 미끄러지며 합쳐지는 페이지 · 문지르면 김이 닦였다가 다시 서림 (방울 굴절 셰이더) |
| [`009_ripple/`](009_ripple/) | 검은 수면에 달빛이 비치고, 클릭한 곳에서 퍼진 파문이 겹쳐 간섭무늬를 만드는 페이지 · 마이크를 켜면 소리에 수면이 떨림 (GPU 파동 방정식 · WebGPU 전용) |
| [`010_thread/`](010_thread/) | 빈 공간에 떠다니는 가는 흰 실 한 가닥이 원 · 하트 · ∞ · 별 · 나선으로 엉켰다 풀리는 페이지 · 실을 끌어 잡아당기면 탄력 있게 출렁임 (Verlet 물리) |
| [`011_ash/`](011_ash/) | 검은 배경의 흰 종이 위 문장이 주황 불씨 선을 따라 타들어 가고 재가 위로 흩날리는 페이지 · 클릭한 곳에 불씨, 문장 직접 입력 (노이즈 연소 경계 + GPU 재 입자) |
| [`012_prism/`](012_prism/) | 어둠 속 유리 프리즘을 지난 흰 빛줄기가 파장별로 굴절해 무지개 부채로 펼쳐지고, 떠다니는 먼지가 빛줄기 안에서 반짝이는 페이지 · 마우스 높이로 입사각, 드래그로 회전 |

## 에셋

모든 데모는 저장소 루트의 `_assets/` 폴더를 공용 에셋 폴더로 씁니다.
종류별 하위 폴더(`3d`, `splat`, `image`, `texture`, `hdri`, `video`, `audio`, `font`)에 넣고,
코드에서는 원본 폴더 구조 그대로 `/assets/3d/car.glb`처럼 불러옵니다.

- 개발(`npm run dev`): `_assets/` 전체를 `/assets/` 경로로 제공합니다.
- 빌드(`npm run build`): **그 데모가 쓰는 에셋만** `dist/assets/<종류>/`에 복사합니다.
  데모 소스에서 `assets/3d/car.glb` 같은 경로를 자동으로 찾고, 경로를 코드에서 조합하는 에셋은
  `vite.config.js`의 `sharedAssets({ include: ['font/', 'image/logo.png'] })`에 직접 적습니다.
  처리는 [`_tools/vite-shared-assets.mjs`](_tools/vite-shared-assets.mjs)가 합니다.

> `_assets/`는 **로컬 전용**이라 GitHub에 올라가지 않습니다(`.gitignore`).
> 새로 클론한 PC에서는 `_assets/` 폴더를 따로 복사해 넣어야 에셋이 보입니다.

## 실행

```bash
cd 001_text-particles   # 또는 다른 데모 폴더
npm install
npm run dev            # http://localhost:5173
```

WebGPU를 지원하는 브라우저(Chrome / Edge 113+ 등)를 권장합니다. 지원하지 않으면 WebGL2로 자동 전환됩니다.
