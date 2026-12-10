// ゲームの中身(キャラ・敵・ステージ・研究)
import type { ClipName } from './motion';

export type Trait = 'float' | 'undead' | 'demon';
export const TRAIT_NAME: Record<Trait, string> = { float: '空飛ぶ敵', undead: 'アンデッド', demon: '魔族' };
export const TRAIT_ICON: Record<Trait, string> = { float: '🪽', undead: '💀', demon: '😈' };

export type Shot = 'none' | 'rock' | 'sting' | 'magic' | 'fire' | 'ice' | 'holy' | 'spit';

export interface UnitDef {
  id: string;
  name: string;
  name2: string; // 進化後
  file: string; // public/vrm/<file>
  role: string; // 役割(短い)
  desc: string;
  height: number; // 見た目の身長(m)
  cost: number;
  cd: number; // 再出撃までの秒数
  hp: number;
  atk: number;
  range: number; // 射程(m)
  rate: number; // 攻撃の間隔(秒)
  fore: number; // 攻撃を始めてから当たるまで(秒)
  speed: number; // 歩く速さ(m/秒)
  kb: number; // 倒れるまでにふっとぶ回数
  area: boolean; // 範囲攻撃
  attack: ClipName[]; // 攻撃モーション(順に使う)
  walk: ClipName;
  shot: Shot;
  strong?: Trait[]; // めっぽう強い(与ダメ×2.5、被ダメ×0.5)
  vsMult?: number; // strong の倍率(既定 2.5)
  knock?: number; // ふっとばす確率
  slow?: number; // 動きを止める確率
  crit?: number; // 会心の確率(ダメージ2倍)
  wave?: boolean; // 波動(前へ進む衝撃波)
  unlock: number; // XP で解放する値段(0 = 最初から)
  tint?: number; // 進化後のオーラの色
}

