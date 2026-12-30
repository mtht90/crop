import type { Song } from './types.ts';

/**
 * 楽譜から作られたファイルは、全部の音が同じ強さで書かれていることが多く、そのままでは機械的に聞こえる。
 * 隣り合う音の強さがほとんど変わらないファイルをそれとみなす。
 */
export function isFlat(song: Song): boolean {
  const n = song.notes;
  let same = 0;
  for (let i = 1; i < n.length; i++) if (n[i].rawVel === n[i - 1].rawVel) same++;
  return n.length > 1 && same / (n.length - 1) > 0.8;
}

export function applyExpression(song: Song, opt: { dynamics: boolean; pedal: boolean }): void {
  for (const n of song.notes) { n.vel = n.rawVel; n.soundEnd = n.rawSoundEnd; }
  if (opt.dynamics && isFlat(song)) shapeDynamics(song);
  if (opt.pedal && !song.hasPedal) addPedal(song);
}

/** 同時に鳴り始める音のまとまり */
function onsets(song: Song): number[][] {
  const out: number[][] = [];
  song.notes.forEach((n, i) => {
    const g = out[out.length - 1];
    if (g && n.t - song.notes[g[0]].t < 0.03) g.push(i);
    else out.push([i]);
  });
  return out;
}

function shapeDynamics(song: Song) {
  const N = song.notes;
  const values = new Set(N.map((n) => n.rawVel));
  // 全部同じ強さなら、その数字に意味はないので中くらいの強さから始める
  const uniform = values.size === 1 ? 74 : null;
  const groups = onsets(song);
  // メロディは「上の段のいちばん高い音」。段ごとの平均の高さで上の段を決める
  const mean = song.parts.map((_, p) => {
    const a = N.filter((n) => n.part === p);
    return a.length ? a.reduce((s, n) => s + n.pitch, 0) / a.length : -1;
  });
  const lead = mean.indexOf(Math.max(...mean));
  const tops = groups.map((g) => {
    const c = g.filter((i) => N[i].part === lead);
    return c.length ? c.reduce((a, b) => (N[b].pitch > N[a].pitch ? b : a)) : -1;
  });
  groups.forEach((g, gi) => {
    // 前後 3 秒のメロディの平均より高いところは盛り上げる
    let sum = 0;
    let cnt = 0;
    for (const dir of [-1, 1]) {
      for (let k = gi + (dir > 0 ? 0 : -1); k >= 0 && k < groups.length && Math.abs(N[groups[k][0]].t - N[g[0]].t) < 3; k += dir) {
        if (tops[k] >= 0) { sum += N[tops[k]].pitch; cnt++; }
      }
    }
    const ref = cnt ? sum / cnt : 0;
    const low = g.reduce((a, b) => (N[b].pitch < N[a].pitch ? b : a));
    const swell = 5 * Math.sin(N[g[0]].t * 0.55);
    for (const i of g) {
      const n = N[i];
      let v = (uniform ?? n.rawVel) + swell;
      if (i === tops[gi]) v += 12 + Math.max(-9, Math.min(11, (n.pitch - ref) * 0.9));
      else if (i === low) v -= 6;
      else v -= 16;
      const b = Math.abs(n.beat - Math.round(n.beat));
      v += b < 0.02 ? 4 : -2;
      v += ((i * 7919) % 7) - 3;
      n.vel = Math.round(Math.min(120, Math.max(22, v)));
    }
  });
}

/** 低い音が濁らないところまで音を伸ばす(ペダルを踏みかえる)*/
function addPedal(song: Song) {
  const N = song.notes;
  const groups = onsets(song);
  const changes: number[] = [];
  let held: number[] = [];
  let bass = 999;
  let since = -99;
  for (const g of groups) {
    const t = N[g[0]].t;
    const ps = g.map((i) => N[i].pitch);
    const low = Math.min(...ps);
    const clash = ps.some((p) => p < 64 && held.some((h) => {
      if (h >= 64) return false;
      const d = Math.abs(p - h) % 12;
      return d === 1 || d === 2 || d === 10 || d === 11;
    }));
    const melody = ps.filter((p) => p >= 64 && held.some((h) => Math.abs(p - h) === 1)).length;
    if (clash || (low < bass && low < 60) || melody > 0 || t - since > 2.6) {
      changes.push(t);
      held = [];
      bass = 999;
      since = t;
    }
    held.push(...ps);
    bass = Math.min(bass, low);
  }
  let k = 0;
  for (const n of N) {
    while (k < changes.length && changes[k] <= n.t) k++;
    const up = (changes[k] ?? n.t + 3) + 0.04;
    n.soundEnd = Math.max(n.rawSoundEnd, up);
  }
  // 同じ鍵盤をもう一度弾くときは前の音を止める
  const next = new Map<number, number>();
  for (let i = N.length - 1; i >= 0; i--) {
    const n = N[i];
    const t = next.get(n.pitch);
    if (t !== undefined) n.soundEnd = Math.max(n.end, Math.min(n.soundEnd, t));
    next.set(n.pitch, n.t);
  }
}
