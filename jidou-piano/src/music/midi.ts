import { type BarGrid, type PedalPoint, type RawNote, type Song, SongError, finishSong } from './types.ts';

interface Ev { tick: number; order: number; kind: 'on' | 'off' | 'pedal' | 'allOff'; ch: number; a: number; b: number; track: number }

/** 日本の MIDI は曲名などが Shift_JIS のことが多い */
export function decodeText(b: Uint8Array): string {
  for (const enc of ['utf-8', 'shift_jis']) {
    try {
      return new TextDecoder(enc, { fatal: true }).decode(b).replace(/\0/g, '').trim();
    } catch { /* 次の文字コードを試す */ }
  }
  return '';
}

export function parseMidi(bytes: Uint8Array, title: string): Song {
  let d = bytes;
  const tag = (p: number) => String.fromCharCode(...d.subarray(p, p + 4));
  if (tag(0) === 'RIFF') { // .rmi は MIDI を RIFF で包んだもの
    let p = 12;
    while (p + 8 <= d.length && tag(p) !== 'data') p += 8 + new DataView(d.buffer, d.byteOffset + p + 4, 4).getUint32(0, true);
    d = d.subarray(p + 8);
  }
  if (tag(0) !== 'MThd') throw new SongError('MIDI ファイルとして読めませんでした。ファイルが壊れているかもしれません。');
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const format = v.getUint16(8);
  const div = v.getUint16(12);
  const smpte = (div & 0x8000) !== 0;

  const events: Ev[] = [];
  const tempos: { tick: number; us: number }[] = [];
  const names: string[] = [];
  const meters: { tick: number; len: number }[] = [];
  let pos = 8 + v.getUint32(4);
  let track = 0;
  let order = 0;
  let base = 0; // 形式2(曲が順に並ぶ)のときのずれ
  while (pos + 8 <= d.length) {
    const id = tag(pos);
    const end = Math.min(d.length, pos + 8 + v.getUint32(pos + 4));
    let p = pos + 8;
    pos = end;
    if (id !== 'MTrk') continue;
    let tick = base;
    let status = 0;
    const vlq = () => {
      let n = 0;
      for (let i = 0; i < 4 && p < end; i++) {
        const c = d[p++];
        n = (n << 7) | (c & 0x7f);
        if (!(c & 0x80)) break;
      }
      return n;
    };
    while (p < end) {
      tick += vlq();
      if (p >= end) break;
      if (d[p] & 0x80) status = d[p++];
      else if (status < 0x80 || status >= 0xf0) { p++; continue; }
      if (status === 0xff) {
        const type = d[p++];
        const len = vlq();
        const data = d.subarray(p, Math.min(end, p + len));
        p += len;
        if (type === 0x51 && len >= 3) tempos.push({ tick, us: (data[0] << 16) | (data[1] << 8) | data[2] });
        if (type === 0x58 && len >= 2 && data[0]) meters.push({ tick, len: (data[0] * 4) / 2 ** data[1] });
        if (type === 0x03 && !names[track]) names[track] = decodeText(data);
        if (type === 0x2f) break;
        status = 0;
      } else if (status === 0xf0 || status === 0xf7) {
        const len = vlq();
        p += len;
        status = 0;
      } else if (status > 0xf0) {
        p += status === 0xf2 ? 2 : status === 0xf1 || status === 0xf3 ? 1 : 0;
        status = 0;
      } else {
        const hi = status & 0xf0;
        const ch = status & 0x0f;
        const a = d[p++] & 0x7f;
        const b = hi === 0xc0 || hi === 0xd0 ? 0 : (d[p++] ?? 0) & 0x7f;
        if (hi === 0x90 && b > 0) events.push({ tick, order: order++, kind: 'on', ch, a, b, track });
        else if (hi === 0x80 || hi === 0x90) events.push({ tick, order: order++, kind: 'off', ch, a, b, track });
        else if (hi === 0xb0 && a === 64) events.push({ tick, order: order++, kind: 'pedal', ch, a, b, track });
        else if (hi === 0xb0 && (a === 120 || a === 123)) events.push({ tick, order: order++, kind: 'allOff', ch, a, b, track });
      }
    }
    if (format === 2) base = tick;
    track++;
  }

  // 拍の位置を秒に直す
  const perBeat = smpte ? 1 : Math.max(1, div);
  const fps = 256 - (div >> 8);
  const tickSec = 1 / ((fps === 29 ? 29.97 : fps) * Math.max(1, div & 0xff));
  tempos.sort((x, y) => x.tick - y.tick);
  const map: { tick: number; sec: number; us: number }[] = [{ tick: 0, sec: 0, us: 500000 }];
  for (const t of tempos) {
    const m = map[map.length - 1];
    if (!t.us) continue;
    const sec = m.sec + ((t.tick - m.tick) / perBeat) * (m.us / 1e6);
    if (t.tick === m.tick) m.us = t.us;
    else map.push({ tick: t.tick, sec, us: t.us });
  }
  let mi = 0;
  const seconds = (tick: number) => {
    if (smpte) return tick * tickSec;
    if (map[mi].tick > tick) mi = 0;
    while (mi + 1 < map.length && map[mi + 1].tick <= tick) mi++;
    return map[mi].sec + ((tick - map[mi].tick) / perBeat) * (map[mi].us / 1e6);
  };

  events.sort((x, y) => x.tick - y.tick || x.order - y.order);
  const raw: RawNote[] = [];
  // パートの番号は、先に鳴った順ではなくファイルに並んでいる順(ふつうは右手が先)
  const tracks = [...new Set(events.filter((e) => e.kind === 'on' && e.ch !== 9).map((e) => e.track * 16 + e.ch))].sort((a, b) => a - b);
  const parts = tracks.map((k) => (names[k >> 4] ?? '').replace(/:$/, ''));
  const open = new Map<string, RawNote[]>();
  const down = new Array<boolean>(16).fill(false);
  const ringing: RawNote[][] = Array.from({ length: 16 }, () => []);
  let hasPedal = false;
  const pedal: PedalPoint[] = [];
  const beatAt = (tick: number) => (smpte ? now * 2 : tick / perBeat);
  let now = 0;
  let tickNow = 0;
  const release = (n: RawNote, ch: number, t: number) => {
    n.end = t;
    n.beatEnd = beatAt(tickNow);
    n.soundEnd = t;
    if (down[ch]) ringing[ch].push(n);
  };
  for (const e of events) {
    if (e.ch === 9) continue; // 打楽器はピアノでは弾けない
    now = seconds(e.tick);
    tickNow = e.tick;
    const id = `${e.track}/${e.ch}/${e.a}`;
    if (e.kind === 'on') {
      const n: RawNote = {
        pitch: e.a, t: now, end: now, soundEnd: now, vel: e.b, part: tracks.indexOf(e.track * 16 + e.ch), beat: beatAt(e.tick), beatEnd: beatAt(e.tick),
      };
      raw.push(n);
      (open.get(id) ?? open.set(id, []).get(id)!).push(n);
    } else if (e.kind === 'off') {
      const n = open.get(id)?.shift();
      if (n) release(n, e.ch, now);
    } else if (e.kind === 'pedal') {
      const on = e.b >= 64;
      pedal.push({ t: now, v: e.b / 127 });
      if (on) hasPedal = true;
      if (!on && down[e.ch]) {
        for (const n of ringing[e.ch]) n.soundEnd = now;
        ringing[e.ch] = [];
      }
      down[e.ch] = on;
    } else {
      for (const [k, list] of open) if (k.split('/')[1] === String(e.ch)) for (const n of list.splice(0)) release(n, e.ch, now);
    }
  }
  // 閉じられないまま終わった音
  for (const list of open.values()) for (const n of list) n.end = n.soundEnd = Math.max(now, n.t + 0.5);
  for (const list of ringing) for (const n of list) n.soundEnd = Math.max(n.soundEnd, now + 2);
  for (const n of raw) if (n.beatEnd <= n.beat) n.beatEnd = n.beat + 0.05;
  const bars: BarGrid[] = meters.sort((x, y) => x.tick - y.tick).map((m) => ({ beat: m.tick / perBeat, len: m.len }));
  if (!bars.length || bars[0].beat > 0) bars.unshift({ beat: 0, len: 4 });
  return finishSong(raw, parts, { title, composer: '', hasPedal, pedal: hasPedal ? pedal : [], bars });
}
