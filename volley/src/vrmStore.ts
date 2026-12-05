// キャラクター(VRM)の一覧: public/vrm/ に置いたもの + 端末に読み込んだもの
const BASE = import.meta.env.BASE_URL;
export interface CharSource { id: string; name: string }
export const DUMMY: CharSource = { id: 'dummy', name: '仮キャラ(VRMなし)' };

const DB = 'spike-stars';
const STORE = 'vrm';
function db(): Promise<IDBDatabase> {
  return new Promise((ok, ng) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, ng) => {
    const r = f(d.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
}

export async function listSources(): Promise<CharSource[]> {
  const out: CharSource[] = [];
  try {
    const res = await fetch(`${BASE}vrm/index.json`, { cache: 'no-cache' });
    if (res.ok) for (const f of (await res.json()) as string[]) out.push({ id: `file:${f}`, name: f.replace(/\.vrm$/i, '') });
  } catch { /* 一覧が無いときは空 */ }
  try {
    const keys = (await tx('readonly', (s) => s.getAllKeys())) as string[];
    for (const k of keys) out.push({ id: `local:${k}`, name: `${k.replace(/\.vrm$/i, '')}(この端末)` });
  } catch { /* IndexedDB が使えない環境 */ }
  return out;
}

export async function addLocal(file: File): Promise<void> {
  const buf = await file.arrayBuffer();
  await tx('readwrite', (s) => s.put(buf, file.name));
}

export async function removeLocal(id: string): Promise<void> {
  if (id.startsWith('local:')) await tx('readwrite', (s) => s.delete(id.slice(6)));
}

const cache = new Map<string, Promise<ArrayBuffer>>();
export function loadBuffer(id: string): Promise<ArrayBuffer> {
  let p = cache.get(id);
  if (!p) {
    p = id.startsWith('file:')
      ? fetchVrm(id.slice(5))
      : tx('readonly', (s) => s.get(id.slice(6))).then((b) => b as ArrayBuffer);
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

// .vrm をそのまま置けない配信先(claude.ai のアーティファクトなど)では、
// 同じ名前の .b64.txt(base64テキスト)を代わりに読む
async function fetchVrm(file: string): Promise<ArrayBuffer> {
  const url = `${BASE}vrm/${encodeURIComponent(file)}`;
  const r = await fetch(url).catch(() => null);
  if (r && r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) return r.arrayBuffer();
  const t = await fetch(url.replace(/\.vrm$/i, '.b64.txt'));
  if (!t.ok) throw new Error(`${t.status}`);
  const bin = atob((await t.text()).trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
