import type { Meta } from '../core/save';
import type { Rarity, Style } from './meta';
import type { Mods } from './items';

/**
 * Weapons: owned by the whole account, one in use, whoever goes out: every hero can hold every weapon and fights the way it asks for (`style`). Copies of a weapon raise its
 * stars; there is nothing to pay. Strength = attack by rarity plus the weapon's own effect, both growing with the stars.
 */
export interface ArmDef { id: string; style: Style; rar: Rarity; name: string; mods: Partial<Mods>; /** length compared with the usual weapon of the style */ len: number }
const A = (id: string, style: Style, rar: Rarity, name: string, mods: Partial<Mods>, len = 1): ArmDef => ({ id, style, rar, name, mods, len });
/** Model: assets/arms/<id>.glb, grip at the origin, tip along +Y, one unit tall. Pictures: assets/arms/icons.json. */
export const ARMS: ArmDef[] = [
  A('28897c', 'sword', 'SSR', 'ルーンの大剣', { skill: 0.35, ready: 1 }),
  A('f12a0a', 'sword', 'SSR', '氷夜の大剣', { ice: 0.2, crit: 0.1 }),
  A('4bba1d', 'sword', 'SSR', '血薔薇の剣', { drain: 0.015, rage: 0.4 }),
  A('61983d', 'sword', 'SSR', '深淵の剣', { crit: 0.08, critDmg: 0.8 }),
  A('e53f00', 'sword', 'SSR', '紫電の機械剣', { crit: 0.1, chain: 3 }),
  A('cb3b3d', 'sword', 'SR', '炎の剣', { burn: 0.2 }),
  A('b731f5', 'sword', 'SR', '古代の氷剣', { ice: 0.18 }),
  A('9583b8', 'sword', 'SR', '氷の魔剣', { crit: 0.05, ice: 0.1 }),
  A('0b98e4', 'sword', 'SR', '水晶の剣', { skill: 0.22 }),
  A('5134d3', 'sword', 'SR', '蒼割れの大剣', { boss: 0.2 }),
  A('5134d3b', 'sword', 'SR', '溶岩の大剣', { boom: 0.12 }),
  A('b910e4', 'sword', 'SR', '紫水晶の剣', { cdr: 0.1 }),
  A('b91d50', 'sword', 'SR', '黒と黄の大剣', { aspd: 0.12 }),
  A('d3a1f4', 'sword', 'SR', '古王国の聖剣', { hp: 0.15 }),
  A('3f52be', 'sword', 'SR', '黒の魔剣', { critDmg: 0.5 }),
  A('931fed', 'sword', 'SR', '白銀の氷剣', { guard: 0.06, ice: 0.08 }),
  A('1176c4', 'sword', 'SR', '青水晶の剣', { regen: 0.006 }),
  A('3dff7f', 'sword', 'SR', '騎士の両手剣', { guard: 0.1 }),
  A('54d55f', 'sword', 'SR', '波刃の剣', { crit: 0.1 }),
  A('2a3381', 'sword', 'R', 'つぎはぎの剣', { basic: 0.12 }),
  A('0a2e5d', 'sword', 'R', 'ずんぐり剣', { hp: 0.06 }),
  A('1f2044', 'sword', 'SSR', '氷の光刀', { crit: 0.1, aspd: 0.2 }),
  A('85f4de', 'sword', 'SR', '氷晶の刀', { ice: 0.15 }),
  A('66b884', 'sword', 'SR', '白刃の刀', { crit: 0.1 }),
  A('7ee603', 'sword', 'SR', '紺の直刀', { aspd: 0.12 }),
  A('bee693', 'sword', 'R', '赤柄の刀', { crit: 0.05 }),
  A('35ab76', 'sword', 'SSR', '黒鴉の大鎌', { mob: 0.3, boom: 0.25 }, 1.15),
  A('d67ee1', 'sword', 'SR', '花飾りの大鎌', { mob: 0.25 }, 1.15),
  A('0c7496', 'sword', 'R', '古びた大鎌', { mob: 0.12 }, 1.15),
  A('f76dac', 'magic', 'SSR', '月光の杖', { skill: 0.25, cdr: 0.15 }),
  A('6236c2', 'magic', 'SSR', '毒蛇の杖', { skill: 0.3, dur: 0.3 }),
  A('3f58b8', 'magic', 'SSR', '石心の杖', { hp: 0.15, barrier: 10 }),
  A('e447d8', 'magic', 'SR', '金の月杖', { cdr: 0.1 }),
  A('a5918c', 'magic', 'SR', '蒼晶の杖', { ice: 0.15 }),
  A('371b07', 'magic', 'SR', '密林の緑玉杖', { boss: 0.2 }),
  A('a172d0', 'magic', 'SR', '銀の渦の杖', { skill: 0.22 }),
  A('be18e1', 'magic', 'SR', '紅玉の細杖', { drain: 0.01 }),
  A('e2c5a4', 'magic', 'SR', '緑玉の黒杖', { dur: 0.2 }),
  A('f27375', 'magic', 'SR', '霧晶の杖', { move: 0.1 }),
  A('0dfda2', 'magic', 'SR', '獣骨の杖', { stun: 0.07 }),
  A('8da607', 'magic', 'SR', '桃晶の杖', { hp: 0.15 }),
  A('428f67', 'magic', 'R', '若葉の杖', { regen: 0.003 }),
  A('3cd150', 'magic', 'R', 'つる巻きの杖', { skill: 0.12 }),
  A('be964c', 'magic', 'R', '枝の杖', { hp: 0.06 }),
  A('a461e2', 'magic', 'R', '死霊使いの杖', { dur: 0.1 }),
  A('5f68ed', 'magic', 'R', '青石の杖', { cdr: 0.05 }),
  A('6e1b81', 'magic', 'R', '桃玉の杖', { boss: 0.1 }),
  A('c5c231', 'bow', 'SSR', '機巧の翼弓・桃', { crit: 0.12, critDmg: 0.5 }),
  A('c5c231b', 'bow', 'SSR', '機巧の翼弓・黄', { crit: 0.1, chain: 3 }),
  A('c5c231d', 'bow', 'SSR', '機巧の翼弓・青', { ice: 0.2, aspd: 0.12 }),
  A('543509', 'bow', 'SR', '骨の弓', { boss: 0.2 }),
  A('e3b58d', 'bow', 'SR', '葉しげる弓', { regen: 0.006 }),
  A('3b290f', 'bow', 'SR', '紅の弓', { burn: 0.15 }),
  A('26eafd', 'bow', 'R', '宝玉の弓', { crit: 0.05 }),
  A('3b7a9f', 'bow', 'R', '羽飾りの弓', { move: 0.05 }),
  A('c3bfcd', 'bow', 'R', '曲線の木弓', { basic: 0.1 }),
  A('f051af', 'throw', 'SSR', '紅脈の短剣', { crit: 0.12, drain: 0.012 }),
  A('f74218', 'throw', 'SSR', '溶岩のなた', { burn: 0.25, boom: 0.2 }),
  A('c52fdd', 'throw', 'SR', '霜の翼短剣', { ice: 0.15 }),
  A('72ae97', 'throw', 'SR', '金縁の水晶刀', { gold: 0.25 }),
  A('a0bf95', 'throw', 'SR', '蒼紫の結晶短剣', { skill: 0.22 }),
  A('2f482d', 'throw', 'SR', '花つるの短剣', { drain: 0.01 }),
  A('c8cbe6', 'throw', 'R', 'けものの骨刀', { boss: 0.1 }),
  A('01db68', 'throw', 'R', '木彫りの短剣', { gold: 0.1 }),
  A('2046fe', 'throw', 'R', '石のなた', { stun: 0.03 }),
  A('456b38', 'throw', 'R', '赤柄の苦無', { aspd: 0.05 }),
  A('5674d7', 'throw', 'R', '毒の苦無', { mob: 0.12 }),
  A('8e47c2', 'throw', 'R', '投げナイフ', { crit: 0.04 }),
];
export const ARM = Object.fromEntries(ARMS.map((a) => [a.id, a])) as Record<string, ArmDef>;
/** What everybody starts with. */
export const FIRST_ARM: Record<Style, string> = { sword: '0a2e5d', magic: 'be964c', bow: 'c3bfcd', throw: '8e47c2' };
export const ARM_ATK: Record<Rarity, number> = { R: 0.1, SR: 0.22, SSR: 0.45 };
export const ARM_STARS = 5;
/** Spare copies one more star takes. */
export const ARM_COPIES = 5;
export interface OwnArm { star: number; /** spare copies */ n: number }

