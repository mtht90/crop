// 戦闘: キャラの出撃・前進・攻撃・ふっとび・撃破、敵の出現、お金、どうぶつ砲、勝ち負け
import * as THREE from 'three';
import { World } from './world';
import { Fx } from './fx';
import { Actor, EnemyActor, UnitActor } from './actor';
import { audio, type Sfx } from './audio';
import { loadModel, loadUnit } from './assets';
import {
  ENEMY_BY_ID, UNIT_BY_ID, lvMult, walletMax, walletRate, walletUpCost, WALLET_MAX_LV,
  type EnemyDef, type Shot, type Stage, type Trait, type UnitDef, type Ult,
} from './data';
import type { Overlay } from './overlay';

export interface BattleSetup {
  stage: Stage;
  team: (string | null)[];
  level: (id: string) => number;
  evolved: (id: string) => boolean;
  research: (id: string) => number;
  chapter: number;
}
export interface BattleResult { win: boolean; time: number; kills: number; stage: Stage }

type St = 'walk' | 'attack' | 'wait' | 'kb' | 'dead';
interface Ent {
  id: number;
  side: 0 | 1;
  u?: UnitDef;
  e?: EnemyDef;
  name: string;
  hp: number; maxHp: number; atk: number; range: number; rate: number; fore: number; speed: number;
  kb: number; nextKb: number; area: boolean; traits: Trait[]; strong: Trait[]; vsMult: number;
  knock: number; slow: number; crit: number; wave: boolean; shot: Shot; boss: boolean;
  x: number; y: number; z: number; fly: number; radius: number;
  st: St; t: number; hitDone: boolean; animLen: number; variant: number;
  kbDur: number; kbFrom: number; kbTo: number; dying: boolean;
  frozen: number;
  actor: Actor;
  money: number;
  hpBar: number; // 体力バーを出しておく残り時間
  lungeT: number;
  ultN: number; // 攻撃の回数(必殺技の数え)
  ultNow: boolean;
}
interface Proj {
  mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; arc: number;
  src: Ent; targets: (Ent | 'base')[]; color: number; kind: Shot;
}
interface Wave { x: number; dir: number; left: number; src: Ent; hit: Set<number>; t: number; baseHit: boolean }

const STEP = 1 / 60;
const SHOT_COLOR: Record<Shot, number> = { none: 0xffe08a, rock: 0xc9a27a, sting: 0xffe14d, magic: 0xc770ff, fire: 0xff7a2a, ice: 0x9fe8ff, holy: 0xfff2b0, spit: 0x8cff5a, laser: 0xff4a4a, bomb: 0xffa040, dark: 0xb05aff, bolt: 0xbfe0ff, wind: 0x9cff8a, water: 0x5ab8ff };
const ALLY_CAP = 30;
const ENEMY_CAP = 40;

export class Battle {
  readonly world: World;
  readonly fx = new Fx();
  readonly camera: THREE.PerspectiveCamera;
  private ents: Ent[] = [];
  private projs: Proj[] = [];
  private waves: Wave[] = [];
  private nextId = 1;
  time = 0;
  speed = 1;
  paused = false;
  money = 0;
  walletLv = 1;
  cannon = 0; // 0〜1
  cannonTime = 30;
  cannonPower = 0;
  cd: number[] = [];
  readonly slots: (UnitDef | null)[];
  baseHp = [0, 0];
  baseMax = [0, 0];
  readonly xP: number;
  readonly xE: number;
  ended: BattleResult | null = null;
  private endT = 0;
  kills = 0;
  private spawnSt: { next: number; count: number; active: boolean }[] = [];
  private acc = 0;
  private moneyRateK = 1;
  private bossAlive = false;
  // カメラ
  camX = 0;
  camTarget = 0;
  camDist = 16;
  private camDistTarget = 16;
  private lastInput = -99;
  autoCam = true;
  private intro = 2.6;
  onEnd: ((r: BattleResult) => void) | null = null;
  onBoss: ((name: string) => void) | null = null;
  onBanner: ((text: string, cls?: string) => void) | null = null;
  onUlt: ((u: UnitDef, cut: boolean) => void) | null = null;
  private timers: { t: number; fn: () => void }[] = [];
  private slowmo = 0; // 必殺技のときのスロー(実時間の秒)
  private lastCut = -99;
  private loading = new Set<Promise<unknown>>();

