// タイトルの舞台。いまの農場に、木箱と作物と農夫をならべて、低いカメラでゆっくり動く
import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import type { Folk } from './folk';
import { height } from './world';

type Shot = { /** カメラの場所 */ eye: [number, number, number]; to: [number, number, number]; fov: number; /** 空の段階と、暗さ */ sky: number; dark: number; /** ゆっくり動く幅 */ sway: [number, number]; /** 影の側の明るさ */ fill: number };
export const SHOTS: Shot[] = [
  { eye: [1.9, 0.92, 6.1], to: [-9.3, 2.3, 6.3], fov: 44, sky: 1, dark: 0, sway: [0.55, 0.1], fill: 1.55 },
  { eye: [1.9, 0.92, 6.1], to: [-9.3, 2.3, 6.3], fov: 44, sky: 0, dark: 0, sway: [0.55, 0.1], fill: 1.3 },
  { eye: [1.9, 0.92, 6.1], to: [-9.3, 2.3, 6.3], fov: 44, sky: 1.4, dark: 9, sway: [0.55, 0.1], fill: 2.3 },
];
export class Stage {
  readonly cam = new THREE.PerspectiveCamera(44, 1, 0.1, 700); readonly group = new THREE.Group(); on = false; t = 0; shot = 0; private mix: THREE.AnimationMixer; private a: Assets; private v: CropView; private eye = new THREE.Vector3(); private to = new THREE.Vector3();
  constructor(a: Assets, v: CropView, folk: Folk) {
    this.a = a; this.v = v; this.group.visible = false;
    // 木箱に山もりのにんじん。そのまわりに、ほかの作物をころがす
    this.box(-1.75, 5.2, 0.5, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); this.box(-2.75, 3.95, -0.25, [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2], 0.33);
    for (const [c, x, z, y] of [[0, -0.95, 5.75, 1.1], [0, -1.15, 6.15, 2.3], [0, -2.3, 6.05, 0.2], [2, -3.5, 5.3, 0.6], [1, -2.55, 5.55, 2]] as const) this.lay(c, x, height(x, z) + 0.09, z, y);
    const b = folk.body(-1, 'idle', 0); b.position.set(-2.55, height(-2.55, 6.0), 6.0); b.rotation.y = 1.35; this.group.add(b); this.mix = new THREE.AnimationMixer(b); this.mix.clipAction(a.folk.animations.find((k) => k.name.endsWith('|Idle_01'))!).play();
  }
  private lay(c: number, x: number, y: number, z: number, r: number, tilt = 1.45) { const m = new THREE.Mesh(this.v.items[c], this.v.itemMat); m.position.set(x, y, z); m.rotation.set(tilt, r, 0, 'YXZ'); m.castShadow = m.receiveShadow = true; this.group.add(m); return m; }
  private box(x: number, z: number, r: number, l: number[], y = 0.5) {
    const o = this.a.make('box'); o.scale.setScalar(0.72); o.position.set(x, height(x, z), z); o.rotation.y = r; o.traverse((m) => { m.castShadow = m.receiveShadow = true; }); this.group.add(o);
    l.forEach((c, i) => { const k = i / l.length, a = i * 2.4, d = 0.24 * Math.sqrt(k); this.lay(c, x + Math.cos(a) * d, height(x, z) + y + (1 - k) * 0.16, z + Math.sin(a) * d, a, 1.1 + (i % 3) * 0.25); });
  }
  show(on: boolean) { this.on = this.group.visible = on; }
  update(dt: number) {
    this.t += dt; this.mix.update(dt); const q = SHOTS[this.shot], s = Math.sin(this.t * 0.16), d = this.cam;
    this.eye.set(...q.eye); this.to.set(...q.to); this.eye.z += s * q.sway[0]; this.eye.y += Math.sin(this.t * 0.11 + 1) * q.sway[1]; if (d.fov !== q.fov) { d.fov = q.fov; d.updateProjectionMatrix(); }
    d.position.copy(this.eye); d.lookAt(this.to); d.updateMatrixWorld();
  }
  get light() { return SHOTS[this.shot]; }
}
