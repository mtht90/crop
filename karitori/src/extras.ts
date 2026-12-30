import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import { bi, bj, bx, bz } from './data';
import type { Game } from './state';

type Bomb = { o: THREE.Object3D; p: THREE.Vector3; v: THREE.Vector3; t: number; down: boolean; /** たての回転と、向き */ r: number; w: number };
const dot = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const k = c.getContext('2d')!, g = k.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); k.fillStyle = g; k.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };
/** 導火線の火花と、爆発の火の粉とけむり */
class Fire {
  readonly group = new THREE.Group(); private l: { p: THREE.Vector3; v: THREE.Vector3; t: number; life: number }[] = []; private pos = new Float32Array(720); private col = new Float32Array(720); private geo = new THREE.BufferGeometry(); private map = dot(); private puffs: { s: THREE.Sprite; t: number; v: THREE.Vector3; r: number }[] = [];
  constructor() { this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); this.geo.setDrawRange(0, 0); const m = new THREE.Points(this.geo, new THREE.PointsMaterial({ map: this.map, size: 0.085, vertexColors: true, transparent: true, depthWrite: false })); m.frustumCulled = false; this.group.add(m); }
  sparks(p: THREE.Vector3, n: number, pow: number, life: number) { for (let i = 0; i < n && this.l.length < 240; i++) { const a = Math.random() * 6.3, u = Math.random() * 1.6 - 0.4, s = pow * (0.4 + Math.random() * 0.6); this.l.push({ p: p.clone(), v: new THREE.Vector3(Math.cos(a) * s, u * s + pow * 0.35, Math.sin(a) * s), t: 0, life: life * (0.5 + Math.random() * 0.5) }); } }
  puff(p: THREE.Vector3, n: number, r: number) { for (let i = 0; i < n; i++) { const a = (i / n) * 6.3 + Math.random(), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.map, color: i % 3 ? '#8d857c' : '#ffb35a', transparent: true, depthWrite: false })), d = i % 3 ? r * 0.4 : r * 0.12; s.position.set(p.x + Math.cos(a) * d, p.y + 0.2, p.z + Math.sin(a) * d); this.group.add(s); this.puffs.push({ s, t: 0, r: r * (0.5 + Math.random() * 0.35), v: new THREE.Vector3(Math.cos(a) * r * 0.45, 0.7 + Math.random() * 0.9, Math.sin(a) * r * 0.45) }); } }
  update(dt: number) {
    this.l = this.l.filter((q) => { q.t += dt; q.v.y -= 7 * dt; q.p.addScaledVector(q.v, dt); return q.t < q.life; }); this.l.forEach((q, i) => { const k = 1 - q.t / q.life; this.pos.set([q.p.x, q.p.y, q.p.z], i * 3); this.col.set([1, 0.12 + k * 0.75, k * k * 0.5], i * 3); }); this.geo.setDrawRange(0, this.l.length); this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true;
    this.puffs = this.puffs.filter((q) => { q.t += dt / 0.75; if (q.t >= 1) { this.group.remove(q.s); q.s.material.dispose(); return false; } q.s.position.addScaledVector(q.v, dt * (1 - q.t)); q.s.scale.setScalar(q.r * (0.5 + Math.sqrt(q.t) * 1.1)); q.s.material.opacity = 0.75 * (1 - q.t) ** 1.5; return true; });
  }
}
/** 投げたボマー。地面に落ちて少しすると、はじける */
export class Bombs {
  readonly group = new THREE.Group(); private list: Bomb[] = []; private a: Assets; private rings: { m: THREE.Mesh; t: number; r: number }[] = []; private geo = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
  private fire = new Fire(); constructor(a: Assets) { this.a = a; this.group.add(this.fire.group); }
  /** 爆発の火の粉とけむり */
  flash(p: THREE.Vector3, r: number) { this.fire.sparks(p, 90, 7.5, 0.8); this.fire.puff(p, 12, r); }
  throw(p: THREE.Vector3, v: THREE.Vector3) { const o = this.a.make('bomb'); o.rotation.order = 'YXZ'; this.group.add(o); this.list.push({ o, p: p.clone(), v: v.clone(), t: 0, down: false, r: 0, w: Math.atan2(v.x, v.z) }); }
  /** 地面をひろがる輪 */
  ring(x: number, z: number, r: number) { const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color: '#fff2c4', transparent: true, depthWrite: false })); m.position.set(x, 0.14, z); this.group.add(m); this.rings.push({ m, t: 0, r }); }
  clear() { for (const b of this.list) this.group.remove(b.o); this.list = []; }
  update(dt: number, ground: (x: number, z: number) => number, boom: (x: number, z: number) => void) {
    this.fire.update(dt);
    this.list = this.list.filter((b) => {
      b.t += dt; b.v.y -= 13 * dt; b.p.addScaledVector(b.v, dt); const g = ground(b.p.x, b.p.z) + 0.1; if (b.p.y < g) { b.p.y = g; if (b.v.y < -1.5) b.v.y *= -0.3; else b.v.y = 0; b.v.x *= 0.55; b.v.z *= 0.55; b.down = true; }
      const left = 1.15 - b.t, k = left < 0.45 ? 1 + Math.sin(b.t * 40) * 0.12 : 1; b.o.position.copy(b.p); /* 飛ぶあいだは回り、落ちると横に寝る */ if (b.down) b.r += ((Math.round(b.r / Math.PI - 0.5) + 0.5) * Math.PI - b.r) * Math.min(1, dt * 14); else { b.r += dt * 9; b.w += dt * 2; } b.o.rotation.set(b.r, b.w, 0); b.o.scale.setScalar(k); if (Math.random() < dt * 70) { b.o.updateMatrixWorld(true); this.fire.sparks(b.o.localToWorld(new THREE.Vector3(0, 0.22, 0)), 2, 1.3, 0.35); } if (left > 0) return true; this.group.remove(b.o); boom(b.p.x, b.p.z); return false;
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
