/**
 * 端末ローカル時刻での日付キー（YYYY-MM-DD）。
 * 写真のグルーピング・DB・ディレクトリ名はすべてこのキーで揃える。
 * toISOString() は UTC になり日付がずれるので使わない。
 */
export function toDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
