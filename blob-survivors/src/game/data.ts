/** Static game data: weapons, passives, enemies, meta upgrades. */
export const RUN_TIME = 300; // 5 minutes
export const MAX_WEAPONS = 6, MAX_PASSIVES = 6, WEAPON_MAX = 8, PASSIVE_MAX = 5;

export type WeaponId = 'star' | 'heart' | 'thunder' | 'slash' | 'axe' | 'ice' | 'meteor' | 'book' | 'bow' | 'potion' | 'knife' | 'friend' | 'dash' | 'claw' | 'wave' | 'heal' | 'quake' | 'tornado' | 'laser' | 'hole';
export type PassiveId = 'ring' | 'necklace' | 'crown' | 'glove' | 'tome' | 'chalice' | 'pouch' | 'heartp' | 'key' | 'coin' | 'shield';

export interface WeaponDef { id: WeaponId; name: string; evo: string; with: PassiveId; icon: string; tint?: number; desc: string; evoDesc: string; lv: string[] }
export const WEAPONS: WeaponDef[] = [
  { id: 'star', name: 'マジックミサイル', evo: '流星群', with: 'crown', icon: 'kk_wand', desc: 'いちばん近い敵へ、追いかける流れ星を放つ。', evoDesc: '空から流星が次々と降りそそぐ。',
    lv: ['魔弾 +1', 'ダメージ +5', '魔弾 +1', 'クールダウン -15%', '魔弾 +1', 'ダメージ +8', '貫通 +1'] },
  { id: 'heart', name: 'オービットソード', evo: '千剣の結界', with: 'necklace', icon: 'kk_sword_1handed', desc: '光る剣が体のまわりを回り、ふれた敵を斬る。', evoDesc: '剣が六本に増え、結界から衝撃波を放つ。',
    lv: ['剣 +1', '範囲 +20%', 'ダメージ +4', '剣 +1', '回転速度 +25%', 'ダメージ +6', '剣 +1'] },
  { id: 'thunder', name: 'サンダーロッド', evo: '雷神の杖', with: 'ring', icon: 'kk_staff', desc: '空から雷を落とし、近くの敵へ連鎖する。', evoDesc: '雷が雨のように降り、どこまでも連鎖する。',
    lv: ['連鎖 +1', 'ダメージ +8', '落雷 +1', 'クールダウン -15%', '連鎖 +1', 'ダメージ +10', '落雷 +1'] },
  { id: 'slash', name: 'スピンスラッシュ', evo: '真空斬', with: 'glove', icon: 'kk_sword_1handed', desc: '360°の斬撃でまわりの敵をまとめて斬る。', evoDesc: '二段の回転斬りと真空の刃が飛び散る。',
    lv: ['範囲 +15%', 'ダメージ +6', 'クールダウン -12%', '範囲 +15%', 'ダメージ +8', '二連撃', 'ダメージ +10'] },
  { id: 'axe', name: 'トマホーク', evo: 'ツイントマホーク', with: 'shield', icon: 'kk_axe_1handed', desc: '狙った方向へ飛んで戻ってくる斧。どこまでも貫通。', evoDesc: '巨大な斧が二方向へ飛び、竜巻をまとって戻る。',
    lv: ['斧 +1', 'ダメージ +6', '飛距離 +20%', '斧 +1', 'ダメージ +8', 'クールダウン -15%', '斧 +1'] },
  { id: 'ice', name: 'アイスシャード', evo: 'ブリザード', with: 'chalice', icon: 'Snowflake1', desc: 'まわりの地面から氷柱が生え、砕けて敵を凍らせる。', evoDesc: '吹雪をまとい、氷柱が絶え間なく生え続ける。',
    lv: ['氷柱 +2', 'ダメージ +5', '範囲 +15%', '氷柱 +2', '凍結時間 +50%', 'ダメージ +8', '氷柱 +3'] },
  { id: 'meteor', name: 'メテオ', evo: 'メテオスウォーム', with: 'tome', icon: 'Rock_Medium_1', tint: 0xff7a30, desc: '燃える隕石を落とし、爆発と衝撃波を起こす。', evoDesc: 'いくつもの隕石が空から降りそそぐ。',
    lv: ['ダメージ +15', '範囲 +15%', 'メテオ +1', 'クールダウン -15%', 'ダメージ +20', '範囲 +20%', 'メテオ +1'] },
  { id: 'book', name: 'アルカナオーブ', evo: 'アルカナサークル', with: 'pouch', icon: 'kk_spellbook_open', desc: '魔力の炎をまとったオーブがまわりを飛びまわる。', evoDesc: 'オーブが増え、足もとの魔法陣が敵を弱らせる。',
    lv: ['オーブ +1', 'ダメージ +5', '範囲 +15%', 'オーブ +1', '速度 +20%', 'ダメージ +7', 'オーブ +1'] },
  { id: 'bow', name: 'シャイニングアロー', evo: '矢の雨', with: 'pouch', icon: 'kk_arrow_bow', desc: '狙った方向へ扇状に光の矢を放つ。', evoDesc: '空から光の矢が雨のように降りそそぐ。',
    lv: ['矢 +1', 'ダメージ +4', '貫通 +1', '矢 +1', 'クールダウン -15%', 'ダメージ +6', '矢 +2'] },
  { id: 'potion', name: 'フレイムボトル', evo: '業火', with: 'heartp', icon: 'potion', desc: '投げたビンが割れ、燃えさかる炎の海になる。', evoDesc: '巨大な炎が広がり、長く燃え続ける。',
    lv: ['ビン +1', 'ダメージ +3', '範囲 +20%', '持続 +30%', 'ビン +1', 'ダメージ +5', '範囲 +20%'] },
  { id: 'knife', name: 'スローイングナイフ', evo: '千本ナイフ', with: 'key', icon: 'kk_dagger', desc: '狙った方向へすばやくナイフを投げる。', evoDesc: '無数のナイフが嵐のように飛び続ける。',
    lv: ['ナイフ +1', 'ダメージ +3', 'ナイフ +1', '貫通 +1', 'ナイフ +1', 'ダメージ +5', 'クールダウン -20%'] },
  { id: 'friend', name: 'ウィスプ', evo: 'ウィスプの群れ', with: 'coin', icon: 'crystal', desc: '青い炎の精霊がそばを飛び、魔弾で援護する。', evoDesc: 'ウィスプが四体に増え、魔弾を連射する。',
    lv: ['連射 +1', 'ダメージ +4', 'ウィスプ +1', '弾速 +25%', 'ダメージ +6', 'クールダウン -20%', 'ウィスプ +1'] },
  { id: 'claw', name: 'ビーストクロー', evo: '獣王乱舞', with: 'glove', icon: 'kk_dagger', desc: '踏みこみながら、前方を爪で連続で切りさく。', evoDesc: '',
    lv: ['ダメージ +4', '範囲 +15%', 'ダメージ +5', '連撃速度 +15%', 'ダメージ +6', '範囲 +15%', 'ダメージ +8'] },
  { id: 'wave', name: 'クレセントウェーブ', evo: '斬空波・極', with: 'ring', icon: 'kk_sword_1handed', desc: '敵を貫いて飛ぶ、大きな三日月の斬撃を放つ。', evoDesc: '',
    lv: ['ダメージ +6', '斬撃 +1', '大きさ +20%', 'ダメージ +8', '斬撃 +1', '大きさ +20%', 'ダメージ +12'] },
  { id: 'heal', name: 'ヒーリングライト', evo: '聖域', with: 'chalice', icon: 'Heart', desc: 'HPを回復し、光の輪でまわりの敵を押しかえす。', evoDesc: '',
    lv: ['回復 +3%', 'ダメージ +8', '回復 +3%', '範囲 +20%', '回復 +4%', 'ダメージ +10', '回復 +5%'] },
  { id: 'dash', name: 'ソニックエッジ', evo: '瞬迅斬・乱', with: 'glove', icon: 'kk_sword_1handed', desc: '目にもとまらぬ速さで敵の間をかけぬけて斬る。', evoDesc: '',
    lv: ['ダメージ +6', '斬りぬけ +1', 'ダメージ +8', '範囲 +20%', '斬りぬけ +1', 'ダメージ +10', '斬りぬけ +1'] },
  { id: 'quake', name: 'グランドインパクト', evo: '天地鳴動', with: 'shield', icon: 'Rock_Medium_1', desc: '高く跳んで地面をたたき、衝撃波で気絶させる。', evoDesc: '',
    lv: ['ダメージ +15', '範囲 +12%', '気絶 +0.5秒', 'ダメージ +20', '範囲 +12%', '衝撃波 +1', 'ダメージ +30'] },
  { id: 'tornado', name: 'トルネード', evo: '大竜巻', with: 'crown', icon: 'crystal', desc: '敵を吸いよせながら進む竜巻を呼ぶ。', evoDesc: '',
    lv: ['ダメージ +3', '竜巻 +1', '吸引 +20%', 'ダメージ +4', '持続 +1秒', '竜巻 +1', 'ダメージ +6'] },
  { id: 'laser', name: 'ルミナスレイ', evo: '極光', with: 'tome', icon: 'kk_staff', desc: '前方の敵をまとめて焼く、極太の光線を放つ。', evoDesc: '',
    lv: ['ダメージ +4', '太さ +20%', 'ダメージ +5', '長さ +20%', 'ダメージ +6', '太さ +20%', 'ダメージ +8'] },
  { id: 'hole', name: 'グラビティホール', evo: '虚空', with: 'pouch', icon: 'crystal', desc: '重力の渦が敵を一点に集め、大爆発を起こす。', evoDesc: '',
    lv: ['ダメージ +20', '範囲 +12%', '吸引 +20%', 'ダメージ +25', '範囲 +12%', 'ダメージ +30', '爆発 二連'] },
];
export const W = Object.fromEntries(WEAPONS.map((w) => [w.id, w])) as Record<WeaponId, WeaponDef>;

