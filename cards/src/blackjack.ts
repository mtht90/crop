import * as THREE from 'three';
import { CARD_H, CARD_W, CardView, fanSlots, faceDownQuat, faceUpQuat, faceUpTilted } from './cards';
import { moveTo, wait } from './anim';
import { Cpu } from './chara';
import { shuffle } from './oldmaid';
import { Stage, TABLE_Y } from './stage';
import { play } from './audio';
import { ui } from './ui';
import { ChipRenderer, Pile } from './chips';
import { MY_SCALE, POKER_FACE } from './game';
import { START, loadBank, updateBank } from './bank';
import type { TableGame, TagInfo } from './table';

// ブラックジャック。正面のキャラ(席2)がディーラー、あなた(0)と左右(1・3)が客。
// 4デッキ、ディーラーはソフト17で止まる、ブラックジャックは 3:2、ダブルは最初の2枚で、
// スプリットは1回まで(Aのスプリットは1枚ずつ)。保険・サレンダーはなし。
// チップはポーカーと共通の残高を使う。

export const MIN_BET = 10;
export const MAX_BET = 500;
const DECKS = 4;
const DEALER = 2;
/** 配る順(ディーラーから見て左から): 右の人 → あなた → 左の人 */
const ORDER = [3, 0, 1];

/** 賭けの丸(卓のモデルの金の丸と同じ位置) */
const SPOT: Record<number, THREE.Vector3> = {
  0: new THREE.Vector3(0, TABLE_Y + 0.001, 0.26),
  1: new THREE.Vector3(-0.46, TABLE_Y + 0.001, 0.06),
  3: new THREE.Vector3(0.46, TABLE_Y + 0.001, 0.06),
};
const CENTER = new THREE.Vector3(0, TABLE_Y, -0.25);
const SHOE = new THREE.Vector3(0.42, TABLE_Y + 0.003, -0.4);
const DISCARD = new THREE.Vector3(-0.42, TABLE_Y + 0.002, -0.4);
const TRAY = new THREE.Vector3(0, TABLE_Y + 0.001, -0.47);
/** ディーラーのカード: 卓の中央に重ねずに並べ、あなたの方へ起こす */
const D_Z = -0.14;
const D_TILT = 0.6;
const D_LIFT = Math.sin(D_TILT) * CARD_H * 0.5 + 0.003;
const LOCAL = new THREE.Object3D();

/** カードの点数(A=1、絵札=10) */
const pts = (id: number) => Math.min(10, (id % 13) + 1);

export function handValue(ids: number[]): { total: number; soft: boolean } {
  let t = 0, aces = 0;
  for (const c of ids) {
    t += pts(c);
    if (c % 13 === 0) aces++;
  }
  const soft = aces > 0 && t + 10 <= 21;
  return { total: soft ? t + 10 : t, soft };
}

const isBJ = (ids: number[]) => ids.length === 2 && handValue(ids).total === 21;

type Move = 'hit' | 'stand' | 'double' | 'split';

/**
 * ベーシックストラテジー(ディーラーはソフト17で止まる、ダブルはスプリットの後も可)。
 * up はディーラーの表のカードの点数(A=11)
 */
