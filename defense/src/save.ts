// セーブデータ(localStorage)
import { UNITS, RESEARCH } from './data';

export interface Save {
  v: 1;
  xp: number;
  owned: string[];
  lv: Record<string, number>;
  evo: Record<string, boolean>;
  team: (string | null)[];
  cleared: Record<string, number>; // ステージ → クリア回数
  best: Record<string, number>; // ステージ → 最短秒
  research: Record<string, number>;
  opt: { bgm: number; sfx: number; quality: 'high' | 'mid' | 'low'; speed2: boolean };
}
const KEY = 'doubutsu-sensen-save';
export const TEAM_SIZE = 10;

function fresh(): Save {
  const owned = UNITS.filter((u) => u.unlock === 0).map((u) => u.id);
  const team: (string | null)[] = Array(TEAM_SIZE).fill(null);
  owned.forEach((id, i) => (team[i] = id));
  return {
    v: 1, xp: 600, owned, lv: Object.fromEntries(owned.map((id) => [id, 1])), evo: {}, team, cleared: {}, best: {},
    research: Object.fromEntries(RESEARCH.map((r) => [r.id, 0])),
    opt: { bgm: 0.55, sfx: 0.8, quality: 'high', speed2: false },
  };
}

export function load(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = { ...fresh(), ...JSON.parse(raw) } as Save;
      s.opt = { ...fresh().opt, ...s.opt };
      while (s.team.length < TEAM_SIZE) s.team.push(null);
      s.team = s.team.slice(0, TEAM_SIZE).map((id) => (id && s.owned.includes(id) ? id : null));
      for (const id of s.owned) s.lv[id] ??= 1;
      return s;
    }
  } catch { /* 壊れていたら最初から */ }
  return fresh();
}
export function store(s: Save) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 容量など */ }
}
export function reset() { localStorage.removeItem(KEY); }