/** Counts and yes/no effects stay as they are; the rest grows by a tenth per star, attack by a fifth. */
const FIXED = new Set<keyof Mods>(['chain', 'barrier', 'ready', 'thorn', 'revive', 'mimic']);
export function armMods(id: string, star: number): Partial<Mods> {
  const d = ARM[id], o: Partial<Mods> = { atk: ARM_ATK[d.rar] * (1 + 0.2 * star) }; for (const k in d.mods) { const q = k as keyof Mods, v = d.mods[q]!; o[q] = (o[q] ?? 0) + (FIXED.has(q) ? v : v * (1 + 0.1 * star)); } return o;
}
const p = (v: number) => `${+(v * 100).toFixed(1)}%`;
const SAY: Partial<Record<keyof Mods, (v: number) => string>> = {
  hp: (v) => `最大HP +${p(v)}`, guard: (v) => `受けるダメージ -${p(v)}`, crit: (v) => `会心率 +${p(v)}`, critDmg: (v) => `会心ダメージ +${p(v)}`, cdr: (v) => `クールタイム -${p(v)}`, gold: (v) => `ゴールド +${p(v)}`,
  regen: (v) => `毎秒 HP ${p(v)}回復`, basic: (v) => `通常攻撃 +${p(v)}`, skill: (v) => `スキル +${p(v)}`, mob: (v) => `ザコへ +${p(v)}`, boss: (v) => `ボスへ +${p(v)}`, dur: (v) => `スキル時間 +${p(v)}`, drain: (v) => `たおすと HP ${p(v)}回復`,
  stun: (v) => `${p(v)}で気絶`, ice: (v) => `${p(v)}で凍結`, burn: (v) => `${p(v)}で燃焼`, boom: (v) => `たおすと ${p(v)}で爆発`, chain: (v) => `会心で 雷が${v}体に走る`, rage: (v) => `HPが減るほど攻撃 最大+${p(v)}`, barrier: (v) => `${v}秒ごとに 1回無効`, ready: () => '最初からスキルが使える',
  aspd: (v) => `攻撃スピード +${p(v)}`, move: (v) => `移動スピード +${p(v)}`,
};
/** The effects as short lines, without attack. */
export const armSay = (id: string, star: number) => { const m = armMods(id, star); return (Object.keys(ARM[id].mods) as (keyof Mods)[]).map((k) => SAY[k]!(m[k]!)); };

