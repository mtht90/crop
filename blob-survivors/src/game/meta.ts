import { BOSS_KIT, ENEMIES } from './data';
import type { WeaponId } from './data';
import { modPower, modsOf } from './items';
import { SIG_MUL, sigTier } from './sigdata';
import { UP_GROW, type Ups } from './upgrades';

/**
 * Out-of-battle data: characters, skills (gacha), equipment, stages and their formulas.
 * Strength comes from the upgrades shared by all heroes (upgrades.ts), rarity, duplicates (+1 … +15) and gear. Within one rarity every character has
 * the same total power.
 */
export type Rarity = 'R' | 'SR' | 'SSR';
/** How a weapon is swung: in one hand, or a big one in both. */
export type Style = 'sword' | 'heavy';
export const RARITY_MUL: Record<Rarity, number> = { R: 1, SR: 1.35, SSR: 1.8 };
/** Characters, skills and weapons: every copy of something owned makes it one step stronger (`star`: +1 … +15). */
export const MAX_STAR = 15;

export interface CharDef { id: string; name: string; title: string; rarity: Rarity; color: string; line: string }
export const CHARS: CharDef[] = [
  { id: 'mint', name: 'ミント', title: '森のまほうつかい', rarity: 'SR', color: '#8fd16a', line: 'いっしょに がんばろうね！' },
  { id: 'nene', name: 'ネネ', title: 'ねこみみナイフ使い', rarity: 'SR', color: '#c9b8ff', line: 'すばやさなら まけないにゃ。' },
  { id: 'sora', name: 'ソラ', title: 'パーカーの剣士', rarity: 'SR', color: '#9ec8ff', line: 'まとめて 切りはらう！' },
  { id: 'nagi', name: 'ナギ', title: '放課後のアーチャー', rarity: 'R', color: '#ff9f6a', line: 'ねらった的は はずさないよ。' },
  { id: 'haruto', name: 'ハルト', title: '見習い剣士', rarity: 'R', color: '#ffb47a', line: 'まだまだ 強くなれる！' },
  { id: 'yukino', name: 'ユキノ', title: 'ひかえめな魔法使い', rarity: 'R', color: '#7fd0ff', line: 'えっと……魔法、いきます。' },
  { id: 'aoi', name: 'アオイ', title: '蒼光の射手', rarity: 'SSR', color: '#4fe0ff', line: '光の矢で つらぬく。' },
  { id: 'lumina', name: 'ルミナ', title: '星のアイドル魔導士', rarity: 'SSR', color: '#ffa8d8', line: 'きらきら、いっくよ〜！' },
  { id: 'nox', name: 'ノクス', title: '黒衣のエルフ騎士', rarity: 'SSR', color: '#d0c0ff', line: '闇夜の剣を 見せてあげる。' },
  { id: 'kuroha', name: 'クロハ', title: '路地裏のはぐれ剣士', rarity: 'R', color: '#6f8cff', line: '……べつに、ひまだっただけ。' },
  { id: 'leaf', name: 'リーフ', title: '森ガス研究員', rarity: 'R', color: '#7fd98a', line: 'この試作品、投げていい？' },
  { id: 'gabu', name: 'ガブ', title: 'ほね柄きょうりゅう', rarity: 'SR', color: '#3fa8ff', line: 'がおー！ まるかじりだぞ！' },
  { id: 'mofi', name: 'モフィ', title: 'げんこつうさぎの魔術師', rarity: 'SR', color: '#ff8f9c', line: 'まほうも パンチも とくいなの。' },
  { id: 'buzz', name: 'バズ', title: 'はちみつドラゴン', rarity: 'SR', color: '#ffd23f', line: 'ぶんぶん！ 針の矢 いくよ！' },
  { id: 'yura', name: 'ユラ', title: 'ねむらない夢追い人', rarity: 'SR', color: '#a88cff', line: 'ぐるぐる……目が さめちゃった。' },
  { id: 'piko', name: 'ピコ', title: '電波天使DJ', rarity: 'SR', color: '#ff8fc8', line: 'ボリューム、最大で いこっか！' },
  { id: 'tica', name: 'ティカ', title: '星釣りの宇宙っ子', rarity: 'SR', color: '#6fd4ff', line: 'おさかなアンテナ、感度よし！' },
  { id: 'yomi', name: 'ヨミ', title: '鎖の一つ目悪魔', rarity: 'SR', color: '#ff5a5a', line: 'きみの運命、のぞいてあげる。' },
  { id: 'ren', name: 'レン', title: '背負い刀の旅剣士', rarity: 'R', color: '#5fa8e8', line: '一歩ずつ、強くなる。' },
  { id: 'riri', name: 'リリ', title: '夕焼け髪の弓使い', rarity: 'SR', color: '#ff9a4a', line: 'つぎの町まで 競争だよ！' },
  { id: 'miya', name: 'ミヤ', title: 'くろねこ剣客', rarity: 'SR', color: '#ffc94a', line: 'おひるねの じゃま、しないで。' },
  { id: 'meri', name: 'メリ', title: 'まきづのの若葉魔女', rarity: 'R', color: '#b6d96a', line: 'ふわぁ……芽が でてきたよ。' },
  { id: 'roro', name: 'ロロ', title: 'イルカ尾の機械技師', rarity: 'SR', color: '#4fd68a', line: 'こわれたら 直してあげる！' },
  { id: 'seres', name: 'セレス', title: '白銀の姫騎士', rarity: 'SR', color: '#8f7ae8', line: '白銀の剣に かけて、守ります。' },
  { id: 'jin', name: 'ジン', title: '灰衣の傭兵', rarity: 'R', color: '#8fb4d8', line: '報酬ぶんは はたらく。' },
  { id: 'pote', name: 'ポテ', title: 'はぐれガンマンいも', rarity: 'R', color: '#ff8a4a', line: 'ほくほくに してやるぜ！' },
];
export const CH = Object.fromEntries(CHARS.map((c) => [c.id, c])) as Record<string, CharDef>;

