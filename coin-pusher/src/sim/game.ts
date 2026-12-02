// ゲーム本体(描画・DOM 非依存)。ブラウザとバランス用シミュレーションの両方で動く。
import type RAPIER from '@dimforge/rapier3d-compat';
import { FIELD, PhysicsField, type R } from './physics.ts';
import { COINS, SHOP_COIN_IDS, type CoinId } from './coins.ts';
import { CHARMS, CHARM_IDS, MAX_CHARMS, type CharmId } from './charms.ts';
import { Rng } from './rng.ts';

export const TOTAL_STAGES = 12;

export type BossId = 'narrow' | 'rusty' | 'cursed' | 'sealed' | 'hourglass' | 'deflation';
export const BOSSES: Record<BossId, { name: string; desc: string }> = {
  narrow: { name: '狭き門', desc: '側壁が大きく後退し、横落ちが増える。' },
  rusty: { name: '錆びたプッシャー', desc: 'プッシャーの押し出し幅が半分になる。' },
  cursed: { name: '呪いの混入', desc: '投下列に呪いコインが6枚混ざる。' },
  sealed: { name: '封印チェッカー', desc: 'チェッカーが作動しない(スロット抽選なし)。' },
  hourglass: { name: '砂時計', desc: '投下数-10(ノルマは2割減)。' },
  deflation: { name: 'デフレ', desc: 'このステージ中、銅貨の価値が0になる。' },
};
const BOSS_IDS = Object.keys(BOSSES) as BossId[];

export type SlotSymbol = 'seven' | 'bar' | 'bell' | 'cherry' | 'star' | 'blank';
export interface SlotSpin {
  reels: [SlotSymbol, SlotSymbol, SlotSymbol];
  win: SlotSymbol | null;
  reach: boolean;
  duration: number;
}

export interface CoinEntity {
  id: number;
  type: CoinId;
  body: RAPIER.RigidBody;
  born: number;
  landed: boolean;
  landedAt: number;
  growth: number;
  lastCycle: number;
  prevY: number;
  checked: boolean;
  /** プレイヤーが投下したもの(チェッカー判定対象) */
  dropped: boolean;
  /** ウォームアップ中に生成したハウスコイン */
  house: boolean;
}

export type GameEvent =
  | { t: 'score'; type: CoinId; pts: number; x: number; combo: number; mult: number }
  | { t: 'lost'; type: CoinId; x: number; z: number; saved: boolean }
  | { t: 'land'; type: CoinId; speed: number; x: number; y: number; z: number }
  | { t: 'drop'; type: CoinId; x: number }
  | { t: 'checker'; x: number }
  | { t: 'slotStart'; spin: SlotSpin }
  | { t: 'slotEnd'; spin: SlotSpin }
  | { t: 'fever'; until: number }
  | { t: 'bomb'; x: number; y: number; z: number }
  | { t: 'shatter'; x: number; y: number; z: number }
  | { t: 'split'; x: number; y: number; z: number }
  | { t: 'jackpot'; coins: number }
  | { t: 'quota' }
  | { t: 'newType'; type: CoinId; bonus: number }
  | { t: 'bonus'; pts: number; label: string }
  | { t: 'settle' }
  | { t: 'extend' }
  | { t: 'stageEnd'; cleared: boolean };

export type Phase = 'idle' | 'play' | 'settle' | 'result' | 'shop' | 'over' | 'win';

export type ShopItem =
  | { kind: 'coin'; coin: CoinId; price: number; sold: boolean }
  | { kind: 'charm'; charm: CharmId; price: number; sold: boolean }
  | { kind: 'level'; coin: CoinId; price: number; sold: boolean };

export interface RunState {
  seed: number;
  stage: number;
  chips: number;
  bag: CoinId[];
  levels: Partial<Record<CoinId, number>>;
  charms: CharmId[];
  ascension: number;
  jp: number;
  slotStock: number;
  removeCost: number;
  bosses: Record<number, BossId>;
  stats: { totalPts: number; bestCombo: number; jackpots: number; bestStageScore: number; coinsScored: number };
}

