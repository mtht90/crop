// ゲームの進行(皿の流れ・お客さんの注文・判定・得点)
import * as THREE from 'three';
import { netaByKey, unlocked } from './neta';
import { play } from './audio';
import { BELT_END, BELT_START, BELT_Y, PETS, SEAT_X, SEAT_Y, SEAT_Z, SERVE_X, TRASH_POS, clonePet, type Assets, type Stage } from './world';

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

type CState = 'enter' | 'wait' | 'empty';

interface Customer {
  side: -1 | 1;
  pet: string;
  obj: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  clips: Map<string, THREE.AnimationClip>;
  current: THREE.AnimationAction | null;
  state: CState;
  timer: number;
  queue: string[]; // 注文の列。先頭が次の注文
  patience: number;
  patienceMax: number;
  bubble: HTMLElement;
  fret: number; // いらいらの間隔
  grace: number; // 吹き出しが出てから判定しない残り時間
}

export type FxKind = 'serve' | 'gold' | 'trash' | 'miss' | 'trail' | 'combo' | 'level';

export interface OverStats {
  score: number;
  served: number;
  orders: number;
  maxCombo: number;
  level: number;
}

export interface GameEvents {
  onHud: (s: { score: number; lives: number; level: number; combo: number; mult: number; speed: number }) => void;
  onPop: (text: string, world: THREE.Vector3, kind: 'good' | 'bad' | 'gold' | 'safe' | 'soft') => void;
  onToast: (text: string) => void;
  onComboBurst: () => void;
  // エフェクト: serve / gold / trash / miss / trail / combo
  onFx: (kind: FxKind, at: THREE.Vector3, opt?: { combo?: number; side?: number; gold?: boolean; dt?: number }) => void;
  onOver: (s: OverStats) => void;
}

