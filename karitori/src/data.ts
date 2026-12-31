// 作物・スキルツリー・能力の数字はここに全部ある
import { tr } from './lang';
export type CropId = 'carrot' | 'wheat' | 'onion' | 'potato' | 'tomato' | 'corn' | 'pumpkin';
export type Crop = { id: CropId; name: string; price: number; grow: number; tug: number; rot: number };
/** price: 1個の値段 / grow: 育つ秒数 / tug: 引く重さ / rot: 抜いたあとの傷む速さ */
export const CROPS: Crop[] = [
  { id: 'carrot', name: tr('にんじん'), price: 1, grow: 60, tug: 4, rot: 1 },
  { id: 'wheat', name: tr('こむぎ'), price: 2, grow: 40, tug: 2, rot: 0 },
  { id: 'onion', name: tr('たまねぎ'), price: 3, grow: 95, tug: 5, rot: 0.55 },
  { id: 'potato', name: tr('じゃがいも'), price: 6, grow: 135, tug: 7, rot: 0.45 },
  { id: 'tomato', name: tr('トマト'), price: 10, grow: 90, tug: 5, rot: 1.5 },
  { id: 'corn', name: tr('とうもろこし'), price: 20, grow: 180, tug: 9, rot: 1.35 },
  { id: 'pumpkin', name: tr('かぼちゃ'), price: 55, grow: 300, tug: 16, rot: 0.35 },
];
/** 鮮度。0 とれたて / 1 ふつう / 2 しなびた / 3 傷んだ。FRESH: 売り値の倍率 / AGE: 抜いてから、その状態になる秒 / SOIL: 植わったまま熟してから、その状態になる秒 */
export const FRESH = [1.25, 1, 0.75, 0.05], AGE = [0, 8, 30, 60], SOIL = [0, 70, 200, 400];
export const stageOf = (a: number, t = AGE) => (a < t[1] ? 0 : a < t[2] ? 1 : a < t[3] ? 2 : 3);
/** 色の変わりぐあい。-1 とれたて 〜 2 傷んだ。境目の少し前から、なめらかに変わる */
export const toneOf = (a: number) => { let s = -1; for (let k = 1; k < 4; k++) s += Math.max(0, Math.min(1, (a - AGE[k]) / 1.5 + 1)); return s; };
/** 入れ物の中身。age: 種類ごとの、抜いてからの秒の平均 */
export type Load = { bag: number[]; age: number[] };
/** 入れ物に混じっている金の作物の数。中身の配列にくっついているので、空にすると一緒に消える */
const AU = new WeakMap<number[], number[]>();
export const goldIn = (bag: number[]) => AU.get(bag) ?? NOGOLD;
/** 中身を n 個出すとき、いっしょに出る金の数。have: 出す前の数 */
export const goldOut = (bag: number[], c: number, n: number, have = bag[c]) => { const g = AU.get(bag); if (!g?.[c]) return 0; const e = (g[c] * n) / have, k = n >= have ? g[c] : Math.min(g[c], Math.floor(e) + (Math.random() < e % 1 ? 1 : 0)); g[c] -= k; return k; };
export const pack = (l: Load, c: number, n: number, a: number, au = 0) => { if (au) { let g = AU.get(l.bag); if (!g) AU.set(l.bag, (g = CROPS.map(() => 0))); g[c] += au; } const m = l.bag[c]; l.age[c] = (l.age[c] * m + a * n) / (m + n); l.bag[c] += n; };
const NOGOLD: number[] = []; export const none = () => CROPS.map(() => 0), aged = () => CROPS.map(() => AGE[1]);
export const mood = (l: Load) => l.bag.map((n, c) => (n ? stageOf(l.age[c]) : 0)).join('');
export const SPACING = 0.45, MAXN = 512;
/** 一辺の株の数。144(65m四方)で、はじめの土地がいっぱいになる。その先は、山と林がうしろへ下がって土地が広がり、最後は230m四方・26万株 */
export const FIELD = [16, 24, 34, 46, 60, 80, 100, 122, 144, 180, 224, 280, 344, 424, 512];
export const FRONT = -2.4; // 手前の列の z。畑は奥と左右へ広がる
/** 種1つぶの値段と、1袋の数。はじめに持っている数 */
export const seedCost = (c: number) => CROPS[c].price * 0.1, PACK = 10, SEEDS0 = 10;
const seedText = (c: number) => tr`店に種が並ぶ。$${CROPS[c].price} / 育つ時間 ×${+(CROPS[c].grow / CROPS[0].grow).toFixed(1)}`;
/** 金の作物1つで入る、ふつうの何個ぶんか */
export const GOLD = 25;

/** 作物を売る深い穴の場所と、口の半径。畑の手前から16mほど離れている */
/** 井戸。小屋の裏手(畑と穴のあいだには、コンベアのじゃまになる物を置かない) */
export const WELL = { x: -14.3, z: 0.9, ry: Math.PI + 0.35 };
export const PIT = { x: 1.8, z: 15, r: 1.12 };
/** コンベアを置くます目。1ますは株2つぶんの幅で、畑の列とぴったり合う。畑の手前から穴までは18ますで、1本6ますのコンベアが3本 */
export const CELL = SPACING * 2, LONG = 6, BW = 272, BH = 300, OI = 136, OJ = 272, DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const bx = (i: number) => i * CELL, bz = (j: number) => FRONT - SPACING / 2 + j * CELL;
/** ます目の番号と、その逆 */
export const bkey = (i: number, j: number) => (j + OJ) * BW + i + OI, bi = (k: number) => (k % BW) - OI, bj = (k: number) => Math.floor(k / BW) - OJ;
/** 前の版の記録の、ます目の番号のふり方 [横のます, 中心の横, 中心の縦] */
export const GRIDS: Record<number, [number, number, number]> = { 88: [88, 44, 84], 64: [64, 32, 46] };
/** 歩ける範囲(角の丸い四角)。畑が144株をこえると、landFor で広がる */
export const LAND = { z: -25, w: 36, d: 46, r: 10 };
/** 畑の一辺が n 株のときの土地。手前のふち(z = 21)は動かない。変わったら true */
export function landFor(n: number) { const l = n <= 144 ? [36, 71] : [(n * SPACING) / 2 + 6, n * SPACING + 9.5], w = l[0], d = (21 + l[1]) / 2, ch = Math.abs(w - LAND.w) + Math.abs(d - LAND.d) > 0.01; LAND.w = w; LAND.d = d; LAND.z = 21 - d; LAND.r = n <= 144 ? 10 : 16; return ch; }
/** ふちまでの距離。中は負 */
export const edge = (x: number, z: number) => { const a = Math.abs(x) - LAND.w + LAND.r, b = Math.abs(z - LAND.z) - LAND.d + LAND.r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - LAND.r; };

