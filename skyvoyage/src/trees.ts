// 森:Blender が配置を決めた木(数万本)を、種類ごとにインスタンスでまとめて描く。
// 木の形はここで作る。葉の部分は白っぽく作っておき、1 本ずつの色(紅葉・桜など)を掛ける。
//
// 近くの木は細かい形(葉のかたまりを何十も重ね、枝を出す)、遠くは簡単な形。
// 森を 320 m 角の区画に分け、カメラからの距離で区画ごとに細かい形と簡単な形を切り替える。

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry } from './materials';

const TRUNK = new THREE.Color(0.3, 0.24, 0.19);
const TILE = 320;
const NEAR = 320; // これより近い区画は細かい形

// なめらかなゆらぎ(葉のかたまりのでこぼこ)
function wobble(x: number, y: number, z: number, s: number) {
  return (
    Math.sin(x * 7.1 + s) * Math.sin(y * 6.3 + s * 1.7) * Math.sin(z * 7.7 + s * 2.3) * 0.6 +
    Math.sin(x * 15.3 + s * 3.1) * Math.sin(y * 13.7) * Math.sin(z * 14.9 + s) * 0.3 +
    Math.sin(x * 31.0 + s) * Math.sin(y * 29.0 + s) * Math.sin(z * 33.0) * 0.15
  );
}

function finish(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(k)) n.deleteAttribute(k);
  return n;
}

