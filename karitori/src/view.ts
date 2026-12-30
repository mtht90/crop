import * as THREE from 'three';
import type { Assets } from './assets';
import type { Game } from './state';
import { height } from './world';

const EYE = new THREE.Vector3(0, 1.531, 0.021); // 手のモデルの、目の位置
/** 管を、長さはそのままで太くする(向きは管の軸) */
export const FAT = (() => { const u = [0, -0.681, -0.732], k = 2.5, e = (a: number, b: number) => (a === b ? k : 0) - (k - 1) * u[a] * u[b]; return new THREE.Matrix4().set(e(0, 0), e(0, 1), e(0, 2), 0, e(1, 0), e(1, 1), e(1, 2), 0, e(2, 0), e(2, 1), e(2, 2), 0, 0, 0, 0, 1); })();
type Clip = 'idle' | 'take' | 'hold' | 'put' | 'punch';
/** 手と道具(フォーク・掃除機)。カメラにくっつく */
export class Held {
  root = new THREE.Group(); private hands = new THREE.Group(); private mix: THREE.AnimationMixer; private act = {} as Record<Clip, THREE.AnimationAction>; private cur: Clip = 'idle'; private busy = 0; private grabT = 0; private showH = 1;
  private maul = new THREE.Group(); private showM = 0; private bomb: THREE.Object3D; private showB = 0; private tossT = 0; private fork: THREE.Group; private forkIn: THREE.Group; private vac = new THREE.Group(); private wand: THREE.Group; /** 管の手もとと、吸い口 */ readonly grip = new THREE.Object3D(); readonly tip = new THREE.Object3D(); private showV = 0; /** 吸い口の底。地面につく点 */ private sole: THREE.Vector3[] = []; private buzz = 0; private sway = new THREE.Vector2(); private bump = 0; private show = 0;
  constructor(a: Assets) {
    const mt = a.rig('mallet'); mt.position.y = 0.3; mt.scale.setScalar(0.72); this.maul.add(mt); this.bomb = a.make('bomb');
    this.forkIn = a.make('fork'); this.forkIn.rotation.y = -Math.PI / 2; this.forkIn.position.z = -0.6; const f = new THREE.Group(); f.add(this.forkIn); this.fork = f;
    this.wand = a.make('vacWand'); this.wand.matrixAutoUpdate = false; this.wand.matrix.copy(FAT); this.vac.add(this.wand, this.grip, this.tip); { const P = a.geo('vacWand').attributes.position, on = new Set<string>(); for (let i = 0; i < P.count; i++) if (P.getY(i) < -0.74) { const v = new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(FAT), k = v.toArray().map((q) => q.toFixed(2)).join(); if (!on.has(k)) { on.add(k); this.sole.push(v); } } } this.grip.position.set(0.01, -0.02, -0.02); this.tip.position.set(0, -0.8, -0.86);
    const h = a.hands.scene; h.position.copy(EYE).negate(); const turn = new THREE.Group(); turn.rotation.y = Math.PI; turn.add(h); this.hands.add(turn); this.mix = new THREE.AnimationMixer(h);
    for (const c of a.hands.animations) { const k = this.mix.clipAction(c); this.act[c.name as Clip] = k; if (c.name !== 'idle') { k.setLoop(THREE.LoopOnce, 1); k.clampWhenFinished = true; } } this.act.idle.play();
    this.root.add(this.hands, this.fork, this.vac, this.maul, this.bomb); this.root.traverse((o) => { o.castShadow = false; o.frustumCulled = false; });
    this.forkIn.traverse((m) => { if (m instanceof THREE.Mesh) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.color.setRGB(1.7, 1.65, 1.6); m.material = k; } });
  }
  /** 爆弾を投げた。次の1本が出てくるまで少しかかる */
  get vacuuming() { return this.vac.visible; }
  threw() { this.tossT = 0.35; }
  kick(k = 1) { this.bump = Math.max(this.bump, k); }
  private low = new THREE.Vector3();
  /** 吸い口が地面に入らないように、手もとを軸に管を持ちあげる */
  private lift() {
    const v = this.vac, clear = () => { v.updateWorldMatrix(true, false); let m = 9; for (const p of this.sole) { this.low.copy(p).applyMatrix4(v.matrixWorld); m = Math.min(m, this.low.y - height(this.low.x, this.low.z)); } return m - 0.012; };
    let lo = v.rotation.x; if (clear() >= 0) return; let hi = lo; for (let i = 0; i < 14 && hi - lo < 2.4; i++) { hi += 0.2; v.rotation.x = hi; if (clear() >= 0) break; lo = hi; }
    for (let i = 0; i < 9; i++) { const k = (lo + hi) / 2; v.rotation.x = k; if (clear() >= 0) hi = k; else lo = k; } v.rotation.x = hi;
  }
  /** 手の動き。speed: 早送り / from: 途中から */
  play(c: Clip, speed = 1, from = 0, fade = 0.07) { const n = this.act[c], o = this.act[this.cur]; n.reset(); n.timeScale = speed; n.time = from; n.play(); if (this.cur !== c) n.crossFadeFrom(o, fade, false); this.cur = c; this.busy = (n.getClip().duration - from) / speed; }
  update(dt: number, g: Game, walk: number, dx: number, dy: number, swing: number, suck: boolean, grab: boolean, charge = 0, slam = 0) {
    // つかんでいるあいだは、手を前に出したまま
    if (grab && this.grabT === 0) this.play('hold', 2.2, 0.1); if (grab) this.busy = Math.max(this.busy, 0.1); this.grabT = grab ? 1 : 0;
    this.busy -= dt; if (this.busy <= 0 && this.cur !== 'idle') { const o = this.act[this.cur]; this.act.idle.reset().play(); this.act.idle.crossFadeFrom(o, 0.22, false); this.cur = 'idle'; }
    this.mix.update(dt); const ease = (v: number, to: number, k = 12) => v + (to - v) * Math.min(1, dt * k);
    this.sway.x = ease(this.sway.x, Math.max(-0.05, Math.min(0.05, -dx * 0.0016)), 9); this.sway.y = ease(this.sway.y, Math.max(-0.05, Math.min(0.05, dy * 0.0016)), 9);
    this.bump = Math.max(0, this.bump - dt * 5); const b = Math.sin(this.bump * Math.PI) * 0.03, bx = Math.sin(walk) * 0.012, by = Math.abs(Math.cos(walk)) * 0.014, sx = this.sway.x, sy = this.sway.y;
    this.showH = ease(this.showH, g.tool === 0 || g.tool === 3 || (g.tool === 5 && this.tossT > 0) || grab ? 1 : 0); this.hands.visible = this.showH > 0.02; this.hands.position.set(sx + bx, -0.075 + sy - by - b * 0.6 - (1 - this.showH) * 0.5, 0.02);
    this.showV = ease(this.showV, g.tool === 2 && !grab ? 1 : 0); this.vac.visible = this.showV > 0.02; this.buzz = ease(this.buzz, suck ? 1 : 0, 14); const z = this.buzz * 0.004;
    this.vac.position.set(0.4 + sx - bx + (Math.random() - 0.5) * z, -0.4 + sy - by - (1 - this.showV) * 0.9 + (Math.random() - 0.5) * z, -0.42 - this.buzz * 0.05 + b * 1.2); this.vac.rotation.set(0.5 - this.buzz * 0.05, 0.2, 0); if (this.vac.visible) this.lift();
    this.show = ease(this.show, g.tool === 1 && !grab ? 1 : 0); this.fork.visible = this.show > 0.02;
    // ハンマー: ためるほど後ろへ振りかぶり、いっきに振りおろす
    this.showM = ease(this.showM, g.tool === 4 && !grab ? 1 : 0); this.maul.visible = this.showM > 0.02; { const s = slam > 0 ? Math.min(1, (1 - slam) * 3.2) : 0, hold = slam > 0 ? 1 - s : charge; this.maul.position.set(0.46 + sx - bx - s * 0.3, -0.58 + sy - by - (1 - this.showM) * 0.8 + hold * 0.2, -0.95 - hold * 0.12 - s * 0.35); this.maul.rotation.set(0.12 + hold * 0.45 - s * 1.5, 0.1, -0.12 + hold * 0.1); }
    this.tossT = Math.max(0, this.tossT - dt); this.showB = ease(this.showB, g.tool === 5 && !grab && g.bombs >= 1 && !this.tossT ? 1 : 0, 14); this.bomb.visible = this.showB > 0.02; this.bomb.scale.setScalar(0.62); this.bomb.position.set(0.4 + sx - bx, -0.33 + sy - by - (1 - this.showB) * 0.6, -0.72); this.bomb.rotation.set(0.35, 0.4, -0.25);
    // swing: 0→1。引いて、突いて、すくい上げる
    let px = 0.38, py = -0.4, pz = -0.3, rx = 0.44, rz = 0.1;
    if (swing > 0) { const e = (a: number, z2: number) => { const t = Math.max(0, Math.min(1, (swing - a) / (z2 - a))); return t * t * (3 - 2 * t); }; const back = e(0, 0.18) - e(0.18, 0.38), stab = e(0.18, 0.38) - e(0.42, 0.68), up = e(0.4, 0.62) - e(0.68, 1); rx += back * 0.22 - stab * 0.6 + up * 0.5; pz += back * 0.14 - stab * 0.42; py += stab * 0.02 + up * 0.08; px -= stab * 0.1; rz += up * 0.12; }
    this.fork.position.set(px + sx - bx, py + sy - by - (1 - this.show) * 0.8, pz); this.fork.rotation.set(rx, 0.12, rz);
  }
}
