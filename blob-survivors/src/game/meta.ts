import { ENEMIES } from './data';
import type { WeaponId } from './data';

/**
 * Out-of-battle data: characters, skills (gacha), equipment, stages and their formulas.
 * Strength comes from rarity, level, duplicates (凸) and gear. Within one rarity every character has
 * the same total power; only the style of the normal attack differs.
 */
export type Rarity = 'R' | 'SR' | 'SSR';
export type Style = 'sword' | 'magic' | 'bow' | 'throw';
export const RARITY_MUL: Record<Rarity, number> = { R: 1, SR: 1.35, SSR: 1.8 };
export const MAX_STAR = 5, MAX_LV = 60;

export interface CharDef { id: string; name: string; title: string; rarity: Rarity; style: Style; color: string; line: string }
export const CHARS: CharDef[] = [
  { id: 'mint', name: 'ミント', title: '森のまほうつかい', rarity: 'SR', style: 'magic', color: '#8fd16a', line: 'いっしょに がんばろうね！' },
  { id: 'nene', name: 'ネネ', title: 'ねこみみナイフ使い', rarity: 'SR', style: 'throw', color: '#c9b8ff', line: 'すばやさなら まけないにゃ。' },
  { id: 'sora', name: 'ソラ', title: 'パーカーの剣士', rarity: 'SR', style: 'sword', color: '#9ec8ff', line: 'まとめて 切りはらう！' },
  { id: 'nagi', name: 'ナギ', title: '放課後のアーチャー', rarity: 'R', style: 'bow', color: '#ff9f6a', line: 'ねらった的は はずさないよ。' },
  { id: 'haruto', name: 'ハルト', title: '見習い剣士', rarity: 'R', style: 'sword', color: '#ffb47a', line: 'まだまだ 強くなれる！' },
  { id: 'yukino', name: 'ユキノ', title: 'ひかえめな魔法使い', rarity: 'R', style: 'magic', color: '#7fd0ff', line: 'えっと……魔法、いきます。' },
  { id: 'aoi', name: 'アオイ', title: '蒼光の射手', rarity: 'SSR', style: 'bow', color: '#4fe0ff', line: '光の矢で つらぬく。' },
  { id: 'lumina', name: 'ルミナ', title: '星のアイドル魔導士', rarity: 'SSR', style: 'magic', color: '#ffa8d8', line: 'きらきら、いっくよ〜！' },
  { id: 'nox', name: 'ノクス', title: '黒衣のエルフ騎士', rarity: 'SSR', style: 'sword', color: '#d0c0ff', line: '闇夜の剣を 見せてあげる。' },
];
export const CH = Object.fromEntries(CHARS.map((c) => [c.id, c])) as Record<string, CharDef>;

/** Normal attack per style. dps-equalised: melee hits a cone, ranged hits one (or pierces) from afar. */
export interface StyleDef { name: string; range: number; interval: number; mul: number; anim: 'sword' | 'spell' | 'throw'; prop: string }
export const STYLES: Record<Style, StyleDef> = {
  sword: { name: '剣（近接・範囲）', range: 1.9, interval: 0.8, mul: 1.0, anim: 'sword', prop: 'kk_sword_1handed' },
  magic: { name: '魔法（遠距離・追尾）', range: 7.0, interval: 0.95, mul: 1.15, anim: 'spell', prop: 'kk_wand' },
  bow: { name: '弓（遠距離・貫通）', range: 8.5, interval: 0.75, mul: 0.9, anim: 'spell', prop: 'kk_arrow_bow' },
  throw: { name: 'ナイフ（中距離・連射）', range: 5.5, interval: 0.5, mul: 0.62, anim: 'throw', prop: 'kk_dagger' },
};

export interface CharStats { hp: number; atk: number; def: number; cdr: number; crit: number }
export function charStats(id: string, lv: number, star: number): CharStats {
  const m = RARITY_MUL[CH[id].rarity] * (1 + 0.06 * (lv - 1)) * (1 + 0.1 * star);
  return { hp: Math.round(320 * m), atk: Math.round(20 * m), def: Math.round(5 * m), cdr: 0, crit: 0.05 };
}
export const lvCost = (lv: number) => Math.round(40 * Math.pow(lv, 1.35));

