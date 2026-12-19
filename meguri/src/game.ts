// めぐり のルールと数値。画面は持たない。
// 時刻はすべて「ローカル時刻の秒」(1970-01-01 00:00 ローカルからの秒数)で扱う。
// 天体の位置は現実の時刻だけで決まるので、閉じていた間に何回しるしを通ったかも計算で出せる。

export interface Ring {
  name: string;
  body: string;
  period: number; // 1周の秒数
  slots: number; // しるしを置ける場所の数
  base: number; // しるし1つが1回通られたときの光
  markCost: number;
  markGrow: number;
  glowCost: number;
  unlockCost: number;
  radius: number; // 盤の半径に対する割合
  color: string;
}

export const RINGS: Ring[] = [
  { name: '秒の輪', body: '秒の月', period: 60, slots: 60, base: 2, markCost: 10, markGrow: 1.12, glowCost: 120, unlockCost: 0, radius: 0.9, color: '#9fd3ff' },
  { name: '分の輪', body: '分の星', period: 3600, slots: 60, base: 400, markCost: 400, markGrow: 1.15, glowCost: 6000, unlockCost: 300, radius: 0.66, color: '#ffd27a' },
  { name: '時の輪', body: '時の惑星', period: 43200, slots: 12, base: 12000, markCost: 20000, markGrow: 1.3, glowCost: 3e5, unlockCost: 15000, radius: 0.42, color: '#ff9fb0' },
];

// 2つの天体が同じ向きにそろう(会合)間隔。どちらも 12 時間を割り切るので 0:00 と 12:00 に全部がそろう。
export const CONJ = [
  { name: '秒と分の会合', a: 0, b: 1, period: 3600 / 59, seconds: 10 },
  { name: '分と時の会合', a: 1, b: 2, period: 43200 / 11, seconds: 300 },
];

export const NEWMOON_NEED = 1e6;
export const CAP_MAX = 11;

export interface State {
  v: 1;
  light: number;
  runTotal: number; // この周回で得た光
  lifeTotal: number;
  stardust: number;
  moons: number; // 新月を迎えた回数
  marks: boolean[][];
  glow: number[];
  unlocked: boolean[];
  chain: number;
  conj: number;
  cap: number;
  tap: number;
  lastSeen: number; // 最後に計算した時刻(UNIX ミリ秒)
}

export function newState(nowMs: number): State {
  return {
    v: 1,
    light: 10,
    runTotal: 0,
    lifeTotal: 0,
    stardust: 0,
    moons: 0,
    marks: RINGS.map((r) => Array(r.slots).fill(false)),
    glow: RINGS.map(() => 0),
    unlocked: RINGS.map((r) => r.unlockCost === 0),
    chain: 0,
    conj: 0,
    cap: 0,
    tap: 0,
    lastSeen: nowMs,
  };
}

const KEY = 'meguri-save-v1';

export function load(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as State;
    if (s.v !== 1) return null;
    return s;
  } catch {
    return null;
  }
}

export function save(s: State) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function wipe() {
  localStorage.removeItem(KEY);
}

// ---- 倍率と値 ----

export const globalMult = (s: State) => 1 + 0.1 * s.stardust;
export const chainBonus = (s: State) => 0.25 * s.chain;
export const capSeconds = (s: State) => (2 + 2 * s.cap) * 3600;

export function neighbors(s: State, r: number, k: number): number {
  const m = s.marks[r];
  const n = m.length;
  return (m[(k + 1) % n] ? 1 : 0) + (m[(k + n - 1) % n] ? 1 : 0);
}

export function markValue(s: State, r: number, k: number): number {
  return RINGS[r].base * 2 ** s.glow[r] * (1 + chainBonus(s) * neighbors(s, r, k)) * globalMult(s);
}

export function ringRate(s: State, r: number): number {
  if (!s.unlocked[r]) return 0;
  let sum = 0;
  s.marks[r].forEach((on, k) => {
    if (on) sum += markValue(s, r, k);
  });
  return sum / RINGS[r].period;
}

export const rate = (s: State) => RINGS.reduce((a, _, r) => a + ringRate(s, r), 0);

export const conjValue = (s: State, c: number) => rate(s) * CONJ[c].seconds * (1 + s.conj);
export const conjActive = (s: State, c: number) => s.unlocked[CONJ[c].a] && s.unlocked[CONJ[c].b];

export const tapValue = (s: State) => Math.max(1 + s.tap, rate(s) * (1 + s.tap));

// ---- 時刻 ----

export const localSec = (ms: number) => ms / 1000 - new Date(ms).getTimezoneOffset() * 60;

