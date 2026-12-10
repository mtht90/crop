/** タイムゾーン付きの「毎日 HH:MM」「毎時 MM 分」の次の時刻(UTC epoch ms)を求める */

export function isValidTime(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

type Parts = { y: number; mo: number; d: number; h: number; mi: number };

function partsIn(tz: string, t: number): Parts {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute };
}

/** tz での壁時計 (y,mo,d,h,mi) に当たる UTC epoch ms */
function wallToUtc(tz: string, y: number, mo: number, d: number, h: number, mi: number): number {
  const want = Date.UTC(y, mo - 1, d, h, mi);
  let t = want;
  for (let i = 0; i < 3; i++) {
    const p = partsIn(tz, t);
    const diff = want - Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
    if (diff === 0) break;
    t += diff;
  }
  return t;
}

/** now より後で、最初に tz の時計が time(HH:MM) になる時刻 */
export function nextOccurrence(time: string, tz: string, now: number): number {
  const [h, mi] = time.split(':').map(Number);
  const today = partsIn(tz, now);
  for (let add = 0; add < 3; add++) {
    const base = new Date(Date.UTC(today.y, today.mo - 1, today.d + add));
    const t = wallToUtc(tz, base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), h, mi);
    if (t > now) return t;
  }
  throw new Error('unreachable');
}

/** tz での日付キー YYYY-MM-DD */
export function dateKeyIn(tz: string, t: number): string {
  const p = partsIn(tz, t);
  return `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** 声かけを送る分(各時間の 30 分。その時間にまだ撮っていなければ送る) */
export const NUDGE_MINUTE = 30;

export function isValidHour(h: unknown): h is number {
  return Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;
}

/** now より後で、tz の時計が「from時〜to時 の NUDGE_MINUTE 分」になる最初の時刻 */
export function nextHourly(from: number, to: number, tz: string, now: number): number {
  const p = partsIn(tz, now);
  for (let k = 0; k <= 48; k++) {
    const base = new Date(Date.UTC(p.y, p.mo - 1, p.d, p.h + k));
    const h = base.getUTCHours();
    if (h < from || h > to) continue;
    const t = wallToUtc(tz, base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), h, NUDGE_MINUTE);
    if (t > now) return t;
  }
  throw new Error('unreachable');
}

/** tz での「日付と時」 例 '2026-12-10T14'(同じ時間に撮ったかの判定用) */
export function hourKeyIn(tz: string, t: number): string {
  const p = partsIn(tz, t);
  return `${dateKeyIn(tz, t)}T${String(p.h).padStart(2, '0')}`;
}
