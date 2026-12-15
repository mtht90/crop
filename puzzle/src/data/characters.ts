export type Rarity = 'N' | 'R' | 'SR' | 'SSR';

export type SkillKind =
  | 'bombs' // drop bombs into the bowl
  | 'hline' // clear a horizontal band
  | 'vline' // clear a vertical band
  | 'diag' // clear a diagonal band
  | 'cross' // clear a + shaped pair of bands
  | 'random' // pop N random pieces, one after another
  | 'circle' // clear circles (amount = how many blasts)
  | 'bottom' // clear the bottom of the bowl (size = height in radii)
  | 'rim' // clear the ring along the bowl's edge
  | 'paint' // recolor pieces into the most common color
  | 'bigMaker' // turn pieces into big pieces
  | 'tapPop' // for a few seconds, tapping pops a whole same-color group
  | 'colorBlast' // pop every piece of the most common color
  | 'twoColor' // pop every piece of the two most common colors
  | 'feverTap' // start fever and allow group tapping for its duration
  | 'timePlus' // add seconds, then pop a few random pieces
  | 'ring' // clear a donut around the middle
  | 'bombMaker' // turn pieces into bombs
  | 'arrows' // clear several thin vertical columns
  | 'shuriken' // small blasts at random spots
  | 'xBlast' // a wide X across the bowl, plus fever gauge
  | 'megaBombs' // drop big bombs
  | 'allClear' // pop everything
  | 'shape' // clear a drawn shape (heart, star, wave...), shown on the board before it pops
  | 'trace' // for a few seconds, tracing pops every piece the finger crosses, any color
  | 'timeStop' // the clock stops for a few seconds, plus a small blast
  | 'reach' // for a few seconds, links reach much further
  | 'escalate' // waves of pops, each bigger than the last
  | 'cleanse' // clears every obstruction, then a blast
  | 'vortex' // pulls pieces into the middle and pops them
  | 'colorLeast' // pop every piece of the rarest color
  // moves you steer with your finger
  | 'aimTap' // tap spots to blast (amount = taps)
  | 'pickColor' // tap a piece: its whole color pops
  | 'slashDraw' // for a few seconds, a drawn line cuts through the pieces
  | 'lasso' // draw a loop: everything inside pops
  | 'swipeBeam' // swipe to fire a beam that way (amount = beams)
  | 'charge' // hold to grow a blast, release to fire it
  | 'mash' // for a few seconds, every tap pecks a few pieces
  | 'tornado' // a whirlwind follows the finger and swallows pieces
  | 'justTap' // tap when the shrinking ring meets the target: perfect = big hit
  | 'roulette' // tap to stop a wheel of moves
  // unusual automatic ones
  | 'meteor' // shooting stars rain down (amount = stars)
  | 'transform' // every piece turns one color for a few seconds
  | 'infinite' // for a few seconds, any distance links
  | 'powerUp' // the next chains hit three times as hard (amount = chains)
  | 'bombFactory' // for a few seconds, every chain drops a bomb
  | 'comboKeep'; // the combo jumps and can't break for a few seconds

/** Shapes for the 'shape' skill (centered in the bowl, sized by `size`). */
export type ShapeId =
  | 'heart' | 'star' | 'diamond' | 'triangle' | 'square' | 'plus' | 'x' | 'zigzag' | 'wave' | 'spiral'
  | 'crescent' | 'hourglass' | 'chevron' | 'twin' | 'checker' | 'top' | 'hline2' | 'smile';

export interface Skill {
  kind: SkillKind;
  name: string;
  desc: string;
  /** Pieces to pop before the skill piece drops. */
  charge: number;
  /** Damage multiplier for pieces the skill pops. */
  power: number;
  amount?: number;
  /** Size in piece radii (band width, blast radius...). */
  size?: number;
  /** Seconds, for timed skills. */
  dur?: number;
  /** For 'shape'. */
  shape?: ShapeId;
}

export type PassiveKind = 'guard' | 'shadow' | 'oath' | 'treat';

