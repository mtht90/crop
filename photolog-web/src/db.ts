/**
 * 写真の保存先: IndexedDB `photolog` / ストア `photos`
 *   { id(自動), dateKey: 'YYYY-MM-DD', takenAt: epoch ms, blob: JPEG, width, height }
 *   インデックス byDate: [dateKey, takenAt] … その日の写真を撮影順に取る
 * スキーマを変えるときは DB_VERSION を上げ、onupgradeneeded に oldVersion ごとの手順を足す。
 */
export type Photo = {
  id: number;
  dateKey: string;
  takenAt: number;
  blob: Blob;
  width: number;
  height: number;
};

const DB_NAME = 'photolog';
const DB_VERSION = 1;
const STORE = 'photos';

let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      if (e.oldVersion < 1) {
        const s = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        s.createIndex('byDate', ['dateKey', 'takenAt']);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbp = null; reject(req.error); };
  });
  return dbp;
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dayRange(dateKey: string): IDBKeyRange {
  return IDBKeyRange.bound([dateKey, -Infinity], [dateKey, Infinity]);
}

export async function addPhoto(p: Omit<Photo, 'id'>): Promise<number> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  const id = await done(tx.objectStore(STORE).add(p));
  await new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  return id as number;
}

export async function countOn(dateKey: string): Promise<number> {
  const db = await open();
  return done(db.transaction(STORE).objectStore(STORE).index('byDate').count(dayRange(dateKey)));
}

export async function listOn(dateKey: string): Promise<Photo[]> {
  const db = await open();
  return done(db.transaction(STORE).objectStore(STORE).index('byDate').getAll(dayRange(dateKey))) as Promise<Photo[]>;
}

/** その日の最後の1枚(サムネイル用) */
export async function lastOn(dateKey: string): Promise<Photo | null> {
  const db = await open();
  const idx = db.transaction(STORE).objectStore(STORE).index('byDate');
  const cur = await done(idx.openCursor(dayRange(dateKey), 'prev'));
  return (cur?.value as Photo | undefined) ?? null;
}

/**
 * ブラウザに「容量が足りなくても消さないで」と頼む。
 * iOS はホーム画面に追加したアプリなら 7 日ルールで消されない。
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
