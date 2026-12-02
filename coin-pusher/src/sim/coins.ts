// コインの定義。見た目(art)もデータとして持ち、描画側で一から生成する。

export type CoinId =
  | 'bronze' | 'silver' | 'gold' | 'heavy' | 'split' | 'magnet'
  | 'bomb' | 'snow' | 'fever' | 'lucky' | 'chain'
  | 'prism' | 'crown' | 'clone' | 'glass' | 'giant'
  | 'curse';

export type Metal = 'bronze' | 'silver' | 'gold' | 'iron' | 'enamel' | 'glass' | 'black';

export interface CoinArt {
  metal: Metal;
  /** エナメル等の主色 */
  color: string;
  /** 刻印・縁取りの色 */
  accent: string;
  /** 中央の図柄 */
  emblem:
    | 'num' | 'star' | 'dollar' | 'anvil' | 'split' | 'magnet' | 'bomb' | 'snow' | 'x2' | 'clover'
    | 'chain' | 'prism' | 'crown' | 'clone' | 'diamond' | 'giant' | 'skull';
  /** 外周の刻印文字 */
  ring: string;
}

export interface CoinDef {
  id: CoinId;
  name: string;
  desc: string;
  /** 0=コモン 1=アンコモン 2=レア 3=呪い(購入不可) */
  rarity: 0 | 1 | 2 | 3;
  price: number;
  baseValue: number;
  /** 刻印(レベルアップ)1 段階あたりの価値上昇 */
  levelStep: number;
  r: number;
  h: number;
  density: number;
  art: CoinArt;
  /** メタ進行でのアンロック条件 ID(なければ最初から) */
  unlock?: string;
}

const R = 0.62;
const H = 0.2;

