/** 端末ローカル時刻の日付キー(YYYY-MM-DD)。toISOString() は UTC なので使わない。 */
export function toDateKey(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** 'YYYY-MM-DD' → '12月10日(木)' */
export function formatDateKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const w = WEEKDAYS[new Date(y, m - 1, d).getDay()];
  return `${m}月${d}日(${w})`;
}

export function isDateKey(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/** epoch ms → 'HH:MM'(端末ローカル) */
export function hhmm(t: number | Date): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const WEEKDAYS = '日月火水木金土';
