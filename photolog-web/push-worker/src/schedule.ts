/** タイムゾーン付きの「毎日 HH:MM」の次の時刻(UTC epoch ms)を求める */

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