export const COINS: Record<CoinId, CoinDef> = {
  bronze: {
    id: 'bronze', name: '銅貨', desc: '基本のコイン。盤面のハウスコインも銅貨扱い。', rarity: 0, price: 1,
    baseValue: 1, levelStep: 1, r: R, h: H, density: 1,
    art: { metal: 'bronze', color: '#b8733a', accent: '#5a2e12', emblem: 'num', ring: 'ONE · PUSH · ONE · PUSH' },
  },
  silver: {
    id: 'silver', name: '銀貨', desc: '3pt。安定した稼ぎ頭。', rarity: 0, price: 3,
    baseValue: 3, levelStep: 2, r: R, h: H, density: 1,
    art: { metal: 'silver', color: '#d9dde3', accent: '#4a5260', emblem: 'num', ring: 'THREE · SILVER · THREE' },
  },
  gold: {
    id: 'gold', name: '金貨', desc: '10pt。落とせば大きい。', rarity: 1, price: 6,
    baseValue: 10, levelStep: 5, r: R, h: H, density: 1.1,
    art: { metal: 'gold', color: '#f2c14e', accent: '#7a4f00', emblem: 'dollar', ring: 'TEN · FORTUNE · TEN' },
  },
  heavy: {
    id: 'heavy', name: '鉄塊コイン', desc: '0pt。大きく重く、押し出す力が強い。', rarity: 0, price: 2,
    baseValue: 0, levelStep: 1, r: 0.8, h: 0.3, density: 4,
    art: { metal: 'iron', color: '#6b7078', accent: '#25282d', emblem: 'anvil', ring: 'IRON · WEIGHT · IRON' },
  },
  split: {
    id: 'split', name: '分裂コイン', desc: '1pt。着地すると銅貨2枚を生み出す。', rarity: 0, price: 3,
    baseValue: 1, levelStep: 1, r: R, h: H, density: 1,
    art: { metal: 'enamel', color: '#3cb371', accent: '#0f3d24', emblem: 'split', ring: 'ONE · TWO · THREE' },
  },
  magnet: {
    id: 'magnet', name: '磁石コイン', desc: '2pt。盤上にある間、周りのコインを中央へ寄せて横落ちを防ぐ。', rarity: 0, price: 4,
    baseValue: 2, levelStep: 1, r: R, h: H, density: 1.2,
    art: { metal: 'enamel', color: '#d6453d', accent: '#3a0d0a', emblem: 'magnet', ring: 'N · S · N · S · N · S' },
  },
  bomb: {
    id: 'bomb', name: '爆弾コイン', desc: '0pt。着地3秒後に爆発し、周囲のコインを前へ吹き飛ばす。', rarity: 1, price: 5,
    baseValue: 0, levelStep: 1, r: R, h: H, density: 1,
    art: { metal: 'black', color: '#2a2a2e', accent: '#ff6a00', emblem: 'bomb', ring: '3 · 2 · 1 · BOOM · 3 · 2 · 1' },
  },
  snow: {
    id: 'snow', name: '雪だるまコイン', desc: '1pt。盤上でプッシャーが2往復するごとに+1(最大30)。', rarity: 1, price: 5,
    baseValue: 1, levelStep: 1, r: R, h: H, density: 1,
    art: { metal: 'enamel', color: '#9fd8f5', accent: '#123a5a', emblem: 'snow', ring: 'GROW · GROW · GROW' },
    unlock: 'stage4',
  },
  fever: {
    id: 'fever', name: 'フィーバーコイン', desc: '2pt。払い出されると8秒間すべての得点×2(重複で延長)。', rarity: 1, price: 6,
    baseValue: 2, levelStep: 1, r: R, h: H, density: 1,
    art: { metal: 'enamel', color: '#ff3fa4', accent: '#4a0028', emblem: 'x2', ring: 'FEVER · FEVER · FEVER' },
  },
  lucky: {
    id: 'lucky', name: 'クローバーコイン', desc: '1pt。払い出されるとスロット抽選+1。', rarity: 1, price: 5,
    baseValue: 1, levelStep: 1, r: R, h: H, density: 1,
    art: { metal: 'enamel', color: '#5fd35f', accent: '#0e3a0e', emblem: 'clover', ring: 'LUCKY · LUCKY · LUCKY' },
  },
  chain: {
    id: 'chain', name: '連鎖コイン', desc: '2pt。払い出されるとコンボ+5。', rarity: 1, price: 4,
    baseValue: 2, levelStep: 1, r: R, h: H, density: 1,
    art: { metal: 'silver', color: '#c9b6ff', accent: '#2b1a5e', emblem: 'chain', ring: 'LINK · LINK · LINK' },
    unlock: 'stage4',
  },
  prism: {
    id: 'prism', name: 'プリズムコイン', desc: 'このステージで払い出したコインの種類数×4pt。', rarity: 2, price: 8,
    baseValue: 0, levelStep: 2, r: R, h: H, density: 1,
    art: { metal: 'enamel', color: '#8a7dff', accent: '#ffffff', emblem: 'prism', ring: 'SPECTRUM · SPECTRUM' },
    unlock: 'stage7',
  },
  crown: {
    id: 'crown', name: '王冠コイン', desc: '5pt。払い出されるとJPゲージ+12%。', rarity: 2, price: 8,
    baseValue: 5, levelStep: 2, r: R, h: H, density: 1.1,
    art: { metal: 'gold', color: '#ffd76a', accent: '#8b1a1a', emblem: 'crown', ring: 'JACKPOT · JACKPOT' },
    unlock: 'stage7',
  },
  clone: {
    id: 'clone', name: '複製コイン', desc: '3pt。払い出されると袋の中からランダムな1枚を無料で投下。', rarity: 2, price: 7,
    baseValue: 3, levelStep: 1, r: R, h: H, density: 1,
    art: { metal: 'silver', color: '#7fe0d0', accent: '#0d3d37', emblem: 'clone', ring: 'COPY · PASTE · COPY' },
    unlock: 'stage7',
  },
  glass: {
    id: 'glass', name: 'ガラスコイン', desc: '25pt。ただし盤上12秒で砕け散る。', rarity: 2, price: 6,
    baseValue: 25, levelStep: 5, r: R, h: H, density: 0.8,
    art: { metal: 'glass', color: '#bfefff', accent: '#2a6a8a', emblem: 'diamond', ring: 'FRAGILE · FRAGILE' },
    unlock: 'win',
  },
  giant: {
    id: 'giant', name: 'ジャイアントコイン', desc: '20pt。巨大で押し出しにくい。', rarity: 2, price: 7,
    baseValue: 20, levelStep: 5, r: 1.1, h: 0.28, density: 1.3,
    art: { metal: 'gold', color: '#e8a93a', accent: '#5a3300', emblem: 'giant', ring: 'GIANT · TREASURE · GIANT' },
    unlock: 'win',
  },
  curse: {
    id: 'curse', name: '呪いコイン', desc: '払い出されると-5pt。横に落とせば無害。', rarity: 3, price: 0,
    baseValue: -5, levelStep: 0, r: R, h: H, density: 1.6,
    art: { metal: 'black', color: '#3b1030', accent: '#b0ff3a', emblem: 'skull', ring: 'CURSE · CURSE · CURSE' },
  },
};

export const COIN_IDS = Object.keys(COINS) as CoinId[];
export const SHOP_COIN_IDS = COIN_IDS.filter((id) => COINS[id].rarity < 3);