/** 何も持っていないときの能力 */
export const BASE = {
  pull: 1, tugT: 0.2, hold: 0, handN: 0, chain: 0, speed: 4.4, reach: 0,
  hands: 1, crate: 0, bag: 10, home: 0, crates: 1, thr: 2.2,
  mouth: 1, suck: 0, combo: 0, beltP: 0, belts: 0, beltV: 1, hop: 0, line: 0,
  fork: 0, forkW: 1, forkD: 1.15, forkT: 0.62, twice: 0, vac: 0, vacL: 2, vacP: 12, vacA: 0.2, /** 一度に吸える株 */ vacN: 12, storm: 0, blow: 0.9,
  field: 0, auto: 0, sow: 0.3, /** 育つ時間 / 株ごとの育つ速さのばらつき。どちらも、やせた土ほど大きい */ grow: 7.2, /** 水をかけていない株は、育つ時間がさらに何倍か。土がよくなるほど小さい */ dryK: 6, vary: 0.75, dbl: 0, night: 0, replant: 0,
  c1: 0, c2: 0, c3: 0, c4: 0, c5: 0, c6: 0, p0: 1, p1: 1, p2: 1, p3: 1, p4: 1, p5: 1, p6: 1, gold: 0, goldX: 1, dawn: 0,
  bots: 0, botV: 0.5, botP: 1.8, botSow: 0, cage: 0, arms: 0, armV: 0.5,
  /** 電池のもつ秒 / 充電の速さ / 充電台 / アームが拾う */ botT: 24, chgV: 0.38, docks: 0, pick: 0,
  /** 草刈り機: 刃の幅、速さ、力、荷台に積める数、走りながら種まき */ mow: 0, mowW: 1.8, mowV: 4, mowP: 30, cart: 0, mowSow: 0,
  /** ハンマー: 広さ、飛ばす距離 / ボマー: 広さ、持てる数 */ ham: 0, hamR: 1.35, hamT: 2, bombR: 1.9, bombN: 3,
  /** 雇った農夫 */ farm: 0,
  /** ホース: 一度にぬれる半径、水の勢い / ぬれている秒 / ぬれた土で育つ時間が何倍になるか */ hose: 0, hoseW: 0.42, hoseV: 6.5, wetT: 60, wetK: 0.6, /** じょうろ1ぱいで出せる秒 */ can: 8,
  /** スプリンクラー: 数、届く半径 */ sprs: 0, sprR: 4.2,
  /** コンポスター: 数、1秒に何個くさるか、作物1つから何株分とれるか / 堆肥: 何回の収穫までもつか、2個とれる確率、自動の種まきでも使う */ bins: 0, binV: 0.6, binX: 2, richN: 3, richD: 0.25, richA: 0,
  /** 選別機: 数、通った作物の売り値、しなびた作物もふつうの値段になる */ sorts: 0, sortP: 0.3, sortF: 0,
  /** 巨大作物が朝に見つかる確率と、値うち */ giant: 0, giantX: 1,
  /** 温室: 建っているか、1日にかけ合わせられる組、1組からできる子、鉢、朝に見つかる変わり株、顕微鏡で一度に見える数 / 苗を持って次の農場へ行ける */ lab: 0, labJ: 1, labK: 6, labP: 6, labW: 3, labS: 1, labX: 0,
  price: 1, bulk: 0, variety: 0, early: 0, later: 0, fame: 0,
  /** 鮮度のもち: 抜いたあと、植わっているあいだ、入れ物の中、コンベアの上 / とれたての上乗せ */ keep: 1, keepG: 1, keepB: 1, keepL: 2, fresh: 0,
  day: 180, over: 0, market: 0, pep: 0, dew: 0,
  /** スタミナ: 大きさ、1秒の回復、減り方 */ sta: 100, staR: 18, staU: 1,
};
export type StatId = keyof typeof BASE;
export type Raw = Record<StatId, number>;
const pct = (v: number) => `${Math.round(v * 100)}%`, x1 = (v: number) => (Math.round(v * 100) / 100).toString();
/** 説明の札に出す「いま → 買ったあと」。ここにない能力は、文だけで説明する */
export const SHOW: Partial<Record<StatId, [string, (v: number) => string]>> = {
  sta: [tr('スタミナ'), (v) => pct(v / BASE.sta)], staR: [tr('スタミナの回復'), (v) => pct(v / BASE.staR)], staU: [tr('スタミナの減り'), pct],
  pull: [tr('引く力'), x1], tugT: [tr('引く間かく'), (v) => tr`${x1(v)}秒`], speed: [tr('歩く速さ'), (v) => pct(v / BASE.speed)], reach: [tr('箱に集まる広さ'), (v) => v.toFixed(1) + 'm'],
  hands: [tr('一度に運べる数'), (v) => tr`${v}個`], bag: [tr('木箱に入る数'), (v) => tr`${fmt(v)}個`], crates: [tr('木箱'), (v) => tr`${v}つ`], thr: [tr('放りこめる距離'), (v) => x1(v) + 'm'],
  mouth: [tr('穴の大きさ'), pct], suck: [tr('吸いこむ広さ'), (v) => x1(v) + 'm'], combo: [tr('つづけて入れたときの売り値'), (v) => '+' + pct(v)], beltP: [tr('コンベアで届いた作物'), (v) => '+' + pct(v)], belts: [tr('コンベア'), (v) => tr`${v}本`], beltV: [tr('コンベアの速さ'), (v) => pct(v / BASE.beltV)], hop: [tr('コンベアへ飛ぶ距離'), (v) => x1(v) + 'm'],
  forkW: [tr('ひと振りの幅'), (v) => v.toFixed(1) + 'm'], forkD: [tr('ひと振りの奥行き'), (v) => v.toFixed(1) + 'm'], forkT: [tr('振る速さ'), (v) => tr`${(1 / v).toFixed(1)}回/秒`],
  vacL: [tr('届く長さ'), (v) => v.toFixed(1) + 'm'], vacP: [tr('吸う力'), x1], vacN: [tr('一度に吸える数'), (v) => tr`${fmt(v)}株`], vacA: [tr('吸い口の広さ'), (v) => tr`${Math.round((v * 360) / Math.PI)}度`], blow: [tr('吹き出す速さ'), pct],
  field: [tr('畑'), (v) => tr`${fmt(FIELD[v] ** 2)}株`], auto: [tr('自動の種まき'), (v) => tr`毎秒${v}株`], sow: [tr('まく幅'), (v) => (v * 2).toFixed(1) + 'm'], grow: [tr('育つ時間'), pct], dryK: [tr('水なしで育つ時間'), (v) => '×' + x1(v)], dbl: [tr('2個とれる確率'), pct], replant: [tr('すぐ植わる確率'), pct],
  bots: [tr('ルンバ'), (v) => tr`${v}台`], botV: [tr('ルンバの速さ'), (v) => pct(v / BASE.botV)], botP: [tr('ルンバの引く力'), (v) => pct(v / BASE.botP)], botSow: [tr('ルンバがまく確率'), pct], cage: [tr('かごに入る数'), (v) => tr`${fmt(v)}個`], arms: [tr('アーム'), (v) => tr`${v}台`], armV: [tr('アームの速さ'), (v) => pct(v / BASE.armV)],
  botT: [tr('電池'), (v) => tr`${v}秒`], chgV: [tr('充電の速さ'), (v) => pct(v / BASE.chgV)], docks: [tr('充電台'), (v) => tr`${v}台`],
  mowW: [tr('刃の幅'), (v) => v.toFixed(1) + 'm'], mowV: [tr('草刈り機の速さ'), (v) => pct(v / BASE.mowV)], mowP: [tr('抜く力'), x1], cart: [tr('荷台に積める数'), (v) => tr`${fmt(v)}個`],
  hamR: [tr('たたく広さ'), (v) => (v * 2).toFixed(1) + 'm'], hamT: [tr('飛ばす距離'), (v) => x1(v) + 'm'], bombR: [tr('爆発の広さ'), (v) => (v * 2).toFixed(1) + 'm'], bombN: [tr('持てる数'), (v) => tr`${v}個`], farm: [tr('農夫'), (v) => tr`${v}人`],
  giant: [tr('朝に見つかる確率'), pct], giantX: [tr('巨大作物の値うち'), (v) => '×' + x1(v)],
  labJ: [tr('1日にかけ合わせる組'), (v) => tr`${v}組`], labK: [tr('1組からできる子'), (v) => tr`${v}株`], labP: [tr('鉢'), (v) => tr`${v}つ`], labW: [tr('朝の変わり株'), (v) => tr`${v}株`], labS: [tr('一度にのぞける葉'), (v) => tr`${v}枚`],
  hoseW: [tr('ぬれる広さ'), (v) => (v * 2).toFixed(1) + 'm'], hoseV: [tr('水の勢い'), (v) => pct(v / BASE.hoseV)], wetT: [tr('ぬれている時間'), (v) => tr`${v}秒`], wetK: [tr('ぬれた土で育つ時間'), pct],
  sprs: [tr('スプリンクラー'), (v) => tr`${v}台`], sprR: [tr('水の届く広さ'), (v) => (v * 2).toFixed(1) + 'm'], bins: [tr('コンポスター'), (v) => tr`${v}つ`], binV: [tr('堆肥になる早さ'), (v) => pct(v / BASE.binV)], binX: [tr('作物1つからとれる堆肥'), (v) => tr`${v}株分`], richN: [tr('堆肥のもち'), (v) => tr`収穫${v}回`], richD: [tr('堆肥で2個とれる確率'), pct],
  sorts: [tr('選別機'), (v) => tr`${v}台`], sortP: [tr('選別した作物の売り値'), (v) => '+' + pct(v)],
  chain: [tr('つられて抜ける確率'), pct], gold: [tr('金の作物が出る確率'), (v) => x1(v * 100) + '%'], goldX: [tr('金の作物の値うち'), (v) => tr`${GOLD * v}個ぶん`],
  keep: [tr('抜いたあとのもち'), pct], keepG: [tr('畑でのもち'), pct], keepB: [tr('入れ物の中でのもち'), pct], keepL: [tr('コンベアの上でのもち'), pct], fresh: [tr('とれたての売り値'), (v) => '+' + pct(FRESH[0] - 1 + v)],
  price: [tr('売り値'), (v) => '×' + x1(v)], bulk: [tr('満タンの箱のおまけ'), (v) => '+' + pct(v)], variety: [tr('1種類につき'), (v) => '+' + pct(v)], early: [tr('朝30秒の売り値'), (v) => '+' + pct(v)],
  later: [tr('翌朝の後払い'), (v) => pct(v)], fame: [tr('畑の大きさ1段につき'), (v) => '+' + pct(v)], day: [tr('1日の長さ'), (v) => tr`${v}秒`], over: [tr('夕方の長さ'), (v) => tr`${v}秒`], market: [tr('日暮れ後の売り値'), (v) => '+' + pct(v)],
  p0: [tr('にんじん'), (v) => '×' + v], p1: [tr('こむぎ'), (v) => '×' + v], p2: [tr('たまねぎ'), (v) => '×' + v], p3: [tr('じゃがいも'), (v) => '×' + v], p4: [tr('トマト'), (v) => '×' + v], p5: [tr('とうもろこし'), (v) => '×' + v], p6: [tr('かぼちゃ'), (v) => '×' + v],
};

