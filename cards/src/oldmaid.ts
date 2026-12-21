// ババ抜きのルール(見た目に関係しない部分)

export const JOKER = 52;
export const BACK = 53;

/** カードid: 0..51 = スート(0♠ 1♥ 2♦ 3♣)×13 + ランク(0=A … 12=K)、52 = ジョーカー */
export const rankOf = (id: number) => (id === JOKER ? -1 : id % 13);

export function shuffle<T>(a: T[], rnd = Math.random): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function newDeck(): number[] {
  return shuffle(Array.from({ length: 53 }, (_, i) => i));
}

/** 手札の中の同じ数字の組を探す(2枚ずつ)。返すのは組のリスト */
export function findPairs(hand: number[]): [number, number][] {
  const byRank = new Map<number, number[]>();
  for (const c of hand) {
    const r = rankOf(c);
    if (r < 0) continue;
    const l = byRank.get(r) ?? [];
    l.push(c);
    byRank.set(r, l);
  }
  const out: [number, number][] = [];
  for (const l of byRank.values()) for (let i = 0; i + 1 < l.length; i += 2) out.push([l[i], l[i + 1]]);
  return out;
}

/** 引いたカードと組になるカード(なければ -1) */
export function partnerOf(hand: number[], card: number): number {
  const r = rankOf(card);
  if (r < 0) return -1;
  return hand.find((c) => c !== card && rankOf(c) === r) ?? -1;
}

export interface Seat {
  hand: number[];
  /** 抜けた順(1から)。まだなら 0 */
  place: number;
}

export class OldMaid {
  seats: Seat[];
  finished = 0;
  constructor(n: number) {
    this.seats = Array.from({ length: n }, () => ({ hand: [], place: 0 }));
  }
  active(i: number) {
    return this.seats[i].place === 0;
  }
  activeCount() {
    return this.seats.filter((s) => s.place === 0).length;
  }
  /** i の次にまだ残っている人 */
  nextActive(i: number): number {
    const n = this.seats.length;
    for (let k = 1; k <= n; k++) {
      const j = (i + k) % n;
      if (this.active(j)) return j;
    }
    return i;
  }
  /** 手札が0枚になった人を抜けさせる。抜けた人のリストを返す */
  settle(order: number[]): number[] {
    const out: number[] = [];
    for (const i of order) {
      const s = this.seats[i];
      if (s.place === 0 && s.hand.length === 0) {
        s.place = ++this.finished;
        out.push(i);
      }
    }
    return out;
  }
  over() {
    return this.activeCount() <= 1;
  }
  loser(): number {
    return this.seats.findIndex((s) => s.place === 0);
  }
}