// ------------------------------------------------------------------ skills (the weapons, cast on demand)
export interface SkillDef { id: WeaponId; rarity: Rarity; cd: number; dur: number; burst: number; kind: string }
/** cd: recharge seconds. dur: active window. burst: the weapon's own fire interval is multiplied by this while active. */
export const SKILLS: SkillDef[] = [
  { id: 'star', rarity: 'R', cd: 9, dur: 3, burst: 0.35, kind: '追尾弾' },
  { id: 'knife', rarity: 'R', cd: 8, dur: 2.5, burst: 0.4, kind: '連射' },
  { id: 'bow', rarity: 'R', cd: 9, dur: 3, burst: 0.4, kind: '扇状射撃' },
  { id: 'axe', rarity: 'R', cd: 10, dur: 3, burst: 0.45, kind: '貫通' },
  { id: 'heart', rarity: 'SR', cd: 15, dur: 7, burst: 1, kind: '周回' },
  { id: 'slash', rarity: 'SR', cd: 9, dur: 2.4, burst: 0.4, kind: '周囲斬撃' },
  { id: 'ice', rarity: 'SR', cd: 11, dur: 3.5, burst: 0.4, kind: '氷結' },
  { id: 'potion', rarity: 'SR', cd: 12, dur: 3, burst: 0.4, kind: '炎上' },
  { id: 'friend', rarity: 'SR', cd: 16, dur: 8, burst: 0.6, kind: '召喚' },
  { id: 'thunder', rarity: 'SSR', cd: 12, dur: 3, burst: 0.35, kind: '連鎖雷' },
  { id: 'meteor', rarity: 'SSR', cd: 15, dur: 3.2, burst: 0.35, kind: '大爆発' },
  { id: 'book', rarity: 'SSR', cd: 15, dur: 8, burst: 1, kind: '周回' },
];
export const SK = Object.fromEntries(SKILLS.map((s) => [s.id, s])) as Record<WeaponId, SkillDef>;
/** Skill (weapon) level from duplicates: 0凸 = Lv1 … 5凸 = Lv8. */
export const skillLv = (star: number) => [1, 3, 4, 5, 7, 8][Math.min(5, star)];

// ------------------------------------------------------------------ equipment
export type Slot = 'weapon' | 'armor' | 'acc';
export type GearRarity = 'N' | Rarity;
export const GEAR_MUL: Record<GearRarity, number> = { N: 1, R: 1.5, SR: 2.2, SSR: 3.2 };
export const GEAR_NAMES: Record<Slot, Record<GearRarity, string>> = {
  weapon: { N: 'どうのつるぎ', R: 'はがねのつるぎ', SR: 'ミスリルブレード', SSR: '星詠みの聖剣' },
  armor: { N: 'かわのたて', R: 'てつのたて', SR: 'まもりの大盾', SSR: '天空の守護盾' },
  acc: { N: 'ガラスの指輪', R: 'ぎんの指輪', SR: 'ルビーのネックレス', SSR: '女神の首かざり' },
};
export const GEAR_ICON: Record<Slot, string> = { weapon: 'w_slash', armor: 'p_shield', acc: 'p_necklace' };
export const SLOT_JP: Record<Slot, string> = { weapon: 'ぶき', armor: 'ぼうぐ', acc: 'アクセ' };
export const GEAR_MAX = 20;
export interface Gear { uid: number; slot: Slot; rar: GearRarity; lv: number }
export function gearStats(g: Gear): Partial<CharStats> {
  const m = GEAR_MUL[g.rar] * (1 + 0.12 * (g.lv - 1));
  if (g.slot === 'weapon') return { atk: Math.round(6 * m) };
  if (g.slot === 'armor') return { hp: Math.round(70 * m), def: Math.round(2 * m) };
  return { atk: Math.round(3 * m), hp: Math.round(30 * m), cdr: Math.min(0.25, 0.025 * GEAR_MUL[g.rar] + 0.004 * (g.lv - 1)) };
}
export const gearCost = (g: Gear) => Math.round(30 * GEAR_MUL[g.rar] * Math.pow(g.lv, 1.3));
export const gearName = (g: Gear) => GEAR_NAMES[g.slot][g.rar];

// ------------------------------------------------------------------ stages
export interface Theme { name: string; ground: [string, string, string]; fog: number; trees: number; rocks: number; flowers: number; set: 'meadow' | 'forest' | 'rocky' | 'dusk' | 'pine' }
export const THEMES: Theme[] = [
  { name: '花の草原', ground: ['#a9dc8e', '#c4ec96', '#80c470'], fog: 0xffc2d8, trees: 0.12, rocks: 1, flowers: 1, set: 'meadow' },
  { name: 'まよいの森', ground: ['#7fbf72', '#94cf7c', '#5e9e5a'], fog: 0xc8e6c8, trees: 0.45, rocks: 0.6, flowers: 0.4, set: 'forest' },
  { name: '岩の荒れ野', ground: ['#d8c99a', '#e6d8aa', '#b8a678'], fog: 0xf2dcc0, trees: 0.04, rocks: 3, flowers: 0.15, set: 'rocky' },
  { name: '夕やけの丘', ground: ['#c9cf86', '#e0d890', '#a8b070'], fog: 0xffb89a, trees: 0.1, rocks: 1, flowers: 1.6, set: 'dusk' },
  { name: '霧の針葉樹林', ground: ['#9cc7a8', '#b6d8bd', '#7aa58a'], fog: 0xcfe0f0, trees: 0.35, rocks: 1.2, flowers: 0.3, set: 'pine' },
];
const NORMAL = ['Mushroom', 'Chicken', 'Pig', 'Bee', 'Penguin', 'Crab', 'Cactus', 'Ghost', 'Bat', 'Panda', 'Alien', 'Skull', 'Deer', 'GreenDemon', 'Alien_Tall', 'Demon'];
const BOSSES = ['Yeti', 'Tree', 'Cyclops', 'Cthulhu', 'YellowDragon'];
export interface StageDef { n: number; chapter: number; theme: Theme; quota: number; cap: number; rate: number; wave: number; hpMul: number; dmgMul: number; elite: number; types: string[]; boss: string; bossHp: number; bossScale: number; chapterBoss: boolean; gold: number; stones: number; field: number }
/** "1-2" style label: 10 stages per chapter. */
export const stageLabel = (n: number) => `${Math.ceil(n / 10)}-${((n - 1) % 10) + 1}`;
/** Difficulty curve: linear early, compounding later, so every chapter asks for more upgrades. */
export const difficulty = (k: number) => (1 + 0.3 * k) * Math.pow(1.035, k);
const LOOP = ['', ' II', ' III', ' IV', ' V'];
/**
 * Endless stages, 10 per chapter. A chapter keeps one theme and a monster line-up that grows during the
 * chapter; stage x-10 is the chapter boss. Hordes are big and individually soft: lots of one-hit kills.
 */
