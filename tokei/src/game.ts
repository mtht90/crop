// ルールと数値。画面は持たない。
// 時刻はすべて「ローカル時刻の秒」(1970-01-01 00:00 ローカルからの秒数)で扱う。
// 針の向きは現実の時刻だけで決まるので、閉じていた間に何回赤い点を通ったかも計算で出せる。

export interface Hand {
  name: string;
  period: number; // 1周の秒数
  base: number; // 赤い点を1回通ったときのポイント
  powerCost: number;
}

// 秒針は1分、分針は1時間、時針は12時間で1周する
export const HANDS: Hand[] = [
  { name: '秒針', period: 60, base: 1, powerCost: 30 },
  { name: '分針', period: 3600, base: 60, powerCost: 600 },
  { name: '時針', period: 43200, base: 1000, powerCost: 8000 },
];

export const SLOTS = 60; // 赤い点を置ける場所(文字盤の目盛り)
export const CAP_MAX = 11;

export interface State {
  v: 1;
  point: number;
  total: number;
  marks: boolean[];
  power: number[];
  cap: number;
  lastSeen: number; // 最後に計算した時刻(UNIX ミリ秒)
}

export function newState(nowMs: number): State {
  return {
    v: 1,
    point: 0,
    total: 0,
    marks: Array.from({ length: SLOTS }, (_, k) => k === 0), // はじめは12時に1つ
    power: HANDS.map(() => 0),
    cap: 0,
    lastSeen: nowMs,
  };
}

const KEY = 'tokei-save-v1';

export function load(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as State;
    return s.v === 1 ? s : null;
  } catch {
    return null;
  }
}
export const save = (s: State) => localStorage.setItem(KEY, JSON.stringify(s));
export const wipe = () => localStorage.removeItem(KEY);

// ---- 値 ----

export const handValue = (s: State, h: number) => HANDS[h].base * 2 ** s.power[h];
export const markCount = (s: State) => s.marks.filter(Boolean).length;
/** 1分あたりの平均 */
export const perMinute = (s: State) => HANDS.reduce((a, _, h) => a + (handValue(s, h) * markCount(s) * 60) / HANDS[h].period, 0);
export const capSeconds = (s: State) => (2 + 2 * s.cap) * 3600;

// ---- 時刻 ----

export const localSec = (ms: number) => ms / 1000 - new Date(ms).getTimezoneOffset() * 60;

/** 針の向き(0〜1、12時が 0、時計回り) */
export const angle = (h: number, t: number) => {
  const p = HANDS[h].period;
  return (((t % p) + p) % p) / p;
};

/** (t0, t1] の間に、周期 period で off の位置を何回通ったか */
export function crossings(period: number, off: number, t0: number, t1: number): number {
  return Math.max(0, Math.floor((t1 - off) / period) - Math.floor((t0 - off) / period));
}

export interface Hit {
  h: number;
  k: number;
  value: number;
}

/** t0〜t1(ローカル秒)の間に入るポイントを計算して state に足す */
export function accrue(s: State, t0: number, t1: number): { total: number; hits: Hit[] } {
  const hits: Hit[] = [];
  let total = 0;
  if (!(t1 > t0)) return { total, hits };
  HANDS.forEach((hand, h) => {
    s.marks.forEach((on, k) => {
      if (!on) return;
      const n = crossings(hand.period, (k * hand.period) / SLOTS, t0, t1);
      if (n > 0) {
        const value = handValue(s, h) * n;
        hits.push({ h, k, value });
        total += value;
      }
    });
  });
  s.point += total;
  s.total += total;
  return { total, hits };
}

// ---- 強化 ----

export const markCost = (s: State) => 10 * 1.25 ** (markCount(s) - 1);
export const powerCost = (s: State, h: number) => HANDS[h].powerCost * 5 ** s.power[h];
export const capCost = (s: State) => 200 * 4 ** s.cap;

function pay(s: State, cost: number): boolean {
  if (s.point < cost) return false;
  s.point -= cost;
  return true;
}

export function placeMark(s: State, k: number): boolean {
  if (s.marks[k] || !pay(s, markCost(s))) return false;
  s.marks[k] = true;
  return true;
}

export function buyPower(s: State, h: number): boolean {
  if (!pay(s, powerCost(s, h))) return false;
  s.power[h]++;
  return true;
}

export function buyCap(s: State): boolean {
  if (s.cap >= CAP_MAX || !pay(s, capCost(s))) return false;
  s.cap++;
  return true;
}

// ---- 数の表示 ----

const UNITS = ['', '万', '億', '兆', '京', '垓', '𥝱', '穣', '溝', '澗', '正', '載', '極'];

export function fmt(n: number): string {
  if (!isFinite(n)) return '∞';
  if (n < 100) return (Math.floor(n * 10) / 10).toLocaleString('ja-JP');
  if (n < 1e4) return Math.floor(n).toLocaleString('ja-JP');
  const u = Math.floor(Math.log10(n) / 4);
  if (u >= UNITS.length) return n.toExponential(2);
  const v = n / 10 ** (u * 4);
  return (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.floor(v).toString()) + UNITS[u];
}

export function fmtDur(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const p = (x: number) => String(x).padStart(2, '0');
  return h > 0 ? `${h}時間${p(m)}分` : `${m}分${p(sec % 60)}秒`;
}
