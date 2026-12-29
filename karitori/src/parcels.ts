import * as THREE from 'three';
import type { Assets } from './assets';
import type { Parcel } from './state';

/** 玄関の前に、届いた順で並べる場所 [x, z, 向き, 高さ] */
const SPOT = [[-6.5, 3.0, 0.5, 0], [-5.5, 3.7, -0.3, 0], [-5.6, 2.3, 0.9, 0], [-6.42, 3.05, 0.2, 0.62], [-5.45, 3.7, 0.4, 0.62], [-5.6, 2.35, 0.3, 0.62]];
type Box = { p: Parcel; o: THREE.Group; shut: THREE.Group; wide: THREE.Group; t: number; open: boolean; x: number; y: number; z: number };
/** 玄関に届く段ボール */
export class Parcels {
  readonly group = new THREE.Group(); boxes: Box[] = []; /** 開けかけの度合い(0〜1) */ peel = 0; private a: Assets; private hot: Box | null = null;
  constructor(a: Assets) { this.a = a; }
  set(list: Parcel[]) {
    for (const b of this.boxes) this.group.remove(b.o); this.boxes = []; list.slice(0, SPOT.length).forEach((p, i) => {
      const o = new THREE.Group(), shut = this.a.make('carton'), wide = this.a.make('cartonopen'), [x, z, r, y] = SPOT[i]; wide.visible = false; for (const m of [...shut.children, ...wide.children]) if (m instanceof THREE.Mesh) { m.material = (m.material as THREE.MeshLambertMaterial).clone(); (m.material as THREE.MeshLambertMaterial).color.setScalar(m.parent === shut ? 1.75 : 2.1); } o.add(shut, wide); o.position.set(x, y, z); o.rotation.y = r; this.group.add(o); this.boxes.push({ p, o, shut, wide, t: 0, open: false, x, y, z });
    });
  }
  /** 見ている箱 */
  look(eye: THREE.Vector3, f: THREE.Vector3) {
    let best = 3.1; this.hot = null; for (const b of this.boxes) { if (b.open) continue; const dx = b.x - eye.x, dy = b.y + 0.3 - eye.y, dz = b.z - eye.z, a = dx * f.x + dy * f.y + dz * f.z; if (a > 0 && a < best && Math.hypot(dx - f.x * a, dy - f.y * a, dz - f.z * a) < 0.52) { best = a; this.hot = b; } } return this.hot;
  }
  /** まだ開けていない箱 */
  get next() { return this.boxes.find((b) => !b.open) ?? null; }
  open(b: Box) { b.open = true; b.t = 0; b.shut.visible = false; b.wide.visible = true; }
  update(dt: number) {
    for (const b of this.boxes) {
      b.t += dt; if (b.open) { const e = Math.min(1, b.t / 0.35), s = 1 + Math.sin(e * Math.PI) * 0.18, end = Math.max(0, 1 - Math.max(0, b.t - 1.6) * 3); b.o.scale.set(s * end, (2 - s) * end, s * end); }
      else { const on = this.hot === b, k = on ? this.peel : 0; b.o.scale.setScalar(1 + (on ? 0.04 : 0)); b.o.rotation.z = Math.sin(b.t * 46) * k * 0.05; }
    }
    this.boxes = this.boxes.filter((b) => { const gone = b.open && b.t > 2; if (gone) this.group.remove(b.o); return !gone; });
  }
}
