/**
 * 写真の保存先: IndexedDB `photolog`
 *   photos: { id(自動), dateKey: 'YYYY-MM-DD', takenAt: epoch ms, blob: JPEG, width, height }
 *           index byDate: [dateKey, takenAt]
 *   thumbs: { id(= photos.id), blob: 長辺 THUMB_SIZE の JPEG }   … v2 で追加(カレンダー用)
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
export type NewPhoto = Omit<Photo, 'id'>;
export type DaySummary = { dateKey: string; count: number; firstId: number };

const DB_NAME = 'photolog';
const DB_VERSION = 2;
const PHOTOS = 'photos';
const THUMBS = 'thumbs';
export const THUMB_SIZE = 256;

let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      if (e.oldVersion < 1) {
        const s = db.createObjectStore(PHOTOS, { keyPath: 'id', autoIncrement: true });
        s.createIndex('byDate', ['dateKey', 'takenAt']);
      }
      if (e.oldVersion < 2) {
        db.createObjectStore(THUMBS, { keyPath: 'id' });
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

function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error ?? new Error('保存が中断されました'));
  });
}

const dayRange = (dateKey: string) => IDBKeyRange.bound([dateKey, -Infinity], [dateKey, Infinity]);
const spanRange = (from: string, to: string) => IDBKeyRange.bound([from, -Infinity], [to, Infinity]);

/** 写真とサムネイルを1つのトランザクションで保存 */
export async function addPhoto(p: NewPhoto, thumb: Blob | null): Promise<number> {
  const db = await open();
  const tx = db.transaction([PHOTOS, THUMBS], 'readwrite');
  const id = (await done(tx.objectStore(PHOTOS).add(p))) as number;
  if (thumb) tx.objectStore(THUMBS).put({ id, blob: thumb });
  await committed(tx);
  return id;
}

export async function deletePhoto(id: number): Promise<void> {
  const db = await open();
  const tx = db.transaction([PHOTOS, THUMBS], 'readwrite');
  tx.objectStore(PHOTOS).delete(id);
  tx.objectStore(THUMBS).delete(id);
  await committed(tx);
}

export async function countOn(dateKey: string): Promise<number> {
  const db = await open();
  return done(db.transaction(PHOTOS).objectStore(PHOTOS).index('byDate').count(dayRange(dateKey)));
}

export async function listOn(dateKey: string): Promise<Photo[]> {
  const db = await open();
  return done(db.transaction(PHOTOS).objectStore(PHOTOS).index('byDate').getAll(dayRange(dateKey))) as Promise<Photo[]>;
}

export async function lastOn(dateKey: string): Promise<Photo | null> {
  const db = await open();
  const cur = await done(db.transaction(PHOTOS).objectStore(PHOTOS).index('byDate').openCursor(dayRange(dateKey), 'prev'));
  return (cur?.value as Photo | undefined) ?? null;
}

/** その日の写真の id と撮影時刻を撮影順に。Blob は読まない(タイムライン・ログ一覧用) */
export async function shotsOn(dateKey: string): Promise<{ id: number; takenAt: number }[]> {
  const db = await open();
  const idx = db.transaction(PHOTOS).objectStore(PHOTOS).index('byDate');
  const out: { id: number; takenAt: number }[] = [];
  await new Promise<void>((resolve, reject) => {
    const req = idx.openKeyCursor(dayRange(dateKey));
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return resolve();
      out.push({ id: cur.primaryKey as number, takenAt: (cur.key as [string, number])[1] });
      cur.continue();
    };
  });
  return out;
}

/** サムネイル。無ければ元の写真から作って保存しておく(v1 の写真・復元直後など) */
export async function thumbOf(id: number, make: (b: Blob) => Promise<Blob>): Promise<Blob | null> {
  const t = await getThumb(id);
  if (t) return t;
  const p = await getPhoto(id);
  if (!p) return null;
  const blob = await make(p.blob);
  await putThumb(id, blob);
  return blob;
}

/** from〜to(両端含む)の日ごとの枚数と先頭の1枚。Blob は読まない(キーだけ走査) */
export async function summarize(from: string, to: string): Promise<Map<string, DaySummary>> {
  const db = await open();
  const idx = db.transaction(PHOTOS).objectStore(PHOTOS).index('byDate');
  const out = new Map<string, DaySummary>();
  await new Promise<void>((resolve, reject) => {
    const req = idx.openKeyCursor(spanRange(from, to));
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return resolve();
      const dateKey = (cur.key as [string, number])[0];
      const s = out.get(dateKey);
      if (s) s.count++;
      else out.set(dateKey, { dateKey, count: 1, firstId: cur.primaryKey as number });
      cur.continue();
    };
  });
  return out;
}

export async function getThumb(id: number): Promise<Blob | null> {
  const db = await open();
  const row = (await done(db.transaction(THUMBS).objectStore(THUMBS).get(id))) as { blob: Blob } | undefined;
  return row?.blob ?? null;
}

export async function putThumb(id: number, blob: Blob): Promise<void> {
  const db = await open();
  const tx = db.transaction(THUMBS, 'readwrite');
  tx.objectStore(THUMBS).put({ id, blob });
  await committed(tx);
}

export async function getPhoto(id: number): Promise<Photo | null> {
  const db = await open();
  return ((await done(db.transaction(PHOTOS).objectStore(PHOTOS).get(id))) as Photo | undefined) ?? null;
}

/** 全写真を日付順に1枚ずつ渡す(書き出し用。全件を一度にメモリに載せない) */
export async function eachPhoto(fn: (p: Photo) => Promise<void> | void, from = '0000-00-00', to = '9999-99-99'): Promise<void> {
  // カーソルは await をまたげないので、まず id だけ集めてから1枚ずつ読む
  const db = await open();
  const ids = (await done(db.transaction(PHOTOS).objectStore(PHOTOS).index('byDate').getAllKeys(spanRange(from, to)))) as number[];
  for (const id of ids) {
    const p = await getPhoto(id);
    if (p) await fn(p);
  }
}

/** 同じ撮影時刻の写真がすでにあるか(復元で重複させないため) */
export async function existsAt(dateKey: string, takenAt: number): Promise<boolean> {
  const db = await open();
  const n = await done(db.transaction(PHOTOS).objectStore(PHOTOS).index('byDate').count(IDBKeyRange.only([dateKey, takenAt])));
  return n > 0;
}

export async function stats(): Promise<{ photos: number; days: number }> {
  const all = await summarize('0000-00-00', '9999-99-99');
  let photos = 0;
  for (const s of all.values()) photos += s.count;
  return { photos, days: all.size };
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