export interface StageState {
  quota: number;
  drops: number;
  dropsUsed: number;
  score: number;
  queue: CoinId[];
  typesScored: Set<CoinId>;
  boss: BossId | null;
  quotaHit: boolean;
  settleT: number;
  settleTotal: number;
}

export interface Reward {
  base: number;
  drops: number;
  overflow: number;
  interest: number;
  total: number;
}

export interface SavedCoin {
  t: CoinId;
  p: [number, number, number];
  q: [number, number, number, number];
  g: number;
}

export interface SaveData {
  v: 1;
  run: RunState;
  coins: SavedCoin[];
  shop: ShopItem[];
  rerollCost: number;
  rngState: number;
  pusherTime: number;
}

export function quotaFor(stage: number, asc: number): number {
  let q = 20 * Math.pow(1.45, Math.min(stage, 6) - 1) * Math.pow(1.6, Math.max(0, stage - 6));
  if (stage > TOTAL_STAGES) q *= Math.pow(1.25, stage - TOTAL_STAGES);
  if (stage % 3 === 0) q *= 1.2;
  if (asc >= 1) q *= 1.15;
  if (asc >= 5) q *= 1.15;
  const mag = q < 100 ? 1 : q < 1000 ? 5 : 10;
  return Math.round(q / mag) * mag;
}

export const isBossStage = (stage: number) => stage % 3 === 0;

export class Game {
  readonly phys: PhysicsField;
  coins = new Map<number, CoinEntity>();
  events: GameEvent[] = [];
  phase: Phase = 'idle';
  run!: RunState;
  stage!: StageState;
  rng: Rng;
  time = 0;
  private nextId = 1;
  private acc = 0;
  // スコア演出系
  combo = 0;
  lastScoreT = -99;
  feverUntil = 0;
  checkerX = 0;
  // スロット
  spinning: SlotSpin | null = null;
  private spinEnd = 0;
  // 遅延スポーン(コインレイン等)
  private spawnQueue: { at: number; type: CoinId; x: number; y: number; z: number; dropped: boolean }[] = [];
  private bombs: { coin: number; at: number }[] = [];
  private lastDropT = -1;
  shop: ShopItem[] = [];
  rerollCost = 1;
  unlocked: Set<string>;
  /** 自動プレイ等で使うためのフック */
  silent = false;

  constructor(RAPIER: R, unlocked: Set<string> = new Set(), seed = (Math.random() * 2 ** 31) | 0) {
    this.phys = new PhysicsField(RAPIER);
    this.unlocked = unlocked;
    this.rng = new Rng(seed);
  }

  // ───────────── ラン開始 ─────────────
  newRun(ascension = 0, seed = (Math.random() * 2 ** 31) | 0) {
    this.rng = new Rng(seed);
    const bag: CoinId[] = [];
    for (let i = 0; i < 9; i++) bag.push('bronze');
    for (let i = 0; i < 4; i++) bag.push('silver');
    bag.push('bomb', 'lucky');
    if (ascension >= 5) bag.push('curse', 'curse');
    const bosses: Record<number, BossId> = {};
    for (let s = 3; s <= 60; s += 3) bosses[s] = this.rng.pick(BOSS_IDS);
    this.run = {
      seed, stage: 1, chips: 4, bag, levels: {}, charms: [], ascension, jp: 0, slotStock: 0, removeCost: 2, bosses,
      stats: { totalPts: 0, bestCombo: 0, jackpots: 0, bestStageScore: 0, coinsScored: 0 },
    };
  }

  /** 盤面にハウスコインを敷き詰めて落ち着かせる(同期)。チャンクに分けたい場合は warmupSteps を使う */
  fillField() {
    for (const c of [...this.coins.values()]) this.removeCoin(c);
    for (let i = 0; i < 110; i++) {
      const x = (Math.random() - 0.5) * 8.6;
      const z = -1.2 + Math.random() * 4.8;
      const y = 0.3 + (i % 4) * 0.35 + Math.random() * 0.2;
      this.spawnCoin('bronze', x, y, z, false, true);
    }
    for (let i = 0; i < 26; i++) {
      const x = (Math.random() - 0.5) * 8.6;
      const z = FIELD.wallZ + 0.8 + Math.random() * 1.6;
      this.spawnCoin('bronze', x, FIELD.pusherTopY + 0.3 + (i % 2) * 0.3, z, false, true);
    }
  }