function paint(g: THREE.BufferGeometry, c: THREE.Color) {
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/**
 * 葉のかたまり:でこぼこの球。色は外側・上ほど明るく、内側・下は暗く(葉の重なりの影)。
 * center は木全体の中心(内側かどうかの判断に使う)
 */
function leafBlob(
  r: number, pos: THREE.Vector3, sq: [number, number, number], detail: number, seed: number,
  center: THREE.Vector3, amt = 0.28, tint = 1,
) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + wobble(v.x, v.y, v.z, seed) * amt;
    v.multiplyScalar(k * r).multiply(new THREE.Vector3(...sq)).add(pos);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  const q = ng.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(q.count * 3);
  for (let i = 0; i < q.count; i++) {
    v.fromBufferAttribute(q, i);
    const out = v.clone().sub(center);
    const h = THREE.MathUtils.clamp((v.y - center.y) / (r * 3) + 0.5, 0, 1);
    const rad = THREE.MathUtils.clamp(out.length() / (r * 2.2), 0, 1);
    // 葉の 1 枚 1 枚の明暗(細かいまだら)
    const speck = 0.88 + 0.24 * (0.5 + 0.5 * Math.sin(v.x * 53 + v.y * 37 + v.z * 41 + seed));
    const l = (0.45 + 0.35 * h + 0.3 * rad) * speck * tint;
    col.set([l, l, l], i * 3);
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
}

/** 幹や枝:p0 から p1 へ、先細りの円柱 */
function limb(p0: THREE.Vector3, p1: THREE.Vector3, r0: number, r1: number, seg = 6) {
  const d = p1.clone().sub(p0);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(p0.x, p0.y, p0.z);
  return paint(finish(g), TRUNK);
}

/** 少し曲がった幹(いくつかの節をつなぐ) */
function bentTrunk(pts: THREE.Vector3[], r0: number, r1: number, seg = 6) {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = r0 + (r1 - r0) * (i / (pts.length - 1));
    const b = r0 + (r1 - r0) * ((i + 1) / (pts.length - 1));
    out.push(limb(pts[i], pts[i + 1], a, b, seg));
  }
  return out;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** 高さ 1 の木の形(根元が原点)。hi = 近くで見る細かい形 */
function shape(kind: string, hi: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const r = mulberry(kind.length * 31 + (hi ? 7 : 3));
  const det = hi ? 2 : 1;
  if (kind === 'conifer') {
    // 杉・松:垂れ下がる枝の段を重ねる
    parts.push(limb(V(0, 0, 0), V(0, 0.95, 0), 0.03, 0.006, hi ? 6 : 4));
    const tiers = hi ? 9 : 4;
    for (let k = 0; k < tiers; k++) {
      const t = k / (tiers - 1);
      const y = 0.2 + t * 0.72;
      const rad = (0.3 - t * 0.24) * (0.9 + r() * 0.2);
      const seg = hi ? 11 : 7;
      const c = new THREE.ConeGeometry(rad, hi ? 0.2 : 0.36, seg, 1, true);
      const p = c.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < 0) {
          // 縁をぎざぎざに垂らす
          const a = Math.atan2(p.getZ(i), p.getX(i));
          const j = 1 + 0.18 * Math.sin(a * 5 + k) + 0.1 * (r() - 0.5);
          p.setXYZ(i, p.getX(i) * j, p.getY(i) - 0.05 * Math.abs(Math.sin(a * 3 + k)), p.getZ(i) * j);
        }
      }
      c.translate(0, y + (hi ? 0.1 : 0.12), 0);
      c.computeVertexNormals();
      const g = finish(c);
      const q = g.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(q.count * 3);
      for (let i = 0; i < q.count; i++) {
        const out = Math.hypot(q.getX(i), q.getZ(i)) / Math.max(rad, 1e-3);
        const l = 0.42 + 0.45 * out * (0.6 + 0.4 * t);
        col.set([l, l, l], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      parts.push(g);
    }
  } else if (kind === 'cypress') {
    // イトスギ:細長い炎のような形
    parts.push(limb(V(0, 0, 0), V(0, 0.15, 0), 0.03, 0.025, 5));
    const n = hi ? 7 : 3;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const w = 0.12 * Math.sin(Math.PI * Math.pow(t, 0.8)) + 0.02;
      parts.push(leafBlob(w, V((r() - 0.5) * 0.02, 0.08 + t * 0.86, (r() - 0.5) * 0.02), [1, 1.9, 1], det, k * 3.1, V(0, 0.5, 0), 0.22));
    }
  } else if (kind === 'umbrella') {
    // カサマツ:途中で分かれる幹と、平たい傘の葉
    const top = V(0.05, 0.74, 0.02);
    parts.push(...bentTrunk([V(0, 0, 0), V(0.03, 0.35, 0), V(-0.02, 0.58, 0.01), top], 0.035, 0.02, hi ? 6 : 4));
    const ctr = V(0, 0.84, 0);
    const n = hi ? 11 : 4;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.5;
      const d = k === 0 ? 0 : 0.18 + r() * 0.17;
      const p = V(Math.cos(a) * d, 0.82 + r() * 0.06 - d * 0.12, Math.sin(a) * d);
      if (hi && k > 0) parts.push(limb(top, p.clone().add(V(0, -0.04, 0)), 0.014, 0.006, 4));
      parts.push(leafBlob(hi ? 0.15 + r() * 0.05 : 0.3, p, [1, hi ? 0.42 : 0.35, 1], det, k * 1.7, ctr, 0.25));
    }
  } else if (kind === 'palm') {
    // ヤシ:しなる幹と、垂れ下がる羽のような葉
    const pts = [V(0, 0, 0), V(0.03, 0.3, 0), V(0.08, 0.6, 0), V(0.13, 0.85, 0)];
    parts.push(...bentTrunk(pts, 0.035, 0.024, hi ? 7 : 4));
    const crown = pts[3];
    const fr = hi ? 13 : 7;
    for (let k = 0; k < fr; k++) {
      const a = (k / fr) * Math.PI * 2 + r() * 0.3;
      const len = 0.38 + r() * 0.12;
      const lift = 0.25 - r() * 0.35;
      const segs = hi ? 7 : 3;
      const dir = V(Math.cos(a), 0, Math.sin(a));
      const side = V(-Math.sin(a), 0, Math.cos(a));
      const pos: number[] = [];
      const cols: number[] = [];
      const pt = (t: number) => crown.clone().addScaledVector(dir, t * len).add(V(0, lift * t * len * 2 - t * t * len * 0.9, 0));
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs, t1 = (s + 1) / segs;
        const w0 = 0.09 * Math.sin(Math.PI * Math.min(1, t0 * 1.3 + 0.05)), w1 = 0.09 * Math.sin(Math.PI * Math.min(1, t1 * 1.3 + 0.05));
        const a0 = pt(t0), a1 = pt(t1);
        // 中心の葉軸から両側へ、少し垂れた羽
        for (const sg of [-1, 1]) {
          const b0 = a0.clone().addScaledVector(side, sg * w0).add(V(0, -w0 * 0.5, 0));
          const b1 = a1.clone().addScaledVector(side, sg * w1).add(V(0, -w1 * 0.5, 0));
          const tri = sg > 0 ? [a0, b0, b1, a0, b1, a1] : [a0, b1, b0, a0, a1, b1];
          for (const p of tri) pos.push(p.x, p.y, p.z);
          const l = 0.55 + 0.4 * (1 - t0);
          for (let i = 0; i < 6; i++) cols.push(l, l, l);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      g.computeVertexNormals();
      parts.push(g);
    }
    // 実(ココナツ)と、葉の付け根のかたまり
    parts.push(leafBlob(0.04, crown.clone().add(V(0, -0.02, 0)), [1, 0.8, 1], 1, 3, crown, 0.2, 0.6));
  } else {
    // 広葉樹:幹が枝分かれし、その先に葉のかたまりがたくさん
    const ctr = V(0, 0.64, 0);
    const top = V(0.02, 0.42, 0);
    parts.push(limb(V(0, 0, 0), top, 0.05, 0.035, hi ? 7 : 5));
    const n = hi ? 12 : 3;
    if (!hi) {
      parts.push(leafBlob(0.3, V(0, 0.66, 0), [1, 0.85, 1], 1, 1, ctr, 0.3));
      parts.push(leafBlob(0.22, V(0.13, 0.56, 0.07), [1, 0.85, 1], 1, 2, ctr, 0.3));
      parts.push(leafBlob(0.23, V(-0.1, 0.58, -0.09), [1, 0.85, 1], 1, 3, ctr, 0.3));
    } else {
      for (let k = 0; k < n; k++) {
        // 楕円体の殻の上にかたまりを並べる(中は空っぽにして軽く)
        const u = r(), w = r();
        const th = u * Math.PI * 2;
        const ph = Math.acos(1 - w * 1.6);
        const p = V(Math.sin(ph) * Math.cos(th) * 0.26, 0.66 + Math.cos(ph) * 0.2, Math.sin(ph) * Math.sin(th) * 0.26);
        if (k < 6) parts.push(limb(top, p.clone().lerp(top, 0.25), 0.022, 0.008, 4));
        parts.push(leafBlob(0.1 + r() * 0.05, p, [1, 0.85, 1], 1, k * 2.3, ctr, 0.3));
      }
      parts.push(leafBlob(0.22, V(0, 0.64, 0), [1, 0.8, 1], 1, 9, ctr, 0.25, 0.7));
    }
  }
  const all = parts.map((p) => finish(p));
  for (const p of all) if (!p.attributes.normal) p.computeVertexNormals();
  return mergeGeometries(all)!;
}