export function basic(ids: number[], up: number, canDouble: boolean, canSplit: boolean): Move {
  const { total, soft } = handValue(ids);
  if (canSplit && ids.length === 2 && pts(ids[0]) === pts(ids[1])) {
    const p = ids[0] % 13 === 0 ? 11 : pts(ids[0]);
    const split =
      p === 11 || p === 8 ||
      (p === 9 && up !== 7 && up < 10) ||
      ((p === 7 || p === 3 || p === 2) && up <= 7) ||
      (p === 6 && up <= 6) ||
      (p === 4 && (up === 5 || up === 6));
    if (split) return 'split';
  }
  const dbl = (m: Move): Move => (canDouble && ids.length === 2 ? 'double' : m);
  if (soft) {
    if (total >= 19) return 'stand';
    if (total === 18) return up >= 3 && up <= 6 ? dbl('stand') : up <= 8 ? 'stand' : 'hit';
    if (total === 17) return up >= 3 && up <= 6 ? dbl('hit') : 'hit';
    if (total >= 15) return up >= 4 && up <= 6 ? dbl('hit') : 'hit';
    return up >= 5 && up <= 6 ? dbl('hit') : 'hit';
  }
  if (total >= 17) return 'stand';
  if (total >= 13) return up <= 6 ? 'stand' : 'hit';
  if (total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
  if (total === 11) return dbl('hit');
  if (total === 10) return up <= 9 ? dbl('hit') : 'hit';
  if (total === 9) return up >= 3 && up <= 6 ? dbl('hit') : 'hit';
  return 'hit';
}

interface Hand {
  cards: CardView[];
  bet: number;
  pile: Pile;
  done: boolean;
  doubled: boolean;
  /** スプリットした A(1枚だけ引いて終わり) */
  splitAces: boolean;
  result: string;
}

interface Seat {
  name: string;
  cpu: Cpu | null;
  stack: number;
  stackPile: Pile;
  hands: Hand[];
  said: string;
}

export class Blackjack implements TableGame {
  readonly table = 'halfmoon' as const;
  running = false;
  focus: THREE.Vector3 | null = null;
  pickable: CardView[] = [];
  seats: Seat[] = [];
  private shoe: number[] = [];
  private shoeViews: CardView[] = [];
  private dealerCards: CardView[] = [];
  private table_: CardView[] = []; // 卓の上の(片付ける)カード
  private discards: CardView[] = [];
  private tray = new Pile(5000);
  private turn = -1;
  private lastBet = 50;
  private round = 0;
  /** あなたの手札を持つ位置(スプリットで2つ) */
  private myFrames = [new THREE.Object3D(), new THREE.Object3D()];

  constructor(readonly stage: Stage, cpus: Cpu[], readonly chips: ChipRenderer) {
    const mk = (name: string, cpu: Cpu | null): Seat => ({ name, cpu, stack: START, stackPile: new Pile(), hands: [], said: '' });
    this.seats = [mk('あなた', null), ...cpus.map((c) => mk(c.name, c))];
    for (const i of ORDER) {
      const s = this.seats[i];
      const u = this.toCenter(i);
      const side = new THREE.Vector3(-u.z, 0, u.x); // 本人から見て右
      s.stackPile.position.copy(SPOT[i]).addScaledVector(u, -0.16).addScaledVector(side, i === 0 ? 0.2 : 0.14);
      s.stackPile.lookAt(s.stackPile.position.clone().sub(u));
    }
    this.tray.position.copy(TRAY);
    for (const f of this.myFrames) f.scale.setScalar(MY_SCALE);
  }

  private toCenter(i: number) {
    return CENTER.clone().sub(SPOT[i]).setY(0).normalize();
  }

  setCpu(i: number, cpu: Cpu) {
    this.seats[i].cpu = cpu;
    this.seats[i].name = cpu.name;
    this.seats[i].stack = loadBank().cpus[cpu.key] ?? START;
    this.seats[i].stackPile.setAmount(this.seats[i].stack);
  }

  private save() {
    const cpus: Record<string, number> = {};
    for (const i of [1, 3]) if (this.seats[i].cpu) cpus[this.seats[i].cpu!.key] = this.seats[i].stack;
    updateBank(this.seats[0].stack, cpus);
  }

  // ---------- 表示 ----------

  private allPiles() {
    return [this.tray, ...ORDER.flatMap((i) => [this.seats[i].stackPile, ...this.seats[i].hands.map((h) => h.pile)])];
  }

  private show(on: boolean) {
    for (const pl of this.allPiles()) {
      if (on) {
        this.stage.scene.add(pl);
        this.chips.piles.add(pl);
      } else {
        pl.removeFromParent();
        this.chips.piles.delete(pl);
      }
    }
    for (const v of this.shoeViews) v.obj.visible = on;
    for (const f of this.myFrames) if (on) this.stage.scene.add(f);
    else f.removeFromParent();
  }

  clear() {
    this.show(false);
    for (const v of [...this.table_, ...this.discards, ...this.shoeViews]) v.obj.removeFromParent();
    this.table_ = [];
    this.discards = [];
    this.shoeViews = [];
    this.dealerCards = [];
    for (const s of this.seats) s.hands = [];
    ui.hideActions();
  }

  update() {}
  hover() {}
  pick() {}

  info(): TagInfo[] {
    return this.seats.map((s, i) => {
      if (i === DEALER) {
        const ids = this.dealerIds(true);
        return { name: s.name, sub: ids.length ? `ディーラー・${this.valueText(ids)}` : 'ディーラー', out: false, turn: this.turn === i };
      }
      const hv = s.hands.map((h) => this.valueText(h.cards.map((v) => v.id))).join(' / ');
      return { name: s.name, sub: `${s.stack.toLocaleString()}${hv ? `・${hv}` : ''}${s.said ? `・${s.said}` : ''}`, out: false, turn: this.turn === i };
    });
  }

  mine() {
    const me = this.seats[0];
    const bet = me.hands.reduce((a, h) => a + h.bet, 0);
    const hv = me.hands.map((h) => this.valueText(h.cards.map((v) => v.id))).join(' / ');
    return `チップ ${me.stack.toLocaleString()}${bet ? `　賭け ${bet}` : ''}${hv ? `　あなた ${hv}` : ''}`;
  }

  private valueText(ids: number[]) {
    if (!ids.length) return '';
    if (isBJ(ids)) return 'BJ';
    const { total, soft } = handValue(ids);
    if (total > 21) return `${total} バスト`;
    return soft && total < 21 ? `${total - 10}/${total}` : `${total}`;
  }

  /** ディーラーの見えているカード(伏せた1枚を除く) */
  private dealerIds(visibleOnly: boolean) {
    return this.dealerCards.filter((v, k) => !(visibleOnly && k === 1 && !v.obj.userData.open)).map((v) => v.id);
  }

  // ---------- カード ----------

  private draw(): number {
    return this.shoe.pop()!;
  }

  /** 席 i の手 h の k 枚目の置き場所 */
  private cardSlot(i: number, h: number, k: number, nHands: number) {
    const u = this.toCenter(i);
    const side = new THREE.Vector3(-u.z, 0, u.x);
    const off = nHands > 1 ? (h === 0 ? -0.075 : 0.075) : 0;
    const p = SPOT[i].clone().addScaledVector(u, 0.13 + 0.03 * k).addScaledVector(side, off + 0.022 * k);
    p.y = TABLE_Y + 0.002 + k * 0.0006;
    return p;
  }

  private async dealTo(i: number, h: number, faceUp = true) {
    const s = this.seats[i];
    const hand = s.hands[h];
    const v = new CardView(this.draw());
    v.obj.position.copy(SHOE);
    v.obj.quaternion.copy(faceDownQuat(0.4));
    this.stage.scene.add(v.obj);
    this.table_.push(v);
    hand.cards.push(v);
    this.dealerReach(this.cardSlot(i, h, hand.cards.length - 1, s.hands.length));
    play('deal', 0.6);
    if (i === 0) return this.layoutMine();
    await moveTo(v.obj, this.cardSlot(i, h, hand.cards.length - 1, s.hands.length), faceUp ? faceUpQuat(0) : faceDownQuat(0), 0.32, { arc: 0.06 });
  }

  private async dealDealer(faceUp: boolean) {
    const v = new CardView(this.draw());
    v.obj.position.copy(SHOE);
    v.obj.quaternion.copy(faceDownQuat(0.4));
    v.obj.userData.open = faceUp;
    this.stage.scene.add(v.obj);
    this.table_.push(v);
    this.dealerCards.push(v);
    this.dealerReach(this.dealerSlot(this.dealerCards.length - 1, this.dealerCards.length, faceUp));
    play('deal', 0.6);
    await this.layoutDealer();
  }

  /** ディーラーの k 枚目(n 枚中)の置き場所 */
  private dealerSlot(k: number, n: number, open: boolean) {
    const x = (k - (Math.max(n, 2) - 1) / 2) * (CARD_W + 0.012);
    return new THREE.Vector3(x, open ? TABLE_Y + D_LIFT : TABLE_Y + 0.002, D_Z);
  }

  private layoutDealer() {
    const n = this.dealerCards.length;
    return Promise.all(
      this.dealerCards.map((v) => {
        const open = !!v.obj.userData.open;
        const p = this.dealerSlot(this.dealerCards.indexOf(v), n, open);
        return moveTo(v.obj, p, open ? faceUpTilted(D_TILT) : faceDownQuat(0), 0.32, { arc: 0.06 });
      }),
    );
  }

  /** あなたの手札を手に持つように並べる */
  private layoutMine(dur = 0.32) {
    const hands = this.seats[0].hands;
    const eye = this.stage.eye;
    return Promise.all(
      hands.flatMap((hand, h) => {
        const f = this.myFrames[h];
        const x = hands.length > 1 ? (h === 0 ? -0.15 : 0.15) : 0;
        f.position.copy(eye).add(new THREE.Vector3(x, -0.2, -0.26));
        f.lookAt(eye);
        f.updateMatrixWorld();
        const slots = fanSlots(hand.cards.length, LOCAL, { radius: 0.2, step: 0.26, max: 1.1 });
        return hand.cards.map((v, k) => {
          if (v.obj.parent !== f) f.attach(v.obj);
          return moveTo(v.obj, slots[k].pos, slots[k].quat, dur, { arc: 0.04 });
        });
      }),
    );
  }

  private reachTimer = 0;
  /** ディーラーが手をのばす(少しのあいだ) */
  private dealerReach(p: THREE.Vector3) {
    const d = this.seats[DEALER].cpu;
    if (!d) return;
    d.reachTo(p.clone().setY(1.0));
    clearTimeout(this.reachTimer);
    this.reachTimer = window.setTimeout(() => d.reachTo(null), 450);
  }

  /** 並べ直す(スプリットしたとき) */
  private relayout(i: number) {
    const s = this.seats[i];
    if (i === 0) void this.layoutMine(0.3);
    else s.hands.forEach((hand, h) => hand.cards.forEach((v, k) => void moveTo(v.obj, this.cardSlot(i, h, k, s.hands.length), faceUpQuat(0), 0.3)));
    s.hands.forEach((hand, h) => {
      const p = this.cardSlot(i, h, 0, s.hands.length).addScaledVector(this.toCenter(i), -0.13).setY(TABLE_Y + 0.001);
      void moveTo(hand.pile, p, hand.pile.quaternion, 0.3);
    });
  }

  // ---------- チップ ----------

  private async putBet(i: number, hand: Hand, x: number) {
    const s = this.seats[i];
    s.stack -= x;
    s.stackPile.setAmount(s.stack);
    hand.bet += x;
    const fly = new Pile(x);
    fly.position.copy(s.stackPile.position);
    this.stage.scene.add(fly);
    this.chips.piles.add(fly);
    play('chip', 0.6);
    await moveTo(fly, hand.pile.position, hand.pile.quaternion, 0.35, { arc: 0.05 });
    this.chips.piles.delete(fly);
    fly.removeFromParent();
    hand.pile.addAmount(x);
  }

  /** from(山)の x 点を to(山)へ飛ばす */
  private async fly(from: Pile, to: Pile, x: number, dur = 0.45) {
    if (x <= 0) return;
    from.addAmount(-x);
    const f = new Pile(x);
    f.position.copy(from.position);
    this.stage.scene.add(f);
    this.chips.piles.add(f);
    play('chip', 0.6);
    await moveTo(f, to.position, to.quaternion, dur, { arc: 0.05 });
    this.chips.piles.delete(f);
    f.removeFromParent();
    to.addAmount(x);
  }

  private newHand(i: number): Hand {
    const pile = new Pile();
    pile.position.copy(SPOT[i]);
    this.stage.scene.add(pile);
    this.chips.piles.add(pile);
    return { cards: [], bet: 0, pile, done: false, doubled: false, splitAces: false, result: '' };
  }

  // ---------- 1回の勝負 ----------

  async play() {
    this.running = true;
    ui.hideResult();
    // 前の回のカードを捨て札へ
    await this.sweep();
    this.show(true);
    this.round++;
    // 残高(ポーカーと共通)
    const bank = loadBank();
    const refilled: string[] = [];
    for (const i of ORDER) {
      const s = this.seats[i];
      for (const h of s.hands) {
        h.pile.removeFromParent();
        this.chips.piles.delete(h.pile);
      }
      s.hands = [];
      s.said = '';
      s.stack = s.cpu ? bank.cpus[s.cpu.key] ?? START : bank.me;
      if (s.stack < MIN_BET) {
        s.stack = START;
        refilled.push(s.name);
      }
      s.stackPile.setAmount(s.stack);
    }
    for (const s of this.seats) s.cpu?.clearExpr();
    this.dealerCards = [];
    this.lookAll(this.stage.eye);
    if (refilled.length) {
      ui.say(`${refilled.join('・')}がチップを ${START} 点補充しました`);
      await wait(1.2);
    }
    // シュー(4デッキ)。残りが4分の1を切ったら混ぜ直す
    if (this.shoe.length < 52 * DECKS * 0.25) {
      this.shoe = shuffle(Array.from({ length: 52 * DECKS }, (_, k) => k % 52));
      ui.say('カードを混ぜ直します');
      play('shuffle');
      this.buildShoe();
      await wait(1.0);
    }

    // 賭ける
    this.turn = 0;
    ui.say('賭ける額を決めてください', 'turn');
    const myBet = await ui.bjBet({ stack: this.seats[0].stack, last: Math.min(this.lastBet, this.seats[0].stack), min: MIN_BET, max: Math.min(MAX_BET, this.seats[0].stack) });
    this.lastBet = myBet;
    ui.say('');
    this.turn = -1;
    for (const i of ORDER) {
      const s = this.seats[i];
      const hand = this.newHand(i);
      s.hands.push(hand);
      const bet = i === 0 ? myBet : this.cpuBet(s);
      await this.putBet(i, hand, bet);
      s.said = '';
    }

    // 配る: 客に1枚ずつ、ディーラーに1枚(表)、もう1周、ディーラーに伏せて1枚
    for (let r = 0; r < 2; r++) {
      for (const i of ORDER) await this.dealTo(i, 0);
      await this.dealDealer(r === 0);
    }
    await wait(0.3);
    const up = this.dealerCards[0].id;
    const upv = up % 13 === 0 ? 11 : pts(up);
    for (const i of ORDER) {
      const s = this.seats[i];
      if (isBJ(s.hands[0].cards.map((v) => v.id))) {
        s.said = 'ブラックジャック！';
        s.cpu?.express('happy', 0.9, 2.5);
        if (i === 0) ui.say('ブラックジャック！', 'turn');
      }
    }

    // ディーラーがブラックジャックか確かめる(表が A か 10)
    let dealerBJ = false;
    if (upv >= 10) {
      ui.say('ディーラーが伏せたカードを確かめます');
      this.seats[DEALER].cpu?.lookGoal.copy(this.dealerCards[1].obj.position);
      await wait(1.0);
      dealerBJ = isBJ(this.dealerIds(false));
      if (dealerBJ) {
        await this.reveal();
        ui.say('ディーラーのブラックジャック', 'warn');
        this.seats[DEALER].cpu?.express('happy', 0.8, 2.5);
        await wait(1.0);
      }
    }

    // 客の番
    if (!dealerBJ) {
      for (const i of ORDER) {
        const s = this.seats[i];
        for (let h = 0; h < s.hands.length; h++) await this.playHand(i, h, upv);
      }
    }
    this.turn = -1;

    // ディーラーの番(誰かがバストせずに残っていれば引く)
    const anyLive = ORDER.some((i) => this.seats[i].hands.some((h) => handValue(h.cards.map((v) => v.id)).total <= 21 && !isBJ(h.cards.map((v) => v.id))));
    if (!dealerBJ) {
      this.turn = DEALER;
      await this.reveal();
      await wait(0.5);
      while (anyLive && handValue(this.dealerIds(false)).total < 17) {
        await this.dealDealer(true);
        await wait(0.45);
      }
      const dv = handValue(this.dealerIds(false)).total;
      ui.say(dv > 21 ? `ディーラーは ${dv} でバスト！` : `ディーラーは ${dv}`, dv > 21 ? 'turn' : 'normal');
      if (dv > 21) this.seats[DEALER].cpu?.express(Math.random() < 0.5 ? 'surprised' : 'sad', 0.7, 2);
      this.turn = -1;
      await wait(0.9);
    }

    await this.settle(dealerBJ);
    this.save();
    this.running = false;
  }

  /** 伏せたカードを表にする */
  private async reveal() {
    const v = this.dealerCards[1];
    if (!v || v.obj.userData.open) return;
    v.obj.userData.open = true;
    play('place', 0.7);
    await this.layoutDealer();
  }

  private buildShoe() {
    for (const v of this.shoeViews) v.obj.removeFromParent();
    this.shoeViews = [];
    for (let k = 0; k < 14; k++) {
      const v = new CardView(0);
      v.obj.position.copy(SHOE).setY(TABLE_Y + 0.002 + k * 0.0012);
      v.obj.quaternion.copy(faceDownQuat(0.4));
      this.stage.scene.add(v.obj);
      this.shoeViews.push(v);
    }
  }

  private cpuBet(s: Seat) {
    const base = s.stack >= 600 ? 50 : s.stack >= 200 ? 20 : 10;
    const r = Math.random();
    const bet = r < 0.2 ? base * 2 : r < 0.3 ? base / 2 : base;
    return Math.max(MIN_BET, Math.min(MAX_BET, s.stack, Math.round(bet / 10) * 10));
  }

  private lookAll(p: THREE.Vector3) {
    for (const s of this.seats) s.cpu?.lookGoal.copy(p);
  }

  /** 1つの手を最後まで(ヒット・スタンド・ダブル・スプリット) */
  private async playHand(i: number, h: number, upv: number) {
    const s = this.seats[i];
    const hand = s.hands[h];
    if (isBJ(hand.cards.map((v) => v.id)) && s.hands.length === 1) return;
    this.turn = i;
    const at = this.cardSlot(i, h, 0, s.hands.length);
    this.lookAll(at);
    while (!hand.done) {
      const ids = hand.cards.map((v) => v.id);
      const { total } = handValue(ids);
      if (total >= 21 || hand.splitAces) break;
      const canDouble = ids.length === 2 && s.stack >= hand.bet;
      const canSplit = ids.length === 2 && s.hands.length === 1 && pts(ids[0]) === pts(ids[1]) && s.stack >= hand.bet;
      let mv: Move;
      if (i === 0) {
        ui.say(s.hands.length > 1 ? `あなたの番（${h + 1}つ目の手）：${this.valueText(ids)}` : `あなたの番：${this.valueText(ids)}`, 'turn');
        mv = await ui.bjAct({ canDouble, canSplit });
        ui.say('');
      } else {
        ui.say(`${s.name}の番：${this.valueText(ids)}`);
        await wait(0.6 + Math.random() * 0.6);
        mv = basic(ids, upv, canDouble, canSplit);
      }
      const label = { hit: 'ヒット', stand: 'スタンド', double: 'ダブル', split: 'スプリット' }[mv];
      s.said = label;
      if (i !== 0) ui.say(`${s.name}：${label}`);
      if (mv === 'stand') break;
      if (mv === 'hit') {
        await this.dealTo(i, h);
      } else if (mv === 'double') {
        await this.putBet(i, hand, hand.bet);
        hand.doubled = true;
        await this.dealTo(i, h);
        break;
      } else {
        // スプリット: 2枚目を新しい手へ
        const nh = this.newHand(i);
        s.hands.push(nh);
        nh.cards.push(hand.cards.pop()!);
        this.relayout(i);
        await wait(0.3);
        await this.putBet(i, nh, hand.bet);
        const aces = ids[0] % 13 === 0;
        hand.splitAces = nh.splitAces = aces;
        await this.dealTo(i, 0);
        await this.dealTo(i, 1);
        if (aces) break;
        continue;
      }
      await wait(0.25);
    }
    const t = handValue(hand.cards.map((v) => v.id)).total;
    if (t > 21) {
      s.said = 'バスト';
      ui.say(i === 0 ? `${t} でバスト…` : `${s.name}は ${t} でバスト`, i === 0 ? 'warn' : 'normal');
      if (s.cpu && Math.random() > (POKER_FACE[s.cpu.key] ?? 0.5) - 0.2) s.cpu.express('sad', 0.6, 1.6);
      // バストした賭けは、すぐにディーラーへ
      await this.fly(hand.pile, this.tray, hand.pile.amount);
      hand.result = 'バスト';
      await wait(0.5);
    }
    hand.done = true;
  }

  private async settle(dealerBJ: boolean) {
    const d = handValue(this.dealerIds(false)).total;
    const rows: { place: string; name: string; me: boolean; lose: boolean }[] = [];
    let myNet = 0;
    for (const i of ORDER) {
      const s = this.seats[i];
      let net = 0;
      const notes: string[] = [];
      for (const hand of s.hands) {
        const ids = hand.cards.map((v) => v.id);
        const t = handValue(ids).total;
        const bj = isBJ(ids) && s.hands.length === 1;
        let get = 0; // 賭けた額を含めて戻ってくる額
        let res: string;
        if (hand.result === 'バスト') res = 'バスト';
        else if (bj && !dealerBJ) {
          get = hand.bet + Math.floor((hand.bet * 3) / 2);
          res = 'ブラックジャック';
        } else if (dealerBJ) {
          get = bj ? hand.bet : 0;
          res = bj ? '引き分け' : '負け';
        } else if (d > 21 || t > d) {
          get = hand.bet * 2;
          res = '勝ち';
        } else if (t === d) {
          get = hand.bet;
          res = '引き分け';
        } else res = '負け';
        hand.result = res;
        notes.push(res);
        net += get - hand.bet;
        // チップを動かす
        if (get > hand.bet) await this.fly(this.tray, hand.pile, get - hand.bet, 0.4);
        else if (get < hand.bet && hand.pile.amount > 0) await this.fly(hand.pile, this.tray, hand.pile.amount - get, 0.4);
        if (hand.pile.amount > 0) {
          const back = hand.pile.amount;
          await this.fly(hand.pile, s.stackPile, back, 0.4);
          s.stack += back;
        }
      }
      s.said = notes.join('・');
      if (s.cpu) {
        if (net > 0) s.cpu.express('happy', 0.85, 3);
        else if (net < 0) s.cpu.express(Math.random() < 0.6 ? 'sad' : 'angry', 0.6, 2.5);
      }
      if (i === 0) myNet = net;
      rows.push({ place: net > 0 ? `+${net}` : `${net}`, name: `${s.name}（${notes.join('・')}）`, me: i === 0, lose: net < 0 });
    }
    const dealer = this.seats[DEALER];
    if (myNet < 0) dealer.cpu?.express('happy', 0.6, 2.5);
    else if (myNet > 0) dealer.cpu?.express('relaxed', 0.5, 2.5);
    this.lookAll(this.stage.eye);
    // ディーラーの手を結果の一覧にも
    const dIds = this.dealerIds(false);
    rows.push({ place: '', name: `ディーラー：${isBJ(dIds) ? 'ブラックジャック' : d > 21 ? `${d} バスト` : d}`, me: false, lose: false });
    const title = myNet > 0 ? `+${myNet} 点の勝ち！` : myNet < 0 ? `${myNet} 点` : '±0（引き分け）';
    const busted = this.seats[0].stack < MIN_BET ? '\nチップがなくなりました。次の回で 1000 点を補充します' : '';
    ui.say(this.seats[0].hands.map((h) => h.result).join('・') || '');
    ui.result(rows, title + busted, { again: '次の回', note: `あなたのチップ：${this.seats[0].stack.toLocaleString()} 点`, compact: true });
  }

  /** 卓の上のカードを捨て札へ */
  private async sweep() {
    if (!this.table_.length) return;
    play('shove', 0.5);
    const list = this.table_;
    this.table_ = [];
    await Promise.all(
      list.map((v, k) => {
        this.discards.push(v);
        if (v.obj.parent !== this.stage.scene) {
          this.stage.scene.attach(v.obj);
          v.obj.scale.setScalar(1);
        }
        const p = DISCARD.clone().setY(TABLE_Y + 0.002 + this.discards.length * 0.0004);
        return moveTo(v.obj, p, faceDownQuat(-0.4), 0.35, { arc: 0.05, delay: k * 0.015 });
      }),
    );
    // 捨て札は見た目だけなので、多すぎたら下の方を消す
    while (this.discards.length > 40) this.discards.shift()!.obj.removeFromParent();
  }
}