/** Normal attack per way of swinging; the motions, timing and damage per hit are in moves.ts (equal damage per second). `guard`: share of damage taken, as heroes fight up close. */
export interface StyleDef { range: number; guard: number }
export const STYLES: Record<Style, StyleDef> = { sword: { range: 1.9, guard: 0.45 }, heavy: { range: 2.05, guard: 0.45 } };

export interface CharStats { hp: number; atk: number; def: number; cdr: number; crit: number }
export function charStats(id: string, up: Ups, star: number): CharStats {
  const r = RARITY_MUL[CH[id].rarity] * (1 + 0.1 / 3 * star);
  return { hp: 320 * r * Math.pow(UP_GROW, up.hp), atk: 20 * r * Math.pow(UP_GROW, up.atk), def: 5 * r * (1 + 0.015 * up.hp), cdr: 0, crit: 0.05 };
}
/** Gold inflation: what a stage pays grows at the same pace as what the next levels cost. */
/** From chapter 5 on gold climbs faster: that keeps the later chapters playable up to chapter 100 (1.135 alone falls behind the monsters). */
export const goldScale = (cleared: number) => Math.pow(1.135, Math.max(0, cleared)) * Math.exp(0.012 * Math.max(0, cleared - 40) + 0.016 * Math.max(0, cleared - 50));

