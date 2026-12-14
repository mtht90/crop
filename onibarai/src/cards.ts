// カードの一覧
import type { Combat, EnemyInst } from './combat';

export type CardType = 'attack' | 'skill' | 'power';
export type Rarity = 'basic' | 'common' | 'uncommon' | 'rare';

/** 説明文の数字を書く関数(戦闘中は力や弱体を反映した数字にする) */
export interface Fmt { d: (n: number) => string; b: (n: number) => string }

export interface PlayCtx { c: Combat; t: EnemyInst | null; up: boolean }

export interface CardDef {
  id: string;
  name: string;
  type: CardType;
  rarity: Rarity;
  cost: number;
  upCost?: number;
  icon: string;
  target: 'enemy' | 'none';
  /** true: 使うと廃棄 / 'base': 強化前だけ廃棄 */
  exhaust?: boolean | 'base';
  ethereal?: boolean;
  unplayable?: boolean;
  desc: (up: boolean, f: Fmt) => string;
  play: (x: PlayCtx) => void;
}

const u = <T,>(up: boolean, a: T, b: T) => (up ? b : a);

const list: CardDef[] = [
  // ---- 基本 ----
  {
    id: 'slash', name: '斬撃', type: 'attack', rarity: 'basic', cost: 1, icon: '🗡️', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 6, 9))} ダメージ`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 6, 9)); },
  },
  {
    id: 'guard', name: '守り', type: 'skill', rarity: 'basic', cost: 1, icon: '🛡️', target: 'none',
    desc: (up, f) => `ブロック ${f.b(u(up, 5, 8))}`,
    play: ({ c, up }) => c.block(u(up, 5, 8)),
  },
  {
    id: 'kitsunebi', name: '狐火', type: 'attack', rarity: 'basic', cost: 1, icon: '🔥', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 5, 7))} ダメージ\n灯 +${u(up, 1, 2)}`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 5, 7)); c.addFlame(u(up, 1, 2)); },
  },

  // ---- よくある ----
  {
    id: 'nidan', name: '二段突き', type: 'attack', rarity: 'common', cost: 1, icon: '⚔️', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 4, 6))} ダメージを 2 回`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 4, 6), 2); },
  },
  {
    id: 'nagi', name: '薙ぎ払い', type: 'attack', rarity: 'common', cost: 1, icon: '🌙', target: 'none',
    desc: (up, f) => `敵全体に ${f.d(u(up, 7, 10))} ダメージ`,
    play: ({ c, up }) => c.hitAll(u(up, 7, 10)),
  },
  {
    id: 'tettsui', name: '鉄槌', type: 'attack', rarity: 'common', cost: 2, icon: '🔨', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 12, 15))} ダメージ\n脆弱 ${u(up, 2, 3)}`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 12, 15)); c.applyE(t, 'vuln', u(up, 2, 3)); },
  },
  {
    id: 'ashibarai', name: '足払い', type: 'attack', rarity: 'common', cost: 1, icon: '🦵', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 6, 8))} ダメージ\n弱体 ${u(up, 2, 3)}`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 6, 8)); c.applyE(t, 'weak', u(up, 2, 3)); },
  },
  {
    id: 'hiuchi', name: '火打ち', type: 'attack', rarity: 'common', cost: 0, icon: '✨', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 3, 5))} ダメージ\n灯 +1`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 3, 5)); c.addFlame(1); },
  },
  {
    id: 'issen', name: '一閃', type: 'attack', rarity: 'common', cost: 1, icon: '💨', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 8, 11))} ダメージ\n1 枚引く`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 8, 11)); c.drawCards(1); },
  },
  {
    id: 'tateuchi', name: '盾打ち', type: 'attack', rarity: 'common', cost: 1, upCost: 0, icon: '🪵', target: 'enemy',
    desc: () => `今のブロックの値と
