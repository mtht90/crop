/** Persistent settings and progress (localStorage). Saved on every change of worth, every few seconds and when the page goes out of sight. */
import { convertGear } from '../game/items';
import { FIRST_ARM, onlySwords, rarest, swapArms, type OwnArm } from '../game/arms';
import { goldScale } from '../game/meta';
import { noUps, type Ups } from '../game/upgrades';
import { num } from './fmt';
const REAL = 'puni-semiauto.v1', TEST = 'puni-semiauto.test', MODE = 'puni-semiauto.mode';
/** Playing on the separate save of the test mode (see testmode.ts). */
export const testing = (() => { try { return localStorage.getItem(MODE) === 'test'; } catch { return false; } })();
const KEY = testing ? TEST : REAL, BAK = KEY + '.bak', OWN = KEY + '.own', PREV = KEY + '.prev';
export const SAVE_V = 11;

export interface Settings { bgm: number; sfx: number; quality: number; shake: boolean; dmgNum: boolean; auto: boolean; speed: number; /** on an expedition: 1, 2 or 5 (0 = as in the stages until chosen) */ expSpeed: number; /** minutes without a touch until the power-saving screen, 0 = never */ rest: number }
export interface Meta {
  gold: number; stones: number; cleared: number; // highest stage cleared
  chars: Record<string, { star: number }>;
  up: Ups; // levels of the upgrades shared by all heroes
  skills: Record<string, { star: number }>;
  party: string; loadout: string[]; slots: number; v: number; gift: number; // sortie character, skills per slot ('' = empty), slots unlocked
  bag: string[]; // equipment owned (one of each); all of it works
  arms: Record<string, OwnArm>; arm: string; // weapons owned, the one in use
  pulls: number; runs: number;
  back: [number, number] | null; // stones and gold paid back for a hero who left, told once
  note: string | null; // other news to tell once
  exp: Trip | null; expBest: number; // expedition under way (first floor, last floor cleared), deepest floor cleared
  got: string[]; news: number; since: string; // presents taken, last news read, first day with daily presents
  fifth?: boolean; // only while an old save is brought up to date
  seen: number; // when the game last ran in sight (what was missed is made up for, see away.ts)
  full?: boolean; // test mode: gold and stones never run out
  name: string; mission: number; kills: number; // player name, sequential mission index, lifetime kills
}

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const defSettings = (): Settings => ({ bgm: 0.55, sfx: 0.8, quality: isTouch ? 1 : 2, shake: true, dmgNum: true, auto: false, speed: 1, expSpeed: 0, rest: 3 });
/** An expedition under way: first floor, last floor cleared, when she left, since when she is on the present floor, how deep she can get, who went, HP share. */
export interface Trip { from: number; at: number; t0: number; t: number; end: number; char: string; hp: number }
const defMeta = (): Meta => ({
  gold: 1200, stones: 600, cleared: 0,
  chars: { haruto: { star: 0 } }, up: noUps(), note: null, skills: { star: { star: 0 }, knife: { star: 0 }, bow: { star: 0 } },
  party: 'haruto', loadout: ['star', '', '', ''], slots: 1, v: SAVE_V, gift: 0, back: null,
  bag: ['buckler'],
  arms: { [FIRST_ARM]: { star: 0 } }, arm: FIRST_ARM,
  pulls: 0, runs: 0, exp: null, expBest: 0,
  got: [], news: 0, since: '', seen: 0,
  name: 'プレイヤー', mission: 0, kills: 0,
});

/** The save; if it cannot be read, the copy from the start of the last session (and the damaged one is put aside, not overwritten). */
function load(): { settings: Settings; meta: Meta } {
  const read = (k: string) => { try { const t = localStorage.getItem(k), j = t && JSON.parse(t); return j && typeof j === 'object' && j.meta ? { t, j } : null; } catch { return null; } };
  const now = read(KEY), old = now ?? read(BAK), j = old?.j ?? {};
  try { const raw = localStorage.getItem(KEY); if (now) localStorage.setItem(BAK, now.t!); else if (raw) localStorage.setItem(KEY + '.broken', raw); } catch { /* no storage */ }
  return { settings: { ...defSettings(), ...(j.settings || {}) }, meta: { ...defMeta(), ...(j.meta ? { v: 1, ...j.meta } : {}) } };
}
/**
 * v10: one step per copy (+1 … +15) instead of five stars. A star of a hero or skill counts three; weapons, which took five copies per star,
 * get one step for every copy they ever swallowed.
 */
