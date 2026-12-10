// サイコロ・アイテム・マスの定義(遊びの中身はここを書きかえれば調整できる)
import iRoll from './icons/perspective-dice-six-faces-random.svg?raw';
import iDices from './icons/rolling-dices.svg?raw';
import iD4 from './icons/d4.svg?raw';
import iD8 from './icons/dice-eight-faces-eight.svg?raw';
import iD12 from './icons/d12.svg?raw';
import iD20 from './icons/dice-twenty-faces-twenty.svg?raw';
import iD6 from './icons/dice-six-faces-six.svg?raw';
import iD3 from './icons/dice-six-faces-three.svg?raw';
import iFire from './icons/dice-fire.svg?raw';
import iDShield from './icons/dice-shield.svg?raw';
import iCoins from './icons/two-coins.svg?raw';
import iStar from './icons/round-star.svg?raw';
import iFalling from './icons/falling-star.svg?raw';
import iSwap from './icons/body-swapping.svg?raw';
import iRob from './icons/robber-hand.svg?raw';
import iPortal from './icons/magic-portal.svg?raw';
import iCharm from './icons/charm.svg?raw';
import iMagic from './icons/magic-potion.svg?raw';
import iTrap from './icons/wolf-trap.svg?raw';
import iHealth from './icons/health-potion.svg?raw';
import iGhost from './icons/floating-ghost.svg?raw';
import iBook from './icons/spell-book.svg?raw';
import iClover from './icons/clover.svg?raw';
import iSpark from './icons/sparkles.svg?raw';
import iPiggy from './icons/piggy-bank.svg?raw';
import iShop from './icons/shop.svg?raw';
import iCycle from './icons/cycle.svg?raw';
import iSplit from './icons/split-arrows.svg?raw';
import iMap from './icons/treasure-map.svg?raw';
import iPresent from './icons/present.svg?raw';
import iTornado from './icons/tornado.svg?raw';
import iCrown from './icons/crown.svg?raw';
import iArrow from './icons/plain-arrow.svg?raw';
import iTrophy from './icons/trophy.svg?raw';
import iPodium from './icons/podium.svg?raw';
import iFoot from './icons/footsteps.svg?raw';
import iParty from './icons/party-popper.svg?raw';
import iHour from './icons/hourglass.svg?raw';
import iSpk from './icons/speaker.svg?raw';
import iSpkOff from './icons/speaker-off.svg?raw';
import iFlag from './icons/checkered-flag.svg?raw';
import iJoker from './icons/card-joker.svg?raw';
import iCart from './icons/shopping-cart.svg?raw';
import iDir from './icons/direction-signs.svg?raw';
import iGift from './icons/gift-trap.svg?raw';

export const ICONS = {
  roll: iRoll, dices: iDices, d4: iD4, d8: iD8, d12: iD12, d20: iD20, d6: iD6, d3: iD3, fire: iFire, dshield: iDShield,
  coins: iCoins, star: iStar, falling: iFalling, swap: iSwap, rob: iRob, portal: iPortal, charm: iCharm, magic: iMagic,
  trap: iTrap, health: iHealth, ghost: iGhost, book: iBook, clover: iClover, spark: iSpark, piggy: iPiggy, shop: iShop,
  cycle: iCycle, split: iSplit,
  'treasure-map': iMap, 'present': iPresent, 'tornado': iTornado, 'crown': iCrown, 'plain-arrow': iArrow, 'trophy': iTrophy, 'podium': iPodium, 'footsteps': iFoot, 'party-popper': iParty, 'hourglass': iHour, 'speaker': iSpk, 'speaker-off': iSpkOff, 'checkered-flag': iFlag, 'card-joker': iJoker, 'shopping-cart': iCart, 'direction-signs': iDir, 'gift-trap': iGift,
};
export type IconName = keyof typeof ICONS;

// ---------- サイコロ ----------
export type Shape = 'd4' | 'd6' | 'd8' | 'd12' | 'd20';
export const STAR_FACE = 99; // スターダイスの「★」の目

export interface DiceDef {
  id: string;
  name: string;
  shape: Shape;
  faces: number[]; // 面の数と同じ長さ
  count?: number; // 一度に振る数(ダブル・トリプル)
  price: number;
  color: number; // 本体の色
  ink: number; // 目の色
  rarity: 1 | 2 | 3;
  icon: IconName;
  desc: string;
  coinPerPip?: number; // 出た目 × これ のコインをもらえる
}

