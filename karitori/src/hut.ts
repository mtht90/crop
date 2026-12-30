import * as THREE from 'three';
import type { Assets } from './assets';
import { Sky } from './sky';

/** トロフィーの場所 */
const CUPS: [number, number, number][] = [[-1.68, 1.7, 0.08], [-1.68, 1.7, -0.25], [-1.68, 1.7, 0.41], [-1.68, 1.7, -0.56], [-1.68, 1.7, 0.72], [-2.1, 2.1, -0.78], [-2.1, 2.1, 0.84]];
/** 小屋の中。夜のあいだだけ、畑のかわりに描く */
export class Hut {
  readonly scene = new THREE.Scene(); readonly cam = new THREE.PerspectiveCamera(42, 1, 0.05, 60); private fire: THREE.Group; private glow: THREE.PointLight; private t = 0; private prize: THREE.Object3D[] = [];
  constructor(a: Assets) {
    const s = this.scene, sky = new Sky(a.tex.sky, a.tex.stars); sky.set(2.95); s.add(sky.mesh);
    const room = a.make('room'); s.add(room); this.fire = a.make('fire'); s.add(this.fire); this.fire.traverse((o) => { o.castShadow = false; if (o instanceof THREE.Mesh) { const m = (o.material as THREE.MeshLambertMaterial).clone(); m.color.set('#000'); m.emissive.set('#ff9d3c'); m.emissiveIntensity = 2.4; o.material = m; } });
    s.add(new THREE.HemisphereLight('#d9cfe8', '#7a5230', 2.4));
    for (const [x, y, z] of CUPS) { const o = a.make('cup'); o.position.set(x, y, z); o.scale.setScalar(0.47); o.rotation.y = Math.PI / 2; o.visible = false; s.add(o); this.prize.push(o); }
    this.glow = new THREE.PointLight('#ff9a45', 30, 16, 1.7); this.glow.position.set(-1.35, 0.75, 0.05); s.add(this.glow);
    const lamp = new THREE.PointLight('#ffcf8a', 44, 16, 1.7); lamp.position.set(1.6, 3.2, -1.2); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.002; lamp.shadow.normalBias = 0.03; s.add(lamp);
  }
  /** とったトロフィーを並べる */
  cups(n: number) { this.prize.forEach((o, i) => { o.visible = i < n; }); }
  update(dt: number, mx: number, my: number) {
    this.t += dt; const t = this.t, f = 1 + Math.sin(t * 11) * 0.08 + Math.sin(t * 17.3) * 0.07 + Math.sin(t * 5.1) * 0.08; this.glow.intensity = 46 * f; this.fire.scale.set(1, 1 + Math.sin(t * 9) * 0.05, 1 + Math.sin(t * 13) * 0.04);
    this.cam.position.set(4.1 + mx * 0.12, 2.0 - my * 0.08, 2.35 + mx * 0.12); this.cam.lookAt(-1.1, 1.0 + Math.sin(t * 0.5) * 0.01, -1.75);
  }
}
