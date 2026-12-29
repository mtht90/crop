// スキルツリー。効果は computeStats の中にだけ書く

export interface Stats {
  power: number;
  radius: number;
  rate: number; // 1秒に何回切るか
  crit: number;
  critMult: number;
  twin: boolean;
  bladeLook: 0 | 1 | 2;
  value: number;
  combo: number; // コンボが最大のときの上乗せ
  gold: number;
  goldMult: number;
  seedChance: number;
  sunset: number;
  size: number;
  grow: number;
  day: number;
  density: number;
  rain: number; // 雨の間かく(0 なら降らない)
  pop: number;
  popRadius: number;
  popPower: number;
  bolt: number;
  boltChain: number;
  cats: number;
  dog: boolean;
  petPower: number;
  tornado: number;
  tractor: number; // 走る間かく(0 なら来ない)
  tractorPower: number;
}

export interface Node {
  id: string;
  name: string;
  desc: string;
  icon: string; // game-icons.net の「作者/名前」
  x: number;
  y: number;
  parent: string | null;
  max: number;
  cost: number;
  growth: number;
  seed?: boolean; // 金の種で買う
  show: (s: Stats) => string; // いまの値
}

const pct = (v: number) => Math.round(v * 100) + '%';
const mul = (v: number) => '×' + (v >= 100 ? Math.round(v) : +v.toFixed(2));
const sec = (v: number) => +v.toFixed(1) + '秒';

