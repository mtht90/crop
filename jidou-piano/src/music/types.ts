/** 1つの音。時刻はすべて秒(曲の頭が0) */
export interface Note {
  /** MIDI の音の高さ(21〜108。88鍵の外の音はオクターブずらして収める) */
  pitch: number;
  /** 弾き始め */
  t: number;
  /** 鍵盤から離れる時刻 */
  end: number;
  /** 音が止まる時刻(ペダルを踏んでいるあいだは end より後ろになる) */
  soundEnd: number;
  /** 強さ 1〜127 */
  vel: number;
  part: number;
  /** 曲の頭からの位置(四分音符いくつ分か) */
  beat: number;
  /** 楽譜の上での終わりの位置(四分音符いくつ分か) */
  beatEnd: number;
  /** ファイルに書かれていたとおりの値(弾き方を変えるときの元) */
  raw: { t: number; end: number; soundEnd: number; vel: number };
}

/** ペダルの深さ(0〜1)の移り変わり */
export interface PedalPoint { t: number; v: number }
/** beat の位置から、長さ len の小節がくり返し並ぶ */
export interface BarGrid { beat: number; len: number }

export interface Part {
  name: string;
  on: boolean;
}

export interface Song {
  title: string;
  composer: string;
  notes: Note[];
  parts: Part[];
  duration: number;
  hasPedal: boolean;
  pedal: PedalPoint[];
  rawPedal: PedalPoint[];
  bars: BarGrid[];
}

/** 使う人にそのまま見せるエラー */
export class SongError extends Error {}

export const LOW = 21;
export const HIGH = 108;

export function fitPitch(p: number): number {
  while (p < LOW) p += 12;
  while (p > HIGH) p -= 12;
  return p;
}

export interface RawNote {
  pitch: number;
  t: number;
  end: number;
  soundEnd: number;
  vel: number;
  part: number;
  beat: number;
  beatEnd: number;
}

/**
 * 読み込んだ音を演奏できる形に整える。
 * 1つの鍵盤は同時に1回しか押せないので、同じ鍵盤で重なった音は片方にまとめるか、前の音を短くする。
 */
export function finishSong(
  raw: RawNote[],
  parts: string[],
  info: { title: string; composer: string; hasPedal: boolean; pedal: PedalPoint[]; bars: BarGrid[] },
): Song {
  const sorted = raw
    .map((n) => ({ ...n, pitch: fitPitch(n.pitch) }))
    .sort((a, b) => a.t - b.t || b.vel - a.vel);
  if (!sorted.length) throw new SongError('このファイルには演奏できる音が入っていませんでした。');

  // 頭の長い無音は詰める
  const lead = Math.max(0, sorted[0].t - 0.3);
  const last = new Map<number, Note>();
  const notes: Note[] = [];
  for (const r of sorted) {
    const t = r.t - lead;
    const end = Math.max(r.end - lead, t + 0.04);
    const soundEnd = Math.max(r.soundEnd - lead, end);
    const prev = last.get(r.pitch);
    if (prev && t - prev.t < 0.03) {
      prev.end = Math.max(prev.end, end);
      prev.soundEnd = Math.max(prev.soundEnd, soundEnd);
      continue;
    }
    if (prev && prev.end > t - 0.05) prev.end = Math.max(prev.t + 0.03, t - 0.05);
    if (prev && prev.soundEnd > t) prev.soundEnd = Math.max(prev.end, t);
    const vel = Math.min(127, Math.max(1, Math.round(r.vel)));
    const n: Note = {
      pitch: r.pitch, t, end, soundEnd, vel, part: r.part, beat: r.beat, beatEnd: r.beatEnd, raw: { t, end, soundEnd, vel },
    };
    last.set(r.pitch, n);
    notes.push(n);
  }

  for (const n of notes) n.raw = { t: n.t, end: n.end, soundEnd: n.soundEnd, vel: n.vel };
  const pedal = info.pedal.map((p) => ({ t: p.t - lead, v: p.v }));

  // 音のないパートは除き、1パートだけの曲は中央のドで左手・右手に分ける
  const used = [...new Set(notes.map((n) => n.part))].sort((a, b) => a - b);
  let names = used.map((p, i) => parts[p]?.trim() || `パート${i + 1}`);
  for (const n of notes) n.part = used.indexOf(n.part);
  if (used.length === 1 && notes.some((n) => n.pitch >= 60) && notes.some((n) => n.pitch < 60)) {
    names = ['高い音', '低い音'];
    for (const n of notes) n.part = n.pitch >= 60 ? 0 : 1;
  }
  return {
    title: info.title,
    composer: info.composer,
    notes,
    parts: names.map((name) => ({ name, on: true })),
    duration: notes.reduce((m, n) => Math.max(m, n.end), 0),
    hasPedal: info.hasPedal,
    pedal,
    rawPedal: pedal,
    bars: info.bars,
  };
}
