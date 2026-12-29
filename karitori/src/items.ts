import * as THREE from 'three';
import { CROPS, PIT, type Stats } from './data';
import type { Assets } from './assets';
import { HOPPER, OUT, OUT_V, TOP, type Belts } from './belts';
import type { CropView } from './crops';
import { height } from './world';

/** 0 落ちている・飛んでいる / 1 自分へ飛んでくる / 2 穴から機械へ / 3 畑のベルトの上 / 4 売り場へのベルトの上 */
type Mode = 0 | 1 | 2 | 3 | 4;
type Item = { c: number; n: number; mode: Mode; t: number; p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; from: THREE.Vector3; rest: boolean; aimed: boolean; line: number; boxed: boolean };
type Crate = { o: THREE.Group; load: THREE.Mesh[]; p: THREE.Vector3; v: THREE.Vector3; bag: number[]; full: boolean; state: 'fly' | 'rest' | 'belt' | 'wait' | 'back'; t: number; line: number; spin: number };
type Bit = { p: THREE.Vector3; v: THREE.Vector3; r: number; s: number; t: number; life: number; k: number };
export type Hooks = {
  /** 持てた数を返す。n が 0 なら、空きがあるかだけ(なければ -1) */ take(c: number, n: number): number;
  /** 穴に落ちた */ pit(c: number, n: number): void; crate(bag: number[], full: boolean): void; /** 木箱が戻った。中身があればそれも */ back(bag: number[] | null): void;
  /** 機械に入った */ made(c: number, n: number): void; sold(c: number, n: number): void;
};
const CAP = 2600, BITS = 700, G = 13;
// 地面に落ち着いたときの高さ
const LIE = [0.1, 0.07, 0.11, 0.1, 0.1, 0.08, 0.19];
/** from から to へ、T 秒で届く投げ方 */
export const toss = (f: THREE.Vector3, x: number, y: number, z: number, T: number) => new THREE.Vector3((x - f.x) / T, (y - f.y + 0.5 * G * T * T) / T, (z - f.z) / T);
/** 作物の山を、箱の中に見せる */
export function pile(v: CropView) {
  const l: THREE.Mesh[] = [];
  for (let i = 0; i < 15; i++) { const m = new THREE.Mesh(v.items[0], v.itemMat); m.visible = false; m.position.set(((i % 5) - 2) * 0.155, 0.27 + Math.floor(i / 5) * 0.075 + (i % 2) * 0.03, (((i * 7) % 3) - 1) * 0.17); m.rotation.set(1.35 + ((i * 13) % 7) * 0.05, ((i * 29) % 11) * 0.5, ((i * 5) % 5) * 0.12 - 0.2); l.push(m); } return l;
}
export function fill(l: THREE.Mesh[], v: CropView, bag: number[], cap: number) {
  const tot = bag.reduce((a, b) => a + b, 0), n = tot === 0 ? 0 : Math.max(1, Math.min(l.length, Math.ceil((tot / cap) * l.length))), pick: number[] = [];
  bag.forEach((b, c) => { if (b) for (let i = 0; i < Math.max(1, Math.round((b / tot) * n)); i++) pick.push(c); });
  l.forEach((m, i) => { m.visible = i < n; if (i >= n) return; const c = pick[(i * 4 + (i % 3)) % pick.length]; m.geometry = v.items[c]; m.scale.setScalar(c === 6 ? 0.55 : 0.8); });
}