export interface PassiveDef { id: PassiveId; name: string; icon: string; desc: string; per: string }
export const PASSIVES: PassiveDef[] = [
  { id: 'ring', name: '指輪', icon: 'Ring1', desc: '攻撃力アップ', per: '攻撃力 +10%' },
  { id: 'necklace', name: 'ネックレス', icon: 'Necklace1', desc: '攻撃範囲アップ', per: '範囲 +10%' },
  { id: 'crown', name: '王冠', icon: 'Crown', desc: '経験値アップ', per: '経験値 +10%' },
  { id: 'glove', name: 'グローブ', icon: 'Glove', desc: '攻撃スピードアップ', per: '攻撃・弾の速さ +10%' },
  { id: 'tome', name: '魔導書', icon: 'kk_spellbook_open', desc: 'クールダウン短縮', per: 'クールダウン -8%' },
  { id: 'chalice', name: '聖杯', icon: 'Chalice', desc: 'HP自然回復', per: '毎秒 +0.25 HP' },
  { id: 'pouch', name: 'ポーチ', icon: 'Pouch', desc: '拾える範囲アップ', per: '回収範囲 +30%' },
  { id: 'heartp', name: 'ハートのかけら', icon: 'Heart_Half', desc: '最大HPアップ', per: '最大HP +20' },
  { id: 'key', name: 'カギ', icon: 'Key1', desc: '幸運アップ（会心・宝箱）', per: '幸運 +10%' },
  { id: 'coin', name: 'コイン', icon: 'Coin', desc: 'コイン獲得アップ', per: 'コイン +20%' },
  { id: 'shield', name: 'まもりの盾', icon: 'kk_shield_round', desc: '受けるダメージ軽減', per: '防御 +1' },
];
export const PS = Object.fromEntries(PASSIVES.map((p) => [p.id, p])) as Record<PassiveId, PassiveDef>;

