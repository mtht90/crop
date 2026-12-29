import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import type { Game } from './state';

/** 手に持っている物(かごとフォーク)。カメラにくっつく */
export class Held {
  root = new THREE.Group(); private box: THREE.Group; private fork: THREE.Group; private forkIn: THREE.Group; private vac = new THREE.Group(); private showV = 0; private buzz = 0; private load: THREE.Mesh[] = []; private kinds = ''; private sway = new THREE.Vector2(); private bump = 0; private show = 0; private v: CropView;
  constructor(a: Assets, v: CropView) {
    this.v = v;
    this.box = a.make('box'); this.box.scale.setScalar(0.42); this.forkIn = a.make('fork'); this.forkIn.rotation.y = -Math.PI / 2; this.forkIn.position.z = -0.6; const f = new THREE.Group(); f.add(this.forkIn); this.fork = f;
    const bl = a.make('blower'); bl.rotation.y = Math.PI / 2; bl.scale.setScalar(1.15); this.vac.add(bl); this.root.add(this.box, this.fork, this.vac); this.root.traverse((o) => { o.castShadow = false; });
    this.box.traverse((m) => { if (m instanceof THREE.Mesh) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.color.multiplyScalar(1.5); m.material = k; } });
    for (const o of [this.forkIn]) o.traverse((m) => { if (m instanceof THREE.Mesh) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.color.setRGB(1.7, 1.65, 1.6); m.material = k; } });
    for (let i = 0; i < 15; i++) { const m = new THREE.Mesh(v.items[0], v.itemMat); m.visible = false; m.position.set(((i % 5) - 2) * 0.155, 0.27 + Math.floor(i / 5) * 0.075 + (i % 2) * 0.03, (((i * 7) % 3) - 1) * 0.17); m.rotation.set(1.35 + ((i * 13) % 7) * 0.05, ((i * 29) % 11) * 0.5, ((i * 5) % 5) * 0.12 - 0.2); this.box.add(m); }
    this.load = this.box.children.filter((c) => c instanceof THREE.Mesh && c.geometry === v.items[0]) as THREE.Mesh[];
  }
  kick(k = 1) { this.bump = Math.max(this.bump, k); }
  update(dt: number, g: Game, walk: number, dx: number, dy: number, swing: number, suck: boolean) {
    // 入っている作物を、割合どおりにかごへ見せる
    const tot = g.bagCount, n = tot === 0 ? 0 : Math.max(1, Math.min(15, Math.ceil((tot / g.st.bag) * 15))); const pick: number[] = [];
    g.bag.forEach((b, c) => { if (b) for (let i = 0; i < Math.max(1, Math.round((b / tot) * n)); i++) pick.push(c); });
    const key = n + ':' + pick.join(''); if (key !== this.kinds) { this.kinds = key; this.load.forEach((m, i) => { m.visible = i < n; if (i < n) m.geometry = this.v.items[pick[(i * 4 + (i % 3)) % pick.length]]; const s = pick.length && pick[(i * 4 + (i % 3)) % pick.length] === 6 ? 0.55 : 0.8; m.scale.setScalar(s); }); }
    this.sway.x += (Math.max(-0.05, Math.min(0.05, -dx * 0.0016)) - this.sway.x) * Math.min(1, dt * 9); this.sway.y += (Math.max(-0.05, Math.min(0.05, dy * 0.0016)) - this.sway.y) * Math.min(1, dt * 9);
    this.bump = Math.max(0, this.bump - dt * 5); const b = Math.sin(this.bump * Math.PI) * 0.03, bx = Math.sin(walk) * 0.012, by = Math.abs(Math.cos(walk)) * 0.014;
    this.box.position.set(-0.34 + this.sway.x + bx, -0.53 + this.sway.y - by - b, -0.86); this.box.rotation.set(0.2 + b * 2, 0.34, 0.03);
    this.showV += ((g.tool === 2 ? 1 : 0) - this.showV) * Math.min(1, dt * 12); this.vac.visible = this.showV > 0.02; this.buzz += ((suck ? 1 : 0) - this.buzz) * Math.min(1, dt * 14); const z = this.buzz * 0.004;
    this.vac.position.set(0.33 + this.sway.x - bx + (Math.random() - 0.5) * z, -0.36 + this.sway.y - by - (1 - this.showV) * 0.8 + (Math.random() - 0.5) * z, -0.98 + this.buzz * 0.05); this.vac.rotation.set(0.05 - this.buzz * 0.05, 0.16, 0);
    this.show += ((g.tool === 1 ? 1 : 0) - this.show) * Math.min(1, dt * 12); this.fork.visible = this.show > 0.02;
    // swing: 0→1。引いて、突いて、すくい上げる
    let px = 0.38, py = -0.4, pz = -0.3, rx = 0.44, rz = 0.1;
    if (swing > 0) { const e = (a: number, z: number) => { const t = Math.max(0, Math.min(1, (swing - a) / (z - a))); return t * t * (3 - 2 * t); }; const back = e(0, 0.18) - e(0.18, 0.38), stab = e(0.18, 0.38) - e(0.42, 0.68), up = e(0.4, 0.62) - e(0.68, 1); rx += back * 0.22 - stab * 0.6 + up * 0.5; pz += back * 0.14 - stab * 0.42; py += stab * 0.02 + up * 0.08; px -= stab * 0.1; rz += up * 0.12; }
    this.fork.position.set(px + this.sway.x - bx, py + this.sway.y - by - (1 - this.show) * 0.8, pz); this.fork.rotation.set(rx, 0.12, rz);
  }
}
