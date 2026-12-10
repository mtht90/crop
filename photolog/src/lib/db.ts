import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'photolog.db';

/** PRAGMA user_version で管理するスキーマバージョン */
const LATEST_VERSION = 1;

export type PhotoRow = {
  id: number;
  date_key: string; // YYYY-MM-DD（ローカル日付）
  taken_at: number; // epoch ms
  file_name: string; // photos/<date_key>/ 以下のファイル名
  width: number | null;
  height: number | null;
};

/** SQLiteProvider の onInit から呼ばれるマイグレーション */
export async function migrateDb(db: SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version >= LATEST_VERSION) return;

  if (version === 0) {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS photos (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        date_key  TEXT    NOT NULL,
        taken_at  INTEGER NOT NULL,
        file_name TEXT    NOT NULL,
        width     INTEGER,
        height    INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_photos_date ON photos(date_key, taken_at);
    `);
    version = 1;
  }

  await db.execAsync(`PRAGMA user_version = ${LATEST_VERSION}`);
}

export async function insertPhoto(
  db: SQLiteDatabase,
  p: Omit<PhotoRow, 'id'>,
): Promise<number> {
  const res = await db.runAsync(
    'INSERT INTO photos (date_key, taken_at, file_name, width, height) VALUES (?, ?, ?, ?, ?)',
    p.date_key,
    p.taken_at,
    p.file_name,
    p.width,
    p.height,
  );
  return res.lastInsertRowId;
}

export async function countPhotosOn(db: SQLiteDatabase, dateKey: string): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM photos WHERE date_key = ?',
    dateKey,
  );
  return row?.n ?? 0;
}

export async function listPhotosOn(db: SQLiteDatabase, dateKey: string): Promise<PhotoRow[]> {
  return db.getAllAsync<PhotoRow>(
    'SELECT * FROM photos WHERE date_key = ? ORDER BY taken_at ASC',
    dateKey,
  );
}
