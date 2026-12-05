// トロフィー: キャラごとに貯まる。勝つと増え、負けると減る(少ないうちは減らない)。
// 全キャラの合計で「トロフィーロード」が進み、節目でごほうび(コイン・キャラ)をもらえる。
import type { Save } from './roster';

export type Diff = 'easy' | 'normal' | 'hard';

// ランク(キャラごとのトロフィーで決まる)
export const TIERS = [
  { name: 'ブロンズ', min: 0, color: '#d08a4e' },
  { name: 'シルバー', min: 100, color: '#b9c6d8' },
  { name: 'ゴールド', min: 250, color: '#ffc93a' },
  { name: 'ダイヤ', min: 500, color: '#62d8ff' },
  { name: 'マスター', min: 800, color: '#c77dff' },
  { name: 'レジェンド', min: 1200, color: '#ff5a7a' },
] as const;
export type Tier = (typeof TIERS)[number];

export function tierOf(t: number): Tier {
  let r: Tier = TIERS[0];
  for (const x of TIERS) if (t >= x.min) r = x;
  return r;
}
// 次のランクまで(最後のランクなら null)
export function nextTier(t: number): Tier | null {
  return TIERS.find((x) => x.min > t) ?? null;
}

// トロフィーロード(全キャラの合計)。char はそのキャラを解放(持っていればコイン)
export interface RoadStep { at: number; coins: number; char?: string }
export const ROAD: RoadStep[] = [
  { at: 10, coins: 100 },
  { at: 30, coins: 150 },
  { at: 60, coins: 200 },
  { at: 100, coins: 300, char: 'file:ki.vrm' },
  { at: 150, coins: 300 },
  { at: 200, coins: 400 },
  { at: 300, coins: 600, char: 'file:neon-neko.vrm' },
  { at: 400, coins: 500 },
  { at: 500, coins: 600 },
  { at: 650, coins: 700 },
  { at: 800, coins: 800 },
  { at: 1000, coins: 1000 },
  { at: 1250, coins: 1200 },
  { at: 1500, coins: 1500 },
  { at: 2000, coins: 2000 },
  { at: 2500, coins: 2500 },
];

export function trophiesOf(s: Save, id: string) {
  return s.trophies[id] ?? 0;
}
export function totalTrophies(s: Save) {
  return Object.values(s.trophies).reduce((a, b) => a + b, 0);
}
// 受け取れるのに、まだ受け取っていない節目
export function claimable(s: Save) {
  const tot = Math.max(totalTrophies(s), s.best);
  return ROAD.map((r, i) => i).filter((i) => ROAD[i].at <= tot && !s.road.includes(i));
}

// 1 試合の増減(キャラ 1 人分)
const WIN_BASE: Record<Diff, number> = { easy: 5, normal: 8, hard: 12 };
export function trophyDelta(t: number, win: boolean, diff: Diff, margin: number, streak: number) {
  if (win) {
    let g = Math.max(2, WIN_BASE[diff] - Math.floor(t / 250));
    if (margin >= 8) g += 2; // 圧勝
    if (streak >= 3) g += 2; // 連勝中
    return g;
  }
  if (t < 40) return 0; // 少ないうちは減らない
  return -Math.min(t, 1 + Math.floor(t / 200) + (diff === 'easy' ? 2 : 0));
}

export interface TrophyResult { id: string; before: number; after: number; delta: number; tierUp: Tier | null; tierDown: boolean }

// 試合の結果をセーブに反映(チームの 2 人それぞれ)
export function applyMatch(s: Save, team: string[], win: boolean, diff: Diff, myPts: number, oppPts: number): TrophyResult[] {
  s.streak = win ? s.streak + 1 : 0;
  const out: TrophyResult[] = [];
  for (const id of [...new Set(team)]) {
    const before = trophiesOf(s, id);
    const delta = trophyDelta(before, win, diff, myPts - oppPts, s.streak);
    const after = Math.max(0, before + delta);
    s.trophies[id] = after;
    const tb = tierOf(before), ta = tierOf(after);
    out.push({ id, before, after, delta: after - before, tierUp: ta.min > tb.min ? ta : null, tierDown: ta.min < tb.min });
  }
  s.best = Math.max(s.best, totalTrophies(s));
  return out;
}
