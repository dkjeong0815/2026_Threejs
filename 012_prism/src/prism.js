// 투명한 삼각 프리즘 — 면은 거의 투명하고, 비스듬히 보이는 곳(프레넬)과 모서리만 은은하게 빛납니다.
import * as THREE from 'three/webgpu';
import { Fn, vec3, vec4, float, pow, abs, dot, normalize, normalView, positionView } from 'three/tsl';
import { triangle } from './optics.js';

export function createPrism(side, depth) {
  const pts = triangle([0, 0], side, 0);
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);

  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  material.colorNode = Fn(() => {
    const fres = pow(float(1).sub(abs(dot(normalize(normalView), normalize(positionView.negate())))), 3);
    const col = vec3(0.72, 0.8, 0.95).mul(fres.mul(0.55)).add(0.012);
    return vec4(col, fres.mul(0.3).add(0.04));
  })();

  const edgesMat = new THREE.LineBasicNodeMaterial({ color: 0x9aa6bb, transparent: true, opacity: 0.4 });
  const edgeLines = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgesMat);

  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometry, material), edgeLines);
  return group;
}