同じだけダメージ`,
    play: ({ c, t }) => { c.hit(t, c.p.block); },
  },
  {
    id: 'dokubari', name: '毒針', type: 'attack', rarity: 'common', cost: 1, icon: '🪡', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 3, 4))} ダメージ\n毒 ${u(up, 3, 5)}`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 3, 4)); c.applyE(t, 'poison', u(up, 3, 5)); },
  },
  {
    id: 'mikawashi', name: '身かわし', type: 'skill', rarity: 'common', cost: 1, icon: '🍃', target: 'none',
    desc: (up, f) => `ブロック ${f.b(u(up, 6, 9))}\n1 枚引く`,
    play: ({ c, up }) => { c.block(u(up, 6, 9)); c.drawCards(1); },
  },
  {
    id: 'tourou', name: '灯籠の守り', type: 'skill', rarity: 'common', cost: 1, icon: '🏮', target: 'none',
    desc: (up, f) => `ブロック ${f.b(u(up, 7, 10))}\n灯 +1`,
    play: ({ c, up }) => { c.block(u(up, 7, 10)); c.addFlame(1); },
  },
  {
    id: 'touitsu', name: '精神統一', type: 'skill', rarity: 'common', cost: 1, icon: '🧘', target: 'none',
    desc: (up) => `灯 +${u(up, 2, 3)}\n1 枚引く`,
    play: ({ c, up }) => { c.addFlame(u(up, 2, 3)); c.drawCards(1); },
  },
  {
    id: 'kiai', name: '気合', type: 'skill', rarity: 'common', cost: 0, icon: '⚡', target: 'none', exhaust: true,
    desc: (up) => `エネルギー +${u(up, 1, 2)}\n廃棄`,
    play: ({ c, up }) => c.gainEnergy(u(up, 1, 2)),
  },
  {
    id: 'sakiyomi', name: '先読み', type: 'skill', rarity: 'common', cost: 1, upCost: 0, icon: '👁️', target: 'none',
    desc: () => `3 枚引く`,
    play: ({ c }) => c.drawCards(3),
  },

  // ---- ときどき ----
  {
    id: 'enjou', name: '炎上斬り', type: 'attack', rarity: 'uncommon', cost: 1, icon: '☄️', target: 'enemy',
    desc: (up, f) => `灯をすべて使い\n${f.d(4)} + 灯×${u(up, 6, 8)} ダメージ`,
    play: ({ c, t, up }) => { const n = c.takeFlame(); c.hit(t, 4 + n * u(up, 6, 8)); },
  },
  {
    id: 'gouka', name: '業火', type: 'attack', rarity: 'uncommon', cost: 2, icon: '🌋', target: 'none',
    desc: (up) => `灯をすべて使い\n敵全体に 灯×${u(up, 5, 7)} ダメージ`,
    play: ({ c, up }) => { const n = c.takeFlame(); if (n > 0) c.hitAll(n * u(up, 5, 7)); },
  },
  {
    id: 'midare', name: '乱れ打ち', type: 'attack', rarity: 'uncommon', cost: 1, icon: '🌸', target: 'enemy',
    desc: (up, f) => `${f.d(3)} ダメージを ${u(up, 3, 4)} 回`,
    play: ({ c, t, up }) => { c.hit(t, 3, u(up, 3, 4)); },
  },
  {
    id: 'renbu', name: '連舞', type: 'attack', rarity: 'uncommon', cost: 1, icon: '💃', target: 'enemy',
    desc: (up, f) => `${f.d(2)} + 先に使った\nカード×${u(up, 3, 4)} ダメージ`,
    play: ({ c, t, up }) => { c.hit(t, 2 + (c.playedThisTurn - 1) * u(up, 3, 4)); },
  },
  {
    id: 'hibashira', name: '火柱', type: 'attack', rarity: 'uncommon', cost: 1, icon: '🕯️', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 8, 11))} ダメージ\n灯が 3 以上ならエネルギー +1`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 8, 11)); if (c.flame >= 3) c.gainEnergy(1); },
  },
  {
    id: 'kyukon', name: '吸魂', type: 'attack', rarity: 'uncommon', cost: 2, icon: '👻', target: 'enemy', exhaust: true,
    desc: (up, f) => `${f.d(u(up, 10, 14))} ダメージ\n与えたぶん HP 回復\n廃棄`,
    play: ({ c, t, up }) => { const d = c.hit(t, u(up, 10, 14)); c.heal(d); },
  },
  {
    id: 'dokugiri', name: '毒霧', type: 'skill', rarity: 'uncommon', cost: 2, icon: '🌫️', target: 'none',
    desc: (up) => `敵全体に 毒 ${u(up, 5, 7)}`,
    play: ({ c, up }) => c.applyAll('poison', u(up, 5, 7)),
  },
  {
    id: 'dokuka', name: '毒の倍化', type: 'skill', rarity: 'uncommon', cost: 1, upCost: 0, icon: '🧪', target: 'enemy', exhaust: true,
    desc: () => `敵の毒を 2 倍にする\n廃棄`,
    play: ({ c, t }) => { if (t?.st.poison) c.applyE(t, 'poison', t.st.poison); },
  },
  {
    id: 'teppeki', name: '鉄壁', type: 'skill', rarity: 'uncommon', cost: 2, icon: '🏯', target: 'none',
    desc: (up, f) => `ブロック ${f.b(u(up, 14, 19))}`,
    play: ({ c, up }) => c.block(u(up, 14, 19)),
  },
  {
    id: 'kaenheki', name: '火炎障壁', type: 'skill', rarity: 'uncommon', cost: 1, icon: '🧱', target: 'none',
    desc: (up, f) => `灯をすべて使い\nブロック ${f.b(3)} + 灯×${u(up, 4, 6)}`,
    play: ({ c, up }) => { const n = c.takeFlame(); c.block(3 + n * u(up, 4, 6)); },
  },
  {
    id: 'kekkai', name: '結界', type: 'skill', rarity: 'uncommon', cost: 1, icon: '🔷', target: 'none',
    desc: (up, f) => `ブロック ${f.b(u(up, 6, 9))}\n次のターン エネルギー +1`,
    play: ({ c, up }) => { c.block(u(up, 6, 9)); c.applyP('nextEnergy', 1); },
  },
  {
    id: 'kiki', name: '鬼気', type: 'power', rarity: 'uncommon', cost: 1, icon: '💪', target: 'none',
    desc: (up) => `力 +${u(up, 2, 3)}`,
    play: ({ c, up }) => c.applyP('str', u(up, 2, 3)),
  },
  {
    id: 'fudou', name: '不動', type: 'power', rarity: 'uncommon', cost: 1, icon: '🗿', target: 'none',
    desc: (up) => `ターンの終わりに\nブロック ${u(up, 3, 5)} を得る`,
    play: ({ c, up }) => c.applyP('metal', u(up, 3, 5)),
  },
  {
    id: 'kago', name: '鬼火の加護', type: 'power', rarity: 'uncommon', cost: 1, upCost: 0, icon: '🏮', target: 'none',
    desc: () => `ターンのはじめに 灯 +1`,
    play: ({ c }) => c.applyP('flameGen', 1),
  },
  {
    id: 'toge', name: '棘の陣', type: 'power', rarity: 'uncommon', cost: 1, icon: '🌵', target: 'none',
    desc: (up) => `棘 ${u(up, 3, 5)}\n(攻撃してきた敵にダメージ)`,
    play: ({ c, up }) => c.applyP('thorns', u(up, 3, 5)),
  },
  {
    id: 'minomi', name: '身のこなし', type: 'power', rarity: 'uncommon', cost: 1, icon: '🦶', target: 'none',
    desc: (up) => `敏捷 +${u(up, 2, 3)}\n(ブロックが増える)`,
    play: ({ c, up }) => c.applyP('dex', u(up, 2, 3)),
  },

  // ---- めずらしい ----
  {
    id: 'kishin', name: '鬼神化', type: 'power', rarity: 'rare', cost: 3, upCost: 2, icon: '😈', target: 'none',
    desc: () => `ターンのはじめに 力 +1`,
    play: ({ c }) => c.applyP('ritual', 1),
  },
  {
    id: 'hyakki', name: '百鬼斬り', type: 'attack', rarity: 'rare', cost: 3, icon: '🌀', target: 'none',
    desc: (up, f) => `敵全体に ${f.d(u(up, 7, 9))} ダメージを 3 回`,
    play: ({ c, up }) => c.hitAll(u(up, 7, 9), 3),
  },
  {
    id: 'kongou', name: '金剛', type: 'skill', rarity: 'rare', cost: 2, icon: '💎', target: 'none', exhaust: true,
    desc: (up, f) => `ブロック ${f.b(u(up, 30, 40))}\n廃棄`,
    play: ({ c, up }) => c.block(u(up, 30, 40)),
  },
  {
    id: 'yomeiri', name: '狐の嫁入り', type: 'power', rarity: 'rare', cost: 2, upCost: 1, icon: '🦊', target: 'none',
    desc: () => `カードを使うたび\nランダムな敵に 3 ダメージ`,
    play: ({ c }) => c.applyP('foxfire', 3),
  },
  {
    id: 'mugen', name: '無限の灯', type: 'power', rarity: 'rare', cost: 3, upCost: 2, icon: '♾️', target: 'none',
    desc: () => `ターンのはじめに\nエネルギー +1`,
    play: ({ c }) => c.applyP('energyGen', 1),
  },
  {
    id: 'bakuen', name: '爆炎', type: 'skill', rarity: 'rare', cost: 1, upCost: 0, icon: '💥', target: 'none',
    desc: () => `灯を 2 倍にする`,
    play: ({ c }) => { if (c.flame > 0) c.addFlame(c.flame); },
  },
  {
    id: 'shippu', name: '疾風', type: 'skill', rarity: 'rare', cost: 1, upCost: 0, icon: '🌪️', target: 'none', exhaust: true,
    desc: () => `5 枚引く\n廃棄`,
    play: ({ c }) => c.drawCards(5),
  },
  {
    id: 'zanshin', name: '残心', type: 'power', rarity: 'rare', cost: 2, upCost: 1, icon: '🛡️', target: 'none',
    desc: () => `ブロックがターンの\n終わりに消えなくなる`,
    play: ({ c }) => c.applyP('keepBlock', 1),
  },
  {
    id: 'tenchu', name: '天誅', type: 'attack', rarity: 'rare', cost: 2, icon: '⚡', target: 'enemy',
    desc: (up, f) => `${f.d(u(up, 18, 24))} ダメージ\n脆弱の敵には 2 倍`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 18, 24) * (t?.st.vuln ? 2 : 1)); },
  },
  {
    id: 'kamikaze', name: '神風', type: 'attack', rarity: 'rare', cost: 0, icon: '🌬️', target: 'enemy', exhaust: 'base',
    desc: (up, f) => `${f.d(u(up, 9, 12))} ダメージ\n1 枚引く${up ? '' : '\n廃棄'}`,
    play: ({ c, t, up }) => { c.hit(t, u(up, 9, 12)); c.drawCards(1); },
  },
];

export const CARDS: Record<string, CardDef> = Object.fromEntries(list.map((c) => [c.id, c]));
export const CARD_LIST = list;
export const TYPE_NAME: Record<CardType, string> = { attack: 'アタック', skill: 'スキル', power: 'パワー' };
export const RARITY_NAME: Record<Rarity, string> = { basic: '基本', common: 'よくある', uncommon: 'ときどき', rare: 'めずらしい' };