  warmupSteps(n: number) {
    for (let i = 0; i < n; i++) {
      this.phys.step();
      for (const c of [...this.coins.values()]) {
        const p = c.body.translation();
        if (p.y < FIELD.lostY) this.removeCoin(c);
      }
    }
  }

  // ───────────── ステージ ─────────────
  startStage() {
    const run = this.run;
    const s = run.stage;
    const boss = isBossStage(s) ? run.bosses[s] : null;
    let drops = 30;
    if (this.has('magazine')) drops += 6;
    if (run.ascension >= 2) drops -= 3;
    let quota = quotaFor(s, run.ascension);
    if (boss === 'hourglass') {
      drops -= 10;
      quota = Math.round(quota * 0.8);
    }
    const queue = this.buildQueue(drops, boss);
    this.stage = {
      quota, drops, dropsUsed: 0, score: 0, queue, typesScored: new Set(), boss, quotaHit: false, settleT: 0, settleTotal: 0,
    };
    this.combo = 0;
    this.feverUntil = 0;
    this.applyFieldMods();
    this.phase = 'play';
  }

  private buildQueue(drops: number, boss: BossId | null): CoinId[] {
    const q: CoinId[] = [];
    while (q.length < drops) q.push(...this.rng.shuffle([...this.run.bag]));
    q.length = drops;
    let curses = boss === 'cursed' ? 6 : 0;
    if (boss && this.run.ascension >= 3) curses += 3;
    for (let i = 0; i < curses; i++) q[2 + this.rng.int(drops - 2)] = 'curse';
    return q;
  }

  applyFieldMods() {
    const boss = this.phase === 'shop' ? null : this.stage?.boss ?? null;
    let wallEnd = FIELD.sideWallEndZ;
    if (this.has('sideWall')) wallEnd = FIELD.frontZ - 0.15;
    if (boss === 'narrow') wallEnd = -2.2;
    let stroke = 1;
    if (this.has('longStroke')) stroke *= 1.35;
    if (boss === 'rusty') stroke *= 0.5;
    this.phys.setOptions({ sideWallEndZ: wallEnd, stroke });
  }

  has(c: CharmId) {
    return this.run?.charms.includes(c) ?? false;
  }

  get dropsLeft() {
    return this.stage.drops - this.stage.dropsUsed;
  }

  get feverMult() {
    return this.time < this.feverUntil ? (this.has('feverPlus') ? 3 : 2) : 1;
  }

  get comboMult() {
    const cap = this.has('comboKing') ? 6 : 3;
    return Math.min(cap, 1 + Math.max(0, this.combo - 1) * 0.05);
  }

  get checkerWidth() {
    return this.has('wideChecker') ? 2.6 : 1.5;
  }

  get checkerActive() {
    return this.stage?.boss !== 'sealed';
  }

  /** プレイヤーの投下 */
  drop(x: number): boolean {
    if (this.phase !== 'play' || this.dropsLeft <= 0) return false;
    if (this.time - this.lastDropT < 0.14) return false;
    this.lastDropT = this.time;
    const type = this.stage.queue[this.stage.dropsUsed];
    this.stage.dropsUsed++;
    x = clamp(x, -FIELD.halfW + 0.75, FIELD.halfW - 0.75);
    this.spawnCoin(type, x, FIELD.dropY, FIELD.dropZ + (Math.random() - 0.5) * 0.5, true);
    this.emit({ t: 'drop', type, x });
    if (this.has('twinDrop') && this.stage.dropsUsed % 5 === 0) {
      this.spawnQueue.push({ at: this.time + 0.18, type: 'bronze', x: clamp(x + (Math.random() - 0.5) * 2, -4.2, 4.2), y: FIELD.dropY, z: FIELD.dropZ, dropped: true });
    }
    return true;
  }

  /** 次に落ちるコイン(先読み) */
  peek(n: number): CoinId[] {
    return this.stage.queue.slice(this.stage.dropsUsed, this.stage.dropsUsed + n);
  }

