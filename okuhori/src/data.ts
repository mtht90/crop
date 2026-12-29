// 数値はすべてここ。変えたら `npm run balance` でクリア時間を確認する。
export const W = 13, H = 4, ROWS = 60, TIER_ROWS = 12;
export const GOAL = 100_000_000;

export interface Tier { name: string; hp: number; value: number; color: number; loot: LootKind; ore: string }
export type LootKind = 'coin' | 'bill' | 'silver' | 'gold' | 'gem';
export const TIERS: Tier[] = [
  { name: '土の層', hp: 3, value: 10, color: 0x9a6a42, loot: 'coin', ore: 'oreCoin' },
  { name: '粘土の層', hp: 16, value: 38, color: 0xb0553a, loot: 'bill', ore: 'oreBill' },
  { name: '岩の層', hp: 120, value: 150, color: 0x72808c, loot: 'silver', ore: 'oreSilver' },
  { name: '黒岩の層', hp: 1100, value: 560, color: 0x4b4766, loot: 'gold', ore: 'oreGold' },
  { name: '晶洞', hp: 9000, value: 2200, color: 0x2f7f86, loot: 'gem', ore: 'oreGem' },
];
export const ORE_CHANCE = 0.32, ORE_MULT = 8;
export const tierOf = (row: number) => Math.min(TIERS.length - 1, Math.floor(row / TIER_ROWS));

export type Id = 'pick' | 'speed' | 'crit' | 'area' | 'dynamite' | 'drill' | 'bag' | 'magnet' | 'run' | 'wireless' | 'robot' | 'robotPower' | 'value' | 'luck' | 'repay';
export interface Upgrade { id: Id; name: string; desc: string; max: number; cost: number; grow: number; x: number; y: number; req?: [Id, number] }
export const UPGRADES: Upgrade[] = [
  { id: 'pick', name: 'つるはし強化', desc: '掘る力 1.5倍', max: 14, cost: 60, grow: 2.6, x: 3, y: 2 },
  { id: 'speed', name: '素振り', desc: '掘る速さ +18%', max: 6, cost: 150, grow: 3.6, x: 2, y: 2, req: ['pick', 1] },
  { id: 'crit', name: '会心', desc: '8%で4倍の力', max: 5, cost: 900, grow: 4.2, x: 1, y: 2, req: ['speed', 2] },
  { id: 'area', name: '衝撃波', desc: 'まわりも一緒に砕く', max: 3, cost: 3000, grow: 16, x: 2, y: 1, req: ['speed', 1] },
  { id: 'dynamite', name: 'ダイナマイト', desc: '投げて大爆発。強化で範囲と威力アップ', max: 4, cost: 15000, grow: 8, x: 1, y: 1, req: ['area', 1] },
  { id: 'drill', name: 'ドリル', desc: '掘る速さ 2倍', max: 1, cost: 900000, grow: 1, x: 0, y: 2, req: ['crit', 2] },
  { id: 'bag', name: '大きな袋', desc: '持てる量 1.6倍', max: 8, cost: 40, grow: 3.1, x: 4, y: 2, req: ['pick', 1] },
  { id: 'magnet', name: '磁石', desc: '遠くのお金も吸い寄せる', max: 5, cost: 120, grow: 4, x: 4, y: 1, req: ['bag', 1] },
  { id: 'run', name: '地下足袋', desc: '走る速さ +14%', max: 5, cost: 100, grow: 3.8, x: 4, y: 3, req: ['bag', 1] },
  { id: 'wireless', name: '無線送金', desc: '袋がいっぱいになると、その場で自動入金', max: 1, cost: 120000, grow: 1, x: 5, y: 2, req: ['bag', 4] },
  { id: 'robot', name: '採掘ロボ', desc: '勝手に掘って入金するロボを1台追加', max: 6, cost: 4000, grow: 4.8, x: 2, y: 3, req: ['pick', 3] },
  { id: 'robotPower', name: 'ロボ改造', desc: 'ロボの掘る力 1.6倍', max: 8, cost: 6000, grow: 3.4, x: 1, y: 3, req: ['robot', 1] },
  { id: 'value', name: '相場上昇', desc: 'お金の価値 +30%', max: 10, cost: 400, grow: 3.3, x: 3, y: 1, req: ['pick', 2] },
  { id: 'luck', name: '大当たり', desc: '2%で価値が10倍', max: 5, cost: 2000, grow: 5, x: 3, y: 0, req: ['value', 2] },
  { id: 'repay', name: '借金を完済する', desc: '1億円を一括で返す', max: 1, cost: GOAL, grow: 1, x: 3, y: 3, req: ['pick', 5] },
];
export const byId = Object.fromEntries(UPGRADES.map((u) => [u.id, u])) as Record<Id, Upgrade>;
export type Levels = Record<Id, number>;
export const zeroLevels = () => Object.fromEntries(UPGRADES.map((u) => [u.id, 0])) as Levels;
export const costOf = (u: Upgrade, lv: number) => { const c = u.cost * u.grow ** lv; const m = 10 ** Math.max(0, Math.floor(Math.log10(c)) - 1); return Math.round(c / m) * m; };
export const unlocked = (u: Upgrade, l: Levels) => !u.req || l[u.req[0]] >= u.req[1];

export function stats(l: Levels) {
  return {
    power: 1.5 ** l.pick,
    interval: 0.42 / (1 + 0.18 * l.speed) / (l.drill ? 2 : 1),
    crit: 0.08 * l.crit,
    radius: [0, 1.15, 1.7, 2.35][l.area],
    boomRadius: 1.9 + 0.55 * l.dynamite,
    boomPower: 1.5 ** l.pick * (8 + 6 * l.dynamite),
    boomWait: 11 - l.dynamite,
    bag: Math.round(30 * 1.6 ** l.bag),
    magnet: 1.9 + 1.1 * l.magnet,
    speed: 5 * (1 + 0.14 * l.run),
    robotPower: 1.5 ** l.pick * 0.4 * 1.6 ** l.robotPower,
    value: 1.3 ** l.value,
    luck: 0.02 * l.luck,
  };
}
// 山を替えるたびに硬さと価値が上がる
export const hillMult = (hill: number) => 5 ** hill;
export const hillValue = (hill: number) => 3 ** hill;

export function yen(n: number): string {
  n = Math.floor(n);
  const cut = (v: number) => (v >= 100 ? Math.floor(v).toLocaleString('ja-JP') : (Math.floor(v * 10) / 10).toString());
  if (n < 1e4) return n.toLocaleString('ja-JP') + '円';
  if (n < 1e8) return cut(n / 1e4) + '万円';
  if (n < 1e12) return (Math.floor(n / 1e6) / 100).toString() + '億円';
  return cut(n / 1e12) + '兆円';
}
