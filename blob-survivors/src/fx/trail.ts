import * as THREE from 'three';
import { scene } from '../core/render';
import { assets } from '../core/assets';

/**
 * Blade trail: a ribbon swept by the weapon tip, textured with the streak cell of the particle atlas
 * (bright at the tip edge, fading toward the hand and with age). Smoothed with Catmull-Rom so quick
 * swings stay round even at low frame rates.
 */
const N = 14, SUB = 4, ROWS = (N - 1) * SUB + 1;
interface S { a: THREE.Vector3; b: THREE.Vector3; t: number }
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const cr = (p0: number, p1: number, p2: number, p3: number, t: number) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
export class Trail {
  s: S[] = []; mesh: THREE.Mesh; pos = new Float32Array(ROWS * 6); col = new Float32Array(ROWS * 8); life = 0.2;
  constructor(public color = new THREE.Color(0xffffff)) {
    const g = new THREE.BufferGeometry(); const uv = new Float32Array(ROWS * 4), ix: number[] = [];
    const cell = assets.cells.trace_06 ?? 14, cx = cell % 8, cy = 7 - Math.floor(cell / 8);
    for (let i = 0; i < ROWS; i++) { uv.set([(cx + 0.5) / 8, (cy + 0.5) / 8, (cx + 0.78) / 8, (cy + 0.5) / 8], i * 4); if (i < ROWS - 1) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: assets.fx.particles, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.visible = false; scene.add(this.mesh);
  }
  /** Call once per frame with the tip and the point where the trail should end toward the hand. */
  update(dt: number, on: boolean, tip: THREE.Vector3, inner: THREE.Vector3) {
    for (const x of this.s) x.t += dt;
    while (this.s.length && this.s[this.s.length - 1].t > this.life) this.s.pop();
    if (on && dt > 0) { const x = this.s.length >= N ? this.s.pop()! : { a: new THREE.Vector3(), b: new THREE.Vector3(), t: 0 }; x.a.copy(tip); x.b.copy(inner); x.t = 0; this.s.unshift(x); }
    const n = this.s.length; this.mesh.visible = n > 2; if (n < 3) return;
    const at = (i: number) => this.s[Math.max(0, Math.min(n - 1, i))]; let r = 0;
    const put = (k: number, f: number) => {
      const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
      _a.set(cr(p0.a.x, p1.a.x, p2.a.x, p3.a.x, f), cr(p0.a.y, p1.a.y, p2.a.y, p3.a.y, f), cr(p0.a.z, p1.a.z, p2.a.z, p3.a.z, f)); _b.lerpVectors(p1.b, p2.b, f);
      const age = Math.min(1, (p1.t + (p2.t - p1.t) * f) / this.life), al = Math.min(1, 1.3 * (1 - age));
      this.pos.set([_a.x, _a.y, _a.z, _b.x, _b.y, _b.z], r * 6); const w = 0.55 * (1 - age), c = this.color;
      const cc = [c.r + (1 - c.r) * w, c.g + (1 - c.g) * w, c.b + (1 - c.b) * w]; this.col.set([...cc, al, c.r, c.g, c.b, al], r * 8); r++;
    };
    for (let k = 0; k < n - 1; k++) for (let j = 0; j < SUB; j++) put(k, j / SUB); put(n - 1, 0);
    const g = this.mesh.geometry; g.setDrawRange(0, (r - 1) * 6); (g.attributes.position as any).needsUpdate = true; (g.attributes.color as any).needsUpdate = true;
  }
  clear() { this.s.length = 0; this.mesh.visible = false; }
  dispose() { scene.remove(this.mesh); this.mesh.geometry.dispose(); }
}