export const UNITS: UnitDef[] = [
  {
    id: 'teddy', name: 'テディ', name2: 'ゴールドテディ', file: 'lilteddy.vrm', role: '壁', height: 1.25,
    desc: '安くてすぐ出せる、もふもふの盾。敵の足止めはおまかせ。',
    cost: 75, cd: 2.2, hp: 380, atk: 14, range: 1.3, rate: 1.1, fore: 0.32, speed: 1.9, kb: 3, area: false,
    attack: ['jab', 'cross'], walk: 'walk', shot: 'none', unlock: 0, tint: 0xffd34d,
  },
  {
    id: 'cat', name: 'ギョロねこ', name2: 'ギョロねこ将軍', file: 'weirdcat.vrm', role: '基本', height: 1.35,
    desc: 'まんまるの目の剣士ねこ。攻撃と体力のバランスがいい。',
    cost: 150, cd: 3.0, hp: 320, atk: 48, range: 1.5, rate: 1.25, fore: 0.3, speed: 1.9, kb: 3, area: false,
    attack: ['slashA', 'slashB'], walk: 'walk', shot: 'none', unlock: 0, tint: 0x8ad1ff,
  },
  {
    id: 'burger', name: 'バーガーいぬ', name2: 'ダブルチーズいぬ', file: 'dogoburger.vrm', role: '速攻', height: 1.3,
    desc: 'ハンバーガーの柴犬。足がとても速く、すばやく殴る。',
    cost: 180, cd: 4.0, hp: 260, atk: 62, range: 1.35, rate: 0.85, fore: 0.25, speed: 3.6, kb: 2, area: false,
    attack: ['hook', 'jab'], walk: 'jog', shot: 'none', unlock: 0, tint: 0xffa040,
  },
  {
    id: 'fox', name: 'フォクシー', name2: 'フォクシー・エース', file: 'meganthefox.vrm', role: '遠距離', height: 1.4,
    desc: '石を投げて少し離れた敵を攻撃。前に壁がいると強い。',
    cost: 240, cd: 5.0, hp: 220, atk: 75, range: 5.5, rate: 2.0, fore: 0.62, speed: 1.7, kb: 3, area: false,
    attack: ['throw'], walk: 'jog', shot: 'rock', unlock: 0, tint: 0xff6b5b,
  },
  {
    id: 'snail', name: 'カタツムリくん', name2: 'ヨロイカタツムリ', file: 'snailkid.vrm', role: 'タンク', height: 1.3,
    desc: 'とてもかたいが足はおそい。ふっとびにくい。',
    cost: 300, cd: 8.0, hp: 1700, atk: 32, range: 1.5, rate: 1.6, fore: 0.35, speed: 0.75, kb: 1, area: false,
    attack: ['shieldBash'], walk: 'walk', shot: 'none', unlock: 0, tint: 0x9cffb0,
  },
  {
    id: 'bee', name: 'ハチ丸', name2: 'スズメバチ丸', file: 'coolbee.vrm', role: '対空', height: 1.2,
    desc: '針を飛ばす。空飛ぶ敵にめっぽう強い。',
    cost: 270, cd: 5.0, hp: 300, atk: 55, range: 4.5, rate: 1.2, fore: 0.3, speed: 2.4, kb: 3, area: false,
    attack: ['spell'], walk: 'jog', shot: 'sting', strong: ['float'], vsMult: 3, unlock: 2500, tint: 0xffe14d,
  },
  {
    id: 'kiba', name: 'キバ', name2: 'キバ・ザ・ハウンド', file: 'kiba.vrm', role: 'ふっとばし', height: 1.55,
    desc: '犬の剣士。範囲攻撃で、ときどき敵をふっとばす。',
    cost: 420, cd: 8.0, hp: 700, atk: 105, range: 2.0, rate: 1.5, fore: 0.42, speed: 2.2, kb: 3, area: true,
    attack: ['swordAttack', 'slashC'], walk: 'jog', shot: 'none', knock: 0.3, unlock: 3500, tint: 0xd7c2ff,
  },
  {
    id: 'tiger', name: 'トラ番長', name2: 'トラ大将', file: 'cooltiger.vrm', role: '範囲', height: 1.7,
    desc: '筋肉自慢のトラ。まわりの敵をまとめて殴る。',
    cost: 480, cd: 10.0, hp: 950, atk: 150, range: 1.8, rate: 1.6, fore: 0.3, speed: 1.7, kb: 3, area: true,
    attack: ['cross', 'hook'], walk: 'walk', shot: 'none', unlock: 4500, tint: 0xff8a2a,
  },
  {
    id: 'shark', name: 'サメっこ', name2: 'メガロサメっこ', file: 'lilshark.vrm', role: '波動', height: 1.35,
    desc: '浮き輪のサメ。攻撃すると前へ進む「波動」が出る。',
    cost: 600, cd: 14.0, hp: 820, atk: 150, range: 2.0, rate: 2.6, fore: 0.35, speed: 1.4, kb: 2, area: true,
    attack: ['spell'], walk: 'walk', shot: 'none', wave: true, unlock: 6000, tint: 0x4dc3ff,
  },
  {
    id: 'saurus', name: 'ほのぼのザウルス', name2: 'ほのぼの帝王', file: 'cutesaurus.vrm', role: '巨大タンク', height: 1.9,
    desc: '火をふく大きな恐竜。体力がとても多い。',
    cost: 720, cd: 16.0, hp: 2700, atk: 95, range: 3.0, rate: 2.2, fore: 0.4, speed: 1.0, kb: 2, area: true,
    attack: ['spell'], walk: 'walk', shot: 'fire', unlock: 8000, tint: 0xff5a2a,
  },
  {
    id: 'knight', name: 'グッドナイト', name2: 'セイントナイト', file: 'goodknight.vrm', role: '対魔', height: 1.75,
    desc: '聖なる騎士。アンデッドと魔族にめっぽう強く、ときどき会心。',
    cost: 900, cd: 16.0, hp: 1150, atk: 260, range: 2.0, rate: 1.8, fore: 0.42, speed: 1.8, kb: 3, area: false,
    attack: ['swordAttack', 'slashC'], walk: 'walkFormal', shot: 'none', strong: ['undead', 'demon'], crit: 0.1, unlock: 12000, tint: 0xfff2a8,
  },
  {
    id: 'twotails', name: 'ふたまた', name2: 'ふたまた大妖', file: 'two-tails.vrm', role: '長距離', height: 1.5,
    desc: '二本しっぽの化け猫。遠くの敵へ妖術を放つ(範囲)。',
    cost: 1050, cd: 22.0, hp: 620, atk: 380, range: 9.5, rate: 3.4, fore: 0.5, speed: 1.3, kb: 3, area: true,
    attack: ['spell'], walk: 'walk', shot: 'magic', unlock: 16000, tint: 0xc770ff,
  },
  {
    id: 'yeti', name: 'イエティ', name2: 'ビッグフット', file: 'yetidude.vrm', role: '動きを止める', height: 1.95,
    desc: '雪男。こおりの息で、敵の動きをときどき止める(範囲)。',
    cost: 1200, cd: 22.0, hp: 1900, atk: 165, range: 3.0, rate: 2.2, fore: 0.42, speed: 1.3, kb: 3, area: true,
    attack: ['spell'], walk: 'zombieWalk', shot: 'ice', slow: 0.45, unlock: 18000, tint: 0xbff3ff,
  },
  {
    id: 'wolf', name: 'マッチョウルフ', name2: 'マッスルフェンリル', file: 'buffedwolf.vrm', role: '大火力', height: 2.2,
    desc: 'ムキムキのオオカミ。ものすごい力でまとめて殴る。会心率が高い。',
    cost: 1350, cd: 26.0, hp: 2500, atk: 520, range: 2.2, rate: 2.6, fore: 0.62, speed: 1.8, kb: 3, area: true,
    attack: ['heavyCombo', 'slashC'], walk: 'jog', shot: 'none', crit: 0.2, unlock: 24000, tint: 0xa7a7ff,
  },
  {
    id: 'angel', name: 'メガエンジェル', name2: 'セラフィム', file: 'megaangel.vrm', role: '伝説', height: 2.0,
    desc: '伝説の大天使。とても遠くまで光をはなつ。アンデッドと魔族にめっぽう強い。',
    cost: 3000, cd: 60.0, hp: 3200, atk: 950, range: 11, rate: 4.0, fore: 0.55, speed: 1.4, kb: 4, area: true,
    attack: ['spell'], walk: 'walkFormal', shot: 'holy', strong: ['undead', 'demon'], vsMult: 2, unlock: 40000, tint: 0xffffff,
  },
];
export const UNIT_BY_ID = new Map(UNITS.map((u) => [u.id, u] as const));

