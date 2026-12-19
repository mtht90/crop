// ゲームの数値データ(施設・強化・研究・進化・実績・種)
// ここはデータだけ。計算は game.js が行う。

// ---- 施設(Cookie Clicker の「建物」にあたる) ----
// cost: 最初の値段 / prod: 1つあたりの食料/秒 / crew: 1つを動かすのに要る働きアリ
// cap: 1つごとに増える巣の定員 / look: 見た目の出し方(render.js)
export const BUILDINGS = [
  { id: 'litter', name: '落ち葉の採餌路', icon: '🍂', cost: 15, prod: 0.3, crew: 1,
    desc: '落ち葉の下を探す道。小さな虫や種が見つかる。', look: 'surface' },
  { id: 'seed', name: '種子の集積所', icon: '🌾', cost: 110, prod: 2, crew: 2,
    desc: '草の種を集めて運び込む。', look: 'surface' },
  { id: 'aphid', name: 'アブラムシ牧場', icon: '🌱', cost: 1200, prod: 12, crew: 4,
    desc: '草の上でアブラムシを守り、甘露をもらう。', look: 'surface' },
  { id: 'fungus', name: 'キノコ菌園', icon: '🍄', cost: 13000, prod: 70, crew: 8,
    desc: '地下の部屋で菌を育てて食べる。', look: 'chamber' },
  { id: 'hunt', name: '狩猟部隊', icon: '⚔️', cost: 140000, prod: 400, crew: 15,
    desc: '兵隊アリが大きな獲物を仕留めて運ぶ。', look: 'surface' },
  { id: 'honey', name: '蜜壺アリの間', icon: '🍯', cost: 1.6e6, prod: 2300, crew: 25, cap: 4,
    desc: 'おなかに蜜をためる生きた貯蔵庫。', look: 'chamber' },
  { id: 'sap', name: '樹液の採取場', icon: '🌳', cost: 2.2e7, prod: 13000, crew: 45,
    desc: '大きな木の幹から樹液を集める。', look: 'surface' },
  { id: 'gallery', name: '地下大回廊', icon: '🕳️', cost: 3.5e8, prod: 75000, crew: 70, cap: 12,
    desc: '巣と巣をつなぐ長いトンネル。定員も増える。', look: 'tunnel' },
  { id: 'beetle', name: '共生甲虫の飼育場', icon: '🪲', cost: 5.5e9, prod: 430000, crew: 110,
    desc: '巣に住みつく甲虫の分泌物を集める。', look: 'chamber' },
  { id: 'super', name: '超個体ネットワーク', icon: '🌐', cost: 8e10, prod: 2.6e6, crew: 160, cap: 50,
    desc: '無数の巣が一つの生き物のように働く。', look: 'tunnel' },
  { id: 'palace', name: '女王の大宮殿', icon: '👑', cost: 1.2e12, prod: 1.6e7, crew: 240, cap: 200,
    desc: '何十もの女王が暮らす、地下の都。', look: 'chamber' },
];

// ---- 種(スプライトの10種類) ----
// sprite: assets/ants/<n>.png / soldier: 兵隊アリに使うスプライト
export const SPECIES = [
  { sprite: 10, soldier: 5, name: 'クロヤマアリ', color: '#2b2b2b', trait: '食料生産 +10%', bonus: { global: 0.10 } },
  { sprite: 1, soldier: 4, name: 'アカヒメアリ', color: '#c0141a', trait: '狩猟部隊 +50%', bonus: { b_hunt: 0.5 } },
  { sprite: 2, soldier: 5, name: 'ハイイロアリ', color: '#777', trait: '掘る速さ +50%', bonus: { dig: 0.5 } },
  { sprite: 3, soldier: 3, name: 'オリーブアリ', color: '#6b7a2a', trait: 'キノコ菌園 +50%', bonus: { b_fungus: 0.5 } },
  { sprite: 6, soldier: 4, name: 'チャイロアリ', color: '#9a7a3a', trait: '採餌 +40%', bonus: { forage: 0.4 } },
  { sprite: 7, soldier: 5, name: 'ミドリツムギアリ', color: '#1d5a12', trait: 'アブラムシ牧場 +50%', bonus: { b_aphid: 0.5 } },
  { sprite: 8, soldier: 4, name: 'キイロミツアリ', color: '#d4c21a', trait: '蜜壺アリの間 +50%', bonus: { b_honey: 0.5 } },
  { sprite: 9, soldier: 4, name: 'ベニシュウカクアリ', color: '#d01020', trait: '産卵 +30%', bonus: { lay: 0.3 } },
  { sprite: 5, soldier: 5, name: 'クロオオズアリ', color: '#333', trait: '巣の定員 +30%', bonus: { cap: 0.3 } },
  { sprite: 4, soldier: 4, name: 'アカオオズアリ', color: '#c22', trait: '施設すべて +15%', bonus: { global: 0.15 } },
];

