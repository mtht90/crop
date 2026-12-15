// 読み込んだ VRM と記録をとっておく(VRM は大きいので IndexedDB、記録は localStorage)

const DB = 'uchikomi';
const STORE = 'files';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const cacheGet = (url: string) => tx<ArrayBuffer | undefined>('readonly', (s) => s.get(`cache:${url}`));
export const cachePut = (url: string, data: ArrayBuffer) => tx('readwrite', (s) => s.put(data, `cache:${url}`));

export const saveVrm = (name: string, data: ArrayBuffer) => tx('readwrite', (s) => s.put({ name, data }, 'vrm'));
export const loadSavedVrm = () => tx<{ name: string; data: ArrayBuffer } | undefined>('readonly', (s) => s.get('vrm'));
export const clearVrm = () => tx('readwrite', (s) => s.delete('vrm'));

export type Mode = 'endless' | 'time60' | 'sprint20';

export type Record_ = { score: number; kpm: number; acc: number; time: number; at: number };

export function getBest(mode: Mode): Record_ | null {
  try {
    return JSON.parse(localStorage.getItem(`uchikomi.best.${mode}`) ?? 'null');
  } catch {
    return null;
  }
}

/** 自己ベストなら保存して true */
export function submit(mode: Mode, r: Record_): boolean {
  const best = getBest(mode);
  const better = !best || (mode === 'sprint20' ? r.time < best.time : r.score > best.score);
  if (better) localStorage.setItem(`uchikomi.best.${mode}`, JSON.stringify(r));
  return better;
}
