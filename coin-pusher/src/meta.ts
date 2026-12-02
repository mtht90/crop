// メタ進行・設定・ラン中断セーブ(localStorage)。
import type { SaveData } from './sim/game.ts';
import type { Quality } from './render/scene.ts';

export interface Settings {
  sfx: number;
  bgm: number;
  quality: Quality;
  haptics: boolean;
}

export interface Meta {
  runs: number;
  wins: number;
  maxStage: number;
  maxAscCleared: number; // クリアした最高アセンション(-1 = 未クリア)
  bestStageScore: number;
  bestCombo: number;
  jackpots: number;
  seenTutorial: boolean;
  settings: Settings;
}

const META_KEY = 'coinfall.meta.v1';
const RUN_KEY = 'coinfall.run.v1';

function defaultQuality(): Quality {
  const mobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  return mobile ? 'mid' : 'high';
}

export function loadMeta(): Meta {
  const d: Meta = {
    runs: 0, wins: 0, maxStage: 0, maxAscCleared: -1, bestStageScore: 0, bestCombo: 0, jackpots: 0, seenTutorial: false,
    settings: { sfx: 0.9, bgm: 0.35, quality: defaultQuality(), haptics: true },
  };
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const m = JSON.parse(raw);
      return { ...d, ...m, settings: { ...d.settings, ...(m.settings ?? {}) } };
    }
  } catch {
    /* 読めなければ初期値 */
  }
  return d;
}

export function saveMeta(m: Meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* 保存できない環境 */
  }
}

export function unlockedKeys(m: Meta): Set<string> {
  const s = new Set<string>();
  if (m.maxStage >= 4) s.add('stage4');
  if (m.maxStage >= 7) s.add('stage7');
  if (m.wins > 0) s.add('win');
  return s;
}

export function saveRun(d: SaveData) {
  try {
    localStorage.setItem(RUN_KEY, JSON.stringify(d));
  } catch {
    /* noop */
  }
}

export function loadRun(): SaveData | null {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    return raw ? (JSON.parse(raw) as SaveData) : null;
  } catch {
    return null;
  }
}

export function clearRun() {
  try {
    localStorage.removeItem(RUN_KEY);
  } catch {
    /* noop */
  }
}
