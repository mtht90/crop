import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import { bi, bj, bx, bz } from './data';
import type { Game } from './state';

/** 爆弾にんじん1本の絵。にんじんに導火線がついている */
export function bombShape(a: Assets, v: CropView) { const o = new THREE.Group(), c = new THREE.Mesh(v.items[0], v.itemMat), f = a.rig('fuse'); c.scale.setScalar(1.15); f.position.set(0.02, 0.16, 0); f.scale.setScalar(0.75); c.castShadow = true; o.add(c, f); return o; }
type Bomb = { o: THREE.Object3D; p: THREE.Vector3; v: THREE.Vector3; t: number; down: boolean };
/** 投げた爆弾にんじん。地面に落ちて少しすると、はじける */
export class Bombs {
  readonly group = new THREE.Group(); private list: Bomb[] = []; private a: Assets; private v: CropView; private rings: { m: THREE.Mesh; t: number; r: number }[] = []; private geo = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
  constructor(a: Assets, v: CropView) { this.a = a; this.v = v; }
  throw(p: THREE.Vector3, v: THREE.Vector3) { const o = bombShape(this.a, this.v); this.group.add(o); this.list.push({ o, p: p.clone(), v: v.clone(), t: 0, down: false }); }
  /** 地面をひろがる輪 */
  ring(x: number, z: number, r: number) { const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color: '#fff2c4', transparent: true, depthWrite: false })); m.position.set(x, 0.14, z); this.group.add(m); this.rings.push({ m, t: 0, r }); }
  clear() { for (const b of this.list) this.group.remove(b.o); this.list = []; }
  update(dt: number, ground: (x: number, z: number) => number, boom: (x: number, z: number) => void, spark: (p: THREE.Vector3) => void) {
    this.list = this.list.filter((b) => {
      b.t += dt; b.v.y -= 13 * dt; b.p.addScaledVector(b.v, dt); const g = ground(b.p.x, b.p.z) + 0.12; if (b.p.y < g) { b.p.y = g; if (b.v.y < -1.5) b.v.y *= -0.3; else b.v.y = 0; b.v.x *= 0.55; b.v.z *= 0.55; b.down = true; }
      const left = 1.15 - b.t, k = left < 0.45 ? 1 + Math.sin(b.t * 40) * 0.12 : 1; b.o.position.copy(b.p); b.o.rotation.set(b.down ? 0.25 : b.t * 9, b.t * 3, b.down ? 0.2 : 0); b.o.scale.setScalar(k); if (Math.random() < dt * 40) spark(b.p); if (left > 0) return true; this.group.remove(b.o); boom(b.p.x, b.p.z); return false;
    });
    this.rings = this.rings.filter((q) => { q.t += dt * 2.6; const e = 1 - (1 - Math.min(1, q.t)) ** 3; q.m.scale.setScalar(Math.max(0.01, e * q.r)); (q.m.material as THREE.MeshBasicMaterial).opacity = (1 - q.t) * 0.7; if (q.t < 1) return true; this.group.remove(q.m); (q.m.material as THREE.Material).dispose(); return false; });
  }
}
/** 畑に生えている巨大作物の絵 */
export class GiantView {
  readonly group = new THREE.Group(); private m: THREE.Mesh | null = null; private key = ''; private v: CropView; private hit = 0; x = 0; z = 0;
  constructor(v: CropView) { this.v = v; }
  kick(k = 1) { this.hit = Math.max(this.hit, k); }
  update(dt: number, g: Game, tough: number) {
    const q = g.giant, key = q ? `${q.k}/${q.c}` : ''; if (key !== this.key) { this.key = key; if (this.m) this.group.remove(this.m); this.m = null; if (q) { this.x = bx(bi(q.k)); this.z = bz(bj(q.k)); this.m = new THREE.Mesh(this.v.shape(q.c), this.v.itemMat); this.m.position.set(this.x, 0, this.z); this.m.castShadow = this.m.receiveShadow = true; this.group.add(this.m); } }
    if (!q || !this.m) return; this.hit = Math.max(0, this.hit - dt * 4); const done = 1 - q.hp / tough, s = 3.4 * (1 + Math.sin(this.hit * Math.PI) * 0.05); this.m.scale.set(s, s * (1 + Math.sin(this.hit * Math.PI) * 0.06), s); this.m.position.y = 0.3 + done * 0.85; this.m.rotation.set(Math.sin(g.now * 34) * 0.05 * this.hit, 0, Math.cos(g.now * 29) * 0.05 * this.hit);
  }
}
/** えんとつの煙 */
export class Smoke {
  readonly group = new THREE.Group(); private l: { s: THREE.Sprite; t: number; x: number; y: number; z: number }[] = []; private at: THREE.Vector3[] = []; private n = 0;
  constructor() { const c = document.createElement('canvas'); c.width = c.height = 64; const k = c.getContext('2d')!, g = k.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.6, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); k.fillStyle = g; k.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, color: '#e9ebef' })); s.visible = false; this.group.add(s); this.l.push({ s, t: i / 26, x: 0, y: 0, z: 0 }); } }
  set(at: THREE.Vector3[]) { this.at = at; }
  update(dt: number, lit: number) { for (const p of this.l) { p.t += dt / 5.5; if (p.t >= 1 || !this.at.length) { p.t %= 1; if (!this.at.length) { p.s.visible = false; continue; } const a = this.at[this.n++ % this.at.length]; p.x = a.x; p.y = a.y; p.z = a.z; p.s.visible = true; } const e = p.t; p.s.position.set(p.x + e * 1.3 + Math.sin(e * 7 + p.x) * 0.14, p.y + e * 3, p.z + e * 0.5); p.s.scale.setScalar(0.35 + e * 1.25); const m = p.s.material as THREE.SpriteMaterial; m.opacity = 0.62 * Math.min(1, e * 8) * (1 - e); m.color.setScalar(0.3 + lit * 0.62); } }
}
