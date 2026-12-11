// ゲームの進行(皿の流れ・お客さんの注文・判定・得点)
import * as THREE from 'three';
import { netaByKey, unlocked } from './neta';
import { play } from './audio';
import { BELT_END, BELT_START, BELT_Y, JUDGE_W, JUDGE_Z, PETS, SEAT_X, SEAT_Y, SEAT_Z, SERVE_X, TRASH_POS, clonePet, type Assets, type Stage } from './world';

export type Dir = 'left' | 'right' | 'down';

interface Plate {
  obj: THREE.Group;
  neta: string;
  gold: boolean;
  z: number;
  state: 'belt' | 'late' | 'fly' | 'gone';
  // 飛んでいく動き
  from?: THREE.Vector3;
  to?: THREE.Vector3;
  t?: number;
  dur?: number;
  onLand?: () => void;
}

type CState = 'enter' | 'wait' | 'happy' | 'angry' | 'empty';

interface Customer {
  side: -1 | 1;
  pet: string;
  obj: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  clips: Map<string, THREE.AnimationClip>;
  current: THREE.AnimationAction | null;
  state: CState;
  timer: number;
  order: string[];
  patience: number;
  patienceMax: number;
  bubble: HTMLElement;
  fret: number; // いらいらの間隔
  grace: number; // 吹き出しが出てから判定しない残り時間
}

export interface GameEvents {
  onHud: (s: { score: number; lives: number; level: number; combo: number; mult: number; speed: number }) => void;
  onPop: (text: string, world: THREE.Vector3, kind: 'good' | 'bad' | 'gold' | 'safe' | 'soft') => void;
  onToast: (text: string) => void;
  onOver: (s: { score: number; served: number; maxCombo: number; level: number }) => void;
}

const ORDERS_PER_LEVEL = 6;
const BASE_SPEED = 2.1; // はじめの速さ
const SPEED_STEP = 0.035; // 1 皿さばくごとに上がる分
const MAX_SPEED = 4.6; // 速さの上限(はじめの約 2.2 倍)
export const GRACE = 0.8; // 新しいお客さんの吹き出しが出てから、その注文がらみのミスを見逃す時間(秒)
const WALK = 3.6; // お客さんが通路を歩いてくる距離
const ENTER_T = 0.75; // 歩いてきて座るまで
const LEAVE_T = 1.0; // 帰っていく時間

export class Game {
  plates: Plate[] = [];
  customers: Customer[];
  score = 0;
  lives = 3;
  level = 1;
  combo = 0;
  maxCombo = 0;
  served = 0;
  completed = 0;
  running = false;
  overTimer = -1;
  spawnAcc = 0;
  lock = 0; // 早すぎたあと、少しのあいだ操作できない
  // 席を立って帰っていくお客さん(次のお客さんと入れちがいで歩く)
  private walkers: { obj: THREE.Object3D; mixer: THREE.AnimationMixer | null; t: number; side: -1 | 1 }[] = [];
  private beltY: number;

  constructor(
    private st: Stage,
    private a: Assets,
    private ev: GameEvents,
    bubbleLayer: HTMLElement,
  ) {
    this.beltY = BELT_Y;
    this.customers = ([-1, 1] as const).map((side) => {
      const bubble = document.createElement('div');
      bubble.className = 'bubble ' + (side < 0 ? 'left' : 'right');
      bubble.hidden = true;
      bubbleLayer.appendChild(bubble);
      return {
        side, pet: '', obj: null, mixer: null, clips: new Map(), current: null,
        state: 'empty' as CState, timer: 0.2, order: [], patience: 0, patienceMax: 1, bubble, fret: 0, grace: 0,
      };
    });
  }