  /** 精算(ノルマ達成後、任意のタイミングで) */
  cashOut(): Reward | null {
    if (!this.stage.quotaHit || (this.phase !== 'play' && this.phase !== 'settle')) return null;
    return this.finishStage(true);
  }

  private finishStage(cleared: boolean): Reward | null {
    this.spawnQueue = [];
    this.spinning = null;
    this.stage.queue.length = this.stage.dropsUsed; // 残りは消滅
    this.emit({ t: 'stageEnd', cleared });
    const st = this.run.stats;
    st.bestStageScore = Math.max(st.bestStageScore, this.stage.score);
    if (!cleared) {
      this.phase = 'over';
      return null;
    }
    const s = this.stage;
    const base = 3 + (s.boss ? 3 : 0);
    const drops = s.drops - s.dropsUsed;
    const overflow = Math.min(5, Math.floor(((s.score - s.quota) / s.quota) * 4));
    const cap = this.has('catPaw') ? 9 : 4;
    const interest = Math.min(cap, Math.floor(this.run.chips / 5));
    const total = base + drops + Math.max(0, overflow) + interest;
    this.run.chips += total;
    this.phase = this.run.stage >= TOTAL_STAGES && !this.endless ? 'win' : 'result';
    return { base, drops, overflow: Math.max(0, overflow), interest, total };
  }

  endless = false;

  /** リザルト → ショップへ */
  enterShop() {
    this.run.stage++;
    this.phase = 'shop';
    this.rerollCost = 1;
    this.rollShop();
  }

  // ───────────── ショップ ─────────────
  priceAdj(p: number) {
    return p + (this.run.ascension >= 4 ? 1 : 0);
  }

  isUnlocked(key?: string) {
    return !key || this.unlocked.has(key);
  }

  rollShop() {
    const items: ShopItem[] = [];
    const coinPool = SHOP_COIN_IDS.filter((id) => id !== 'bronze' && this.isUnlocked(COINS[id].unlock));
    const rw = [60, 32, 12];
    for (let i = 0; i < 4; i++) {
      const c = this.rng.weighted(coinPool, (id) => rw[COINS[id].rarity]);
      items.push({ kind: 'coin', coin: c, price: this.priceAdj(COINS[c].price), sold: false });
    }
    const charmPool = CHARM_IDS.filter((id) => !this.has(id) && this.isUnlocked(CHARMS[id].unlock));
    const cw = [50, 32, 16];
    const pickedCharms = new Set<CharmId>();
    for (let i = 0; i < 2 && pickedCharms.size < charmPool.length; i++) {
      let c: CharmId;
      do c = this.rng.weighted(charmPool, (id) => cw[CHARMS[id].rarity]);
      while (pickedCharms.has(c));
      pickedCharms.add(c);
      items.push({ kind: 'charm', charm: c, price: this.priceAdj(CHARMS[c].price), sold: false });
    }
    const bagTypes = [...new Set(this.run.bag)].filter((t) => COINS[t].levelStep > 0 && t !== 'heavy' && t !== 'bomb');
    if (bagTypes.length) {
      const t = this.rng.pick(bagTypes);
      const lv = this.run.levels[t] ?? 0;
      items.push({ kind: 'level', coin: t, price: this.priceAdj(3 + lv * 2), sold: false });
    }
    this.shop = items;
  }

  reroll(): boolean {
    if (this.run.chips < this.rerollCost) return false;
    this.run.chips -= this.rerollCost;
    this.rerollCost++;
    this.rollShop();
    return true;
  }

  buy(i: number): boolean {
    const it = this.shop[i];
    if (!it || it.sold || this.run.chips < it.price) return false;
    if (it.kind === 'charm' && this.run.charms.length >= MAX_CHARMS) return false;
    this.run.chips -= it.price;
    it.sold = true;
    if (it.kind === 'coin') this.run.bag.push(it.coin);
    else if (it.kind === 'charm') {
      this.run.charms.push(it.charm);
      this.applyFieldMods();
    } else this.run.levels[it.coin] = (this.run.levels[it.coin] ?? 0) + 1;
    return true;
  }

