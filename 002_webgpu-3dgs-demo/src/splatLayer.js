// 3D Gaussian Splatting 레이어 — Spark(WebGL2) 담당
// Spark 2.x 는 THREE.WebGLRenderer 전용이므로 별도의 WebGL2 캔버스에서 렌더링합니다.
import * as THREE from 'three';
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark';

const FIT_SIZE = 1.8; // 테두리(2.4 × 3.0) 안에 들어가도록 맞출 최대 크기
const FLIP = new THREE.Quaternion(1, 0, 0, 0); // X축 180° — 대부분의 3DGS 파일은 Y축이 아래 방향

export function createSplatLayer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x060c21, 1);

  const scene = new THREE.Scene();
  const spark = new SparkRenderer({ renderer });
  scene.add(spark);

  // spin(자동 회전) > fit(크기·중심 보정) > orient(상하 반전) > SplatMesh
  const spin = new THREE.Group();
  const fit = new THREE.Group();
  const orient = new THREE.Group();
  scene.add(spin);
  spin.add(fit);
  fit.add(orient);

  let mesh = null;
  let loadId = 0;
  let flipped = true;

  function applyFit() {
    if (!mesh?.isInitialized) return;
    orient.quaternion.copy(flipped ? FLIP : new THREE.Quaternion());
    orient.updateMatrix();

    const box = mesh.getBoundingBox(true).clone().applyMatrix4(orient.matrix);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = FIT_SIZE / Math.max(size.x, size.y, size.z, 1e-6);

    fit.scale.setScalar(scale);
    fit.position.copy(center).multiplyScalar(-scale);
  }

  /** @param {{url?: string, fileBytes?: ArrayBuffer, fileName?: string}} source */
  async function load(source) {
    const id = ++loadId;
    const next = new SplatMesh(source);
    orient.add(next);
    try {
      await next.initialized;
    } catch (err) {
      orient.remove(next);
      next.dispose();
      throw err;
    }
    // 그 사이 다른 파일 로드가 시작됐다면 이 결과는 버림
    if (id !== loadId) {
      orient.remove(next);
      next.dispose();
      return null;
    }
    if (mesh) {
      orient.remove(mesh);
      mesh.dispose();
    }
    mesh = next;
    applyFit();
    return mesh;
  }

  return {
    renderer,
    scene,
    spin,
    load,
    setFlip(v) {
      flipped = v;
      applyFit();
    },
    get numSplats() {
      return mesh?.packedSplats?.numSplats ?? mesh?.extSplats?.numSplats ?? 0;
    },
    setSize(w, h) {
      renderer.setSize(w, h, false);
    },
    render(camera) {
      renderer.render(scene, camera);
    },
  };
}