export interface EnemyDef {
  id: string;
  name: string;
  file: string; // public/assets/models/<file>
  height: number; // 見た目の高さ(m)
  hp: number;
  atk: number;
  range: number;
  rate: number;
  fore: number;
  speed: number;
  kb: number;
  area: boolean;
  money: number; // 倒したときにもらえるお金
  traits: Trait[];
  shot?: Shot;
  hop?: boolean; // 歩きモーションが無い → ぴょんぴょん跳ねる
  fly?: number; // 浮いている高さ
  clips: { walk?: string; attack?: string; hit?: string; death?: string; idle?: string };
  boss?: boolean;
}

const M = { walk: 'Walk', attack: 'Bite_Front', hit: 'HitRecieve', death: 'Death', idle: 'Idle' };
const FLY = { walk: 'Flying', attack: 'Bite_Front', hit: 'HitRecieve', death: 'Death', idle: 'Flying' };
export const ENEMIES: EnemyDef[] = [
  { id: 'slime', name: 'スライム', file: 'Q_Slime.glb', height: 0.75, hp: 160, atk: 10, range: 1.2, rate: 1.4, fore: 0.35, speed: 1.3, kb: 3, area: false, money: 25, traits: [], clips: { walk: 'Slime_Walk', attack: 'Slime_Attack', death: 'Slime_Death', idle: 'Slime_Idle' } },
  { id: 'chick', name: 'ぴよっち', file: 'Chicken.glb', height: 0.8, hp: 110, atk: 14, range: 1.1, rate: 1.0, fore: 0.25, speed: 2.8, kb: 2, area: false, money: 25, traits: [], hop: true, clips: { idle: 'Idle' } },
  { id: 'pig', name: 'ぶたまる', file: 'Pig.glb', height: 1.0, hp: 950, atk: 26, range: 1.3, rate: 1.8, fore: 0.4, speed: 0.9, kb: 2, area: false, money: 80, traits: [], hop: true, clips: { idle: 'Idle' } },
  { id: 'penguin', name: 'ペンギャン', file: 'Penguin.glb', height: 0.9, hp: 420, atk: 42, range: 1.3, rate: 1.4, fore: 0.3, speed: 1.7, kb: 3, area: false, money: 60, traits: [], hop: true, clips: { idle: 'Idle' } },
  { id: 'mush', name: 'キノコン', file: 'Mushroom.glb', height: 1.05, hp: 520, atk: 60, range: 1.8, rate: 2.0, fore: 0.45, speed: 1.0, kb: 3, area: true, money: 70, traits: [], hop: true, clips: { idle: 'Idle' } },
  { id: 'cactus', name: 'トゲボー', file: 'Cactus.glb', height: 1.15, hp: 750, atk: 80, range: 1.8, rate: 1.8, fore: 0.3, speed: 1.2, kb: 3, area: true, money: 90, traits: [], clips: M },
  { id: 'crab', name: 'ガチガニ', file: 'Crab.glb', height: 0.95, hp: 2100, atk: 60, range: 1.5, rate: 1.6, fore: 0.3, speed: 0.8, kb: 1, area: false, money: 160, traits: [], clips: M },
  { id: 'alien', name: 'ウチュージン', file: 'Alien.glb', height: 1.1, hp: 900, atk: 120, range: 4.5, rate: 2.2, fore: 0.35, speed: 1.4, kb: 3, area: false, money: 150, traits: [], shot: 'spit', clips: M },
  { id: 'alien2', name: 'ノッポジン', file: 'Alien_Tall.glb', height: 1.5, hp: 1600, atk: 165, range: 1.8, rate: 1.6, fore: 0.3, speed: 2.0, kb: 3, area: false, money: 200, traits: [], clips: M },
  { id: 'deer', name: 'ツノジカ', file: 'Deer.glb', height: 1.35, hp: 1250, atk: 150, range: 1.6, rate: 1.2, fore: 0.28, speed: 3.2, kb: 3, area: false, money: 220, traits: [], clips: M },
  { id: 'bat', name: 'パタコ', file: 'Bat.glb', height: 0.9, hp: 520, atk: 80, range: 1.4, rate: 1.3, fore: 0.3, speed: 2.6, kb: 3, area: false, money: 120, traits: ['float'], fly: 1.3, clips: FLY },
  { id: 'bee', name: 'ブンブン', file: 'Bee.glb', height: 0.95, hp: 720, atk: 110, range: 1.4, rate: 1.2, fore: 0.3, speed: 2.2, kb: 3, area: false, money: 150, traits: ['float'], fly: 1.2, clips: FLY },
  { id: 'ghost', name: 'オバケン', file: 'Ghost.glb', height: 1.25, hp: 1450, atk: 140, range: 1.6, rate: 1.5, fore: 0.3, speed: 1.8, kb: 3, area: false, money: 250, traits: ['float', 'undead'], fly: 0.5, clips: M },
  { id: 'skull', name: 'ドクロン', file: 'Skull.glb', height: 1.2, hp: 1850, atk: 180, range: 1.6, rate: 1.6, fore: 0.3, speed: 1.4, kb: 3, area: false, money: 260, traits: ['undead'], clips: M },
  { id: 'skeleton', name: 'ホネホネ兵', file: 'Q_Skeleton.glb', height: 1.75, hp: 2300, atk: 240, range: 1.8, rate: 1.6, fore: 0.45, speed: 1.9, kb: 3, area: false, money: 300, traits: ['undead'], clips: { walk: 'Skeleton_Running', attack: 'Skeleton_Attack', death: 'Skeleton_Death', idle: 'Skeleton_Idle' } },
  { id: 'qbat', name: 'ヤミコウモリ', file: 'Q_Bat.glb', height: 1.3, hp: 1500, atk: 200, range: 1.6, rate: 1.4, fore: 0.35, speed: 3.0, kb: 3, area: false, money: 260, traits: ['float', 'undead'], fly: 1.0, clips: { walk: 'Bat_Flying', attack: 'Bat_Attack', hit: 'Bat_Hit', death: 'Bat_Death', idle: 'Bat_Flying' } },
  { id: 'cyclops', name: 'ヒトツメ', file: 'Cyclops.glb', height: 1.6, hp: 3100, atk: 220, range: 2.0, rate: 2.2, fore: 0.4, speed: 1.2, kb: 2, area: true, money: 300, traits: ['demon'], clips: M },
  { id: 'demon', name: 'アカオニ', file: 'Demon.glb', height: 1.6, hp: 2600, atk: 260, range: 2.0, rate: 1.8, fore: 0.35, speed: 1.6, kb: 3, area: false, money: 320, traits: ['demon'], clips: M },
  { id: 'gdemon', name: 'アオオニ', file: 'GreenDemon.glb', height: 1.8, hp: 4200, atk: 210, range: 2.4, rate: 2.0, fore: 0.35, speed: 1.3, kb: 2, area: true, money: 380, traits: ['demon'], clips: M },
  { id: 'yeti', name: 'ユキオトコ', file: 'Yeti.glb', height: 2.1, hp: 5200, atk: 350, range: 2.2, rate: 2.4, fore: 0.4, speed: 1.0, kb: 2, area: true, money: 600, traits: [], clips: M },
  { id: 'tree', name: 'オバケの木', file: 'Tree.glb', height: 2.6, hp: 9000, atk: 300, range: 2.4, rate: 3.0, fore: 0.5, speed: 0.6, kb: 2, area: true, money: 600, traits: ['undead'], clips: M },
  { id: 'panda', name: 'パンダ番長', file: 'Panda.glb', height: 2.8, hp: 6500, atk: 420, range: 2.2, rate: 2.2, fore: 0.4, speed: 1.1, kb: 3, area: true, money: 900, traits: [], clips: M, boss: true },
  { id: 'cthulhu', name: 'タコ大王', file: 'Cthulhu.glb', height: 3.4, hp: 32000, atk: 800, range: 3.2, rate: 3.0, fore: 0.5, speed: 0.8, kb: 3, area: true, money: 2000, traits: ['float'], fly: 1.4, clips: { walk: 'Flying', attack: 'HitRecieve', hit: 'HitRecieve', idle: 'Flying' }, boss: true },
  { id: 'ydragon', name: 'キバドラゴン', file: 'YellowDragon.glb', height: 3.4, hp: 26000, atk: 700, range: 4.0, rate: 2.8, fore: 0.5, speed: 1.0, kb: 3, area: true, money: 2000, traits: ['float'], fly: 1.6, shot: 'fire', clips: FLY, boss: true },
  { id: 'maryu', name: '魔竜ダークネス', file: 'Q_Dragon.glb', height: 5.5, hp: 140000, atk: 1800, range: 5.0, rate: 3.4, fore: 0.6, speed: 0.7, kb: 5, area: true, money: 5000, traits: ['float', 'demon'], fly: 1.2, shot: 'fire', clips: { walk: 'Dragon_Flying', attack: 'Dragon_Attack', hit: 'Dragon_Hit', death: 'Dragon_Death', idle: 'Dragon_Flying' }, boss: true },
];
export const ENEMY_BY_ID = new Map(ENEMIES.map((e) => [e.id, e] as const));