/** Always-on bonus (SSR only). */
export interface Passive {
  kind: PassiveKind;
  name: string;
  desc: string;
}

export interface CharDef {
  id: string;
  name: string;
  rarity: Rarity;
  atk: number;
  skill: Skill;
  catch: string;
  passive?: Passive;
  /** First day (JST, YYYY-MM-DD) the character appears; hidden before that. */
  release?: string;
  /** Last day (JST) a limited character can be pulled. Copies already pulled are kept. */
  limitedUntil?: string;
  /** The one UR: a pull rate of its own, stronger, and an aura outside the puzzle. */
  ur?: boolean;
}

type Row = [id: string, name: string, rarity: Rarity, atk: number, skill: Skill, catchCopy: string];

// Every character has its own skill. Rarity no longer decides strength: everyone shares the same base
// attack and the skill numbers are tuned (with tools/balance-sim.mjs) so every character lands on the same
// average score, then nudged by the old rarity (N a little weaker, SSR a little stronger) so the gap is felt
// without any tier shown. The rarity column also sets how often the gacha gives the character.
const ROWS: Row[] = [
  // N
  ['kh_a', 'キリッと', 'N', 160, { kind: 'bombs', name: 'ころころボム', desc: 'ボムを1個おとす', charge: 24, power: 3.77, amount: 1 }, 'まゆげに自信あり。毎朝ととのえている。'],
  ['rh_b', 'ブロンド', 'N', 160, { kind: 'meteor', name: 'ほしふるおひるね', desc: 'ながれ星が8こふってきて、落ちたところを消す', charge: 27, power: 4.6, amount: 8, size: 1.6 }, 'のんびり屋さん。お昼寝が大好き。'],
  ['mh_b', 'ひげ先生', 'N', 160, { kind: 'pickColor', name: 'はい、きみ！', desc: 'タップしたぷにと同じ色を全部消す', charge: 24, power: 7 }, '魔法学校の先生。宿題が多い。'],
  ['bh_b', 'ひげ兄貴', 'N', 160, { kind: 'comboKeep', name: 'まかせとけ！', desc: '6秒間コンボが切れない＋10コンボ', charge: 28, power: 1, dur: 6, amount: 10 }, '力持ちの兄貴分。面倒見がいい。'],
  ['c_student', 'まなぶちゃん', 'N', 160, { kind: 'timePlus', name: 'しゅくだいタイム', desc: '時間を2秒のばして5個消す', charge: 26, power: 2.41, amount: 5, dur: 2 }, '宿題はいつもギリギリに終わらせる。'],
  ['q_chicken', 'コケッコ', 'N', 160, { kind: 'mash', name: 'コケコッコー連打', desc: '4秒間、タップした回数だけつつく', charge: 25, power: 2.3, amount: 2, dur: 4, size: 1.6 }, '朝いちばんに大声で起こしてくれる。'],
  ['q_pigeon', 'ポッポ', 'N', 160, { kind: 'tornado', name: 'はばたきつむじ風', desc: '3秒間、たつまきを指で動かして まきこむ', charge: 26, power: 2.5, dur: 3, size: 1.8 }, 'いつも眠そうなハト。まめが好き。'],
  ['q_dog', 'ワンタ', 'N', 160, { kind: 'trace', name: 'くんくんサーチ', desc: '3秒間なぞったぷにを全部消せる', charge: 26, power: 5.15, dur: 3 }, '穴をほるとなにか見つけてくる。'],
  ['q_cat', 'トラにゃん', 'N', 160, { kind: 'slashDraw', name: 'ねこのひっかき', desc: '3秒間、なぞったところを切りさく', charge: 26, power: 12, dur: 3, size: 1.3 }, 'しましまがじまんのネコ。'],
  // R
  ['l_knight', '見習い騎士', 'R', 160, { kind: 'powerUp', name: 'きあいため', desc: 'つぎの2回のチェーンが3倍ダメージ', charge: 28, power: 1, amount: 2 }, 'かぶとが大きくてちょっと前が見えない。'],
  ['skull', 'ドクロ', 'R', 160, { kind: 'roulette', name: 'カラカラルーレット', desc: 'タップで止めて、出たわざが発動', charge: 30, power: 5 }, 'カラカラ笑うおちゃめなドクロ。'],
  ['skel_minion', 'ホネっこ', 'R', 160, { kind: 'tapPop', name: 'ホネまわし', desc: '3秒間タップでまとめて消せる', charge: 40, power: 1.11, dur: 3 }, 'ホネだけど元気いっぱい。'],
  ['c_merchant', 'あきんど', 'R', 160, { kind: 'bombMaker', name: 'おまけボム', desc: '3個をボムに変える', charge: 30, power: 1.05, amount: 3 }, 'なんでも売ってる旅の商人。おまけつき。'],
  ['c_archer', 'ゆみつかい', 'R', 160, { kind: 'swipeBeam', name: 'アローショット', desc: 'はらった方へ やを2本はなつ', charge: 30, power: 3, amount: 2, size: 1.2 }, '森で育った弓の名手。'],
  ['c_pony', 'ポニテ', 'R', 160, { kind: 'shuriken', name: 'クナイなげ', desc: '3か所を小さく丸く消す', charge: 28, power: 9.47, amount: 3, size: 1.7 }, 'ポニーテールがトレードマークのしのび見習い。'],
  ['c_maskbob', 'マスクボブ', 'R', 160, { kind: 'transform', name: 'おそろいへんしん', desc: 'まんなかを消して、4秒間ぷにが全部同じ色になる', charge: 30, power: 4, dur: 4, size: 2.6 }, '人見知りなのでマスクがてばなせない。'],
  ['b_chan', 'ブレンちゃん', 'R', 160, { kind: 'lasso', name: 'ぐるっとドーナツ', desc: 'ぐるっとかこんだ中を全部消す', charge: 28, power: 4, size: 3.6 }, 'ドーナツとおさるさんが大好きな3Dの女の子。'],
  ['q_anne', 'アン', 'R', 160, { kind: 'shape', name: 'ダブルアックス', desc: 'Vの形に消す', charge: 28, power: 8.72, size: 3.8, shape: 'chevron' }, '力じまんの女海賊。'],
  // SR
  ['knight', 'ナイト', 'SR', 160, { kind: 'colorBlast', name: 'いっせい攻撃', desc: 'いちばん多い色を全部消す', charge: 18, power: 4.1 }, '王国を守る正義の騎士。'],
  ['barbarian', 'バーバリアン', 'SR', 160, { kind: 'bottom', name: 'じならし', desc: 'ボウルの下半分をまとめて消す', charge: 22, power: 2.9, size: 4.4 }, 'クマの頭をかぶった豪快な戦士。'],
  ['rogue', 'ローグ', 'SR', 160, { kind: 'escalate', name: 'れんぞくアロー', desc: 'だんだん増える連続攻撃（5回）', charge: 28, power: 1.71, amount: 5 }, '身軽な弓の名手。'],
  ['hood', 'フードローグ', 'SR', 160, { kind: 'infinite', name: 'どこでもてじな', desc: '4秒間、はなれていても何個でもつながる', charge: 30, power: 1, dur: 4 }, 'フードの奥で何を考えているのかな？'],
  ['c_ninja', 'くのいち', 'SR', 160, { kind: 'aimTap', name: 'しゅりけんねらいうち', desc: 'タップした場所を3回ねらって消す', charge: 24, power: 6, amount: 3, size: 2.0 }, '口数は少ないけど面倒見はいい。'],
  ['q_dragon', 'ドラコ', 'SR', 160, { kind: 'charge', name: 'ためブレス', desc: '長おしでためて、はなすとドーン', charge: 22, power: 20, size: 4.2 }, '小さいけれど立派なドラゴン。'],
  ['s_mage', 'ライカ', 'SR', 160, { kind: 'justTap', name: 'いなずまジャスト', desc: 'リングが重なったしゅんかんにタップで大ダメージ', charge: 24, power: 8, size: 3.6 }, 'かみなりの魔法が得意な魔法使い。'],
  ['s_witch', 'ハロウィンまじょ', 'SR', 160, { kind: 'shape', name: 'ジャック・オ・スマイル', desc: 'にっこり顔の形に消す', charge: 26, power: 9.17, size: 4.2, shape: 'smile' }, 'ハロウィンの夜にだけあらわれる魔女っ子。ぼうしはお休み中。'],
  // SSR
  ['skel_warrior', 'ホネ戦士', 'SSR', 160, { kind: 'twoColor', name: 'ダブルブレイク', desc: '多い2色を全部消す', charge: 20, power: 1.63 }, '角かぶとのスケルトン戦士。'],
  ['skel_rogue', 'ホネ盗賊', 'SSR', 160, { kind: 'feverTap', name: 'かげのうたげ', desc: 'フィーバー突入＋その間タップでまとめて消せる', charge: 105, power: 0.56 }, '赤いフードの神出鬼没なスケルトン。'],
  ['c_knight', 'ひめきし', 'SSR', 160, { kind: 'xBlast', name: 'ロイヤルクロス', desc: '大きな×字に消して、フィーバーゲージ+30%', charge: 22, power: 1.9, size: 1.5 }, 'かぶとの下はひみつのお姫さま。'],
  ['q_captain', 'バルバロッサ船長', 'SSR', 160, { kind: 'bombFactory', name: 'ほうげきこうじょう', desc: '5秒間、つなぐたびにボムが出る', charge: 22, power: 1, dur: 5 }, '七つの海をまたにかける大海賊。'],
  ['s_hound', 'ケルベロ', 'SSR', 160, { kind: 'shape', name: 'じごくのきば', desc: '大きな三角形に消す', charge: 22, power: 5.37, size: 4.4, shape: 'triangle' }, 'こわそうに見えて、じつは甘えんぼ。'],
  ['c_pumpkin', 'パンプキン', 'SSR', 160, { kind: 'megaBombs', name: 'ジャック・オ・ボム', desc: '大きなボムを2個おとす', charge: 30, power: 0.93, amount: 2 }, 'ハロウィンにだけあらわれる、かぼちゃ帽子の女の子。'],
];