/** 枝。R 右下: 手と道具 / G 右上: 畑と作物 / Y 左上: 商売と時間 / B 左下: 穴とコンベア */
export type Branch = 'R' | 'G' | 'Y' | 'B';
/** x, y: ます目の位置(中心が0,0、右と下が正) / big: 新しい物が使えるようになる節目 / fx: '+足す' か 'x掛ける' */
export type Node = { id: string; b: Branch; x: number; y: number; name: string; desc: string; icon: string; need: string[]; fx: Partial<Record<StatId, string>>; cost: number; big: boolean; /** 農場を売ったポイントで買う強化 */ pt?: boolean; /** 新しい農場に、はじめから付いてくるアップグレード */ start?: string };
type Row = [id: string, x: number, y: number, name: string, desc: string, icon: string, need: string, fx: Node['fx'], cost: number, big?: 1];
const T: Record<Branch, Row[]> = {
  R: [
    ['o', 0, 0, '腕まくり', 'さあ、はじめよう。引っこ抜く力が少しつく。', 'fist', '', { pull: '+0.4' }, 3],
    ['h1', 1, 1, '軍手', 'しっかり握れて、少ない回数で抜ける。', 'gloves', 'o', { pull: 'x1.5' }, 6],
    ['h2', 2, 0, '長押し', '押しっぱなしで抜く。', 'hand', 'h1', { hold: '+1' }, 19],
    ['h3', 2, 1, '踏んばり', '足を開いて腰を落とす。', 'biceps', 'h1', { pull: 'x1.5' }, 34],
    ['h4', 3, 1, 'てこの原理', '力の入れどころがわかってきた。', 'lever', 'h3', { pull: 'x1.7' }, 330],
    ['h5', 4, 1, '手ばやさ', '休まずに次を引く。', 'slash', 'h4', { tugT: 'x0.7' }, 2600],
    ['h6', 5, 1, '両手で抜く', 'となりの1株もいっしょに引ける。', 'swap', 'h5', { handN: '+1' }, 310000],
    ['x6', 6, 1, 'いもづる式', '手で抜くと、まわりの株がつられて抜けることがある。', 'vine', 'h6', { chain: '+0.25' }, 3900000],
    ['h7', 7, 1, '怪力', 'さらに2株、いっしょに引ける。', 'crown', 'x6', { pull: 'x3', handN: '+2' }, 8000000, 1],
    ['sa1', 0, -1, 'おにぎり', 'スタミナがふえる。', 'onigiri', 'o', { sta: 'x1.25' }, 23],
    ['sa2', -5, 0, '水筒', 'スタミナが早くもどる。', 'bottle', 'r3', { staR: 'x1.4' }, 3700],
    ['sa3', 4, 3, '深呼吸', 'スタミナが早くもどる。', 'lungs', 't6', { staR: 'x1.3' }, 390],
    ['sa4', 0, -4, '力の抜きどころ', 'スタミナが減りにくくなる。', 'calm', 's16', { staU: 'x0.75' }, 34000],
    ['sa5', 0, -5, '体づくり', 'スタミナがもっとふえる。', 'lift', 'sa4', { sta: 'x1.6' }, 850000],
    ['sa6', 0, -6, '鉄の心臓', 'スタミナがほとんど減らない。', 'heart', 'sa5', { staU: 'x0.35' }, 19000000, 1],
    ['w1', 0, 1, '長ぐつ', 'ぬかるみでも平気。', 'boots', 'h1', { speed: 'x1.15' }, 8],
    ['w2', 0, 2, '拾いじょうず', '近くに落ちた作物が、木箱に集まってくる。', 'magnet', 'w1', { reach: '+1.2' }, 480, 1],
    ['w3', 0, 3, '走りこみ', '毎朝の日課。', 'run', 'w2', { speed: 'x1.2' }, 3100],
    ['w4', 1, 2, '引きよせる手', 'もっと遠くから、木箱に集まってくる。', 'star', 'w3', { reach: '+3.1', speed: 'x1.15' }, 340000],
    ['t1', 2, 2, '熊手フォーク', 'まとめて掘る。', 'fork', 'h1', { fork: '+1' }, 400, 1],
    ['t2', 3, 2, '幅広の歯', 'ひと振りで、となりの列まで届く。', 'rake', 't1', { forkW: '+0.4' }, 140],
    ['t4', 4, 2, '五本歯', '歯を2本足した。', 'trident', 't2', { forkW: '+0.5' }, 560],
    ['t7', 5, 2, '鉄の歯', '固い土でも曲がらない。', 'plow', 't4', { forkW: '+0.7' }, 1900],
    ['t9', 6, 2, '巨大フォーク', 'もう農具には見えない。', 'giant', 't7', { forkW: '+1.1', forkD: '+0.5' }, 23000],
    ['t3', 2, 3, '軽い柄', '振る速さが上がる。', 'slash2', 't1', { forkT: 'x0.8' }, 96],
    ['t5', 2, 4, '油をさす', '動きがなめらかになる。', 'oil', 't3', { forkT: 'x0.8' }, 1100],
    ['t8', 2, 5, '振りぬき', '勢いのまま次のひと振りへ。', 'blades', 't5', { forkT: 'x0.8' }, 2500],
    ['t10', 2, 6, '二段がえし', '奥もつづけて掘る。', 'cycle', 't8', { twice: '+1' }, 1300000, 1],
    ['t6', 3, 3, '長い歯', '奥の株まで掘り起こせる。', 'spade', 't1', { forkD: '+0.5' }, 350],
    ['x1', 5, 3, '腰で振る', 'からだの使い方が、道具にも効いてくる。', 'rings', 't7', { forkT: 'x0.75', forkW: '+0.5' }, 21000],
    ['x2', 6, 3, '掘ってまく', 'フォークや掃除機で抜いた土に、その場で種が植わることがある。', 'spiral', 't7', { replant: '+0.4' }, 81000],
    ['rb1', 1, 3, 'ルンバ', '畑を走りまわって、抜いていく。電池がへると、充電台へ帰る。店で買い足せる。', 'robot', 't1', { bots: '+1', docks: '+1' }, 4000, 1],
    ['ra1', 1, 6, 'かごとアーム', 'ルンバがかごに集めて、アームがコンベアへあける。アームは店で買い足せる。', 'arm', 'bt0', { cage: '+16', arms: '+1' }, 55000, 1],
    ['bv0', 1, 4, 'ルンバに油さし', '走るのも抜くのも、少しましになる。', 'gears', 'rb1', { botV: 'x1.6', botP: 'x2.2' }, 610],
    ['bt0', 1, 5, '電池の手入れ', '長くもって、早くたまる。', 'battery', 'bv0', { botT: 'x2', chgV: 'x2' }, 690],
    ['bc0', 0, 6, '太いコード', '充電が早くなる。', 'charge', 'bt0', { chgV: 'x1.5' }, 1400],
    ['rm1', 1, 7, 'ルンバのモーター', '', 'gears', 'ra1', { botV: 'x1.6', botP: 'x3' }, 4100],
    ['rs', 0, 7, 'ルンバの種まき', '抜いた土に、その場で種をまくことがある。', 'seedbag', 'rm1', { botSow: '+0.35' }, 23000, 1],
    ['ra2', 0, 8, 'アームに油さし', '', 'arm', 'rs', { armV: 'x1.8' }, 26000],
    ['rc', 0, 9, '大きなかご', '', 'basket', 'rm2', { cage: 'x6' }, 100000],
    ['rm2', 1, 8, 'ルンバのモーター 2', '', 'gears', 'rm1', { botV: 'x1.5', botP: 'x3.5', armV: 'x1.55', botSow: '+0.65' }, 80000],
    ['fm1', 1, 10, '農夫をやとう', '朝、小屋の前に来る。日当を決めると、その分だけ働く。', 'farmer', 'rm3', { farm: '+1' }, 25000000, 1],
    ['fm2', 1, 11, '農夫 2人目', '', 'farmer', 'fm1', { farm: '+1' }, 13000000],
    ['fm3', 2, 11, '農夫 3人目', '', 'farmer', 'fm2', { farm: '+1' }, 1200000000],
    ['rm3', 1, 9, 'ルンバのモーター 3', '', 'gears', 'rm2', { botV: 'x1.4', botP: 'x3.2', armV: 'x1.6' }, 1000000],
    ['ra3', 0, 10, '拾うアーム', '近くに落ちた作物も、アームがコンベアへのせる。', 'claw', 'rc', { pick: '+1' }, 310000, 1],
    ['bt1', 2, 8, '大きな電池', 'ルンバが長く走れる。', 'battery', 'rm2', { botT: 'x2' }, 90000],
    ['bt2', 3, 8, '急速充電', '', 'plasma', 'bt1', { chgV: 'x2.6' }, 980000],
    ['bt3', 4, 8, '夢の電池', '', 'battery2', 'bt2', { botT: 'x3' }, 3100000],
    ['hm1', 3, 6, 'でかいハンマー', 'ためて、たたく。まわりの作物が前へ飛ぶ。', 'hammer2', 't8', { ham: '+1' }, 4800, 1],
    ['hm2', 3, 7, '重いハンマー', '', 'hammer2', 'hm1', { hamR: '+0.75' }, 38000],
    ['hm3', 4, 7, '打ちだし', '落ちている作物も、まとめて遠くへ飛ばす。', 'spear', 'hm2', { hamT: '+4' }, 110000],
    ['hm4', 5, 7, '地ひびき', '', 'quake', 'hm3', { hamR: '+1.4', hamT: '+2' }, 1200000],
    ['mw1', 7, 2, '乗れる草刈り機', '乗って走ると、前の刃が抜いていく。', 'tractor', 't9', { mow: '+1' }, 480000, 1],
    ['mw2', 8, 2, '荷台', '抜いた作物を積む。左クリックで、どこへでもあける。', 'cart', 'mw1', { cart: '+400' }, 47000, 1],
    ['mw3', 7, 3, '広い刃', '', 'blades', 'mw1', { mowW: '+0.9' }, 47000],
    ['mw4', 7, 4, '草刈り機のエンジン', '', 'engine', 'mw3', { mowV: 'x1.5', mowP: 'x3' }, 1300000],
    ['mw5', 8, 3, '大きな荷台', '', 'handtruck', 'mw2', { cart: 'x5' }, 4800000],
    ['mw6', 7, 5, 'もっと広い刃', '', 'blades', 'mw4', { mowW: '+1.4', mowP: 'x2.5' }, 25000000],
    ['mw7', 8, 4, '走りながら種まき', '通ったあとに、種が植わる。', 'seedbag', 'mw4', { mowSow: '+1' }, 50000000, 1],
    ['mw8', 7, 6, '畑いっぱいの刃', '', 'blades', 'mw6', { mowW: '+2.4', mowP: 'x2' }, 1500000000],
    ['mw9', 8, 5, '山もりの荷台', '', 'handtruck', 'mw7', { cart: 'x10' }, 3000000000],
    ['mw10', 8, 6, '草刈り機のエンジン 2', '', 'engine', 'mw9', { mowV: 'x1.7', mowP: 'x2' }, 10000000000],
    ['mw11', 7, 7, 'コンバイン', '広い畑を、一気に刈りとる。', 'tractor', 'mw8', { mowW: '+5', mowP: 'x2.5', cart: 'x5' }, 50000000000, 1],
    ['v1', 4, 4, '掃除機', '左クリックを押しているあいだ吸って、離すと吹き出す。', 'vacuum', 't6', { vac: '+1' }, 8000, 1],
    ['v7', 3, 5, '吹き出し口', '穴やコンベアへ、いきおいよく吹き出す。', 'watergun', 'v1', { blow: 'x4' }, 2400],
    ['v2', 5, 4, '長いホース', '遠くから吸える。', 'beam', 'v1', { vacL: '+1.4', vacN: '+1' }, 11000],
    ['v4', 6, 4, '広い吸い口', '横まで吸える。', 'cone', 'v2', { vacL: '+1.2', vacA: '+0.39', vacN: '+16' }, 1000000],
    ['v3', 4, 5, '強い吸いこみ', '重い作物もすぐ抜ける。', 'wind', 'v1', { vacP: 'x1.8', vacN: '+3' }, 910],
    ['v8', 5, 5, '二重ファン', '羽根をもう1枚。', 'spiral', 'v3', { vacP: 'x2', vacN: '+6' }, 830000],
    ['v5', 4, 6, '大きなモーター', '音もすごい。', 'gears', 'v8', { vacP: 'x2.2', vacN: '+22' }, 4400000],
    ['v6', 6, 6, '竜巻', 'まわりを全部吸う。', 'tornado', 'v4 v5', { storm: '+1', vacL: '+0.8', vacN: '+350' }, 5800000, 1],
  ],
  G: [
    ['f1', 1, -1, '種のばらまき', '右クリックで、一度に広くまける。', 'seed', 'o', { sow: '+0.5' }, 6],
    ['a1', 3, 0, '自動の種まき', 'あいた土に、選んだ種がひとりでに植わる。', 'sprout', 'h2', { auto: '+5' }, 20000, 1],
    ['a2', 4, 0, '種まきの列', '一列ずつ、せっせと植わっていく。', 'dig', 'a1', { auto: '+12' }, 5100],
    ['a3', 5, 0, '種まき隊', '数でおす。', 'farmer', 'a2', { auto: '+36' }, 90000],
    ['a4', 6, 0, '種の雨', 'あいたそばから植わる。', 'whirl', 'a3', { auto: '+212' }, 950000],
    ['a5', 7, 0, '小人の夜なべ', '夜に全部植わる。', 'dwarf', 'a4', { night: '+1' }, 7200000, 1],
    ['c1', 2, -2, 'こむぎの種', seedText(1), 'wheat2', 'f1', { c1: '+1' }, 67, 1],
    ['c2', 3, -3, 'たまねぎの種', seedText(2), 'onion', 'c1', { c2: '+1' }, 240, 1],
    ['c3', 4, -4, 'じゃがいもの種', seedText(3), 'potato', 'c2', { c3: '+1' }, 1900, 1],
    ['c4', 5, -5, 'トマトの種', seedText(4), 'tomato', 'c3', { c4: '+1' }, 29000, 1],
    ['c5', 6, -6, 'とうもろこしの種', seedText(5), 'corn', 'c4', { c5: '+1' }, 1500000, 1],
    ['c6', 7, -7, 'かぼちゃの種', seedText(6), 'pumpkin', 'c5', { c6: '+1' }, 4700000, 1],
    ['p0', 3, -2, '甘いにんじん', 'にんじんが高く売れる。', 'carrot', 'c1', { p0: 'x1.5' }, 150],
    ['p1', 2, -3, '焼きたてのパン', 'こむぎが高く売れる。', 'bread', 'c1', { p1: 'x2' }, 390],
    ['p2', 4, -3, 'あめ色のたまねぎ', 'たまねぎが高く売れる。', 'pot', 'c2', { p2: 'x2.5' }, 7600],
    ['p3', 5, -4, 'ほくほくのいも', 'じゃがいもが高く売れる。', 'fries', 'c3', { p3: 'x3' }, 31000],
    ['p4', 6, -5, '完熟トマト', 'トマトが高く売れる。', 'ketchup', 'c4', { p4: 'x3' }, 190000],
    ['p5', 7, -6, '朝もぎとうもろこし', 'とうもろこしが高く売れる。', 'popcorn', 'c5', { p5: 'x3' }, 1700000],
    ['p6', 8, -7, 'おばけかぼちゃ', 'かぼちゃが高く売れる。', 'ghost', 'c6', { p6: 'x3' }, 28000000],
    ['gi1', 2, -4, '巨大作物', '朝、とても大きな作物が見つかることがある。何度も引いて抜き、穴まで運ぶ。', 'giantcrop', 'c2', { giant: '+0.01' }, 17000, 1],
    ['gi2', 2, -6, 'もっと巨大に', '', 'giantcrop', 'x5', { giant: '+0.02', giantX: 'x1.5' }, 3800000],
    ['gi3', 2, -7, '月夜のこやし', '', 'moon', 'gi2', { giant: '+0.04' }, 28000000],
    ['gi4', 2, -8, '伝説の種', '', 'giantcrop', 'gi3', { giant: '+0.08', giantX: 'x2' }, 1500000000],
    ['gh1', 7, -8, '温室', '次の朝、小屋の横に建つ。畑で花の咲いた株を手で抜いて鉢に植え、かけ合わせて新しい品種を作る。', 'greenhouse', 'c6', { lab: '+1' }, 120000000, 1],
    ['gh2', 8, -8, '太い筆', '', 'brush', 'gh1', { labJ: '+1' }, 33000000],
    ['gh3', 9, -8, 'ミツバチの箱', '', 'bee', 'gh2', { labJ: '+1', labK: '+2' }, 2000000000],
    ['gh4', 7, -9, '鉢をふやす', '', 'potplant', 'gh1', { labP: '+6' }, 37000000],
    ['gh5', 6, -8, '変わり者の土', '', 'dna', 'gh1', { labW: '+3' }, 40000000],
    ['gh6', 8, -9, 'よく見える顕微鏡', '', 'microscope', 'gh1', { labS: '+5' }, 44000000],
    ['ho1', 2, -1, 'ホース', '井戸とつながる。くみに行かずに、水をまける。', 'tap', 'f1', { hose: '+1' }, 370, 1],
    ['ho2', 3, -1, 'シャワーの口', '水が広がって、遠くまで届く。', 'shower', 'ho1', { hoseW: '+0.45', hoseV: 'x1.3' }, 1300],
    ['ho3', 4, -1, '水もちのいい土', '土がなかなか乾かない。', 'tank', 'ho2', { wetT: 'x2' }, 1500],
    ['sp1', 5, -1, 'スプリンクラー', '回りながら、まわりの土をぬらす。3台届く。店で買い足せる。', 'sprinkle', 'ho3', { sprs: '+3' }, 4000000, 1],
    ['sp2', 6, -1, '強い水圧', '水が遠くまで飛ぶ。', 'splash2', 'sp1', { sprR: 'x1.6', hoseV: 'x1.2' }, 270000],
    ['sp3', 7, -1, 'もっと強い水圧', '水がもっと遠くまで飛ぶ。', 'downpour', 'sp2', { sprR: 'x1.7', hoseW: '+0.6' }, 1100000],
    ['sp4', 8, -1, '養分入りの水', 'ぬれた土で、もっと早く育つ。', 'flask', 'sp3', { wetK: 'x0.65' }, 16000000],
    ['co1', 1, -2, 'コンポスター', '傷んだ作物を入れると、堆肥になる。まいた土では早く育ち、2個とれやすい。店で買い足せる。', 'recycle', 'f1', { bins: '+1' }, 2100, 1],
    ['co2', 1, -3, 'ミミズ', '早く堆肥になる。', 'worm', 'co1', { binV: 'x5' }, 89000],
    ['co3', 1, -4, 'よく熟れた堆肥', '少ない作物から、たくさんとれる。', 'fert', 'co2', { binX: '+2' }, 370000],
    ['co4', 1, -5, '長くきく堆肥', '', 'leaves', 'co3', { richN: '+4', richD: '+0.15' }, 990000],
    ['co5', 1, -6, '堆肥まき', '自動の種まきが、堆肥もいっしょにまく。', 'seedbag', 'co4', { richA: '+1', binV: 'x8' }, 7000000, 1],
    ['w5', 1, 0, '敷きわら', '植わっている作物が傷みにくくなる。', 'hills', 'o', { keepG: 'x1.3' }, 87],
    ['w6', 6, -3, '朝ぎり', '植わっている作物が、もっと傷みにくくなる。', 'rain', 'bm3', { keepG: 'x1.6' }, 760000],
    ['bm2', 4, -2, '火薬を足す', '店のボマーが強くなる。', 'bomb', 'p0', { bombR: '+0.9' }, 99000, 1],
    ['bm3', 5, -3, 'ふくろいっぱい', 'ボマーを、もっと持てる。', 'pack2', 'bm2', { bombN: '+6' }, 500000],
    ['bm4', 5, -2, '大爆発', '店のボマーが、もっと強くなる。', 'boom', 'bm2', { bombR: '+1.6' }, 1600000, 1],
    ['g1', 3, -4, '金の作物', 'まれに金の作物が混じる。穴に入れると大金になる。', 'sparkles', 'c2', { gold: '+0.01' }, 89000, 1],
    ['g2', 3, -5, '金の種', '金の作物が出やすくなる。', 'apple', 'g1', { gold: '+0.015' }, 680000],
    ['g3', 3, -6, '純金', '金の作物の値うちが上がる。', 'goldstack', 'g2', { goldX: 'x2' }, 860000],
    ['x5', 2, -5, '朝日の金', '朝の1分、金が4倍。', 'grail', 'g1', { dawn: '+1', gold: '+0.005' }, 340000],
  ],
  Y: [
    ['s1', -1, -1, '元気なあいさつ', 'いい声だと、よく売れる。', 'talk', 'o', { price: 'x1.1' }, 4],
    ['s4', -1, -2, '手書きの値札', '丸い字がかわいいと評判。', 'tag', 's1', { price: 'x1.15' }, 1000],
    ['s7', -1, -3, '産地の名札', 'この畑の作物だとわかるようにした。', 'laurels', 's4', { price: 'x1.2' }, 2100],
    ['s15', 0, -2, '朝どれの札', 'とれたてが、もっと高く売れる。', 'leaves', 's4', { fresh: '+0.15' }, 1400],
    ['s16', 0, -3, '朝どれの行列', 'とれたてが、もっともっと高く売れる。', 'star', 's15', { fresh: '+0.35' }, 19000],
    ['s10', -1, -4, '町の人気もの', '行列ができるようになった。', 'trophy', 's7', { price: 'x1.3' }, 210000],
    ['s12', -1, -5, '王さまの注文', 'お城から毎週使いが来る。', 'chalice', 's10', { price: 'x1.5' }, 3100000],
    ['s14', -1, -6, '世界のごちそう', '船に乗って、海の向こうへ。', 'world', 's12 s13', { price: 'x2' }, 1000000000, 1],
    ['s5', -2, -3, '品ぞろえ', 'その日に売った作物の種類が多いほど、高く売れる。', 'drop', 's4', { variety: '+0.06' }, 4600],
    ['s11', -2, -4, 'なんでもそろう店', '種類の多さが、もっと効く。', 'shop', 's5', { variety: '+0.1' }, 380000],
    ['s13', -2, -5, '後払いの注文', 'その日の売り上げの一部が、翌朝もう一度届く。', 'mail', 's11', { later: '+0.15' }, 5900000, 1],
    ['x3', -3, -4, '広い畑の評判', '畑が大きいほど、高く売れる。', 'twirl', 's5', { fame: '+0.1' }, 240000],
    ['s3', -2, -2, '満タンのおまけ', '木箱をいっぱいにして穴へ落とすと、その場でおまけがつく。', 'chest', 's1', { bulk: '+0.2' }, 78],
    ['s8', -3, -3, '箱ごとどうぞ', '満タンのおまけが大きくなる。', 'crate2', 's3', { bulk: '+0.3' }, 97000],
    ['d1', -2, -1, '早起き', '日が暮れるまでの時間が長くなる。', 'alarm', 's1', { day: '+10' }, 7],
    ['d2', -3, -1, 'もうすこしだけ', '時間がさらに長くなる。', 'glass', 'd1', { day: '+15' }, 70],
    ['d3', -4, -1, '長い午後', '時間がさらに長くなる。', 'cloud', 'd2', { day: '+15' }, 1100],
    ['d4', -5, -1, '夏の日ざし', '時間がさらに長くなる。', 'sun', 'd3', { day: '+20' }, 5600],
    ['d5', -6, -1, 'のんびりした太陽', '時間がさらに長くなる。', 'rays', 'd4', { day: '+25' }, 610000],
    ['d6', -7, -1, '白夜', 'なかなか日が沈まない。', 'sunrise', 'd5', { day: '+35' }, 6500000, 1],
    ['o1', -3, -2, '夕やけ残業', '日が沈むまで、夕方も働ける。', 'sunset', 'd1', { over: '+20' }, 590, 1],
    ['o2', -4, -2, '長い夕やけ', '夕方が長くなる。', 'cloud', 'o1', { over: '+20' }, 2800],
    ['o3', -5, -2, '夕市', '夕方に売ると、高く売れる。', 'lantern', 'o2', { market: '+0.25' }, 21000, 1],
    ['o4', -6, -2, '畑の街灯', '夕方がもっと長くなる。', 'lamp', 'o3', { over: '+40' }, 200000],
    ['x4', -6, -3, '夕市の行列', '夕方に売ると、もっと高く売れる。', 'fire', 'o3', { market: '+0.4' }, 220000],
    ['m1', -4, -3, '朝のコーヒー', '朝の1分、速さ1.4倍。', 'coffee', 'o1', { pep: '+1' }, 630],
    ['m2', -5, -4, '朝つゆ', '昼まで2倍早く育つ。', 'dew', 'm1', { dew: '+1' }, 6900],
    ['s9', -4, -4, '朝市', '朝の1分は、高く売れる。', 'mug', 'm1', { early: '+0.5' }, 3100],
  ],
  B: [
    ['b1', -1, 1, '両手で持つ', '近くに落ちている物も、いっしょにつかめる。', 'twohands', 'o', { hands: '+1' }, 4],
    ['b2', -1, 2, '腕いっぱい', 'かかえて運ぶ。', 'juggle', 'b1', { hands: '+2' }, 6],
    ['b3', -1, 3, '木箱', '持って作物の上を通ると、中に入る。箱ごと運ぶ。店で買い足せる。', 'crate', 'b2', { crate: '+1' }, 70, 1],
    ['b4', -1, 4, '深い木箱', '底を足した。', 'basket', 'b3', { bag: '+15' }, 25],
    ['b5', -1, 5, '継ぎ足した木箱', '横にも広げた。', 'box', 'b4', { bag: 'x2' }, 290],
    ['i1', -1, 0, 'ぬれ布', '抜いた作物が傷みにくくなる。', 'dew', 'o', { keep: 'x1.3' }, 24],
    ['i2', -2, 0, '冷たい水', '抜いた作物が、もっと傷みにくくなる。', 'splash', 'i1', { keep: 'x1.3' }, 160],
    ['i3', -5, 3, '冷えるコンベア', '流れているあいだ、ほとんど傷まない。', 'wind', 'u2', { keepL: 'x3' }, 10000],
    ['i4', -2, 7, '氷づめ', '木箱、荷台、掃除機、ルンバのかごの中で傷みにくくなる。', 'boxup', 'b7', { keepB: 'x3' }, 900000],
    ['b6', -1, 6, '手押し車の荷台', '重いけれど、まだつかめる。', 'handtruck', 'b5', { bag: 'x2.5' }, 1500],
    ['b7', -1, 7, '貨物箱', '港でゆずってもらった。', 'cargo', 'b6', { bag: 'x3' }, 420000],
    ['b8', -1, 8, '底なしの箱', 'どこにつながっているのかは、だれも知らない。', 'crane', 'b7', { bag: 'x4' }, 8900000, 1],
    ['k1', 0, 4, '帰ってくる箱', '空箱が畑へ戻る。', 'cycle2', 'b3', { home: '+1' }, 170],
    ['r1', -2, 1, '肩ならし', '少し離れたところから、穴やコンベアへ放りこめる。', 'throw', 'b1', { thr: '+1.6' }, 7],
    ['r2', -3, 0, '強い肩', 'もっと遠くから放りこめる。', 'spear', 'r1', { thr: '+3' }, 150],
    ['r3', -4, 0, '大遠投', '畑のふちからでも届く。', 'splash', 'r2', { thr: '+7' }, 1400],
    ['q1', -3, 1, '広い口', '穴が大きくなって、入れやすくなる。', 'hole', 'r1', { mouth: '+0.15' }, 22],
    ['q2', -4, 1, 'もっと広い口', '穴がさらに大きくなる。', 'funnel', 'q1', { mouth: '+0.15' }, 1200],
    ['q3', -5, 1, '吸いこむ穴', '近くに落ちた作物が、ひとりでに飛びこむ。', 'vortex', 'q2', { suck: '+1.2' }, 14000, 1],
    ['q4', -6, 1, '大きなうず', '吸いこむ広さがひろがる。', 'tornado', 'q3', { suck: '+5.3' }, 170000],
    ['n1', -2, 2, 'コンベア', '朝、玄関に3本届く。畑から穴までつながる。店で買い足せる。', 'belt', 'b1', { belts: '+3' }, 1200, 1],
    ['n3', -3, 2, 'つづけて入れる', '間をあけずに穴へ入れるほど、だんだん高く売れる。', 'coins', 'n1', { combo: '+0.25' }, 1000, 1],
    ['n4', -4, 2, '調子に乗る', 'もっと高くなる。', 'echo', 'n3', { combo: '+0.35' }, 3400],
    ['n5', -5, 2, '止まらない', 'もっともっと高くなる。', 'overdrive', 'n4', { combo: '+0.7' }, 460000],
    ['y1', -6, 2, '夜通し運転', 'だめになる前に、残りを全部売る。', 'nightshift', 'n5', { line: '+1' }, 9900000, 1],
    ['z1', -2, 3, '水洗い', '土を落としてから入れる。', 'wash', 'n1', { price: 'x1.1' }, 170],
    ['z2', -2, 4, 'みがきブラシ', 'コンベアで流れるあいだに、つやが出る。コンベアで届いた作物が高く売れる。', 'cog', 'z1', { beltP: '+0.35' }, 1900, 1],
    ['z3', -2, 5, 'おすみつき', '流れてくる作物に、印を押す。', 'ribbon', 'z2', { beltP: '+0.45' }, 3400],
    ['z4', -2, 6, '贈りもの包み', '開けるのがもったいない。', 'present', 'z3', { beltP: '+0.9' }, 1100000],
    ['j1', -3, 4, 'ころころ', '抜けた作物が、近くのコンベアへ飛んでいく。', 'bounce', 'u1', { hop: '+0.9' }, 920, 1],
    ['j2', -3, 5, 'ぴょんぴょん', 'もっと遠くからコンベアへ飛ぶ。', 'spring', 'j1', { hop: '+2.1' }, 8800],
    ['j3', -3, 6, 'びゅんびゅん', 'もっともっと遠くからコンベアへ飛ぶ。', 'plasma', 'j2', { hop: '+4' }, 1100000],
    ['se1', -4, 5, '選別機', 'コンベアにかぶせる。傷んだ作物をはじき、残りは高く売れる。店で買い足せる。', 'loupe', 'j2', { sorts: '+1' }, 6000000, 1],
    ['se2', -4, 6, '特選のはんこ', '選別した作物が、もっと高く売れる。', 'stamp', 'se1', { sortP: '+0.35' }, 13000000],
    ['se3', -4, 7, '見きりの目', 'しなびた作物も、ふつうの値段で売れるようになる。', 'check', 'se2', { sortF: '+1' }, 25000000],
    ['se4', -4, 8, '最高級の証', '', 'diploma', 'se3', { sortP: '+0.85' }, 2000000000],
    ['u1', -3, 3, '速いコンベア', 'コンベアが早く流れる。', 'windslap', 'n1', { beltV: 'x1.9' }, 190],
    ['u2', -4, 3, 'もっと速いコンベア', 'コンベアがさらに早く流れる。乗って走るとおもしろい。', 'sprint', 'u1', { beltV: 'x2' }, 7800],
  ],
};
export const NODES: Node[] = (Object.keys(T) as Branch[]).flatMap((b) => T[b].map(([id, x, y, name, desc, icon, need, fx, cost, big]) => ({ id, b, x, y, name: tr(name), desc: tr(desc), icon, need: need ? need.split(' ') : [], fx, cost, big: !!big })));
/** 店で買う畑の強化。上から順に1段ずつ買う。names: いまの段の呼び名 */
export type Track = { id: 'land' | 'soil' | 'dung'; name: string; icon: string; names?: string[]; nodes: Node[] };
const track = (id: Track['id'], name: string, icon: string, l: [string, Node['fx'], number][], names?: string[]): Track => ({ id, name, icon, names, nodes: l.map(([k, fx, cost], i): Node => ({ id: k, b: 'G', x: 0, y: 0, name, desc: '', icon, need: i ? [l[i - 1][0]] : [], fx, cost, big: false })) });
export const TRACKS: Track[] = [
  track('land', tr('畑の広さ'), 'expand', [['f2', { field: '+1' }, 31], ['f4', { field: '+1' }, 190], ['f6', { field: '+1' }, 1100], ['f8', { field: '+1' }, 2500], ['f10', { field: '+1' }, 72000], ['f12', { field: '+1' }, 150000], ['f14', { field: '+1' }, 690000], ['f16', { field: '+1' }, 1100000000], ['f18', { field: '+1' }, 4000000000], ['f20', { field: '+1' }, 15000000000], ['f22', { field: '+1' }, 60000000000], ['f24', { field: '+1' }, 250000000000], ['f26', { field: '+1' }, 1000000000000], ['f28', { field: '+1' }, 4000000000000]]),
  track('soil', tr('土の質'), 'dig', [['f3', { grow: 'x0.6', dryK: 'x0.75', vary: 'x0.65' }, 110], ['f5', { grow: 'x0.58', dryK: 'x0.445', vary: 'x0.65' }, 500], ['f9', { grow: 'x0.56', dryK: 'x0.75', vary: 'x0.6' }, 6100], ['so4', { grow: 'x0.57', dryK: 'x0.8', vary: 'x0.6' }, 170000], ['so5', { grow: 'x0.5', dryK: 'x0.833', vary: 'x0.5' }, 14000000]], [tr('やせた土'), tr('ふつうの土'), tr('よく耕した土'), tr('黒い土'), tr('ふかふかの土'), tr('極上の土')]),
  track('dung', tr('肥料'), 'fert', [['f7', { dbl: '+0.08' }, 11000], ['du2', { dbl: '+0.1' }, 540000], ['f11', { dbl: '+0.14' }, 10000000]]),
];
/** 店で、いくつでも買い足せる道具。need: ツリーでこれを買うと並ぶ(1つめは、そのときついてくる) / stat: 数の能力 / cost: 店での1つめの値段 / up: 1つ買うたびに、値段が何倍になるか / max: 持てる数 */
export type WareId = 'belt' | 'arm' | 'dock' | 'bot' | 'crate' | 'spr' | 'bin' | 'sort';
export type Ware = { id: WareId; name: string; unit: string; need: string; stat: StatId; cost: number; up: number; max: number; /** 店の黒板のどの面に書くか */ side: 1 | 2 };
export const WARES: Ware[] = [
  { id: 'crate', name: tr('木箱'), unit: tr('つ'), need: 'b3', stat: 'crates', cost: 900, up: 1.4, max: 6, side: 1 },
  { id: 'belt', name: tr('コンベア'), unit: tr('本'), need: 'n1', stat: 'belts', cost: 600, up: 1.12, max: 99, side: 1 },
  { id: 'bin', name: tr('コンポスター'), unit: tr('つ'), need: 'co1', stat: 'bins', cost: 1200, up: 1.4, max: 8, side: 1 },
  { id: 'bot', name: tr('ルンバ'), unit: tr('台'), need: 'rb1', stat: 'bots', cost: 900, up: 8, max: 4, side: 2 },
  { id: 'dock', name: tr('充電台'), unit: tr('台'), need: 'rb1', stat: 'docks', cost: 2500, up: 2, max: 4, side: 2 },
  { id: 'arm', name: tr('アーム'), unit: tr('台'), need: 'ra1', stat: 'arms', cost: 9000, up: 1.35, max: 12, side: 2 },
  { id: 'spr', name: tr('スプリンクラー'), unit: tr('台'), need: 'sp1', stat: 'sprs', cost: 30000, up: 1.2, max: 24, side: 2 },
  { id: 'sort', name: tr('選別機'), unit: tr('台'), need: 'se1', stat: 'sorts', cost: 2500000, up: 1.3, max: 12, side: 2 },
];
export const WARE = Object.fromEntries(WARES.map((w) => [w.id, w])) as Record<WareId, Ware>;
export const noBuys = (): Record<WareId, number> => ({ belt: 0, arm: 0, dock: 0, bot: 0, crate: 0, spr: 0, bin: 0, sort: 0 });
/** 前の版で、ツリーで1つずつ買っていた分。記録を読むときに、店で買った数へ移す */
export const WAS: Record<string, [WareId, number]> = { n2: ['belt', 1], e1: ['belt', 1], e2: ['belt', 1], e3: ['belt', 2], e4: ['belt', 3], e5: ['belt', 4], e7: ['belt', 6], e6: ['belt', 2], l1: ['belt', 2], l2: ['belt', 3], l3: ['belt', 4], rb2: ['bot', 1], rb3: ['bot', 1], rb4: ['bot', 1], ra2: ['arm', 1], dk2: ['dock', 1], k2: ['crate', 1] };
/** ポイントの強化で、はじめから持っている分 */
export const GIFT: Record<string, [WareId, number]> = { '@s5': ['bot', 1] };
/** 堆肥をまいた土で、育つ時間が何倍になるか */
export const RICH = 0.7;
/** 夜のうちに、水をかけていない株が育つ秒(やせた土のとき。土がよくなると、どんどんのびる) / 1つめの農場の1日目に、はじめから熟れている株の数 */
export const NIGHT = 120, START = 36;
/** 店のボマー1個の値段。火薬を足すほど高い */
export const BOMB = [500, 2500, 20000];
/** 農夫の日当。上から順に、仕事が増えて、内容も変わる。job: 0 ひろう / 1 抜く / 2 まく / 3 とれたてを選ぶ、n: 1日にはこぶ数 */
export type Wage = { pay: number; n: number; job: number };
export const WAGES: Wage[] = ([[0, 0, -1], [30000, 80, 0], [50000, 130, 0], [80000, 200, 0], [150000, 400, 1], [220000, 600, 1], [300000, 800, 1], [500000, 1200, 2], [750000, 1700, 2], [1000000, 2200, 2], [1500000, 3000, 3], [2200000, 4000, 3], [3000000, 5000, 3]] as const).map(([pay, n, job]) => ({ pay, n, job }));
export const JOBS = [tr('落ちた作物をひろう'), tr('抜いて運ぶ'), tr('抜いたあとに種もまく'), tr('とれたてを選んで走る')];
export const FARM = TRACKS.flatMap((t) => t.nodes);
/** 大きな目標と、それを買ったあとに現れる物。目標を1つ買うまで、その先は見えない。はじめの行は、農場を始めたときからある物 */
export const STEPS: [goal: string, ids: string][] = [
  ['b3', 'o b1 s1 f1 h1 r1 b2 d1 w1'],
  ['t1', 'sa1 b4 h2 q1 i1 f2 h3 c1'],
  ['n1', 't3 f3 d2 s3 w5 t2 r2 p0 k1'],
  ['rb1', 'z1 u1 c2 i2 f4 ho1 b5 h4 t6 p1'],
  ['v1', 'bv0 bt0 w2 sa3 o1 f5 t4 m1 j1 n3'],
  ['a1', 'v3 s4 d3 f6 ho2 bc0 t5 q2 s15 z2 co1'],
  ['ra1', 'c3 ho3 r3 b6 t7 s7 v7 h5 f8 o2 s9 z3 t8 hm1 w3 n4 sa2'],
  ['mw1', 'rm1 s5 a2 d4 f9 m2 p2 q3 u2 j2 gi1 v2 i3 f7 o3 rs ra2 c4 s16 x1 t9'],
  ['sp1', 'mw2 p3 sa4 hm2 f10 rm2 co2 s8 mw3 g1 bm2 bt1 x2 a3 rc hm3 so4 p4 s10'],
  ['fm1', 'sp2 h6 w4 co3 f12 q4 ra3 o4 x4 x3 x5 s11 b7 n5 bm3 du2 d5 g2 w6 v8 i4 bt2 t10 sa5 a4 rm3 j3'],
  ['gh1', 'c5 co4 sp3 hm4 mw4 f14 p5 g3 bm4 v4 z4 se1 x6 v5 mw5 c6 bt3 v6 gi2 co5 h7 b8 y1'],
  ['s14', 's12 s13 d6 a5 f11 sa6 fm2 se2 so5 sp4 mw6 gi3 se3 p6 mw7 gh2 gh4 gh5 gh6'],
];
export const GOALS = STEPS.map((q) => q[0]);
/** 何番目の目標まで買うと現れるか。書いていない物は、最後の目標のあと */
const TIER = new Map(STEPS.flatMap(([goal, ids], i) => [goal, ...ids.split(' ')].map((id): [string, number] => [id, i])));
export const tier = (id: string) => TIER.get(id) ?? STEPS.length;
/** 最後のアップグレード。買うと農場を売れる */
export const LAST = 's14';
/** 借金。所持金がこの額に届いたら返せる */
export const DEBT = 1e15;
/** 1つの農場でかせいだ額から、売ったときのポイント */
export const pointsFor = (earned: number, bonus = false) => Math.floor(10 * (earned / 1e9) ** 0.3 * (bonus ? 1.5 : 1));
type PRow = [id: string, x: number, y: number, b: Branch, name: string, desc: string, icon: string, need: string, fx: Node['fx'], cost: number, start?: string];
/** ポイントで買う、農場を売っても消えない強化 */
const PT: PRow[] = [
  ['@p1', 0, 0, 'Y', '評判の味', '', 'talk', '', { price: 'x4' }, 3],
  ['@p2', 0, -1, 'Y', 'ひいきの店', '', 'shop', '@p1', { price: 'x6' }, 10],
  ['@p3', 1, -2, 'Y', '名産地', '', 'laurels', '@p2', { price: 'x8' }, 18],
  ['@p4', 2, -2, 'Y', '海を渡る味', '', 'world', '@p3', { price: 'x10' }, 40],
  ['@p5', 3, -2, 'Y', '王さまの食卓', '', 'chalice', '@p4', { price: 'x12' }, 90],
  ['@p6', 4, -2, 'Y', '伝説の農場', '', 'crown', '@p5', { price: 'x15' }, 180],
  ['@m1', -1, -2, 'Y', '目利き', '農場を売ってもらえるポイントが1.5倍。', 'star', '@p2', {}, 12],
  ['@s1', 1, 0, 'R', '木箱つき', '木箱を持って始まる。', 'crate', '@p1', {}, 2, 'b3'],
  ['@s2', 2, 0, 'R', 'フォークつき', '熊手フォークを持って始まる。', 'fork', '@s1', {}, 3, 't1'],
  ['@s3', 3, 0, 'R', 'ルンバつき', 'ルンバが1台、最初からいる。', 'robot', '@s2', {}, 8, 'rb1'],
  ['@s4', 4, 0, 'R', '掃除機つき', '掃除機を持って始まる。', 'vacuum', '@s3', {}, 15, 'v1'],
  ['@s5', 5, 0, 'R', 'アームつき', 'ルンバ2台と、かごとアームで始まる。', 'arm', '@s4', {}, 30, 'ra1'],
  ['@b1', 1, 1, 'B', 'コンベアつき', 'コンベア3本を持って始まる。', 'belt', '@s1', {}, 4, 'n1'],
  ['@g1', -1, 0, 'G', '広い農場', '畑を2回広げた広さで始まる。', 'expand', '@p1', {}, 4, 'f4'],
  ['@h1', -1, 1, 'G', '苗を1つ持って', '農場を売るとき、いちばんよい苗を1鉢だけ持っていく。温室が建つと、その鉢がある。', 'potplant', '@g1', { labX: '+1' }, 12],
  ['@g2', -2, 0, 'G', '日の長い土地', '', 'sun', '@g1', { day: '+30' }, 8],
  ['@g3', -3, 0, 'G', '双子の種', '', 'sprout', '@g2', { dbl: '+0.25' }, 15],
  ['@g4', -4, 0, 'G', '黄金の土', '', 'sparkles', '@g3', { gold: '+0.01' }, 30],
];
export const POINTS: Node[] = PT.map(([id, x, y, b, name, desc, icon, need, fx, cost, start]) => ({ id, b, x, y, name: tr(name), desc: tr(desc), icon, need: need ? need.split(' ') : [], fx, cost, big: id === '@p1' || id === '@p6', pt: true, start }));
export const NODE = new Map([...NODES, ...FARM, ...POINTS].map((n) => [n.id, n]));
/** そのアップグレードと、そこまでに要る物ぜんぶ */
export function chain(id: string, s = new Set<string>()) { if (!s.has(id)) { s.add(id); for (const q of NODE.get(id)!.need) chain(q, s); } return s; }

export function stats(own: Iterable<string>, extra?: string) {
  const add = { ...BASE } as Raw, mul: Partial<Raw> = {}, ids = new Set(own); if (extra) ids.add(extra);
  for (const id of ids) { const n = NODE.get(id); if (!n) continue; for (const [k, v] of Object.entries(n.fx) as [StatId, string][]) if (v[0] === 'x') mul[k] = (mul[k] ?? 1) * +v.slice(1); else add[k] += +v.slice(1); }
  for (const k of Object.keys(mul) as StatId[]) add[k] *= mul[k]!;
  add.bag = Math.round(add.bag); return { ...add, n: FIELD[add.field] };
}
export type Stats = ReturnType<typeof stats>;
/** 数は略さず、3けたごとに区切る */
export const fmt = (v: number) => Math.floor(v + 1e-6).toLocaleString('en-US');
export const usd = (v: number) => '$' + fmt(v);
