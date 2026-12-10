import { addPhoto, eachPhoto, existsAt, type NewPhoto } from './db';
import { isDateKey, toDateKey } from './date';
import { thumbFromBlob } from './image';
import { makeZip, readZip, type ZipInput } from './zip';

/**
 * バックアップ ZIP の中身:
 *   photolog.json                         … { app: 'photolog', version: 1, photos: [{ file, dateKey, takenAt, width, height }] }
 *   photos/YYYY-MM-DD/HHMMSS-<takenAt>.jpg
 * photolog.json が無くても、ファイル名から日付と撮影時刻を読んで復元できる。
 */
type ManifestItem = { file: string; dateKey: string; takenAt: number; width: number; height: number };
type Progress = (msg: string) => void;

const pad = (n: number) => String(n).padStart(2, '0');

export async function exportZip(range: { from?: string; to?: string }, progress: Progress): Promise<{ blob: Blob; name: string; count: number }> {
  const files: ZipInput[] = [];
  const items: ManifestItem[] = [];
  progress('写真を集めています…');
  await eachPhoto((p) => {
    const d = new Date(p.takenAt);
    const file = `photos/${p.dateKey}/${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${p.takenAt}.jpg`;
    files.push({ name: file, data: p.blob, date: d });
    items.push({ file, dateKey: p.dateKey, takenAt: p.takenAt, width: p.width, height: p.height });
  }, range.from, range.to);
  if (!files.length) throw new Error('書き出す写真がありません');
  const manifest = new Blob([JSON.stringify({ app: 'photolog', version: 1, photos: items }, null, 1)], { type: 'application/json' });
  files.unshift({ name: 'photolog.json', data: manifest, date: new Date() });
  const blob = await makeZip(files, (i, n) => progress(`ZIP を作っています… ${i} / ${n}`));
  const label = range.from && range.to ? `${range.from}_${range.to}` : `all-${toDateKey()}`;
  return { blob, name: `photolog-${label}.zip`, count: items.length };
}

/** 共有シート(iOS は「ファイルに保存」)が使えればそれで、だめならダウンロード */
export async function deliverFile(blob: Blob, name: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw new Error('キャンセルしました');
      // 共有に失敗したらダウンロードへ
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}

export async function importZip(file: Blob, progress: Progress): Promise<{ added: number; skipped: number }> {
  progress('ZIP を読んでいます…');
  const entries = await readZip(file);
  const byName = new Map(entries.map((e) => [e.name, e.data]));
  let items: ManifestItem[] = [];
  const mf = byName.get('photolog.json');
  if (mf) {
    const json = JSON.parse(await mf.text()) as { photos?: ManifestItem[] };
    items = (json.photos ?? []).filter((it) => isDateKey(it.dateKey) && Number.isFinite(it.takenAt) && byName.has(it.file));
  } else {
    for (const e of entries) {
      const m = /photos\/(\d{4}-\d{2}-\d{2})\/(?:\d{6}-)?(\d{10,})\.jpe?g$/i.exec(e.name);
      if (m) items.push({ file: e.name, dateKey: m[1], takenAt: Number(m[2]), width: 0, height: 0 });
    }
  }
  if (!items.length) throw new Error('このアプリのバックアップではないようです');

  let added = 0;
  let skipped = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    progress(`復元しています… ${i + 1} / ${items.length}`);
    if (await existsAt(it.dateKey, it.takenAt)) { skipped++; continue; }
    const blob = new Blob([await byName.get(it.file)!.arrayBuffer()], { type: 'image/jpeg' });
    const { thumb, width, height } = await thumbFromBlob(blob);
    const photo: NewPhoto = { dateKey: it.dateKey, takenAt: it.takenAt, blob, width: it.width || width, height: it.height || height };
    await addPhoto(photo, thumb);
    added++;
  }
  return { added, skipped };
}