// ---- 強化(一度買うと効果が続く。条件を満たすと並ぶ) ----
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const TIER_COUNTS = [1, 5, 25, 50, 100, 150, 200, 250];
const TIER_COSTMUL = [10, 50, 500, 5e4, 5e6, 5e8, 5e10, 5e12];
const B_UPG_NAMES = {
  litter: ['湿った落ち葉の知識', '小石めくり', '腐葉土の地図', '林床の支配者'],
  seed: ['種の殻むき', '種まき場の発見', '穀倉の知恵', '草原の収穫者'],
  aphid: ['アブラムシの護衛', '甘露のしぼり方', 'テントウムシ撃退', '牧場の拡大'],
  fungus: ['菌の株分け', '葉っぱの堆肥', '温度管理', '菌の品種改良'],
  hunt: ['大顎の研磨', '集団戦術', '蟻酸の噴射', '大物狩り'],
  honey: ['蜜の熟成', '壺の大型化', '花蜜の道', '黄金の蜜'],
  sap: ['樹皮かじり', '幹の見張り', '樹液の通い道', '森の主'],
  gallery: ['坑道の補強', '換気口', '地下鉄道', '迷宮設計'],
  beetle: ['甲虫の世話係', '共生の契り', '甲虫の繁殖', '王の甲虫'],
  super: ['匂いの同盟', '巣間の交易', '大陸横断', '一つの意志'],
  palace: ['女王の衛兵', '王宮の庭', '王朝の継承', '永遠の都'],
};

export const UPGRADES = [];
BUILDINGS.forEach((b, i) => {
  TIER_COUNTS.forEach((n, t) => {
    const names = B_UPG_NAMES[b.id];
    UPGRADES.push({
      id: `b_${b.id}_${t}`,
      name: `${names[t % names.length]}${t >= names.length ? ' ' + ROMAN[Math.floor(t / names.length)] : ''}`,
      icon: b.icon,
      cost: b.cost * TIER_COSTMUL[t],
      desc: `${b.name}の生産 ×2`,
      req: { building: b.id, count: n },
      eff: { type: 'bmul', b: i, mul: 2 },
    });
  });
});

// 働きアリ1匹ごとの採餌
[
  [10, 60, '匂いの道しるべ'], [40, 600, '触角の感度'], [150, 8000, '大きな大顎'],
  [500, 1.5e5, '分業制'], [1500, 4e6, '夜間採餌'], [5000, 1.2e8, '群知能'],
  [15000, 5e9, '道路網'], [40000, 3e11, '集合意識'],
].forEach(([ants, cost, name], i) => {
  UPGRADES.push({ id: `forage_${i}`, name, icon: '🐜', cost, desc: '働きアリの採餌 ×2',
    req: { ants }, eff: { type: 'forage', mul: 2 } });
});

// 女王の産卵
[
  [20, 300, 'ロイヤルゼリー'], [120, 6000, '女王の毛づくろい'], [600, 2e5, '女王の護衛隊'],
  [3000, 1e7, '産卵室の拡張'], [12000, 8e8, '多産の血筋'],
].forEach(([ants, cost, name], i) => {
  UPGRADES.push({ id: `lay_${i}`, name, icon: '👑', cost, desc: '女王の産卵 ×2',
    req: { ants }, eff: { type: 'lay', mul: 2 } });
});

// 相乗効果:施設Aが施設Bの数に応じて伸びる
[
  ['aphid', 'litter', 0.05], ['fungus', 'seed', 0.05], ['hunt', 'aphid', 0.04],
  ['honey', 'aphid', 0.04], ['sap', 'honey', 0.03], ['gallery', 'fungus', 0.03],
  ['beetle', 'gallery', 0.02], ['super', 'gallery', 0.02], ['palace', 'super', 0.02],
  ['litter', 'beetle', 0.1], ['seed', 'sap', 0.1], ['fungus', 'beetle', 0.02],
].forEach(([a, b, per]) => {
  const ia = BUILDINGS.findIndex((x) => x.id === a);
  const ib = BUILDINGS.findIndex((x) => x.id === b);
  const A = BUILDINGS[ia], B = BUILDINGS[ib];
  UPGRADES.push({
    id: `syn_${a}_${b}`, name: `${A.name.replace(/の.*$/, '')}と${B.name.replace(/の.*$/, '')}の共生`,
    icon: '🔗', cost: Math.max(A.cost, B.cost) * 300,
    desc: `${A.name}の生産が、${B.name}1つごとに +${Math.round(per * 100)}%`,
    req: { building: a, count: 15, building2: b, count2: 15 },
    eff: { type: 'syn', a: ia, b: ib, per },
  });
});