  // ---- 難しさ ----
  // レーンの速さ: さばくたびに少しずつ上がる(上限あり)。pace は実際の速さで、目標に向けてなめらかに近づく
  pace = BASE_SPEED;
  get targetPace(): number {
    return Math.min(MAX_SPEED, BASE_SPEED + SPEED_STEP * this.served);
  }
  get speedRatio(): number {
    return this.pace / BASE_SPEED;
  }
  get speed(): number {
    return this.pace;
  }
  get gap(): number {
    return Math.max(1.35, 2.3 * Math.pow(0.95, this.level - 1));
  }
  // さばける範囲(JUDGE_Z の前後)。皿の間かくより少しせまくして、枠の中の皿がいつも 1 枚になるようにする
  get judgeW(): number {
    return Math.min(1.05, this.gap * 0.45);
  }
  get perfectW(): number {
    return this.judgeW * 0.42;
  }
  get patienceFor(): number {
    return Math.max(8, 15 - (this.level - 1) * 0.8);
  }
  get mult(): number {
    return 1 + Math.min(this.combo, 30) * 0.1;
  }

  start(): void {
    for (const p of this.plates) this.st.scene.remove(p.obj);
    this.plates = [];
    for (const c of this.customers) this.removeCustomer(c, true);
    for (const w of this.walkers) this.st.scene.remove(w.obj);
    this.walkers = [];
    this.lock = 0;
    Object.assign(this, { score: 0, lives: 3, level: 1, combo: 0, maxCombo: 0, served: 0, completed: 0, overTimer: -1, pace: BASE_SPEED, spawnAcc: this.gap * 0.6 });
    this.customers[0].timer = 0.2;
    this.customers[1].timer = 0.9;
    this.running = true;
    this.hud();
  }

  private hud(): void {
    this.ev.onHud({ score: Math.round(this.score), lives: this.lives, level: this.level, combo: this.combo, mult: this.mult, speed: this.targetPace / BASE_SPEED });
  }

  // ---- お客さん ----
  private playAnim(c: Customer, name: string, loop: boolean, fade = 0.15): number {
    const clip = c.clips.get(name);
    if (!clip || !c.mixer) return 0;
    const act = c.mixer.clipAction(clip);
    act.reset();
    act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    act.clampWhenFinished = !loop;
    if (c.current && c.current !== act) c.current.crossFadeTo(act, fade, false);
    act.play();
    c.current = act;
    return clip.duration;
  }

  private spawnCustomer(c: Customer): void {
    const other = this.customers.find((o) => o !== c)!;
    const choices = PETS.filter((p) => p !== other.pet && p !== c.pet);
    c.pet = choices[Math.floor(Math.random() * choices.length)];
    const { root, mixer, clips } = clonePet(this.a.pets.get(c.pet)!);
    c.obj = root;
    c.mixer = mixer;
    c.clips = clips;
    c.current = null;
    root.position.set(c.side * (SEAT_X - 0.35), SEAT_Y, SEAT_Z + WALK);
    root.rotation.y = Math.PI; // 奥に向かって歩く
    this.st.scene.add(root);
    c.state = 'enter';
    c.timer = ENTER_T;
    this.playAnim(c, 'walk', true);
    play('click', 0.25);
  }

  private newOrder(c: Customer): void {
    const pool = unlocked(this.level).map((n) => n.key);
    const other = this.customers.find((o) => o !== c)!;
    const otherWants = new Set(other.order);
    // 序盤は左右で同じネタを頼まない
    const avail = this.level >= 5 ? pool : pool.filter((k) => !otherWants.has(k));
    const src = avail.length ? avail : pool;
    const two = this.level >= 6 ? Math.random() < 0.5 : this.level >= 4 ? Math.random() < 0.35 : false;
    const n = two ? 2 : 1;
    const order: string[] = [];
    while (order.length < n) {
      const k = src[Math.floor(Math.random() * src.length)];
      if (!order.includes(k) || src.length === 1) order.push(k);
    }
    c.order = order;
    c.patienceMax = this.patienceFor * (n === 2 ? 1.6 : 1);
    c.patience = c.patienceMax;
    c.grace = GRACE;
    this.renderBubble(c);
  }

  renderBubble(c: Customer): void {
    if (c.state !== 'wait' || !c.order.length) {
      c.bubble.hidden = true;
      return;
    }
    c.bubble.hidden = false;
    c.bubble.className = `bubble ${c.side < 0 ? 'left' : 'right'}`;
    c.bubble.innerHTML =
      `<div class="items">${c.order
        .map((k) => `<img src="${this.a.icons.get(k)}" alt="${netaByKey.get(k)!.name}"><span>${netaByKey.get(k)!.name}</span>`)
        .map((h) => `<div class="item">${h}</div>`)
        .join('')}</div><div class="bar"><i></i></div>`;
  }