  sellCharm(c: CharmId) {
    const i = this.run.charms.indexOf(c);
    if (i < 0) return;
    this.run.charms.splice(i, 1);
    this.run.chips += Math.floor(CHARMS[c].price / 2);
    this.applyFieldMods();
  }

  removeFromBag(type: CoinId): boolean {
    const i = this.run.bag.indexOf(type);
    if (i < 0 || this.run.chips < this.run.removeCost || this.run.bag.length <= 6) return false;
    this.run.chips -= this.run.removeCost;
    this.run.removeCost++;
    this.run.bag.splice(i, 1);
    return true;
  }

  // ───────────── 価値計算 ─────────────
  coinValue(c: Pick<CoinEntity, 'type' | 'growth'>): number {
    const def = COINS[c.type];
    if (c.type === 'curse') return this.has('alchemy') ? 15 : -5;
    const lv = this.run.levels[c.type] ?? 0;
    let v = def.baseValue + lv * def.levelStep;
    if (c.type === 'bronze') {
      if (this.has('bronzePride')) v += 1;
      if (this.stage?.boss === 'deflation') v = 0;
    }
    if (c.type === 'snow') v += c.growth;
    if (c.type === 'prism') v += this.stage.typesScored.size * 4;
    if (this.has('goldenRule') && (c.type === 'gold' || c.type === 'crown' || c.type === 'giant')) v *= 2;
    return v;
  }

  // ───────────── 更新 ─────────────
  update(dt: number) {
    if (this.phase !== 'play' && this.phase !== 'settle') return;
    this.acc += Math.min(dt, 0.1);
    const step = this.phys.world.timestep;
    let n = 0;
    while (this.acc >= step && n < 5) {
      this.fixedStep(step);
      this.acc -= step;
      n++;
    }
    if (n === 5) this.acc = 0;
  }

  private fixedStep(dt: number) {
    this.time += dt;
    this.checkerX = Math.sin((this.time * Math.PI * 2) / 3.6) * 3.4;
    // 遅延スポーン
    if (this.spawnQueue.length) {
      const due = this.spawnQueue.filter((s) => s.at <= this.time);
      if (due.length) {
        this.spawnQueue = this.spawnQueue.filter((s) => s.at > this.time);
        for (const s of due) this.spawnCoin(s.type, s.x, s.y, s.z, s.dropped);
      }
    }
    this.applyMagnets();
    this.phys.step();
    this.processCoins();
    this.processBombs();
    this.processSlot();
    this.processPhase(dt);
  }

  private applyMagnets() {
    const mags: { x: number; z: number }[] = [];
    for (const c of this.coins.values()) {
      if (c.type === 'magnet' && c.landed) {
        const p = c.body.translation();
        if (p.y > -0.5) mags.push({ x: p.x, z: p.z });
      }
    }
    if (!mags.length) return;
    for (const c of this.coins.values()) {
      const p = c.body.translation();
      if (Math.abs(p.x) < 1.2 || p.y < -0.5) continue;
      for (const m of mags) {
        const dx = p.x - m.x, dz = p.z - m.z;
        if (dx * dx + dz * dz < 3.6 * 3.6) {
          const mass = c.body.mass();
          c.body.applyImpulse({ x: -Math.sign(p.x) * 0.022 * mass, y: 0, z: 0 }, true);
          break;
        }
      }
    }
  }