// ---------------------------------------------------------------- enemies
export interface EnemyDef { name: string; hp: number; spd: number; dmg: number; h: number; xp: number; fly?: boolean; hop?: number; boss?: boolean; tint?: number;
  /** baked model (public/assets/mon2) with its own attack clip; stride = ground covered by one walk cycle, in body heights; hit = when the blow lands in the attack clip (0..1) */
  m2?: boolean; stride?: number; hit?: number }
export const ENEMIES: Record<string, EnemyDef> = {
  Mushroom: { name: 'Mushroom', hp: 9, spd: 1.25, dmg: 6, h: 0.72, xp: 1, hop: 1 },
  Cactus: { name: 'Cactus', hp: 26, spd: 1.2, dmg: 10, h: 0.85, xp: 2 },
  Bat: { name: 'Bat', hp: 10, spd: 2.8, dmg: 6, h: 0.55, xp: 1, fly: true },
  GreenDemon: { name: 'GreenDemon', hp: 70, spd: 1.5, dmg: 15, h: 1.05, xp: 5 },
  Demon: { name: 'Demon', hp: 110, spd: 1.6, dmg: 18, h: 1.25, xp: 8 },
  // OpenGameArt monsters (HP and damage are relative: stage() scales every line-up to the same average)
  Slime: { name: 'Slime', hp: 11, spd: 1.2, dmg: 6, h: 0.75, xp: 1, stride: 0.9 },
  Rat: { name: 'Rat', hp: 7, spd: 2.1, dmg: 5, h: 0.5, xp: 1, stride: 2.2 },
  Beetle: { name: 'Beetle', hp: 10, spd: 1.8, dmg: 6, h: 0.34, xp: 1, stride: 2.6 },
  Boar: { name: 'Boar', hp: 18, spd: 1.7, dmg: 8, h: 0.8, xp: 1, stride: 1.7 },
  Wolf: { name: 'Wolf', hp: 14, spd: 2.4, dmg: 7, h: 0.8, xp: 1, stride: 2.6 },
  GobShaman: { name: 'GobShaman', hp: 16, spd: 1.5, dmg: 9, h: 1.15, xp: 2, stride: 1.1 },
  WolfRider: { name: 'WolfRider', hp: 24, spd: 2.2, dmg: 10, h: 1.35, xp: 2, stride: 1.6 },
  ArmorBoar: { name: 'ArmorBoar', hp: 32, spd: 1.5, dmg: 11, h: 1.05, xp: 3, stride: 1.4 },
  Stalker: { name: 'Stalker', hp: 12, spd: 2.3, dmg: 7, h: 0.8, xp: 2, fly: true },
  Scorpion: { name: 'Scorpion', hp: 24, spd: 1.6, dmg: 10, h: 1.0, xp: 2, stride: 1 },
  Triton: { name: 'Triton', hp: 24, spd: 1.6, dmg: 10, h: 1.3, xp: 2, stride: 0.9 },
  Cerberus: { name: 'Cerberus', hp: 28, spd: 2.2, dmg: 11, h: 1.0, xp: 3, stride: 1.7 },
  Outlaw: { name: 'Outlaw', hp: 24, spd: 1.7, dmg: 10, h: 1.4, xp: 2, stride: 0.9 },
  SkeletonBow: { name: 'SkeletonBow', hp: 18, spd: 1.6, dmg: 9, h: 1.2, xp: 2, stride: 0.9 },
  Orc: { name: 'Orc', hp: 44, spd: 1.3, dmg: 13, h: 1.5, xp: 4, stride: 0.9 },
  Mimic: { name: 'Mimic', hp: 90, spd: 1.5, dmg: 10, h: 0.75, xp: 8, hop: 1 },
  BoarRider: { name: 'BoarRider', hp: 1500, spd: 1.75, dmg: 20, h: 2.6, xp: 60, boss: true, stride: 1.1, hit: 0.5 },
  Ogre: { name: 'Ogre', hp: 1700, spd: 1.55, dmg: 22, h: 2.8, xp: 60, boss: true, stride: 1, hit: 0.7 },
  Minotaur: { name: 'Minotaur', hp: 2800, spd: 1.65, dmg: 24, h: 3.0, xp: 80, boss: true, stride: 1, hit: 0.45 },
  SpiderQueen: { name: 'SpiderQueen', hp: 4200, spd: 1.6, dmg: 25, h: 1.7, xp: 80, boss: true, stride: 1.2, hit: 0.55 },
  UndeadMage: { name: 'UndeadMage', hp: 1700, spd: 1.4, dmg: 22, h: 3.0, xp: 60, boss: true, fly: true, hit: 0.55 },
  BoneGolem: { name: 'BoneGolem', hp: 1700, spd: 1.4, dmg: 23, h: 3.1, xp: 60, boss: true, stride: 0.75, hit: 0.55 },
  GolemStone: { name: 'GolemStone', hp: 2800, spd: 1.4, dmg: 24, h: 2.9, xp: 80, boss: true, stride: 0.9, hit: 0.5 },
  GolemFire: { name: 'GolemFire', hp: 4200, spd: 1.5, dmg: 26, h: 3.0, xp: 100, boss: true, stride: 0.9, hit: 0.5 },
  GolemIce: { name: 'GolemIce', hp: 4200, spd: 1.5, dmg: 26, h: 3.0, xp: 100, boss: true, stride: 0.9, hit: 0.5 },
  BoneLord: { name: 'BoneLord', hp: 4200, spd: 1.55, dmg: 27, h: 3.3, xp: 100, boss: true, stride: 0.9, hit: 0.52 },
  PotPlant: { name: 'PotPlant', hp: 14, spd: 1.2, dmg: 7, h: 1.2, xp: 1, stride: 1 },
  Backstabber: { name: 'Backstabber', hp: 12, spd: 2.1, dmg: 7, h: 1.15, xp: 1, stride: 1.4 },
  GobBandit: { name: 'GobBandit', hp: 17, spd: 1.7, dmg: 8, h: 1.2, xp: 1, stride: 1.2 },
  CrabEarth: { name: 'CrabEarth', hp: 20, spd: 1.5, dmg: 8, h: 0.85, xp: 2, stride: 1.3 },
  CrabFire: { name: 'CrabFire', hp: 26, spd: 1.6, dmg: 10, h: 0.9, xp: 2, stride: 1.3 },
  CrabWater: { name: 'CrabWater', hp: 24, spd: 1.55, dmg: 9, h: 0.9, xp: 2, stride: 1.3 },
  SkelSoldier: { name: 'SkelSoldier', hp: 18, spd: 1.75, dmg: 9, h: 1.35, xp: 2, stride: 1.1 },
  SkelMage: { name: 'SkelMage', hp: 20, spd: 1.45, dmg: 10, h: 1.45, xp: 2, stride: 0.9 },
  SkelCaptain: { name: 'SkelCaptain', hp: 32, spd: 1.6, dmg: 11, h: 1.5, xp: 3, stride: 1 },
  ChestMimic: { name: 'ChestMimic', hp: 90, spd: 1.5, dmg: 10, h: 1.1, xp: 8, stride: 1 },
  GobKnight: { name: 'GobKnight', hp: 1500, spd: 1.75, dmg: 20, h: 2.4, xp: 60, boss: true, stride: 1.1, hit: 0.38 },
  MushBoss: { name: 'MushBoss', hp: 1500, spd: 1.45, dmg: 20, h: 3, xp: 60, boss: true, stride: 0.55, hit: 0.4 },
  GobCommander: { name: 'GobCommander', hp: 1700, spd: 1.55, dmg: 22, h: 2.7, xp: 60, boss: true, stride: 1, hit: 0.45 },
  GobKing: { name: 'GobKing', hp: 2800, spd: 1.6, dmg: 24, h: 2.9, xp: 80, boss: true, stride: 1, hit: 0.42 },
  OrcBerserk: { name: 'OrcBerserk', hp: 2800, spd: 1.75, dmg: 24, h: 2.9, xp: 80, boss: true, stride: 1.1, hit: 0.4 },
  RockGolem: { name: 'RockGolem', hp: 1700, spd: 1.4, dmg: 23, h: 2.8, xp: 60, boss: true, stride: 0.8, hit: 0.42 },
  SandGolem: { name: 'SandGolem', hp: 1700, spd: 1.45, dmg: 23, h: 3, xp: 60, boss: true, stride: 0.9, hit: 0.42 },
  BullKnight: { name: 'BullKnight', hp: 2800, spd: 1.6, dmg: 25, h: 2.9, xp: 80, boss: true, stride: 1, hit: 0.42 },
  SkelGeneral: { name: 'SkelGeneral', hp: 1700, spd: 1.55, dmg: 23, h: 2.9, xp: 60, boss: true, stride: 1, hit: 0.42 },
  DarkGolem: { name: 'DarkGolem', hp: 1700, spd: 1.5, dmg: 23, h: 2.9, xp: 60, boss: true, stride: 0.95, hit: 0.45 },
  FireDrake: { name: 'FireDrake', hp: 4200, spd: 1.5, dmg: 19, h: 2.9, xp: 100, boss: true, stride: 1.1, hit: 0.42 },
  RedDragon: { name: 'RedDragon', hp: 4200, spd: 1.5, dmg: 27, h: 2.9, xp: 100, boss: true, stride: 0.8, hit: 0.55 },
  // the player's picks of 2026-12
  EarBat: { name: 'EarBat', hp: 9, spd: 2.5, dmg: 6, h: 0.8, xp: 1, fly: true },
  ZombieSquirrel: { name: 'ZombieSquirrel', hp: 11, spd: 2.3, dmg: 7, h: 0.75, xp: 1, stride: 2.4 },
  SpikeShroom: { name: 'SpikeShroom', hp: 16, spd: 1.15, dmg: 8, h: 0.95, xp: 1, stride: 0.6 },
  MushMerchant: { name: 'MushMerchant', hp: 15, spd: 1.6, dmg: 7, h: 1.2, xp: 1, stride: 1.2 },
  GobCook: { name: 'GobCook', hp: 22, spd: 1.5, dmg: 9, h: 1.2, xp: 2, stride: 1 },
  SkelWarrior: { name: 'SkelWarrior', hp: 20, spd: 1.85, dmg: 9, h: 1.35, xp: 2, stride: 1.4 },
  RoosterHero: { name: 'RoosterHero', hp: 1700, spd: 1.75, dmg: 22, h: 2.5, xp: 60, boss: true, stride: 1.5, hit: 0.42 },
  ForestGiant: { name: 'ForestGiant', hp: 1700, spd: 1.45, dmg: 23, h: 3.0, xp: 60, boss: true, stride: 0.9, hit: 0.44 },
  BuffWolf: { name: 'BuffWolf', hp: 2800, spd: 1.75, dmg: 24, h: 2.8, xp: 80, boss: true, stride: 1.1, hit: 0.42 },
  SnowBrute: { name: 'SnowBrute', hp: 2800, spd: 1.5, dmg: 24, h: 2.8, xp: 80, boss: true, stride: 0.9 },
  AxeOrc: { name: 'AxeOrc', hp: 2800, spd: 1.6, dmg: 24, h: 2.8, xp: 80, boss: true, stride: 0.9 },
  RedWyvern: { name: 'RedWyvern', hp: 2800, spd: 1.7, dmg: 24, h: 1.45, xp: 80, boss: true, fly: true },
  NightWyvern: { name: 'NightWyvern', hp: 2800, spd: 1.7, dmg: 24, h: 1.5, xp: 80, boss: true, fly: true },
  EmberDragon: { name: 'EmberDragon', hp: 4200, spd: 1.55, dmg: 26, h: 2.6, xp: 100, boss: true, fly: true },
  FrostDragon: { name: 'FrostDragon', hp: 4200, spd: 1.55, dmg: 26, h: 2.6, xp: 100, boss: true, fly: true },
  MagmaHound: { name: 'MagmaHound', hp: 2800, spd: 1.85, dmg: 24, h: 2.3, xp: 80, boss: true, stride: 1.9 },
  ScytheWolf: { name: 'ScytheWolf', hp: 2800, spd: 1.8, dmg: 24, h: 2.7, xp: 80, boss: true, stride: 1 },
  Naga: { name: 'Naga', hp: 4200, spd: 1.5, dmg: 26, h: 3.1, xp: 100, boss: true, stride: 1 },
  BladeMino: { name: 'BladeMino', hp: 2800, spd: 1.6, dmg: 25, h: 3.0, xp: 80, boss: true, stride: 0.9 },
  UndeadMino: { name: 'UndeadMino', hp: 2800, spd: 1.5, dmg: 25, h: 3.0, xp: 80, boss: true, stride: 0.9 },
  ClawCherub: { name: 'ClawCherub', hp: 2800, spd: 1.55, dmg: 25, h: 3.0, xp: 80, boss: true, stride: 0.75 },
  // bosses
  Yeti: { name: 'Yeti', hp: 900, spd: 1.55, dmg: 18, h: 2.6, xp: 40, boss: true },
  Tree: { name: 'Tree', hp: 1700, spd: 1.35, dmg: 22, h: 3.0, xp: 60, boss: true },
  Cyclops: { name: 'Cyclops', hp: 2800, spd: 1.65, dmg: 24, h: 3.0, xp: 80, boss: true },
  Cthulhu: { name: 'Cthulhu', hp: 4200, spd: 1.5, dmg: 26, h: 3.0, xp: 100, boss: true, fly: true },
  YellowDragon: { name: 'YellowDragon', hp: 2800, spd: 1.45, dmg: 24, h: 3.0, xp: 60, boss: true, fly: true },
};
export const BOSS_JP: Record<string, string> = { Yeti: 'もこもこイエティ', Tree: 'もりのトレント', Cyclops: 'ひとつめサイクロプス', Cthulhu: 'ふかみのクトゥルフ', YellowDragon: 'こがねのドラゴン',
  BoarRider: 'いのしし乗りの長', Ogre: 'あばれオーガ', Minotaur: '大おののミノタウロス', SpiderQueen: 'どくぐもの女王', UndeadMage: 'しりょう術師', BoneGolem: 'ほねのゴーレム', GolemStone: '岩のゴーレム', GolemFire: 'ほのおのゴーレム', GolemIce: 'こおりのゴーレム', BoneLord: 'がいこつ将軍',
  GobKnight: 'ゴブリンの騎士', MushBoss: 'おばけキノコの主', GobCommander: 'ゴブリンの隊長', GobKing: 'ゴブリンの王', OrcBerserk: '大剣のオーク', RockGolem: '青岩のゴーレム', SandGolem: '砂のゴーレム', BullKnight: '大盾の牛騎士', SkelGeneral: 'ほねの大将', DarkGolem: 'やみのゴーレム', FireDrake: 'ほのおの魔竜', RedDragon: 'あかきドラゴン',
  RoosterHero: '伝説のニワトリ戦士', ForestGiant: '森の大怪物', BuffWolf: 'ムキムキおおかみ',
  SnowBrute: '六本うでの雪だるま', AxeOrc: '戦斧のオーク将', RedWyvern: 'くれないの飛竜', NightWyvern: 'よぞらの飛竜', EmberDragon: 'おき火の竜', FrostDragon: '白銀の氷竜', MagmaHound: '溶岩の魔犬', ScytheWolf: '鎌うでの人狼', Naga: '四刀のナーガ', BladeMino: '大なたのミノタウロス', UndeadMino: 'むくろのミノタウロス', ClawCherub: '大爪の堕天使' };