type Raw = [string, string, string, string, number, number, string | null, number, number, number, (s: Stats) => string, boolean?];
const RAW: Raw[] = [
  ['root', 'はじめの鎌', '1本の鎌から、すべてが始まる。', 'delapouite/sickle', 0, 0, null, 1, 0, 1, (s) => '切れ味 ' + +s.power.toFixed(1)],

  // 上:刃
  ['power1', 'とぎ石', '切れ味 +1', 'lorc/sword-smithing', 0, -1, 'root', 5, 41, 1.54, (s) => '切れ味 ' + +s.power.toFixed(1)],
  ['radius1', '長い柄', '刃の大きさ +10%', 'lorc/scythe', -1, -1, 'power1', 5, 44, 2.41, (s) => '大きさ ' + mul(s.radius / 0.8)],
  ['rate1', '手ばやさ', '切る速さ +15%', 'lorc/sprint', 1, -1, 'power1', 5, 35, 2.61, (s) => '1秒に ' + s.rate.toFixed(1) + '回'],
  ['power2', 'はがねの刃', '切れ味 +50%', 'lorc/spinning-sword', 0, -2, 'power1', 6, 670, 2.98, (s) => '切れ味 ' + +s.power.toFixed(1)],
  ['radius2', '大鎌', '刃の大きさ +10%', 'lorc/reaper-scythe', -1, -2, 'radius1', 4, 6100, 11.52, (s) => '大きさ ' + mul(s.radius / 0.8)],
  ['crit', '会心', '会心の出やすさ +5%', 'skoll/bullseye', 1, -2, 'rate1', 5, 2000, 3.69, (s) => pct(s.crit)],
  ['critMult', '急所', '会心の威力 +75%', 'lorc/sword-slice', 2, -2, 'crit', 5, 29000, 5.08, (s) => mul(s.critMult)],
  ['twin', '二丁鎌', 'もう1つの刃がまわりを回る', 'lorc/crossed-swords', -2, -2, 'radius2', 1, 4, 1, (s) => (s.twin ? '2つ' : '1つ'), true],
  ['saw', '丸ノコ', '鎌が丸ノコになる。切れ味 ×3', 'lorc/circular-sawblade', 0, -3, 'power2', 1, 3, 1, (s) => '切れ味 ' + +s.power.toFixed(1), true],
  ['rate2', '高速回転', '切る速さ +15%', 'lorc/sword-spin', 1, -3, 'saw', 5, 1000000, 5.22, (s) => '1秒に ' + s.rate.toFixed(1) + '回'],
  ['radius3', '特大の刃', '刃の大きさ +12%', 'lorc/eclipse-saw', -1, -3, 'saw', 5, 2100000, 6.67, (s) => '大きさ ' + mul(s.radius / 0.8)],
  ['power3', '目立て', '切れ味 +60%', 'lorc/bolt-saw', 0, -4, 'saw', 8, 840000, 2.41, (s) => '切れ味 ' + Math.round(s.power)],
  ['power4', '黄金の刃', '切れ味 ×4', 'lorc/shining-sword', 1, -4, 'power3', 1, 10, 1, (s) => '切れ味 ' + Math.round(s.power), true],
  ['power5', '伝説の切れ味', '切れ味 +70%', 'lorc/winged-sword', 2, -4, 'power4', 10, 17000000000, 1.65, (s) => '切れ味 ' + Math.round(s.power)],

  // 右:お金
  ['value1', 'ていねいな仕事', '売り値 +25%', 'delapouite/basket', 1, 0, 'root', 5, 41, 1.53, (s) => mul(s.value)],
  ['combo', 'ノリノリ', '続けて刈るほど高く売れる。最大 +20%', 'lorc/fluffy-flame', 2, -1, 'value1', 5, 130, 4.84, (s) => '最大 +' + pct(s.combo)],
  ['sunset', '夕やけ市', '日が暮れる前の5秒間、売り値 +50%', 'delapouite/sunset', 2, 1, 'value1', 4, 270, 7.15, (s) => mul(s.sunset)],
  ['value2', '朝どれ', '売り値 +30%', 'delapouite/shop', 2, 0, 'value1', 5, 2900, 2.45, (s) => mul(s.value)],
  ['gold', '金色の作物', '金色の作物が生える確率 +1%', 'delapouite/falling-star', 3, -1, 'value2', 5, 2800, 5.74, (s) => pct(s.gold)],
  ['goldMult', 'まばゆい金', '金色の作物の売り値 +5倍', 'lorc/rainbow-star', 4, -1, 'gold', 5, 3400000, 6.67, (s) => mul(s.goldMult)],
  ['value3', '直売所', '売り値 +35%', 'delapouite/coins', 3, 0, 'value2', 6, 560000, 2.88, (s) => mul(s.value)],
  ['seeds', '種とり名人', '金色の作物が、たまに金の種を落とす +0.2%', 'delapouite/plant-seed', 3, 1, 'value3', 3, 3, 1.7, (s) => +(s.seedChance * 100).toFixed(1) + '%', true],
  ['value4', 'ブランド野菜', '売り値 +40%', 'delapouite/laurels-trophy', 4, 0, 'value3', 7, 210000000, 2.13, (s) => mul(s.value)],
  ['value5', '全国出荷', '売り値 +50%', 'delapouite/gold-stack', 5, 0, 'value4', 10, 37000000000, 1.47, (s) => mul(s.value)],

  // 下:畑
  ['field1', 'あぜを広げる', '畑が広くなる', 'lorc/field', 0, 1, 'root', 2, 44, 4.77, (s) => '広さ ' + (s.size + 1)],
  ['grow1', '水やり', '育つ速さ +10%', 'delapouite/watering-can', 1, 1, 'field1', 5, 59, 3.23, (s) => mul(s.grow)],
  ['day1', '早起き', '1日が 2秒 長くなる', 'delapouite/sunrise', -1, 1, 'field1', 5, 34, 3.63, (s) => sec(s.day)],
  ['dens1', 'みっしり', '作物の数 +8%', 'delapouite/high-grass', 0, 2, 'field1', 5, 470, 3.76, (s) => pct(s.density)],
  ['grow2', 'たい肥', '育つ速さ +12%', 'delapouite/fertilizer-bag', 1, 2, 'grow1', 5, 6900, 5.54, (s) => mul(s.grow)],
  ['day2', '長い午後', '1日が 2秒 長くなる', 'lorc/sun', -1, 2, 'day1', 5, 6300, 5.72, (s) => sec(s.day)],
  ['field2', '開墾', '畑が広くなる', 'delapouite/plow', 0, 3, 'dens1', 2, 57000, 159.18, (s) => '広さ ' + (s.size + 1)],
  ['rain', 'にわか雨', '雨が降って、作物が一気に育つ', 'lorc/raining', 1, 3, 'grow2', 4, 1500000, 10.55, (s) => (s.rain ? sec(s.rain) + 'ごと' : 'なし')],
  ['day3', '白夜', '1日が 2秒 長くなる', 'lorc/sun-radiations', -1, 3, 'day2', 4, 420000000, 7.9, (s) => sec(s.day)],
  ['field3', '大農園', '畑が広くなる', 'delapouite/windmill', 0, 4, 'field2', 2, 500000000, 194.63, (s) => '広さ ' + (s.size + 1)],
  ['grow3', '魔法の土', '育つ速さ +15%', 'lorc/sprout', 1, 4, 'rain', 5, 280000000, 4.96, (s) => mul(s.grow)],

  // 左:なかまと天気
  ['pop', 'ポップコーン', '刈った作物がはじけて、まわりも刈る +4%', 'delapouite/popcorn', -1, 0, 'root', 5, 60, 3.48, (s) => pct(s.pop)],
  ['popPower', '大はじけ', 'はじける広さ +15%、威力 +60%', 'lorc/bright-explosion', -2, -1, 'pop', 5, 13000, 5.23, (s) => '威力 ' + mul(s.popPower)],
  ['cat', 'ねこの手', 'ねこが畑を手伝ってくれる', 'lorc/cat', -2, 0, 'pop', 1, 1, 1, (s) => s.cats + 'ひき', true],
  ['bolt', 'かみなり', '切ったとき、かみなりが落ちて広がる +2%', 'lorc/lightning-branches', -2, 1, 'pop', 5, 25000, 4.93, (s) => pct(s.bolt)],
  ['cats', 'ねこ仲間', 'ねこが 1ぴき 増える', 'lorc/paw-print', -3, 0, 'cat', 3, 21000, 24.36, (s) => s.cats + 'ひき'],
  ['petPower', 'ねこじゃらし', 'どうぶつの威力 +50%、足が速くなる', 'lorc/feather', -3, -1, 'cat', 6, 21000, 9.03, (s) => mul(s.petPower)],
  ['chain', '雷雲', 'かみなりが 3つ 多く広がる', 'lorc/lightning-storm', -3, 1, 'bolt', 4, 2400000, 8.34, (s) => s.boltChain + 'つ'],
  ['dog', 'いぬも来た', '足の速い犬が、畑を走りまわる', 'delapouite/jumping-dog', -4, -1, 'petPower', 1, 4, 1, (s) => (s.dog ? 'いる' : 'いない'), true],
  ['tractor', 'トラクター', 'トラクターが畑を横切って、まとめて刈る', 'delapouite/farm-tractor', -4, 0, 'cats', 1, 5, 1, (s) => (s.tractor ? sec(s.tractor) + 'ごと' : 'なし'), true],
  ['tornado', 'つむじ風', 'つむじ風が畑を歩きまわる', 'lorc/tornado', -3, 2, 'chain', 1, 4, 1, (s) => s.tornado + 'つ', true],
  ['tractor2', 'ターボ', 'トラクターの威力 +60%、来る回数も増える', 'lorc/battle-gear', -5, 0, 'tractor', 6, 170000000, 4.08, (s) => mul(s.tractorPower)],
  ['tornado2', '嵐の季節', 'つむじ風が 1つ 増える', 'lorc/whirlwind', -4, 2, 'tornado', 4, 270000000, 8.7, (s) => s.tornado + 'つ'],
];

