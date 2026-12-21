import * as THREE from 'three';
import { CARD_H, CARD_W, CardView, fanSlots, faceDownQuat, faceUpTilted } from './cards';
import { moveTo, wait } from './anim';
import { Cpu } from './chara';
import { shuffle } from './oldmaid';
import { Stage, TABLE_Y, SEATS } from './stage';
import { play } from './audio';
import { ui } from './ui';
import { ChipRenderer, Pile } from './chips';
import { equity, handName, score, splitPots } from './holdem';
import { MY_SCALE, POKER_FACE } from './game';
import type { TableGame, TagInfo } from './table';

// テキサスホールデム(ノーリミット)。あなた＋CPU 3人。チップ 1000 点、ブラインド 10/20。
// 0 点になったら次のハンドで 1000 点を補充する(CPUも同じ)。あなたのチップはブラウザに保存する。

export const START = 1000;
export const SB = 10;
export const BB = 20;
const SAVE_KEY = 'cards-poker-v1';

/** 攻める度合い(0〜1)。大きいほどレイズやブラフが多い */
const AGGR: Record<string, number> = { free5: 0.45, kitsune: 0.6, ki: 0.8, 'neon-neko': 0.35 };

type Act = { kind: 'fold' } | { kind: 'call' } | { kind: 'raise'; to: number };

interface Player {
  name: string;
  cpu: Cpu | null;
  stack: number;
  /** このラウンドで出した額 */
  bet: number;
  /** このハンドで出した額の合計 */
  total: number;
  folded: boolean;
  allin: boolean;
  hole: CardView[];
  /** 名札に出す、最後の動き */
  said: string;
  frame: THREE.Object3D;
  goal: THREE.Object3D;
  stackPile: Pile;
  betPile: Pile;
}

const LOCAL = new THREE.Object3D();
const STREETS = ['プリフロップ', 'フロップ', 'ターン', 'リバー'];

/** 席 i から卓の中心へ向かう向き(あなた=手前 +Z、左 -X、正面 -Z、右 +X)と、フェルトの端までの距離 */
const DIRS = [new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0)];
const EXT = [0.54, 0.84, 0.54, 0.84];
/** 卓の上の表向きのカードを、あなたの方へ起こす角度と、そのぶん持ち上げる高さ */
const TILT = 0.5;
const LIFT = Math.sin(TILT) * CARD_H * 0.5 + 0.003;
const r10 = (x: number) => Math.round(x / 10) * 10;

function spot(i: number, inward: number, side: number) {
  const d = DIRS[i];
  // side: 本人から見て右がプラス
  const right = new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(-1);
  return d.clone().multiplyScalar(EXT[i] - inward).addScaledVector(right, side).setY(TABLE_Y + 0.001);
}

export class Poker implements TableGame {
  readonly table = 'stadium' as const;
  running = false;
  focus: THREE.Vector3 | null = null;
  pickable: CardView[] = [];
  players: Player[] = [];
  private board: CardView[] = [];
  private deck: CardView[] = [];
  private muck: CardView[] = [];
  private pot = new Pile();
  private dealer = Math.floor(Math.random() * 4);
  private turn = -1;
  private street = 0;
  private handNo = 0;

  constructor(readonly stage: Stage, cpus: Cpu[], readonly chips: ChipRenderer) {
    const saved = this.load();
    const mk = (name: string, cpu: Cpu | null): Player => ({
      name,
      cpu,
      stack: cpu ? saved.cpus[cpu.key] ?? START : saved.me,
      bet: 0,
      total: 0,
      folded: false,
      allin: false,
      hole: [],
      said: '',
      frame: new THREE.Object3D(),
      goal: new THREE.Object3D(),
      stackPile: new Pile(),
      betPile: new Pile(),
    });
    this.players = [mk('あなた', null), ...cpus.map((c) => mk(c.name, c))];
    this.players.forEach((p, i) => {
      stage.scene.add(p.frame);
      p.stackPile.position.copy(spot(i, 0.12, 0.16));
      p.stackPile.rotation.y = SEATS.stadium[i].yaw;
      p.betPile.position.copy(spot(i, 0.3, 0));
      p.betPile.rotation.y = SEATS.stadium[i].yaw;
    });
    this.players[0].frame.scale.setScalar(MY_SCALE);
    this.pot.position.set(0, TABLE_Y + 0.001, -0.13);
  }

  // ---------- 保存 ----------