/** What each boss does (`late`: added in its second half and in later rounds), the colour of its effects, and who answers its call (default: the stage's own monsters). */
export interface BossKit { atk: string[]; late?: string[]; color: number; call?: string[] }
const FIRE = 0xff7a20, DARK = 0xa04cff, ICE = 0x58c8ff, GREEN = 0x7ade4a, GOLD = 0xffc640, STEEL = 0xff5a6e, SAND = 0xe8b060, BONE = 0x9ad8c8;
export const BOSS_KIT: Record<string, BossKit> = {
  // chapter 1: brawlers
  GobKnight: { atk: ['sweep', 'charge', 'slam', 'cross'], late: ['combo', 'hop'], color: STEEL }, MushBoss: { atk: ['leap', 'ring', 'summon', 'pools', 'hop'], late: ['fan', 'coil'], color: GREEN, call: ['Mushroom'] }, BoarRider: { atk: ['charge', 'sweep', 'summon', 'hop'], late: ['charge', 'stripes'], color: SAND, call: ['Boar'] },
  GobCommander: { atk: ['slam', 'sweep', 'summon', 'charge', 'boomer'], late: ['combo', 'leap', 'cross'], color: STEEL, call: ['Backstabber'] }, GobKing: { atk: ['slam', 'fan', 'summon', 'leap', 'pools', 'boomer'], late: ['quake', 'spiral', 'meteor'], color: GOLD, call: ['GobBandit', 'Backstabber'] },
  // chapter 2: beasts of the forest
  Yeti: { atk: ['leap', 'sweep', 'rain', 'hop', 'coil'], late: ['quake', 'meteor'], color: ICE }, Tree: { atk: ['fissure', 'summon', 'slam', 'burrow', 'pools'], late: ['ring', 'coil'], color: GREEN, call: ['Mushroom', 'Cactus'] }, Ogre: { atk: ['slam', 'combo', 'charge', 'hop'], late: ['leap', 'coil', 'stripes'], color: STEEL },
  OrcBerserk: { atk: ['combo', 'spin', 'charge', 'boomer'], late: ['leap', 'fissure', 'cross'], color: STEEL }, SpiderQueen: { atk: ['leap', 'fan', 'summon', 'spiral', 'pools', 'burrow'], late: ['charge', 'ring', 'coil'], color: DARK, call: ['Beetle'] },
  RoosterHero: { atk: ['combo', 'sweep', 'leap', 'cross', 'hop'], late: ['spin', 'charge', 'boomer'], color: STEEL }, ForestGiant: { atk: ['slam', 'leap', 'fissure', 'summon', 'hop', 'pools'], late: ['quake', 'coil'], color: GREEN, call: ['Mushroom'] }, BuffWolf: { atk: ['combo', 'charge', 'leap', 'hop', 'blink'], late: ['quake', 'spin', 'cross'], color: ICE, call: ['Wolf'] },
  // chapter 3: stone and flame
  Cyclops: { atk: ['leap', 'beam', 'slam', 'beams'], late: ['rain', 'meteor', 'bolts'], color: GOLD }, RockGolem: { atk: ['slam', 'fissure', 'rain', 'coil'], late: ['quake', 'meteor', 'stripes'], color: ICE }, SandGolem: { atk: ['quake', 'slam', 'fissure', 'burrow', 'vortex'], late: ['rain', 'stripes'], color: SAND },
  Minotaur: { atk: ['charge', 'sweep', 'fissure', 'stripes', 'boomer'], late: ['spin', 'leap', 'cross'], color: STEEL }, FireDrake: { atk: ['breath', 'combo', 'charge', 'leap', 'meteor'], late: ['rain', 'stripes', 'wall'], color: FIRE },
  MagmaHound: { atk: ['leap', 'combo', 'charge', 'breath', 'hop', 'pools'], late: ['fissure', 'rain', 'coil'], color: FIRE, call: ['CrabFire'] }, AxeOrc: { atk: ['combo', 'slam', 'charge', 'boomer', 'stripes'], late: ['spin', 'quake', 'cross'], color: STEEL }, RedWyvern: { atk: ['charge', 'breath', 'leap', 'meteor'], late: ['rain', 'fan', 'pools', 'wall'], color: FIRE },
  BladeMino: { atk: ['combo', 'sweep', 'slam', 'charge', 'cross', 'boomer'], late: ['fissure', 'spin', 'stripes'], color: STEEL },
  // chapter 4: the dead
  ScytheWolf: { atk: ['combo', 'leap', 'spin', 'blink', 'boomer'], late: ['charge', 'fan', 'cross', 'wisp'], color: DARK, call: ['Wolf'] }, UndeadMino: { atk: ['slam', 'sweep', 'charge', 'stripes', 'boomer'], late: ['quake', 'fissure', 'burrow'], color: ICE }, ClawCherub: { atk: ['sweep', 'slam', 'spiral', 'cross', 'bolts'], late: ['quake', 'combo', 'blink'], color: STEEL }, NightWyvern: { atk: ['charge', 'beam', 'fan', 'blink', 'wisp'], late: ['spiral', 'leap', 'beams'], color: DARK, call: ['Stalker'] },
  BoneGolem: { atk: ['slam', 'sweep', 'quake', 'burrow', 'coil'], late: ['leap', 'stripes'], color: BONE }, UndeadMage: { atk: ['spiral', 'fan', 'summon', 'wisp', 'blink'], late: ['beam', 'rain', 'vortex', 'wall', 'bolts'], color: GREEN, call: ['Outlaw', 'SkeletonBow'] }, SkelGeneral: { atk: ['combo', 'leap', 'summon', 'cross', 'boomer'], late: ['spin', 'fan', 'wall'], color: STEEL, call: ['SkelSoldier'] },
  BullKnight: { atk: ['charge', 'combo', 'quake', 'stripes', 'hop'], late: ['spin', 'fissure', 'bolts'], color: GOLD }, BoneLord: { atk: ['leap', 'spin', 'sweep', 'summon', 'burrow', 'cross'], late: ['quake', 'fissure', 'bolts', 'coil'], color: BONE, call: ['Outlaw', 'SkeletonBow'] },
  // chapter 5 and beyond: titans, demons, dragons
  SnowBrute: { atk: ['slam', 'rain', 'sweep', 'leap', 'coil', 'hop'], late: ['ring', 'quake', 'meteor'], color: ICE }, Naga: { atk: ['combo', 'sweep', 'spin', 'fan', 'burrow', 'boomer', 'pools'], late: ['spiral', 'fissure', 'beams'], color: GREEN }, FrostDragon: { atk: ['breath', 'rain', 'charge', 'stripes', 'wall'], late: ['spiral', 'ring', 'meteor', 'beams'], color: ICE }, EmberDragon: { atk: ['breath', 'leap', 'fissure', 'meteor', 'pools'], late: ['rain', 'charge', 'quake', 'wall'], color: FIRE },
  GolemStone: { atk: ['slam', 'quake', 'rain', 'coil', 'stripes'], late: ['fissure', 'meteor'], color: SAND }, GolemIce: { atk: ['slam', 'spiral', 'fissure', 'coil', 'wall'], late: ['rain', 'quake', 'beams'], color: ICE }, GolemFire: { atk: ['slam', 'rain', 'fissure', 'meteor', 'pools'], late: ['quake', 'ring', 'beams'], color: FIRE },
  DarkGolem: { atk: ['slam', 'beam', 'leap', 'vortex', 'blink'], late: ['quake', 'spiral', 'wisp', 'beams'], color: DARK }, Cthulhu: { atk: ['spiral', 'summon', 'charge', 'beam', 'vortex', 'wisp'], late: ['ring', 'rain', 'pools', 'beams'], color: DARK, call: ['Bat', 'Stalker'] },
  YellowDragon: { atk: ['beam', 'charge', 'ring', 'rain', 'bolts', 'beams'], late: ['spiral', 'summon', 'wall'], color: GOLD, call: ['Demon', 'GreenDemon'] }, RedDragon: { atk: ['breath', 'spin', 'leap', 'rain', 'meteor', 'stripes'], late: ['quake', 'charge', 'fissure', 'wall', 'pools', 'beams'], color: FIRE },
};

