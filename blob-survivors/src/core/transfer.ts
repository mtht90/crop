/** Progress as a short text, to keep a copy of it or to take it to another browser or device: PUNI1-<gzip, base64url>-<check>. */
import { cleanMeta, SAVE_V, toPlus, type Meta } from './save';
import { CH, MAX_STAGE, MAX_STAR, SK } from '../game/meta';
import { ARM } from '../game/arms';
import { IT } from '../game/items';
import { UP, type UpId } from '../game/upgrades';

const zip = () => import('three/examples/jsm/libs/fflate.module.js');
const check = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };

export interface Copy { at: number; meta: Meta }
export async function toCode(meta: Meta) {
  const b = (await zip()).gzipSync(new TextEncoder().encode(JSON.stringify({ at: Date.now(), meta })), { level: 9 });
  let s = ''; for (const c of b) s += String.fromCharCode(c);
  const t = btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); return `PUNI1.${t}.${check(t)}`;
}
/** Throws a message for the player when the text is not a whole, known copy. */
export async function fromCode(text: string): Promise<Copy> {
  const m = /PUNI1\.([\w-]+)\.([0-9a-z]+)/.exec(text.replace(/\s+/g, ''));
  if (!m || m[1].length > 60000 || check(m[1]) !== m[2]) throw new Error('コードが 途中で切れているか、ちがっています');
  let j: any;
  try { const s = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')); j = JSON.parse(new TextDecoder().decode((await zip()).gunzipSync(Uint8Array.from(s, (c) => c.charCodeAt(0))))); } catch { throw new Error('コードを 読みとれませんでした'); }
  if (!(j?.meta?.v >= 9)) throw new Error('コードを 読みとれませんでした');
  if (j.meta.v > SAVE_V) throw new Error('新しいゲームのデータです。ページを 読み込みなおしてください');
  if (j.meta.v < 10) toPlus(j.meta);
  return { at: num(j.at, 0), meta: tidy(j.meta) };
}

// a code may come from anywhere: only known things in their proper range get in
const num = (x: unknown, d: number, max = Number.MAX_VALUE) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(max, Math.max(0, x)) : d), int = (x: unknown, d: number, max?: number) => Math.floor(num(x, d, max));
const obj = (x: unknown) => (x && typeof x === 'object' ? x : {}) as Record<string, any>, has = (t: object, k: unknown): k is string => typeof k === 'string' && Object.hasOwn(t, k);
function tidy(x: any): Meta {
  const m = cleanMeta(), pick = <T>(from: unknown, table: object, f: (v: any) => T) => Object.fromEntries(Object.entries(obj(from)).filter(([k]) => has(table, k)).map(([k, v]) => [k, f(obj(v))])) as Record<string, T>;
  for (const k of ['gold', 'stones'] as const) m[k] = num(x[k], 0);
  for (const k of ['pulls', 'runs', 'expBest', 'mission', 'kills'] as const) m[k] = int(x[k], 0, 1e15);
  m.cleared = int(x.cleared, 0, MAX_STAGE); m.slots = Math.max(1, int(x.slots, 1, 4)); if (int(x.slots, 1) > 4) m.stones += 2000;
  m.chars = { ...m.chars, ...pick(x.chars, CH, (v) => ({ star: int(v.star, 0, MAX_STAR) })) }; m.skills = { ...m.skills, ...pick(x.skills, SK, (v) => ({ star: int(v.star, 0, MAX_STAR) })) };
  m.arms = { ...m.arms, ...pick(x.arms, ARM, (v) => ({ star: int(v.star, 0, MAX_STAR) })) }; if (has(m.arms, x.arm)) m.arm = x.arm;
  if (Array.isArray(x.bag)) m.bag = [...new Set(x.bag.filter((i: unknown) => has(IT, i)) as string[])];
  if (has(m.chars, x.party)) m.party = x.party;
  if (Array.isArray(x.loadout)) m.loadout = m.loadout.map((_, i) => (i < m.slots && has(m.skills, x.loadout[i]) && x.loadout.indexOf(x.loadout[i]) === i ? x.loadout[i] : ''));
  for (const k of Object.keys(m.up) as UpId[]) m.up[k] = int(obj(x.up)[k], 0, Math.min(UP[k].max, 1e5));
  if (typeof x.name === 'string' && x.name.trim()) m.name = x.name.trim().slice(0, 10);
  const e = x.exp; if (e && typeof e === 'object' && has(m.chars, e.char)) m.exp = { from: int(e.from, 1), at: int(e.at, 0), t0: num(e.t0, 0), t: num(e.t, 0), end: int(e.end, 0), char: e.char, hp: num(e.hp, 1, 1) };
  return m;
}
