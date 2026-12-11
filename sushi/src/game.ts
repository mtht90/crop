// ゲームの進行(皿の流れ・お客さんの注文・判定・得点)
import * as THREE from 'three';
import { netaByKey, unlocked } from './neta';
import { play } from './audio';
import { BELT_END, BELT_START, PETS, SEAT_X, SEAT_Z, TRASH_POS, clonePet, type Assets, type Stage } from './world';

export type Dir = 'left' | 'right' | 'down';

interface Plate {
  obj: THREE.Group;
  neta: string;
  gold: boolean;
  z: number;
  state: 'belt' | 'fly' | 'gone';
  // 飛んでいく動き
  from?: THREE.Vector3;
  to?: THREE.Vector3;
  t?: number;
  dur?: number;
  onLand?: () => void;
}

type CState = 'enter' | 'wait' | 'happy' | 'leave' | 'empty';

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
}

export interface GameEvents {
  onHud: (s: { score: number; lives: number; level: number; combo: number; mult: number }) => void;
  onPop: (text: string, world: THREE.Vector3, kind: 'good' | 'bad' | 'gold') => void;
  onToast: (text: string) => void;
  onOver: (s: { score: number; served: number; maxCombo: number; level: number }) => void;
}

const ORDERS_PER_LEVEL = 6;
const SEAT_Y = 0.62; // 椅子の座面の高さ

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
  slowTimer = 0;
  private beltY: number;

  constructor(
    private st: Stage,
    private a: Assets,
    private ev: GameEvents,
    bubbleLayer: HTMLElement,
  ) {
    this.beltY = (st.scene.userData.beltTop as number) ?? 0.2;
    this.customers = ([-1, 1] as const).map((side) => {
      const bubble = document.createElement('div');
      bubble.className = 'bubble ' + (side < 0 ? 'left' : 'right');
      bubble.hidden = true;
      bubbleLayer.appendChild(bubble);
      return {
        side, pet: '', obj: null, mixer: null, clips: new Map(), current: null,
        state: 'empty' as CState, timer: 0.2, order: [], patience: 0, patienceMax: 1, bubble,
      };
    });
  }

  // ---- 難しさ ----
  get speed(): number {
    return 2.1 * Math.pow(1.075, this.level - 1) * (this.slowTimer > 0 ? 0.45 : 1);
  }
  get gap(): number {
    return Math.max(1.35, 2.3 * Math.pow(0.95, this.level - 1));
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
    Object.assign(this, { score: 0, lives: 3, level: 1, combo: 0, maxCombo: 0, served: 0, completed: 0, overTimer: -1, slowTimer: 0, spawnAcc: this.gap * 0.6 });
    this.customers[0].timer = 0.2;
    this.customers[1].timer = 0.9;
    this.running = true;
    this.hud();
  }

  private hud(): void {
    this.ev.onHud({ score: Math.round(this.score), lives: this.lives, level: this.level, combo: this.combo, mult: this.mult });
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
    root.position.set(c.side * (SEAT_X + 2.6), SEAT_Y, SEAT_Z);
    root.rotation.y = -c.side * Math.PI / 2; // 外から歩いてくる向き
    this.st.scene.add(root);
    c.state = 'enter';
    c.timer = 0.6;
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
    this.renderBubble(c);
  }

  renderBubble(c: Customer): void {
    if (c.state !== 'wait' || !c.order.length) {
      c.bubble.hidden = true;
      return;
    }
    c.bubble.hidden = false;
    c.bubble.innerHTML =
      `<div class="items">${c.order
        .map((k) => `<img src="${this.a.icons.get(k)}" alt="${netaByKey.get(k)!.name}"><span>${netaByKey.get(k)!.name}</span>`)
        .map((h) => `<div class="item">${h}</div>`)
        .join('')}</div><div class="bar"><i></i></div>`;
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

  private leave(c: Customer): void {
    c.state = 'leave';
    c.timer = 0.6;
    c.order = [];
    c.bubble.hidden = true;
    if (c.obj) c.obj.rotation.y = c.side * Math.PI / 2;
    this.playAnim(c, 'walk', true);
  }

  // ---- 皿 ----
  private pickNeta(): string {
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
    for (const p of this.plates) if (p.state === 'belt' && p.z > BELT_START + 2 && (!best || p.z > best.z)) best = p;
    return best;
  }

  // ---- 操作 ----
  act(dir: Dir): void {
    if (!this.running || this.overTimer >= 0) return;
    const p = this.target();
    if (!p) return;
    play('swipe', 0.35);
    if (dir === 'down') {
      const wanted = this.customers.some((c) => c.state === 'wait' && c.order.includes(p.neta));
      this.fly(p, TRASH_POS.clone().add(new THREE.Vector3(0, 0.75, 0)), 0.32, () => {
        if (wanted) this.miss(p, 'もったいない!', TRASH_POS);
        else this.good(p, 30, TRASH_POS, 'trash');
      });
      return;
    }
    const c = this.customers[dir === 'left' ? 0 : 1];
    const dest = new THREE.Vector3(c.side * (SEAT_X - 0.75), this.beltY + 0.35, SEAT_Z + 0.1);
    this.fly(p, dest, 0.3, () => {
      const seatPos = new THREE.Vector3(c.side * SEAT_X, 1.4, SEAT_Z);
      if (c.state === 'wait' && c.order.includes(p.neta)) {
        c.order.splice(c.order.indexOf(p.neta), 1);
        this.good(p, 100, seatPos, 'serve');
        if (c.order.length === 0) {
          c.state = 'happy';
          c.bubble.hidden = true;
          const d = this.playAnim(c, 'eat', false);
          c.timer = Math.min(Math.max(d, 0.6), 1.0) + 0.5;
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

  private good(p: Plate, base: number, at: THREE.Vector3, kind: 'serve' | 'trash'): void {
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.served++;
    const pts = base * this.mult * (p.gold ? 3 : 1);
    this.score += pts;
    if (p.gold) {
      this.slowTimer = 4;
      play('gold', 0.5);
      this.ev.onPop(`金の皿! スロー +${Math.round(pts)}`, at, 'gold');
    } else {
      this.ev.onPop(`+${Math.round(pts)}`, at, 'good');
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
    if (this.slowTimer > 0) this.slowTimer -= dt;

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
        if (p.z > BELT_END) {
          const wanted = this.customers.some((c) => c.state === 'wait' && c.order.includes(p.neta));
          this.miss(p, wanted ? '見逃し!' : '流しちゃった!', new THREE.Vector3(0, this.beltY, BELT_END));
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
    if (t) {
      this.st.ring.position.set(0, this.beltY + 0.02, t.z);
      const near = THREE.MathUtils.clamp((t.z + 3) / 4, 0, 1);
      (this.st.ring.material as THREE.MeshBasicMaterial).color.setHSL(0.13 - near * 0.13, 1, 0.55);
    }

    // お客さん
    for (const c of this.customers) {
      c.mixer?.update(dt);
      c.timer -= dt;
      switch (c.state) {
        case 'empty':
          if (c.timer <= 0) this.spawnCustomer(c);
          break;
        case 'enter': {
          const k = 1 - Math.max(c.timer, 0) / 0.6;
          if (c.obj) c.obj.position.x = c.side * THREE.MathUtils.lerp(SEAT_X + 2.6, SEAT_X, k);
          if (c.timer <= 0) {
            c.state = 'wait';
            if (c.obj) c.obj.rotation.y = c.side < 0 ? 0.45 : -0.45; // ベルトと手前の間を向く
            this.playAnim(c, 'idle', true);
            this.newOrder(c);
          }
          break;
        }
        case 'wait': {
          c.patience -= dt;
          const bar = c.bubble.querySelector('.bar i') as HTMLElement | null;
          if (bar) {
            const r = Math.max(0, c.patience / c.patienceMax);
            bar.style.width = `${r * 100}%`;
            bar.style.background = r > 0.5 ? '#3fbf6a' : r > 0.25 ? '#f2b33a' : '#e5483b';
          }
          if (c.patience <= 0) {
            this.playAnim(c, 'gesture-negative', false);
            this.miss(null, 'おそい!', new THREE.Vector3(c.side * SEAT_X, 1.4, SEAT_Z));
            play('leave', 0.5);
            this.leave(c);
          }
          break;
        }
        case 'happy':
          if (c.timer <= 0.5 && c.current?.getClip().name === 'eat') this.playAnim(c, 'gesture-positive', false);
          if (c.timer <= 0) this.leave(c);
          break;
        case 'leave': {
          const k = 1 - Math.max(c.timer, 0) / 0.6;
          if (c.obj) c.obj.position.x = c.side * THREE.MathUtils.lerp(SEAT_X, SEAT_X + 2.8, k);
          if (c.timer <= 0) this.removeCustomer(c);
          break;
        }
      }
    }
  }
}