const seq = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const DICE: DiceDef[] = [
  { id: 'normal', name: 'ふつうのサイコロ', shape: 'd6', faces: seq(1, 6), price: 0, color: 0xfbfaf4, ink: 0x2a2f45, rarity: 1, icon: 'd6', desc: '1〜6。何度でも使える' },
  { id: 'mini', name: 'ちびダイス', shape: 'd4', faces: [1, 2, 3, 4], price: 3, color: 0x7fd8ff, ink: 0x0b3b66, rarity: 1, icon: 'd4', desc: '1〜4。あと少しだけ進みたいときに' },
  { id: 'steady', name: 'ピッタリダイス', shape: 'd6', faces: [3, 3, 4, 4, 5, 5], price: 5, color: 0x9be38a, ink: 0x1d5a1b, rarity: 1, icon: 'd3', desc: '3・4・5 しか出ない。ねらった所へ' },
  { id: 'back', name: 'バックダイス', shape: 'd6', faces: [-3, -2, -1, 1, 2, 3], price: 5, color: 0x74e0d2, ink: 0x0b4d48, rarity: 1, icon: 'cycle', desc: 'マイナスが出たら うしろへ進む。通りすぎたスターに!' },
  { id: 'octo', name: 'ハチメンダイス', shape: 'd8', faces: seq(1, 8), price: 6, color: 0xffd34d, ink: 0x6a4300, rarity: 1, icon: 'd8', desc: '1〜8。ちょっと遠くまで' },
  { id: 'coin', name: 'コインダイス', shape: 'd6', faces: seq(1, 6), price: 7, color: 0xf4b73a, ink: 0x5a3200, rarity: 2, icon: 'coins', coinPerPip: 2, desc: '1〜6。出た目×2 コインももらえる' },
  { id: 'gamble', name: 'バクチダイス', shape: 'd6', faces: [1, 1, 1, 10, 10, 10], price: 8, color: 0x2b2b36, ink: 0xff5a5a, rarity: 2, icon: 'fire', desc: '1 か 10。運だめし!' },
  { id: 'double', name: 'ダブルダイス', shape: 'd6', faces: seq(1, 6), count: 2, price: 10, color: 0xff9ec7, ink: 0x6d1240, rarity: 2, icon: 'dices', desc: '2つ振って合計。ゾロ目なら +10 コイン' },
  { id: 'dodeca', name: 'ジュウニメンダイス', shape: 'd12', faces: seq(1, 12), price: 10, color: 0xb88cff, ink: 0x2e1263, rarity: 2, icon: 'd12', desc: '1〜12。大きく進める' },
  { id: 'icosa', name: 'ニジュウメンダイス', shape: 'd20', faces: seq(1, 20), price: 15, color: 0xff6b5a, ink: 0x4d0d05, rarity: 3, icon: 'd20', desc: '1〜20。一気に盤をかけ抜ける' },
  { id: 'triple', name: 'トリプルダイス', shape: 'd6', faces: seq(1, 6), count: 3, price: 18, color: 0xffa64d, ink: 0x5a2600, rarity: 3, icon: 'dshield', desc: '3つ振って合計。ゾロ目なら +30 コイン' },
  { id: 'star', name: 'スターダイス', shape: 'd12', faces: [...seq(1, 11), STAR_FACE], price: 22, color: 0x3a4bd6, ink: 0xffe24d, rarity: 3, icon: 'falling', desc: '1〜11 と ★。★ならスターの目の前へワープ!' },
];
export const DICE_BY_ID = new Map(DICE.map((d) => [d.id, d]));

