/** Persistent settings and progress (localStorage). */
import type { Gear, Slot } from '../game/meta';
const KEY = 'puni-semiauto.v1';

export interface Settings { bgm: number; sfx: number; quality: number; shake: boolean; dmgNum: boolean; auto: boolean; speed: number }
export interface Meta {
  gold: number; stones: number; cleared: number; // highest stage cleared
  chars: Record<string, { lv: number; star: number }>;
  skills: Record<string, { star: number }>;
  party: string; loadout: string[]; slots: number; v: number; gift: number; // sortie character, skills per slot ('' = empty), slots unlocked
  gear: Gear[]; equip: Record<string, Partial<Record<Slot, number>>>; uid: number;
  pulls: number; runs: number;
  name: string; mission: number; kills: number; // player name, sequential mission index, lifetime kills
}

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const defSettings = (): Settings => ({ bgm: 0.55, sfx: 0.8, quality: isTouch ? 1 : 2, shake: true, dmgNum: true, auto: false, speed: 1 });
const defMeta = (): Meta => ({
  gold: 1200, stones: 600, cleared: 0,
  chars: { mint: { lv: 1, star: 0 } }, skills: { star: { star: 0 }, knife: { star: 0 }, bow: { star: 0 } },
  party: 'mint', loadout: ['star', '', '', '', ''], slots: 1, v: 2, gift: 0,
  gear: [{ uid: 1, slot: 'weapon', rar: 'N', lv: 1 }, { uid: 2, slot: 'armor', rar: 'N', lv: 1 }], equip: { mint: { weapon: 1, armor: 2 } }, uid: 3,
  pulls: 0, runs: 0,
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
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ settings, meta })); } catch { /* private mode */ }
}
export function resetMeta() { Object.assign(meta, defMeta()); save(); }
