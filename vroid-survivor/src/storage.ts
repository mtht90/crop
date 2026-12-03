// 読み込んだVRMはブラウザの中(IndexedDB)にだけ保存する
const DB = 'dressup-survivor';
const STORE = 'files';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveVRM(buf: ArrayBuffer | null): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      if (buf) tx.objectStore(STORE).put(buf, 'vrm');
      else tx.objectStore(STORE).delete('vrm');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* 保存できなくても遊べる */
  }
}

export async function loadVRM(): Promise<ArrayBuffer | null> {
  try {
    const db = await open();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE).objectStore(STORE).get('vrm');
      req.onsuccess = () => resolve((req.result as ArrayBuffer) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export interface Best {
  time: number;
  kills: number;
  level: number;
  cleared: boolean;
}

export function loadBest(): Best | null {
  try {
    return JSON.parse(localStorage.getItem('vs-best') ?? 'null');
  } catch {
    return null;
  }
}

export function saveBest(b: Best): void {
  localStorage.setItem('vs-best', JSON.stringify(b));
}