/** 抜けて宙を舞う作物、投げた木箱、ベルトの上の荷物と、土・葉・コインのかけら */
export class Items {
  list: Item[] = []; crates: Crate[] = []; private spare: Crate[] = []; private im: THREE.InstancedMesh[]; private boxes: THREE.InstancedMesh; private bits: Bit[] = []; private bm: THREE.InstancedMesh[]; private o = new THREE.Object3D(); readonly group = new THREE.Group(); private a: Assets; private view: CropView; private you = new THREE.Vector3(); private onBelt = 0; private lastOn = new Map<number, Item>();
  constructor(a: Assets, view: CropView) {
    this.a = a; this.view = view;
    this.im = CROPS.map((_, i) => { const m = new THREE.InstancedMesh(view.items[i], view.itemMat, CAP); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); return m; });
    const bp = a.part('box')[0]; this.boxes = new THREE.InstancedMesh(bp.geometry, bp.material, 60); this.boxes.count = 0; this.boxes.castShadow = this.boxes.receiveShadow = true; this.boxes.frustumCulled = false; this.group.add(this.boxes);
    const clod = new THREE.MeshLambertMaterial({ color: '#6b3a1c' }), coin = a.part('coin')[0];
    this.bm = [new THREE.InstancedMesh(a.geo('rock5'), clod, BITS), new THREE.InstancedMesh(coin.geometry, coin.material, BITS)];
    for (const m of this.bm) { m.count = 0; m.castShadow = true; m.frustumCulled = false; this.group.add(m); }
  }
  /** aimed: 穴やベルトへ向かっている。着くまで拾わない */
  spawn(c: number, x: number, y: number, z: number, v: THREE.Vector3, mode: Mode = 0, n = 1, aimed = false) {
    if (this.list.length >= CAP) { const q = this.list.find((k) => (k.mode === 0 || k.mode === 3) && k.c === c); if (q) { q.n += n; return q; } }
    const R = () => (Math.random() - 0.5) * 2;
    const q: Item = { c, n, mode, t: 0, p: new THREE.Vector3(x, y, z), v: v.clone(), r: new THREE.Euler(R() * 0.4, Math.random() * 6.3, R() * 0.4), w: new THREE.Vector3(R() * 7, R() * 4, R() * 7), from: new THREE.Vector3(x, y, z), rest: false, aimed, line: -1, boxed: false }; this.list.push(q); return q;
  }
  /** 穴の底から、機械の口へ跳ねる */
  hop(c: number, n: number) { this.spawn(c, PIT.x + (Math.random() - 0.5) * 1.1, -1.2, PIT.z + (Math.random() - 0.5) * 1.2, new THREE.Vector3(), 2, n); }
  /** 機械から出て、売り場へ流れる */
  ship(c: number, n: number, boxed: boolean) { const q = this.spawn(c, OUT.x0, OUT.y, OUT.z, new THREE.Vector3(), 4, n); q.boxed = boxed; if (!boxed) q.p.z += (Math.random() - 0.5) * 0.5; }
  throwCrate(from: THREE.Vector3, v: THREE.Vector3, bag: number[], full: boolean, cap: number) {
    let k = this.spare.pop(); if (!k) { const o = this.a.make('box'), load = pile(this.view); o.add(...load); for (const m of load) m.castShadow = false; this.group.add(o); k = { o, load, p: new THREE.Vector3(), v: new THREE.Vector3(), bag: [], full: false, state: 'fly', t: 0, line: -1, spin: 0 }; }
    k.p.copy(from); k.v.copy(v); k.bag = bag; k.full = full; k.state = 'fly'; k.t = 0; k.spin = 0; k.o.visible = true; k.o.scale.setScalar(0.62); fill(k.load, this.view, bag, cap); this.crates.push(k);
  }
  burst(kind: 0 | 1, x: number, y: number, z: number, n: number, pow = 1) {
    for (let i = 0; i < n && this.bits.length < BITS; i++) { const a = Math.random() * 6.3, s = Math.random() * 1.7 * pow; this.bits.push({ k: kind, p: new THREE.Vector3(x + Math.cos(a) * 0.08, y, z + Math.sin(a) * 0.08), v: new THREE.Vector3(Math.cos(a) * s, (1.6 + Math.random() * 2.6) * Math.sqrt(pow), Math.sin(a) * s), r: a, s: kind ? 1 : 0.025 + Math.random() * 0.055, t: 0, life: kind ? 0.8 : 0.7 + Math.random() * 0.7 }); }
  }
  /** ねらった所の近くに落ちている作物 */
  pickAt(x: number, z: number, r: number) { let b: Item | null = null; for (const q of this.list) if (q.mode === 0 && q.t > 0.15 && !q.aimed) { const d = Math.hypot(q.p.x - x, q.p.z - z); if (d < r) { r = d; b = q; } } return b; }
  /** 手もとへ引きよせる */
  call(q: Item) { q.mode = 1; q.t = 0; q.v.set(0, 2, 0); }
  /** 種類ごとの、売れる前の数(機械と売り場のあいだの分はのぞく) */
  loose() { const l = CROPS.map(() => 0); for (const q of this.list) if (q.mode === 0 || q.mode === 1 || q.mode === 3) l[q.c] += q.n; for (const k of this.crates) if (k.state !== 'wait') k.bag.forEach((n, c) => { l[c] += n; }); return l; }
  /** 夜のあいだに売れた分を消す */
  clearLine() { this.list = this.list.filter((q) => q.mode !== 2 && q.mode !== 4); }

  update(dt: number, you: THREE.Vector3, st: Stats, B: Belts, h: Hooks, reach: number, suck?: (x: number, z: number) => boolean) {
    const L = this.list, tmp = new THREE.Vector3(), drop = (i: number) => { L[i] = L[L.length - 1]; L.pop(); }; this.you.copy(you); this.onBelt = 0;
    for (const q of L) if (q.mode === 3) this.onBelt++;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; q.t += dt;
      if (q.mode === 2) {
        const k = Math.min(1, q.t / 0.62); q.p.lerpVectors(q.from, HOPPER, k); q.p.y += Math.sin(k * Math.PI) * 1.25; q.r.x += q.w.x * dt; q.r.z += q.w.z * dt; if (k >= 1) { h.made(q.c, q.n); drop(i); } continue;
      }
      if (q.mode === 4) {
        q.p.x += OUT_V * dt; q.r.set(q.boxed ? 0 : 1.5, q.r.y, 0); if (q.p.x >= OUT.x1) { h.sold(q.c, q.n); drop(i); } continue;
      }
      if (q.mode === 3) {
        const l = B.lines[q.line]; if (!l) { q.mode = 0; q.rest = false; continue; } const s = st.beltV * dt; q.p.x += l.dx * s; q.p.z += l.dz * s; q.p.y += (TOP + LIE[q.c] - q.p.y) * Math.min(1, dt * 14);
        if ((q.p.x - l.x) * l.dx + (q.p.z - l.z) * l.dz >= l.len) { if (l.next >= 0) { q.line = l.next; q.p.x += l.dx * 0.12; } else { q.mode = 0; q.rest = false; q.aimed = true; q.t = 0; q.v.set(0, 1.2, st.beltV * 0.6 + 0.6); } } continue;
      }
      if (q.mode === 1) {
        tmp.set(you.x, you.y - 0.55, you.z).sub(q.p); const d = tmp.length(); q.v.multiplyScalar(Math.exp(-dt * 7)).addScaledVector(tmp, (dt * (55 + q.t * 40)) / Math.max(d, 0.2)); q.p.addScaledVector(q.v, dt); q.r.x += q.w.x * dt;
        if (d < 0.6 || q.t > 1.6) { const got = h.take(q.c, q.n); if (got >= q.n) drop(i); else { q.n -= got; q.mode = 0; q.t = 0; q.v.set((Math.random() - 0.5) * 2, 2.2, (Math.random() - 0.5) * 2 - 1); q.rest = false; } }
        continue;
      }
      const inside = B.inPit(q.p.x, q.p.z);
      if (!q.rest || inside) {
        q.rest = false; q.v.y -= G * dt; q.p.addScaledVector(q.v, dt); q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt;
        if (q.p.y < 0 && inside) {
          // すり鉢の壁をすべって、まんなかへ落ちる
          const k = (1 + q.p.y * 0.3) * B.mouth, hx = PIT.hx * k - 0.12, hz = PIT.hz * k - 0.12; q.p.x = PIT.x + Math.max(-hx, Math.min(hx, q.p.x - PIT.x)); q.p.z = PIT.z + Math.max(-hz, Math.min(hz, q.p.z - PIT.z)); q.v.x *= 1 - dt * 9; q.v.z *= 1 - dt * 9; if (q.p.y < -1.35) { h.pit(q.c, q.n); drop(i); }
        }
        if (inside) continue;
        const on = q.p.y < 0.75 && q.v.y < 0 ? B.at(q.p.x, q.p.z) : -1;
        if (on >= 0 && q.p.y < TOP + LIE[q.c] + 0.03) {
          // ベルトに乗る。混みすぎたら、すぐ前の同じ作物とまとめる
          const key = on * 10 + q.c, e = this.lastOn.get(key); if (this.onBelt > 500 && e && e.mode === 3 && e.line === on && e.p.distanceToSquared(q.p) < 2) { e.n += q.n; drop(i); continue; }
          q.mode = 3; q.line = on; q.aimed = false; q.r.x = q.c === 6 ? 0 : 1.45; q.r.z = 0; this.onBelt++; this.lastOn.set(key, q); continue;
        }
        const g = height(q.p.x, q.p.z) + LIE[q.c];
        if (q.p.y < g && q.v.y < 0) { q.p.y = g; q.aimed = false; if (q.v.y > -1.6) { q.rest = true; q.r.x = q.c === 6 ? 0 : 1.45 + (Math.random() - 0.5) * 0.3; q.r.z = (Math.random() - 0.5) * 0.3; q.r.y = Math.random() * 6.3; } else { q.v.y *= -0.32; q.v.x *= 0.5; q.v.z *= 0.5; q.w.multiplyScalar(0.5); } }
      }
      // 吸いこむ穴
      if (st.suck && q.rest && q.t > 0.5 && Math.hypot(Math.max(0, Math.abs(q.p.x - PIT.x) - PIT.hx), Math.max(0, Math.abs(q.p.z - PIT.z) - PIT.hz)) < st.suck) { q.rest = false; q.aimed = true; q.t = 0; q.v.copy(toss(q.p, PIT.x + (Math.random() - 0.5), 0, PIT.z + (Math.random() - 0.5), 0.65)); continue; }
      if (!q.aimed && q.t > 0.55 && ((reach > 0 && Math.hypot(q.p.x - you.x, q.p.z - you.z) < reach) || suck?.(q.p.x, q.p.z)) && h.take(q.c, 0) >= 0) this.call(q);
    }
    this.moveCrates(dt, you, st, B, h); this.draw();
    this.fleck(dt);
  }
  private moveCrates(dt: number, you: THREE.Vector3, st: Stats, B: Belts, h: Hooks) {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const k = this.crates[i]; k.t += dt;
      if (k.state === 'fly') {
        k.v.y -= G * dt; k.p.addScaledVector(k.v, dt); k.spin += dt * 5; const inside = B.inPit(k.p.x, k.p.z, 0.25);
        if (inside && k.p.y < 0.1) { k.p.x += (PIT.x - k.p.x) * Math.min(1, dt * 8); k.p.z += (PIT.z - k.p.z) * Math.min(1, dt * 8); if (k.p.y < -1.3) { h.crate(k.bag, k.full); k.bag = CROPS.map(() => 0); k.state = 'wait'; k.t = 0; k.o.visible = false; } }
        else if (k.v.y < 0) { const on = B.at(k.p.x, k.p.z, 0.1); if (on >= 0 && k.p.y < TOP) { k.state = 'belt'; k.line = on; k.spin = 0; k.p.y = TOP; } else { const g = height(k.p.x, k.p.z); if (k.p.y < g) { k.p.y = g; k.state = 'rest'; k.t = 0; k.spin = 0; } } }
      } else if (k.state === 'belt') {
        const l = B.lines[k.line]; if (!l) { k.state = 'fly'; continue; } const s = st.beltV * dt; k.p.x += l.dx * s; k.p.z += l.dz * s; if (l.dx) k.p.z += (l.z - k.p.z) * Math.min(1, dt * 4); else k.p.x += (l.x - k.p.x) * Math.min(1, dt * 4);
        if ((k.p.x - l.x) * l.dx + (k.p.z - l.z) * l.dz >= l.len) { if (l.next >= 0) k.line = l.next; else { k.state = 'fly'; k.v.set(0, 1.4, 1.8); } }
      } else if (k.state === 'rest') { if (k.t > 0.35 && Math.hypot(k.p.x - you.x, k.p.z - you.z) < 1.7) { k.state = 'back'; k.t = 0; } }
      else if (k.state === 'wait') { if (k.t > st.back) { k.state = 'back'; k.t = 0; k.p.set(PIT.x, -0.8, PIT.z); k.o.visible = true; fill(k.load, this.view, k.bag, 1); } }
      else {
        const e = Math.min(1, k.t / 0.42); k.o.position.lerpVectors(k.p, this.you, e); k.o.position.y += Math.sin(e * Math.PI) * 1.1 - e * 0.7; k.o.rotation.set(e * 6.28, k.o.rotation.y, 0);
        if (e >= 1) { const any = k.bag.some(Boolean); h.back(any ? k.bag : null); k.o.visible = false; this.crates.splice(i, 1); this.spare.push(k); } continue;
      }
      if (k.state !== 'wait') { k.o.position.copy(k.p); k.o.rotation.x = -k.spin * 0.35; }
    }
  }
  private draw() {
    for (const m of this.im) m.count = 0; let nb = 0;
    for (const q of this.list) {
      const m = this.im[q.c]; this.o.position.copy(q.p); this.o.rotation.copy(q.r); let s = 1;
      if (q.mode === 1) s = Math.max(0.2, Math.min(1, (Math.hypot(q.p.x - this.you.x, q.p.y - this.you.y, q.p.z - this.you.z) - 0.35) / 1.3)); else if (q.mode === 2) s = 0.85; else if (q.mode === 4) { s = 0.8; if (q.boxed && nb < 60) { this.o.position.y = OUT.y - 0.01; this.o.rotation.set(0, Math.PI / 2, 0); this.o.scale.set(0.62, 0.55, 0.62); this.o.updateMatrix(); this.boxes.setMatrixAt(nb++, this.o.matrix); s = q.c === 6 ? 0.6 : 0.85; this.o.position.y = OUT.y + 0.22; this.o.rotation.set(1.3, 0.6, 0.2); if (m.count < CAP) { for (const d of [-0.13, 0.13]) { this.o.position.x = q.p.x + d; this.o.scale.setScalar(s); this.o.updateMatrix(); if (m.count < CAP) m.setMatrixAt(m.count++, this.o.matrix); } } continue; } this.o.position.y = OUT.y + LIE[q.c] * 0.8; }
      if (m.count >= CAP) continue; this.o.scale.setScalar(s); this.o.updateMatrix(); m.setMatrixAt(m.count++, this.o.matrix);
    }
    for (const m of this.im) if (m.count) m.instanceMatrix.needsUpdate = true; this.boxes.count = nb; if (nb) this.boxes.instanceMatrix.needsUpdate = true;
  }
  private fleck(dt: number) {
    for (const m of this.bm) m.count = 0;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]; b.t += dt; if (b.t > b.life) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
      b.v.y -= 11 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.03) { b.p.y = 0.03; b.v.multiplyScalar(0.3); b.v.y = 0; }
      const m = this.bm[b.k]; this.o.position.copy(b.p); this.o.rotation.set(b.r + b.t * 9, b.r, b.t * 7); this.o.scale.setScalar(b.s * Math.min(1, (b.life - b.t) * 5)); this.o.updateMatrix(); m.setMatrixAt(m.count++, this.o.matrix);
    }
    for (const m of this.bm) if (m.count) m.instanceMatrix.needsUpdate = true;
  }
}