/** 天体の角度(0〜1、真上が 0、時計回り) */
export const phase = (r: number, t: number) => (((t % RINGS[r].period) + RINGS[r].period) % RINGS[r].period) / RINGS[r].period;

/** (t0, t1] の間に、周期 period で off の位置を何回通ったか */
export function crossings(period: number, off: number, t0: number, t1: number): number {
  return Math.max(0, Math.floor((t1 - off) / period) - Math.floor((t0 - off) / period));
}

export interface Hit {
  r: number;
  k: number;
  n: number;
  value: number;
}
export interface ConjHit {
  c: number;
  n: number;
  value: number;
}
export interface Gain {
  total: number;
  hits: Hit[];
  conj: ConjHit[];
}

/** t0〜t1(ローカル秒)の間に入る光を計算して state に足す */
export function accrue(s: State, t0: number, t1: number): Gain {
  const g: Gain = { total: 0, hits: [], conj: [] };
  if (!(t1 > t0)) return g;
  RINGS.forEach((ring, r) => {
    if (!s.unlocked[r]) return;
    s.marks[r].forEach((on, k) => {
      if (!on) return;
      const n = crossings(ring.period, (k * ring.period) / ring.slots, t0, t1);
      if (n > 0) {
        const value = markValue(s, r, k) * n;
        g.hits.push({ r, k, n, value });
        g.total += value;
      }
    });
  });
  CONJ.forEach((c, i) => {
    if (!conjActive(s, i)) return;
    const n = crossings(c.period, 0, t0, t1);
    if (n > 0) {
      const value = conjValue(s, i) * n;
      g.conj.push({ c: i, n, value });
      g.total += value;
    }
  });
  give(s, g.total);
  return g;
}

export function give(s: State, v: number) {
  s.light += v;
  s.runTotal += v;
  s.lifeTotal += v;
}

/** 次の会合までの秒数 */
export function untilConj(c: number, t: number): number {
  const p = CONJ[c].period;
  return p - (((t % p) + p) % p);
}

// ---- 買い物 ----

export const markCount = (s: State, r: number) => s.marks[r].filter(Boolean).length;
export const markCost = (s: State, r: number) => RINGS[r].markCost * RINGS[r].markGrow ** markCount(s, r);
export const glowCost = (s: State, r: number) => RINGS[r].glowCost * 6 ** s.glow[r];
export const chainCost = (s: State) => 1000 * 10 ** s.chain;
export const conjCost = (s: State) => 3000 * 8 ** s.conj;
export const capCost = (s: State) => 2000 * 5 ** s.cap;
export const tapCost = (s: State) => 50 * 4 ** s.tap;

function pay(s: State, cost: number): boolean {
  if (s.light < cost) return false;
  s.light -= cost;
  return true;
}

export function placeMark(s: State, r: number, k: number): boolean {
  if (!s.unlocked[r] || s.marks[r][k]) return false;
  if (!pay(s, markCost(s, r))) return false;
  s.marks[r][k] = true;
  return true;
}

/** おまかせ: となりにしるしが多い空き場所を選ぶ */
export function bestSlot(s: State, r: number): number {
  let best = -1;
  let bestN = -1;
  s.marks[r].forEach((on, k) => {
    if (on) return;
    const n = neighbors(s, r, k);
    if (n > bestN) {
      best = k;
      bestN = n;
    }
  });
  return best;
}

export function unlockRing(s: State, r: number): boolean {
  if (s.unlocked[r] || !pay(s, RINGS[r].unlockCost)) return false;
  s.unlocked[r] = true;
  return true;
}

export function buyGlow(s: State, r: number): boolean {
  if (!s.unlocked[r] || !pay(s, glowCost(s, r))) return false;
  s.glow[r]++;
  return true;
}

export function buy(s: State, what: 'chain' | 'conj' | 'cap' | 'tap'): boolean {
  const cost = { chain: chainCost, conj: conjCost, cap: capCost, tap: tapCost }[what](s);
  if (what === 'cap' && s.cap >= CAP_MAX) return false;
  if (!pay(s, cost)) return false;
  s[what]++;
  return true;
}

// ---- 新月(やりなおし) ----

export const newMoonGain = (s: State) => Math.floor(Math.sqrt(s.runTotal / NEWMOON_NEED));

export function newMoon(s: State): boolean {
  const gain = newMoonGain(s);
  if (gain < 1) return false;
  const fresh = newState(s.lastSeen);
  fresh.stardust = s.stardust + gain;
  fresh.moons = s.moons + 1;
  fresh.lifeTotal = s.lifeTotal;
  fresh.cap = s.cap; // 器は残す
  Object.assign(s, fresh);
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
  const s = sec % 60;
  const p = (x: number) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}
