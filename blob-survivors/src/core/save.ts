/** Persistent settings and meta progress (localStorage). */
const KEY = 'blob-survivors.v1';

export interface Settings { bgm: number; sfx: number; quality: number; shake: boolean; dmgNum: boolean; autoAim: boolean }
export interface Meta { coins: number; ranks: Record<string, number>; best: { time: number; kills: number; level: number; cleared: number }; runs: number; seen: Record<string, boolean> }

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const defSettings = (): Settings => ({ bgm: 0.55, sfx: 0.8, quality: isTouch ? 1 : 2, shake: true, dmgNum: true, autoAim: false });
const defMeta = (): Meta => ({ coins: 0, ranks: {}, best: { time: 0, kills: 0, level: 0, cleared: 0 }, runs: 0, seen: {} });

function load(): { settings: Settings; meta: Meta } {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { settings: { ...defSettings(), ...(j.settings || {}) }, meta: { ...defMeta(), ...(j.meta || {}), best: { ...defMeta().best, ...(j.meta?.best || {}) } } };
  } catch { return { settings: defSettings(), meta: defMeta() }; }
}
const data = load();
export const settings = data.settings;
export const meta = data.meta;
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ settings, meta })); } catch { /* private mode */ }
}
export function resetMeta() { Object.assign(meta, defMeta()); save(); }
