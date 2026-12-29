import * as THREE from 'three';
import type { Assets } from './assets';
import type { CropView } from './crops';
import { fill, pile } from './items';
import type { Game } from './state';

const EYE = new THREE.Vector3(0, 1.531, 0.021); // 手のモデルの、目の位置
type Clip = 'idle' | 'take' | 'hold' | 'put' | 'punch';
/** 手に持っている物(素手・木箱・フォーク・吸引機)。カメラにくっつく */
export class Held {
  root = new THREE.Group(); private hands = new THREE.Group(); private mix: THREE.AnimationMixer; private act = {} as Record<Clip, THREE.AnimationAction>; private cur: Clip = 'idle'; private busy = 0; private grip = new THREE.Group(); private got: THREE.Mesh[] = []; private showH = 1; private showB = 0;
  private box: THREE.Group; private fork: THREE.Group; private forkIn: THREE.Group; private vac = new THREE.Group(); private showV = 0; private buzz = 0; private load: THREE.Mesh[]; private kinds = ''; private sway = new THREE.Vector2(); private bump = 0; private show = 0; private v: CropView;
  constructor(a: Assets, v: CropView) {
    this.v = v;
    this.box = a.make('box'); this.box.scale.setScalar(0.42); this.forkIn = a.make('fork'); this.forkIn.rotation.y = -Math.PI / 2; this.forkIn.position.z = -0.6; const f = new THREE.Group(); f.add(this.forkIn); this.fork = f;
    const bl = a.make('blower'); bl.rotation.y = Math.PI / 2; bl.scale.setScalar(1.15); this.vac.add(bl);
    const h = a.hands.scene; h.position.copy(EYE).negate(); const turn = new THREE.Group(); turn.rotation.y = Math.PI; turn.add(h); this.hands.add(turn, this.grip); this.mix = new THREE.AnimationMixer(h);
    for (const c of a.hands.animations) { const k = this.mix.clipAction(c); this.act[c.name as Clip] = k; if (c.name !== 'idle') { k.setLoop(THREE.LoopOnce, 1); k.clampWhenFinished = true; } } this.act.idle.play();
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(v.items[0], v.itemMat); m.position.set([0, -0.055, 0.06, 0.005][i], [0, 0.035, 0.045, 0.09][i], [0, 0.03, 0.02, 0.05][i]); m.rotation.set(1.25 + i * 0.12, 0.25 - i * 0.35, [1.25, 1.75, 1.0, 1.5][i]); m.visible = false; this.got.push(m); this.grip.add(m); }
    this.root.add(this.hands, this.box, this.fork, this.vac); this.box.add(...(this.load = pile(v))); this.root.traverse((o) => { o.castShadow = false; o.frustumCulled = false; });
    this.box.traverse((m) => { if (m instanceof THREE.Mesh && !this.load.includes(m)) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.color.multiplyScalar(1.5); m.material = k; } });
    this.forkIn.traverse((m) => { if (m instanceof THREE.Mesh) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.color.setRGB(1.7, 1.65, 1.6); m.material = k; } });
  }
  kick(k = 1) { this.bump = Math.max(this.bump, k); }
  /** 手の動き。speed: 早送り / from: 途中から */
  play(c: Clip, speed = 1, from = 0, fade = 0.07) { const n = this.act[c], o = this.act[this.cur]; n.reset(); n.timeScale = speed; n.time = from; n.play(); if (this.cur !== c) n.crossFadeFrom(o, fade, false); this.cur = c; this.busy = (n.getClip().duration - from) / speed; }
  update(dt: number, g: Game, walk: number, dx: number, dy: number, swing: number, suck: boolean) {
    const box = g.boxed, key = (box ? 'b' : 'h') + g.cap + ':' + g.bag.join();
    if (key !== this.kinds) {
      this.kinds = key; if (box) fill(this.load, this.v, g.bag, g.st.bag);
      const l = box ? [] : g.bag.flatMap((n, c) => Array<number>(Math.min(4, n)).fill(c)); this.got.forEach((m, i) => { m.visible = i < l.length; if (m.visible) { m.geometry = this.v.items[l[i]]; m.scale.setScalar(l[i] === 6 ? 0.3 : 0.4); } });
    }
    this.busy -= dt; if (this.busy <= 0 && this.cur !== 'idle') { const o = this.act[this.cur]; this.act.idle.reset().play(); this.act.idle.crossFadeFrom(o, 0.22, false); this.cur = 'idle'; }
    this.mix.update(dt); const ease = (v: number, to: number, k = 12) => v + (to - v) * Math.min(1, dt * k);
    this.sway.x = ease(this.sway.x, Math.max(-0.05, Math.min(0.05, -dx * 0.0016)), 9); this.sway.y = ease(this.sway.y, Math.max(-0.05, Math.min(0.05, dy * 0.0016)), 9);
    this.bump = Math.max(0, this.bump - dt * 5); const b = Math.sin(this.bump * Math.PI) * 0.03, bx = Math.sin(walk) * 0.012, by = Math.abs(Math.cos(walk)) * 0.014, sx = this.sway.x, sy = this.sway.y;
    this.showH = ease(this.showH, g.tool === 0 ? 1 : 0); this.hands.visible = this.showH > 0.02; this.hands.position.set(sx + bx, -0.075 + sy - by - b * 0.6 - (1 - this.showH) * 0.5, 0.02);
    const carry = !box && g.bagCount > 0 ? 1 : 0; this.grip.position.set(-0.005, -0.165 + (this.cur === 'idle' ? 0 : -0.05), -0.47); this.grip.visible = carry > 0;
    this.showB = ease(this.showB, box ? 1 : 0, 14); this.box.visible = this.showB > 0.02; const two = g.tool === 0 ? 1 : 0;
    this.box.position.set(-0.34 + sx + bx - two * 0.03, -0.55 + sy - by - b - (1 - this.showB) * 0.5, -0.86); this.box.rotation.set(0.2 + b * 2, 0.34, 0.03);
    this.showV = ease(this.showV, g.tool === 2 ? 1 : 0); this.vac.visible = this.showV > 0.02; this.buzz = ease(this.buzz, suck ? 1 : 0, 14); const z = this.buzz * 0.004;
    this.vac.position.set(0.33 + sx - bx + (Math.random() - 0.5) * z, -0.36 + sy - by - (1 - this.showV) * 0.8 + (Math.random() - 0.5) * z, -0.98 + this.buzz * 0.05); this.vac.rotation.set(0.05 - this.buzz * 0.05, 0.16, 0);
    this.show = ease(this.show, g.tool === 1 ? 1 : 0); this.fork.visible = this.show > 0.02;
    // swing: 0→1。引いて、突いて、すくい上げる
    let px = 0.38, py = -0.4, pz = -0.3, rx = 0.44, rz = 0.1;
    if (swing > 0) { const e = (a: number, z2: number) => { const t = Math.max(0, Math.min(1, (swing - a) / (z2 - a))); return t * t * (3 - 2 * t); }; const back = e(0, 0.18) - e(0.18, 0.38), stab = e(0.18, 0.38) - e(0.42, 0.68), up = e(0.4, 0.62) - e(0.68, 1); rx += back * 0.22 - stab * 0.6 + up * 0.5; pz += back * 0.14 - stab * 0.42; py += stab * 0.02 + up * 0.08; px -= stab * 0.1; rz += up * 0.12; }
    this.fork.position.set(px + sx - bx, py + sy - by - (1 - this.show) * 0.8, pz); this.fork.rotation.set(rx, 0.12, rz);
  }
}