const PASSIVES: Record<string, Passive> = {
  skel_warrior: { kind: 'guard', name: 'ホネのよろい', desc: 'ボスの妨害を3回まではじく\n7つ以上つなぐとダメージ1.3倍' },
  c_pumpkin: { kind: 'treat', name: 'ハロウィンのおかし', desc: 'もらえるコインが1.3倍' },
  c_knight: { kind: 'oath', name: 'きしのちかい', desc: 'フィーバーが2秒長い\nフィーバー中のダメージ1.2倍' },
  q_captain: { kind: 'treat', name: 'おたからの地図', desc: 'もらえるコインが1.3倍' },
  s_hound: { kind: 'oath', name: 'ばんけんのほえごえ', desc: 'フィーバーが2秒長い\nフィーバー中のダメージ1.2倍' },
  skel_rogue: { kind: 'shadow', name: 'かげのしのび', desc: 'ボスの妨害がすぐおわる（時間半分）\nコンボがきれにくい' },
};

/** New and limited characters: release dates and limited windows (JST dates, inclusive). */
const SCHEDULE: Record<string, { release?: string; limitedUntil?: string }> = {
  c_pumpkin: { release: '2026-10-22', limitedUntil: '2026-11-03' },
  b_chan: { release: '2026-10-23' },
  q_dragon: { release: '2026-11-06' },
  q_captain: { release: '2026-11-13' },
  s_witch: { release: '2026-10-23', limitedUntil: '2026-11-03' },
  s_mage: { release: '2026-11-27' },
  s_hound: { release: '2026-12-04' },
};

