/** Persistent settings and progress (localStorage). */
import { convertGear, itemRank, wearSlots } from '../game/items';
const KEY = 'puni-semiauto.v1';

export interface Settings { bgm: number; sfx: number; quality: number; shake: boolean; dmgNum: boolean; auto: boolean; speed: number; /** on an expedition: 1, 2 or 5 (0 = as in the stages until chosen) */ expSpeed: number }
export interface Meta {
  gold: number; stones: number; cleared: number; // highest stage cleared
  chars: Record<string, { lv: number; star: number }>;
  skills: Record<string, { star: number }>;
  party: string; loadout: string[]; slots: number; v: number; gift: number; // sortie character, skills per slot ('' = empty), slots unlocked
  bag: string[]; worn: string[]; // equipment owned (one of each) and worn by the whole account
  pulls: number; runs: number;
  back: [number, number] | null; // stones and gold paid back for a hero who left, told once
  exp: Trip | null; expBest: number; // expedition under way (first floor, last floor cleared), deepest floor cleared
  name: string; mission: number; kills: number; // player name, sequential mission index, lifetime kills
}

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const defSettings = (): Settings => ({ bgm: 0.55, sfx: 0.8, quality: isTouch ? 1 : 2, shake: true, dmgNum: true, auto: false, speed: 1, expSpeed: 0 });
/** An expedition under way: first floor, last floor cleared, when she left, since when she is on the present floor, how deep she can get, who went, HP share. */
export interface Trip { from: number; at: number; t0: number; t: number; end: number; char: string; hp: number }
const defMeta = (): Meta => ({
  gold: 1200, stones: 600, cleared: 0,
  chars: { haruto: { lv: 1, star: 0 } }, skills: { star: { star: 0 }, knife: { star: 0 }, bow: { star: 0 } },
  party: 'haruto', loadout: ['star', '', '', '', ''], slots: 1, v: 5, gift: 0, back: null,
  bag: ['woodsword', 'buckler'], worn: ['woodsword', 'buckler', '', '', '', ''],
  pulls: 0, runs: 0, exp: null, expBest: 0,
  name: 'プレイヤー', mission: 0, kills: 0,
});

function load(): { settings: Settings; meta: Meta } {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { settings: { ...defSettings(), ...(j.settings || {}) }, meta: { ...defMeta(), ...(j.meta ? { v: 1, ...j.meta } : {}) } };
  } catch { return { settings: defSettings(), meta: defMeta() }; }
}
const data = load();
export const settings = data.settings;
export const meta = data.meta;
while (meta.loadout.length < 5) meta.loadout.push('');
// saves from before slots were bought: keep the first equipped skill, empty the locked slots
if (!meta.loadout.slice(0, meta.slots).some(Boolean)) meta.loadout[0] = meta.loadout.find(Boolean) ?? '';
for (let k = meta.slots; k < 5; k++) meta.loadout[k] = '';
// v2 (steeper difficulty, upgrades compound): older saves get the gold their cleared stages would have paid
if (meta.v < 2) { meta.v = 2; meta.gift = Math.round(250 * (Math.pow(1.135, meta.cleared) - 1) / 0.135); meta.gold += meta.gift; }
// v3 (equipment is shared by all characters, is not upgraded, and every item has its own effect): old pieces are exchanged, upgrade gold is paid back
if (meta.v < 3) {
  const old = meta as any, c = convertGear(old.gear ?? []); meta.v = 3; meta.bag = c.bag; meta.gold += c.gold; meta.gift += c.gold;
  meta.worn = [...c.bag].sort((a, b) => itemRank(b) - itemRank(a)).slice(0, wearSlots(meta.cleared)); delete old.gear; delete old.equip; delete old.uid;
}
// v4 (SSR is rarer): three heroes went from SSR to SR; whoever owns them gets +3凸, which keeps them about as strong
if (meta.v < 4) { meta.v = 4; for (const id of ['piko', 'tica', 'yomi']) { const c = meta.chars[id]; if (c) c.star = Math.min(5, c.star + 3); } }
// v5: Shion left the game; the stones of the pulls and the gold of the upgrades are paid back
if (meta.v < 5) {
  meta.v = 5; const c = meta.chars.shion;
  if (c) {
    let g = 0; for (let l = 1; l < c.lv; l++) g += Math.round(160 * Math.pow(1.1, l - 1));
    meta.back = [300 * (1 + c.star), g]; meta.stones += meta.back[0]; meta.gold += g; delete meta.chars.shion;
    const id = Object.keys(meta.chars).sort((a, b) => meta.chars[b].lv - meta.chars[a].lv)[0] ?? 'haruto'; meta.chars[id] ??= { lv: 1, star: 0 };
    if (meta.party === 'shion') meta.party = id; if (meta.exp?.char === 'shion') meta.exp.char = id;
  }
}
while (meta.worn.length < 6) meta.worn.push('');
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ settings, meta })); } catch { /* private mode */ }
}
export function resetMeta() { Object.assign(meta, defMeta()); save(); }
