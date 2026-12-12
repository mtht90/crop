// 難易度(レベル)と、時間で進む段階(ステージ)の定義

export interface Palette {
  /** 色相(度)。時間でゆっくり回る */
  hue: number;
  /** 色相が1秒に回る量 */
  hueSpeed: number;
  sat: number;
}

export interface LevelDef {
  id: number;
  name: string;
  /** 日本語の難易度表示 */
  label: string;
  track: string;
  /** 自機の回転速度(rad/s) */
  turnSpeed: number;
  /** 壁が迫る速さ(単位/秒) */
  wallSpeed: number;
  /** 画面の回転速度(rad/s) */
  spin: number;
  /** パターンの間に入れる反応のための余裕(秒) */
  reaction: number;
  /** 出てくるパターン名 */
  patterns: string[];
  palette: Palette;
}

export const LEVELS: LevelDef[] = [
  {
    id: 0,
    name: 'IGNITION',
    label: 'ふつう',
    track: 'audio/music/track1.mp3',
    turnSpeed: 8.6,
    wallSpeed: 1.25,
    spin: 0.75,
    reaction: 0.16,
    patterns: ['ring', 'alternate', 'zigzag', 'double', 'rotate', 'halves'],
    palette: { hue: 190, hueSpeed: 4, sat: 85 },
  },
  {
    id: 1,
    name: 'OVERDRIVE',
    label: 'むずかしい',
    track: 'audio/music/track2.mp3',
    turnSpeed: 10.2,
    wallSpeed: 1.75,
    spin: 1.25,
    reaction: 0.11,
    patterns: ['ring', 'alternate', 'zigzag', 'double', 'rotate', 'halves', 'stairs', 'tunnel', 'chain'],
    palette: { hue: 320, hueSpeed: 6, sat: 90 },
  },
  {
    id: 2,
    name: 'MELTDOWN',
    label: 'ごくむず',
    track: 'audio/music/track3.mp3',
    turnSpeed: 11.6,
    wallSpeed: 2.35,
    spin: 1.8,
    reaction: 0.075,
    patterns: ['ring', 'alternate', 'zigzag', 'double', 'rotate', 'halves', 'stairs', 'tunnel', 'chain', 'pinwheel', 'whirl'],
    palette: { hue: 20, hueSpeed: 9, sat: 95 },
  },
];

export interface StageDef {
  at: number;
  name: string;
}

export const STAGES: StageDef[] = [
  { at: 0, name: 'SPARK' },
  { at: 10, name: 'FLARE' },
  { at: 20, name: 'NOVA' },
  { at: 30, name: 'PULSAR' },
  { at: 45, name: 'QUASAR' },
  { at: 60, name: 'SINGULARITY' },
];

export function stageIndexAt(t: number): number {
  let i = 0;
  for (let k = 0; k < STAGES.length; k++) if (t >= STAGES[k].at) i = k;
  return i;
}