// 全体の生産
[
  [1e4, '巣の大掃除', 1.1], [1e6, '女王の祝福', 1.15], [1e8, 'コロニーの誇り', 1.2],
  [1e10, '地下の文明', 1.25], [1e12, '大地の主', 1.3], [1e14, '星の下の巣', 1.35],
].forEach(([food, name, mul], i) => {
  UPGRADES.push({ id: `glob_${i}`, name, icon: '✨', cost: food * 2, desc: `すべての食料生産 ×${mul}`,
    req: { totalFood: food }, eff: { type: 'global', mul } });
});

// ---- 研究(仕組みを開く。食料で一度だけ) ----
export const RESEARCH = [
  { id: 'autobuild', name: '自律建設', icon: '🤖', cost: 120, req: { totalFood: 40 },
    desc: '施設を自動で建てる(一番得なものから)' },
  { id: 'dig1', name: 'トンネル工学', icon: '⛏️', cost: 400, req: { totalFood: 150 }, desc: '巣を掘る速さ ×2' },
  { id: 'cap1', name: '大部屋の設計', icon: '🏠', cost: 900, req: { totalFood: 400 }, desc: '部屋の定員 ×2' },
  { id: 'brood1', name: '育児の知恵', icon: '🥚', cost: 2500, req: { totalFood: 1500 }, desc: '卵が育つ時間 ×0.6' },
  { id: 'autoupg', name: '自律改良', icon: '🧠', cost: 6000, req: { totalFood: 3000 },
    desc: '強化を自動で買う(安いものから)' },
  { id: 'queen2', name: '副女王', icon: '👑', cost: 2e4, req: { ants: 80 }, desc: '女王が1匹ふえる' },
  { id: 'offline1', name: '留守番役', icon: '🌙', cost: 5e4, req: { totalFood: 2e4 }, desc: 'オフライン中の進み方 +25%' },
  { id: 'dig2', name: '換気シャフト', icon: '⛏️', cost: 2e5, req: { totalFood: 1e5 }, desc: '巣を掘る速さ ×2' },
  { id: 'cap2', name: '多層構造', icon: '🏠', cost: 6e5, req: { totalFood: 3e5 }, desc: '部屋の定員 ×2' },
  { id: 'queen3', name: '多女王制', icon: '👑', cost: 3e6, req: { ants: 1000 }, desc: '女王がさらに2匹ふえる' },
  { id: 'brood2', name: '温室育児', icon: '🥚', cost: 1e7, req: { totalFood: 5e6 }, desc: '卵が育つ時間 ×0.6' },
  { id: 'offline2', name: '冬眠の知恵', icon: '🌙', cost: 5e7, req: { totalFood: 2e7 }, desc: 'オフライン中の進み方 +25%' },
  { id: 'cap3', name: '巨大空洞', icon: '🏠', cost: 3e8, req: { totalFood: 1e8 }, desc: '部屋の定員 ×2' },
  { id: 'dig3', name: '地下水の利用', icon: '⛏️', cost: 1e9, req: { totalFood: 5e8 }, desc: '巣を掘る速さ ×3' },
  { id: 'queen4', name: '女王の評議会', icon: '👑', cost: 5e10, req: { ants: 8000 }, desc: '女王がさらに4匹ふえる' },
  { id: 'cap4', name: '地底都市', icon: '🏠', cost: 2e11, req: { totalFood: 1e11 }, desc: '部屋の定員 ×2' },
  { id: 'cap5', name: '惑星規模の巣', icon: '🏠', cost: 1e14, req: { totalFood: 5e13 }, desc: '部屋の定員 ×2' },
];