// ---------- アイテム ----------
export type ItemId = 'swap' | 'steal' | 'portal' | 'charm' | 'lucky' | 'trap' | 'boost' | 'ghost' | 'book';
export interface ItemDef {
  id: ItemId;
  name: string;
  price: number;
  icon: IconName;
  model: string; // 3D のモデル名(public/assets/models)
  desc: string;
  when: 'before' | 'passive'; // before = サイコロの前に使う / passive = 持っているだけで効く
  rarity: 1 | 2 | 3;
}
export const ITEMS: ItemDef[] = [
  { id: 'boost', name: 'おかわりポーション', price: 5, icon: 'health', model: 'potion_red', when: 'before', rarity: 1, desc: 'このターン、ふつうのサイコロを1つ追加で振る' },
  { id: 'lucky', name: 'ラッキーポーション', price: 5, icon: 'magic', model: 'potion_green', when: 'before', rarity: 1, desc: 'このターン止まったマスのコインが3倍(赤マスは0)' },
  { id: 'charm', name: 'まもりのお守り', price: 6, icon: 'charm', model: 'necklace', when: 'passive', rarity: 1, desc: '持っているだけで、コインを失うことを1回防ぐ' },
  { id: 'trap', name: 'トラバサミ', price: 7, icon: 'trap', model: 'bones', when: 'before', rarity: 2, desc: '今いるマスにしかける。止まった相手から 10 コインもらう' },
  { id: 'swap', name: 'いれかえの巻物', price: 8, icon: 'swap', model: 'scroll', when: 'before', rarity: 2, desc: '選んだ相手と場所をいれかえる' },
  { id: 'steal', name: 'ドロボウの手', price: 10, icon: 'rob', model: 'goldbar', when: 'before', rarity: 2, desc: '選んだ相手から 5〜15 コインうばう' },
  { id: 'book', name: 'ダイスの魔導書', price: 12, icon: 'book', model: 'book2', when: 'before', rarity: 2, desc: 'ランダムなサイコロを2つもらえる' },
  { id: 'portal', name: 'スターへのとびら', price: 20, icon: 'portal', model: 'scroll_open', when: 'before', rarity: 3, desc: 'スターの目の前へワープする' },
  { id: 'ghost', name: 'おばけのランプ', price: 35, icon: 'ghost', model: 'jewel5', when: 'before', rarity: 3, desc: '選んだ相手のスターを1つうばう' },
];
export const ITEM_BY_ID = new Map(ITEMS.map((d) => [d.id, d]));

export const MAX_DICE = 3; // 持てるサイコロの数(ふつうのサイコロは別)
export const MAX_ITEMS = 3;
export const STAR_PRICE = 20;

// ---------- マス ----------
export type SpaceType = 'blue' | 'red' | 'event' | 'lucky' | 'dice' | 'warp' | 'ghost' | 'bank' | 'start';
export interface SpaceStyle { name: string; color: number; rim: number; icon?: IconName; label?: string; desc: string }
export const SPACE: Record<SpaceType, SpaceStyle> = {
  blue: { name: '青マス', color: 0x2f7bff, rim: 0xdfeaff, label: '+3', desc: 'コインを 3 枚もらう' },
  red: { name: '赤マス', color: 0xf23b3b, rim: 0xffe0e0, label: '−3', desc: 'コインを 3 枚うしなう' },
  event: { name: 'ハプニングマス', color: 0x2fbf5b, rim: 0xe4ffe8, label: '!', desc: '何かが起こる…!' },
  lucky: { name: 'ラッキーマス', color: 0xffc21a, rim: 0xfff6d6, icon: 'clover', desc: '宝箱からごほうび' },
  dice: { name: 'ダイスマス', color: 0x9257ff, rim: 0xf0e6ff, icon: 'dices', desc: 'サイコロを1つもらえる' },
  warp: { name: 'ワープマス', color: 0xff5fcf, rim: 0xffe6f7, icon: 'portal', desc: 'どこかへワープ!' },
  ghost: { name: 'おばけマス', color: 0x3b2c5e, rim: 0xd8ccff, icon: 'ghost', desc: 'おばけがコインを持っていく' },
  bank: { name: 'コイン銀行', color: 0x14b8a6, rim: 0xd5fff9, icon: 'piggy', desc: '通ると 3 コイン預ける。止まると全部もらえる' },
  start: { name: 'スタート', color: 0xffffff, rim: 0xffd84a, icon: 'star', desc: 'スタート地点' },
};

// ---------- キャラクター ----------
export interface CharInfo { id: string; name: string; file: string; thumb: string; color: string; title: string; author: string; model: string }
export const CHARS: CharInfo[] = [
  { id: 'kuroha', name: 'クロハ', file: 'free5.vrm', thumb: 'free5.jpg', color: '#ff5d6c', title: 'しっかり者', author: 'animefreak', model: 'FREE 5' },
  { id: 'kon', name: 'コン', file: 'kitsune.vrm', thumb: 'kitsune.jpg', color: '#ffb02e', title: 'キツネの策士', author: '심심양이', model: '여우녀' },
  { id: 'kii', name: 'キイ', file: 'ki.vrm', thumb: 'ki.jpg', color: '#3fbf6b', title: 'ジャンプ自慢', author: '6', model: 'Ki' },
  { id: 'neon', name: 'ネオン', file: 'neon-neko.vrm', thumb: 'neon-neko.jpg', color: '#5b8cff', title: '気まぐれネコ', author: 'Just Ruchu', model: 'Neon neko free cat girl' },
];