const ORDERS_PER_LEVEL = 15;
// 琴の音階(陽音階に近い 5 音)。半音いくつ上か
const KOTO_STEPS = [0, 2, 5, 7, 9, 12, 14, 17, 19, 21];
const QUEUE_LEN = 4; // 吹き出しに見えている注文の数(次の 1 つ + 先の 3 つ)
const BASE_SPEED = 2.1; // はじめの速さ
const SPEED_STEP = 0.035; // 1 皿さばくごとに上がる分
const MAX_SPEED = 4.6; // 速さの上限(はじめの約 2.2 倍)
export const GRACE = 0.8; // 新しいお客さんの吹き出しが出てから、その注文がらみのミスを見逃す時間(秒)
const WALK = 3.6; // お客さんが通路を歩いてくる距離
const ENTER_T = 0.75; // 歩いてきて座るまで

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
  demo = false; // タイトル・結果画面の後ろで CPU が遊んでいる
  vibe = true; // ミスしたときにふるわせる(設定で切れる)
  private cpuZ = 0; // CPU がこの位置まで皿を待ってから動かす
  overTimer = -1;
  spawnAcc = 0;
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
        state: 'empty' as CState, timer: 0.2, queue: [], patience: 0, patienceMax: 1, bubble, fret: 0, grace: 0,
      };
    });
  }

  // ---- 難しさ ----
  // レーンの速さ: さばくたびに少しずつ上がる(上限あり)。pace は実際の速さで、目標に向けてなめらかに近づく
  pace = BASE_SPEED;
  get targetPace(): number {
    if (this.demo) return BASE_SPEED * 1.3;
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
  get patienceFor(): number {
    return Math.max(8, 15 - (this.level - 1) * 0.8);
  }
  get mult(): number {
    return 1 + Math.min(this.combo, 30) * 0.1;
  }

  start(demo = false): void {
    this.demo = demo;
    this.cpuZ = this.nextCpuZ();
    for (const p of this.plates) this.st.scene.remove(p.obj);
    this.plates = [];
    for (const c of this.customers) this.removeCustomer(c);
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

  // 注文の列を QUEUE_LEN 個までうめる
  private fillQueue(c: Customer): void {
    const pool = unlocked(this.level).map((n) => n.key);
    const other = this.customers.find((o) => o !== c)!;
    while (c.queue.length < QUEUE_LEN) {
      const i = c.queue.length;
      const prev = c.queue[i - 1];
      // 同じネタが続かないように。序盤は左右で同じ順番に同じネタを頼まない
      let src = pool.filter((k) => k !== prev && (this.level >= 5 || k !== other.queue[i]));
      if (!src.length) src = pool;
      c.queue.push(src[Math.floor(Math.random() * src.length)]);
    }
  }

  // 次の注文に進む(出してもらえた / 待たせすぎた)
  private advance(c: Customer): void {
    c.queue.shift();
    this.fillQueue(c);
    this.resetWait(c);
    this.renderBubble(c);
  }

  private resetWait(c: Customer): void {
    c.patienceMax = this.patienceFor;
    c.patience = c.patienceMax;
    c.grace = GRACE;
    c.fret = 0;
  }

  // 吹き出し: いちばん下が次の注文(大きく)。その上に先の注文が小さく並び、上から下へ順に降りてくる
  renderBubble(c: Customer): void {
    if (c.state !== 'wait' || !c.queue.length) {
      c.bubble.hidden = true;
      return;
    }
    c.bubble.hidden = false;
    c.bubble.className = `bubble ${c.side < 0 ? 'left' : 'right'}`;
    const [next, ...later] = c.queue;
    const name = (k: string) => netaByKey.get(k)!.name;
    c.bubble.innerHTML =
      `<div class="later">${later.reverse().map((k) => `<img src="${this.a.icons.get(k)}" alt="${name(k)}">`).join('')}</div>` +
      `<div class="next"><img src="${this.a.icons.get(next)}" alt="${name(next)}"><span>${name(next)}</span><div class="bar"><i></i></div></div>`;
    // 次の注文が入れかわったことが分かるように、ぽんと出す
    const el = c.bubble.querySelector('.next') as HTMLElement;
    el.classList.add('pop-in');
  }

  // 吹き出しを一瞬ゆらす(待たせすぎたとき)
  private shakeBubble(c: Customer): void {
    c.bubble.classList.remove('angry');
    void c.bubble.offsetWidth;
    c.bubble.classList.add('angry');
  }

  private removeCustomer(c: Customer): void {
    if (c.obj) this.st.scene.remove(c.obj);
    c.obj = null;
    c.mixer = null;
    c.queue = [];
    c.state = 'empty';
    c.timer = 0.2;
    c.bubble.hidden = true;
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
    for (const c of this.customers) if (c.state === 'wait' && c.queue.length && !onBelt.get(c.queue[0])) wanted.push(c.queue[0]);
    if (wanted.length && Math.random() < 0.55) return wanted[Math.floor(Math.random() * wanted.length)];
    const wantSet = new Set(this.customers.map((c) => c.queue[0]));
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
    if (this.demo) return;
    this.doAct(dir);
  }

  // CPU: 皿がほどよく近づいたら、次の注文の客へ出す。だれも次に頼んでいなければ捨てる
  // レーンの見えているところの真ん中あたりで、1 皿ずつ。前の皿が飛んでいるあいだは待つ
  private nextCpuZ(): number {
    return -1.0 + (Math.random() - 0.5) * 0.3;
  }

  private cpu(): void {
    const t = this.target();
    if (!t || t.z < this.cpuZ) return;
    if (this.plates.some((p) => p.state === 'fly')) return;
    this.cpuZ = this.nextCpuZ();
    const [L, R] = this.customers;
    if (L.state === 'wait' && L.queue[0] === t.neta) this.doAct('left');
    else if (R.state === 'wait' && R.queue[0] === t.neta) this.doAct('right');
    else this.doAct('down');
  }

  private doAct(dir: Dir): void {
    if (!this.running || this.overTimer >= 0) return;
    const p = this.target();
    if (!p) return;
    play('swipe', 0.32, 0.94 + Math.random() * 0.12, dir === 'left' ? -0.6 : dir === 'right' ? 0.6 : 0);
    if (dir === 'down') {
      // 次の注文のネタは捨てるとミス(切りかわったばかりは見逃す)
      const wanted = this.customers.some((c) => c.state === 'wait' && c.grace <= 0 && c.queue[0] === p.neta);
      this.fly(p, TRASH_POS.clone().add(new THREE.Vector3(0, 0.75, 0)), 0.32, () => {
        if (wanted) this.miss(p, 'もったいない!', TRASH_POS);
        else this.good(p, 30, TRASH_POS, 'trash', 0);
      });
      return;
    }
    const c = this.customers[dir === 'left' ? 0 : 1];
    const dest = new THREE.Vector3(c.side * SERVE_X, 0.01, SEAT_Z);
    this.fly(p, dest, 0.3, () => {
      const seatPos = new THREE.Vector3(c.side * (SEAT_X - 0.4), 1.0, SEAT_Z);
      if (c.state === 'wait' && c.queue[0] === p.neta) {
        this.good(p, 100, seatPos, 'serve', c.side);
        this.completed++;
        this.playAnim(c, 'eat', false);
        setTimeout(() => c.state === 'wait' && this.playAnim(c, 'idle', true), 700);
        this.advance(c);
        if (this.completed % ORDERS_PER_LEVEL === 0) this.levelUp();
      } else if (c.state === 'wait' && c.grace > 0) {
        // 注文が切りかわったばかりなら、違うネタを出してもミスにしない(皿は下げる)
        this.safe(p, seatPos);
      } else {
        this.playAnim(c, 'gesture-negative', false);
        setTimeout(() => c.state === 'wait' && this.playAnim(c, 'idle', true), 1100);
        this.miss(p, c.state === 'wait' ? (c.queue.includes(p.neta) ? 'それはあと!' : '頼んでないよ!') : 'まだいない!', seatPos);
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

  private good(p: Plate, base: number, at: THREE.Vector3, kind: 'serve' | 'trash', side: number): void {
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.served++;
    const pts = base * this.mult * (p.gold ? 3 : 1);
    this.score += pts;
    if (p.gold) {
      play('gold', 0.55, 1, side * 0.5);
      this.ev.onFx('gold', p.obj.position);
      this.ev.onPop(`金の皿! +${Math.round(pts)}`, at, 'gold');
    } else {
      this.ev.onPop(`+${Math.round(pts)}`, at, 'good');
    }
    // コンボが続くと、琴の音が音階で上がっていく(10 ごとに一回りして、太鼓とかき鳴らし)
    const note = KOTO_STEPS[(this.combo - 1) % KOTO_STEPS.length];
    if (kind === 'trash') {
      play('trash', 0.55);
      play('koto', 0.22, 2 ** ((note - 12) / 12));
      this.ev.onFx('trash', TRASH_POS);
    } else {
      play('clink', 0.5, 0.97 + Math.random() * 0.06, side * 0.6);
      play('koto', 0.42, 2 ** (note / 12), side * 0.35);
      this.ev.onFx('serve', p.obj.position, { combo: this.combo, side, gold: p.gold });
    }
    if (this.combo > 0 && this.combo % 10 === 0) {
      // 画面の真ん中には出さず、上のコンボ表示を光らせるだけ
      play('combo', 0.7);
      this.ev.onComboBurst();
      this.ev.onFx('combo', new THREE.Vector3(0, 2.3, -4.2));
    }
    this.removePlate(p);
    this.hud();
  }

  private miss(p: Plate | null, text: string, at: THREE.Vector3): void {
    this.combo = 0;
    if (!this.demo) this.lives--;
    play('wrong', 0.6);
    this.ev.onPop(text, at.clone().add(new THREE.Vector3(0, 0.3, 0)), 'bad');
    this.ev.onFx('miss', p ? p.obj.position : at);
    if (p) this.removePlate(p);
    if (navigator.vibrate && !this.demo && this.vibe) navigator.vibrate(80);
    if (this.lives <= 0) {
      this.overTimer = 1.3;
      play('gameover', 0.6);
    }
    this.hud();
  }

  // 軽いミス(皿を流してしまった): ライフは減らず、コンボだけ切れる
  private soft(text: string, at: THREE.Vector3): void {
    const broke = this.combo > 0;
    this.combo = 0;
    play('soft', 0.5);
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
    this.ev.onFx('level', new THREE.Vector3());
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
        this.ev.onOver({ score: Math.round(this.score), served: this.served, orders: this.completed, maxCombo: this.maxCombo, level: this.level });
      }
      return;
    }

    if (this.demo) this.cpu();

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
        if (p.z > BELT_END - 0.05) {
          // レーンの手前の端まで来てしまった: 流れた
          p.state = 'late';
          p.t = 0;
          const at = new THREE.Vector3(0, this.beltY + 0.3, BELT_END - 0.6);
          // 来たばかりのお客さんの注文のネタだけ、見逃してもミスにしない
          const fresh = this.customers.some((c) => c.state === 'wait' && c.grace > 0 && c.queue[0] === p.neta);
          if (fresh) this.ev.onPop('セーフ', at, 'safe');
          else this.soft('流れた!', at);
        }
      } else if (p.state === 'late') {
        p.z += this.speed * dt;
        p.obj.position.z = p.z;
        // 端まで来たら、すぐに小さくなって消える
        p.t = (p.t ?? 0) + dt;
        p.obj.scale.setScalar(Math.max(0, 1 - p.t / 0.25));
        if (p.t >= 0.25) this.removePlate(p);
      } else if (p.state === 'fly') {
        p.t! += dt;
        const k = Math.min(1, p.t! / p.dur!);
        const e = 1 - (1 - k) * (1 - k);
        p.obj.position.lerpVectors(p.from!, p.to!, e);
        p.obj.position.y += Math.sin(k * Math.PI) * 0.6;
        p.obj.rotation.y += dt * 6;
        this.ev.onFx('trail', p.obj.position, { gold: p.gold, dt });
        if (k >= 1) p.onLand!();
      }
    }
    this.plates = this.plates.filter((p) => p.state !== 'gone');

    // いま操作する皿に輪を付ける
    const t = this.target();
    this.st.ring.visible = !!t;
    if (t) this.st.ring.position.set(0, this.beltY + 0.012, t.z);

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
          if (c.timer <= 0) {
            c.state = 'wait';
            if (c.obj) c.obj.rotation.y = c.side < 0 ? 0.45 : -0.45; // ベルトと手前の間を向く
            this.playAnim(c, 'idle', true);
            this.fillQueue(c);
            this.resetWait(c);
            this.renderBubble(c);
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
            // 待たされすぎ: 吹き出しが赤くゆれて、お客さんもいらいらする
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
            // 待たせすぎ: ミスにして、その注文はあきらめて次の注文へ
            this.playAnim(c, 'gesture-negative', false);
            setTimeout(() => c.state === 'wait' && this.playAnim(c, 'idle', true), 1000);
            this.miss(null, 'おそい!', new THREE.Vector3(c.side * (SEAT_X - 0.4), 1.0, SEAT_Z));
            play('leave', 0.5);
            this.advance(c);
            this.shakeBubble(c);
          }
          break;
        }
      }
    }
  }
}
