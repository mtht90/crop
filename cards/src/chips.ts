import * as THREE from 'three';
import { loadGltf, track } from './stage';

// ポーカーのチップ。山(Pile)は位置と額だけを持つ目に見えない Object3D で、
// 色ごとの InstancedMesh にまとめて毎フレーム描く(チップが多くても描く回数は10回)

/** 色と額。額の大きい順 */
export const DENOMS: { color: string; value: number }[] = [
  { color: 'black', value: 100 },
  { color: 'green', value: 50 },
  { color: 'blue', value: 25 },
  { color: 'red', value: 10 },
  { color: 'white', value: 5 },
];
/** チップも見やすいよう、実物より少し大きく */
const SCALE = 1.35;
const R = 0.0195 * SCALE;
const H = 0.0033 * SCALE;
const MAX_COL = 16; // 1本の高さの上限(超えたら隣にもう1本)
const CAP = 400;

/** 額を色ごとの枚数に分ける。いろいろな色が混ざるよう、大きい額から6割ずつ */
export function breakdown(amount: number): number[] {
  const out: number[] = [];
  let a = amount;
  DENOMS.forEach((d, i) => {
    const last = i === DENOMS.length - 1;
    const n = last ? Math.ceil(a / d.value) : Math.floor((a * 0.6) / d.value);
    out.push(n);
    a -= n * d.value;
  });
  return out;
}

export class Pile extends THREE.Object3D {
  amount = 0;
  private counts: number[] = [];
  private seed = Math.random() * 1000;
  constructor(amount = 0) {
    super();
    this.setAmount(amount);
  }
  setAmount(amount: number) {
    this.amount = Math.max(0, amount);
    this.counts = breakdown(this.amount);
  }
  addAmount(d: number) {
    this.setAmount(this.amount + d);
  }
  /** この山のチップ1枚ずつの位置(山の中の座標)と色の番号 */
  layout(out: { c: number; m: THREE.Matrix4 }[], tmp: THREE.Matrix4) {
    const cols: { c: number; n: number }[] = [];
    this.counts.forEach((n, c) => {
      while (n > 0) {
        cols.push({ c, n: Math.min(n, MAX_COL) });
        n -= MAX_COL;
      }
    });
    // 横一列(多いときは2列)に並べる
    const per = cols.length > 5 ? Math.ceil(cols.length / 2) : cols.length;
    const gap = R * 2.15;
    cols.forEach((col, k) => {
      const row = Math.floor(k / per), i = k % per;
      const n = Math.min(per, cols.length - row * per);
      const x = (i - (n - 1) / 2) * gap;
      const z = row * gap * 0.95;
      for (let j = 0; j < col.n; j++) {
        const h = Math.sin(this.seed + k * 7.1 + j * 3.3);
        const m = new THREE.Matrix4().makeRotationY(h * 3);
        m.setPosition(x + h * 0.0012, j * H, z + Math.cos(this.seed + j * 5.7) * 0.0012);
        out.push({ c: col.c, m: tmp.copy(this.matrixWorld).multiply(m).clone() });
      }
    });
  }
}

export class ChipRenderer {
  readonly piles = new Set<Pile>();
  private meshes: THREE.InstancedMesh[][] = [];
  private tmp = new THREE.Matrix4();

  async load(scene: THREE.Scene) {
    const g = await track('チップ', loadGltf('gen/poker_chips.json'));
    for (const d of DENOMS) {
      const node = g.scene.getObjectByName(`Chip_${d.color}`)!;
      const parts: THREE.Mesh[] = [];
      node.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh);
      });
      this.meshes.push(
        parts.map((p) => {
          const geo = p.geometry.clone();
          geo.scale(SCALE, SCALE, SCALE);
          const im = new THREE.InstancedMesh(geo, p.material, CAP);
          im.count = 0;
          im.castShadow = true;
          im.receiveShadow = true;
          im.frustumCulled = false;
          scene.add(im);
          return im;
        }),
      );
    }
  }

  /** 毎フレーム: 山の位置からチップを並べ直す */
  update() {
    if (!this.meshes.length) return;
    const all: { c: number; m: THREE.Matrix4 }[] = [];
    for (const p of this.piles) {
      if (!p.visible || !p.parent || p.amount <= 0) continue;
      p.updateMatrixWorld();
      p.layout(all, this.tmp);
    }
    const n = new Array(DENOMS.length).fill(0);
    for (const { c, m } of all) {
      if (n[c] >= CAP) continue;
      for (const im of this.meshes[c]) im.setMatrixAt(n[c], m);
      n[c]++;
    }
    this.meshes.forEach((ms, c) =>
      ms.forEach((im) => {
        im.count = n[c];
        im.instanceMatrix.needsUpdate = true;
      }),
    );
  }
}
