// ゲームの中身(キャラ・敵・ステージ・研究)
import type { ClipName } from './motion';

export type Trait = 'float' | 'undead' | 'demon';
export const TRAIT_NAME: Record<Trait, string> = { float: '空飛ぶ敵', undead: 'アンデッド', demon: '魔族' };
export const TRAIT_ICON: Record<Trait, string> = { float: '🪽', undead: '💀', demon: '😈' };

export type Shot = 'none' | 'rock' | 'sting' | 'magic' | 'fire' | 'ice' | 'holy' | 'spit' | 'laser' | 'bomb' | 'dark' | 'bolt' | 'wind' | 'water';

// 必殺技(数回に1回、カットインつきで発動する)
export type UltKind = 'meteor' | 'thunder' | 'slash' | 'tornado' | 'beam' | 'nova' | 'quake' | 'blizzard' | 'inferno' | 'barrage' | 'dark' | 'tsunami';
export interface Ult {
  kind: UltKind;
  name: string; // 技の名前
  every: number; // 何回の攻撃ごとに出すか
  mul: number; // 攻撃力の何倍か(当たる1体あたり、合計)
  reach: number; // 前方どこまで届くか(m)
  color: number;
}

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
  ult?: Ult;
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
    ult: { kind: 'slash', name: '牙狼・旋風斬', every: 4, mul: 3, reach: 6, color: 0xd7c2ff },
  },
  {
    id: 'tiger', name: 'トラ番長', name2: 'トラ大将', file: 'cooltiger.vrm', role: '範囲', height: 1.7,
    desc: '筋肉自慢のトラ。まわりの敵をまとめて殴る。',
    cost: 480, cd: 10.0, hp: 950, atk: 150, range: 1.8, rate: 1.6, fore: 0.3, speed: 1.7, kb: 3, area: true,
    attack: ['cross', 'hook'], walk: 'walk', shot: 'none', unlock: 4500, tint: 0xff8a2a,
    ult: { kind: 'barrage', name: '猛虎百裂拳', every: 4, mul: 4, reach: 4, color: 0xff8a2a },
  },
  {
    id: 'shark', name: 'サメっこ', name2: 'メガロサメっこ', file: 'lilshark.vrm', role: '波動', height: 1.35,
    desc: '浮き輪のサメ。攻撃すると前へ進む「波動」が出る。',
    cost: 600, cd: 14.0, hp: 820, atk: 150, range: 2.0, rate: 2.6, fore: 0.35, speed: 1.4, kb: 2, area: true,
    attack: ['spell'], walk: 'walk', shot: 'none', wave: true, unlock: 6000, tint: 0x4dc3ff,
    ult: { kind: 'tsunami', name: 'メガ・タイダルウェーブ', every: 3, mul: 3, reach: 14, color: 0x4dc3ff },
  },
  {
    id: 'saurus', name: 'ほのぼのザウルス', name2: 'ほのぼの帝王', file: 'cutesaurus.vrm', role: '巨大タンク', height: 1.9,
    desc: '火をふく大きな恐竜。体力がとても多い。',
    cost: 720, cd: 16.0, hp: 2700, atk: 95, range: 3.0, rate: 2.2, fore: 0.4, speed: 1.0, kb: 2, area: true,
    attack: ['spell'], walk: 'walk', shot: 'fire', unlock: 8000, tint: 0xff5a2a,
    ult: { kind: 'inferno', name: 'ほのぼの大噴火', every: 3, mul: 3.5, reach: 8, color: 0xff5a2a },
  },
  {
    id: 'knight', name: 'グッドナイト', name2: 'セイントナイト', file: 'goodknight.vrm', role: '対魔', height: 1.75,
    desc: '聖なる騎士。アンデッドと魔族にめっぽう強く、ときどき会心。',
    cost: 900, cd: 16.0, hp: 1150, atk: 260, range: 2.0, rate: 1.8, fore: 0.42, speed: 1.8, kb: 3, area: false,
    attack: ['swordAttack', 'slashC'], walk: 'walkFormal', shot: 'none', strong: ['undead', 'demon'], crit: 0.1, unlock: 12000, tint: 0xfff2a8,
    ult: { kind: 'slash', name: '聖剣・グランドクロス', every: 3, mul: 4, reach: 7, color: 0xfff2a8 },
  },
  {
    id: 'twotails', name: 'ふたまた', name2: 'ふたまた大妖', file: 'two-tails.vrm', role: '長距離', height: 1.5,
    desc: '二本しっぽの化け猫。遠くの敵へ妖術を放つ(範囲)。',
    cost: 1050, cd: 22.0, hp: 620, atk: 380, range: 9.5, rate: 3.4, fore: 0.5, speed: 1.3, kb: 3, area: true,
    attack: ['spell'], walk: 'walk', shot: 'magic', unlock: 16000, tint: 0xc770ff,
    ult: { kind: 'dark', name: '妖炎・百鬼夜行', every: 3, mul: 3, reach: 12, color: 0xc770ff },
  },
  {
    id: 'yeti', name: 'イエティ', name2: 'ビッグフット', file: 'yetidude.vrm', role: '動きを止める', height: 1.95,
    desc: '雪男。こおりの息で、敵の動きをときどき止める(範囲)。',
    cost: 1200, cd: 22.0, hp: 1900, atk: 165, range: 3.0, rate: 2.2, fore: 0.42, speed: 1.3, kb: 3, area: true,
    attack: ['spell'], walk: 'zombieWalk', shot: 'ice', slow: 0.45, unlock: 18000, tint: 0xbff3ff,
    ult: { kind: 'blizzard', name: 'ホワイトアウト', every: 3, mul: 2.5, reach: 10, color: 0xbff3ff },
  },
  {
    id: 'wolf', name: 'マッチョウルフ', name2: 'マッスルフェンリル', file: 'buffedwolf.vrm', role: '大火力', height: 2.2,
    desc: 'ムキムキのオオカミ。ものすごい力でまとめて殴る。会心率が高い。',
    cost: 1350, cd: 26.0, hp: 2500, atk: 520, range: 2.2, rate: 2.6, fore: 0.62, speed: 1.8, kb: 3, area: true,
    attack: ['heavyCombo', 'slashC'], walk: 'jog', shot: 'none', crit: 0.2, unlock: 24000, tint: 0xa7a7ff,
    ult: { kind: 'quake', name: 'フェンリル・クラッシュ', every: 3, mul: 3.5, reach: 9, color: 0xa7a7ff },
  },
  {
    id: 'angel', name: 'メガエンジェル', name2: 'セラフィム', file: 'megaangel.vrm', role: '伝説', height: 2.0,
    desc: '伝説の大天使。とても遠くまで光をはなつ。アンデッドと魔族にめっぽう強い。',
    cost: 3000, cd: 60.0, hp: 3200, atk: 950, range: 11, rate: 4.0, fore: 0.55, speed: 1.4, kb: 4, area: true,
    attack: ['spell'], walk: 'walkFormal', shot: 'holy', strong: ['undead', 'demon'], vsMult: 2, unlock: 40000, tint: 0xffffff,
    ult: { kind: 'nova', name: 'ジャッジメント・レイ', every: 2, mul: 3, reach: 16, color: 0xffffff },
  },
  // ---- ここから追加の仲間たち(人・等身・かっこいい・人外) ----
  {
    id: 'mochi', name: 'もちねこ', name2: 'だいふくねこ', file: 'chubby-tubby-cat.vrm', role: '壁', height: 1.1,
    desc: 'ぷにぷにの体で攻撃を受け止める。テディより少しかたい。',
    cost: 100, cd: 2.4, hp: 560, atk: 12, range: 1.3, rate: 1.2, fore: 0.3, speed: 1.6, kb: 2, area: false,
    attack: ['shieldBash'], walk: 'walk', shot: 'none', unlock: 1200, tint: 0xffa8d8,
  },
  {
    id: 'paco', name: 'パコ', name2: 'パコ・グランデ', file: 'paco.vrm', role: '重い壁', height: 1.2,
    desc: 'ソンブレロのおじさん。どっしり構えて、ほとんどふっとばない。',
    cost: 160, cd: 4.0, hp: 1100, atk: 22, range: 1.3, rate: 1.4, fore: 0.35, speed: 1.3, kb: 1, area: false,
    attack: ['shieldBash'], walk: 'walk', shot: 'none', unlock: 1800, tint: 0xff6a4a,
  },
  {
    id: 'hood', name: 'クロフード', name2: 'クロフード・ファントム', file: 'coolthief.vrm', role: '速攻', height: 1.35,
    desc: 'しっぽの生えた怪盗。とても速く、ときどき会心の一撃。',
    cost: 170, cd: 3.5, hp: 220, atk: 58, range: 1.3, rate: 0.7, fore: 0.22, speed: 4.2, kb: 2, area: false,
    attack: ['scratch', 'jab'], walk: 'sprint', shot: 'none', crit: 0.15, unlock: 2200, tint: 0xffd23f,
  },
  {
    id: 'pop', name: 'ポップちゃん', name2: 'ポップスター', file: 'juanita.vrm', role: 'ばくだん', height: 1.15,
    desc: 'ピンクの爆弾をぽいっ。当たったところで小さく爆発する(範囲)。',
    cost: 260, cd: 6.0, hp: 240, atk: 70, range: 5.2, rate: 2.2, fore: 0.6, speed: 1.8, kb: 3, area: true,
    attack: ['throw'], walk: 'jog', shot: 'bomb', unlock: 3200, tint: 0xff7ad0,
  },
  {
    id: 'chester', name: 'チェスター', name2: '大魔導チェスター', file: 'chester.vrm', role: '魔法', height: 1.3,
    desc: 'ウサギの魔法使い。雷の魔法で、少し遠くの敵をしびれさせる。',
    cost: 340, cd: 7.0, hp: 320, atk: 95, range: 6.0, rate: 2.0, fore: 0.5, speed: 1.6, kb: 3, area: false,
    attack: ['spell'], walk: 'walk', shot: 'bolt', slow: 0.15, unlock: 5000, tint: 0x7ab8ff,
    ult: { kind: 'thunder', name: 'サンダー・レイン', every: 4, mul: 2.5, reach: 9, color: 0x9fd0ff },
  },
  {
    id: 'anna', name: 'アンナ', name2: '拳聖アンナ', file: 'anna.vrm', role: '格闘', height: 1.7,
    desc: '連打が得意な格闘家。すばやいパンチで敵をおしもどす。',
    cost: 450, cd: 6.0, hp: 650, atk: 80, range: 1.4, rate: 0.75, fore: 0.22, speed: 2.6, kb: 3, area: false,
    attack: ['jab', 'cross', 'hook'], walk: 'jog', shot: 'none', knock: 0.12, unlock: 7000, tint: 0xff9ac8,
    ult: { kind: 'barrage', name: '百花繚乱拳', every: 5, mul: 4, reach: 3.5, color: 0xff9ac8 },
  },
  {
    id: 'bao', name: 'バオ侍', name2: 'バオ将軍', file: 'baosamurai.vrm', role: '居合', height: 1.25,
    desc: '肉まんの侍。居合いの一閃で、まとめて斬る。会心が出やすい。',
    cost: 520, cd: 8.0, hp: 520, atk: 140, range: 1.8, rate: 1.6, fore: 0.3, speed: 2.4, kb: 3, area: true,
    attack: ['slashA', 'slashB'], walk: 'jog', shot: 'none', crit: 0.2, unlock: 9000, tint: 0xffe0b0,
    ult: { kind: 'slash', name: '居合・千本桜', every: 4, mul: 3.5, reach: 7, color: 0xffb7d5 },
  },
  {
    id: 'bruno', name: 'ブルーノ', name2: 'ブルーノ・ザ・ブレイブ', file: 'bruno.vrm', role: '剣豪', height: 1.85,
    desc: '歴戦の傭兵。重い一撃と、十文字の大斬撃で道を切りひらく。',
    cost: 600, cd: 9.0, hp: 1300, atk: 190, range: 1.9, rate: 1.7, fore: 0.4, speed: 2.0, kb: 3, area: true,
    attack: ['swordAttack', 'heavyCombo'], walk: 'walk', shot: 'none', crit: 0.12, unlock: 10000, tint: 0xffb14d,
    ult: { kind: 'slash', name: '豪剣・十文字斬り', every: 3, mul: 4, reach: 7, color: 0xffd080 },
  },
  {
    id: 'jimbo', name: 'クモマッチョ', name2: 'ライジン雲', file: 'rippedjimbo.vrm', role: '雷パンチ', height: 1.7,
    desc: 'ムキムキの雲。殴ると雷が落ちる。必殺技は特大の落雷。',
    cost: 560, cd: 9.0, hp: 1100, atk: 120, range: 1.7, rate: 1.5, fore: 0.3, speed: 1.7, kb: 3, area: true,
    attack: ['cross', 'hook'], walk: 'walk', shot: 'none', unlock: 11000, tint: 0xc8a0ff,
    ult: { kind: 'thunder', name: 'ゴッド・サンダー', every: 3, mul: 3.5, reach: 10, color: 0xd8b8ff },
  },
  {
    id: 'agnes', name: 'ホネ子', name2: 'ホネ子・ノクターン', file: 'agnes.vrm', role: '対アンデッド', height: 1.6,
    desc: 'セーターを着たガイコツ。同じホネ仲間(アンデッド)にめっぽう強い。',
    cost: 480, cd: 8.0, hp: 700, atk: 130, range: 1.7, rate: 1.3, fore: 0.32, speed: 2.0, kb: 3, area: false,
    attack: ['scratch', 'slashA'], walk: 'zombieWalk', shot: 'none', strong: ['undead'], unlock: 13000, tint: 0xffc6e6,
  },
  {
    id: 'badbot', name: 'バッドボット', name2: 'バッドボット Mk-II', file: 'badbot.vrm', role: 'レーザー', height: 1.75,
    desc: '細身のロボット。目からレーザーをうつ。空飛ぶ敵にも強い。',
    cost: 620, cd: 10.0, hp: 600, atk: 140, range: 7.0, rate: 1.8, fore: 0.35, speed: 1.6, kb: 3, area: false,
    attack: ['shoot'], walk: 'walk', shot: 'laser', strong: ['float'], vsMult: 2, unlock: 14000, tint: 0xff4a4a,
    ult: { kind: 'beam', name: 'デス・レーザー', every: 4, mul: 3, reach: 12, color: 0xff4a4a },
  },
  {
    id: 'kardial', name: 'カーディアル', name2: '闇騎士カーディアル', file: 'kardialtheconsumer.vrm', role: '闇の剣', height: 2.0,
    desc: '黒いよろいの大男。闇の大鎌で前方をまとめて刈り取る。',
    cost: 900, cd: 16.0, hp: 1800, atk: 260, range: 2.3, rate: 2.0, fore: 0.45, speed: 1.6, kb: 3, area: true,
    attack: ['heavyCombo', 'slashC'], walk: 'walkFormal', shot: 'none', crit: 0.1, unlock: 16000, tint: 0x8a4dff,
    ult: { kind: 'dark', name: '冥府の大鎌', every: 3, mul: 3.5, reach: 9, color: 0x9a5aff },
  },
  {
    id: 'drake', name: 'ドレイク', name2: '炎商ドレイク', file: 'drakethetrader.vrm', role: '火炎', height: 1.75,
    desc: 'サスペンダーのトカゲ商人。口から炎をはく(範囲)。',
    cost: 700, cd: 12.0, hp: 1200, atk: 150, range: 3.2, rate: 1.9, fore: 0.4, speed: 1.6, kb: 3, area: true,
    attack: ['spell'], walk: 'walk', shot: 'fire', unlock: 17000, tint: 0x6aff6a,
    ult: { kind: 'inferno', name: 'ドラゴン・ブレス', every: 3, mul: 3, reach: 8, color: 0xff7a2a },
  },
  {
    id: 'snakebot', name: 'スネークボット', name2: 'ヴァイパー', file: 'snakebot.vrm', role: '暗殺', height: 1.7,
    desc: 'ヘビ型の暗殺ロボ。会心の確率がとても高い。',
    cost: 720, cd: 11.0, hp: 700, atk: 210, range: 1.6, rate: 1.0, fore: 0.25, speed: 3.0, kb: 2, area: false,
    attack: ['slashA', 'slashB', 'swordDash'], walk: 'sprint', shot: 'none', crit: 0.35, unlock: 18000, tint: 0x5affb0,
    ult: { kind: 'slash', name: 'ファング・ストライク', every: 4, mul: 4, reach: 6, color: 0x5affb0 },
  },
  {
    id: 'fawn', name: 'フォーン', name2: '森の女王フォーン', file: 'ladyfawn.vrm', role: '風', height: 1.7,
    desc: '森の精霊。風の刃で空飛ぶ敵をふっとばす。',
    cost: 680, cd: 12.0, hp: 800, atk: 120, range: 5.5, rate: 1.6, fore: 0.45, speed: 1.9, kb: 3, area: true,
    attack: ['spell'], walk: 'walkFormal', shot: 'wind', strong: ['float'], knock: 0.25, unlock: 19000, tint: 0x9cff8a,
    ult: { kind: 'tornado', name: 'エメラルド・サイクロン', every: 3, mul: 3, reach: 10, color: 0x9cff8a },
  },
  {
    id: 'pirate', name: 'パイレーツボット', name2: 'キャプテン・ボット', file: 'piratebot.vrm', role: '砲撃', height: 1.75,
    desc: '海賊ロボ。大砲の弾を遠くまで飛ばす(範囲)。',
    cost: 850, cd: 14.0, hp: 1000, atk: 200, range: 7.5, rate: 2.6, fore: 0.5, speed: 1.4, kb: 3, area: true,
    attack: ['shoot'], walk: 'walk', shot: 'bomb', unlock: 20000, tint: 0xffc04d,
    ult: { kind: 'meteor', name: '全門斉射!', every: 3, mul: 3, reach: 12, color: 0xffa040 },
  },
  {
    id: 'cyclo', name: 'ヒトツメくん', name2: 'ギガ・サイクロプス', file: 'coolcyclops.vrm', role: '巨大タンク', height: 2.2,
    desc: '青いひとつ目の巨人。体力がとても多く、地面をたたき割る。',
    cost: 950, cd: 18.0, hp: 4200, atk: 160, range: 2.2, rate: 2.4, fore: 0.5, speed: 1.1, kb: 2, area: true,
    attack: ['heavyCombo'], walk: 'walk', shot: 'none', unlock: 22000, tint: 0x5aa8ff,
    ult: { kind: 'quake', name: '大地割り', every: 3, mul: 3, reach: 8, color: 0x7ac0ff },
  },
  {
    id: 'amy', name: 'のろいのエイミー', name2: 'のろいの女王エイミー', file: 'cursedamy.vrm', role: 'のろい', height: 1.4,
    desc: 'のろいの人形使い。闇の玉で敵の動きをよく止める。',
    cost: 780, cd: 14.0, hp: 700, atk: 110, range: 5.0, rate: 1.8, fore: 0.45, speed: 1.6, kb: 3, area: true,
    attack: ['spell'], walk: 'walk', shot: 'dark', slow: 0.45, unlock: 23000, tint: 0xb05aff,
  },
  {
    id: 'dream', name: 'ドリームファイター', name2: '夢幻拳士', file: 'dreamfighter.vrm', role: '拳法', height: 1.8,
    desc: '夢の国の拳法家。まわりの敵を全部まきこむ気功波。',
    cost: 880, cd: 15.0, hp: 1500, atk: 230, range: 2.0, rate: 1.5, fore: 0.3, speed: 2.1, kb: 3, area: true,
    attack: ['jab', 'hook', 'cross'], walk: 'jog', shot: 'none', knock: 0.2, unlock: 24000, tint: 0x6affd0,
    ult: { kind: 'nova', name: 'ドリーム・ノヴァ', every: 3, mul: 3.5, reach: 8, color: 0x6affd0 },
  },
  {
    id: 'abyss', name: 'アビサル', name2: '深海王アビサル', file: 'abissaldude.vrm', role: '波動', height: 1.8,
    desc: '深海の魚人。攻撃すると波動が出る。必殺技は大津波。',
    cost: 1000, cd: 18.0, hp: 1600, atk: 240, range: 2.2, rate: 2.4, fore: 0.4, speed: 1.5, kb: 3, area: true,
    attack: ['spell'], walk: 'walk', shot: 'water', wave: true, unlock: 26000, tint: 0xff8ad0,
    ult: { kind: 'tsunami', name: 'アビス・タイダル', every: 3, mul: 3, reach: 16, color: 0x3aa0ff },
  },
  {
    id: 'crowley', name: 'クロウリー', name2: '大魔術師クロウリー', file: 'crowley.vrm', role: '闇魔法', height: 1.8,
    desc: '赤いマントの魔術師。闇の魔法を遠くへ放つ(範囲)。',
    cost: 1100, cd: 20.0, hp: 900, atk: 330, range: 8.5, rate: 3.0, fore: 0.5, speed: 1.4, kb: 3, area: true,
    attack: ['spell'], walk: 'walkFormal', shot: 'dark', unlock: 28000, tint: 0xff3a5a,
    ult: { kind: 'dark', name: 'クリムゾン・カーズ', every: 3, mul: 3, reach: 12, color: 0xff3a5a },
  },
  {
    id: 'mecha', name: 'スポーツメカ', name2: 'メガ・ストライカー', file: 'sportmecha.vrm', role: 'ミサイル', height: 1.8,
    desc: 'オレンジの戦闘メカ。ミサイルを撃ちまくる(範囲)。',
    cost: 1150, cd: 20.0, hp: 1400, atk: 260, range: 7.0, rate: 2.2, fore: 0.4, speed: 1.8, kb: 3, area: true,
    attack: ['shoot'], walk: 'jog', shot: 'bomb', unlock: 30000, tint: 0xffa020,
    ult: { kind: 'meteor', name: 'フルバースト・ミサイル', every: 3, mul: 3.5, reach: 13, color: 0xffa020 },
  },
  {
    id: 'frosty', name: 'フロスティ', name2: 'フロスト・キング', file: 'frostyboogie.vrm', role: '凍結', height: 1.6,
    desc: 'こおりの踊り子。冷気で敵をよく止める。必殺技は猛吹雪。',
    cost: 1200, cd: 22.0, hp: 1500, atk: 200, range: 3.5, rate: 2.0, fore: 0.4, speed: 1.6, kb: 3, area: true,
    attack: ['spell'], walk: 'walk', shot: 'ice', slow: 0.5, unlock: 32000, tint: 0x9fe8ff,
    ult: { kind: 'blizzard', name: 'ダイヤモンド・ダスト', every: 3, mul: 2.5, reach: 11, color: 0xbff3ff },
  },
  {
    id: 'maxhax', name: 'マックスハックス', name2: 'ネオン・オーバーロード', file: 'maxhax.vrm', role: '電撃', height: 1.75,
    desc: 'ネオンのハッカー。電撃を遠くへ飛ばす。必殺技は連鎖落雷。',
    cost: 1350, cd: 22.0, hp: 1100, atk: 360, range: 7.5, rate: 2.4, fore: 0.4, speed: 1.9, kb: 3, area: true,
    attack: ['spell', 'shoot'], walk: 'jog', shot: 'bolt', unlock: 34000, tint: 0x7aff5a,
    ult: { kind: 'thunder', name: 'システム・ブレイク', every: 3, mul: 3.5, reach: 12, color: 0x7aff5a },
  },
  {
    id: 'crusty', name: 'クラスティ王', name2: 'ゴブリン大王', file: 'crustybutt-da-king.vrm', role: '岩なげ', height: 1.6,
    desc: 'ゴブリンの王さま。大岩を投げてふっとばす。必殺技は岩の雨。',
    cost: 1300, cd: 22.0, hp: 2200, atk: 300, range: 6.5, rate: 2.6, fore: 0.6, speed: 1.5, kb: 3, area: true,
    attack: ['throw'], walk: 'walk', shot: 'rock', knock: 0.3, unlock: 35000, tint: 0xffd040,
    ult: { kind: 'meteor', name: 'ロック・レイン', every: 3, mul: 3, reach: 11, color: 0xc9a27a },
  },
  {
    id: 'diviner', name: 'アイ・ディバイナー', name2: '天眼ディバイナー', file: 'eye-diviner.vrm', role: '超長距離', height: 1.75,
    desc: '未来を見る占い師。とても遠くまで光の魔法を届かせる。',
    cost: 1500, cd: 26.0, hp: 1000, atk: 480, range: 11, rate: 3.4, fore: 0.5, speed: 1.4, kb: 3, area: true,
    attack: ['spell'], walk: 'walkFormal', shot: 'magic', unlock: 38000, tint: 0x5ad0ff,
    ult: { kind: 'nova', name: 'サード・アイ・ノヴァ', every: 3, mul: 3, reach: 14, color: 0x5ad0ff },
  },
  {
    id: 'fireeye', name: 'ファイアアイ', name2: 'インフェルノ・アイ', file: 'fireeye.vrm', role: '伝説・炎', height: 1.9,
    desc: '燃える目をもつ戦士。必殺技は空から隕石をふらせる。',
    cost: 2200, cd: 40.0, hp: 3000, atk: 700, range: 4.0, rate: 2.6, fore: 0.45, speed: 1.6, kb: 4, area: true,
    attack: ['spell', 'heavyCombo'], walk: 'walk', shot: 'fire', unlock: 45000, tint: 0xff5a1a,
    ult: { kind: 'meteor', name: 'メテオ・インフェルノ', every: 3, mul: 4, reach: 14, color: 0xff5a1a },
  },
  {
    id: 'pendra', name: 'ペンドラ', name2: '魔蟲女王ペンドラ', file: 'evilpendra.vrm', role: '伝説・魔', height: 2.1,
    desc: 'ムカデの体をもつ魔の女王。毒で敵を止め、闇で焼く。',
    cost: 2500, cd: 45.0, hp: 4200, atk: 650, range: 3.0, rate: 2.2, fore: 0.4, speed: 1.8, kb: 4, area: true,
    attack: ['scratch', 'heavyCombo'], walk: 'walk', shot: 'dark', slow: 0.3, crit: 0.15, unlock: 50000, tint: 0xff4a6a,
    ult: { kind: 'dark', name: 'ヴェノム・パンデモニウム', every: 3, mul: 4, reach: 10, color: 0xb0ff4a },
  },
  {
    id: 'aurora', name: 'オーロラ', name2: 'オーロラ・セレスティア', file: 'aurora.vrm', role: '伝説・氷', height: 1.85,
    desc: '銀色の戦乙女。空飛ぶ敵にめっぽう強く、オーロラの吹雪で凍らせる。',
    cost: 2600, cd: 45.0, hp: 3600, atk: 720, range: 6.0, rate: 2.4, fore: 0.45, speed: 1.9, kb: 4, area: true,
    attack: ['slashA', 'spell'], walk: 'walkFormal', shot: 'ice', strong: ['float'], slow: 0.35, unlock: 52000, tint: 0xa0f0ff,
    ult: { kind: 'blizzard', name: 'オーロラ・エクスキューション', every: 3, mul: 4, reach: 13, color: 0x9affd8 },
  },
  {
    id: 'orion', name: 'オリオン', name2: '星騎士オリオン', file: 'orion.vrm', role: '伝説・星', height: 1.95,
    desc: '星の力をまとう銀の騎士。必殺技は全てをつらぬく極太ビーム。',
    cost: 2800, cd: 50.0, hp: 4000, atk: 800, range: 4.0, rate: 2.2, fore: 0.4, speed: 2.0, kb: 4, area: true,
    attack: ['swordAttack', 'heavyCombo'], walk: 'walkFormal', shot: 'none', crit: 0.15, unlock: 56000, tint: 0xd8e8ff,
    ult: { kind: 'beam', name: 'スターライト・ブレイカー', every: 3, mul: 5, reach: 20, color: 0x9ac8ff },
  },
  {
    id: 'zealot', name: 'アイ・ゼロット', name2: '太陽神ゼロット', file: 'eye-zealot.vrm', role: '伝説・太陽', height: 1.9,
    desc: '太陽を信じる黒金の神官。アンデッドと魔族にめっぽう強い。必殺技は太陽落とし。',
    cost: 3000, cd: 55.0, hp: 3800, atk: 850, range: 9.0, rate: 3.2, fore: 0.5, speed: 1.5, kb: 4, area: true,
    attack: ['spell'], walk: 'walkFormal', shot: 'holy', strong: ['undead', 'demon'], vsMult: 2, unlock: 60000, tint: 0xffd040,
    ult: { kind: 'meteor', name: 'ソーラー・フォール', every: 2, mul: 4, reach: 14, color: 0xffd040 },
  },
  {
    id: 'eater', name: 'ドリームイーター', name2: '悪夢の王', file: 'dreameater.vrm', role: '伝説・悪夢', height: 2.4,
    desc: '夢を食べる影の巨人。とても長い腕で前方をすべて飲みこむ。',
    cost: 3400, cd: 60.0, hp: 5200, atk: 1000, range: 5.0, rate: 3.0, fore: 0.55, speed: 1.3, kb: 5, area: true,
    attack: ['heavyCombo', 'scratch'], walk: 'zombieWalk', shot: 'dark', crit: 0.1, unlock: 70000, tint: 0x6a4aff,
    ult: { kind: 'dark', name: 'ナイトメア・イクリプス', every: 2, mul: 4.5, reach: 16, color: 0x6a4aff },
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

export type EnvId = 'meadow' | 'beach' | 'snow' | 'dark' | 'desert' | 'sakura' | 'autumn' | 'canyon' | 'volcano' | 'moon';
export type Weather = 'none' | 'rain' | 'snow' | 'petals' | 'leaves' | 'embers' | 'dust' | 'fireflies' | 'stars';
export type TimeOfDay = 'day' | 'evening' | 'night';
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
  weather?: Weather; // 指定がなければ景色の天気
  time?: TimeOfDay;
}
export interface Chapter { name: string; env: EnvId; stages: Stage[] }

