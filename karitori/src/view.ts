import * as THREE from 'three';
import type { Assets } from './assets';
import type { Game } from './state';

const EYE = new THREE.Vector3(0, 1.531, 0.021); // 手のモデルの、目の位置
type Clip = 'idle' | 'take' | 'hold' | 'put' | 'punch';
/** 手と道具(フォーク・掃除機)。カメラにくっつく */
export class Held {
  root = new THREE.Group(); private hands = new THREE.Group(); private mix: THREE.AnimationMixer; private act = {} as Record<Clip, THREE.AnimationAction>; private cur: Clip = 'idle'; private busy = 0; private grabT = 0; private showH = 1;
  private maul = new THREE.Group(); private showM = 0; private bomb: THREE.Object3D; private showB = 0; /** ホースの先 */ private tap = new THREE.Group(); /** じょうろと、そのかたむき */ private can = new THREE.Group(); private showC = 0; private tilt = 0; private dipT = 0; /** 井戸で水をくんでいる */ dip = false; private showT = 0; private jolt = 0; private tossT = 0; private fork: THREE.Group; private forkIn: THREE.Group; private sway = new THREE.Vector2(); private pull = new THREE.Vector2(); private pace = 0; private bump = 0; private show = 0;
  constructor(a: Assets) {
    const mt = a.rig('mallet'); mt.position.y = 0.3; mt.scale.setScalar(0.72); this.maul.add(mt); this.bomb = a.make('bomb'); { const n = a.make('hoseTip'); n.rotation.y = 0; this.tap.add(n); } this.can.add(a.make('can'));
    this.forkIn = a.make('fork'); this.forkIn.rotation.y = -Math.PI / 2; this.forkIn.position.z = -0.6; const f = new THREE.Group(); f.add(this.forkIn); this.fork = f;
    const h = a.hands.scene; h.position.copy(EYE).negate(); const turn = new THREE.Group(); turn.rotation.y = Math.PI; turn.add(h); this.hands.add(turn); this.mix = new THREE.AnimationMixer(h);
    for (const c of a.hands.animations) { const k = this.mix.clipAction(c); this.act[c.name as Clip] = k; if (c.name !== 'idle') { k.setLoop(THREE.LoopOnce, 1); k.clampWhenFinished = true; } } this.act.idle.play();
    this.root.add(this.hands, this.fork, this.maul, this.bomb, this.tap, this.can); this.root.traverse((o) => { o.castShadow = false; o.frustumCulled = false; });
    this.forkIn.traverse((m) => { if (m instanceof THREE.Mesh) { const k = (m.material as THREE.MeshLambertMaterial).clone(); k.color.setRGB(1.7, 1.65, 1.6); m.material = k; } });
  }
  /** 爆弾を投げた。次の1本が出てくるまで少しかかる */
  threw() { this.tossT = 0.35; }
  /** ホースの先の、口(out)か根もと */
  nozzle(v: THREE.Vector3, out: boolean) { this.tap.updateWorldMatrix(true, false); return v.set(0, 0, out ? -0.22 : 0.2).applyMatrix4(this.tap.matrixWorld); }
  /** じょうろの口 */
  rose(v: THREE.Vector3) { this.can.updateWorldMatrix(true, false); return v.set(0, 0.17, -0.37).applyMatrix4(this.can.matrixWorld); }
  /** 水を出しているあいだの、手ごたえ */ jet = false;
  kick(k = 1) { this.bump = Math.max(this.bump, k); }
  /** なぐる手(1 右 / -1 左)と、つきだしの残り */ private side = 1; private jabT = 0; private hard = 0;
  jab(side: number, hard: boolean) { this.side = side; this.jabT = 1; this.hard = hard ? 1 : 0; this.play('punch', 1.75, 0.15, 0.03); }
  /** 手の動き。speed: 早送り / from: 途中から */
  play(c: Clip, speed = 1, from = 0, fade = 0.07) { const n = this.act[c], o = this.act[this.cur]; n.reset(); n.timeScale = speed; n.time = from; n.play(); if (this.cur !== c) n.crossFadeFrom(o, fade, false); this.cur = c; this.busy = (n.getClip().duration - from) / speed; }
  /** walk: 歩みの進みぐあい(角度) / pace: 歩く速さ(0〜1)。ゆれの大きさだけを変える */
  update(dt: number, g: Game, walk: number, pace: number, dx: number, dy: number, swing: number, grab: boolean, charge = 0, slam = 0) {
    // つかんでいるあいだは、手を前に出したまま
    if (grab && this.grabT === 0) this.play('hold', 2.2, 0.1); if (grab) this.busy = Math.max(this.busy, 0.1); this.grabT = grab ? 1 : 0;
    this.busy -= dt; if (this.busy <= 0 && this.cur !== 'idle') { const o = this.act[this.cur]; this.act.idle.reset().play(); this.act.idle.crossFadeFrom(o, 0.22, false); this.cur = 'idle'; }
    this.mix.update(dt); const ease = (v: number, to: number, k = 12) => v + (to - v) * Math.min(1, dt * k);
    this.pace = ease(this.pace, pace, 8);
    // マウスの動きは1コマごとにむらがあるので、2段でならしてから手をゆらす
    this.pull.x = ease(this.pull.x, Math.max(-0.05, Math.min(0.05, -dx * 0.0016)), 14); this.pull.y = ease(this.pull.y, Math.max(-0.05, Math.min(0.05, dy * 0.0016)), 14); this.sway.x = ease(this.sway.x, this.pull.x, 14); this.sway.y = ease(this.sway.y, this.pull.y, 14);
    this.bump = Math.max(0, this.bump - dt * 5); const b = Math.sin(this.bump * Math.PI) * 0.03, bx = Math.sin(walk) * 0.012 * this.pace, by = (0.5 + 0.5 * Math.cos(walk * 2)) * 0.014 * this.pace, sx = this.sway.x, sy = this.sway.y;
    this.showH = ease(this.showH, g.tool === 0 || g.tool === 3 || (g.tool === 5 && this.tossT > 0) || grab ? 1 : 0); this.hands.visible = this.showH > 0.02; this.hands.position.set(sx + bx, -0.075 + sy - by - b * 0.6 - (1 - this.showH) * 0.5, 0.02);
    // なぐる: いっきにつきだして、ゆっくりもどす。左手のときは、手の形を左右ぎゃくにする
    this.jabT = Math.max(0, this.jabT - dt * 2.6); if (!this.jabT) this.side = 1; this.hands.scale.x = this.side; { const t = 1 - this.jabT, e = this.jabT ? (t < 0.19 ? (t / 0.19) ** 2 : Math.max(0, 1 - (t - 0.19) / 0.6) ** 1.6) : 0, w = 0.1 + this.hard * 0.05; this.hands.position.z -= e * 0.19; this.hands.position.y += e * 0.1; this.hands.position.x -= e * 0.05 * this.side; this.hands.rotation.set(e * (0.04 + this.hard * 0.05), e * w * this.side, -e * w * 1.4 * this.side); }
    this.show = ease(this.show, g.tool === 1 && !grab ? 1 : 0); this.fork.visible = this.show > 0.02;
    // ハンマー: ためるほど後ろへ振りかぶり、いっきに振りおろす
    this.showM = ease(this.showM, g.tool === 4 && !grab ? 1 : 0); this.maul.visible = this.showM > 0.02; { const s = slam > 0 ? Math.min(1, (1 - slam) * 3.2) : 0, hold = slam > 0 ? 1 - s : charge; this.maul.position.set(0.46 + sx - bx - s * 0.3, -0.58 + sy - by - (1 - this.showM) * 0.8 + hold * 0.2, -0.95 - hold * 0.12 - s * 0.35); this.maul.rotation.set(0.12 + hold * 0.45 - s * 1.5, 0.1, -0.12 + hold * 0.1); }
    this.tossT = Math.max(0, this.tossT - dt); this.showB = ease(this.showB, g.tool === 5 && !grab && g.bombs >= 1 && !this.tossT ? 1 : 0, 14); this.bomb.visible = this.showB > 0.02; this.bomb.scale.setScalar(0.62); this.bomb.position.set(0.4 + sx - bx, -0.33 + sy - by - (1 - this.showB) * 0.6, -0.72); this.bomb.rotation.set(0.35, 0.4, -0.25);
    this.showT = ease(this.showT, g.tool === 6 && g.st.hose && !grab ? 1 : 0, 14); this.jolt = ease(this.jolt, this.jet ? 1 : 0, 10); this.tap.visible = this.showT > 0.02; { const n = this.jolt * 0.004; this.tap.position.set(0.27 + sx - bx + (Math.random() - 0.5) * n, -0.23 + sy - by - (1 - this.showT) * 0.6 + (Math.random() - 0.5) * n, -0.56 + this.jolt * 0.03); this.tap.rotation.set(0.1 - this.jolt * 0.04, 0.14, 0); }
    this.showC = ease(this.showC, g.tool === 6 && !g.st.hose && !grab ? 1 : 0, 14); this.tilt = ease(this.tilt, this.jet ? 1 : 0, 9); this.dipT = ease(this.dipT, this.dip ? 1 : 0, 9); this.can.visible = this.showC > 0.02; this.can.position.set(0.33 + sx - bx - this.tilt * 0.05, -0.52 + sy - by - (1 - this.showC) * 0.6 + this.tilt * 0.13 - this.dipT * 0.16, -0.7 - this.dipT * 0.14); this.can.rotation.set(0.06 - this.tilt * 0.62 + this.dipT * 0.25, 0.16 + this.tilt * 0.5, this.dipT * 0.12);
    // swing: 0→1。引いて、突いて、すくい上げる
    let px = 0.38, py = -0.4, pz = -0.3, rx = 0.44, rz = 0.1;
    if (swing > 0) { const e = (a: number, z2: number) => { const t = Math.max(0, Math.min(1, (swing - a) / (z2 - a))); return t * t * (3 - 2 * t); }; const back = e(0, 0.18) - e(0.18, 0.38), stab = e(0.18, 0.38) - e(0.42, 0.68), up = e(0.4, 0.62) - e(0.68, 1); rx += back * 0.22 - stab * 0.6 + up * 0.5; pz += back * 0.14 - stab * 0.42; py += stab * 0.02 + up * 0.08; px -= stab * 0.1; rz += up * 0.12; }
    this.fork.position.set(px + sx - bx, py + sy - by - (1 - this.show) * 0.8, pz); this.fork.rotation.set(rx, 0.12, rz);
  }
}
