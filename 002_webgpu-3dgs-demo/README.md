# WebGPU × 3DGS Glowing Border 데모

three.js **r187 (WebGPURenderer + TSL)**과 **Spark 2.4 (3D Gaussian Splatting)**를 한 화면에서 함께 쓰는 Vite 프로젝트입니다.
상위 폴더의 CSS glowing border / particles.js 눈 효과를 3D로 옮겨 만들었습니다.

## 실행

```bash
cd 002_webgpu-3dgs-demo
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/ 에 정적 빌드
```

## 구성

| 레이어 | 렌더러 | 내용 |
| --- | --- | --- |
| 아래 `#splat-canvas` | `THREE.WebGLRenderer` + Spark `SparkRenderer` | 3DGS 스플랫(`SplatMesh`) |
| 위 `#fx-canvas` (투명) | `THREE.WebGPURenderer` (`three/webgpu`) | TSL 네온 테두리 + TSL 컴퓨트 파티클 |

- `src/main.js`: 카메라 하나와 OrbitControls를 두 레이어가 같이 쓰고, 렌더 루프 하나에서 두 레이어를 순서대로 그립니다.
- `src/splatLayer.js`: 스플랫을 로드하고 테두리 안에 들어가게 크기와 중심을 맞춥니다. 상하 반전과 자동 회전도 여기서 처리합니다.
- `src/fxLayer.js`
  - **Glowing 테두리**: 둥근 사각형 SDF 위에 원작 색(`#89ff00`, `#00bcd4`)이 둘레를 따라 흐르는 그라디언트와 하이라이트를 입혔습니다. 모두 TSL 노드로 작성했습니다.
  - **GPU 파티클**: `instancedArray` 스토리지 버퍼를 쓰고, `Fn().compute()`로 매 프레임 위치를 갱신한 뒤 `SpriteNodeMaterial`로 인스턴스 렌더링합니다.

### 왜 캔버스를 두 개로 나눴나

Spark 2.x는 GLSL `ShaderMaterial`을 쓰고 `WebGLRenderer`만 지원하기 때문에 `WebGPURenderer` 씬에 바로 넣을 수 없습니다.
그래서 두 렌더러를 각자의 캔버스에 그리고 그 캔버스를 겹쳤습니다. `three`와 `three/webgpu`가 같은 `three.core.js`를 쓰므로 카메라와 `Object3D`는 그대로 공유됩니다.

**제한 사항**: 두 레이어는 깊이 버퍼를 공유하지 않습니다. 그래서 효과 레이어가 항상 스플랫 위에 덮이고, 파티클이 스플랫 뒤로 가려지지 않습니다.

## 스플랫 파일

- 기본으로 `https://sparkjs.dev/assets/splats/butterfly.spz`를 불러옵니다.
- `.ply` / `.spz` / `.splat` / `.ksplat` / `.sog` 파일은 패널에서 열거나 화면에 끌어다 놓으면 됩니다.

## 브라우저

- WebGPU: Chrome/Edge 113+, Safari 26+, Firefox 141+(Windows) 등에서 지원합니다.
- WebGPU가 없으면 `WebGPURenderer`가 WebGL2 백엔드로 자동 전환되고, 패널에 `WebGL2 (폴백)`으로 표시됩니다.
