// 森:Blender が配置を決めた木(数万本)を、種類ごとに 1 回の描画(インスタンス)でまとめて描く。
// 木の形はここで作る。葉の部分は白で作っておき、1 本ずつの色(紅葉・桜など)を掛ける。

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry } from './materials';

const TRUNK = new THREE.Color(0.32, 0.25, 0.2);

function paint(g: THREE.BufferGeometry, c: THREE.Color) {
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

function lumpy(g: THREE.BufferGeometry, amt: number, seed: number) {
  const r = mulberry(seed);
  const p = g.attributes.position as THREE.BufferAttribute;
  // 同じ位置の頂点は同じだけ動かす(割れ目ができないように)
  const moved = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let s = moved.get(k);
    if (s === undefined) {
      s = 1 + (r() * 2 - 1) * amt;
      moved.set(k, s);
    }
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  return g;
}

/** 高さ 1 の木の形(根元が原点) */
function shape(kind: string): THREE.BufferGeometry {
  const W = new THREE.Color(1, 1, 1);
  const parts: THREE.BufferGeometry[] = [];
  const trunk = (h: number, r: number) => {
    const t = new THREE.CylinderGeometry(r * 0.7, r, h, 5, 1, true);
    t.translate(0, h / 2 - 0.02, 0);
    parts.push(paint(t, TRUNK));
  };
  if (kind === 'conifer') {
    trunk(0.3, 0.035);
    for (let k = 0; k < 3; k++) {
      const c = new THREE.ConeGeometry(0.3 - k * 0.07, 0.42, 7, 1);
      c.translate(0, 0.32 + k * 0.22, 0);
      parts.push(paint(lumpy(c.toNonIndexed(), 0.06, k + 3), W));
    }
  } else if (kind === 'cypress') {
    trunk(0.1, 0.03);
    const pts = [0, 0.09, 0.12, 0.11, 0.08, 0.04, 0].map((r, i) => new THREE.Vector2(r, i / 6));
    const l = new THREE.LatheGeometry(pts, 7);
    parts.push(paint(lumpy(l.toNonIndexed(), 0.08, 5), W));
  } else if (kind === 'umbrella') {
    trunk(0.78, 0.03);
    const pts = [[0, -0.05], [0.32, -0.08], [0.45, 0], [0.38, 0.07], [0.18, 0.12], [0, 0.13]].map(
      ([r, y]) => new THREE.Vector2(r, y),
    );
    const l = new THREE.LatheGeometry(pts, 9);
    l.translate(0, 0.82, 0);
    parts.push(paint(lumpy(l.toNonIndexed(), 0.1, 7), W));
  } else if (kind === 'palm') {
    trunk(0.85, 0.03);
    for (let k = 0; k < 7; k++) {
      const f = new THREE.ConeGeometry(0.06, 0.45, 3, 1);
      f.rotateZ(-Math.PI / 2 + 0.35);
      f.translate(0.22, 0.83, 0);
      f.rotateY((k / 7) * Math.PI * 2);
      parts.push(paint(f.toNonIndexed(), W));
    }
  } else {
    // 丸い広葉樹(3 つの葉のかたまり)
    trunk(0.45, 0.045);
    const blobs: [number, number, number, number][] = [[0, 0.66, 0, 0.3], [0.13, 0.56, 0.07, 0.22], [-0.1, 0.58, -0.09, 0.23]];
    blobs.forEach(([x, y, z, r], i) => {
      const s = new THREE.IcosahedronGeometry(r, 1);
      s.scale(1, 0.85, 1);
      s.translate(x, y, z);
      parts.push(paint(lumpy(s, 0.12, i + 11), W));
    });
  }
  const nonIdx = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  for (const p of nonIdx) {
    for (const k of Object.keys(p.attributes)) if (!['position', 'normal', 'color'].includes(k)) p.deleteAttribute(k);
    if (!p.attributes.normal) p.computeVertexNormals();
  }
  return mergeGeometries(nonIdx)!;
}

/**
 * trees: { 種類: [x, y, z, 高さ, r, g, b, ...] }(three の座標、色は 0〜255)
 * density: 画質に応じて間引く割合(1 = 全部)
 */
export function buildForest(
  trees: Record<string, number[]>,
  material: THREE.Material,
  density = 1,
): THREE.Group {
  const group = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const r = mulberry(99);
  for (const [kind, flat] of Object.entries(trees)) {
    const n = flat.length / 7;
    if (!n) continue;
    const keep: number[] = [];
    for (let i = 0; i < n; i++) if (r() < density) keep.push(i);
    const geo = shape(kind);
    const mesh = new THREE.InstancedMesh(geo, material, keep.length);
    keep.forEach((i, j) => {
      const o = i * 7;
      const h = flat[o + 3];
      const w = kind === 'cypress' ? h : h * (0.85 + r() * 0.3);
      p.set(flat[o], flat[o + 1], flat[o + 2]);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2);
      s.set(w, h, w);
      m.compose(p, q, s);
      mesh.setMatrixAt(j, m);
      c.setRGB(flat[o + 4] / 255, flat[o + 5] / 255, flat[o + 6] / 255, THREE.SRGBColorSpace);
      mesh.setColorAt(j, c);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}
