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
  desc: string;
  icon: string;
  max?: number;
}
export const UPGRADES: UpgradeDef[] = [
  { id: 'rate', name: '連射', desc: '連射速度 +25%', icon: '⚡' },
  { id: 'dmg', name: 'ルーン強化', desc: 'ダメージ +2', icon: '✦' },
  { id: 'spread', name: '拡散', desc: '弾が1発増える(最大6)', icon: '✳', max: 5 },
  { id: 'pierce', name: '貫通', desc: '敵を1体多く貫く(最大4)', icon: '➶', max: 4 },
  { id: 'blast', name: '爆裂', desc: '命中時に周りも巻きこむ', icon: '✸' },
  { id: 'magnet', name: '磁力', desc: 'クリスタルの回収範囲が広がる', icon: '◎' },
  { id: 'maxhp', name: '生命の紋章', desc: '最大HP +25、全回復', icon: '♥' },
  { id: 'heal', name: '癒しの泉', desc: 'HPを50%回復', icon: '✚' },
  { id: 'ricochet', name: '跳弾', desc: '当たった弾が近くの敵へ跳ねる(最大3回)', icon: '↯', max: 3 },
  { id: 'reload', name: '早撃ち装填', desc: 'リロード時間 -30%', icon: '⟳', max: 3 },
  { id: 'mag', name: '大型シリンダー', desc: '装弾数 +3', icon: '◉', max: 4 },
  { id: 'fire', name: '炎の弾', desc: '当たった敵を燃やし続ける', icon: '✺', max: 3 },
  { id: 'chain', name: '雷の弾', desc: '命中時に雷が近くの敵へ走る', icon: 'ϟ', max: 3 },
];
