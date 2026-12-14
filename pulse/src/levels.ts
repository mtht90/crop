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
  /** 速さ以外の仕掛けが始まる段階(-1 は無し) */
  mech: Mechanics;
}

export interface Mechanics {
  /** 分かれ道: 空きが2つあり、片方は次の壁に間に合わない(先を読む) */
  fork: number;
  /** 壁が急に速く/遅くなる(リズムが崩れる) */
  surge: number;
  /** 画面が一瞬で180度ひっくり返る */
  flip: number;
  /** 多角形の辺の数が変わる */
  morph: number;
  /** 遠近が強くつぶれて、距離が読みにくくなる */
  squash: number;
}

export const LEVELS: LevelDef[] = [
  {
    id: 0,
    name: 'IGNITION',
    label: 'ふつう',
    track: 'audio/music/track1.mp3',
    turnSpeed: 9.4,
    wallSpeed: 1.2,
    spin: 0.75,
    reaction: 0.27,
    patterns: ['ring', 'alternate', 'zigzag', 'double', 'rotate', 'halves'],
    palette: { hue: 190, hueSpeed: 4, sat: 85 },
    mech: { fork: 3, surge: -1, flip: -1, morph: -1, squash: -1 },
  },
  {
    id: 1,
    name: 'OVERDRIVE',
    label: 'むずかしい',
    track: 'audio/music/track2.mp3',
    turnSpeed: 11.5,
    wallSpeed: 1.5,
    spin: 1.15,
    reaction: 0.23,
    patterns: ['ring', 'alternate', 'zigzag', 'double', 'rotate', 'halves', 'stairs', 'tunnel', 'chain'],
    palette: { hue: 320, hueSpeed: 6, sat: 90 },
    mech: { fork: 1, surge: 2, flip: 4, morph: 3, squash: -1 },
  },
  {
    id: 2,
    name: 'MELTDOWN',
    label: 'ごくむず',
    track: 'audio/music/track3.mp3',
    turnSpeed: 13,
    wallSpeed: 1.85,
    spin: 1.6,
    reaction: 0.2,
    patterns: ['ring', 'alternate', 'zigzag', 'double', 'rotate', 'halves', 'stairs', 'tunnel', 'chain', 'pinwheel', 'whirl'],
    palette: { hue: 20, hueSpeed: 9, sat: 95 },
    mech: { fork: 0, surge: 1, flip: 2, morph: 3, squash: 4 },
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