// ---- 進化(転生で得る「遺伝子」で買う永久強化) ----
// cost(level) = base * growth^level
export const PERKS = [
  { id: 'gene', name: '遺伝子の発現', icon: '🧬', base: 1, growth: 2.2, max: 20,
    desc: (l) => `遺伝子1つあたりの生産ボーナス +1% → 今 +${1 + l * 0.5}%(1段ごと +0.5%)` },
  { id: 'start', name: '大きな初期コロニー', icon: '🐜', base: 2, growth: 2.5, max: 10,
    desc: (l) => `転生後の働きアリ ${startAnts(l)}匹 → ${startAnts(l + 1)}匹` },
  { id: 'queen', name: '強い女王', icon: '👑', base: 3, growth: 2.4, max: 15, desc: (l) => `産卵 ×1.5(今 ×${(1.5 ** l).toFixed(2)})` },
  { id: 'cap', name: '広い巣', icon: '🏠', base: 3, growth: 2.4, max: 15, desc: (l) => `巣の定員 ×1.4(今 ×${(1.4 ** l).toFixed(2)})` },
  { id: 'dig', name: '掘削本能', icon: '⛏️', base: 2, growth: 2.2, max: 15, desc: (l) => `掘る速さ ×1.6(今 ×${(1.6 ** l).toFixed(2)})` },
  { id: 'offline', name: '長い留守番', icon: '🌙', base: 4, growth: 2.6, max: 8,
    desc: (l) => `オフラインの進み方 +10% と 上限 +12時間(今 +${l * 10}% / ${24 + l * 12}時間)` },
  { id: 'memory', name: '記憶の継承', icon: '📜', base: 10, growth: 1, max: 1,
    desc: () => '転生しても「自律建設」「自律改良」を覚えている' },
  { id: 'frenzy', name: '狩りの名手', icon: '🦗', base: 5, growth: 3, max: 6,
    desc: (l) => `大物の獲物が出やすく、熱狂が長くなる(今 +${l * 20}%)` },
  { id: 'cheap', name: '倹約遺伝子', icon: '💰', base: 6, growth: 3, max: 8,
    desc: (l) => `施設の値段 -3%(今 -${l * 3}%)` },
];
export function startAnts(l) {
  return [5, 12, 25, 50, 100, 200, 400, 800, 1500, 3000, 6000][l] ?? 6000;
}

// ---- 実績(1つごとに生産 +1%) ----
export const ACHIEVEMENTS = [];
const fmtJ = (n) => {
  const u = [[1e16, '京'], [1e12, '兆'], [1e8, '億'], [1e4, '万']];
  for (const [v, s] of u) if (n >= v) return `${n / v}${s}`;
  return String(n);
};
[1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e14, 1e15, 1e16].forEach((v, i) => {
  ACHIEVEMENTS.push({ id: `food_${i}`, name: `食料 ${fmtJ(v)}`, icon: '🍞', desc: `この巣で食料を合計 ${fmtJ(v)} 集める`,
    test: (s) => s.totalFood >= v });
});
[10, 50, 100, 500, 1000, 5000, 10000, 30000, 50000, 100000].forEach((v, i) => {
  ACHIEVEMENTS.push({ id: `ants_${i}`, name: `${fmtJ(v)}匹の家族`, icon: '🐜', desc: `働きアリが ${fmtJ(v)} 匹になる`,
    test: (s) => s.ants >= v });
});
[5, 15, 30, 60, 100, 150].forEach((v, i) => {
  ACHIEVEMENTS.push({ id: `ch_${i}`, name: `部屋 ${v}`, icon: '🕳️', desc: `巣の部屋が ${v} になる`,
    test: (s) => s.chambers.length >= v });
});
BUILDINGS.forEach((b) => {
  [1, 50, 100].forEach((v) => {
    ACHIEVEMENTS.push({ id: `bld_${b.id}_${v}`, name: `${b.name} ${v}`, icon: b.icon, desc: `${b.name}を ${v} 持つ`,
      test: (s) => (s.buildings[b.id] ?? 0) >= v });
  });
});
[1, 3, 5, 10, 20].forEach((v, i) => {
  ACHIEVEMENTS.push({ id: `pre_${i}`, name: `結婚飛行 ${v}回`, icon: '🪽', desc: `転生を ${v} 回する`,
    test: (s) => s.prestiges >= v });
});
[1, 10, 50].forEach((v, i) => {
  ACHIEVEMENTS.push({ id: `prey_${i}`, name: `大物狩り ${v}`, icon: '🦗', desc: `大物の獲物を ${v} 回仕留める`,
    test: (s) => s.stats.prey >= v });
});
ACHIEVEMENTS.push({ id: 'off_8h', name: 'ぐっすり眠った', icon: '😴', desc: '8時間以上の留守のあとに戻ってくる',
  test: (s) => s.stats.longestAway >= 8 * 3600 });
ACHIEVEMENTS.push({ id: 'all_species', name: '十種の系譜', icon: '🧬', desc: '10種すべてのアリを解き放つ',
  test: (s) => s.prestiges >= 9 });