// ------------------------------------------------------------------ skills (the weapons, cast on demand)
export interface SkillDef { id: WeaponId; rarity: Rarity; cd: number; dur: number; burst: number; kind: string }
/** cd: recharge seconds. dur: active window. burst: the weapon's own fire interval is multiplied by this while active. */
export const SKILLS: SkillDef[] = [
  { id: 'star', rarity: 'R', cd: 9, dur: 3, burst: 0.35, kind: '追尾弾' },
  { id: 'knife', rarity: 'R', cd: 8, dur: 2.5, burst: 0.4, kind: '連射' },
  { id: 'bow', rarity: 'R', cd: 9, dur: 3, burst: 0.4, kind: '扇状射撃' },
  { id: 'axe', rarity: 'R', cd: 10, dur: 3, burst: 0.45, kind: '貫通' },
  { id: 'claw', rarity: 'R', cd: 8, dur: 1.9, burst: 1, kind: '連撃' },
  { id: 'wave', rarity: 'R', cd: 9, dur: 1.6, burst: 1, kind: '飛ぶ斬撃' },
  { id: 'heal', rarity: 'R', cd: 18, dur: 1.5, burst: 1, kind: '回復' },
  { id: 'heart', rarity: 'SR', cd: 15, dur: 7, burst: 1, kind: '周回' },
  { id: 'slash', rarity: 'SR', cd: 9, dur: 2.4, burst: 0.4, kind: '周囲斬撃' },
  { id: 'ice', rarity: 'SR', cd: 11, dur: 3.5, burst: 0.4, kind: '氷結' },
  { id: 'potion', rarity: 'SR', cd: 12, dur: 3, burst: 0.4, kind: '炎上' },
  { id: 'friend', rarity: 'SR', cd: 16, dur: 8, burst: 0.6, kind: '召喚' },
  { id: 'dash', rarity: 'SR', cd: 11, dur: 1.7, burst: 1, kind: '突進' },
  { id: 'quake', rarity: 'SR', cd: 12, dur: 1.2, burst: 1, kind: '大衝撃' },
  { id: 'tornado', rarity: 'SR', cd: 13, dur: 1, burst: 1, kind: '吸引' },
  { id: 'thunder', rarity: 'SR', cd: 12, dur: 3, burst: 0.35, kind: '連鎖雷' },
  { id: 'meteor', rarity: 'SSR', cd: 15, dur: 3.2, burst: 0.35, kind: '大爆発' },
  { id: 'book', rarity: 'SR', cd: 15, dur: 8, burst: 1, kind: '周回' },
  { id: 'laser', rarity: 'SSR', cd: 14, dur: 2.2, burst: 1, kind: '極太光線' },
  { id: 'hole', rarity: 'SSR', cd: 16, dur: 1, burst: 1, kind: '吸引・爆発' },
];
/** Skill slots: the first is free, the rest are bought with stones, each dearer than the last. */
export const SLOT_COST = [0, 100, 300, 800], MAX_SLOTS = SLOT_COST.length;
export const SK = Object.fromEntries(SKILLS.map((s) => [s.id, s])) as Record<WeaponId, SkillDef>;
/** Inner level of a skill (more bullets, wider …) from its plus: +0 = 1 … +15 = 8. In between every step adds to its damage. */
export const skillLv = (star: number) => [1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 7, 7, 8, 8][Math.min(MAX_STAR, star)];
export const skillMul = (star: number) => 1 + 0.02 * star;

/** Final stats of a character: upgrades and plus, then the account's equipment and weapon. */
export function fullStats(m: Meta, id: string, up: Ups = m.up): CharStats {
  const s = charStats(id, up, m.chars[id]?.star ?? 0), o = modsOf(m);
  s.atk *= 1 + o.atk; s.hp = Math.round(s.hp * (1 + o.hp)); s.def = Math.round(s.def); s.cdr += o.cdr; s.crit += o.crit; return s;
}

// ------------------------------------------------------------------ stages
export interface Theme { name: string; ground: [string, string, string]; fog: number; trees: number; rocks: number; flowers: number; /** kind of trees */ set: 'meadow' | 'forest' | 'rocky' | 'dusk' | 'pine' | 'bare'; /** light, floor and models, see world/scenery.ts */ look: string }
export const THEMES: Theme[] = [
  { name: '花の草原', ground: ['#a9dc8e', '#c4ec96', '#80c470'], fog: 0xffc2d8, trees: 0.12, rocks: 1, flowers: 1, set: 'meadow', look: 'meadow' },
  { name: 'きらめく海辺', ground: ['#f2e0b0', '#faecc6', '#e6cf98'], fog: 0xc8f0ff, trees: 0, rocks: 0.6, flowers: 0.3, set: 'bare', look: 'beach' },
  { name: 'まよいの森', ground: ['#7fbf72', '#94cf7c', '#5e9e5a'], fog: 0xc8e6c8, trees: 0.45, rocks: 0.6, flowers: 0.4, set: 'forest', look: 'forest' },
  { name: '桜の里', ground: ['#b8dc98', '#d2eca8', '#94c880'], fog: 0xffd4e6, trees: 0.16, rocks: 0.6, flowers: 1, set: 'meadow', look: 'sakura' },
  { name: '岩の荒れ野', ground: ['#d8c99a', '#e6d8aa', '#b8a678'], fog: 0xf2dcc0, trees: 0.04, rocks: 3, flowers: 0.15, set: 'rocky', look: 'rocky' },
  { name: '黄金の砂漠', ground: ['#f0d08c', '#f8dfa4', '#e0b870'], fog: 0xffe4b0, trees: 0, rocks: 1, flowers: 0, set: 'bare', look: 'desert' },
  { name: '夕やけの丘', ground: ['#cfd894', '#e6e4a6', '#b2c07c'], fog: 0xffb89a, trees: 0.1, rocks: 1, flowers: 1.6, set: 'dusk', look: 'dusk' },
  { name: '夜の花畑', ground: ['#93acd8', '#aac2e6', '#7e96cc'], fog: 0xb0b2ec, trees: 0.14, rocks: 0.6, flowers: 2, set: 'dusk', look: 'night' },
  { name: 'しずかな針葉樹林', ground: ['#9cc7a8', '#b6d8bd', '#7aa58a'], fog: 0xcfe0f0, trees: 0.35, rocks: 1.2, flowers: 0.3, set: 'pine', look: 'pine' },
  { name: 'しろい雪原', ground: ['#e6f0fa', '#f6fbff', '#cfe0f2'], fog: 0xe4f2ff, trees: 0.2, rocks: 0.8, flowers: 0, set: 'pine', look: 'snow' },
];
/** HP and damage of the monsters the difficulty curve was tuned with; every line-up is scaled to match them on average. */
const REF_HP = [9, 7, 14, 6, 16, 22, 26, 18, 10, 46, 34, 30, 40, 70, 62, 110], REF_DMG = [6, 5, 8, 5, 8, 9, 10, 8, 6, 12, 11, 12, 12, 15, 14, 18];
/**
 * Chapters 1-5, one per theme: monsters in order of appearance, ordinary bosses from weakest to strongest looking,
 * x-5 boss, x-10 boss. The bosses grow from goblins and mushrooms to knights, golems and the dragon.
 */
