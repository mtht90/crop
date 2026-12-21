// テキサスホールデムのルール(見た目に関係しない部分): 役の強さ・勝率の見積もり・ポットの分け方

/** カードid 0..51 = スート×13 + ランク(0=A … 12=K)。役の計算では A=14 として扱う */
const val = (id: number) => (id % 13 === 0 ? 14 : (id % 13) + 1);
const suit = (id: number) => Math.floor(id / 13);

export const HAND_NAMES = ['ハイカード', 'ワンペア', 'ツーペア', 'スリーカード', 'ストレート', 'フラッシュ', 'フルハウス', 'フォーカード', 'ストレートフラッシュ'];

/** 5〜7枚から、いちばん強い5枚の強さ(大きいほど強い)。上の桁が役の種類 */
export function score(cards: number[]): number {
  const cnt = new Array(15).fill(0);
  const bySuit: number[][] = [[], [], [], []];
  for (const c of cards) {
    const v = val(c);
    cnt[v]++;
    bySuit[suit(c)].push(v);
  }
  const pack = (cat: number, ks: number[]) => {
    let s = cat;
    for (let i = 0; i < 5; i++) s = s * 15 + (ks[i] ?? 0);
    return s;
  };
  const straightTop = (has: (v: number) => boolean) => {
    for (let top = 14; top >= 5; top--) {
      let ok = true;
      for (let k = 0; k < 5; k++) {
        const v = top - k === 1 ? 14 : top - k;
        if (!has(v)) {
          ok = false;
          break;
        }
      }
      if (ok) return top;
    }
    return 0;
  };
  // ストレートフラッシュ・フラッシュ
  let flush: number[] | null = null;
  for (const s of bySuit) {
    if (s.length >= 5) {
      const set = new Set(s);
      const sf = straightTop((v) => set.has(v));
      if (sf) return pack(8, [sf]);
      flush = s.sort((a, b) => b - a).slice(0, 5);
    }
  }
  const groups: [number, number][] = []; // [枚数, 数字]
  for (let v = 14; v >= 2; v--) if (cnt[v]) groups.push([cnt[v], v]);
  groups.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const kick = (skip: number[], n: number) => groups.map((g) => g[1]).filter((v) => !skip.includes(v)).slice(0, n);
  if (groups[0][0] === 4) return pack(7, [groups[0][1], ...kick([groups[0][1]], 1)]);
  if (groups[0][0] === 3 && groups[1]?.[0] >= 2) return pack(6, [groups[0][1], groups[1][1]]);
  if (flush) return pack(5, flush);
  const st = straightTop((v) => cnt[v] > 0);
  if (st) return pack(4, [st]);
  if (groups[0][0] === 3) return pack(3, [groups[0][1], ...kick([groups[0][1]], 2)]);
  if (groups[0][0] === 2 && groups[1]?.[0] === 2) return pack(2, [groups[0][1], groups[1][1], ...kick([groups[0][1], groups[1][1]], 1)]);
  if (groups[0][0] === 2) return pack(1, [groups[0][1], ...kick([groups[0][1]], 3)]);
  return pack(0, kick([], 5));
}

export const category = (s: number) => Math.floor(s / 15 ** 5);

/** 役の名前(ロイヤルは特別に) */
export function handName(s: number) {
  const c = category(s);
  if (c === 8 && Math.floor(s / 15 ** 4) % 15 === 14) return 'ロイヤルストレートフラッシュ';
  return HAND_NAMES[c];
}

/**
 * 勝率の見積もり(モンテカルロ)。相手の手札と残りの場札をでたらめに配って数える。
 * 引き分けは人数で割って足す。
 */
export function equity(hole: number[], board: number[], opponents: number, sims = 300): number {
  const used = new Set([...hole, ...board]);
  const rest: number[] = [];
  for (let c = 0; c < 52; c++) if (!used.has(c)) rest.push(c);
  let win = 0;
  const need = 5 - board.length;
  for (let s = 0; s < sims; s++) {
    // 必要な枚数だけ、部分的に混ぜる
    const take = need + opponents * 2;
    for (let i = 0; i < take; i++) {
      const j = i + Math.floor(Math.random() * (rest.length - i));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const b = board.concat(rest.slice(0, need));
    const mine = score(hole.concat(b));
    let best = 0, ties = 0, lost = false;
    for (let o = 0; o < opponents; o++) {
      const os = score([rest[need + o * 2], rest[need + o * 2 + 1], ...b]);
      if (os > mine) {
        lost = true;
        break;
      }
      if (os === mine) ties++;
      best = Math.max(best, os);
    }
    if (!lost) win += 1 / (ties + 1);
  }
  return win / sims;
}

/**
 * ポットの分け方(サイドポットを含む)。
 * contrib: それぞれが出した額、alive: 降りていない人、rank: 手の強さ(alive のみ)、
 * order: 端数を受け取る順(ボタンの次から)。返すのはそれぞれの受け取り額
 */
export function splitPots(contrib: number[], alive: boolean[], rank: number[], order: number[]): { win: number[]; pots: { amount: number; winners: number[] }[] } {
  const n = contrib.length;
  const win = new Array(n).fill(0);
  const pots: { amount: number; winners: number[] }[] = [];
  const levels = [...new Set(contrib.filter((c, i) => c > 0 && alive[i]))].sort((a, b) => a - b);
  let prev = 0;
  for (const lv of levels) {
    let amount = 0;
    for (let i = 0; i < n; i++) amount += Math.max(0, Math.min(contrib[i], lv) - prev);
    const elig = [...Array(n).keys()].filter((i) => alive[i] && contrib[i] >= lv);
    const best = Math.max(...elig.map((i) => rank[i]));
    const winners = order.filter((i) => elig.includes(i) && rank[i] === best);
    // 引き分けは等分(10点単位)。端数はボタンの次に近い人へ
    const each = Math.floor(amount / winners.length / 10) * 10;
    for (const w of winners) win[w] += each;
    win[winners[0]] += amount - each * winners.length;
    pots.push({ amount, winners });
    prev = lv;
  }
  // 最後の段より上に、降りた人のお金が残っていれば、いちばん上の段の勝者へ
  let left = 0;
  for (let i = 0; i < n; i++) left += Math.max(0, contrib[i] - prev);
  if (left && pots.length) {
    const w = pots[pots.length - 1].winners[0];
    win[w] += left;
    pots[pots.length - 1].amount += left;
  }
  return { win, pots };
}