  private processCoins() {
    const cycles = this.phys.cycles;
    const growEvery = this.has('snowman') ? 1 : 2;
    const growCap = this.has('snowman') ? 60 : 30;
    const glassLife = this.has('glassShield') ? 30 : 12;
    for (const c of [...this.coins.values()]) {
      const p = c.body.translation();
      // チェッカー
      if (c.dropped && !c.checked && c.prevY > FIELD.checkerY && p.y <= FIELD.checkerY) {
        c.checked = true;
        if (this.checkerActive && Math.abs(p.x - this.checkerX) < this.checkerWidth / 2 + 0.2) {
          this.run.slotStock = Math.min(5, this.run.slotStock + 1);
          this.addJp(0.03);
          this.emit({ t: 'checker', x: p.x });
        }
      }
      // 着地
      if (!c.landed && this.time - c.born > 0.2) {
        const v = c.body.linvel();
        const sp = Math.hypot(v.x, v.y, v.z);
        if (sp < 2.2 || (c.prevY - p.y < 0.001 && this.time - c.born > 0.6)) {
          c.landed = true;
          c.landedAt = this.time;
          c.lastCycle = cycles;
          this.emit({ t: 'land', type: c.type, speed: Math.min(1, (c.prevY - p.y) * 10 + 0.3), x: p.x, y: p.y, z: p.z });
          this.onLand(c, p);
        }
      }
      c.prevY = p.y;
      // 成長
      if (c.type === 'snow' && c.landed && cycles - c.lastCycle >= growEvery) {
        c.lastCycle = cycles;
        c.growth = Math.min(growCap, c.growth + 1);
      }
      // ガラス
      if (c.type === 'glass' && c.landed && this.time - c.landedAt > glassLife && p.y > -0.5) {
        this.emit({ t: 'shatter', x: p.x, y: p.y, z: p.z });
        this.removeCoin(c);
        continue;
      }
      // 落下判定
      if (p.y < FIELD.lostY) {
        const front = p.z > FIELD.frontZ - 0.4 && Math.abs(p.x) <= FIELD.halfW + 0.2;
        if (front) this.scoreCoin(c, p.x);
        else {
          const saved = this.has('safetyNet') && Math.random() < 0.35;
          this.emit({ t: 'lost', type: c.type, x: p.x, z: p.z, saved });
          if (saved) this.scoreCoin(c, p.x);
          else this.removeCoin(c);
        }
      }
    }
  }

  private onLand(c: CoinEntity, p: { x: number; y: number; z: number }) {
    if (c.type === 'split') {
      this.emit({ t: 'split', x: p.x, y: p.y, z: p.z });
      for (const s of [-1, 1]) {
        this.spawnCoin('bronze', clamp(p.x + s * 0.75, -4.4, 4.4), p.y + 0.7, p.z + (Math.random() - 0.5) * 0.4, false);
      }
    }
    if (c.type === 'bomb') this.bombs.push({ coin: c.id, at: this.time + 3 });
  }