const CAST: { mobs: string[]; boss: string[]; mid: string; chapter: string }[] = [
  { mobs: ['PotPlant', 'Slime', 'Backstabber', 'ZombieSquirrel', 'Rat', 'GobBandit', 'SpikeShroom', 'Boar', 'GobCook'], boss: ['MushBoss', 'BoarRider', 'GobKnight', 'RoosterHero'], mid: 'GobCommander', chapter: 'GobKing' },
  { mobs: ['Wolf', 'EarBat', 'MushMerchant', 'Beetle', 'SpikeShroom', 'GobShaman', 'ZombieSquirrel', 'WolfRider', 'Stalker'], boss: ['Tree', 'Yeti', 'ForestGiant', 'Cthulhu', 'Ogre', 'BuffWolf'], mid: 'OrcBerserk', chapter: 'SpiderQueen' },
  { mobs: ['CrabEarth', 'Scorpion', 'CrabFire', 'ArmorBoar', 'Cactus', 'Orc', 'WolfRider'], boss: ['Cyclops', 'MagmaHound', 'AxeOrc', 'SandGolem', 'YellowDragon', 'RockGolem', 'RedWyvern', 'BladeMino'], mid: 'Minotaur', chapter: 'FireDrake' },
  { mobs: ['SkelSoldier', 'EarBat', 'SkelMage', 'SkelWarrior', 'Stalker', 'SkelCaptain', 'Cerberus', 'SkeletonBow', 'Outlaw'], boss: ['BoneGolem', 'ScytheWolf', 'UndeadMage', 'UndeadMino', 'SkelGeneral', 'ClawCherub', 'NightWyvern'], mid: 'BullKnight', chapter: 'BoneLord' },
  { mobs: ['CrabWater', 'Wolf', 'Triton', 'WolfRider', 'SkelCaptain', 'Orc', 'Cerberus'], boss: ['SnowBrute', 'GolemStone', 'Naga', 'DarkGolem', 'FrostDragon', 'GolemFire', 'EmberDragon'], mid: 'GolemIce', chapter: 'RedDragon' },
];
/** From chapter 6 only the imposing ones are left; every fifth chapter ends with the dragon. */
const HIGH = ['Ogre', 'SkelGeneral', 'AxeOrc', 'SnowBrute', 'OrcBerserk', 'ScytheWolf', 'GobKing', 'BoneGolem', 'MagmaHound', 'RockGolem', 'Minotaur', 'RedWyvern', 'SandGolem', 'UndeadMino', 'SpiderQueen', 'Naga', 'UndeadMage', 'ClawCherub', 'BullKnight', 'FrostDragon', 'GolemStone', 'BladeMino', 'DarkGolem', 'NightWyvern', 'FireDrake', 'ForestGiant', 'EmberDragon', 'BuffWolf'];
const LATE_MID = ['BullKnight', 'GolemFire', 'Minotaur', 'DarkGolem', 'GolemIce'], LATE = ['BoneLord', 'FireDrake', 'GolemFire', 'BoneLord', 'RedDragon'];
/** How mighty bosses look, 0-4: burning rim, tint and size. Rises at chapters 6, 16, 36 and 66. */
export const bossTier = (c: number) => c < 5 ? 0 : c < 15 ? 1 : c < 35 ? 2 : c < 65 ? 3 : 4;
export const MAX_STAGE = 1000; // 100-10
export interface StageDef { n: number; chapter: number; theme: Theme; quota: number; cap: number; rate: number; wave: number; hpMul: number; dmgMul: number; /** multipliers for this line-up */ mobHp: number; mobDmg: number; elite: number; types: string[]; boss: string; tier: number; bossHp: number; bossScale: number; chapterBoss: boolean; midBoss: boolean; spd: number; haste: number; power: number; gold: number; stones: number; field: number }
/** Multipliers that bring a line-up to the strength the curve was tuned with (chapter index c, stage index s in it). */
export function mobScale(types: string[], c: number, s: number, hpMul: number, dmgMul: number) {
  const r0 = Math.min(c * 2 + Math.floor(s / 5), REF_HP.length - 6), avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, ref = (a: number[]) => avg(a.slice(r0, r0 + 3 + Math.min(3, Math.floor(s / 3))));
  return { mobHp: hpMul * ref(REF_HP) / avg(types.map((t) => ENEMIES[t].hp)), mobDmg: dmgMul * ref(REF_DMG) / avg(types.map((t) => ENEMIES[t].dmg)) };
}
/** "1-2" style label: 10 stages per chapter. */
/** The treasure monster of a stage: the two chests take turns. */
export const treasure = (n: number) => n % 2 ? 'Mimic' : 'ChestMimic';
/** Every model a stage can put on the field. */
export const stageCast = (S: StageDef) => [...new Set([...S.types, S.boss, treasure(S.n), ...(BOSS_KIT[S.boss]?.call ?? [])])];
export const stageLabel = (n: number) => `${Math.ceil(n / 10)}-${((n - 1) % 10) + 1}`;
/**
 * Difficulty curve. Monsters, gold and upgrade costs all compound, so the pressure stays the same however far
 * she gets: inside a chapter spending the gold keeps up, x-5 (mid boss) and x-10 (chapter boss) stand clearly
 * above the curve and usually take a few tries and upgrades (checked with an economy model and headless fights).
 */