export const CHAPTERS: Chapter[] = [
  {
    name: '第1章 はじまりの草原', env: 'meadow', stages: [
      { id: '1-1', name: 'そよかぜの丘', env: 'meadow', len: 34, baseHp: 1500, xp: 400, bgm: 'battle1', tip: 'お金がたまったらキャラを出そう。おさいふを強くするとお金が早くたまる!', spawns: [
        { e: 'slime', t: 2, every: [6, 9] }, { e: 'chick', t: 24, every: [14, 18] },
      ] },
      { id: '1-2', name: 'ぴよぴよ街道', env: 'meadow', len: 38, baseHp: 3000, xp: 600, bgm: 'battle1', reward: 'mochi', time: 'evening', spawns: [
        { e: 'chick', t: 2, every: [4, 6] }, { e: 'slime', t: 10, every: [8, 11] }, { e: 'pig', t: 40, every: [26, 32], n: 3 },
      ] },
      { id: '1-3', name: 'キノコの森', env: 'meadow', len: 42, baseHp: 5000, xp: 900, bgm: 'battle1', weather: 'fireflies', reward: 'bee', spawns: [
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
      { id: '2-2', name: 'サボテン砂丘', env: 'beach', len: 46, baseHp: 16000, xp: 2200, bgm: 'battle2', reward: 'anna', time: 'evening', spawns: [
        { e: 'cactus', t: 4, every: [10, 14] }, { e: 'pig', t: 12, every: [18, 22], mag: 150 }, { e: 'bee', t: 25, every: [16, 20] }, { e: 'crab', hp: 80, every: [20, 26] },
      ] },
      { id: '2-3', name: '宇宙人の着陸地', env: 'beach', len: 48, baseHp: 20000, xp: 2800, bgm: 'battle2', time: 'night', weather: 'stars', reward: 'shark', spawns: [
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
      { id: '3-2', name: 'ツノジカの森', env: 'snow', len: 50, baseHp: 40000, xp: 5000, bgm: 'battle3', reward: 'bruno', time: 'evening', spawns: [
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
      { id: '4-2', name: '鬼の砦', env: 'dark', len: 54, baseHp: 85000, xp: 10500, bgm: 'battle3', reward: 'kardial', spawns: [
        { e: 'demon', t: 4, every: [12, 15] }, { e: 'gdemon', t: 25, every: [22, 28] }, { e: 'cyclops', t: 40, every: [28, 34] }, { e: 'skeleton', t: 2, every: [10, 13], mag: 150 },
      ] },
      { id: '4-3', name: '亡霊の墓場', env: 'dark', len: 56, baseHp: 100000, xp: 12000, bgm: 'battle3', weather: 'rain', reward: 'angel', spawns: [
        { e: 'tree', t: 10, every: [30, 36], mag: 150 }, { e: 'ghost', t: 2, every: [7, 9], mag: 250 }, { e: 'qbat', t: 6, every: [11, 14], mag: 150 }, { e: 'skeleton', t: 15, every: [12, 15], mag: 200 },
      ] },
      { id: '4-4', name: '魔竜の城', env: 'dark', len: 60, baseHp: 150000, xp: 20000, bgm: 'final', boss: true, reward: 'orion', spawns: [
        { e: 'maryu', hp: 99, n: 1, boss: true }, { e: 'demon', t: 3, every: [10, 13], mag: 200 }, { e: 'qbat', t: 8, every: [10, 13], mag: 200 },
        { e: 'gdemon', hp: 99, every: [20, 26], mag: 150 }, { e: 'skeleton', hp: 60, every: [8, 11], mag: 300 },
      ] },
    ],
  },
  {
    name: '第5章 灼熱の砂漠', env: 'desert', stages: [
      { id: '5-1', name: '蜃気楼の入口', env: 'desert', len: 54, baseHp: 160000, xp: 22000, bgm: 'battle2', reward: 'drake', tip: 'ここから敵がぐっと強くなる。新しい仲間を育てよう!', spawns: [
        { e: 'cactus', t: 2, every: [8, 11], mag: 400 }, { e: 'chick', t: 1, every: [4, 6], mag: 600 }, { e: 'crab', t: 20, every: [22, 28], mag: 300 },
      ] },
      { id: '5-2', name: 'サソリの谷', env: 'desert', len: 56, baseHp: 180000, xp: 24000, bgm: 'battle2', reward: 'snakebot', spawns: [
        { e: 'crab', t: 3, every: [14, 18], mag: 400 }, { e: 'bee', t: 6, every: [8, 11], mag: 400 }, { e: 'alien', t: 18, every: [14, 18], mag: 300 },
      ] },
      { id: '5-3', name: '砂嵐の夜', env: 'desert', len: 56, baseHp: 200000, xp: 26000, bgm: 'battle3', time: 'night', weather: 'dust', spawns: [
        { e: 'skull', t: 2, every: [7, 10], mag: 400 }, { e: 'ghost', t: 10, every: [10, 13], mag: 350 }, { e: 'cactus', t: 5, every: [10, 13], mag: 450 },
      ] },
      { id: '5-4', name: 'ピラミッド跡', env: 'desert', len: 58, baseHp: 220000, xp: 28000, bgm: 'battle2', reward: 'mecha', spawns: [
        { e: 'alien2', t: 4, every: [12, 15], mag: 350 }, { e: 'alien', t: 8, every: [10, 13], mag: 400 }, { e: 'skeleton', t: 25, every: [16, 20], mag: 250 },
      ] },
      { id: '5-5', name: '夕焼けキャラバン', env: 'desert', len: 58, baseHp: 240000, xp: 30000, bgm: 'battle2', time: 'evening', spawns: [
        { e: 'deer', t: 2, every: [7, 9], mag: 400 }, { e: 'pig', t: 6, every: [14, 18], mag: 600 }, { e: 'cactus', t: 10, every: [9, 12], mag: 500 }, { e: 'bee', t: 3, every: [8, 10], mag: 450 },
      ] },
      { id: '5-6', name: '砂の大王', env: 'desert', len: 62, baseHp: 300000, xp: 38000, bgm: 'boss', boss: true, reward: 'fireeye', spawns: [
        { e: 'cthulhu', hp: 99, n: 1, boss: true, mag: 250 }, { e: 'panda', hp: 70, n: 2, mag: 300 }, { e: 'cactus', t: 2, every: [7, 9], mag: 500 }, { e: 'alien', hp: 99, every: [10, 13], mag: 400 },
      ] },
    ],
  },
  {
    name: '第6章 さくら街道', env: 'sakura', stages: [
      { id: '6-1', name: '花ふぶきの橋', env: 'sakura', len: 54, baseHp: 260000, xp: 32000, bgm: 'battle1', reward: 'fawn', spawns: [
        { e: 'chick', t: 1, every: [3, 4], mag: 900 }, { e: 'mush', t: 6, every: [9, 12], mag: 500 }, { e: 'bat', t: 12, every: [9, 12], mag: 500 },
      ] },
      { id: '6-2', name: '夜桜まつり', env: 'sakura', len: 56, baseHp: 280000, xp: 34000, bgm: 'battle3', time: 'night', weather: 'petals', spawns: [
        { e: 'ghost', t: 2, every: [7, 9], mag: 450 }, { e: 'qbat', t: 8, every: [10, 13], mag: 400 }, { e: 'skull', t: 4, every: [9, 11], mag: 450 },
      ] },
      { id: '6-3', name: 'こもれび参道', env: 'sakura', len: 56, baseHp: 300000, xp: 36000, bgm: 'battle1', reward: 'bao', spawns: [
        { e: 'deer', t: 2, every: [6, 8], mag: 500 }, { e: 'pig', t: 4, every: [12, 15], mag: 800 }, { e: 'penguin', t: 1, every: [4, 6], mag: 800 },
      ] },
      { id: '6-4', name: '春雷の丘', env: 'sakura', len: 58, baseHp: 320000, xp: 38000, bgm: 'battle2', weather: 'rain', time: 'evening', reward: 'dream', spawns: [
        { e: 'bee', t: 2, every: [6, 8], mag: 550 }, { e: 'alien2', t: 6, every: [11, 14], mag: 450 }, { e: 'cactus', t: 10, every: [10, 13], mag: 600 },
      ] },
      { id: '6-5', name: '千本鳥居', env: 'sakura', len: 60, baseHp: 340000, xp: 40000, bgm: 'battle3', spawns: [
        { e: 'demon', t: 3, every: [9, 12], mag: 350 }, { e: 'ghost', t: 1, every: [6, 8], mag: 500 }, { e: 'cyclops', t: 20, every: [20, 25], mag: 300 },
      ] },
      { id: '6-6', name: 'パンダ三兄弟', env: 'sakura', len: 62, baseHp: 420000, xp: 48000, bgm: 'boss', boss: true, reward: 'aurora', tip: 'ボスが3体!どうぶつ砲でまとめてふっとばそう。', spawns: [
        { e: 'panda', hp: 99, n: 1, boss: true, mag: 500 }, { e: 'panda', hp: 80, n: 1, boss: true, mag: 500 }, { e: 'panda', hp: 50, n: 1, boss: true, mag: 600 },
        { e: 'chick', t: 1, every: [3, 4], mag: 1000 }, { e: 'deer', hp: 99, every: [8, 10], mag: 500 },
      ] },
    ],
  },
  {
    name: '第7章 もみじの山', env: 'autumn', stages: [
      { id: '7-1', name: '紅葉の山道', env: 'autumn', len: 56, baseHp: 380000, xp: 44000, bgm: 'battle1', reward: 'crowley', spawns: [
        { e: 'mush', t: 1, every: [6, 8], mag: 700 }, { e: 'deer', t: 5, every: [7, 9], mag: 600 }, { e: 'tree', t: 25, every: [30, 36], mag: 250 },
      ] },
      { id: '7-2', name: 'どんぐり広場', env: 'autumn', len: 56, baseHp: 400000, xp: 46000, bgm: 'battle2', spawns: [
        { e: 'pig', t: 2, every: [10, 12], mag: 1000 }, { e: 'bee', t: 4, every: [6, 8], mag: 650 }, { e: 'qbat', t: 10, every: [9, 12], mag: 500 },
      ] },
      { id: '7-3', name: '月見の峠', env: 'autumn', len: 58, baseHp: 420000, xp: 48000, bgm: 'battle3', time: 'night', reward: 'amy', spawns: [
        { e: 'ghost', t: 1, every: [5, 7], mag: 600 }, { e: 'skeleton', t: 8, every: [10, 13], mag: 400 }, { e: 'tree', t: 20, every: [26, 30], mag: 300 },
      ] },
      { id: '7-4', name: '雨の吊り橋', env: 'autumn', len: 60, baseHp: 450000, xp: 50000, bgm: 'battle2', weather: 'rain', reward: 'cyclo', spawns: [
        { e: 'crab', t: 2, every: [10, 13], mag: 700 }, { e: 'yeti', t: 15, every: [20, 25], mag: 350 }, { e: 'deer', t: 3, every: [6, 8], mag: 700 },
      ] },
      { id: '7-5', name: '鬼の隠れ里', env: 'autumn', len: 60, baseHp: 480000, xp: 52000, bgm: 'battle3', time: 'evening', spawns: [
        { e: 'demon', t: 2, every: [8, 10], mag: 450 }, { e: 'gdemon', t: 10, every: [14, 18], mag: 400 }, { e: 'qbat', t: 5, every: [8, 10], mag: 550 },
      ] },
      { id: '7-6', name: '山の主キバドラゴン', env: 'autumn', len: 64, baseHp: 560000, xp: 60000, bgm: 'boss', boss: true, reward: 'pendra', spawns: [
        { e: 'ydragon', hp: 99, n: 1, boss: true, mag: 350 }, { e: 'ydragon', hp: 50, n: 1, boss: true, mag: 350 }, { e: 'deer', t: 2, every: [6, 8], mag: 800 }, { e: 'tree', hp: 99, every: [24, 30], mag: 350 },
      ] },
    ],
  },
  {
    name: '第8章 たそがれ渓谷', env: 'canyon', stages: [
      { id: '8-1', name: '赤い岩の道', env: 'canyon', len: 58, baseHp: 520000, xp: 56000, bgm: 'battle2', reward: 'pirate', spawns: [
        { e: 'cactus', t: 1, every: [6, 8], mag: 900 }, { e: 'alien2', t: 6, every: [9, 12], mag: 600 }, { e: 'bat', t: 3, every: [5, 7], mag: 1000 },
      ] },
      { id: '8-2', name: 'ホタルの谷底', env: 'canyon', len: 60, baseHp: 550000, xp: 58000, bgm: 'battle3', time: 'night', spawns: [
        { e: 'ghost', t: 1, every: [5, 7], mag: 800 }, { e: 'qbat', t: 6, every: [8, 10], mag: 700 }, { e: 'skull', t: 3, every: [7, 9], mag: 800 },
      ] },
      { id: '8-3', name: '風の回廊', env: 'canyon', len: 60, baseHp: 580000, xp: 60000, bgm: 'battle2', weather: 'dust', reward: 'abyss', spawns: [
        { e: 'deer', t: 1, every: [5, 6], mag: 900 }, { e: 'alien', t: 5, every: [8, 10], mag: 800 }, { e: 'cyclops', t: 15, every: [18, 22], mag: 450 },
      ] },
      { id: '8-4', name: 'ガイコツ鉱山', env: 'canyon', len: 62, baseHp: 610000, xp: 62000, bgm: 'battle3', reward: 'badbot', spawns: [
        { e: 'skeleton', t: 1, every: [6, 8], mag: 600 }, { e: 'skull', t: 4, every: [6, 8], mag: 900 }, { e: 'tree', t: 20, every: [24, 28], mag: 450 },
      ] },
      { id: '8-5', name: '夕闇の決闘', env: 'canyon', len: 62, baseHp: 650000, xp: 66000, bgm: 'battle3', time: 'evening', spawns: [
        { e: 'demon', t: 1, every: [6, 8], mag: 600 }, { e: 'gdemon', t: 8, every: [12, 15], mag: 550 }, { e: 'cyclops', t: 14, every: [16, 20], mag: 550 },
      ] },
      { id: '8-6', name: 'タコ大王の逆襲', env: 'canyon', len: 66, baseHp: 760000, xp: 76000, bgm: 'boss', boss: true, reward: 'zealot', spawns: [
        { e: 'cthulhu', hp: 99, n: 1, boss: true, mag: 600 }, { e: 'alien2', t: 2, every: [7, 9], mag: 800 }, { e: 'alien', hp: 99, every: [7, 9], mag: 900 }, { e: 'panda', hp: 60, n: 2, mag: 700 },
      ] },
    ],
  },
  {
    name: '第9章 ほのお火山', env: 'volcano', stages: [
      { id: '9-1', name: '溶岩のふもと', env: 'volcano', len: 60, baseHp: 700000, xp: 72000, bgm: 'battle3', reward: 'frosty', spawns: [
        { e: 'demon', t: 1, every: [6, 8], mag: 800 }, { e: 'qbat', t: 4, every: [7, 9], mag: 900 }, { e: 'cyclops', t: 15, every: [16, 20], mag: 650 },
      ] },
      { id: '9-2', name: '火の粉の坂', env: 'volcano', len: 62, baseHp: 740000, xp: 74000, bgm: 'battle3', spawns: [
        { e: 'skeleton', t: 1, every: [5, 7], mag: 800 }, { e: 'gdemon', t: 8, every: [12, 15], mag: 700 }, { e: 'bee', t: 2, every: [4, 6], mag: 1400 },
      ] },
      { id: '9-3', name: '噴煙の夜', env: 'volcano', len: 62, baseHp: 780000, xp: 78000, bgm: 'battle3', time: 'night', reward: 'maxhax', spawns: [
        { e: 'ghost', t: 1, every: [4, 6], mag: 1100 }, { e: 'tree', t: 10, every: [20, 24], mag: 600 }, { e: 'qbat', t: 5, every: [6, 8], mag: 1000 },
      ] },
      { id: '9-4', name: 'マグマの湖', env: 'volcano', len: 64, baseHp: 820000, xp: 82000, bgm: 'battle3', reward: 'crusty', spawns: [
        { e: 'yeti', t: 3, every: [12, 15], mag: 700 }, { e: 'cyclops', t: 6, every: [12, 15], mag: 750 }, { e: 'demon', t: 1, every: [5, 7], mag: 1000 },
      ] },
      { id: '9-5', name: '鬼神の祭壇', env: 'volcano', len: 64, baseHp: 880000, xp: 86000, bgm: 'boss', spawns: [
        { e: 'gdemon', t: 1, every: [8, 10], mag: 900 }, { e: 'demon', t: 3, every: [5, 7], mag: 1100 }, { e: 'panda', t: 30, every: [40, 50], mag: 900 },
      ] },
      { id: '9-6', name: '魔竜の巣', env: 'volcano', len: 68, baseHp: 1000000, xp: 100000, bgm: 'final', boss: true, reward: 'eater', spawns: [
        { e: 'maryu', hp: 99, n: 1, boss: true, mag: 250 }, { e: 'ydragon', hp: 70, n: 1, boss: true, mag: 600 }, { e: 'qbat', t: 2, every: [5, 7], mag: 1100 }, { e: 'demon', hp: 99, every: [6, 8], mag: 1100 },
      ] },
    ],
  },
  {
    name: '第10章 つきの裏側', env: 'moon', stages: [
      { id: '10-1', name: '静かの海', env: 'moon', len: 62, baseHp: 950000, xp: 96000, bgm: 'battle2', reward: 'diviner', tip: 'さいごの章!必殺技をもつ仲間で一気にたたみかけよう。', spawns: [
        { e: 'alien', t: 1, every: [4, 6], mag: 1300 }, { e: 'alien2', t: 4, every: [7, 9], mag: 1100 }, { e: 'ghost', t: 8, every: [8, 10], mag: 1200 },
      ] },
      { id: '10-2', name: 'クレーターの迷路', env: 'moon', len: 64, baseHp: 1000000, xp: 100000, bgm: 'battle3', spawns: [
        { e: 'cyclops', t: 2, every: [10, 12], mag: 1000 }, { e: 'qbat', t: 4, every: [5, 7], mag: 1300 }, { e: 'crab', t: 6, every: [10, 12], mag: 1500 },
      ] },
      { id: '10-3', name: '地球の見える丘', env: 'moon', len: 64, baseHp: 1100000, xp: 105000, bgm: 'battle2', spawns: [
        { e: 'chick', t: 1, every: [2, 3], mag: 3000 }, { e: 'pig', t: 4, every: [8, 10], mag: 3000 }, { e: 'yeti', t: 10, every: [14, 18], mag: 1000 },
      ] },
      { id: '10-4', name: '宇宙人の母艦', env: 'moon', len: 66, baseHp: 1200000, xp: 110000, bgm: 'battle3', spawns: [
        { e: 'alien2', t: 1, every: [4, 6], mag: 1500 }, { e: 'alien', t: 2, every: [4, 6], mag: 1600 }, { e: 'cthulhu', t: 40, n: 1, mag: 600 },
      ] },
      { id: '10-5', name: '星くずの墓標', env: 'moon', len: 66, baseHp: 1300000, xp: 120000, bgm: 'battle3', spawns: [
        { e: 'skeleton', t: 1, every: [4, 6], mag: 1300 }, { e: 'tree', t: 6, every: [14, 18], mag: 900 }, { e: 'gdemon', t: 10, every: [10, 12], mag: 1100 },
      ] },
      { id: '10-6', name: '月の魔王', env: 'moon', len: 70, baseHp: 1600000, xp: 160000, bgm: 'final', boss: true, tip: '真のラスボス。全員の力をあわせろ!', spawns: [
        { e: 'maryu', hp: 99, n: 1, boss: true, mag: 450 }, { e: 'cthulhu', hp: 75, n: 1, boss: true, mag: 900 }, { e: 'ydragon', hp: 50, n: 1, boss: true, mag: 1000 },
        { e: 'alien2', t: 1, every: [4, 6], mag: 1600 }, { e: 'qbat', hp: 99, every: [5, 7], mag: 1500 },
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
  pathTint: number;
  weather: Weather;
  clouds: boolean;
  castle: number; // 敵の城の色
}
export const ENVS: Record<EnvId, EnvDef> = {
  meadow: { sky: 'sky_meadow', ground: 'sparse_grass', path: 'forrest_ground_01', tint: [1, 1, 1], sun: 0xfff1d6, sunI: 2.9, hemi: [0xd6ecff, 0x6d8a3a, 1.3], fog: 0xc6dcef, fogDensity: 0.0045, exposure: 1.12, groundTint: 0xc8ec84, props: [], pathTint: 0xf2dfb4, weather: 'none', clouds: true, castle: 0x8c66d0 },
  beach: { sky: 'sky_cloud', ground: 'aerial_beach_01', path: 'aerial_beach_01', tint: [1.05, 1.0, 0.95], sun: 0xfff4e0, sunI: 2.8, hemi: [0xd8ecff, 0xc9b28a, 1.15], fog: 0xcfe2f2, fogDensity: 0.005, exposure: 1.0, groundTint: 0xfff3dd, props: [], pathTint: 0xf0dcb8, weather: 'none', clouds: true, castle: 0x7a6ad8 },
  snow: { sky: 'sky_snow', ground: 'snow_02', path: 'snow_02', tint: [0.95, 1.0, 1.08], sun: 0xe8f0ff, sunI: 2.2, hemi: [0xe4f0ff, 0xb8c6d8, 1.25], fog: 0xdfe8f2, fogDensity: 0.012, exposure: 0.95, groundTint: 0xffffff, props: [], pathTint: 0xdfe6f0, weather: 'snow', clouds: true, castle: 0x6a7ad8 },
  dark: { sky: 'sky_night', ground: 'rocky_terrain_02', path: 'rocky_terrain_02', tint: [1.25, 0.7, 1.35], sun: 0xc8a0ff, sunI: 1.8, hemi: [0x7a5ca8, 0x3a2030, 0.9], fog: 0x3a2448, fogDensity: 0.014, exposure: 1.05, groundTint: 0xa89098, props: [], pathTint: 0x6d5a64, weather: 'embers', clouds: false, castle: 0x5a3a7a },
  desert: { sky: 'sky_desert', ground: 'aerial_sand', path: 'dry_ground_rocks', tint: [1.05, 1.0, 0.92], sun: 0xffe8c0, sunI: 3.2, hemi: [0xcfe4ff, 0xd8b080, 1.2], fog: 0xe8d8bc, fogDensity: 0.008, exposure: 1.0, groundTint: 0xffe0b0, props: [], pathTint: 0xe8c89a, weather: 'dust', clouds: false, castle: 0xa0603a },
  sakura: { sky: 'sky_meadow', ground: 'sparse_grass', path: 'forrest_ground_01', tint: [1.04, 0.98, 1.02], sun: 0xfff0e8, sunI: 2.7, hemi: [0xffe4f0, 0x7a9a4a, 1.3], fog: 0xf2dce8, fogDensity: 0.006, exposure: 1.1, groundTint: 0xd8f0a0, props: [], pathTint: 0xf4dcc8, weather: 'petals', clouds: true, castle: 0xb06ab0 },
  autumn: { sky: 'sky_sunset', ground: 'forest_leaves_02', path: 'leaf_scattered_gravel', tint: [1.15, 0.95, 0.85], sun: 0xffc890, sunI: 2.8, hemi: [0xffd8b8, 0x8a5a2a, 1.15], fog: 0xe8c8a8, fogDensity: 0.007, exposure: 1.08, groundTint: 0xffd8a8, props: [], pathTint: 0xd8b890, weather: 'leaves', clouds: true, castle: 0x9a4a3a },
  canyon: { sky: 'sky_dusk', ground: 'dry_ground_rocks', path: 'cracked_red_ground', tint: [1.1, 0.9, 1.0], sun: 0xffb080, sunI: 2.5, hemi: [0xb8a8e0, 0x8a4a30, 1.1], fog: 0xb89ab0, fogDensity: 0.009, exposure: 1.1, groundTint: 0xffb890, props: [], pathTint: 0xd89878, weather: 'fireflies', clouds: false, castle: 0x8a3a5a },
  volcano: { sky: 'sky_sunset', ground: 'burned_ground_01', path: 'dark_rock', tint: [1.45, 0.72, 0.55], sun: 0xffb080, sunI: 3.2, hemi: [0xffc8b0, 0x7a4a30, 1.6], fog: 0x9a5a48, fogDensity: 0.007, exposure: 1.25, groundTint: 0xfff0e8, props: [], pathTint: 0x8a6a60, weather: 'embers', clouds: false, castle: 0x6a2a2a },
  moon: { sky: 'sky_night', ground: 'moon_01', path: 'moon_01', tint: [0.75, 0.85, 1.25], sun: 0xe0e8ff, sunI: 2.6, hemi: [0x8aa0d8, 0x40404a, 0.9], fog: 0x1a2038, fogDensity: 0.006, exposure: 1.05, groundTint: 0xd8dce8, props: [], pathTint: 0xa8acb8, weather: 'stars', clouds: false, castle: 0x4a5aa0 },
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