  private load(): { me: number; cpus: Record<string, number> } {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
      if (s && typeof s.me === 'number') return { me: s.me, cpus: s.cpus ?? {} };
    } catch {
      /* 保存できない環境 */
    }
    return { me: START, cpus: {} };
  }

  private save() {
    try {
      const prev = this.load();
      for (const p of this.players) if (p.cpu) prev.cpus[p.cpu.key] = p.stack;
      localStorage.setItem(SAVE_KEY, JSON.stringify({ me: this.players[0].stack, cpus: prev.cpus }));
    } catch {
      /* 保存できない環境 */
    }
  }

  setCpu(i: number, cpu: Cpu) {
    const p = this.players[i];
    this.save();
    p.cpu = cpu;
    p.name = cpu.name;
    p.stack = this.load().cpus[cpu.key] ?? START;
    p.stackPile.setAmount(p.stack);
  }

  // ---------- 表示 ----------

  /** 卓に出す(ゲームを選んだとき) */
  private show(on: boolean) {
    const piles = [this.pot, ...this.players.flatMap((p) => [p.stackPile, p.betPile])];
    for (const pl of piles) {
      if (on) {
        this.stage.scene.add(pl);
        this.chips.piles.add(pl);
      } else {
        pl.removeFromParent();
        this.chips.piles.delete(pl);
      }
    }
  }

  clear() {
    for (const v of [...this.board, ...this.deck, ...this.muck, ...this.players.flatMap((p) => p.hole)]) v.obj.removeFromParent();
    this.board = [];
    this.deck = [];
    this.muck = [];
    for (const p of this.players) p.hole = [];
    this.show(false);
  }

  update(dt: number) {
    for (const p of this.players) {
      p.cpu?.handFrame(p.goal);
      const k = p.cpu ? 1 : Math.min(1, dt * 7);
      p.frame.position.lerp(p.goal.position, k);
      p.frame.quaternion.slerp(p.goal.quaternion, k);
    }
  }

  hover() {}
  pick() {}

  info(): TagInfo[] {
    const n = this.players.length;
    return this.players.map((p, i) => ({
      name: p.name,
      sub: `${p.stack.toLocaleString()}${p.said ? `・${p.said}` : ''}`,
      badge: !this.running ? undefined : i === this.dealer ? 'D' : i === (this.dealer + 1) % n ? 'SB' : i === (this.dealer + 2) % n ? 'BB' : undefined,
      out: p.folded,
      turn: this.turn === i,
    }));
  }

  mine() {
    const me = this.players[0];
    const pot = this.pot.amount + this.players.reduce((a, p) => a + p.betPile.amount, 0);
    const badge = this.info()[0].badge;
    let s = `${badge ? `[${badge}] ` : ''}チップ ${me.stack.toLocaleString()}　ポット ${pot.toLocaleString()}`;
    if (me.hole.length === 2 && this.board.length >= 3 && !me.folded) s += `　${handName(score([...me.hole, ...this.board].map((v) => v.id)))}`;
    return s;
  }

  private homeFrame(i: number) {
    const p = this.players[i];
    if (i === 0) {
      p.goal.position.copy(this.stage.eye).add(new THREE.Vector3(0, -0.2, -0.26));
      p.goal.lookAt(this.stage.eye);
    } else p.cpu?.reachTo(null);
  }

  private layoutHole(i: number, dur = 0.35) {
    const p = this.players[i];
    const slots = fanSlots(p.hole.length, LOCAL, { radius: i === 0 ? 0.2 : 0.14, step: i === 0 ? 0.32 : 0.22, max: 0.5 });
    return Promise.all(
      p.hole.map((v, k) => {
        if (v.obj.parent !== p.frame) p.frame.attach(v.obj);
        return moveTo(v.obj, slots[k].pos, slots[k].quat, dur, { arc: 0.04 });
      }),
    );
  }

  private lookAll(at: THREE.Vector3, except?: Player) {
    for (const p of this.players) if (p.cpu && p !== except) p.cpu.lookGoal.copy(at);
  }

  // ---------- チップを動かす ----------

  /** p が x 点を前に出す */
  private async put(i: number, x: number) {
    const p = this.players[i];
    x = Math.min(x, p.stack);
    if (x <= 0) return;
    p.stack -= x;
    p.bet += x;
    p.total += x;
    if (p.stack === 0) p.allin = true;
    p.stackPile.setAmount(p.stack);
    const fly = new Pile(x);
    fly.position.copy(p.stackPile.position);
    fly.rotation.copy(p.stackPile.rotation);
    this.stage.scene.add(fly);
    this.chips.piles.add(fly);
    play('chip', 0.7);
    await moveTo(fly, p.betPile.position, p.betPile.quaternion, 0.35, { arc: 0.05 });
    this.chips.piles.delete(fly);
    fly.removeFromParent();
    p.betPile.addAmount(x);
  }

  /** ラウンドの終わり: 前に出したチップをポットへ集める */
  private async gather() {
    const moving = this.players.filter((p) => p.betPile.amount > 0);
    if (!moving.length) return;
    play('chip', 0.6);
    await Promise.all(
      moving.map(async (p) => {
        const home = p.betPile.position.clone();
        const q = p.betPile.quaternion.clone();
        await moveTo(p.betPile, this.pot.position, this.pot.quaternion, 0.4, { arc: 0.03 });
        this.pot.addAmount(p.betPile.amount);
        p.betPile.setAmount(0);
        p.betPile.position.copy(home);
        p.betPile.quaternion.copy(q);
      }),
    );
    for (const p of this.players) p.bet = 0;
  }

  /** ポットから winner へ x 点を渡す */
  private async payout(i: number, x: number) {
    const p = this.players[i];
    const fly = new Pile(x);
    fly.position.copy(this.pot.position);
    this.pot.addAmount(-x);
    this.stage.scene.add(fly);
    this.chips.piles.add(fly);
    play('chip', 0.8);
    await moveTo(fly, p.stackPile.position, p.stackPile.quaternion, 0.6, { arc: 0.06 });
    this.chips.piles.delete(fly);
    fly.removeFromParent();
    p.stack += x;
    p.stackPile.setAmount(p.stack);
  }

  // ---------- 1ハンド ----------

  async play() {
    this.running = true;
    ui.hideResult();
    this.clear();
    this.show(true);
    this.handNo++;
    const n = this.players.length;
    // 0 点の人は補充
    const refilled: string[] = [];
    for (const p of this.players) {
      if (p.stack <= 0) {
        p.stack = START;
        refilled.push(p.name);
      }
      p.bet = p.total = 0;
      p.folded = p.allin = false;
      p.said = '';
      p.stackPile.setAmount(p.stack);
      p.cpu?.clearExpr();
    }
    this.pot.setAmount(0);
    for (let i = 0; i < n; i++) this.homeFrame(i);
    this.update(1);
    this.dealer = (this.dealer + 1) % n;
    this.street = 0;
    if (refilled.length) {
      ui.say(`${refilled.join('・')}がチップを ${START} 点補充しました`);
      await wait(1.4);
    }

    // 山札
    const ids = shuffle(Array.from({ length: 52 }, (_, i) => i));
    const deckPos = new THREE.Vector3(-0.28, TABLE_Y + 0.003, -0.24);
    this.deck = ids.map((id, k) => {
      const v = new CardView(id);
      v.obj.position.copy(deckPos).setY(TABLE_Y + 0.003 + k * 0.0004);
      v.obj.quaternion.copy(faceDownQuat(0.3));
      this.stage.scene.add(v.obj);
      return v;
    });
    play('shuffle');
    ui.say(`ハンド ${this.handNo}：${this.players[this.dealer].name === 'あなた' ? 'あなた' : this.players[this.dealer].name}がディーラーです`);
    await wait(0.8);

    // ブラインド
    const sb = (this.dealer + 1) % n, bb = (this.dealer + 2) % n;
    await this.put(sb, SB);
    this.players[sb].said = `SB ${SB}`;
    await this.put(bb, BB);
    this.players[bb].said = `BB ${BB}`;

    // 2枚ずつ配る
    for (let r = 0; r < 2; r++) {
      for (let k = 1; k <= n; k++) {
        const i = (this.dealer + k) % n;
        const v = this.deck.pop()!;
        this.players[i].hole.push(v);
        void this.layoutHole(i, 0.32);
        play('deal', 0.5);
        await wait(0.12);
      }
    }
    await wait(0.45);
    this.reactToHole();

    // 4つのラウンド
    for (this.street = 0; this.street < 4; this.street++) {
      if (this.street > 0) {
        await this.gather();
        await this.dealBoard(this.street === 1 ? 3 : 1);
      }
      if (this.alive().length < 2) break;
      const canAct = this.alive().filter((p) => !p.allin);
      const maxBet = Math.max(...this.players.map((p) => p.bet));
      if (canAct.length >= 2 || (canAct.length === 1 && canAct[0].bet < maxBet)) {
        const first = this.street === 0 ? (bb + 1) % n : (this.dealer + 1) % n;
        await this.bettingRound(first);
      }
      if (this.alive().length < 2) break;
    }
    this.turn = -1;
    await this.gather();
    await this.showdown();
    this.save();
    this.running = false;
  }

  private alive() {
    return this.players.filter((p) => !p.folded);
  }

  /** 配られた2枚を見て、顔に出る人もいる */
  private reactToHole() {
    for (const p of this.players) {
      if (!p.cpu) continue;
      const [a, b] = p.hole.map((v) => v.id);
      const pair = a % 13 === b % 13;
      const high = [a, b].filter((c) => c % 13 === 0 || c % 13 >= 10).length;
      const pf = POKER_FACE[p.cpu.key] ?? 0.5;
      if ((pair || high === 2) && Math.random() > pf) p.cpu.express('happy', 0.35, 1.2);
      else if (!pair && high === 0 && Math.random() > pf + 0.2) p.cpu.express('sad', 0.25, 1.0);
    }
  }

  private async dealBoard(count: number) {
    const name = STREETS[this.street];
    ui.say(name);
    play('place', 0.5);
    for (let k = 0; k < count; k++) {
      const v = this.deck.pop()!;
      const i = this.board.length;
      this.board.push(v);
      const pos = new THREE.Vector3((i - 2) * (CARD_W + 0.012), TABLE_Y + LIFT, 0.05);
      v.setFlat(true);
      await moveTo(v.obj, pos, faceUpTilted(TILT), 0.38, { arc: 0.12 });
      play('place', 0.7);
      await wait(0.08);
    }
    this.lookAll(new THREE.Vector3(0, TABLE_Y, 0.05));
    // 場を見て、顔に出る人も
    for (const p of this.players) {
      if (!p.cpu || p.folded) continue;
      const s = score([...p.hole, ...this.board].map((v) => v.id));
      const cat = Math.floor(s / 15 ** 5);
      const pf = POKER_FACE[p.cpu.key] ?? 0.5;
      if (cat >= 2 && Math.random() > pf) p.cpu.express('happy', 0.3, 1.2);
    }
    await wait(0.5);
  }

  // ---------- 賭けのラウンド ----------

  private async bettingRound(first: number) {
    const n = this.players.length;
    let maxBet = Math.max(...this.players.map((p) => p.bet));
    let minRaise = BB;
    let raises = 0;
    const pending = new Set(this.players.map((_, i) => i).filter((i) => !this.players[i].folded && !this.players[i].allin));
    let i = first;
    let guard = 0;
    while (pending.size && this.alive().length > 1 && guard++ < 200) {
      if (pending.has(i)) {
        const p = this.players[i];
        this.turn = i;
        const toCall = maxBet - p.bet;
        // 自分以外が全員オールインで、合わせる額もないなら何もしない
        const others = this.alive().filter((q) => q !== p && !q.allin);
        if (!others.length && toCall <= 0) {
          pending.delete(i);
          i = (i + 1) % n;
          continue;
        }
        const act = i === 0 ? await this.askMe(toCall, maxBet, minRaise, raises) : await this.cpuAct(i, toCall, maxBet, minRaise, raises);
        pending.delete(i);
        if (act.kind === 'fold') {
          p.folded = true;
          p.said = 'フォールド';
          await this.foldCards(i);
        } else if (act.kind === 'call') {
          if (toCall > 0) {
            await this.put(i, toCall);
            p.said = p.allin ? 'オールイン' : `コール ${toCall}`;
          } else p.said = 'チェック';
          if (toCall <= 0) play('shove', 0.3);
        } else {
          const to = Math.min(act.to, p.bet + p.stack);
          const add = to - p.bet;
          await this.put(i, add);
          const raisedBy = p.bet - maxBet;
          p.said = p.allin ? 'オールイン' : maxBet === 0 ? `ベット ${p.bet}` : `レイズ ${p.bet}`;
          if (p.bet > maxBet) {
            if (raisedBy >= minRaise) minRaise = raisedBy;
            maxBet = p.bet;
            raises++;
            for (const q of this.players) {
              const j = this.players.indexOf(q);
              if (j !== i && !q.folded && !q.allin) pending.add(j);
            }
          }
          if (p.allin) for (const q of this.players) if (q.cpu && q !== p && !q.folded && Math.random() < 0.5) q.cpu.express('surprised', 0.5, 1.2);
        }
        if (i !== 0) ui.say(`${p.name}：${p.said}`);
        await wait(i === 0 ? 0.25 : 0.6);
      }
      i = (i + 1) % n;
    }
    this.turn = -1;
  }

  private async foldCards(i: number) {
    const p = this.players[i];
    play('shove', 0.5);
    for (const [k, v] of p.hole.entries()) {
      this.stage.scene.attach(v.obj);
      this.muck.push(v);
      const pos = new THREE.Vector3(0.28 + (Math.random() - 0.5) * 0.06, TABLE_Y + 0.002 + this.muck.length * 0.0004, -0.24 + (Math.random() - 0.5) * 0.05);
      void moveTo(v.obj, pos, faceDownQuat(Math.random() * 6), 0.4, { arc: 0.06, delay: k * 0.05 });
    }
    p.hole = [];
    if (p.cpu && Math.random() < 0.4) p.cpu.express('sad', 0.3, 1.0);
    await wait(0.3);
  }

  /** あなたの番: ボタンで選ぶ */
  private async askMe(toCall: number, maxBet: number, minRaise: number, raises: number): Promise<Act> {
    const me = this.players[0];
    this.lookAll(this.stage.eye);
    const pot = this.pot.amount + this.players.reduce((a, p) => a + p.betPile.amount, 0);
    ui.say(toCall > 0 ? `あなたの番：${toCall} 点でコールできます` : 'あなたの番です', 'turn');
    const maxTo = me.bet + me.stack;
    const minTo = Math.min(maxTo, maxBet + Math.max(minRaise, BB));
    const a = await ui.ask({ toCall: Math.min(toCall, me.stack), pot, minTo, maxTo, bet: me.bet, canRaise: maxTo > maxBet && raises < 4, opening: maxBet === 0 });
    ui.say('');
    return a;
  }

  /** CPUの番: 勝ちそうな度合いと、出す額のつり合いで決める(たまにブラフ) */
  private async cpuAct(i: number, toCall: number, maxBet: number, minRaise: number, raises: number): Promise<Act> {
    const p = this.players[i];
    const cpu = p.cpu!;
    ui.say(`${p.name}の番です`);
    this.lookAll(p.frame.position, p);
    cpu.lookGoal.set(0, TABLE_Y, 0.05);
    const t0 = performance.now();
    const opp = this.alive().length - 1;
    const eq = equity(p.hole.map((v) => v.id), this.board.map((v) => v.id), opp, 260);
    const aggr = AGGR[cpu.key] ?? 0.5;
    const pot = this.pot.amount + this.players.reduce((a, q) => a + q.betPile.amount, 0);
    const s = eq * (opp + 1) + (Math.random() - 0.5) * 0.2; // 1 で人数なりの強さ
    const odds = toCall / (pot + toCall);
    const maxTo = p.bet + p.stack;
    const minTo = Math.min(maxTo, maxBet + Math.max(minRaise, BB));
    const canRaise = maxTo > maxBet && raises < 4;
    const raiseTo = (frac: number) => Math.max(minTo, Math.min(maxTo, r10(maxBet + Math.max(minRaise, frac * (pot + toCall)))));
    const rnd = Math.random();
    let act: Act;
    let bluff = false;
    if (toCall <= 0) {
      if (canRaise && s > 1.9 - 0.3 * aggr && rnd < 0.85) act = { kind: 'raise', to: raiseTo(0.5 + 0.4 * Math.random()) };
      else if (canRaise && s > 1.35 && rnd < 0.4 + 0.3 * aggr) act = { kind: 'raise', to: raiseTo(0.4 + 0.2 * Math.random()) };
      else if (canRaise && this.street > 0 && opp <= 2 && rnd < 0.05 + 0.1 * aggr) {
        act = { kind: 'raise', to: raiseTo(0.5) };
        bluff = true;
      } else act = { kind: 'call' };
    } else if (toCall >= p.stack) {
      act = eq > odds + 0.04 || s > 1.7 ? { kind: 'call' } : { kind: 'fold' };
    } else if (eq < odds * 0.85 && s < 1.05) {
      if (canRaise && this.street < 3 && rnd < 0.03 + 0.05 * aggr) {
        act = { kind: 'raise', to: raiseTo(0.6) };
        bluff = true;
      } else act = { kind: 'fold' };
    } else if (canRaise && s > 2.0 - 0.3 * aggr && rnd < 0.45 + 0.3 * aggr) {
      act = { kind: 'raise', to: raiseTo(0.6 + 0.4 * Math.random()) };
    } else act = { kind: 'call' };
    // 強い手でオールインもある
    if (act.kind === 'raise' && eq > 0.85 && this.street >= 2 && Math.random() < 0.25 + 0.3 * aggr) act = { kind: 'raise', to: maxTo };
    const pf = POKER_FACE[cpu.key] ?? 0.5;
    if (bluff && Math.random() > pf) cpu.express('relaxed', 0.4, 1.2);
    // 考えているふり
    const think = 0.7 + Math.random() * 0.9 + (act.kind === 'raise' ? 0.4 : 0);
    await wait(Math.max(0, think - (performance.now() - t0) / 1000));
    return act;
  }

  // ---------- 勝負 ----------

  private async showdown() {
    const n = this.players.length;
    const alive = this.alive();
    const order = Array.from({ length: n }, (_, k) => (this.dealer + 1 + k) % n);
    const rank = this.players.map((p) => (p.folded ? -1 : score([...p.hole, ...this.board].map((v) => v.id))));
    const contested = alive.length > 1;
    if (contested) {
      // 場が5枚そろっていなければ、残りを配る(オールインのとき)
      while (this.board.length < 5) {
        this.street = this.board.length === 0 ? 1 : this.board.length === 3 ? 2 : 3;
        await this.dealBoard(this.board.length === 0 ? 3 : 1);
      }
      ui.say('ショーダウン');
      for (const [k, p] of this.players.entries()) {
        if (p.folded) continue;
        const r2 = score([...p.hole, ...this.board].map((v) => v.id));
        rank[k] = r2;
        // 手札を、その人の前に表向きで並べる(あなたから読める向き)
        const side = k === 1 || k === 3;
        const base = spot(k, side ? 0.42 : 0.28, 0);
        for (const [j, v] of p.hole.entries()) {
          this.stage.scene.attach(v.obj);
          const off = (j - 0.5) * (CARD_W + 0.01);
          const pos = base.clone().add(new THREE.Vector3(off, 0, 0)); // 起こしたカードは横に並べる(重ならないように)
          pos.y += LIFT;
          v.setFlat(true);
          void moveTo(v.obj, pos, faceUpTilted(TILT), 0.45, { arc: 0.08, delay: j * 0.06 });
        }
        play('place', 0.6);
        await wait(0.5);
      }
      await wait(0.6);
    }
    const alv = this.players.map((p) => !p.folded);
    const { win, pots } = splitPots(this.players.map((p) => p.total), alv, rank, order);
    // 払い戻し
    const best = Math.max(...rank);
    const rows: { place: string; name: string; me: boolean; lose: boolean }[] = [];
    for (const [k, w] of win.entries()) if (w > 0) await this.payout(k, w);
    for (const [k, p] of this.players.entries()) {
      const net = win[k] - p.total;
      const hn = rank[k] >= 0 && contested ? handName(rank[k]) : p.folded ? 'フォールド' : '';
      rows.push({ place: net > 0 ? `+${net}` : `${net}`, name: `${p.name}${hn ? `（${hn}）` : ''}`, me: k === 0, lose: net < 0 });
      if (p.cpu) {
        if (net > 0) p.cpu.express('happy', 0.9, 4);
        else if (net < -200) p.cpu.express(Math.random() < 0.5 ? 'sad' : 'angry', 0.7, 3);
      }
    }
    const winners = pots.length ? pots[0].winners : [];
    for (const p of this.players) if (p.cpu) p.cpu.lookGoal.copy(winners.length ? this.players[winners[0]].frame.position : this.stage.eye);
    const meNet = win[0] - this.players[0].total;
    const wname = winners.map((w) => this.players[w].name).join('・');
    const how = contested && best >= 0 ? `${handName(best)}で` : '';
    ui.say(`${wname}が${how}ポットを獲得`, winners.includes(0) ? 'turn' : 'normal');
    for (const p of this.players) p.said = '';
    await wait(1.4);
    const title = meNet > 0 ? `+${meNet} 点の勝ち！` : meNet < 0 ? `${meNet} 点` : '±0';
    const busted = this.players[0].stack <= 0 ? '\nチップがなくなりました。次のハンドで 1000 点を補充します' : '';
    ui.result(rows, title + busted, { again: '次のハンド', note: `あなたのチップ：${this.players[0].stack.toLocaleString()} 点`, compact: true });
  }
}