export type EnvId = 'meadow' | 'beach' | 'snow' | 'dark';
export interface Spawn {
  e: string;
  t?: number; // 最初に出る時刻(秒)
  every?: [number, number]; // 出る間隔(秒)の範囲
  n?: number; // 最大の数(0 / 省略 = 無限)
  mag?: number; // 強さ(%)
  hp?: number; // 敵の城の体力が この % 以下になったら出始める
  boss?: boolean;
}
export interface Stage {
  id: string;
  name: string;
  env: EnvId;
  len: number; // 城と城のあいだ(m)
  baseHp: number;
  xp: number;
  bgm: string;
  spawns: Spawn[];
  reward?: string; // 初クリアでもらえるキャラ
  boss?: boolean;
  tip?: string;
}
export interface Chapter { name: string; env: EnvId; stages: Stage[] }

export const CHAPTERS: Chapter[] = [
  {
    name: '第1章 はじまりの草原', env: 'meadow', stages: [
      { id: '1-1', name: 'そよかぜの丘', env: 'meadow', len: 34, baseHp: 1500, xp: 400, bgm: 'battle1', tip: 'お金がたまったらキャラを出そう。おさいふを強くするとお金が早くたまる!', spawns: [
        { e: 'slime', t: 2, every: [6, 9] }, { e: 'chick', t: 24, every: [14, 18] },
      ] },
      { id: '1-2', name: 'ぴよぴよ街道', env: 'meadow', len: 38, baseHp: 3000, xp: 600, bgm: 'battle1', spawns: [
        { e: 'chick', t: 2, every: [4, 6] }, { e: 'slime', t: 10, every: [8, 11] }, { e: 'pig', t: 40, every: [26, 32], n: 3 },
      ] },
      { id: '1-3', name: 'キノコの森', env: 'meadow', len: 42, baseHp: 5000, xp: 900, bgm: 'battle1', reward: 'bee', spawns: [
        { e: 'mush', t: 4, every: [12, 16] }, { e: 'slime', t: 1, every: [6, 9], mag: 150 }, { e: 'bat', t: 30, every: [20, 26] }, { e: 'pig', t: 20, every: [30, 36] },
      ] },
      { id: '1-4', name: 'パンダ番長の砦', env: 'meadow', len: 46, baseHp: 9000, xp: 1500, bgm: 'boss', boss: true, reward: 'kiba', tip: '城を攻撃するとボスが出てくる!', spawns: [
        { e: 'panda', hp: 99, n: 1, boss: true }, { e: 'chick', t: 2, every: [5, 7], mag: 150 }, { e: 'pig', t: 15, every: [20, 26] }, { e: 'mush', hp: 99, every: [14, 18] },
      ] },
    ],
  },
  {
    name: '第2章 ひだまりビーチ', env: 'beach', stages: [
      { id: '2-1', name: 'さざなみ海岸', env: 'beach', len: 44, baseHp: 12000, xp: 1800, bgm: 'battle2', reward: 'tiger', spawns: [
        { e: 'crab', t: 6, every: [18, 24] }, { e: 'slime', t: 1, every: [5, 8], mag: 200 }, { e: 'bat', t: 20, every: [14, 18] }, { e: 'chick', t: 3, every: [7, 10], mag: 200 },
      ] },
      { id: '2-2', name: 'サボテン砂丘', env: 'beach', len: 46, baseHp: 16000, xp: 2200, bgm: 'battle2', spawns: [
        { e: 'cactus', t: 4, every: [10, 14] }, { e: 'pig', t: 12, every: [18, 22], mag: 150 }, { e: 'bee', t: 25, every: [16, 20] }, { e: 'crab', hp: 80, every: [20, 26] },
      ] },
      { id: '2-3', name: '宇宙人の着陸地', env: 'beach', len: 48, baseHp: 20000, xp: 2800, bgm: 'battle2', reward: 'shark', spawns: [
        { e: 'alien', t: 6, every: [12, 16] }, { e: 'alien2', t: 20, every: [16, 22] }, { e: 'bee', t: 10, every: [14, 18] }, { e: 'cactus', t: 2, every: [12, 16], mag: 150 },
      ] },
      { id: '2-4', name: 'タコ大王の浜', env: 'beach', len: 52, baseHp: 30000, xp: 4000, bgm: 'boss', boss: true, reward: 'saurus', spawns: [
        { e: 'cthulhu', hp: 99, n: 1, boss: true }, { e: 'crab', t: 3, every: [16, 22], mag: 150 }, { e: 'bat', t: 6, every: [9, 12], mag: 150 }, { e: 'alien', hp: 99, every: [14, 18] },
      ] },
    ],
  },
  {
    name: '第3章 こおりの雪原', env: 'snow', stages: [
      { id: '3-1', name: 'ペンギンの行進', env: 'snow', len: 48, baseHp: 34000, xp: 4400, bgm: 'battle3', reward: 'yeti', spawns: [
        { e: 'penguin', t: 1, every: [3, 5], mag: 250 }, { e: 'yeti', t: 40, every: [40, 50], n: 3 }, { e: 'deer', t: 20, every: [16, 22] },
      ] },
      { id: '3-2', name: 'ツノジカの森', env: 'snow', len: 50, baseHp: 40000, xp: 5000, bgm: 'battle3', spawns: [
        { e: 'deer', t: 3, every: [8, 11], mag: 150 }, { e: 'tree', t: 30, every: [45, 55] }, { e: 'ghost', t: 15, every: [16, 20] }, { e: 'penguin', t: 2, every: [6, 8], mag: 250 },
      ] },
      { id: '3-3', name: 'ユキオトコの谷', env: 'snow', len: 52, baseHp: 48000, xp: 6000, bgm: 'battle3', reward: 'knight', spawns: [
        { e: 'yeti', t: 8, every: [24, 30] }, { e: 'ghost', t: 4, every: [12, 15], mag: 150 }, { e: 'skull', t: 20, every: [18, 22] }, { e: 'bee', t: 6, every: [10, 13], mag: 250 },
      ] },
      { id: '3-4', name: '雪原のキバドラゴン', env: 'snow', len: 56, baseHp: 60000, xp: 8000, bgm: 'boss', boss: true, reward: 'twotails', spawns: [
        { e: 'ydragon', hp: 99, n: 1, boss: true }, { e: 'penguin', t: 1, every: [4, 6], mag: 400 }, { e: 'yeti', hp: 99, every: [26, 32], mag: 150 }, { e: 'deer', t: 10, every: [12, 16], mag: 200 },
      ] },
    ],
  },
  {
    name: '第4章 魔王の荒野', env: 'dark', stages: [
      { id: '4-1', name: 'ドクロの門', env: 'dark', len: 52, baseHp: 70000, xp: 9000, bgm: 'battle3', reward: 'wolf', spawns: [
        { e: 'skull', t: 2, every: [8, 11], mag: 200 }, { e: 'skeleton', t: 15, every: [14, 18] }, { e: 'qbat', t: 25, every: [16, 20] }, { e: 'ghost', t: 8, every: [12, 15], mag: 200 },
      ] },
      { id: '4-2', name: '鬼の砦', env: 'dark', len: 54, baseHp: 85000, xp: 10500, bgm: 'battle3', spawns: [
        { e: 'demon', t: 4, every: [12, 15] }, { e: 'gdemon', t: 25, every: [22, 28] }, { e: 'cyclops', t: 40, every: [28, 34] }, { e: 'skeleton', t: 2, every: [10, 13], mag: 150 },
      ] },
      { id: '4-3', name: '亡霊の墓場', env: 'dark', len: 56, baseHp: 100000, xp: 12000, bgm: 'battle3', reward: 'angel', spawns: [
        { e: 'tree', t: 10, every: [30, 36], mag: 150 }, { e: 'ghost', t: 2, every: [7, 9], mag: 250 }, { e: 'qbat', t: 6, every: [11, 14], mag: 150 }, { e: 'skeleton', t: 15, every: [12, 15], mag: 200 },
      ] },
      { id: '4-4', name: '魔竜の城', env: 'dark', len: 60, baseHp: 150000, xp: 20000, bgm: 'final', boss: true, spawns: [
        { e: 'maryu', hp: 99, n: 1, boss: true }, { e: 'demon', t: 3, every: [10, 13], mag: 200 }, { e: 'qbat', t: 8, every: [10, 13], mag: 200 },
        { e: 'gdemon', hp: 99, every: [20, 26], mag: 150 }, { e: 'skeleton', hp: 60, every: [8, 11], mag: 300 },
      ] },
    ],
  },
];
export const ALL_STAGES = CHAPTERS.flatMap((c) => c.stages);