export const difficulty = (k: number, lin = 0.25) => (1 + lin * k) * Math.pow(1.118, k);
/** The stages climb very steeply from chapter 3 to 6 (25 times the curve above in the end), then keep climbing faster than it. Expeditions keep the plain curve. */
const SURGE = [20, 40, 0.08, 0.006];
export const surge = (k: number) => { const x = Math.max(0, k - SURGE[0]), y = Math.min(x, SURGE[1]); return Math.exp(SURGE[2] * y + SURGE[3] * (x - y)); };
/** The stage index whose monsters are as strong as the plain curve at k: what an expedition floor is worth. */
export function likeStage(k: number) {
  const x = k - SURGE[0], g = Math.log(1.118), a = 1 + SURGE[2] / g, b = 1 + SURGE[3] / g; if (x <= 0) return k;
  return SURGE[0] + (x <= SURGE[1] * a ? x / a : SURGE[1] + (x - SURGE[1] * a) / b);
}
const LOOP = ['', ' II', ' III', ' IV', ' V'];
/**
 * 1000 stages (100-10 is the last one for now), 10 per chapter. A chapter keeps one theme and a monster line-up that grows during the
 * chapter; stage x-10 is the chapter boss. Packs stay small enough that she can always move and fight.
 */
export function stage(n: number): StageDef {
  const k = n - 1, c = Math.floor(k / 10), s = k % 10, tough = (s === 9 ? 1.6 : s === 4 ? 1.4 : 1) * surge(k);
  const base = THEMES[c % THEMES.length], loop = Math.floor(c / CAST.length), again = Math.floor(c / THEMES.length);
  const theme = again ? { ...base, name: base.name + (LOOP[again] ?? ` ${again + 1}`) } : base;
  const cast = CAST[c % CAST.length], size = 3 + Math.min(2, Math.floor(s / 3)), from = Math.round(s / 9 * (cast.mobs.length - size));
  const types = cast.mobs.slice(from, from + size);
  if (loop) types.push(CAST[(c + 2) % CAST.length].mobs[3 + (s % 4)]); // later rounds borrow from another field
  const chapterBoss = s === 9;
  const boss = chapterBoss ? (loop ? LATE[c % 5] : cast.chapter) : s === 4 ? (loop ? LATE_MID[c % 5] : cast.mid) : loop ? HIGH[((c - 5) * 4 + Math.floor(s / 2)) % HIGH.length] : cast.boss[Math.floor((s > 4 ? s - 1 : s) * cast.boss.length / 8)];
  const tier = bossTier(c), grow = 1 + Math.min(0.3, c * 0.02 + tier * 0.04);
  const hpMul = 1.6 * difficulty(k) * tough, dmgMul = 0.84 * difficulty(k, 0.2) * tough;
  return {
    ...mobScale(types, c, s, hpMul, dmgMul),
    n, chapter: c + 1, theme, types, boss, tier, chapterBoss,
    quota: Math.min(90, 40 + k * 2), cap: Math.min(52, 26 + Math.floor(k * 0.8)), rate: Math.min(6, 3 + k * 0.05), wave: Math.min(14, 6 + Math.floor(k * 0.15)),
    hpMul, dmgMul, spd: Math.min(1.35, 1 + k * 0.008), haste: Math.min(1.55, 1 + k * 0.015), power: recPower(hpMul, dmgMul, k), elite: Math.min(0.05, 0.012 + k * 0.001),
    midBoss: s === 4, bossHp: 730 * hpMul / ENEMIES[boss].hp, bossScale: (chapterBoss ? 1.22 : s === 4 ? 1.05 : 0.86 + s * 0.012) * grow,
    gold: Math.round(72 * goldScale(k) * (chapterBoss ? 6 : s === 4 ? 3 : 1.5)), stones: chapterBoss ? 300 : s === 4 ? 120 : 60, field: 24,
  };
}

