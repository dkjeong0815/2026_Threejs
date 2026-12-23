// 에셋 없이 코드로 만드는 흑백 스튜디오 환경 — 유리·크롬이 비칠 주변 빛
// 검은 방 안에 밝은 띠 조명(소프트박스) 몇 개를 두고, PMREM으로 반사용 환경맵을 만듭니다.
import * as THREE from 'three/webgpu';

export function createStudioEnvironment(renderer) {
  const env = new THREE.Scene();

  const room = new THREE.Mesh(
    new THREE.SphereGeometry(12, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0x060607, side: THREE.BackSide }),
  );
  env.add(room);

  // 띠 조명: 크기(가로, 세로) · 위치 · 밝기
  const softbox = (w, h, position, intensity) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(intensity, intensity, intensity), side: THREE.DoubleSide }),
    );
    m.position.set(...position);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  softbox(2.2, 9, [-7, 2, 3], 3.2); // 왼쪽 세로 키 라이트
  softbox(1.0, 9, [7, 1, -3], 2.2); // 오른쪽 뒤 림 띠
  softbox(9, 1.4, [0, 8, 0], 1.6); // 위쪽 띠
  softbox(3.5, 2.5, [1.5, -1, 8], 0.5); // 앞쪽 약한 채움
  softbox(14, 0.4, [0, -6, -6], 0.9); // 바닥 쪽 가는 수평선 반사

  // 희미한 회색 바닥: 크롬 아래쪽에 지평선처럼 비침
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(11, 48),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.16, 0.17) }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  env.add(floor);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(env, 0.025);
  pmrem.dispose();
  env.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return target.texture;
}
