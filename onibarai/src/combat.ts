// 戦闘のしくみ(カードを使う・敵が動く・状態異常など)
import { CARDS, type CardDef } from './cards';
import { ENEMIES, type Intent } from './enemies';
import { RELICS } from './relics';
import type { Run, CardInst } from './run';
import { shuffle, randInt } from './rng';

export type StatusKey =
  | 'str' | 'dex' | 'weak' | 'vuln' | 'poison' | 'thorns' | 'metal'
  | 'flameGen' | 'ritual' | 'energyGen' | 'foxfire' | 'nextEnergy' | 'keepBlock' | 'drawGen';

export const STATUS_INFO: Record<StatusKey, { name: string; icon: string; debuff?: boolean; desc: (n: number) => string }> = {
  str: { name: '力', icon: '💪', desc: (n) => `攻撃のダメージが ${n} 増える` },
  dex: { name: '敏捷', icon: '🦶', desc: (n) => `カードで得るブロックが ${n} 増える` },
  weak: { name: '弱体', icon: '🥀', debuff: true, desc: (n) => `与える攻撃ダメージが 25% 減る(残り${n}ターン)` },
  vuln: { name: '脆弱', icon: '💔', debuff: true, desc: (n) => `受ける攻撃ダメージが 50% 増える(残り${n}ターン)` },
  poison: { name: '毒', icon: '☠️', debuff: true, desc: (n) => `ターンのはじめに ${n} ダメージを受け、毒が 1 減る` },
  thorns: { name: '棘', icon: '🌵', desc: (n) => `攻撃を受けるたび、相手に ${n} ダメージ` },
  metal: { name: '不動', icon: '🗿', desc: (n) => `ターンの終わりにブロック ${n} を得る` },
  flameGen: { name: '鬼火の加護', icon: '🏮', desc: (n) => `ターンのはじめに 灯 +${n}` },
  ritual: { name: '鬼神化', icon: '😈', desc: (n) => `ターンのはじめに 力 +${n}` },
  energyGen: { name: '無限の灯', icon: '♾️', desc: (n) => `ターンのはじめに エネルギー +${n}` },
  foxfire: { name: '狐の嫁入り', icon: '🦊', desc: (n) => `カードを使うたび、ランダムな敵に ${n} ダメージ` },
  nextEnergy: { name: '結界', icon: '🔷', desc: (n) => `次のターンのはじめに エネルギー +${n}` },
  keepBlock: { name: '残心', icon: '🛡️', desc: () => `ブロックがターンの終わりに消えない` },
  drawGen: { name: '宝珠', icon: '🔮', desc: (n) => `ターンのはじめに ${n} 枚多く引く` },
};

export interface Fighter {
  hp: number;
  maxHp: number;
  block: number;
  st: Partial<Record<StatusKey, number>>;
}

export interface EnemyInst extends Fighter {
  uid: number;
  id: string;
  name: string;
  art: string;
  intent: Intent | null;
  turn: number;
  dead: boolean;
  mem: Record<string, number>;
}

export type FxKind = 'dmg' | 'block' | 'heal' | 'buff' | 'debuff' | 'flame';
export interface FX { target: 'p' | number; text: string; kind: FxKind }

export class Combat {
  p: Fighter & { energy: number; maxEnergy: number };
  enemies: EnemyInst[] = [];
  draw: CardInst[] = [];
  hand: CardInst[] = [];
  discard: CardInst[] = [];
  exhausted: CardInst[] = [];
  flame = 0;
  turn = 0;
  playedThisTurn = 0;
  attacksThisTurn = 0;
  fx: FX[] = [];
  result: 'win' | 'lose' | null = null;
  phase: 'player' | 'enemy' = 'player';
  private enemyUid = 1;

  constructor(public run: Run, enemyIds: string[], public kind: 'normal' | 'elite' | 'boss') {
    this.p = { hp: run.hp, maxHp: run.maxHp, block: 0, st: {}, energy: 0, maxEnergy: 3 };
    for (const r of run.relics) if (RELICS[r]?.energy) this.p.maxEnergy += RELICS[r].energy!;
    for (const id of enemyIds) this.addEnemy(id);
    this.draw = shuffle(run.deck.map((c) => ({ ...c })));
    this.startPlayerTurn();
  }

  addEnemy(id: string) {
    const d = ENEMIES[id];
    const hp = randInt(d.hp[0], d.hp[1]) + (this.run.act === 2 ? (d.act2Bonus ?? 0) : 0);
    this.enemies.push({
      uid: this.enemyUid++, id, name: d.name, art: d.art, hp, maxHp: hp, block: 0, st: {},
      intent: null, turn: 0, dead: false, mem: {},
    });
  }