// ------------------------------------------------------------------ gacha
export const PULL1 = 300, PULL10 = 3000;
export const RATES: [Rarity, number][] = [['SSR', 0.015], ['SR', 0.21], ['R', 0.775]];
export function rollRarity(): Rarity {
  const r = Math.random(); if (r < RATES[0][1]) return 'SSR'; if (r < RATES[0][1] + RATES[1][1]) return 'SR'; return 'R';
}

// ---------------------------------------------------------------- missions (one at a time, endless)
import type { Meta } from '../core/save';
export interface Mission { text: string; goal: number; cur: (m: Meta) => number; reward: number }
export function mission(i: number): Mission {
  const k = Math.floor(i / 5); const reward = Math.min(150, 50 + k * 10);
  switch (i % 5) {
    case 0: { const g = 150 * (k + 1) + k * k * 50; return { text: `敵を合計 ${g} 体たおす`, goal: g, cur: (m) => m.kills, reward }; }
    case 1: { const g = Math.min(MAX_STAGE, 2 + k * 2); return { text: `STAGE ${stageLabel(g)} をクリア`, goal: g, cur: (m) => m.cleared, reward }; }
    case 2: { const g = 10 + k * 12; return { text: `攻撃力を Lv.${g} まで強化`, goal: g, cur: (m) => m.up.atk, reward }; }
    case 3: { const g = 1 + k * 5; return { text: `ガチャを合計 ${g} 回ひく`, goal: g, cur: (m) => m.pulls, reward }; }
    default: { const g = 10 + k * 12; return { text: `バトルを合計 ${g} 回する`, goal: g, cur: (m) => m.runs, reward }; }
  }
}
/** One number for "how strong": the geometric mean of damage output (ATK, skills) and staying power (HP, defence). A bare R character without upgrades is about 1,000. */
export function combatPower(st: { hp: number; atk: number; def: number; cdr: number }, skills: { id: WeaponId; star: number }[], m: Meta) {
  const [hit, stay] = modPower(modsOf(m));
  const sk = (skills.reduce((a, s) => a + ({ R: 0.25, SR: 0.32, SSR: 0.4 })[SK[s.id].rarity] * (1 + 0.15 * (skillLv(s.star) - 1)) * skillMul(s.star), 0) + { R: 0.35, SR: 0.42, SSR: 0.5 }[CH[m.party].rarity] * SIG_MUL[sigTier(m.chars[m.party]?.star ?? 0)]) / (1 - Math.min(0.4, st.cdr));
  return Math.round(1000 * Math.sqrt(st.atk / 20 * hit * (1 + sk) * st.hp / 320 * stay * (100 + st.def * 4) / 120));
}
/** Recommended power of stage index k: the same scale, from monster toughness and damage. Defence also grows with level and inflates the number without adding damage, so that part is added back. */
export function recPower(hpMul: number, dmgMul: number, k: number) {
  const def = 5 * (1 + 0.06 * (1.75 * k + 14)), p = 1100 * Math.sqrt(hpMul / 1.6 * dmgMul / 0.84 * (100 + 4 * def) / 120); const q = Math.pow(10, Math.floor(Math.log10(p)) - 1); return Math.round(p / q) * q;
}