export type Forest = THREE.Group & { updateLod: (cam: THREE.Vector3) => void };

/**
 * trees: { 種類: [x, y, z, 高さ, r, g, b, ...] }(three の座標、色は 0〜255)
 * density: 画質に応じて間引く割合(1 = 全部)
 */
export function buildForest(
  trees: Record<string, number[]>,
  material: THREE.Material,
  density = 1,
  detailed = true,
): Forest {
  const group = new THREE.Group() as Forest;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const r = mulberry(99);
  const tiles: { center: THREE.Vector3; hi: THREE.InstancedMesh[]; lo: THREE.InstancedMesh[] }[] = [];
  const tileMap = new Map<string, (typeof tiles)[number]>();
  for (const [kind, flat] of Object.entries(trees)) {
    const n = flat.length / 7;
    if (!n) continue;
    // 区画ごとに分ける
    const byTile = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      if (r() >= density) continue;
      const o = i * 7;
      const key = `${Math.floor(flat[o] / TILE)},${Math.floor(flat[o + 2] / TILE)}`;
      let a = byTile.get(key);
      if (!a) byTile.set(key, (a = []));
      a.push(i);
    }
    const geoLo = shape(kind, false);
    const geoHi = detailed ? shape(kind, true) : geoLo;
    for (const [key, idx] of byTile) {
      let tile = tileMap.get(key);
      if (!tile) {
        const [tx, tz] = key.split(',').map(Number);
        tile = { center: new THREE.Vector3((tx + 0.5) * TILE, 0, (tz + 0.5) * TILE), hi: [], lo: [] };
        tileMap.set(key, tile);
        tiles.push(tile);
      }
      let ysum = 0;
      const make = (geo: THREE.BufferGeometry) => {
        const mesh = new THREE.InstancedMesh(geo, material, idx.length);
        const rr = mulberry(idx[0] + kind.length);
        idx.forEach((i, j) => {
          const o = i * 7;
          const h = flat[o + 3];
          const w = kind === 'cypress' ? h : h * (0.85 + rr() * 0.3);
          p.set(flat[o], flat[o + 1], flat[o + 2]);
          q.setFromAxisAngle(up, rr() * Math.PI * 2);
          s.set(w, h, w);
          m.compose(p, q, s);
          mesh.setMatrixAt(j, m);
          c.setRGB(flat[o + 4] / 255, flat[o + 5] / 255, flat[o + 6] / 255, THREE.SRGBColorSpace);
          mesh.setColorAt(j, c);
        });
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        return mesh;
      };
      for (const i of idx) ysum += flat[i * 7 + 1];
      tile.center.y = ysum / idx.length;
      const lo = make(geoLo);
      tile.lo.push(lo);
      group.add(lo);
      if (detailed) {
        const hi = make(geoHi);
        hi.visible = false;
        tile.hi.push(hi);
        group.add(hi);
      }
    }
  }
  group.updateLod = (cam: THREE.Vector3) => {
    if (!detailed) return;
    for (const t of tiles) {
      const near = t.center.distanceTo(cam) < NEAR + TILE * 0.71;
      for (const h of t.hi) h.visible = near;
      for (const l of t.lo) l.visible = !near;
    }
  };
  return group;
}