  get alive() { return this.enemies.filter((e) => !e.dead); }

  // ---- ダメージの計算 ----
  playerAtk(base: number, t: Fighter | null) {
    let d = base + (this.p.st.str ?? 0);
    if (this.p.st.weak) d *= 0.75;
    if (t?.st.vuln) d *= 1.5;
    return Math.max(0, Math.floor(d));
  }
  enemyAtk(e: EnemyInst, base: number) {
    let d = base + (e.st.str ?? 0);
    if (e.st.weak) d *= 0.75;
    if (this.p.st.vuln) d *= 1.5;
    return Math.max(0, Math.floor(d));
  }
  blockAmt(base: number) { return Math.max(0, base + (this.p.st.dex ?? 0)); }

  private damage(t: Fighter, amt: number, key: 'p' | number) {
    const blocked = Math.min(t.block, amt);
    t.block -= blocked;
    const rest = amt - blocked;
    t.hp = Math.max(0, t.hp - rest);
    this.fx.push({ target: key, text: rest > 0 ? `-${rest}` : '防御', kind: rest > 0 ? 'dmg' : 'block' });
    return rest;
  }

  // ---- カードから呼ぶ ----
  /** 敵 t に base ダメージを times 回。与えた(ブロック後の)合計を返す */
  hit(t: EnemyInst | null, base: number, times = 1) {
    let total = 0;
    for (let i = 0; i < times; i++) {
      if (!t || t.dead) t = this.randomEnemy();
      if (!t) break;
      total += this.damage(t, this.playerAtk(base, t), t.uid);
      if (t.st.thorns) this.selfDamage(t.st.thorns);
      this.checkDeath(t);
      if (this.result) break;
    }
    return total;
  }
  hitAll(base: number, times = 1) {
    for (let i = 0; i < times; i++) for (const e of this.alive) this.hit(e, base);
  }
  /** 力や弱体の影響を受けないダメージ */
  pure(t: EnemyInst, amt: number) {
    if (t.dead) return;
    this.damage(t, amt, t.uid);
    this.checkDeath(t);
  }
  block(n: number) {
    const b = this.blockAmt(n);
    this.p.block += b;
    if (b > 0) this.fx.push({ target: 'p', text: `+${b}🛡`, kind: 'block' });
  }
  apply(t: Fighter, key: StatusKey, n: number, target: 'p' | number) {
    t.st[key] = (t.st[key] ?? 0) + n;
    const info = STATUS_INFO[key];
    this.fx.push({ target, text: `${info.name}${n > 0 ? '+' : ''}${n}`, kind: info.debuff ? 'debuff' : 'buff' });
  }
  applyE(t: EnemyInst | null, key: StatusKey, n: number) { if (t && !t.dead) this.apply(t, key, n, t.uid); }
  applyAll(key: StatusKey, n: number) { for (const e of this.alive) this.applyE(e, key, n); }
  applyP(key: StatusKey, n: number) { this.apply(this.p, key, n, 'p'); }
  addFlame(n: number) {
    this.flame += n;
    this.fx.push({ target: 'p', text: `灯+${n}`, kind: 'flame' });
  }
  takeFlame() { const n = this.flame; this.flame = 0; return n; }
  gainEnergy(n: number) { this.p.energy += n; }
  heal(n: number) {
    const h = Math.min(n, this.p.maxHp - this.p.hp);
    this.p.hp += h;
    if (h > 0) this.fx.push({ target: 'p', text: `+${h}`, kind: 'heal' });
  }
  selfDamage(n: number) {
    this.damage(this.p, n, 'p');
    this.checkLose();
  }
  randomEnemy() { const a = this.alive; return a.length ? a[randInt(0, a.length - 1)] : null; }

  drawCards(n: number) {
    for (let i = 0; i < n; i++) {
      if (this.hand.length >= 10) break;
      if (this.draw.length === 0) {
        if (this.discard.length === 0) break;
        this.draw = shuffle(this.discard);
        this.discard = [];
      }
      this.hand.push(this.draw.pop()!);
    }
  }