export function toPlus(m: { chars?: any; skills?: any; arms?: any }) {
  for (const t of [m.chars, m.skills]) for (const o of Object.values(t ?? {}) as any[]) if (o) o.star = 3 * Math.min(5, o.star || 0);
  for (const o of Object.values(m.arms ?? {}) as any[]) if (o) { o.star = Math.min(15, 5 * (o.star || 0) + (o.n || 0)); delete o.n; }
}
const data = load();
export const settings = data.settings;
export const meta = data.meta;
const plus = meta.v < 10; if (plus) for (const o of Object.values(meta.arms) as any[]) { o.star = Math.min(15, 5 * o.star + (o.n || 0)); delete o.n; } // the older steps below already count weapons that way
// v11: every hero has a skill of their own; four slots are left for the others. A bought fifth one is paid back
if (meta.v < 11 && meta.slots > 4) { meta.stones += 2000; meta.fifth = true; }
meta.slots = Math.min(4, meta.slots); { const x = meta.loadout[4]; if (x) { const k = meta.loadout.findIndex((y, i) => !y && i < meta.slots); if (k >= 0) meta.loadout[k] = x; } meta.loadout.length = Math.min(4, meta.loadout.length); }
while (meta.loadout.length < 4) meta.loadout.push('');
// saves from before slots were bought: keep the first equipped skill, empty the locked slots
if (!meta.loadout.slice(0, meta.slots).some(Boolean)) meta.loadout[0] = meta.loadout.find(Boolean) ?? '';
for (let k = meta.slots; k < 4; k++) meta.loadout[k] = '';
// v2 (steeper difficulty, upgrades compound): older saves get the gold their cleared stages would have paid
if (meta.v < 2) { meta.v = 2; meta.gift = Math.round(250 * (Math.pow(1.135, meta.cleared) - 1) / 0.135); meta.gold += meta.gift; }
// v3 (equipment is shared by all characters, is not upgraded, and every item has its own effect): old pieces are exchanged, upgrade gold is paid back
if (meta.v < 3) {
  const old = meta as any, c = convertGear(old.gear ?? []); meta.v = 3; meta.bag = c.bag; meta.gold += c.gold; meta.gift += c.gold;
  delete old.gear; delete old.equip; delete old.uid;
}
// v4 (SSR is rarer): three heroes went from SSR to SR; whoever owns them gets +3凸, which keeps them about as strong
if (meta.v < 4) { meta.v = 4; for (const id of ['piko', 'tica', 'yomi']) { const c = meta.chars[id]; if (c) c.star = Math.min(5, c.star + 3); } }
type OldChars = Record<string, { lv: number; star: number }>;
// v5: Shion left the game; the stones of the pulls and the gold of the upgrades are paid back
if (meta.v < 5) {
  meta.v = 5; const chars = meta.chars as OldChars, c = chars.shion;
  if (c) {
    let g = 0; for (let l = 1; l < c.lv; l++) g += Math.round(160 * Math.pow(1.1, l - 1));
    meta.back = [300 * (1 + c.star), g]; meta.stones += meta.back[0]; meta.gold += g; delete meta.chars.shion;
    const id = Object.keys(chars).sort((a, b) => chars[b].lv - chars[a].lv)[0] ?? 'haruto'; chars[id] ??= { lv: 1, star: 0 };
    if (meta.party === 'shion') meta.party = id; if (meta.exp?.char === 'shion') meta.exp.char = id;
  }
}
// v6: upgrades are bought per ability and shared by all heroes. The highest hero level carries over (one level = four of attack and of HP), the gold spent on the others is paid back
if (meta.v < 6) {
  meta.v = 6; const all = Object.values(meta.chars as OldChars).sort((a, b) => (b.lv ?? 1) - (a.lv ?? 1)), sum = (lv: number) => { let g = 0; for (let l = 1; l < lv; l++) g += Math.round(160 * Math.pow(1.1, l - 1)); return g; };
  const lv = all[0]?.lv ?? 1, g = all.slice(1).reduce((s, c) => s + sum(c.lv ?? 1), 0); meta.up = { ...noUps(), atk: 4 * (lv - 1), hp: 4 * (lv - 1) }; meta.gold += g;
  for (const c of all) delete (c as { lv?: number }).lv; if (lv > 1) meta.note = `強化が 全キャラ共通に！${g ? ` ほかのキャラのぶん ゴールド +${num(g)}` : ''}`;
}
// v8: one weapon for everybody instead of one per fighting style: the rarest of the four stays in hand
const oldArm = meta.v < 8;
if (oldArm) { const a = meta.arm as unknown; meta.arm = a && typeof a === 'object' ? rarest(Object.values(a).filter((id) => meta.arms[id])) ?? FIRST_ARM : FIRST_ARM; }
// v7: weapons are a thing of their own. Pieces of equipment that were weapons turn into real ones
if (meta.v < 7) {
  meta.v = 7; if (swapArms(meta)) meta.note = [meta.note, '武器が<br>新しくなりました！'].filter(Boolean).join('<br>');
}
if (oldArm) meta.v = 8;
// v9: swords only
if (meta.v < 9) { meta.v = 9; if (onlySwords(meta, goldScale(meta.cleared))) meta.note = [meta.note, '武器は 剣だけに！<br>ほかの武器は 同じレア度の剣へ'].filter(Boolean).join('<br>'); }
if (plus) { meta.v = 10; toPlus({ chars: meta.chars, skills: meta.skills }); if (meta.pulls) meta.note = [meta.note, '★は +1〜+15 に<br>変わりました！'].filter(Boolean).join('<br>'); }
if (meta.v < 11) { meta.v = 11; if (meta.runs) meta.note = [meta.note, `キャラごとの<br>固有スキルが つきました！${meta.fifth ? '<br>5つ目の枠の 石2,000を お返し' : ''}`].filter(Boolean).join('<br>'); }
delete meta.fifth;
if (!meta.arms[meta.arm]) { meta.arm = FIRST_ARM; meta.arms[FIRST_ARM] ??= { star: 0 }; }
meta.up = { ...noUps(), ...meta.up };
delete (meta as { worn?: unknown }).worn; // slots are gone