export function stage(n: number): StageDef {
  const k = n - 1, c = Math.floor(k / 10), s = k % 10, D = difficulty(k);
  const base = THEMES[c % THEMES.length], loop = Math.floor(c / THEMES.length);
  const theme = loop ? { ...base, name: base.name + (LOOP[loop] ?? ` ${loop + 1}`) } : base;
  const start = Math.min(c * 2 + Math.floor(s / 5), NORMAL.length - 6);
  const types = NORMAL.slice(start, start + 3 + Math.min(3, Math.floor(s / 3)));
  const chapterBoss = s === 9;
  const boss = chapterBoss ? ['Cyclops', 'Cthulhu', 'YellowDragon'][c % 3] : ['Yeti', 'Tree', 'Yeti', 'Cyclops', 'Tree', 'Cthulhu', 'Yeti', 'Tree', 'Cyclops'][(s + c) % 9];
  const bossTotal = 2600 * D * (chapterBoss ? 2.2 : 1);
  return {
    n, chapter: c + 1, theme, types, boss, chapterBoss,
    quota: Math.min(420, 80 + k * 7), cap: Math.min(240, 80 + k * 4), rate: Math.min(16, 7 + k * 0.15), wave: Math.min(36, 14 + k * 0.5),
    hpMul: 1.6 * D, dmgMul: 1.4 * (1 + 0.22 * k) * Math.pow(1.02, k), elite: Math.min(0.05, 0.012 + k * 0.001),
    bossHp: bossTotal / ENEMIES[boss].hp, bossScale: chapterBoss ? 1.2 : boss === 'YellowDragon' ? 1 : 0.9,
    gold: Math.round(100 + k * 45 + (chapterBoss ? 400 + c * 150 : 0)), stones: chapterBoss ? 200 : 60, field: 24,
  };
}

// ------------------------------------------------------------------ gacha
export const PULL1 = 300, PULL10 = 3000;
export const RATES: [Rarity, number][] = [['SSR', 0.04], ['SR', 0.21], ['R', 0.75]];
export function rollRarity(minSR = false): Rarity {
  const r = Math.random(); if (r < RATES[0][1]) return 'SSR'; if (r < RATES[0][1] + RATES[1][1] || minSR) return 'SR'; return 'R';
}

// ---------------------------------------------------------------- missions (one at a time, endless)
import type { Meta } from '../core/save';
export interface Mission { text: string; goal: number; cur: (m: Meta) => number; reward: number }
export function mission(i: number): Mission {
  const k = Math.floor(i / 5); const reward = Math.min(120, 30 + k * 10);
  switch (i % 5) {
    case 0: { const g = 300 * (k + 1) + k * k * 100; return { text: `敵を合計 ${g} 体たおす`, goal: g, cur: (m) => m.kills, reward }; }
    case 1: { const g = 2 + k * 2; return { text: `STAGE ${stageLabel(g)} をクリア`, goal: g, cur: (m) => m.cleared, reward }; }
    case 2: { const g = 3 + k * 3; return { text: `キャラを Lv.${g} まで育てる`, goal: g, cur: (m) => Math.max(...Object.values(m.chars).map((c) => c.lv)), reward }; }
    case 3: { const g = 1 + k * 5; return { text: `ガチャを合計 ${g} 回ひく`, goal: g, cur: (m) => m.pulls, reward }; }
    default: { const g = 2 + k; return { text: `そうびを +${g - 1} まで強化`, goal: g, cur: (m) => Math.max(1, ...m.gear.map((x) => x.lv)), reward }; }
  }
}
/** One number for "how strong": stats of the sortie character plus its skills. */
export function combatPower(st: { hp: number; atk: number; def: number; cdr: number }, skillStars: number[]) {
  return Math.round(st.atk * 40 + st.hp * 2 + st.def * 30 + st.cdr * 2000 + skillStars.reduce((a, s) => a + 300 + skillLv(s) * 150, 0));
}
