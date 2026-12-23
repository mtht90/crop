/** Reads the game's data files. A normal build fetches them one by one. An artifact build (VITE_PACKED=1, tools/pack-artifact.py)
 * has them gzipped inside JSON files, with everything the first screen needs joined into a few "packs" listed in index.html. */
export const PACKED = import.meta.env.VITE_PACKED === '1';
interface PackList { packs: [url: string, size: number][]; files: Record<string, [pack: number, from: number, len: number]> }
const list: PackList | null = PACKED ? JSON.parse(document.getElementById('packs')!.textContent!) : null;
const packs: Uint8Array[] = [], urls = new Map<string, string>();

export function b64buf(b64: string) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
export async function gunzip(b: ArrayBuffer): Promise<ArrayBuffer> {
  if ('DecompressionStream' in self) return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js'); return gunzipSync(new Uint8Array(b)).buffer as ArrayBuffer;
}
/** Text of a file, reporting the bytes as they arrive; a transfer that stalls for 20 s or fails is tried again. */
async function text(url: string, got: (n: number) => void): Promise<string> {
  for (let t = 0; ; t++) {
    const stop = new AbortController(); let n = 0, timer = 0; const wait = () => { clearTimeout(timer); timer = window.setTimeout(() => stop.abort(), 20000); };
    try {
      wait(); const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw new Error(`${url} ${r.status}`);
      const rd = r.body!.getReader(), dec = new TextDecoder(); let s = '';
      for (;;) { const { done, value } = await rd.read(); if (done) break; wait(); n += value.length; got(value.length); s += dec.decode(value, { stream: true }); }
      clearTimeout(timer); return s + dec.decode();
    } catch (e) { clearTimeout(timer); got(-n); if (t >= 4) throw e; await new Promise((r) => setTimeout(r, 500 * (t + 1))); }
  }
}
/** Fetch the packs (does nothing in a normal build). */
export async function loadPacks(progress: (bytes: number, total: number) => void) {
  if (!list) return; const total = list.packs.reduce((s, p) => s + p[1], 0); let sum = 0;
  await Promise.all(list.packs.map(async ([u], i) => { packs[i] = new Uint8Array(await gunzip(b64buf(JSON.parse(await text(u, (n) => { sum += n; progress(sum, total); }))))); }));
  for (const f of Object.keys(list.files)) if (f.endsWith('.webp')) urls.set(f, URL.createObjectURL(new Blob([slice(f)!], { type: 'image/webp' })));
}
/** The packs are only needed while loading. */
export function dropPacks() { packs.length = 0; for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); }
function slice(f: string): ArrayBuffer | null { const e = list?.files[f]; return e && packs[e[0]] ? packs[e[0]].slice(e[1], e[1] + e[2]).buffer as ArrayBuffer : null; }
/** Where an image can be read from: inside a pack, or its own address. */
export const urlOf = (f: string) => urls.get(f) ?? f;
export async function bytes(f: string): Promise<ArrayBuffer> {
  const s = slice(f); if (s) return s;
  if (PACKED && f.endsWith('.vrm')) return gunzip(b64buf(JSON.parse(await text(f.replace(/vrm$/, 'json'), () => {}))));
  const r = await fetch(f); if (!r.ok) throw new Error(`${f} ${r.status}`); return r.arrayBuffer();
}
export const json = async (f: string) => JSON.parse(new TextDecoder().decode(await bytes(f)));