  checkDeath(e: EnemyInst) {
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      e.block = 0;
      this.run.stats.kills++;
      ENEMIES[e.id].onDeath?.(this, e);
      if (this.alive.length === 0) this.win();
    }
  }
  checkLose() {
    if (this.p.hp <= 0 && !this.result) this.result = 'lose';
  }
  win() {
    if (this.result) return;
    this.result = 'win';
    for (const r of this.run.relics) RELICS[r]?.onVictory?.(this);
  }

  // ---- カードを使う ----
  cost(c: CardInst) { const d = CARDS[c.id]; return c.up && d.upCost !== undefined ? d.upCost : d.cost; }
  canPlay(c: CardInst) {
    const d = CARDS[c.id];
    if (d.unplayable) return false;
    return this.phase === 'player' && !this.result && this.cost(c) <= this.p.energy;
  }

  play(uid: number, target: EnemyInst | null) {
    const i = this.hand.findIndex((c) => c.uid === uid);
    if (i < 0) return false;
    const c = this.hand[i];
    if (!this.canPlay(c)) return false;
    const d: CardDef = CARDS[c.id];
    if (d.target === 'enemy' && (!target || target.dead)) target = this.alive[0] ?? null;
    this.p.energy -= this.cost(c);
    this.hand.splice(i, 1);
    this.playedThisTurn++;
    if (d.type === 'attack') this.attacksThisTurn++;
    d.play({ c: this, t: target, up: c.up });
    if (d.type === 'power') { /* 能力カードは場に残る(捨て札に行かない) */ }
    else if (d.exhaust === true || (d.exhaust === 'base' && !c.up)) this.exhausted.push(c);
    else this.discard.push(c);
    // 使ったあとに働くもの
    if (!this.result && this.p.st.foxfire) {
      const t = this.randomEnemy();
      if (t) this.pure(t, this.p.st.foxfire);
    }
    for (const r of this.run.relics) if (!this.result) RELICS[r]?.onCardPlayed?.(this, d);
    return true;
  }

  // ---- ターンの流れ ----
  startPlayerTurn() {
    this.turn++;
    this.phase = 'player';
    this.playedThisTurn = 0;
    this.attacksThisTurn = 0;
    if (!this.p.st.keepBlock) this.p.block = 0;
    this.tickPoison(this.p, 'p');
    if (this.result) return;
    this.p.energy = this.p.maxEnergy;
    if (this.turn === 1) for (const r of this.run.relics) RELICS[r]?.onCombatStart?.(this);
    const st = this.p.st;
    if (st.nextEnergy) { this.p.energy += st.nextEnergy; delete st.nextEnergy; }
    if (st.energyGen) this.p.energy += st.energyGen;
    if (st.flameGen) this.addFlame(st.flameGen);
    if (st.ritual) this.applyP('str', st.ritual);
    for (const r of this.run.relics) RELICS[r]?.onTurnStart?.(this);
    let n = 5 + (st.drawGen ?? 0);
    if (this.turn === 1) for (const r of this.run.relics) n += RELICS[r]?.firstTurnDraw ?? 0;
    this.drawCards(n);
    for (const e of this.alive) this.chooseIntent(e);
  }

  chooseIntent(e: EnemyInst) {
    e.intent = ENEMIES[e.id].ai(e, this);
    e.turn++;
  }

  /** プレイヤーのターンを終える(手札を捨てる)。このあと敵が 1 体ずつ動く */
  endPlayerTurn() {
    if (this.p.st.metal) this.block(this.p.st.metal);
    this.discard.push(...this.hand.filter((c) => !CARDS[c.id].ethereal));
    this.exhausted.push(...this.hand.filter((c) => CARDS[c.id].ethereal));
    this.hand = [];
    this.decay(this.p);
    this.phase = 'enemy';
  }

  /** 敵 1 体のターン */
  enemyAct(e: EnemyInst) {
    if (e.dead || this.result) return;
    e.block = 0;
    this.tickPoison(e, e.uid);
    if (e.dead || this.result) return;
    e.intent?.act(this, e);
    this.decay(e);
  }

  /** 敵が攻撃する */
  enemyHit(e: EnemyInst, base: number) {
    if (e.dead || this.result) return;
    this.damage(this.p, this.enemyAtk(e, base), 'p');
    if (this.p.st.thorns) this.pure(e, this.p.st.thorns);
    this.checkLose();
  }
  enemyBlock(e: EnemyInst, n: number) {
    e.block += n;
    this.fx.push({ target: e.uid, text: `+${n}🛡`, kind: 'block' });
  }

  private tickPoison(f: Fighter, key: 'p' | number) {
    const n = f.st.poison ?? 0;
    if (n <= 0) return;
    f.hp = Math.max(0, f.hp - n);
    this.fx.push({ target: key, text: `☠-${n}`, kind: 'debuff' });
    f.st.poison = n - 1;
    if (!f.st.poison) delete f.st.poison;
    if (key === 'p') this.checkLose();
    else this.checkDeath(f as EnemyInst);
  }
  private decay(f: Fighter) {
    for (const k of ['weak', 'vuln'] as const) {
      if (f.st[k]) { f.st[k]!--; if (!f.st[k]) delete f.st[k]; }
    }
  }
}