// ---------------------------------------------------------------- meta upgrades (permanent stats only)
export interface MetaDef { id: string; name: string; icon: string; per: string; max: number; cost: number }
export const META: MetaDef[] = [
  { id: 'might', name: 'ちから', icon: 'Ring1', per: '攻撃力 +5%', max: 5, cost: 60 },
  { id: 'hp', name: 'たいりょく', icon: 'Heart', per: '最大HP +10', max: 5, cost: 50 },
  { id: 'armor', name: 'まもり', icon: 'kk_shield_round', per: '防御 +1', max: 3, cost: 90 },
  { id: 'regen', name: 'いやし', icon: 'Chalice', per: '毎秒 +0.1 HP', max: 5, cost: 70 },
  { id: 'speed', name: 'すばやさ', icon: 'Glove', per: '移動速度 +4%', max: 5, cost: 60 },
  { id: 'cd', name: 'えいしょう', icon: 'kk_spellbook_open', per: 'クールダウン -3%', max: 5, cost: 80 },
  { id: 'area', name: 'ひろがり', icon: 'Necklace1', per: '範囲 +4%', max: 5, cost: 70 },
  { id: 'magnet', name: 'じりょく', icon: 'Pouch', per: '回収範囲 +12%', max: 5, cost: 40 },
  { id: 'growth', name: 'せいちょう', icon: 'Crown', per: '経験値 +5%', max: 5, cost: 70 },
  { id: 'luck', name: 'こううん', icon: 'Key1', per: '幸運 +5%', max: 5, cost: 60 },
  { id: 'greed', name: 'よくばり', icon: 'Coin', per: 'コイン +10%', max: 5, cost: 50 },
  { id: 'revive', name: 'ふっかつ', icon: 'Heart_Half', per: '1回だけ復活', max: 1, cost: 400 },
];
export const metaCost = (d: MetaDef, rank: number) => Math.round(d.cost * Math.pow(1.6, rank));

export function xpToNext(level: number) { return Math.round(5 + level * 7 + Math.max(0, level - 15) * 6); }
