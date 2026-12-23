/** Reads the game's data files. A normal build fetches them one by one. An artifact build (VITE_PACKED=1, tools/pack-artifact.py)
 * has them gzipped inside JSON files with a list in index.html: small files share "packs", avatars and monsters have one each.
 * What has arrived once is kept in IndexedDB, so an interrupted or later visit goes on from there. */
export const PACKED = import.meta.env.VITE_PACKED === '1';
type Ref = [url: string, size: number];
interface FileList { packs: Ref[]; files: Record<string, [pack: number, from: number, len: number]>; single: Record<string, Ref> }
const list: FileList | null = PACKED ? JSON.parse(document.getElementById('packs')!.textContent!) : null;
const wait = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms));

export function b64buf(b64: string) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
export async function gunzip(b: ArrayBuffer): Promise<ArrayBuffer> {
  if ('DecompressionStream' in self) return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js'); return gunzipSync(new Uint8Array(b)).buffer as ArrayBuffer;
}

// ---------- kept copies (names carry a hash of the content); every failure just means "not kept"
let dbP: Promise<IDBDatabase | null> | null = null;
const db = () => (dbP ??= Promise.race([wait(1500), new Promise<IDBDatabase | null>((ok) => {
  try { const r = indexedDB.open('puni-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch { ok(null); }
})]));
const ask = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> => {
  const d = await db(); if (!d) return null;
  return Promise.race([wait(4000), new Promise<T | null>((ok) => { try { const q = f(d.transaction('f', mode).objectStore('f')); q.onsuccess = () => ok(q.result ?? null); q.onerror = () => ok(null); } catch { ok(null); } })]);
};
/** Forget files of older versions. */
export async function tidy() {
  if (!list) return; const now = new Set([...list.packs, ...Object.values(list.single)].map((r) => r[0]));
  for (const k of (await ask('readonly', (s) => s.getAllKeys())) ?? []) if (!now.has(String(k))) await ask('readwrite', (s) => s.delete(k));
}

// ---------- network: four at a time, the most urgent first
let busy = 0; const queue: { p: number; go: () => void }[] = [];
const slot = (p: number) => new Promise<void>((go) => { if (busy < 4) { busy++; go(); } else { queue.push({ p, go }); queue.sort((a, b) => a.p - b.p); } });
const release = () => { const n = queue.shift(); if (n) n.go(); else busy--; };
/** A JSON file from the kept copies or the network. `got` hears the bytes so far, which never go down. */
async function load(url: string, prio: number, got: (n: number) => void = () => {}): Promise<any> {
  const old = await ask<string>('readonly', (s) => s.get(url)); if (old) try { const v = JSON.parse(old); got(1e12); return v; } catch { /* damaged: fetch again */ }
  let best = 0;
  for (let t = 0; ; t++) {
    await slot(prio); const stop = new AbortController(); let timer = 0; const alive = () => { clearTimeout(timer); timer = window.setTimeout(() => stop.abort(), 90000); };
    try {
      alive(); const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw new Error(`${url} ${r.status}`);
      const dec = new TextDecoder(); let s = '', n = 0;
      if (r.body) for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; alive(); n += value.length; if (n > best) got((best = n)); s += dec.decode(value, { stream: true }); }
      else s = await r.text();
      s += dec.decode(); const v = JSON.parse(s); got(1e12); ask('readwrite', (o) => o.put(s, url)); return v;
    } catch (e) { if (t >= 30) throw e; } finally { clearTimeout(timer); release(); }
    await wait(Math.min(8000, 400 * 2 ** t));
  }
}

const packs: (Promise<Uint8Array> | null)[] = [], urls = new Map<string, string>();
const pack = (i: number, prio: number, got?: (n: number) => void) => (packs[i] ??= load(list!.packs[i][0], prio, got).then((s) => gunzip(b64buf(s))).then((b) => new Uint8Array(b)));
const singles = new Map<string, Promise<any>>();
const single = (f: string, prio: number, got?: (n: number) => void) => { let p = singles.get(f); if (!p) { p = load(list!.single[f][0], prio, got); singles.set(f, p); p.catch(() => singles.delete(f)); } return p; };
const takeSingle = async (f: string, prio: number) => { const v = await single(f, prio); singles.delete(f); return v; };

/** Fetch these files ahead of use, with one progress figure (0..1) over all of them. */
export async function prefetch(names: string[], progress: (k: number) => void, prio = 0) {
  if (!list) return; const jobs: [number, (got: (n: number) => void) => Promise<unknown>][] = [];
  for (const i of new Set(names.filter((n) => list.files[n]).map((n) => list.files[n][0]))) jobs.push([list.packs[i][1], (g) => pack(i, prio, g)]);
  for (const n of names) if (list.single[n]) jobs.push([list.single[n][1], (g) => single(n, prio, g)]);
  const total = jobs.reduce((s, j) => s + j[0], 0), have = jobs.map(() => 0);
  await Promise.all(jobs.map(([size, go], i) => go((n) => { have[i] = Math.max(have[i], Math.min(size, n)); progress(have.reduce((a, b) => a + b, 0) / total); })));
}
/** The sprite sheet that the page's own styles use as well (gacha cut-ins). */
export const SPARKS = 'assets/fx/particles.webp';
/** The packs are only needed while loading. */
export function dropPacks() { packs.fill(null); for (const [f, u] of urls) if (f !== SPARKS) { URL.revokeObjectURL(u); urls.delete(f); } }
export async function bytes(f: string, prio = 3): Promise<ArrayBuffer> {
  const e = list?.files[f]; if (e) { const p = await pack(e[0], prio); return p.slice(e[1], e[1] + e[2]).buffer as ArrayBuffer; }
  if (list?.single[f]) return gunzip(b64buf(await takeSingle(f, prio)));
  const r = await fetch(f); if (!r.ok) throw new Error(`${f} ${r.status}`); return r.arrayBuffer();
}
/** A monster: its data and its picture share one file in artifact builds. */
export async function pair(f: string, prio: number): Promise<[ArrayBuffer, string]> {
  if (!list) return [await bytes(f + '.bin'), f + '.webp'];
  const j = await takeSingle(f, prio); return [await gunzip(b64buf(j.bin)), URL.createObjectURL(new Blob([b64buf(j.img)], { type: 'image/webp' }))];
}
/** An address an image can be shown from. */
export async function imageUrl(f: string, prio = 3) { if (list?.files[f] && !urls.has(f)) { const b = await bytes(f, prio); if (!urls.has(f)) urls.set(f, URL.createObjectURL(new Blob([b], { type: 'image/webp' }))); } return urls.get(f) ?? f; }
/** Same, for images a model refers to: call `images` first. */
export const urlOf = (f: string) => urls.get(f) ?? f;
export const cssUrl = (f: string) => (list && !urls.has(f) ? 'none' : `url(${urlOf(f)})`);
export const images = (dir: string, prio = 3) => Promise.all(Object.keys(list?.files ?? {}).filter((f) => f.startsWith(dir) && f.endsWith('.webp')).map((f) => imageUrl(f, prio)));
export const json = async (f: string, prio = 3) => JSON.parse(new TextDecoder().decode(await bytes(f, prio)));