/** When it was last written, and whether this browser lets us. */
export const saved = { at: 0, ok: true };
// The page opened last owns the save. One left open elsewhere stops, so that it can never put older progress back.
const me = Math.random().toString(36).slice(2); let last = '', gone = false; let onGone = () => {};
const giveUp = () => { if (!gone) { gone = true; onGone(); } };
export function save() {
  if (gone) return;
  if (testing && meta.full) { meta.gold = Math.max(meta.gold, 9.999e63); meta.stones = Math.max(meta.stones, 9999999); }
  try {
    const o = localStorage.getItem(OWN); if (o && o !== me) return giveUp();
    const t = JSON.stringify({ settings, meta }); if (!o) localStorage.setItem(OWN, me);
    if (t !== last || localStorage.getItem(KEY) === null) { localStorage.setItem(KEY, t); last = t; }
    saved.at = Date.now(); saved.ok = true;
  } catch { saved.ok = false; }
}
/** Start saving by itself. `lost`: the game was opened in another tab, this one must stop. */
export function autosave(lost: () => void) {
  onGone = lost; try { localStorage.setItem(OWN, me); } catch { /* save() tells */ } save();
  setInterval(save, 5000); window.addEventListener('pagehide', save); document.addEventListener('visibilitychange', save);
  window.addEventListener('storage', (e) => { if (e.key === OWN && e.newValue && e.newValue !== me) giveUp(); });
  window.addEventListener('pointerdown', () => { navigator.storage?.persist?.().catch(() => {}); }, { once: true }); // ask the browser not to clear it
}
/** Take over a copy: the present progress is put aside and the game starts anew. */
export function replaceMeta(m: Meta) {
  const now = localStorage.getItem(KEY); if (now) localStorage.setItem(PREV, now);
  localStorage.setItem(KEY, JSON.stringify({ settings, meta: m })); gone = true; location.reload();
}
export const cleanMeta = defMeta;
/** Go over to the test save (`first`: what it starts with when there is none yet) or back; the page starts anew. */
export function switchSave(test: boolean, first?: Meta) {
  save(); if (test) { if (!localStorage.getItem(TEST) && first) localStorage.setItem(TEST, JSON.stringify({ settings, meta: first })); localStorage.setItem(MODE, 'test'); } else localStorage.removeItem(MODE);
  gone = true; location.reload();
}
