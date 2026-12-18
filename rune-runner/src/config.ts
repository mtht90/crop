// 数値の設定
export type EnemyKind = 'puglin' | 'imp' | 'orc' | 'heavy' | 'boss';

export interface EnemySpec {
  model: 'puglin' | 'imp' | 'orc' | 'orc_armor';
  hp: number;
  speed: number; // 地面に対する速さ m/s
  height: number;
  clip: 'Jog_Fwd_Loop' | 'Sprint_Loop' | 'Walk_Loop';
  skins: string[]; // 色違いテクスチャ(無ければ元の色)
  tint?: [number, number, number];
  dmg: number; // 主人公に触れたときのダメージ
  xp: number;
  radius: number;
}

export const ENEMIES: Record<EnemyKind, EnemySpec> = {
  puglin: { model: 'puglin', hp: 5, speed: 2.6, height: 1.35, clip: 'Jog_Fwd_Loop', skins: ['puglin_green', 'puglin_red', 'puglin_blue'], dmg: 8, xp: 1, radius: 0.5 },
  imp: { model: 'imp', hp: 6, speed: 4.6, height: 1.6, clip: 'Sprint_Loop', skins: ['imp_red', 'imp_blue'], dmg: 10, xp: 2, radius: 0.5 },
  orc: { model: 'orc', hp: 18, speed: 3.2, height: 2.3, clip: 'Jog_Fwd_Loop', skins: [''], dmg: 15, xp: 4, radius: 0.65 },
  heavy: { model: 'orc_armor', hp: 48, speed: 1.7, height: 3.4, clip: 'Walk_Loop', skins: ['orc_red'], tint: [0.55, 0.32, 0.3], dmg: 26, xp: 10, radius: 0.95 },
  boss: { model: 'orc_armor', hp: 560, speed: 0, height: 6.2, clip: 'Walk_Loop', skins: ['orc_blue'], tint: [0.42, 0.36, 0.5], dmg: 40, xp: 60, radius: 1.7 },
};

export const BOSS_NAME = 'オーク将軍ゴルドラ';
export const BOSS_INTERVAL = 75;
export const BOSS_STOP_Z = -16;
export const SPAWN_Z = -60;
export const X_LIMIT = 4.6;
export const SPEED_START = 6;
export const SPEED_MAX = 10;
export const CRIT_CHANCE = 0.12;

export function runSpeed(t: number) {
  return SPEED_START + (SPEED_MAX - SPEED_START) * Math.min(1, t / 240);
}
export function hpScale(t: number) {
  return 1 + t / 90;
}
export function xpNeed(lv: number) {
  return Math.round(4 + lv * 3 + Math.pow(lv, 1.6));
}

export type UpgradeId =
  | 'rate' | 'dmg' | 'spread' | 'pierce' | 'blast' | 'magnet' | 'maxhp' | 'heal'
  | 'ricochet' | 'reload' | 'mag' | 'fire' | 'chain';
export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  /** n 段階ぶんの効果の説明(レアなカードほど n が大きい) */
  desc: (n: number) => string;
  /** カードの種類の行 */
  type: string;
  /** 属性(カードの色) */
  el: 'gun' | 'arcane' | 'fire' | 'storm' | 'life';
  flavor: string;
  max?: number;
}

/** カードのレア度: 上がるほど一度に何段階も強くなる */
export const RARITIES = [
  { key: 'c', name: 'コモン', weight: 62, steps: 1 },
  { key: 'r', name: 'レア', weight: 27, steps: 2 },
  { key: 'e', name: 'エピック', weight: 9, steps: 3 },
  { key: 'l', name: 'レジェンド', weight: 2, steps: 4 },
] as const;
export type Rarity = 0 | 1 | 2 | 3;
export function rollRarity(lv: number): Rarity {
  // レベルが上がるほど、少しだけ良いカードが出やすい
  const w = RARITIES.map((r, i) => r.weight * (i === 0 ? 1 : 1 + Math.min(lv, 30) * 0.03));
  let x = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) if ((x -= w[i]) <= 0) return i as Rarity;
  return 0;
}

const pct = (v: number) => Math.round(v * 100);
export const UPGRADES: UpgradeDef[] = [
  { id: 'rate', name: '連射', type: '銃の改造', el: 'gun', desc: (n) => `連射速度 +${pct(1.25 ** n - 1)}%`, flavor: '引き金はもっと軽くできる。' },
  { id: 'dmg', name: 'ルーン強化', type: 'ルーン', el: 'arcane', desc: (n) => `弾のダメージ +${2 * n}`, flavor: '刻むほどに、弾は重くなる。' },
  { id: 'spread', name: '拡散', type: '銃の改造', el: 'gun', desc: (n) => `弾が ${n} 発増える`, flavor: '狙いは要らない。数で押せ。', max: 5 },
  { id: 'pierce', name: '貫通', type: '魔弾', el: 'arcane', desc: (n) => `敵を ${n} 体多く貫く`, flavor: '一列に並んだなら、一発で足りる。', max: 4 },
  { id: 'blast', name: '爆裂', type: '魔弾', el: 'fire', desc: (n) => `命中時の爆発の範囲と威力 +${n}`, flavor: '静かな狩りは趣味じゃない。' },
  { id: 'magnet', name: '知恵のルーン', type: 'ルーン', el: 'arcane', desc: (n) => `経験値 +${25 * n}%`, flavor: '倒した数だけ、賢くなる。' },
  { id: 'maxhp', name: '生命の紋章', type: '祝福', el: 'life', desc: (n) => `最大HP +${25 * n}、全回復`, flavor: '倒れない者が、最後に勝つ。' },
  { id: 'heal', name: '癒しの泉', type: '祝福', el: 'life', desc: (n) => `HP を ${Math.min(100, 30 + 20 * n)}% 回復`, flavor: '一口で、また走れる。' },
  { id: 'ricochet', name: '跳弾', type: '魔弾', el: 'storm', desc: (n) => `当たった弾が近くの敵へ ${n} 回跳ねる`, flavor: '外れた弾など、一発もない。', max: 3 },
  { id: 'reload', name: '早撃ち装填', type: '銃の改造', el: 'gun', desc: (n) => `リロード時間 -${pct(1 - 0.7 ** n)}%`, flavor: '指が覚えるまで、何千回でも。', max: 3 },
  { id: 'mag', name: '大型シリンダー', type: '銃の改造', el: 'gun', desc: (n) => `装弾数 +${3 * n}`, flavor: '六発では足りない夜がある。', max: 4 },
  { id: 'fire', name: '炎の弾', type: '魔弾', el: 'fire', desc: (n) => `当たった敵が燃え続ける(火力 +${n})`, flavor: '撃ってから、燃えるまでが長い。', max: 3 },
  { id: 'chain', name: '雷の弾', type: '魔弾', el: 'storm', desc: (n) => `命中時、雷が近くの敵 ${n} 体へ走る`, flavor: '一体に撃てば、群れが痺れる。', max: 3 },
];