/** The UR character. */
export const UR_ID = 'c_knight';

export const CHARACTERS: CharDef[] = ROWS.map(([id, name, rarity, atk, skill, catchCopy]) => ({ id, name, rarity, atk, skill, catch: catchCopy, passive: PASSIVES[id], ...SCHEDULE[id], ur: id === UR_ID || undefined }));

/** Today's date in Japan as YYYY-MM-DD (release and limited windows use JST days). */
export function jstToday(now = Date.now()): string {
  return new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
}

export function isReleased(c: CharDef, now = Date.now()): boolean {
  return !c.release || jstToday(now) >= c.release;
}

/** Can be pulled from the gacha right now. */
export function inGacha(c: CharDef, now = Date.now()): boolean {
  return isReleased(c, now) && (!c.limitedUntil || jstToday(now) <= c.limitedUntil);
}

/** "11/3" for a YYYY-MM-DD date. */
export function shortDate(d: string): string {
  const [, m, day] = d.split('-').map(Number);
  return `${m}/${day}`;
}

/** Characters taken out of the roster (pointy hats don't fit a round piece); copies are refunded. */
export const RETIRED: Record<string, { name: string; refund: number }> = {
  l_mage: { name: 'とんがり帽', refund: 6000 },
  mage: { name: 'メイジ', refund: 20000 },
  skel_mage: { name: 'ホネ魔導士', refund: 60000 },
  // the low-poly pack (ほっぺちゃん's style) didn't match the rest
  s_lp1: { name: 'ひげじい', refund: 5000 },
  s_lp2: { name: 'あごひげ', refund: 5000 },
  s_lp3: { name: 'きんぱつくん', refund: 5000 },
  s_lp4: { name: 'ほっぺちゃん', refund: 5000 },
  // roster draft (too many characters)
  c_short: { name: 'ぱっつん', refund: 5000 },
  c_kuro: { name: 'くろかみ', refund: 5000 },
  q_henry: { name: 'ヘンリー', refund: 5000 },
  l_barbarian: { name: 'クマかぶり', refund: 10000 },
  q_yeti: { name: 'イエティ', refund: 10000 },
  q_goleling: { name: 'ゴブバット', refund: 10000 },
  q_orc: { name: 'オークン', refund: 10000 },
  s_neko: { name: 'てんしネコ', refund: 10000 },
  s_yste: { name: 'イステ', refund: 10000 },
  s_priest: { name: 'ミコト', refund: 10000 },
  c_maskT: { name: 'マスクぱっつん', refund: 20000 },
  b_chanG: { name: 'ゴーグルブレン', refund: 20000 },
  q_ninja: { name: 'ドロン', refund: 20000 },
  kh_b: { name: 'ツンツン', refund: 5000 },
  kh_c: { name: 'きりり', refund: 5000 },
  rh_a: { name: 'ロングヘア', refund: 5000 },
  rh_c: { name: 'ボブ', refund: 5000 },
  mh_a: { name: 'ひげ長老', refund: 5000 },
  mh_c: { name: 'ひげ見習い', refund: 5000 },
  bh_a: { name: 'ひげ親方', refund: 5000 },
};