export interface EnvDef {
  sky: string;
  ground: string; // public/assets/tex/g_<ground>_*.jpg
  path: string;
  tint: [number, number, number]; // 空の色味
  sun: number; // 太陽の色
  sunI: number;
  hemi: [number, number, number]; // 空の光・地面の光・強さ
  fog: number;
  fogDensity: number;
  exposure: number;
  groundTint: number;
  props: string[]; // 背景に置く小物(models/props の名前の頭)
}
export const ENVS: Record<EnvId, EnvDef> = {
  meadow: { sky: 'sky_meadow', ground: 'sparse_grass', path: 'forrest_ground_01', tint: [1, 1, 1], sun: 0xfff1d6, sunI: 2.9, hemi: [0xd6ecff, 0x6d8a3a, 1.3], fog: 0xc6dcef, fogDensity: 0.0045, exposure: 1.12, groundTint: 0xc8ec84, props: ['tree', 'bush', 'rock', 'flower'] },
  beach: { sky: 'sky_cloud', ground: 'aerial_beach_01', path: 'aerial_beach_01', tint: [1.05, 1.0, 0.95], sun: 0xfff4e0, sunI: 2.8, hemi: [0xd8ecff, 0xc9b28a, 1.15], fog: 0xcfe2f2, fogDensity: 0.005, exposure: 1.0, groundTint: 0xfff3dd, props: ['palm', 'rock', 'bush'] },
  snow: { sky: 'sky_snow', ground: 'snow_02', path: 'snow_02', tint: [0.95, 1.0, 1.08], sun: 0xe8f0ff, sunI: 2.2, hemi: [0xe4f0ff, 0xb8c6d8, 1.25], fog: 0xdfe8f2, fogDensity: 0.012, exposure: 0.95, groundTint: 0xffffff, props: ['pine', 'rock', 'deadtree'] },
  dark: { sky: 'sky_night', ground: 'rocky_terrain_02', path: 'rocky_terrain_02', tint: [1.25, 0.7, 1.35], sun: 0xc8a0ff, sunI: 1.8, hemi: [0x7a5ca8, 0x3a2030, 0.9], fog: 0x3a2448, fogDensity: 0.014, exposure: 1.05, groundTint: 0xa89098, props: ['deadtree', 'rock', 'grave'] },
};