export const NODES: Node[] = RAW.map(([id, name, desc, icon, x, y, parent, max, cost, growth, show, seed]) =>
  ({ id, name, desc, icon, x, y, parent, max, cost, growth, show, seed }));
export const NODE = new Map(NODES.map((n) => [n.id, n]));

export type Levels = Record<string, number>;

export function computeStats(lv: Levels): Stats {
  const L = (id: string) => lv[id] ?? 0;
  const cats = L('cat') ? 1 + L('cats') : 0;
  return {
    power: (1 + L('power1')) * (1 + 0.5 * L('power2')) * (L('saw') ? 3 : 1) * 1.6 ** L('power3') * (L('power4') ? 4 : 1) * 1.7 ** L('power5'),
    radius: 0.8 * (1 + 0.1 * L('radius1')) * (1 + 0.1 * L('radius2')) * (1 + 0.12 * L('radius3')),
    rate: 4 * (1 + 0.15 * L('rate1')) * (1 + 0.15 * L('rate2')),
    crit: 0.05 * L('crit'),
    critMult: 2 + 0.75 * L('critMult'),
    twin: L('twin') > 0,
    bladeLook: L('power4') ? 2 : L('saw') ? 1 : 0,
    value: (1 + 0.25 * L('value1')) * (1 + 0.3 * L('value2')) * (1 + 0.35 * L('value3')) * (1 + 0.4 * L('value4')) * (1 + 0.5 * L('value5')),
    combo: 0.2 * L('combo'),
    gold: 0.01 * L('gold'),
    goldMult: 10 + 5 * L('goldMult'),
    seedChance: 0.002 * L('seeds'),
    sunset: 1 + 0.5 * L('sunset'),
    size: L('field1') + L('field2') + L('field3'),
    grow: (1 + 0.1 * L('grow1')) * (1 + 0.12 * L('grow2')) * (1 + 0.15 * L('grow3')),
    day: 14 + 2 * (L('day1') + L('day2') + L('day3')),
    density: 0.55 + 0.08 * L('dens1'),
    rain: L('rain') ? 13 - 2 * L('rain') : 0,
    pop: 0.04 * L('pop'),
    popRadius: 1.35 * (1 + 0.15 * L('popPower')),
    popPower: 1 + 0.6 * L('popPower'),
    bolt: 0.02 * L('bolt'),
    boltChain: 4 + 3 * L('chain'),
    cats,
    dog: L('dog') > 0,
    petPower: 1.5 ** L('petPower'),
    tornado: L('tornado') ? 1 + L('tornado2') : 0,
    tractor: L('tractor') ? 8 * 0.88 ** L('tractor2') : 0,
    tractorPower: 1.6 ** L('tractor2'),
  };
}

export const costOf = (n: Node, lv: number) => Math.ceil(n.cost * n.growth ** lv);
