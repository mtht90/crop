import type { Meta } from '../core/save';
import { upVal } from './upgrades';

/**
 * Equipment: worn by the whole account in shared slots, never upgraded. Every item has its own effect;
 * you own at most one of each, and a duplicate drop turns into gold.
 */
export type ItemRarity = 'N' | 'R' | 'SR' | 'SSR';
/** Everything equipment can change. Fractions unless noted. */
export interface Mods {
  atk: number; hp: number; guard: number; crit: number; critDmg: number; cdr: number; gold: number; regen: number;
  basic: number; skill: number; mob: number; boss: number; dodge: number; dur: number; drain: number;
  stun: number; ice: number; burn: number; boom: number; thorn: number; chain: number; rage: number; barrier: number; revive: number; ready: number; mimic: number; aspd: number; move: number;
}
export const noMods = (): Mods => ({ atk: 0, hp: 0, guard: 0, crit: 0, critDmg: 0, cdr: 0, gold: 0, regen: 0, basic: 0, skill: 0, mob: 0, boss: 0, dodge: 0, dur: 0, drain: 0, stun: 0, ice: 0, burn: 0, boom: 0, thorn: 0, chain: 0, rage: 0, barrier: 0, revive: 0, ready: 0, mimic: 0, aspd: 0, move: 0 });
/** `icon`: file in assets/ui/items (Fantasy Icon Pack by Ravenmore, CC BY 3.0). */
export interface ItemDef { id: string; name: string; rar: ItemRarity; icon: string; text: string; mods: Partial<Mods> }
const I = (id: string, rar: ItemRarity, icon: string, name: string, text: string, mods: Partial<Mods>): ItemDef => ({ id, rar, icon, name, text, mods });
export const ITEMS: ItemDef[] = [
  I('woodsword', 'N', 'swordWood', 'きのつるぎ', '攻撃 +6%', { atk: 0.06 }),
  I('buckler', 'N', 'shieldSmall', 'てつの小盾', '受けるダメージ -6%', { guard: 0.06 }),
  I('greengem', 'N', 'gemGreen', 'みどりの宝石', '最大HP +8%', { hp: 0.08 }),
  I('dagger', 'N', 'dagger', 'こがたなダガー', '会心率 +5%', { crit: 0.05 }),
  I('coin', 'N', 'coin', 'おまもりコイン', 'ゴールド +12%', { gold: 0.12 }),
  I('tonic', 'N', 'potionRed', 'あかい薬', '毎秒 HPを0.4%回復', { regen: 0.004 }),
  I('sword', 'R', 'sword', 'はがねのつるぎ', '通常攻撃のダメージ +20%', { basic: 0.2 }),
  I('wand', 'R', 'wand', '見習いのつえ', 'スキルのダメージ +20%', { skill: 0.2 }),
  I('bow', 'R', 'bow', 'かりうどの弓', 'ザコへのダメージ +25%', { mob: 0.25 }),
  I('axe', 'R', 'axe', 'うちくだきの斧', 'ボスへのダメージ +18%', { boss: 0.18 }),
  I('plate', 'R', 'armor', 'はがねのよろい', '最大HP +16%', { hp: 0.16 }),
  I('helm', 'R', 'helmet', 'はがねのかぶと', '受けるダメージ -10%', { guard: 0.1 }),
  I('elixir', 'R', 'potionBlue', 'かぜの薬', '回避のクールタイム -25%', { dodge: 0.25 }),
  I('bag', 'R', 'backpack', '商人のかばん', 'ゴールド +25%', { gold: 0.25 }),
  I('map', 'R', 'map', '宝の地図', 'ミミックが出やすくなり、ミミックのゴールド2倍', { mimic: 1 }),
  I('venom', 'SR', 'upg_dagger', '急所のダガー', '会心ダメージ +60%', { critDmg: 0.6 }),
  I('goldbow', 'SR', 'upg_bow', '鷹の目の弓', '会心率 +12%', { crit: 0.12 }),
  I('hammer', 'SR', 'upg_hammer', '大地のハンマー', '攻撃 +8%、8%の確率で敵を気絶させる', { atk: 0.08, stun: 0.08 }),
  I('icegem', 'SR', 'gemBlue', '氷晶の宝石', '攻撃 +8%、15%の確率で敵を凍えさせる', { atk: 0.08, ice: 0.15 }),
  I('firegem', 'SR', 'gemRed', '炎のルビー', '攻撃 +8%、15%の確率で敵を燃やす', { atk: 0.08, burn: 0.15 }),
  I('scroll', 'SR', 'scroll', '早口の巻物', 'スキルのクールタイム -14%', { cdr: 0.14 }),
  I('tome', 'SR', 'tome', '深紅の魔導書', 'スキルの効果時間 +25%', { dur: 0.25 }),
  I('spike', 'SR', 'upg_shield', 'はね返しの大盾', '受けるダメージ -8%、ダメージを受けると周りの敵に反撃', { guard: 0.08, thorn: 1 }),
  I('heart', 'SR', 'heart', 'いのちのハート', '最大HP +8%、敵をたおすとHPを1%回復', { hp: 0.08, drain: 0.01 }),
  I('king', 'SSR', 'upg_sword', '王者の大剣', '攻撃 +25%', { atk: 0.25 }),
  I('phoenix', 'SSR', 'upg_armor', '不死鳥のよろい', '最大HP +12%、たおれても1回だけHP40%で復活', { hp: 0.12, revive: 0.4 }),
  I('blast', 'SSR', 'upg_axeDouble', '爆炎の戦斧', '攻撃 +10%、たおした敵が20%の確率で大爆発', { atk: 0.1, boom: 0.2 }),
  I('storm', 'SSR', 'upg_spear', '雷鳴の槍', '会心率 +8%、会心のとき 近くの敵3体に雷が走る', { crit: 0.08, chain: 3 }),
  I('aegis', 'SSR', 'upg_helmet', '守護者のかぶと', '最大HP +10%、12秒ごとにダメージを1回無効', { hp: 0.1, barrier: 12 }),
  I('sage', 'SSR', 'upg_wand', '大賢者のつえ', 'クールタイム -12%、最初からスキルを使える', { cdr: 0.12, ready: 1 }),
  I('berserk', 'SSR', 'axeDouble2', '狂戦士の双斧', 'HPが減るほど攻撃アップ（最大 +60%）', { rage: 0.6 }),
];
export const IT = Object.fromEntries(ITEMS.map((i) => [i.id, i])) as Record<string, ItemDef>;
/** Stages that must be cleared for each slot. */
export const WEAR_AT = [0, 0, 0, 10, 20, 30];
export const wearSlots = (cleared: number) => WEAR_AT.filter((n) => cleared >= n).length;
export function modsOf(m: Meta): Mods {
  const o = noMods(); for (const id of m.worn) { const d = IT[id]; if (d) for (const k in d.mods) o[k as keyof Mods] += d.mods[k as keyof Mods]!; }
  o.crit += upVal(m, 'crit'); o.critDmg += upVal(m, 'critd'); o.gold += upVal(m, 'gold'); o.aspd += upVal(m, 'aspd'); o.move += upVal(m, 'move'); return o;
}
/** What the worn items and the upgrades of the same kind are worth in the "combat power" number: [damage factor, staying factor]. */
export function modPower(o: Mods): [number, number] {
  const hit = (1 + 0.55 * o.basic + 0.45 * o.skill + 0.5 * o.mob + 0.5 * o.boss) * (1 + (0.05 + o.crit) * (1 + o.critDmg)) / 1.05 * (1 + o.dur * 0.35) * (1 + o.aspd * 0.55) * (1 + o.stun * 0.8 + o.ice * 0.3 + o.burn * 0.6 + o.boom * 0.6 + o.chain * 0.04 + o.rage * 0.3 + o.ready * 0.04);
  return [hit, 1 / (1 - Math.min(0.5, o.guard)) * (1 + o.regen * 25 + o.drain * 12 + o.revive * 0.6 + (o.barrier ? 0.2 : 0) + o.dodge * 0.3 + o.thorn * 0.03)];
}
const ORDER: ItemRarity[] = ['N', 'R', 'SR', 'SSR'];
export interface Drop { id: string; dup: boolean; gold: number }
/** How often a cleared stage drops something: rarely, a bit more often on the tenth stage of a chapter. */
export const DROP = 0.08, DROP_CHAPTER = 0.25;
/** The drop of a cleared stage, or null. Later stages drop rarer items. The very first chapter boss always leaves one behind. */
export function rollItem(m: Meta, n: number, first: boolean, goldUnit: number): Drop | null {
  const sure = first && n === 10; if (!sure && Math.random() >= (n % 10 ? DROP : DROP_CHAPTER)) return null;
  const k = Math.min(1, (n - 1) / 30), r = Math.random(), left = (q: ItemRarity) => ITEMS.filter((i) => i.rar === q && !m.bag.includes(i.id));
  let rar: ItemRarity = r < 0.02 + k * 0.05 ? 'SSR' : r < 0.12 + k * 0.2 ? 'SR' : r < 0.5 + k * 0.2 ? 'R' : 'N';
  if (sure) { if (ORDER.indexOf(rar) < 2) rar = 'SR'; if (!left(rar).length) rar = [...ORDER].reverse().find((q) => left(q).length) ?? rar; }
  const fresh = left(rar), all = ITEMS.filter((i) => i.rar === rar), from = fresh.length && (sure || Math.random() < 0.85) ? fresh : all;
  const id = from[(Math.random() * from.length) | 0].id, dup = m.bag.includes(id);
  return { id, dup, gold: dup ? Math.round(goldUnit * [30, 60, 150, 400][ORDER.indexOf(rar)]) : 0 };
}
/** Older saves had copies of twelve upgradable pieces per character: each becomes the matching item (spares become others of that rarity) and the upgrade gold comes back. */
export function convertGear(gear: { slot: string; rar: ItemRarity; lv: number }[]): { bag: string[]; gold: number } {
  const TO: Record<string, string> = { weapon_N: 'woodsword', weapon_R: 'sword', weapon_SR: 'hammer', weapon_SSR: 'king', armor_N: 'buckler', armor_R: 'plate', armor_SR: 'spike', armor_SSR: 'phoenix', acc_N: 'greengem', acc_R: 'wand', acc_SR: 'scroll', acc_SSR: 'sage' };
  const MUL = { N: 1, R: 1.5, SR: 2.2, SSR: 3.2 }, bag: string[] = []; let gold = 0;
  for (const g of gear) {
    for (let l = 1; l < g.lv; l++) gold += Math.round(120 * MUL[g.rar] * Math.pow(1.25, l - 1));
    const id = [TO[`${g.slot}_${g.rar}`], ...ITEMS.filter((i) => i.rar === g.rar).map((i) => i.id)].find((x) => x && !bag.includes(x)); if (id) bag.push(id); else gold += 60 * MUL[g.rar];
  }
  return { bag, gold };
}
/** Best items first, for the automatic choice. */
export const itemRank = (id: string) => ORDER.indexOf(IT[id]?.rar ?? 'N');