// 研究(ずっと効く強化)
export interface Research { id: string; name: string; desc: string; max: number; base: number }
export const RESEARCH: Research[] = [
  { id: 'wallet', name: 'おさいふ研究', desc: 'お金がたまる速さ +8%', max: 10, base: 600 },
  { id: 'start', name: 'へそくり', desc: '戦闘開始時のお金 +100', max: 10, base: 500 },
  { id: 'cannon', name: 'どうぶつ砲 チャージ', desc: 'どうぶつ砲のチャージ時間 -6%', max: 10, base: 700 },
  { id: 'power', name: 'どうぶつ砲 威力', desc: 'どうぶつ砲のダメージ +20%', max: 10, base: 700 },
  { id: 'castle', name: '城の守り', desc: '自分の城の体力 +15%', max: 10, base: 600 },
  { id: 'cd', name: '出撃訓練', desc: 'キャラの再出撃時間 -4%', max: 10, base: 800 },
];

export const MAX_LV = 30;
export const EVOLVE_LV = 10;
export function lvCost(lv: number) { return Math.round((120 * lv * (1 + lv * 0.22)) / 10) * 10; }
export function lvMult(lv: number) { return 1 + 0.2 * (lv - 1); }
export function researchCost(r: Research, lv: number) { return r.base * (lv + 1); }

// おさいふ(戦闘中)
export const WALLET_MAX_LV = 8;
export function walletMax(lv: number) { return 600 + 450 * (lv - 1); }
export function walletRate(lv: number) { return 18 + 8 * (lv - 1); } // 1秒あたり
export function walletUpCost(lv: number) { return 160 + 120 * (lv - 1); }
