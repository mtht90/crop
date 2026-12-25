/** Test mode: a second save with everything in it, opened with a password. The real save is not touched. The password itself is not in here. */
import { meta, switchSave, type Meta } from './save';
import { CHARS, SKILLS, MAX_SLOTS } from '../game/meta';
import { ARMS } from '../game/arms';
import { ITEMS } from '../game/items';

const SALT = 'a504c5fb482d554e', KEY = '58f0effd7a5c63fc3813b8fcc7c25e759fb79e8cd81bc7e238cdc0b16289954c';
export async function rightPassword(t: string) {
  const enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode(t.trim().toLowerCase()), 'PBKDF2', false, ['deriveBits']);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(SALT), iterations: 200000 }, k, 256));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('') === KEY;
}
/** Every hero, skill, weapon and piece of equipment, all at +`star`. */
export function unlockAll(m: Meta, star: number) {
  const all = (l: { id: string }[]) => Object.fromEntries(l.map((x) => [x.id, { star }]));
  m.chars = all(CHARS); m.skills = all(SKILLS); m.arms = all(ARMS); m.bag = ITEMS.map((i) => i.id); m.slots = MAX_SLOTS;
  for (let k = 0; k < MAX_SLOTS; k++) m.loadout[k] ||= SKILLS.find((s) => !m.loadout.includes(s.id))!.id;
}
/** Into the test save (the first time it starts where the real one stands) or back to the real one; the page starts anew. */
export function enterTest() { const m: Meta = structuredClone(meta); m.exp = null; m.full = true; unlockAll(m, 0); switchSave(true, m); }
export const leaveTest = () => switchSave(false);