  // 吹き出しに一言だけ出す(帰るときなど)
  private say(c: Customer, text: string, kind: 'thanks' | 'angry'): void {
    c.bubble.hidden = false;
    c.bubble.className = `bubble say ${kind} ${c.side < 0 ? 'left' : 'right'}`;
    c.bubble.innerHTML = `<div class="line">${text}</div>`;
  }

  private removeCustomer(c: Customer, instant = false): void {
    if (c.obj) this.st.scene.remove(c.obj);
    c.obj = null;
    c.mixer = null;
    c.order = [];
    c.state = 'empty';
    c.timer = instant ? 0.2 : 0.25;
    c.bubble.hidden = true;
  }

  // 帰っていく。席はすぐ空けて、次のお客さんと入れちがいにする
  private leave(c: Customer): void {
    c.order = [];
    c.bubble.classList.add('bye');
    if (c.obj) {
      c.obj.rotation.y = 0; // 手前に帰っていく
      this.playAnim(c, 'walk', true);
      this.walkers.push({ obj: c.obj, mixer: c.mixer, t: 0, side: c.side });
    }
    c.obj = null;
    c.mixer = null;
    c.current = null;
    c.state = 'empty';
    c.timer = 0.15;
  }

  // ---- 皿 ----
  // 同じネタが続きすぎないようにする(3 連続はなし、2 連続も 4 回に 3 回は引き直す)
  private recent: string[] = [];
  private pickNeta(): string {
    let k = this.pickNetaOnce();
    for (let i = 0; i < 8; i++) {
      const [a, b] = this.recent;
      if (k === a && (k === b || Math.random() < 0.75)) k = this.pickNetaOnce();
      else break;
    }
    this.recent = [k, ...this.recent].slice(0, 2);
    return k;
  }

  private pickNetaOnce(): string {
    const pool = unlocked(this.level).map((n) => n.key);
    const onBelt = new Map<string, number>();
    for (const p of this.plates) if (p.state === 'belt') onBelt.set(p.neta, (onBelt.get(p.neta) ?? 0) + 1);
    const wanted: string[] = [];
    for (const c of this.customers) if (c.state === 'wait' || c.state === 'enter') for (const k of c.order) if (!onBelt.get(k)) wanted.push(k);
    if (wanted.length && Math.random() < 0.55) return wanted[Math.floor(Math.random() * wanted.length)];
    const wantSet = new Set(this.customers.flatMap((c) => c.order));
    const others = pool.filter((k) => !wantSet.has(k));
    const src = others.length ? others : pool;
    return src[Math.floor(Math.random() * src.length)];
  }

