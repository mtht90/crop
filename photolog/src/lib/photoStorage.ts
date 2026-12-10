import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { insertPhoto, type PhotoRow } from './db';
import { toDateKey } from './date';

/**
 * 保存レイアウト:
 *   <documentDirectory>/photos/<YYYY-MM-DD>/<taken_at>.jpg
 * DB にはファイル名だけを持ち、絶対 URI は実行時に組み立てる
 * （iOS はアプリ更新でコンテナパスが変わるため、絶対パスを DB に保存しない）。
 */
const PHOTOS_ROOT = 'photos';

function dayDirectory(dateKey: string): Directory {
  return new Directory(Paths.document, PHOTOS_ROOT, dateKey);
}

export function photoUri(row: Pick<PhotoRow, 'date_key' | 'file_name'>): string {
  return new File(dayDirectory(row.date_key), row.file_name).uri;
}

/**
 * 一時ファイルとして書き出された写真を日付ディレクトリへ移動し、DB に登録する。
 * @param tempPath file:// 有無どちらでも可
 */
export async function persistCapturedPhoto(
  db: SQLiteDatabase,
  tempPath: string,
  meta: { width: number | null; height: number | null },
  takenAt: Date = new Date(),
): Promise<PhotoRow> {
  const dateKey = toDateKey(takenAt);
  const dir = dayDirectory(dateKey);
  if (!dir.exists) dir.create({ intermediates: true });

  const fileName = `${takenAt.getTime()}.jpg`;
  const src = new File(tempPath.startsWith('file://') ? tempPath : `file://${tempPath}`);
  const dest = new File(dir, fileName);
  await src.move(dest);

  const row: Omit<PhotoRow, 'id'> = {
    date_key: dateKey,
    taken_at: takenAt.getTime(),
    file_name: fileName,
    width: meta.width,
    height: meta.height,
  };
  try {
    const id = await insertPhoto(db, row);
    return { id, ...row };
  } catch (e) {
    // DB 登録に失敗したら孤立ファイルを残さない
    if (dest.exists) dest.delete();
    throw e;
  }
}
