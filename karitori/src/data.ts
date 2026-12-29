// 作物と強化の数字はここに全部ある
export type CropId = 'carrot' | 'wheat' | 'onion' | 'potato' | 'tomato' | 'corn' | 'pumpkin';
export type Crop = { id: CropId; name: string; price: number; grow: number; tug: number; unlock: number };
/** price: 1個の値段 / grow: 育つ秒数 / tug: 引く重さ / unlock: 種の値段 */
export const CROPS: Crop[] = [
  { id: 'carrot', name: 'にんじん', price: 1, grow: 22, tug: 4, unlock: 0 },
  { id: 'wheat', name: 'こむぎ', price: 2, grow: 14, tug: 2, unlock: 60 },
  { id: 'onion', name: 'たまねぎ', price: 6, grow: 36, tug: 5, unlock: 400 },
  { id: 'potato', name: 'じゃがいも', price: 16, grow: 52, tug: 7, unlock: 2200 },
  { id: 'tomato', name: 'トマト', price: 32, grow: 34, tug: 5, unlock: 9000 },
  { id: 'corn', name: 'とうもろこし', price: 95, grow: 70, tug: 9, unlock: 42000 },
  { id: 'pumpkin', name: 'かぼちゃ', price: 420, grow: 120, tug: 16, unlock: 220000 },
];
export const SPACING = 0.45, MAXN = 80;
export const FIELD = [16, 24, 34, 46, 60, 80]; // 一辺の株の数
export const FRONT = -2.4; // 手前の列の z。畑は奥と左右へ広がる

export type UpId = 'pull' | 'hold' | 'bag' | 'speed' | 'reach' | 'fork' | 'forkW' | 'forkS' | 'field' | 'grow' | 'sow' | 'auto' | 'price';
export type Up = { id: UpId; group: number; name: string; desc: string; icon: string; max: number; cost: number; rate: number; need?: UpId; show: (l: number) => string };
export const GROUPS = ['からだ', 'フォーク', '畑'];
const pow = [1, 1.5, 2.2, 3.4, 5, 8, 16], bag = [10, 20, 40, 70, 120, 200, 350, 600, 1000];
const fw = [1.0, 1.4, 1.9, 2.5, 3.2, 4.0, 5.0], sw = [0.3, 0.8, 1.4, 2.2, 3.4], au = [0, 3, 8, 20, 50, 130, 400];
export const UPS: Up[] = [
  { id: 'pull', group: 0, name: 'ひっぱる力', desc: '少ない回数で抜ける', icon: 'fist', max: 6, cost: 12, rate: 2.3, show: (l) => `力 ${pow[l]}` },
  { id: 'hold', group: 0, name: '長押し', desc: '押しっぱなしで引きつづける', icon: 'hold', max: 1, cost: 20, rate: 1, show: (l) => (l ? '長押しOK' : '1回ずつ') },
  { id: 'bag', group: 0, name: '大きなかご', desc: '一度に運べる数がふえる', icon: 'bag', max: 8, cost: 15, rate: 2.6, show: (l) => `${bag[l]}個` },
  { id: 'speed', group: 0, name: '長ぐつ', desc: '歩くのが速くなる', icon: 'boot', max: 5, cost: 40, rate: 2.4, show: (l) => `速さ ${100 + l * 14}%` },
  { id: 'reach', group: 0, name: '拾う広さ', desc: '落ちた作物が遠くから集まる', icon: 'magnet', max: 6, cost: 70, rate: 2.5, show: (l) => `${(2.2 + l * 0.7).toFixed(1)}m` },
  { id: 'fork', group: 1, name: '熊手フォーク', desc: 'まとめて掘り起こす道具', icon: 'fork', max: 1, cost: 150, rate: 1, show: (l) => (l ? '持っている' : 'まだない') },
  { id: 'forkW', group: 1, name: '幅広の歯', desc: 'ひと振りの広さがふえる', icon: 'width', max: 6, cost: 220, rate: 2.9, need: 'fork', show: (l) => `はば ${fw[l]}m` },
  { id: 'forkS', group: 1, name: '軽い柄', desc: '振る速さが上がる', icon: 'swing', max: 5, cost: 260, rate: 2.7, need: 'fork', show: (l) => `${(1 / (0.62 / (1 + l * 0.28))).toFixed(1)}回/秒` },
  { id: 'field', group: 2, name: '畑を広げる', desc: '柵を動かして植える場所をふやす', icon: 'field', max: 5, cost: 180, rate: 7, show: (l) => `${FIELD[l] ** 2}株` },
  { id: 'auto', group: 2, name: '自動の種まき', desc: 'あいた土に種が勝手に植わる', icon: 'auto', max: 6, cost: 320, rate: 4, show: (l) => (l ? `毎秒 ${au[l]}株` : 'なし') },
  { id: 'sow', group: 2, name: '種のばらまき', desc: '一度にまける広さがふえる', icon: 'sow', max: 4, cost: 45, rate: 3, show: (l) => `はば ${(sw[l] * 2).toFixed(1)}m` },
  { id: 'grow', group: 2, name: 'いい肥料', desc: '作物が早く育つ', icon: 'grow', max: 7, cost: 110, rate: 3.1, show: (l) => `育つ時間 ${Math.round(100 * 0.86 ** l)}%` },
  { id: 'price', group: 2, name: '味の良さ', desc: '作物が高く売れる', icon: 'price', max: 10, cost: 130, rate: 2.8, show: (l) => `値段 ×${(1 + l * 0.3).toFixed(1)}` },
];
export type Levels = Record<UpId, number>;
export const stats = (l: Levels) => ({
  pull: pow[l.pull], hold: l.hold > 0, bag: bag[l.bag], speed: 4.4 * (1 + l.speed * 0.14), reach: 2.2 + l.reach * 0.7, fork: l.fork > 0, forkW: fw[l.forkW],
  forkD: 1.15 + l.forkW * 0.28, forkT: 0.62 / (1 + l.forkS * 0.28), n: FIELD[l.field], auto: au[l.auto], sow: sw[l.sow], grow: 0.86 ** l.grow, price: 1 + l.price * 0.3,
});
export type Stats = ReturnType<typeof stats>;
export const costOf = (u: Up, l: number) => { const c = u.cost * u.rate ** l, m = 10 ** Math.max(0, Math.floor(Math.log10(c)) - 1); return Math.round(c / m) * m; };
export const fmt = (v: number) => {
  v = Math.floor(v); if (v < 1e4) return v.toLocaleString('ja-JP');
  for (const [d, n] of [[1e12, '兆'], [1e8, '億'], [1e4, '万']] as const) if (v >= d) { const x = v / d; return (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : Math.floor(x).toLocaleString('ja-JP')) + n; }
  return String(v);
};