  private spawnPlate(): void {
    const neta = this.pickNeta();
    const gold = this.level >= 2 && Math.random() < 0.06;
    const obj = new THREE.Group();
    const plate = this.a.plate.clone();
    if (gold) {
      plate.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (mesh.isMesh) mesh.material = new THREE.MeshStandardMaterial({ color: 0xf2c13a, metalness: 0.6, roughness: 0.3, emissive: 0x3a2500 });
      });
    }
    plate.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = true;
    });
    obj.add(plate);
    const plateTop = new THREE.Box3().setFromObject(plate).max.y;
    const n = this.a.neta.get(neta)!.clone();
    n.position.y = plateTop * 0.55;
    n.rotation.y = (Math.random() - 0.5) * 0.3;
    obj.add(n);
    obj.position.set(0, this.beltY, BELT_START);
    this.st.scene.add(obj);
    this.plates.push({ obj, neta, gold, z: BELT_START, state: 'belt' });
  }

  target(): Plate | null {
    let best: Plate | null = null;
    for (const p of this.plates) if (p.state === 'belt' && (!best || p.z > best.z)) best = p;
    return best;
  }

  // ---- 操作 ----
  act(dir: Dir): void {
    if (!this.running || this.overTimer >= 0) return;
    const p = this.target();
    if (!p) return;
    play('swipe', 0.35);
    const dz = p.z - JUDGE_Z;
    if (this.lock > 0) return;
    if (dz < -this.judgeW) {
      // まだ枠に来ていない皿を動かそうとした: 皿はそのまま。コンボが切れて少し操作できない
      this.lock = 0.35;
      this.soft('早すぎ!', new THREE.Vector3(0, this.beltY + 0.3, JUDGE_Z - this.judgeW));
      return;
    }
    const perfect = Math.abs(dz) <= this.perfectW;
    if (dir === 'down') {
      // 来たばかりのお客さんの注文は、捨ててもミスにしない
      const wanted = this.customers.some((c) => c.state === 'wait' && c.grace <= 0 && c.order.includes(p.neta));
      this.fly(p, TRASH_POS.clone().add(new THREE.Vector3(0, 0.75, 0)), 0.32, () => {
        if (wanted) this.miss(p, 'もったいない!', TRASH_POS);
        else this.good(p, 30, TRASH_POS, 'trash', perfect);
      });
      return;
    }
    const c = this.customers[dir === 'left' ? 0 : 1];
    const dest = new THREE.Vector3(c.side * SERVE_X, 0.01, SEAT_Z);
    this.fly(p, dest, 0.3, () => {
      const seatPos = new THREE.Vector3(c.side * (SEAT_X - 0.4), 1.0, SEAT_Z);
      if (c.state === 'wait' && c.order.includes(p.neta)) {
        c.order.splice(c.order.indexOf(p.neta), 1);
        this.good(p, 100, seatPos, 'serve', perfect);
        if (c.order.length === 0) {
          c.state = 'happy';
          this.say(c, 'ごちそうさま!', 'thanks');
          this.playAnim(c, 'eat', false);
          c.timer = 0.85;
          this.completed++;
          const bonus = 150 * this.mult;
          this.score += bonus;
          this.ev.onPop(`ごちそうさま +${Math.round(bonus)}`, seatPos.clone().add(new THREE.Vector3(0, 0.5, 0)), 'good');
          if (this.completed % ORDERS_PER_LEVEL === 0) this.levelUp();
        } else {
          c.patience = Math.min(c.patienceMax, c.patience + c.patienceMax * 0.3);
          this.playAnim(c, 'eat', false);
          setTimeout(() => c.state === 'wait' && this.playAnim(c, 'idle', true), 700);
          this.renderBubble(c);
        }
      } else if (c.state === 'wait' && c.grace > 0) {
        // 来たばかりのお客さんには、違うネタを出してもミスにしない(皿は下げる)
        this.safe(p, seatPos);
      } else {
        this.playAnim(c, 'gesture-negative', false);
        setTimeout(() => c.state === 'wait' && this.playAnim(c, 'idle', true), 1100);
        this.miss(p, c.state === 'wait' ? '頼んでないよ!' : 'だれもいない!', seatPos);
      }
      this.hud();
    });
  }

  private fly(p: Plate, to: THREE.Vector3, dur: number, onLand: () => void): void {
    p.state = 'fly';
    p.from = p.obj.position.clone();
    p.to = to;
    p.t = 0;
    p.dur = dur;
    p.onLand = onLand;
  }

  private good(p: Plate, base: number, at: THREE.Vector3, kind: 'serve' | 'trash', perfect: boolean): void {
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.served++;
    const pts = base * this.mult * (p.gold ? 3 : 1) * (perfect ? 1.5 : 1);
    this.score += pts;
    if (p.gold) {
      play('gold', 0.5);
      this.ev.onPop(`金の皿! +${Math.round(pts)}`, at, 'gold');
    } else {
      this.ev.onPop(perfect ? `ぴったり! +${Math.round(pts)}` : `+${Math.round(pts)}`, at, perfect ? 'gold' : 'good');
    }
    play(kind === 'trash' ? 'trash' : 'correct', 0.5, 1 + Math.min(this.combo, 20) * 0.015);
    if (this.combo > 0 && this.combo % 10 === 0) {
      play('combo', 0.6);
      this.ev.onToast(`${this.combo} コンボ!`);
    }
    this.removePlate(p);
    this.hud();
  }

  private miss(p: Plate | null, text: string, at: THREE.Vector3): void {
    this.combo = 0;
    this.lives--;
    play('wrong', 0.6);
    this.ev.onPop(text, at.clone().add(new THREE.Vector3(0, 0.3, 0)), 'bad');
    if (p) this.removePlate(p);
    if (navigator.vibrate) navigator.vibrate(80);
    if (this.lives <= 0) {
      this.overTimer = 1.3;
      play('gameover', 0.6);
    }
    this.hud();
  }

  // 軽いミス(早すぎ・遅すぎ): ライフは減らず、コンボだけ切れる
  private soft(text: string, at: THREE.Vector3): void {
    const broke = this.combo > 0;
    this.combo = 0;
    play('wrong', 0.25, 1.25);
    this.ev.onPop(broke ? `${text}\nコンボ終了` : text, at.clone().add(new THREE.Vector3(0, 0.3, 0)), 'soft');
    this.hud();
  }

  // 判定しない(ミスにも得点にもしない)
  private safe(p: Plate, at: THREE.Vector3): void {
    this.ev.onPop('セーフ', at, 'safe');
    this.removePlate(p);
  }

  private removePlate(p: Plate): void {
    p.state = 'gone';
    this.st.scene.remove(p.obj);
  }

  private levelUp(): void {
    this.level++;
    play('levelup', 0.5);
    const news = unlocked(this.level).filter((n) => n.level === this.level).map((n) => n.name);
    this.ev.onToast(`レベル ${this.level}!` + (news.length ? `\n新しいネタ:${news.join('・')}` : '\nスピードアップ'));
  }

  // ---- 毎フレーム ----
  update(dt: number): void {
    if (!this.running) return;
    this.pace += (this.targetPace - this.pace) * Math.min(1, dt * 1.5);

    if (this.overTimer >= 0) {
      this.overTimer -= dt;
      for (const c of this.customers) c.mixer?.update(dt);
      if (this.overTimer < 0) {
        this.running = false;
        this.st.ring.visible = false;
        this.ev.onOver({ score: Math.round(this.score), served: this.served, maxCombo: this.maxCombo, level: this.level });
      }
      return;
    }

    // 皿を出す
    this.spawnAcc += this.speed * dt;
    if (this.spawnAcc >= this.gap) {
      this.spawnAcc = 0;
      this.spawnPlate();
    }

    // 皿を動かす
    for (const p of this.plates) {
      if (p.state === 'belt') {
        p.z += this.speed * dt;
        p.obj.position.z = p.z;
        if (p.z > JUDGE_Z + this.judgeW) {
          // 目印を過ぎた: 遅すぎ。皿はそのまま流れていく
          p.state = 'late';
          const at = new THREE.Vector3(0, this.beltY + 0.3, JUDGE_Z + this.judgeW);
          // 来たばかりのお客さんの注文のネタだけ、見逃してもミスにしない
          const fresh = this.customers.some((c) => c.state === 'wait' && c.grace > 0 && c.order.includes(p.neta));
          if (fresh) this.ev.onPop('セーフ', at, 'safe');
          else this.soft('遅すぎ!', at);
        }
      } else if (p.state === 'late') {
        p.z += this.speed * dt;
        p.obj.position.z = p.z;
        if (p.z > BELT_END - 0.5) {
          // レーンの端で消える
          const k = Math.min(1, (p.z - (BELT_END - 0.5)) / 0.5);
          p.obj.scale.setScalar(1 - k);
          if (k >= 1) this.removePlate(p);
        }
      } else if (p.state === 'fly') {
        p.t! += dt;
        const k = Math.min(1, p.t! / p.dur!);
        const e = 1 - (1 - k) * (1 - k);
        p.obj.position.lerpVectors(p.from!, p.to!, e);
        p.obj.position.y += Math.sin(k * Math.PI) * 0.6;
        p.obj.rotation.y += dt * 6;
        if (k >= 1) p.onLand!();
      }
    }
    this.plates = this.plates.filter((p) => p.state !== 'gone');

    // いま操作する皿に輪を付ける
    const t = this.target();
    this.st.ring.visible = !!t;
    const jw = this.judgeW;
    this.st.zone.scale.y = jw / JUDGE_W;
    const inZone = !!t && Math.abs(t.z - JUDGE_Z) <= jw;
    if (t) {
      this.st.ring.position.set(0, this.beltY + 0.012, t.z);
      const perfect = Math.abs(t.z - JUDGE_Z) <= this.perfectW;
      (this.st.ring.material as THREE.MeshBasicMaterial).color.set(perfect ? 0xffd000 : inZone ? 0x3fd06a : 0xffffff);
    }
    const zm = this.st.zone.material as THREE.MeshBasicMaterial;
    zm.opacity = inZone ? 0.32 : 0.2;

    this.lock = Math.max(0, this.lock - dt);

    // 帰っていくお客さん(外側に寄りながら手前へ)
    for (const w of this.walkers) {
      w.mixer?.update(dt);
      w.t += dt;
      const k = Math.min(1, w.t / LEAVE_T);
      w.obj.position.x = w.side * (SEAT_X + 0.55 * Math.min(1, k * 2.5));
      w.obj.position.z = THREE.MathUtils.lerp(SEAT_Z, SEAT_Z + WALK, k);
      if (k >= 1) this.st.scene.remove(w.obj);
    }
    this.walkers = this.walkers.filter((w) => w.t < LEAVE_T);

    // お客さん
    for (const c of this.customers) {
      c.mixer?.update(dt);
      c.timer -= dt;
      switch (c.state) {
        case 'empty':
          if (c.timer <= 0) this.spawnCustomer(c);
          break;
        case 'enter': {
          const k = 1 - Math.max(c.timer, 0) / ENTER_T;
          const e = 1 - (1 - k) * (1 - k);
          if (c.obj) {
            c.obj.position.z = THREE.MathUtils.lerp(SEAT_Z + WALK, SEAT_Z, e);
            c.obj.position.x = c.side * THREE.MathUtils.lerp(SEAT_X - 0.35, SEAT_X, e);
          }
          // 前のお客さんの「ごちそうさま」を消す
          if (c.timer < ENTER_T - 0.45) c.bubble.hidden = true;
          if (c.timer <= 0) {
            c.state = 'wait';
            if (c.obj) c.obj.rotation.y = c.side < 0 ? 0.45 : -0.45; // ベルトと手前の間を向く
            this.playAnim(c, 'idle', true);
            this.newOrder(c);
          }
          break;
        }
        case 'wait': {
          if (c.grace > 0) c.grace -= dt;
          else c.patience -= dt;
          const bar = c.bubble.querySelector('.bar i') as HTMLElement | null;
          if (bar) {
            const r = Math.max(0, c.patience / c.patienceMax);
            bar.style.width = `${r * 100}%`;
            bar.style.background = r > 0.5 ? '#3fbf6a' : r > 0.25 ? '#f2b33a' : '#e5483b';
            // 待たされて帰りそう: 吹き出しが赤くゆれて、お客さんもいらいらする
            const hurry = r < 0.35;
            c.bubble.classList.toggle('hurry', hurry);
            if (hurry) {
              c.fret -= dt;
              if (c.fret <= 0) {
                c.fret = 1.6;
                this.playAnim(c, 'gesture-negative', false);
                setTimeout(() => c.state === 'wait' && this.playAnim(c, 'idle', true), 900);
              }
            } else c.fret = 0;
          }
          if (c.patience <= 0) {
            // 怒って席を立つ(少しその場で怒ってから帰る)
            c.state = 'angry';
            c.timer = 0.7;
            c.order = [];
            this.say(c, 'もう帰る!', 'angry');
            this.playAnim(c, 'gesture-negative', false);
            this.miss(null, 'おそい!', new THREE.Vector3(c.side * (SEAT_X - 0.4), 1.0, SEAT_Z));
            play('leave', 0.5);
          }
          break;
        }
        case 'angry':
          if (c.timer <= 0) this.leave(c);
          break;
        case 'happy':
          if (c.timer <= 0.35 && c.current?.getClip().name === 'eat') this.playAnim(c, 'gesture-positive', false);
          if (c.timer <= 0) this.leave(c);
          break;
      }
    }
  }
}