  private processBombs() {
    if (!this.bombs.length) return;
    const due = this.bombs.filter((b) => b.at <= this.time);
    if (!due.length) return;
    this.bombs = this.bombs.filter((b) => b.at > this.time);
    const pow = this.has('powder') ? 1.6 : 1;
    for (const b of due) {
      const bc = this.coins.get(b.coin);
      if (!bc) continue;
      const bp = bc.body.translation();
      const c0 = { x: bp.x, y: bp.y, z: bp.z };
      this.removeCoin(bc);
      this.emit({ t: 'bomb', ...c0 });
      if (this.has('powder')) this.addPoints(8, '火薬庫');
      const R = 3.2 * pow;
      for (const c of this.coins.values()) {
        const p = c.body.translation();
        const dx = p.x - c0.x, dy = p.y - c0.y, dz = p.z - c0.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > R) continue;
        const f = (1 - d / R) * 5.5 * pow * c.body.mass();
        const n = Math.max(0.3, Math.hypot(dx, dz));
        c.body.applyImpulse({ x: (dx / n) * f * 0.6, y: f * 0.55, z: (dz / n) * f * 0.6 + f * 0.65 }, true);
      }
    }
  }

  private scoreCoin(c: CoinEntity, x: number) {
    const now = this.time;
    const window = this.has('bell') ? 2.0 : 1.2;
    this.combo = now - this.lastScoreT <= window ? this.combo + 1 : 1;
    this.lastScoreT = now;
    const st = this.stage;
    const isNew = !st.typesScored.has(c.type);
    st.typesScored.add(c.type);
    let pts: number;
    let mult = 1;
    const v = this.coinValue(c);
    if (c.type === 'curse') pts = v;
    else {
      mult = this.feverMult * this.comboMult;
      pts = Math.round(v * mult);
    }
    this.removeCoin(c);
    this.run.stats.coinsScored++;
    this.run.stats.bestCombo = Math.max(this.run.stats.bestCombo, this.combo);
    this.emit({ t: 'score', type: c.type, pts, x, combo: this.combo, mult });
    this.addPoints(pts);
    if (isNew && this.has('collector') && c.type !== 'curse') {
      this.emit({ t: 'newType', type: c.type, bonus: 15 });
      this.addPoints(15);
    }
    switch (c.type) {
      case 'fever': {
        const base = Math.max(this.time, this.feverUntil);
        this.feverUntil = base + 8;
        this.emit({ t: 'fever', until: this.feverUntil });
        break;
      }
      case 'lucky':
        this.run.slotStock = Math.min(5, this.run.slotStock + 1);
        break;
      case 'chain':
        this.combo += 5;
        break;
      case 'crown':
        this.addJp(0.12);
        break;
      case 'clone': {
        const pool = this.run.bag.filter((t) => t !== 'clone');
        if (pool.length) {
          const t = pool[Math.floor(Math.random() * pool.length)];
          this.spawnQueue.push({ at: this.time + 0.3, type: t, x: (Math.random() - 0.5) * 7, y: FIELD.dropY, z: FIELD.dropZ, dropped: true });
        }
        break;
      }
    }
  }

  private addPoints(pts: number, label?: string) {
    if (label) this.emit({ t: 'bonus', pts, label });
    this.stage.score += pts;
    this.run.stats.totalPts += Math.max(0, pts);
    if (!this.stage.quotaHit && this.stage.score >= this.stage.quota) {
      this.stage.quotaHit = true;
      this.emit({ t: 'quota' });
    }
    if (this.phase === 'settle' && this.stage.settleT < 2 && this.stage.settleTotal < 16 && pts > 0) {
      this.stage.settleT = 2;
      this.emit({ t: 'extend' });
    }
  }

  private addJp(a: number) {
    if (this.has('jpBoost')) a *= 1.5;
    this.run.jp += a;
    if (this.run.jp >= 1) {
      this.run.jp -= 1;
      this.jackpot();
    }
  }

  private jackpot() {
    const n = this.has('jpBoost') ? 75 : 50;
    this.run.stats.jackpots++;
    this.emit({ t: 'jackpot', coins: n });
    this.rain(n, 0.3, 0.12, 0.08);
  }

  /** コインレイン。silver/gold は割合 */
  rain(n: number, silver: number, gold: number, interval = 0.07) {
    for (let i = 0; i < n; i++) {
      const r = Math.random();
      let t: CoinId = r < gold ? 'gold' : r < gold + silver ? 'silver' : 'bronze';
      if (this.has('midas') && i % 3 === 2) t = 'gold';
      this.spawnQueue.push({
        at: this.time + 0.4 + i * interval,
        type: t,
        x: (Math.random() - 0.5) * 8.4,
        y: 6.5 + Math.random(),
        z: -1.8 + Math.random() * 4.2,
        dropped: false,
      });
    }
  }

  // ───────────── スロット ─────────────
  private processSlot() {
    if (this.spinning) {
      if (this.time >= this.spinEnd) {
        const s = this.spinning;
        this.spinning = null;
        this.emit({ t: 'slotEnd', spin: s });
        this.applySlot(s);
      }
      return;
    }
    if (this.run.slotStock > 0 && this.phase !== 'idle') {
      this.run.slotStock--;
      const s = this.rollSlot();
      this.spinning = s;
      this.spinEnd = this.time + s.duration;
      this.emit({ t: 'slotStart', spin: s });
    }
  }

  private rollSlot(): SlotSpin {
    const lose = this.has('horseshoe') ? 58 : 72;
    const table: [SlotSymbol | null, number][] = [
      [null, lose], ['cherry', 12], ['bell', 7], ['bar', 4], ['star', 4], ['seven', 1.4],
    ];
    const win = this.rng.weighted(table, (t) => t[1])[0];
    const syms: SlotSymbol[] = ['seven', 'bar', 'bell', 'cherry', 'star'];
    let reels: [SlotSymbol, SlotSymbol, SlotSymbol];
    let reach = false;
    if (win) {
      reels = [win, win, win];
      reach = true;
    } else {
      const a = this.rng.pick(syms);
      if (this.rng.next() < 0.4) {
        reach = true;
        let c: SlotSymbol;
        do c = this.rng.pick([...syms, 'blank'] as SlotSymbol[]);
        while (c === a);
        reels = [a, a, c];
      } else {
        let b: SlotSymbol;
        do b = this.rng.pick(syms);
        while (b === a);
        reels = [a, b, this.rng.pick([...syms, 'blank'] as SlotSymbol[])];
      }
    }
    return { reels, win, reach, duration: reach ? (win === 'seven' ? 5.2 : 4.0) : 2.2 };
  }

  private applySlot(s: SlotSpin) {
    switch (s.win) {
      case 'cherry': this.rain(7, 0.15, 0); break;
      case 'bell': this.rain(14, 0.3, 0.03); break;
      case 'bar': {
        this.feverUntil = Math.max(this.time, this.feverUntil) + 10;
        this.emit({ t: 'fever', until: this.feverUntil });
        break;
      }
      case 'star': this.addJp(0.35); break;
      case 'seven': {
        this.rain(28, 0.4, 0.1);
        this.feverUntil = Math.max(this.time, this.feverUntil) + 12;
        this.emit({ t: 'fever', until: this.feverUntil });
        break;
      }
    }
  }

  // ───────────── フェーズ ─────────────
  private processPhase(dt: number) {
    const st = this.stage;
    if (this.phase === 'play' && this.dropsLeft <= 0 && this.spawnQueue.length === 0) {
      this.phase = 'settle';
      st.settleT = 7;
      st.settleTotal = 0;
      this.emit({ t: 'settle' });
    } else if (this.phase === 'settle') {
      const busy = this.spinning || this.run.slotStock > 0 || this.spawnQueue.length > 0;
      st.settleTotal += dt;
      if (!busy) st.settleT -= dt;
      if (st.settleT <= 0) this.finishStage(st.quotaHit);
    }
  }

  // ───────────── コイン生成・削除 ─────────────
  spawnCoin(type: CoinId, x: number, y: number, z: number, dropped: boolean, house = false): CoinEntity {
    const d = COINS[type];
    const body = this.phys.addCoin(x, y, z, d.r, d.h, d.density, dropped ? 0.25 : 0.4, { x: 0, y: dropped ? -3 : -1, z: 0 });
    const c: CoinEntity = {
      id: this.nextId++, type, body, born: this.time, landed: house, landedAt: this.time, growth: 0,
      lastCycle: this.phys.cycles, prevY: y, checked: !dropped, dropped, house,
    };
    this.coins.set(c.id, c);
    return c;
  }

  removeCoin(c: CoinEntity) {
    if (!this.coins.has(c.id)) return;
    this.coins.delete(c.id);
    this.phys.removeBody(c.body);
  }

  private emit(e: GameEvent) {
    if (!this.silent) this.events.push(e);
  }

  // ───────────── セーブ ─────────────
  serialize(): SaveData {
    const coins: SavedCoin[] = [];
    for (const c of this.coins.values()) {
      const p = c.body.translation();
      const q = c.body.rotation();
      if (p.y < -0.5) continue;
      coins.push({ t: c.type, p: [r3(p.x), r3(p.y), r3(p.z)], q: [r3(q.x), r3(q.y), r3(q.z), r3(q.w)], g: c.growth });
    }
    return {
      v: 1, run: structuredClone(this.run), coins, shop: structuredClone(this.shop), rerollCost: this.rerollCost,
      rngState: this.rng.state, pusherTime: this.phys.time,
    };
  }

  restore(d: SaveData) {
    for (const c of [...this.coins.values()]) this.removeCoin(c);
    this.run = d.run;
    this.shop = d.shop;
    this.rerollCost = d.rerollCost;
    this.rng = new Rng(d.rngState);
    this.phys.time = d.pusherTime;
    for (const s of d.coins) {
      const def = COINS[s.t];
      const c = this.spawnCoin(s.t, s.p[0], s.p[1], s.p[2], false, true);
      c.body.setRotation({ x: s.q[0], y: s.q[1], z: s.q[2], w: s.q[3] }, true);
      c.growth = s.g;
      void def;
    }
    this.phase = 'shop';
    this.applyFieldMods();
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
