import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import { GRAMS, type Game } from './state';
import { FAIR, height } from './world';

type V = THREE.Vector3;
const COL = ['#a5713f', '#b17c47', '#9a6636', '#ab7844'], MEDAL = ['#ffc62e', '#cfd6de', '#d98a4e'], v = new THREE.Vector3();
export const grams = (n: number) => (n >= 10000 ? (n / 1000).toFixed(1) + 'kg' : n.toLocaleString('en-US') + 'g');

/** 品評会の台。相手の3つと、自分の1つが並ぶ。優勝のトロフィーは、まんなかの奥 */
export class FairView {
  readonly group = new THREE.Group(); private set: THREE.Group; private crops: CropView; private key = ''; private things: THREE.Object3D[] = []; private signs: { c: HTMLCanvasElement; t: THREE.CanvasTexture; m: THREE.Mesh }[] = []; private cup: THREE.Object3D; private pop = 0; private y: number;
  constructor(a: Assets, crops: CropView) {
    this.crops = crops; const G = (this.set = new THREE.Group()), L = FAIR.w, D = FAIR.d, H0 = 0.8, plank = (w: number, h: number, d: number, i: number, x: number, y: number, z: number, k = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: new THREE.Color(COL[i % 4]).multiplyScalar(k) })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.add(m); };
    for (let i = 0; i < 4; i++) plank(L, 0.05, D / 4 - 0.01, i, 0, H0, -D / 2 + ((i + 0.5) * D) / 4); for (const x of [-1, 1]) for (const z of [-1, 1]) plank(0.08, H0, 0.08, 1, x * (L / 2 - 0.14), H0 / 2, z * (D / 2 - 0.07), 0.75); for (const z of [-1, 1]) plank(L - 0.2, 0.1, 0.04, 2, 0, H0 - 0.09, z * (D / 2 - 0.05), 0.8);
    // しま模様の布。店の屋根と同じ色で、手前にたれる
    { const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const k = c.getContext('2d')!; for (let i = 0; i < 20; i++) { k.fillStyle = i % 2 ? '#2b9fc4' : '#f1e3bb'; k.fillRect((i * 1024) / 20, 0, 52, 64); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const N = 160, w = L - 0.12, g = new THREE.PlaneGeometry(w, 1, N, 8), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), q = 0.5 - P.getY(i), scallop = Math.abs(Math.sin(((x / w + 0.5) * 20 * Math.PI) / 1)) * 0.05, down = q < 0.62 ? 0 : (q - 0.62) / 0.38; P.setXYZ(i, x, H0 + 0.031 - down * (0.24 + scallop), down ? D / 2 + 0.012 + Math.sin(x * 13) * 0.012 * down : -D / 2 + 0.06 + (q / 0.62) * (D - 0.05)); } g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide })); m.receiveShadow = true; m.castShadow = true; G.add(m); }
    this.cup = a.make('cup'); this.cup.traverse((m) => { if (m instanceof THREE.Mesh) { m.material = (m.material as THREE.MeshLambertMaterial).clone(); (m.material as THREE.MeshLambertMaterial).color.setRGB(1.6, 1.35, 1.1); } }); this.cup.position.set(0, H0 + 0.03, -0.22); G.add(this.cup);
    for (let i = 0; i < 4; i++) { const c = document.createElement('canvas'); c.width = 320; c.height = 150; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.29), new THREE.MeshBasicMaterial({ map: t, transparent: true, color: '#e8e4da' })); m.position.set(this.x(i), H0 - 0.1, D / 2 + 0.05); m.rotation.x = -0.12; G.add(m); this.signs.push({ c, t, m }); }
    this.y = height(FAIR.x, FAIR.z); G.position.set(FAIR.x, this.y, FAIR.z); G.visible = false; this.group.add(G);
  }
  get open() { return this.set.visible; }
  /** 4つの場所。3つ目(まんなかの右)が自分 */
  private x(i: number) { return [-1.72, -0.72, 1.72, 0.72][i]; }
  /** 自分の場所の、世界の中の位置 */
  spot(o: V) { return o.set(FAIR.x + this.x(3), this.y + 0.95, FAIR.z + 0.05); }
  /** 台を見ているか */
  look(eye: V, f: V, max = 3.4) { if (!this.open) return false; const t = (this.y + 0.9 - eye.y) / Math.min(-0.02, f.y); if (t < 0 || t > max + 1.2) return false; v.copy(eye).addScaledVector(f, t); const e = Math.abs(v.x - FAIR.x) < FAIR.w / 2 && Math.abs(v.z - FAIR.z) < FAIR.d / 2 + 0.35; return e && Math.hypot(eye.x - v.x, eye.z - v.z) < max; }
  private sign(i: number, g: number, rank: number) {
    const { c, t } = this.signs[i], k = c.getContext('2d')!; k.clearRect(0, 0, 320, 150); k.fillStyle = '#5d3a1c'; k.beginPath(); k.roundRect(4, 4, 312, 142, 18); k.fill(); k.fillStyle = i === 3 ? '#fff6dc' : '#f0dfb4'; k.beginPath(); k.roundRect(14, 14, 292, 122, 12); k.fill(); k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = '#0f192c';
    if (rank) { k.beginPath(); k.arc(62, 75, 38, 0, 7); k.fillStyle = MEDAL[rank - 1] ?? '#b9ad95'; k.fill(); k.fillStyle = '#0f192c'; k.font = '800 48px seed, sans-serif'; k.fillText(String(rank), 62, 78); } const s = g ? grams(g) : '?'; k.font = `800 ${rank ? 50 : 64}px seed, sans-serif`; k.fillText(s, rank ? 204 : 160, 79, rank ? 190 : 270); t.needsUpdate = true;
  }
  /** 出した */
  put() { this.pop = 1; }
  update(dt: number, g: Game) {
    const f = g.fair, key = f ? `${g.days}/${f.c}/${f.mine}` : ''; if (key !== this.key) {
      this.key = key; this.set.visible = !!f; for (const o of this.things) this.set.remove(o); this.things = []; if (f) {
        const all = [...f.foes, f.mine]; this.cup.visible = !(f.mine && g.rec.rank === 1); all.forEach((w, i) => { this.sign(i, w, f.mine && w ? 1 + all.filter((q) => q > w).length : 0); if (!w) return; const o = new THREE.Mesh(this.crops.items[f.c], this.crops.itemMat), k = Math.cbrt(w / GRAMS[f.c]) * (f.c === 6 ? 0.92 : 1.12), b = this.crops.items[f.c].boundingBox ?? (this.crops.items[f.c].computeBoundingBox(), this.crops.items[f.c].boundingBox!); o.castShadow = o.receiveShadow = true; o.scale.setScalar(k); o.rotation.set(f.c === 6 ? 0 : 1.5, i * 0.7 + 0.4, f.c === 6 ? 0 : 0.2, 'YXZ'); const lie = f.c === 6 ? -b.min.y : Math.min((b.max.x - b.min.x) / 2, 0.1); o.position.set(this.x(i), 0.83 + lie * k, 0.02); this.set.add(o); this.things.push(o); });
      }
    }
    if (this.pop > 0) { this.pop = Math.max(0, this.pop - dt * 3); const o = this.things[3]; if (o) o.position.y += Math.sin(this.pop * Math.PI) * 0.01; }
  }
}
