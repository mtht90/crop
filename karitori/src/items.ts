import * as THREE from 'three';
import { CROPS } from './data';
import type { Assets } from './assets';
import type { CropView } from './crops';
import { STALL, height } from './world';

type Item = { c: number; n: number; mode: 0 | 1 | 2; t: number; p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; from: THREE.Vector3; rest: boolean };
type Bit = { p: THREE.Vector3; v: THREE.Vector3; r: number; s: number; t: number; life: number; k: number };
const CAP = 2600, BITS = 700;
export const TABLE = new THREE.Vector3(7.2, 1.0, STALL.z);
// 地面に落ち着いたときの高さ
const LIE = [0.1, 0.07, 0.11, 0.1, 0.1, 0.08, 0.19];

/** 抜けて宙を舞う作物と、土・葉・コインのかけら */
export class Items {
  list: Item[] = []; private im: THREE.InstancedMesh[]; private bits: Bit[] = []; private bm: THREE.InstancedMesh[]; private o = new THREE.Object3D(); readonly group = new THREE.Group();
  constructor(a: Assets, view: CropView) {
    this.im = CROPS.map((_, i) => { const m = new THREE.InstancedMesh(view.items[i], view.itemMat, CAP); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); return m; });
    const clod = new THREE.MeshLambertMaterial({ color: '#6b3a1c' }), coin = a.part('coin')[0];
    this.bm = [new THREE.InstancedMesh(a.geo('rock5'), clod, BITS), new THREE.InstancedMesh(coin.geometry, coin.material, BITS)];
    for (const m of this.bm) { m.count = 0; m.castShadow = true; m.frustumCulled = false; this.group.add(m); }
  }
  spawn(c: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, mode: 0 | 1 | 2 = 0, n = 1, delay = 0) {
    if (this.list.length >= CAP) { const i = this.list.findIndex((q) => q.mode === 0 && q.c === c); if (i >= 0) { this.list[i].n += n; return; } }
    const R = () => (Math.random() - 0.5) * 2;
    this.list.push({ c, n, mode, t: -delay, p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(vx, vy, vz), r: new THREE.Euler(R() * 0.4, Math.random() * 6.3, R() * 0.4), w: new THREE.Vector3(R() * 7, R() * 4, R() * 7), from: new THREE.Vector3(x, y, z), rest: false });
  }
  burst(kind: 0 | 1, x: number, y: number, z: number, n: number, pow = 1) {
    for (let i = 0; i < n && this.bits.length < BITS; i++) { const a = Math.random() * 6.3, s = Math.random() * 1.7 * pow; this.bits.push({ k: kind, p: new THREE.Vector3(x + Math.cos(a) * 0.08, y, z + Math.sin(a) * 0.08), v: new THREE.Vector3(Math.cos(a) * s, (1.6 + Math.random() * 2.6) * Math.sqrt(pow), Math.sin(a) * s), r: a, s: kind ? 1 : 0.025 + Math.random() * 0.055, t: 0, life: kind ? 0.8 : 0.7 + Math.random() * 0.7 }); }
  }
  private you = new THREE.Vector3();
  /** take: かごに入れられた数を返す。sold: 売り場に着いた */
  update(dt: number, you: THREE.Vector3, reach: number, take: (c: number, n: number) => number, sold: (c: number, n: number) => void, suck?: (x: number, z: number) => boolean) {
    const L = this.list, tmp = new THREE.Vector3(); this.you.copy(you);
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; q.t += dt; if (q.t < 0) continue;
      if (q.mode === 2) {
        const k = Math.min(1, q.t / 0.5); q.p.lerpVectors(q.from, TABLE, k); q.p.y += Math.sin(k * Math.PI) * 0.9; q.r.x += q.w.x * dt; q.r.z += q.w.z * dt;
        if (k >= 1) { sold(q.c, q.n); L[i] = L[L.length - 1]; L.pop(); } continue;
      }
      if (q.mode === 1) {
        tmp.set(you.x, you.y - 0.55, you.z).sub(q.p); const d = tmp.length(); q.v.multiplyScalar(Math.exp(-dt * 7)).addScaledVector(tmp, (dt * (55 + q.t * 40)) / Math.max(d, 0.2)); q.p.addScaledVector(q.v, dt); q.r.x += q.w.x * dt;
        if (d < 0.6 || q.t > 1.6) { const got = take(q.c, q.n); if (got >= q.n) { L[i] = L[L.length - 1]; L.pop(); } else { q.n -= got; q.mode = 0; q.t = 0; q.v.set((Math.random() - 0.5) * 2, 2.2, (Math.random() - 0.5) * 2 - 1); q.rest = false; } }
        continue;
      }
      if (!q.rest) {
        q.v.y -= 13 * dt; q.p.addScaledVector(q.v, dt); q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt;
        const g = height(q.p.x, q.p.z) + LIE[q.c];
        if (q.p.y < g && q.v.y < 0) { q.p.y = g; if (q.v.y > -1.6) { q.rest = true; q.r.x = q.c === 6 ? 0 : 1.45 + (Math.random() - 0.5) * 0.3; q.r.z = (Math.random() - 0.5) * 0.3; q.r.y = Math.random() * 6.3; } else { q.v.y *= -0.32; q.v.x *= 0.5; q.v.z *= 0.5; q.w.multiplyScalar(0.5); } }
      }
      if (q.t > 0.55 && (Math.hypot(q.p.x - you.x, q.p.z - you.z) < reach || suck?.(q.p.x, q.p.z)) && take(q.c, 0) >= 0) { q.mode = 1; q.t = 0; q.v.set(0, 2.4, 0); }
    }
    for (const m of this.im) m.count = 0;
    for (const q of L) { if (q.t < 0) continue; const m = this.im[q.c]; this.o.position.copy(q.p); this.o.rotation.copy(q.r); this.o.scale.setScalar(q.mode === 2 ? 0.8 : q.mode === 1 ? Math.max(0.2, Math.min(1, (Math.hypot(q.p.x - this.you.x, q.p.y - this.you.y, q.p.z - this.you.z) - 0.35) / 1.3)) : 1); this.o.updateMatrix(); m.setMatrixAt(m.count++, this.o.matrix); }
    for (const m of this.im) if (m.count) m.instanceMatrix.needsUpdate = true;
    for (const m of this.bm) m.count = 0;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; b.t += dt; if (b.t > b.life) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
      b.v.y -= 11 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.03) { b.p.y = 0.03; b.v.multiplyScalar(0.3); b.v.y = 0; }
      const m = this.bm[b.k]; this.o.position.copy(b.p); this.o.rotation.set(b.r + b.t * 9, b.r, b.t * 7); this.o.scale.setScalar(b.s * Math.min(1, (b.life - b.t) * 5)); this.o.updateMatrix(); m.setMatrixAt(m.count++, this.o.matrix);
    }
    for (const m of this.bm) if (m.count) m.instanceMatrix.needsUpdate = true;
  }
  /** 足もとに残っている数(かごがいっぱいの案内用) */
  loose() { let n = 0; for (const q of this.list) if (q.mode === 0) n += q.n; return n; }
}