/** The weapon in use, and the way of fighting that comes with it. */
export const armOf = (m: Meta) => (m.arms[m.arm] && ARM[m.arm] ? m.arm : FIRST_ARM.sword);
export const styleOf = (m: Meta): Style => ARM[armOf(m)].style;
export const canStar = (m: Meta, id: string) => { const o = m.arms[id]; return !!o && o.star < ARM_STARS && o.n >= ARM_COPIES; };
export function addStar(m: Meta, id: string) { if (!canStar(m, id)) return false; const o = m.arms[id]; o.n -= ARM_COPIES; o.star++; return true; }
/** Copies that can still be used; what comes on top turns into gold. */
const room = (o: OwnArm) => (ARM_STARS - o.star) * ARM_COPIES - o.n;
export interface GotArm { id: string; isNew: boolean; gold: number }
const RANK: Record<Rarity, number> = { R: 0, SR: 1, SSR: 2 };
/** Add one weapon. A starting weapon in hand gives way to the first one of a higher rarity. */
export function gainArm(m: Meta, id: string, goldUnit: number): GotArm {
  const d = ARM[id], o = m.arms[id];
  if (!o) { m.arms[id] = { star: 0, n: 0 }; const now = armOf(m); if (Object.values(FIRST_ARM).includes(now) && RANK[d.rar] > RANK[ARM[now].rar]) m.arm = id; return { id, isNew: true, gold: 0 }; }
  if (room(o) > 0) { o.n++; return { id, isNew: false, gold: 0 }; }
  const gold = Math.round({ R: 60, SR: 250, SSR: 1600 }[d.rar] * goldUnit); m.gold += gold; return { id, isNew: false, gold };
}
export function rollArm(rar: Rarity) { const l = ARMS.filter((a) => a.rar === rar); return l[(Math.random() * l.length) | 0].id; }
/** Bosses drop weapons too: seldom, more often at the end of a chapter; better ones further on. */
export const ARM_DROP = 0.1, ARM_DROP_CHAPTER = 0.3;
export function dropArm(m: Meta, n: number, goldUnit: number): GotArm | null {
  if (Math.random() >= (n % 10 ? ARM_DROP : ARM_DROP_CHAPTER)) return null;
  const k = Math.min(1, (n - 1) / 60), r = Math.random(); return gainArm(m, rollArm(r < 0.005 + k * 0.015 ? 'SSR' : r < 0.12 + k * 0.18 ? 'SR' : 'R'), goldUnit);
}
/** Pieces of equipment that were weapons: each turns into a weapon of the same rarity, the hero's own style first. */
export const WAS_ARM: Record<string, Rarity> = { woodsword: 'R', dagger: 'R', sword: 'R', wand: 'R', bow: 'R', axe: 'R', venom: 'SR', goldbow: 'SR', hammer: 'SR', king: 'SSR', blast: 'SSR', storm: 'SSR', sage: 'SSR', berserk: 'SSR' };
export function swapArms(m: Meta, mine: Style): number {
  const all: Style[] = [mine, ...(['sword', 'magic', 'bow', 'throw'] as Style[]).filter((s) => s !== mine)], old = m.bag.filter((id) => WAS_ARM[id]).sort((a, b) => RANK[WAS_ARM[b]] - RANK[WAS_ARM[a]]);
  old.forEach((id, i) => { const a = Array.from({ length: 4 }, (_, k) => ARMS.find((d) => d.rar === WAS_ARM[id] && d.style === all[(i + k) % 4] && !m.arms[d.id])).find(Boolean); if (a) gainArm(m, a.id, 0); });
  m.bag = m.bag.filter((id) => !WAS_ARM[id]); m.worn = m.worn.map((id) => (WAS_ARM[id] ? '' : id)); return old.length;
}