export const STARTER_ID = 'kh_a';

export const CHAR_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c])) as Record<string, CharDef>;

export const RARITY_INFO: Record<Rarity, { color: number; stars: number; rate: number; label: string }> = {
  N: { color: 0x9aa7b8, stars: 1, rate: 0.565, label: 'ノーマル' },
  R: { color: 0x4fc3ff, stars: 2, rate: 0.3, label: 'ぎんいろ' },
  SR: { color: 0xffb020, stars: 3, rate: 0.12, label: 'きんいろ' },
  SSR: { color: 0xff4fd8, stars: 4, rate: 0.015, label: 'にじいろ' },
};

/** Level cap (the same for everyone); levels come from playing (EXP). */
export const MAX_LV: Record<Rarity, number> = { N: 100, R: 100, SR: 100, SSR: 100 };
export const MAX_SKILL_LV = 6;
/** Limit break: every duplicate from the gacha adds +1 (tiny bonus). */
export const MAX_PLUS = 99;

/** Growth state of an owned character. */
export interface Growth {
  lv: number;
  exp: number;
  skill: number;
  plus: number;
}

export function growthOf(owned?: Partial<Growth>): Growth {
  return { lv: owned?.lv ?? 1, exp: owned?.exp ?? 0, skill: owned?.skill ?? 1, plus: owned?.plus ?? 0 };
}

