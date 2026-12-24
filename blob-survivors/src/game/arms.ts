import type { Meta } from '../core/save';
import type { Rarity, Style } from './meta';
import type { Mods } from './items';

/**
 * Weapons: swords, owned by the whole account, one in use, whoever goes out. Copies of a weapon raise its
 * stars; there is nothing to pay. Strength = attack by rarity plus the weapon's own effect, both growing with the stars.
 */
export interface ArmDef { id: string; style: Style; rar: Rarity; name: string; mods: Partial<Mods>; /** length compared with the usual weapon of the style */ len: number }
const A = (id: string, style: Style, rar: Rarity, name: string, mods: Partial<Mods>, len = 1): ArmDef => ({ id, style, rar, name, mods, len });
/** Model: assets/arms/<id>.glb, grip at the origin, tip along +Y, one unit tall. Pictures: assets/arms/icons.json. */
export const ARMS: ArmDef[] = [
  A('28897c', 'heavy', 'SSR', 'ルーンの大剣', { skill: 0.35, ready: 1 }),
  A('f12a0a', 'heavy', 'SSR', '氷夜の大剣', { ice: 0.2, crit: 0.1 }),
  A('4bba1d', 'sword', 'SSR', '血薔薇の剣', { drain: 0.015, rage: 0.4 }),
  A('61983d', 'sword', 'SSR', '深淵の剣', { crit: 0.08, critDmg: 0.8 }),
  A('e53f00', 'heavy', 'SSR', '紫電の機械剣', { crit: 0.1, chain: 3 }),
  A('cb3b3d', 'sword', 'SR', '炎の剣', { burn: 0.2 }),
  A('b731f5', 'sword', 'SR', '古代の氷剣', { ice: 0.18 }),
  A('9583b8', 'sword', 'SR', '氷の魔剣', { crit: 0.05, ice: 0.1 }),
  A('0b98e4', 'sword', 'SR', '水晶の剣', { skill: 0.22 }),
  A('5134d3', 'heavy', 'SR', '蒼割れの大剣', { boss: 0.2 }),
  A('5134d3b', 'heavy', 'SR', '溶岩の大剣', { boom: 0.12 }),
  A('b910e4', 'sword', 'SR', '紫水晶の剣', { cdr: 0.1 }),
  A('b91d50', 'heavy', 'SR', '黒と黄の大剣', { aspd: 0.12 }),
  A('d3a1f4', 'heavy', 'SR', '古王国の聖剣', { hp: 0.15 }),
  A('3f52be', 'sword', 'SR', '黒の魔剣', { critDmg: 0.5 }),
  A('931fed', 'sword', 'SR', '白銀の氷剣', { guard: 0.06, ice: 0.08 }),
  A('1176c4', 'sword', 'SR', '青水晶の剣', { regen: 0.006 }),
  A('3dff7f', 'heavy', 'SR', '騎士の両手剣', { guard: 0.1 }),
  A('54d55f', 'sword', 'SR', '波刃の剣', { crit: 0.1 }),
  A('2a3381', 'sword', 'R', 'つぎはぎの剣', { basic: 0.12 }),
  A('0a2e5d', 'sword', 'R', 'ずんぐり剣', { hp: 0.06 }),
  A('1f2044', 'sword', 'SSR', '氷の光刀', { crit: 0.1, aspd: 0.2 }),
  A('85f4de', 'sword', 'SR', '氷晶の刀', { ice: 0.15 }),
  A('66b884', 'sword', 'SR', '白刃の刀', { crit: 0.1 }),
  A('7ee603', 'sword', 'SR', '紺の直刀', { aspd: 0.12 }),
  A('bee693', 'sword', 'R', '赤柄の刀', { crit: 0.05 }),
  A('35ab76', 'heavy', 'SSR', '黒鴉の大鎌', { mob: 0.3, boom: 0.25 }, 1.08),
  A('d67ee1', 'heavy', 'SR', '花飾りの大鎌', { mob: 0.25 }, 1.08),
  A('0c7496', 'heavy', 'R', '古びた大鎌', { mob: 0.12 }, 1.08),
];
export const ARM = Object.fromEntries(ARMS.map((a) => [a.id, a])) as Record<string, ArmDef>;
/** What everybody starts with. */
export const FIRST_ARM = '0a2e5d';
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
export const armOf = (m: Meta) => (m.arms[m.arm] && ARM[m.arm] ? m.arm : FIRST_ARM);
export const styleOf = (m: Meta): Style => ARM[armOf(m)].style;
export const canStar = (m: Meta, id: string) => { const o = m.arms[id]; return !!o && o.star < ARM_STARS && o.n >= ARM_COPIES; };
export function addStar(m: Meta, id: string) { if (!canStar(m, id)) return false; const o = m.arms[id]; o.n -= ARM_COPIES; o.star++; return true; }
/** Copies that can still be used; what comes on top turns into gold. */
const room = (o: OwnArm) => (ARM_STARS - o.star) * ARM_COPIES - o.n;
export interface GotArm { id: string; isNew: boolean; gold: number }
const RANK: Record<Rarity, number> = { R: 0, SR: 1, SSR: 2 };
/** Add one weapon. The starting sword gives way to the first one of a higher rarity. */
export function gainArm(m: Meta, id: string, goldUnit: number): GotArm {
  const d = ARM[id], o = m.arms[id];
  if (!o) { m.arms[id] = { star: 0, n: 0 }; const now = armOf(m); if (now === FIRST_ARM && RANK[d.rar] > RANK[ARM[now].rar]) m.arm = id; return { id, isNew: true, gold: 0 }; }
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
/** The first sword of a rarity that is not owned yet. */
const unowned = (m: Meta, rar: Rarity) => ARMS.find((d) => d.rar === rar && !m.arms[d.id])?.id;
/** Pieces of equipment that were weapons: each turns into a sword of the same rarity. */
export const WAS_ARM: Record<string, Rarity> = { woodsword: 'R', dagger: 'R', sword: 'R', wand: 'R', bow: 'R', axe: 'R', venom: 'SR', goldbow: 'SR', hammer: 'SR', king: 'SSR', blast: 'SSR', storm: 'SSR', sage: 'SSR', berserk: 'SSR' };
export function swapArms(m: Meta): number {
  const old = m.bag.filter((id) => WAS_ARM[id]).sort((a, b) => RANK[WAS_ARM[b]] - RANK[WAS_ARM[a]]);
  for (const id of old) gainArm(m, unowned(m, WAS_ARM[id]) ?? rollArm(WAS_ARM[id]), 0);
  m.bag = m.bag.filter((id) => !WAS_ARM[id]); return old.length;
}
/** Staves, bows and thrown weapons that left the game. */
const GONE: Record<Rarity, string> = {
  SSR: 'f76dac 6236c2 3f58b8 c5c231 c5c231b c5c231d f051af f74218',
  SR: 'e447d8 a5918c 371b07 a172d0 be18e1 e2c5a4 f27375 0dfda2 8da607 543509 e3b58d 3b290f c52fdd 72ae97 a0bf95 2f482d',
  R: '428f67 3cd150 be964c a461e2 5f68ed 6e1b81 26eafd 3b7a9f c3bfcd c8cbe6 01db68 2046fe 456b38 5674d7 8e47c2',
};
const goneRar = (id: string) => (['SSR', 'SR', 'R'] as Rarity[]).find((r) => GONE[r].split(' ').includes(id));
/** The rarest of some weapons, also of those that left. */
export const rarest = (ids: string[]) => { const q = (id: string) => RANK[ARM[id]?.rar ?? goneRar(id) ?? 'R']; return [...ids].sort((a, b) => q(b) - q(a))[0] as string | undefined; };
/**
 * Each of them turns into a sword of the same rarity that is not owned yet, stars and copies included, the one in hand first. When there is none left, all its
 * copies go to the owned swords of that rarity, and what does not fit turns into gold.
 */
export function onlySwords(m: Meta, goldUnit: number): number {
  const rar = goneRar;
  const old = Object.keys(m.arms).filter(rar).sort((a, b) => +(b === m.arm) - +(a === m.arm) || RANK[rar(b)!] - RANK[rar(a)!] || m.arms[b].star - m.arms[a].star);
  for (const id of old) {
    const o = m.arms[id], r = rar(id)!; let to = unowned(m, r); delete m.arms[id];
    if (to) m.arms[to] = o;
    else for (let n = 1 + o.star * ARM_COPIES + o.n; n > 0; n--) {
      const l = ARMS.filter((d) => d.rar === r), best = l.filter((d) => room(m.arms[d.id]) > 0).sort((a, b) => m.arms[b.id].star - m.arms[a.id].star)[0] ?? l[0]; to ??= best.id; gainArm(m, best.id, goldUnit);
    }
    if (m.arm === id) m.arm = to!;
  }
  return old.length;
}
