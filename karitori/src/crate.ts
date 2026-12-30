import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';

/** 場所ごとに決まった、ばらつき(0〜1) */
export const hash = (a: number, b = 0) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); };
/** 作物を山もりにした木箱。幅は 0.74 */
export function cropCrate(a: Assets, view: CropView, c: number) {
  const g = new THREE.Group(), b = a.make('box'), bb = new THREE.Box3().setFromObject(b), z = bb.getSize(new THREE.Vector3()), mat = ((b.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial).clone(), it = view.items[c], ib = new THREE.Box3().setFromBufferAttribute(it.attributes.position as THREE.BufferAttribute), iz = ib.getSize(new THREE.Vector3()), ic = ib.getCenter(new THREE.Vector3());
  b.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); for (const m of b.children) (m as THREE.Mesh).material = mat; g.add(b);
  // にんじん・こむぎ・たまねぎは立てて、ほかは山もりにする
  const up = c < 3, big = c === 6, n = big ? 5 : up ? (c === 1 ? 26 : 14) : c === 5 ? 16 : 22, k = up ? (z.y * 1.15) / iz.y : Math.min((z.z * (big ? 0.62 : 0.44)) / Math.max(iz.x, iz.z), (z.z * 0.62) / iz.y), full = new THREE.InstancedMesh(it, view.itemMat, n), o = new THREE.Object3D(), back = new THREE.Matrix4().makeTranslation(-ic.x, -ic.y, -ic.z), row = c === 1 ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const u = hash(i, c), v = hash(i + 50, c), t = Math.floor(i / row); o.scale.setScalar(k);
    if (up) { o.position.set((((i % row) + 0.5 + (t % 2) * 0.3) / row - 0.5) * z.x * 0.8, z.y * (0.62 + 0.12 * u + (c === 1 ? 0.2 : 0)), ((t + 0.5) / Math.ceil(n / row) - 0.5) * z.z * 0.7); o.rotation.set(-0.15 + 0.3 * u, u * 6, (v - 0.5) * 0.35); }
    else { o.position.set((u - 0.5) * z.x * (big ? 0.6 : 0.72), z.y * (0.55 + (0.5 * i) / n), (v - 0.5) * z.z * (big ? 0.4 : 0.66)); o.rotation.set(u * 6, v * 6, hash(i, 9) * 6); if (c === 5) o.rotation.set(1.35, 0, (v - 0.5) * 0.7); }
    o.updateMatrix(); full.setMatrixAt(i, o.matrix.multiply(back));
  }
  full.castShadow = full.receiveShadow = true; full.frustumCulled = false; g.add(full); g.scale.setScalar(0.74 / z.x); return { g, full, mat, /** 箱の高さ */ h: (z.y * 0.74) / z.x };
}