/** EXP from `lv` to `lv + 1`. A normal round gives ~100–150 EXP. */
export function expToNext(lv: number): number {
  // early levels take about one round each, later ones several
  return Math.round(110 + lv * 15 + lv * lv * 0.3);
}

/** EXP for a round: a base, the score, and a boss bonus. */
export function expForRound(score: number, defeated: boolean): number {
  return Math.round(30 + Math.min(score, 3_000_000) / 5000 + (defeated ? 20 : 0));
}

/** Adds EXP and returns how many levels were gained. */
export function addExp(c: CharDef, g: Growth, exp: number): number {
  const cap = MAX_LV[c.rarity];
  let ups = 0;
  g.exp += exp;
  while (g.lv < cap && g.exp >= expToNext(g.lv)) {
    g.exp -= expToNext(g.lv);
    g.lv++;
    ups++;
  }
  if (g.lv >= cap) g.exp = 0;
  return ups;
}

/** Skill tickets needed to go from skill level `sl` to `sl + 1` (same ticket for everyone, like Tsum Tsum). */
export function skillTicketCost(sl: number): number {
  return [0, 1, 2, 3, 5, 8][sl] ?? Infinity;
}

/** Attack including level (+1.5%/Lv) and limit break (+0.1%/+Lv). */
export function charAtk(c: CharDef, g: Growth): number {
  return Math.round(c.atk * (1 + (g.lv - 1) * 0.015) * (1 + g.plus * 0.001));
}

/**
 * Coin skill (Tsum Tsum-style "coin tsums"): coins per piece a special move clears, plus a flat bonus
 * per activation. The same for every character now that rarity doesn't decide strength.
 */
export const COIN_SKILL: Record<Rarity, { perPiece: number; flat: number }> = {
  N: { perPiece: 4.4, flat: 140 },
  R: { perPiece: 4.4, flat: 140 },
  SR: { perPiece: 4.4, flat: 140 },
  SSR: { perPiece: 4.4, flat: 140 },
};

/** Coins dropped by an n-chain: none below 4, then fast growth (4→1, 10→17, 30→195). */
export function chainCoins(n: number): number {
  if (n < 4) return 0;
  const k = n - 3;
  return Math.round(0.75 * k + 0.24 * k * k);
}

/** Skills are meant to be a highlight, not a spam button: every gauge is 2.4x the listed charge. */
export const CHARGE_SCALE = 2.4;

/** Pieces needed to charge the skill (each skill level shaves 5% off). */
export function charCharge(c: CharDef, g: Growth): number {
  return Math.round(c.skill.charge * CHARGE_SCALE * (1 - (g.skill - 1) * 0.05));
}

/** The skill at a skill level: stronger, bigger, longer. */
export function skillAt(c: CharDef, sl: number): Skill {
  const k = sl - 1;
  const s = c.skill;
  return {
    ...s,
    // gauges fill 20% faster than they used to, so each use hits a bit softer
    power: s.power * 0.8 * (1 + k * 0.1),
    amount: s.amount && (['bombs', 'megaBombs', 'circle', 'bombMaker', 'arrows', 'shuriken', 'escalate', 'aimTap', 'swipeBeam', 'meteor'].includes(s.kind) ? s.amount + Math.floor(k / 2) : Math.round(s.amount * (1 + k * 0.1))),
    size: s.size && s.size * (1 + k * 0.05),
    dur: s.dur && s.dur + k * 0.6,
  };
}