  constructor(private renderer: THREE.WebGLRenderer, readonly setup: BattleSetup, private overlay: Overlay) {
    const st = setup.stage;
    this.world = new World(st.env, st.len, { time: st.time, weather: st.weather });
    this.world.scene.add(this.fx.group);
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 900);
    this.xP = st.len / 2;
    this.xE = -st.len / 2;
    this.slots = setup.team.map((id) => (id ? UNIT_BY_ID.get(id) ?? null : null));
    this.cd = this.slots.map(() => 0);
    const R = setup.research;
    this.baseMax = [Math.round(4000 * (1 + 0.15 * R('castle')) * (1 + setup.chapter * 0.6)), st.baseHp];
    this.baseHp = [...this.baseMax];
    this.money = 100 * R('start');
    this.moneyRateK = 1 + 0.08 * R('wallet');
    this.cannonTime = 32 * (1 - 0.06 * R('cannon'));
    this.cannonPower = Math.round(150 * (1 + 0.2 * R('power')) * (1 + setup.chapter * 1.2));
    this.spawnSt = st.spawns.map((s) => ({ next: s.t ?? 0, count: 0, active: s.hp === undefined }));
    // 最初は敵の城からカメラを流す
    this.camX = this.xE + 6;
    this.camTarget = this.xP - 7;
  }

  async load() {
    await this.world.build(this.renderer, this.setup.stage.id);
    // 使うモデルを先に読んでおく(出撃した瞬間に止まらないように)
    const jobs: Promise<unknown>[] = [];
    for (const u of this.slots) if (u) jobs.push(loadUnit(u.file));
    for (const s of this.setup.stage.spawns) { const e = ENEMY_BY_ID.get(s.e); if (e) jobs.push(loadModel(e.file)); }
    await Promise.all(jobs);
    // 最初のフレームで引っかからないように、一度描いてシェーダーを用意する
    this.updateCamera(0);
    this.renderer.compile(this.world.scene, this.camera);
  }

  get wallet() { return { max: walletMax(this.walletLv), lv: this.walletLv, up: this.walletLv < WALLET_MAX_LV ? walletUpCost(this.walletLv) : 0 }; }
  get allies() { return this.ents.filter((e) => e.side === 0 && e.st !== 'dead').length; }

  // ---------- 操作 ----------
  canDeploy(i: number) {
    const u = this.slots[i];
    return !!u && !this.ended && this.cd[i] <= 0 && this.money >= u.cost && this.allies < ALLY_CAP && this.intro <= 0;
  }
  deploy(i: number) {
    const u = this.slots[i];
    if (!u) return false;
    if (!this.canDeploy(i)) { audio.play('error', { vol: 0.5 }); return false; }
    this.money -= u.cost;
    this.cd[i] = u.cd * (1 - 0.04 * this.setup.research('cd'));
    const lv = this.setup.level(u.id);
    const evo = this.setup.evolved(u.id);
    const k = lvMult(lv) * (evo ? 1.25 : 1);
    const ent = this.makeEnt(0, u.name, {
      hp: u.hp * k, atk: u.atk * k, range: u.range, rate: u.rate, fore: u.fore, speed: u.speed, kb: u.kb, area: u.area,
      traits: [], strong: u.strong ?? [], vsMult: u.vsMult ?? 2.5, knock: u.knock ?? 0, slow: u.slow ?? 0, crit: u.crit ?? 0,
      wave: !!u.wave, shot: u.shot, boss: false, fly: 0, radius: 0.32 + u.height * 0.08, money: 0,
    });
    ent.u = u;
    ent.x = this.xP - 1.2;
    const p = UnitActor.create(u, evo).then((a) => this.attach(ent, a));
    this.track(p);
    audio.play('pop', { vol: 0.8 });
    this.fx.dust(ent.x, ent.z, 8, 0xffffff, 0.8);
    this.fx.burst(ent.x, 1, ent.z, u.tint ?? 0xffe08a, 14, 3, 0.18, 0.5);
    return true;
  }
  upgradeWallet() {
    const w = this.wallet;
    if (!w.up || this.money < w.up || this.ended) { audio.play('error', { vol: 0.5 }); return false; }
    this.money -= w.up;
    this.walletLv++;
    audio.play('levelup', { vol: 0.7 });
    this.overlay.popupScreen('おさいふ Lv.' + this.walletLv + '!', 'wallet');
    return true;
  }
  fireCannon() {
    if (this.cannon < 1 || this.ended || this.intro > 0) { audio.play('error', { vol: 0.5 }); return false; }
    this.cannon = 0;
    const x0 = this.xP - 0.5;
    const x1 = x0 - 17;
    this.fx.cannon(x0, x1);
    audio.play('cannon', { vol: 1, jitter: 0 });
    this.world.ally.shake = 0.6;
    // ビームが伸びるのに合わせて当てる
    setTimeout(() => {
      if (!this.ents) return;
      for (const e of this.ents) {
        if (e.side !== 1 || e.st === 'dead') continue;
        if (e.x < x1 - 0.5 || e.x > x0 + 1) continue;
        this.damage(null, e, this.cannonPower, { color: 0x8fd0ff, cannon: true });
      }
    }, 220);
    return true;
  }
  // カメラ操作(ドラッグ・ホイール)
  pan(dxPixels: number, viewW: number) {
    const w = this.viewHalfWidth() * 2;
    this.camTarget -= (dxPixels / viewW) * w;
    this.camX = this.camTarget = this.clampCam(this.camTarget);
    this.lastInput = this.time;
  }
  zoom(k: number) {
    this.camDistTarget = THREE.MathUtils.clamp(this.camDistTarget * k, 11, this.maxDist());
    this.lastInput = this.time;
  }
  // いちばん引いたとき: 両方の城がまるごと入る距離
  maxDist() {
    const need = (this.xP - this.xE + 14) / 2;
    return Math.max(34, need / (Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect));
  }
  setDist(d: number) { this.camDistTarget = THREE.MathUtils.clamp(d, 11, this.maxDist()); this.lastInput = this.time; }
  get zoomLevel() { return (this.camDistTarget - 11) / (this.maxDist() - 11); }
  jumpTo(x: number) { this.camTarget = this.clampCam(x); this.lastInput = this.time; }
  private viewHalfWidth() { return this.camDist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect; }
  private clampCam(x: number) {
    const hw = this.viewHalfWidth() * 0.82;
    const lo = this.xE - 5 + hw, hi = this.xP + 6 - hw;
    return lo > hi ? (lo + hi) / 2 : THREE.MathUtils.clamp(x, lo, hi);
  }

  // ---------- しくみ ----------
  private makeEnt(side: 0 | 1, name: string, p: Omit<Ent, 'id' | 'side' | 'name' | 'maxHp' | 'nextKb' | 'x' | 'y' | 'z' | 'st' | 't' | 'hitDone' | 'animLen' | 'variant' | 'kbDur' | 'kbFrom' | 'kbTo' | 'dying' | 'frozen' | 'actor' | 'hpBar' | 'lungeT' | 'ultN' | 'ultNow'>): Ent {
    const e: Ent = {
      ...p, id: this.nextId++, side, name, maxHp: p.hp,
      nextKb: p.kb > 1 ? (p.hp * (p.kb - 1)) / p.kb : -Infinity,
      x: 0, y: 0, z: (Math.random() - 0.5) * 1.7 + (side === 0 ? 0.15 : -0.1), st: 'walk', t: 0, hitDone: false, animLen: 0, variant: 0,
      kbDur: 0, kbFrom: 0, kbTo: 0, dying: false, frozen: 0, actor: null as unknown as Actor, hpBar: 0, lungeT: -1, ultN: 0, ultNow: false,
    };
    this.ents.push(e);
    return e;
  }
  private attach(e: Ent, a: Actor) {
    if (!this.ents.includes(e)) { a.dispose(); return; }
    e.actor = a;
    a.root.position.set(e.x, e.y + e.fly, e.z);
    this.world.scene.add(a.root);
    if (e.st === 'walk') a.play('walk');
  }
  private track(p: Promise<unknown>) {
    this.loading.add(p);
    void p.finally(() => this.loading.delete(p));
  }
  private spawnEnemy(id: string, mag: number, boss: boolean) {
    const d = ENEMY_BY_ID.get(id);
    if (!d) return;
    const k = mag / 100;
    const ch = this.setup.chapter;
    const e = this.makeEnt(1, d.name, {
      hp: d.hp * k, atk: d.atk * k, range: d.range, rate: d.rate, fore: d.fore, speed: d.speed, kb: d.kb, area: d.area,
      traits: d.traits, strong: [], vsMult: 1, knock: 0, slow: 0, crit: 0, wave: false, shot: d.shot ?? 'none', boss: !!d.boss,
      fly: d.fly ?? 0, radius: 0.25 + d.height * 0.16, money: Math.round(d.money * (1 + ch * 0.25)),
    });
    e.e = d;
    e.x = this.xE + 1.5;
    if (boss || d.boss) {
      e.z = -0.3;
      e.boss = true;
      this.bossAlive = true;
      this.bossShock(d.name);
    }
    const p = EnemyActor.create(d, mag).then((a) => this.attach(e, a));
    this.track(p);
    this.fx.dust(e.x, e.z, 6, 0x9b7bb8, 0.9);
  }
  // ボス登場: 味方を全員ふっとばす
  private bossShock(name: string) {
    audio.play('roar', { vol: 1, jitter: 0 });
    audio.play('boom', { vol: 0.6 });
    this.fx.shake = 0.9;
    this.world.enemy.shake = 1;
    this.fx.ring(this.xE + 2, 0, 18, 0xc070ff, 1.0);
    this.onBoss?.(name);
    for (const e of this.ents) if (e.side === 0 && e.st !== 'dead') this.knockback(e, 3.5);
  }

  private dist(a: Ent, b: Ent) {
    return a.side === 0 ? a.x - a.radius - (b.x + b.radius) : b.x - b.radius - (a.x + a.radius);
  }
  private baseDist(a: Ent) {
    return a.side === 0 ? a.x - a.radius - (this.xE + 1.6) : this.xP - 1.6 - (a.x + a.radius);
  }
  // 射程の中の相手(近い順)と、城に届くか
  private targets(a: Ent, reach: number) {
    const list: { e: Ent; d: number }[] = [];
    for (const b of this.ents) {
      if (b.side === a.side || b.st === 'dead' || !b.actor) continue;
      const d = this.dist(a, b);
      if (d >= -1.8 && d <= reach) list.push({ e: b, d });
    }
    list.sort((p, q) => p.d - q.d);
    return { list, base: this.baseDist(a) <= reach };
  }

  update(realDt: number) {
    const dt = Math.min(0.1, realDt);
    let sm = 1;
    if (this.slowmo > 0 && !this.paused) { this.slowmo -= dt; sm = 0.18; }
    if (!this.paused) {
      this.acc += dt * this.speed * sm;
      let n = 0;
      while (this.acc >= STEP && n < 8) { this.step(STEP); this.acc -= STEP; n++; }
      if (n === 8) this.acc = 0;
    }
    const vdt = this.paused ? 0 : dt * this.speed * sm;
    for (const e of this.ents) if (e.actor) e.actor.update(vdt);
    this.fx.update(vdt);
    this.world.update(vdt, this.camX);
    this.updateCamera(dt);
    this.syncVisuals();
  }

  private later(sec: number, fn: () => void) { this.timers.push({ t: this.time + sec, fn }); }
  private step(dt: number) {
    this.time += dt;
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.t <= this.time);
      if (due.length) { this.timers = this.timers.filter((t) => t.t > this.time); for (const d of due) d.fn(); }
    }
    if (this.intro > 0) {
      this.intro -= dt;
      if (this.intro <= 0) { this.onBanner?.('バトル開始!', 'start'); audio.play('gong', { vol: 0.8, jitter: 0 }); }
    }
    if (!this.ended) {
      // お金・どうぶつ砲
      this.money = Math.min(this.wallet.max, this.money + walletRate(this.walletLv) * this.moneyRateK * dt);
      if (this.cannon < 1) {
        this.cannon = Math.min(1, this.cannon + dt / this.cannonTime);
        if (this.cannon >= 1) audio.play('powerup', { vol: 0.6 });
      }
      for (let i = 0; i < this.cd.length; i++) this.cd[i] = Math.max(0, this.cd[i] - dt);
      this.spawner();
    }
    for (const e of [...this.ents]) this.stepEnt(e, dt);
    this.stepProjs(dt);
    this.stepWaves(dt);
    // 勝ち負け
    if (this.ended) {
      this.endT += dt;
      if (this.endT > 3.2 && this.onEnd) { const f = this.onEnd; this.onEnd = null; f(this.ended); }
    }
  }

  private spawner() {
    const st = this.setup.stage;
    const ehp = (this.baseHp[1] / this.baseMax[1]) * 100;
    const enemies = this.ents.filter((e) => e.side === 1 && e.st !== 'dead').length;
    st.spawns.forEach((s, i) => {
      const S = this.spawnSt[i];
      if (!S.active) {
        if (s.hp !== undefined && ehp <= s.hp) { S.active = true; S.next = this.time; }
        else return;
      }
      if (this.time < S.next || (s.n && S.count >= s.n)) return;
      if (enemies >= ENEMY_CAP && !s.boss) { S.next = this.time + 1; return; }
      this.spawnEnemy(s.e, s.mag ?? 100, !!s.boss);
      S.count++;
      S.next = s.every ? this.time + s.every[0] + Math.random() * (s.every[1] - s.every[0]) : Infinity;
    });
  }

  private stepEnt(e: Ent, dt: number) {
    if (!e.actor) return; // 読み込み中
    const dir = e.side === 0 ? -1 : 1;
    if (e.frozen > 0) {
      e.frozen -= dt;
      e.actor.setFrozen(e.frozen > 0);
      if (e.frozen > 0 && e.st !== 'kb' && e.st !== 'dead') return;
    }
    if (this.ended && e.st !== 'dead' && e.st !== 'kb') {
      // 決着後: 勝った側は喜び、負けた側は止まる
      if (e.st !== 'wait') { e.st = 'wait'; e.actor.play((this.ended.win ? e.side === 0 : e.side === 1) ? 'win' : 'lose'); }
      return;
    }
    e.t += dt;
    switch (e.st) {
      case 'walk': {
        const { list, base } = this.targets(e, e.range);
        if (list.length || base) { this.startAttack(e); break; }
        e.x += dir * e.speed * dt;
        // 城を越えない
        e.x = e.side === 0 ? Math.max(e.x, this.xE + 1.6 + e.radius) : Math.min(e.x, this.xP - 1.6 - e.radius);
        break;
      }
      case 'attack': {
        if (e.lungeT >= 0 && e.actor instanceof EnemyActor) e.actor.lunge(Math.min(1, e.t / Math.max(0.2, e.animLen)));
        if (!e.hitDone && e.t >= e.fore) { e.hitDone = true; this.resolveHit(e); }
        if (e.t >= Math.max(e.animLen, e.fore + 0.1)) {
          e.st = 'wait';
          if (e.actor instanceof EnemyActor) e.actor.lunge(0);
          e.actor.play('idle');
        }
        break;
      }
      case 'wait': {
        if (e.t >= e.rate) {
          const { list, base } = this.targets(e, e.range);
          if (list.length || base) this.startAttack(e);
          else { e.st = 'walk'; e.t = 0; e.actor.play('walk'); }
        }
        break;
      }
      case 'kb': {
        const k = Math.min(1, e.t / e.kbDur);
        const ease = 1 - (1 - k) * (1 - k);
        e.x = e.kbFrom + (e.kbTo - e.kbFrom) * ease;
        e.y = Math.sin(k * Math.PI) * (e.boss ? 0.4 : 1.0);
        e.actor.body.rotation.z = (e.side === 0 ? -1 : 1) * Math.sin(k * Math.PI) * 0.35;
        if (k >= 1) {
          e.y = 0;
          e.actor.body.rotation.z = 0;
          this.fx.dust(e.x, e.z, 5, this.setup.stage.env === 'snow' ? 0xffffff : 0xd8c8a8, 0.7);
          if (e.dying) { this.die(e); break; }
          e.st = 'walk';
          e.t = 0;
          e.actor.play('walk');
        }
        break;
      }
      case 'dead': {
        // 倒れて、少し待ってから消える
        if (e.t > 0.9) e.actor.setOpacity(Math.max(0, 1 - (e.t - 0.9) / 0.4));
        if (e.t > 1.3) {
          this.fx.poof(e.x, 0.5, e.z, Math.max(0.8, e.actor.height * 0.6), e.side === 0 ? 0xffffff : 0xd9c8ff);
          e.actor.dispose();
          this.ents.splice(this.ents.indexOf(e), 1);
        }
        break;
      }
    }
  }

  private startAttack(e: Ent) {
    e.st = 'attack';
    e.t = 0;
    e.hitDone = false;
    const ult = e.u?.ult;
    e.ultN++;
    e.ultNow = !!ult && e.ultN >= 2 && (e.ultN - 2) % ult.every === 0; // 2回目の攻撃で初発動、そのあとは every 回ごと
    if (e.ultNow) {
      // ため: 光が集まる
      const c = ult!.color;
      this.fx.flash(e.x, e.actor.height * 0.6, e.z, 2.5, c, 0.5);
      this.fx.ring(e.x, e.z, 3, c, 0.5);
      this.onUlt?.(e.u!, this.time - this.lastCut > 2.5);
      if (this.time - this.lastCut > 2.5) { this.lastCut = this.time; this.slowmo = 0.55; }
      audio.play('powerup', { vol: 0.8, rate: 1.3 });
    }
    // 当たる瞬間(fore)に、モーションの「振り下ろし」が来るように速さを合わせる
    const len = e.actor.play('attack', { dur: Math.max(e.fore + 0.25, Math.min(e.rate * 0.9, e.fore * 2.2)), variant: e.variant++ });
    e.animLen = len;
    e.lungeT = e.e && !e.e.clips.attack ? 0 : -1;
  }

  private resolveHit(a: Ent) {
    if (a.ultNow && a.u?.ult) { a.ultNow = false; this.doUlt(a, a.u.ult); return; }
    const reach = a.range + 0.5;
    const { list, base } = this.targets(a, reach);
    const tg: (Ent | 'base')[] = [];
    if (a.area) {
      for (const t of list) tg.push(t.e);
      if (base) tg.push('base');
    } else if (list.length) tg.push(list[0].e);
    else if (base) tg.push('base');
    if (!tg.length) return;
    const dir = a.side === 0 ? -1 : 1;
    const hand = new THREE.Vector3(a.x + dir * 0.35, 0.9 * a.actor.height + a.fly, a.z);
    const first = tg[0];
    const tpos = first === 'base' ? new THREE.Vector3(a.side === 0 ? this.xE : this.xP, 2.2, 0) : new THREE.Vector3(first.x, first.actor.height * 0.55 + first.y + first.fly, first.z);
    const shot = a.shot;
    if (shot === 'bolt') {
      audio.play('magic2', { vol: 0.55, rate: 1.4 });
      for (const t of tg) this.fx.bolt(t === 'base' ? (a.side === 0 ? this.xE + 1 : this.xP - 1) : t.x, t === 'base' ? 0.5 : t.z, SHOT_COLOR.bolt, 12, 0.07);
      for (const t of tg) this.applyHit(a, t);
      return;
    }
    if (shot === 'rock' || shot === 'sting' || shot === 'magic' || shot === 'spit' || shot === 'laser' || shot === 'bomb' || shot === 'dark' || shot === 'wind' || shot === 'water') {
      const mesh = this.projMesh(shot);
      mesh.position.copy(hand);
      this.world.scene.add(mesh);
      const d = hand.distanceTo(tpos);
      this.projs.push({ mesh, from: hand, to: tpos, t: 0, dur: Math.max(0.1, d / (shot === 'magic' || shot === 'dark' ? 18 : shot === 'laser' ? 45 : 24)), arc: shot === 'rock' || shot === 'bomb' ? 1.4 : shot === 'spit' ? 0.8 : shot === 'laser' ? 0 : 0.2, src: a, targets: tg, color: SHOT_COLOR[shot], kind: shot });
      audio.play(shot === 'magic' || shot === 'dark' ? 'magic1' : shot === 'rock' || shot === 'bomb' ? 'blade' : 'magic2', { vol: 0.5, rate: shot === 'laser' ? 1.6 : 1 });
      return;
    }
    if (shot === 'fire' || shot === 'ice') {
      this.fx.breath(hand.x, hand.y, hand.z, dir, Math.min(a.range, 5), SHOT_COLOR[shot]);
      audio.play(shot === 'fire' ? 'fire' : 'magic2', { vol: 0.6 });
    }
    if (shot === 'holy') {
      audio.play('magic1', { vol: 0.8, rate: 0.7 });
      for (const t of tg) {
        const x = t === 'base' ? (a.side === 0 ? this.xE + 1 : this.xP - 1) : t.x;
        this.fx.pillar(x, t === 'base' ? 0 : t.z, 6);
      }
    }
    if (a.wave) this.waves.push({ x: a.x + dir * 0.5, dir, left: 9, src: a, hit: new Set(), t: 0, baseHit: false });
    for (const t of tg) this.applyHit(a, t);
  }


  // ---------- 必殺技 ----------
  private foesIn(a: Ent, x0: number, x1: number) {
    const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
    return this.ents.filter((b) => b.side !== a.side && b.st !== 'dead' && b.actor && !(b.st === 'kb' && b.dying) && b.x + b.radius >= lo && b.x - b.radius <= hi);
  }
  private ultHit(a: Ent, list: Ent[], mul: number, o: { knock?: number; freeze?: number } = {}) {
    for (const t of list) {
      if (t.st === 'dead') continue;
      this.applyHit(a, t, mul);
      if ((t.st as St) === 'dead' || t.dying) continue;
      if (o.freeze && t.st !== 'kb') { t.frozen = t.boss ? o.freeze * 0.4 : o.freeze; this.fx.burst(t.x, 1, t.z, 0xbff3ff, 10, 3, 0.25, 0.5); }
      if (o.knock && !t.boss && t.st !== 'kb') this.knockback(t, o.knock);
    }
  }
  private doUlt(a: Ent, U: Ult) {
    const dir = a.side === 0 ? -1 : 1;
    const x0 = a.x, x1 = Math.max(this.xE + 1, a.x + dir * U.reach);
    const z = a.z, c = U.color, M = U.mul;
    const all = () => this.foesIn(a, x0 + dir * -1, x1);
    const baseIn = this.baseDist(a) <= U.reach;
    const hitBase = (k: number) => { if (baseIn) this.applyHit(a, 'base', k); };
    const near = (x: number, r: number) => this.foesIn(a, x - r, x + r);
    const hy = a.actor.height * 0.6;
    audio.play('boom', { vol: 0.7 });
    switch (U.kind) {
      case 'meteor': {
        const n = 7;
        for (let i = 0; i < n; i++) {
          const x = x0 + dir * (1.5 + (U.reach - 1.5) * ((i + Math.random() * 0.6) / n));
          this.later(0.08 * i, () => this.fx.meteor(x, (Math.random() - 0.5) * 1.6, c, 0.55, () => {
            this.ultHit(a, near(x, 2.2), M * 0.4, { knock: i === n - 1 ? 2.5 : 0 });
            audio.play('boom_s', { vol: 0.5 });
          }));
        }
        this.later(0.9, () => hitBase(M * 0.6));
        break;
      }
      case 'thunder': {
        const n = 8;
        for (let i = 0; i < n; i++) this.later(0.07 * i, () => {
          const foes = all();
          const t = foes.length ? foes[Math.floor(Math.random() * foes.length)] : null;
          const x = t ? t.x : x0 + dir * Math.random() * U.reach;
          this.fx.bolt(x, t ? t.z : (Math.random() - 0.5), c, 16, 0.16);
          this.ultHit(a, near(x, 1.6), M * 0.35);
          audio.play('magic2', { vol: 0.5, rate: 0.6 + Math.random() * 0.3 });
        });
        this.later(0.6, () => hitBase(M * 0.5));
        this.fx.shake = Math.max(this.fx.shake, 0.6);
        break;
      }
      case 'slash': {
        this.fx.slashArc(x0 + dir * 1.2, hy + 0.3, z, dir, 2.6, c, 0.25);
        this.later(0.08, () => this.fx.slashArc(x0 + dir * 1.2, hy + 0.3, z, dir, 2.4, 0xffffff, -0.35));
        this.later(0.12, () => { this.ultHit(a, all(), M, { knock: 3 }); hitBase(M * 0.6); audio.play('slash1', { vol: 0.9, rate: 0.7 }); });
        this.fx.shake = Math.max(this.fx.shake, 0.5);
        break;
      }
      case 'barrage': {
        const n = 14;
        for (let i = 0; i < n; i++) this.later(0.045 * i, () => {
          const foes = this.foesIn(a, x0, x0 + dir * U.reach);
          const x = x0 + dir * (0.8 + Math.random() * 1.6);
          this.fx.hit(x, 0.6 + Math.random() * hy * 1.4, z + 0.4, i % 2 ? c : 0xffffff, 1.3);
          this.ultHit(a, foes, M / n, { knock: i === n - 1 ? 3.2 : 0 });
          audio.play((['hit1', 'hit2', 'hit3', 'hit4'] as const)[i % 4], { vol: 0.35 });
        });
        this.later(0.6, () => { this.fx.ring(x0 + dir * 2, z, 5, c, 0.4); hitBase(M * 0.5); });
        break;
      }
      case 'tornado': {
        this.fx.tornado(x0 + dir, z, dir, U.reach, c, 1.4);
        const hits = new Map<number, number>();
        for (let i = 1; i <= 7; i++) this.later(0.2 * i, () => {
          const x = x0 + dir + dir * U.reach * (0.2 * i / 1.4);
          const list = near(x, 1.8).filter((t) => (hits.get(t.id) ?? 0) < 4);
          for (const t of list) hits.set(t.id, (hits.get(t.id) ?? 0) + 1);
          this.ultHit(a, list, M * 0.3, { knock: i === 7 ? 3 : 0 });
        });
        this.later(1.3, () => hitBase(M * 0.6));
        break;
      }
      case 'beam': {
        this.fx.bigBeam(x0 + dir * 0.4, x1 - dir, hy, z + 0.3, c, 1.2, 1.1);
        audio.play('cannon', { vol: 0.8, rate: 1.2 });
        this.later(0.15, () => { this.ultHit(a, all(), M * 0.6); hitBase(M * 0.6); });
        this.later(0.55, () => this.ultHit(a, all(), M * 0.4, { knock: 2.5 }));
        break;
      }
      case 'nova': {
        const mx = x0 + dir * U.reach * 0.5;
        this.fx.pillar(mx, z, 10, c);
        this.later(0.2, () => { this.fx.nova(mx, 1.5, z, c, U.reach * 0.45); this.ultHit(a, all(), M, { knock: 2.6 }); hitBase(M * 0.6); audio.play('magic1', { vol: 1, rate: 0.6 }); });
        break;
      }
      case 'quake': {
        this.fx.quake(x0 + dir, x1, z, c);
        this.later(0.15, () => { this.ultHit(a, all().filter((t) => !t.fly), M * 1.1, { knock: 3.5 }); this.ultHit(a, all().filter((t) => t.fly), M * 0.4); hitBase(M * 0.6); });
        this.world.enemy.shake = 1;
        break;
      }
      case 'blizzard': {
        this.fx.iceSpikes(x0 + dir, x1, z, c);
        this.later(0.2, () => { this.ultHit(a, all(), M, { freeze: 3.5 }); hitBase(M * 0.5); audio.play('magic2', { vol: 0.9, rate: 0.5 }); });
        break;
      }
      case 'inferno': {
        this.fx.breath(x0 + dir * 0.4, hy, z, dir, 6, c);
        const n = 6;
        for (let i = 0; i < n; i++) {
          const x = x0 + dir * (1.2 + (U.reach - 1.2) * (i / (n - 1)));
          this.later(0.1 * i, () => { this.fx.firePillar(x, z, c, 8); this.ultHit(a, near(x, 1.8), M * 0.4); audio.play('fire', { vol: 0.5 }); });
        }
        this.later(0.7, () => hitBase(M * 0.6));
        break;
      }
      case 'dark': {
        const mx = x0 + dir * U.reach * 0.55;
        this.fx.darkVortex(mx, 2.2, z, c, U.reach * 0.4);
        this.fx.slashArc(x0 + dir * 1.5, hy + 0.4, z, dir, 2.2, c, 0.6);
        this.later(0.15, () => this.ultHit(a, all(), M * 0.3));
        this.later(1.0, () => { this.ultHit(a, all(), M * 0.7, { knock: 3 }); hitBase(M * 0.6); audio.play('boom', { vol: 0.8 }); });
        break;
      }
      case 'tsunami': {
        this.fx.tsunami(x0 + dir, z, dir, U.reach, c);
        const hit = new Set<number>();
        for (let i = 1; i <= 7; i++) this.later(0.2 * i, () => {
          const x = x0 + dir + dir * U.reach * (0.2 * i / 1.4);
          const list = near(x, 2).filter((t) => !hit.has(t.id));
          for (const t of list) hit.add(t.id);
          this.ultHit(a, list, M, { knock: 3.5 });
        });
        this.later(1.3, () => hitBase(M * 0.6));
        break;
      }
    }
  }

  private projMesh(kind: Shot) {
    const c = SHOT_COLOR[kind];
    if (kind === 'laser') {
      const g = new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6);
      g.rotateZ(Math.PI / 2);
      return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffd0d0 }));
    }
    if (kind === 'bomb') return new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.4, emissive: 0xff5a1a, emissiveIntensity: 0.4 }));
    if (kind === 'rock') return new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: 0x9a8270, roughness: 0.9 }));
    if (kind === 'sting') {
      const g = new THREE.ConeGeometry(0.06, 0.4, 6);
      g.rotateZ(Math.PI / 2);
      return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c }));
    }
    return new THREE.Mesh(new THREE.SphereGeometry(kind === 'magic' || kind === 'dark' || kind === 'water' ? 0.24 : kind === 'wind' ? 0.3 : 0.16, 12, 8), new THREE.MeshBasicMaterial({ color: c, transparent: kind === 'wind', opacity: 0.6 }));
  }

  private stepProjs(dt: number) {
    let w = 0;
    for (const p of this.projs) {
      p.t += dt;
      const k = Math.min(1, p.t / p.dur);
      p.mesh.position.lerpVectors(p.from, p.to, k);
      p.mesh.position.y += Math.sin(k * Math.PI) * p.arc;
      if (p.kind !== 'laser') p.mesh.rotation.z += dt * 12;
      if (p.kind === 'sting') p.mesh.rotation.set(0, 0, p.to.x < p.from.x ? 0 : Math.PI);
      if (p.kind !== 'rock') this.fx.trail(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, p.color, p.kind === 'magic' || p.kind === 'dark' || p.kind === 'wind' ? 0.45 : 0.22);
      if (k >= 1) {
        this.world.scene.remove(p.mesh);
        (p.mesh as THREE.Mesh).geometry.dispose();
        if (p.kind === 'magic' || p.kind === 'dark' || p.kind === 'water') { this.fx.burst(p.to.x, p.to.y, p.to.z, p.color, 26, 5, 0.35, 0.5); this.fx.ring(p.to.x, p.to.z, 4, p.color); }
        if (p.kind === 'bomb') { this.fx.explosion(p.to.x, p.to.z, 0xffa040, 1.1); audio.play('boom_s', { vol: 0.45 }); }
        if (p.kind === 'wind') { this.fx.burst(p.to.x, p.to.y, p.to.z, p.color, 20, 6, 0.3, 0.4); this.fx.ring(p.to.x, p.to.z, 3, p.color); }
        for (const t of p.targets) if (t === 'base' || t.st !== 'dead') this.applyHit(p.src, t);
        continue;
      }
      this.projs[w++] = p;
    }
    this.projs.length = w;
  }

  private stepWaves(dt: number) {
    let w = 0;
    for (const v of this.waves) {
      const mv = 10 * dt;
      v.x += v.dir * mv;
      v.left -= mv;
      v.t += dt;
      if (Math.random() < 0.7) {
        this.fx.burst(v.x, 0.3, (Math.random() - 0.5) * 1.6, 0x6fd3ff, 3, 2.5, 0.3, 0.45, 6);
        this.fx.trail(v.x, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 1.5, 0xbff0ff, 0.5, 0.35);
      }
      if (v.t > 0.08) { v.t = 0; this.fx.ring(v.x, 0, 2.4, 0x6fd3ff, 0.35); }
      for (const b of this.ents) {
        if (b.side === v.src.side || b.st === 'dead' || !b.actor || v.hit.has(b.id)) continue;
        if (Math.abs(b.x - v.x) < 0.6 + b.radius) { v.hit.add(b.id); this.applyHit(v.src, b, 0.8); }
      }
      const bx = v.src.side === 0 ? this.xE + 1.6 : this.xP - 1.6;
      if (!v.baseHit && (v.src.side === 0 ? v.x <= bx : v.x >= bx)) { v.baseHit = true; this.applyHit(v.src, 'base', 0.8); v.left = 0; }
      if (v.left > 0) this.waves[w++] = v;
    }
    this.waves.length = w;
  }

  private applyHit(a: Ent, t: Ent | 'base', mul = 1) {
    let dmg = a.atk * mul;
    let crit = false;
    if (a.crit && Math.random() < a.crit) { dmg *= 2; crit = true; }
    if (t === 'base') {
      this.hitBase(a.side === 0 ? 1 : 0, dmg, a);
      return;
    }
    let strong = false;
    if (a.strong.length && t.traits.some((x) => a.strong.includes(x))) { dmg *= a.vsMult; strong = true; }
    // 味方がめっぽう強い相手からの攻撃は半分
    if (t.strong.length && a.traits.some((x) => t.strong.includes(x))) dmg *= 0.5;
    this.damage(a, t, dmg, { crit, strong, color: SHOT_COLOR[a.shot] });
  }

  private damage(a: Ent | null, t: Ent, dmg: number, o: { crit?: boolean; strong?: boolean; color?: number; cannon?: boolean } = {}) {
    if (t.st === 'dead' || (t.st === 'kb' && t.dying)) return;
    dmg = Math.round(dmg);
    t.hp -= dmg;
    t.hpBar = 2.5;
    const hy = t.actor.height * 0.6 + t.y + t.fly;
    this.fx.hit(t.x + (t.side === 0 ? 0.2 : -0.2), hy, t.z + 0.3, o.crit ? 0xff5a5a : o.color ?? 0xffe08a, o.crit || o.cannon ? 1.8 : 1);
    t.actor.flash(o.crit ? 0xffb0b0 : 0xffffff);
    this.overlay.damage(t.x, hy + 0.4, t.z, dmg, o.crit ? 'crit' : o.strong ? 'strong' : t.side === 0 ? 'ally' : '');
    if (a) this.hitSound(a);
    if (o.crit) { this.overlay.popup(t.x, hy + 1.1, t.z, '会心!', 'crit'); this.fx.shake = Math.max(this.fx.shake, 0.25); }
    if (t.hp <= 0) {
      t.hp = 0;
      t.dying = true;
      this.knockback(t, t.boss ? 1.5 : 3.2);
      return;
    }
    if (t.hp <= t.nextKb) {
      // ふっとびの線を越えた
      const k = t.kb;
      const i = Math.floor(((t.maxHp - t.hp) / t.maxHp) * k);
      t.nextKb = (t.maxHp * (k - i - 1)) / k;
      if (t.nextKb <= 0) t.nextKb = -Infinity;
      this.knockback(t, t.boss ? 1.4 : 2.8);
      return;
    }
    if (a && a.knock && !t.boss && Math.random() < a.knock) { this.knockback(t, 2.6); this.overlay.popup(t.x, hy + 1, t.z, 'ふっとばし!', 'knock'); return; }
    if (o.cannon && !t.boss) { this.knockback(t, 3); return; }
    if (a && a.slow && Math.random() < a.slow) {
      t.frozen = t.boss ? 1 : 2.2;
      this.overlay.popup(t.x, hy + 1, t.z, 'カチコチ!', 'freeze');
      this.fx.burst(t.x, hy, t.z, 0xbff3ff, 14, 3, 0.25, 0.6);
    }
  }

  private knockback(e: Ent, dist: number) {
    if (e.st === 'dead') return;
    const back = e.side === 0 ? 1 : -1;
    e.st = 'kb';
    e.t = 0;
    e.kbDur = e.boss ? 0.45 : 0.6;
    e.kbFrom = e.x;
    e.kbTo = e.side === 0 ? Math.min(this.xP - 1.2, e.x + back * dist) : Math.max(this.xE + 1.2, e.x + back * dist);
    e.frozen = 0;
    e.actor?.setFrozen(false);
    if (e.actor instanceof EnemyActor) e.actor.lunge(0);
    e.actor?.play(e.dying ? 'death' : 'kb', { dur: e.dying ? 1.0 : e.kbDur + 0.1 });
    if (!e.dying) audio.play('boing', { vol: 0.35 });
  }

  private die(e: Ent) {
    e.st = 'dead';
    e.t = 0;
    if (e.side === 1) {
      this.kills++;
      this.money = Math.min(this.wallet.max, this.money + e.money);
      this.overlay.popup(e.x, e.actor.height + 0.6, e.z, `+${e.money}`, 'money');
      audio.play(e.e?.id === 'slime' ? 'slime' : Math.random() < 0.5 ? 'mdie' : 'mdie2', { vol: 0.6 });
      audio.play('coin', { vol: 0.35 });
      if (e.boss) {
        this.bossAlive = this.ents.some((x) => x !== e && x.boss && x.st !== 'dead');
        this.fx.shake = 0.8;
        audio.play('boom', { vol: 0.9 });
        this.fx.burst(e.x, 2, e.z, 0xffe08a, 60, 8, 0.4, 0.9);
      }
    } else {
      audio.play('pop2', { vol: 0.5 });
    }
    // 少し跳ねて倒れる
    e.actor.play('death', { dur: 0.9 });
  }

  private hitBase(side: 0 | 1, dmg: number, a: Ent) {
    if (this.ended) return;
    dmg = Math.round(dmg);
    this.baseHp[side] = Math.max(0, this.baseHp[side] - dmg);
    const b = side === 0 ? this.world.ally : this.world.enemy;
    b.shake = Math.min(1, b.shake + 0.4);
    const x = side === 0 ? this.xP - 1.5 : this.xE + 1.5;
    this.fx.hit(x, 2 + Math.random() * 3, 0.6, 0xffc070, 1.2);
    this.fx.burst(x, 1.5, 0.4, 0xb59a82, 6, 4, 0.18, 0.6, 9);
    this.overlay.damage(x, 4.5, 0.5, dmg, 'base');
    this.hitSound(a);
    audio.play('basehit', { vol: 0.35 });
    if (this.baseHp[side] <= 0) this.finish(side === 1);
  }

  private hitSound(a: Ent) {
    let s: Sfx;
    if (a.u) {
      const clip = a.u.attack[0];
      s = clip.startsWith('sl') || clip.startsWith('sword') || clip === 'heavyCombo' ? (Math.random() < 0.5 ? 'slash1' : 'slash2')
        : a.shot === 'magic' || a.shot === 'holy' ? 'magic1' : a.shot === 'fire' ? 'fire' : (['hit1', 'hit2', 'hit3', 'hit4'] as const)[Math.floor(Math.random() * 4)];
    } else s = (['hit1', 'hit2', 'hit3', 'hit4'] as const)[Math.floor(Math.random() * 4)];
    audio.play(s, { vol: 0.45 });
  }

  private finish(win: boolean) {
    this.ended = { win, time: this.time, kills: this.kills, stage: this.setup.stage };
    this.endT = 0;
    const b = win ? this.world.enemy : this.world.ally;
    const x = win ? this.xE : this.xP;
    this.camTarget = this.clampCam(x + (win ? 4 : -4));
    this.lastInput = this.time + 10;
    audio.play('boom', { vol: 1, jitter: 0 });
    this.fx.shake = 1.2;
    // 城がくずれる
    let n = 0;
    const iv = setInterval(() => {
      n++;
      b.fallen = Math.min(1, n / 26);
      this.fx.poof(x + (Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 3, 2.2, 0xcfc0b0);
      if (n % 5 === 0) audio.play('boom_s', { vol: 0.5 });
      if (n >= 26) clearInterval(iv);
    }, 60);
    if (win) {
      // 敵は全員消える
      for (const e of this.ents) if (e.side === 1 && e.st !== 'dead') { e.hp = 0; e.dying = true; this.knockback(e, 3); }
    }
    void audio.bgm(null, 0.4);
    setTimeout(() => audio.play(win ? 'jingle_win' : 'jingle_lose', { vol: 0.9, jitter: 0 }), 500);
    this.onBanner?.(win ? '勝利!' : '敗北…', win ? 'win' : 'lose');
  }

  // ---------- 見た目 ----------
  private syncVisuals() {
    for (const e of this.ents) {
      if (!e.actor) continue;
      const bob = e.fly ? Math.sin(this.time * 3 + e.id) * 0.12 : 0;
      e.actor.root.position.set(e.x, e.y + e.fly + bob, e.z);
      if (e.hpBar > 0 && !this.paused) e.hpBar -= 1 / 60;
    }
    // 体力バーなど
    this.overlay.begin(this.camera);
    for (const e of this.ents) {
      if (!e.actor || e.st === 'dead') continue;
      if (e.boss || e.hpBar > 0) this.overlay.hpBar(e.id, e.x, e.actor.height + e.y + e.fly + 0.35, e.z, e.hp / e.maxHp, e.side, e.boss);
    }
    this.overlay.baseLabel(0, this.xP, 7.2, 0, this.baseHp[0], this.baseMax[0]);
    this.overlay.baseLabel(1, this.xE, 7.6, 0, this.baseHp[1], this.baseMax[1]);
    this.overlay.end();
  }

  private updateCamera(dt: number) {
    const cam = this.camera;
    if (this.intro > 0) {
      // 始まり: 敵の城から自分の城へ流す
      const k = 1 - Math.max(0, this.intro - 0.3) / 2.3;
      const e = k * k * (3 - 2 * k);
      this.camX = (this.xE + 6) + (this.clampCam(this.xP - 7) - (this.xE + 6)) * e;
      this.camTarget = this.camX;
    } else {
      if (this.autoCam && this.time - this.lastInput > 3.5 && !this.ended) {
        // 自動: 味方の最前線と敵の最前線の間を見る
        let fa = Infinity, fe = -Infinity;
        for (const e of this.ents) {
          if (e.st === 'dead') continue;
          if (e.side === 0) fa = Math.min(fa, e.x); else fe = Math.max(fe, e.x);
        }
        let focus = this.xP - 6;
        const hw = this.viewHalfWidth();
        if (fa < Infinity && fe > -Infinity) {
          // 両方の最前線が画面に入るなら真ん中、離れていれば味方の先頭を追う
          focus = fa - fe < hw * 1.5 ? (fa + fe) / 2 : fa - hw * 0.4;
        } else if (fa < Infinity) focus = fa - hw * 0.4;
        else if (fe > -Infinity) focus = Math.min(fe + hw * 0.5, this.xP - 6);
        this.camTarget = this.clampCam(focus);
      }
      this.camX += (this.camTarget - this.camX) * (1 - Math.exp(-4 * dt));
    }
    this.camDist += (this.camDistTarget - this.camDist) * (1 - Math.exp(-6 * dt));
    this.camX = this.clampCam(this.camX);
    const sh = this.fx.shake;
    const sx = sh > 0 ? (Math.random() - 0.5) * sh * 0.5 : 0;
    const sy = sh > 0 ? (Math.random() - 0.5) * sh * 0.5 : 0;
    // 少し見下ろす。道が操作ボタンに隠れないよう、画面の上寄りに映す(setViewOffset)
    const h = 0.9 + this.camDist * 0.17;
    cam.position.set(this.camX + sx, h + sy, this.camDist);
    cam.lookAt(this.camX + sx * 0.5, -0.4 + sy * 0.5, 0);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, 0, h * (w / h < 1.3 ? 0.02 : 0.06), w, h);
    this.camera.updateProjectionMatrix();
    this.fx.setScale(h * Math.min(2, window.devicePixelRatio), this.camera.fov);
    // 縦長の画面ではもう少し引く
    const minDist = w / h < 1.3 ? 24 : 16;
    if (this.camDistTarget < minDist) this.camDistTarget = minDist;
    this.camDistTarget = Math.min(this.camDistTarget, this.maxDist());
  }

  // 小さな地図用の位置(0〜1)
  radar() {
    const L = this.xP - this.xE;
    const a: number[] = [], e: number[] = [];
    for (const x of this.ents) {
      if (x.st === 'dead') continue;
      (x.side === 0 ? a : e).push((x.x - this.xE) / L);
    }
    const hw = this.viewHalfWidth();
    return { a, e, view: [(this.camX - hw - this.xE) / L, (this.camX + hw - this.xE) / L], boss: this.bossAlive };
  }

  dispose() {
    for (const e of this.ents) e.actor?.dispose();
    this.ents = [];
    for (const p of this.projs) this.world.scene.remove(p.mesh);
    this.projs = [];
    this.fx.clear();
    this.world.dispose();
    this.overlay.clear();
  }
}
