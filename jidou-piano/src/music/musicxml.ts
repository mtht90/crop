import { strFromU8, unzipSync } from 'fflate';
import { type BarGrid, type PedalPoint, type RawNote, type Song, SongError, finishSong } from './types.ts';

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const UNIT: Record<string, number> = {
  maxima: 32, long: 16, breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625, '128th': 0.03125,
};
const DYN: Record<string, number> = {
  pppp: 14, ppp: 22, pp: 34, p: 48, mp: 62, mf: 76, f: 92, ff: 108, fff: 118, ffff: 125, sf: 104, sfz: 106, sffz: 114, fz: 104, rf: 96, rfz: 98, fp: 92,
};

type El = Element;
const kids = (e: El | null | undefined, name?: string): El[] => {
  const out: El[] = [];
  for (let c = e?.firstChild ?? null; c; c = c.nextSibling) {
    if (c.nodeType === 1 && (!name || (c as El).tagName === name)) out.push(c as El);
  }
  return out;
};
const kid = (e: El | null | undefined, ...path: string[]): El | null =>
  path.reduce<El | null>((x, name) => kids(x, name)[0] ?? null, e ?? null);
const text = (e: El | null | undefined, ...path: string[]): string => kid(e, ...path)?.textContent?.trim() ?? '';
const num = (s: string | null | undefined): number | null => {
  const n = parseFloat(s ?? '');
  return Number.isFinite(n) ? n : null;
};
const deep = (e: El | null | undefined, name: string): El[] => (e ? Array.from(e.getElementsByTagName(name)) : []);

/** .mxl は楽譜を zip で固めたもの */
export function unpackMxl(bytes: Uint8Array): Uint8Array {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new SongError('楽譜ファイル(.mxl)を開けませんでした。ファイルが壊れているかもしれません。');
  }
  const box = files['META-INF/container.xml'];
  const root = box && /full-path\s*=\s*["']([^"']+)["']/.exec(strFromU8(box))?.[1];
  const name = root && files[root] ? root : Object.keys(files).find((n) => /\.(musicxml|xml)$/i.test(n) && !n.startsWith('META-INF'));
  if (!name) throw new SongError('この zip の中に楽譜が見つかりませんでした。');
  return files[name];
}

export function decodeXml(b: Uint8Array): string {
  const enc = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le'
    : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be'
      : b[1] === 0 ? 'utf-16le' : b[0] === 0 ? 'utf-16be'
        : /encoding\s*=\s*["']([\w-]+)["']/.exec(new TextDecoder('latin1').decode(b.subarray(0, 200)))?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(enc).decode(b);
  } catch {
    return new TextDecoder().decode(b);
  }
}

/** 小節を演奏する順(くり返し・1番かっこ・D.C. / D.S.)に並べる */
export function playOrder(measures: El[]): number[] {
  const info = measures.map((m) => {
    const r = { fwd: false, back: 0, endStart: null as number[] | null, endStop: false, dacapo: false, dalsegno: false, segno: false, coda: false, tocoda: false, fine: false };
    for (const b of kids(m, 'barline')) {
      const rep = kid(b, 'repeat');
      if (rep?.getAttribute('direction') === 'forward') r.fwd = true;
      if (rep?.getAttribute('direction') === 'backward') r.back = num(rep.getAttribute('times')) ?? 2;
      const en = kid(b, 'ending');
      if (en?.getAttribute('type') === 'start') {
        r.endStart = (en.getAttribute('number') ?? '1').split(/[^\d]+/).map(Number).filter((n) => n > 0);
      } else if (en) r.endStop = true;
    }
    for (const s of deep(m, 'sound')) {
      if (s.getAttribute('dacapo') === 'yes') r.dacapo = true;
      if (s.hasAttribute('dalsegno')) r.dalsegno = true;
      if (s.hasAttribute('segno')) r.segno = true;
      if (s.hasAttribute('coda')) r.coda = true;
      if (s.hasAttribute('tocoda')) r.tocoda = true;
      if (s.hasAttribute('fine')) r.fine = true;
    }
    return r;
  });
  // それぞれの小節がどのかっこに入っているか
  const inEnding: (number[] | null)[] = [];
  let cur: number[] | null = null;
  info.forEach((r, i) => {
    if (r.endStart) cur = r.endStart;
    inEnding[i] = cur;
    if (r.endStop) cur = null;
  });

  const isLast = (k: number) => {
    for (let j = k + 1; j < info.length && inEnding[j]; j++) if (info[j].endStart) return false;
    return true;
  };

  const order: number[] = [];
  let i = 0;
  let start = 0;
  let pass = 1;
  let jumped = false;
  const limit = measures.length * 12 + 50;
  while (i < measures.length && order.length < limit) {
    const r = info[i];
    if (r.fwd && start !== i) { start = i; pass = 1; }
    const e = inEnding[i];
    // D.C. / D.S. のあとは最後のかっこだけを弾く
    if (e && !(jumped ? isLast(i) : e.includes(pass))) { i++; continue; }
    order.push(i);
    if (jumped && r.fine) break;
    if (jumped && r.tocoda) {
      const c = info.findIndex((x, k) => k > i && x.coda);
      if (c > 0) { i = c; continue; }
    }
    if (r.back && !jumped && pass < Math.max(r.back, ...(e ?? [0]).map((n) => n + 1))) {
      pass++;
      i = start;
      continue;
    }
    // Fine は区切りなので、次の「くり返しの始まり」が省かれていたらそのすぐ後ろへ戻る
    if (r.back || r.fine || (e && isLast(i) && !inEnding[i + 1])) { start = i + 1; pass = 1; }
    if (!jumped && (r.dacapo || r.dalsegno)) {
      jumped = true;
      const s = r.dalsegno ? info.findIndex((x) => x.segno) : 0;
      i = Math.max(0, s);
      start = i;
      continue;
    }
    i++;
  }
  return order;
}

interface ScoreNote { pos: number; dur: number; pitch: number; vel: number; part: number; measure: number; tieStart: boolean; tieStop: boolean; stretch: number; shift: number }

export function parseMusicXml(source: string, title: string, parser: { parseFromString(s: string, t: 'application/xml'): Document } = new DOMParser()): Song {
  const doc = parser.parseFromString(source.replace(/^\uFEFF/, ''), 'application/xml');
  const root = doc.documentElement as El | null;
  if (!root || root.tagName === 'parsererror' || deep(root, 'parsererror').length) {
    throw new SongError('楽譜ファイルを読めませんでした。ファイルが壊れているかもしれません。');
  }
  if (root.tagName === 'score-timewise') throw new SongError('この楽譜の書き方(score-timewise)には対応していません。楽譜ソフトから書き出し直してください。');
  if (root.tagName !== 'score-partwise') throw new SongError('この XML は楽譜(MusicXML)ではないようです。');

  const partNames = new Map(deep(kid(root, 'part-list'), 'score-part').map((p) => [p.getAttribute('id') ?? '', text(p, 'part-name').replace(/^MusicXML Part.*$/, '')]));
  const partEls = kids(root, 'part');
  const count = Math.max(0, ...partEls.map((p) => kids(p, 'measure').length));
  const lengths = new Array<number>(count).fill(0);
  const names: string[] = [];
  const notes: ScoreNote[] = [];
  const tempos: { measure: number; pos: number; bpm: number }[] = [];
  const pedals: { measure: number; pos: number; on: boolean; part: number }[] = [];
  const fermatas: { measure: number; pos: number; dur: number }[] = [];

  partEls.forEach((partEl) => {
    const partName = partNames.get(partEl.getAttribute('id') ?? '') ?? '';
    const staffPart = new Map<number, number>();
    const partOf = (staff: number) => {
      if (!staffPart.has(staff)) { staffPart.set(staff, names.length); names.push(partName); }
      return staffPart.get(staff)!;
    };
    let div = 1;
    let transpose = 0;
    let beats = 4;
    const level = new Map<number, number>(); // 段ごとの強弱(0 は全段)
    let wedge: { from: number; start: ScoreNote[]; up: boolean } | null = null;

    kids(partEl, 'measure').forEach((m, mi) => {
      let pos = 0;
      let max = 0;
      let lastPos = 0;
      let grace: ScoreNote[] = [];
      for (const e of kids(m)) {
        if (e.tagName === 'attributes') {
          div = num(text(e, 'divisions')) ?? div;
          const time = kid(e, 'time');
          if (time) {
            const b = kids(time, 'beats').map((x) => (x.textContent ?? '').split('+').reduce((s, y) => s + (num(y) ?? 0), 0));
            const u = kids(time, 'beat-type').map((x) => num(x.textContent) ?? 4);
            beats = b.reduce((s, x, k) => s + (x * 4) / (u[k] ?? 4), 0) || beats;
          }
          const tr = kid(e, 'transpose');
          if (tr) transpose = (num(text(tr, 'chromatic')) ?? 0) + 12 * (num(text(tr, 'octave-change')) ?? 0);
        } else if (e.tagName === 'backup') {
          pos = Math.max(0, pos - (num(text(e, 'duration')) ?? 0) / div);
        } else if (e.tagName === 'forward') {
          pos += (num(text(e, 'duration')) ?? 0) / div;
          max = Math.max(max, pos);
        } else if (e.tagName === 'direction' || e.tagName === 'sound') {
          const at = Math.max(0, pos + (num(text(e, 'offset')) ?? 0) / div);
          const staff = num(text(e, 'staff')) ?? 0;
          const sound = e.tagName === 'sound' ? e : kid(e, 'sound');
          let bpm = num(sound?.getAttribute('tempo'));
          const metro = deep(e, 'metronome')[0];
          if (bpm === null && metro) {
            const per = num(/[\d.]+/.exec(text(metro, 'per-minute'))?.[0]);
            const unit = UNIT[text(metro, 'beat-unit')] ?? 1;
            const dots = kids(metro, 'beat-unit-dot').length;
            if (per) bpm = per * unit * (2 - 0.5 ** dots);
          }
          if (bpm && bpm > 0) tempos.push({ measure: mi, pos: at, bpm });
          const dyn = kids(deep(e, 'dynamics')[0])[0]?.tagName;
          const loud = num(sound?.getAttribute('dynamics'));
          const v = dyn && DYN[dyn] ? DYN[dyn] : loud !== null ? loud * 0.9 : null;
          if (v !== null) {
            if (wedge) { ramp(wedge.start, wedge.from, v); wedge = null; }
            if (staff === 0) level.clear();
            level.set(staff, v);
          }
          const w = deep(e, 'wedge')[0]?.getAttribute('type');
          if (w === 'crescendo' || w === 'diminuendo') wedge = { from: level.get(0) ?? [...level.values()][0] ?? 76, start: [], up: w === 'crescendo' };
          else if (w === 'stop' && wedge) {
            const to = Math.min(120, Math.max(24, wedge.from + (wedge.up ? 16 : -16)));
            ramp(wedge.start, wedge.from, to);
            level.clear();
            level.set(0, to);
            wedge = null;
          }
          const ped = deep(e, 'pedal')[0]?.getAttribute('type');
          if (ped === 'start' || ped === 'resume') pedals.push({ measure: mi, pos: at, on: true, part: partOf(1) });
          if (ped === 'stop' || ped === 'discontinue') pedals.push({ measure: mi, pos: at, on: false, part: partOf(1) });
          if (ped === 'change') pedals.push({ measure: mi, pos: at, on: false, part: partOf(1) }, { measure: mi, pos: at + 0.02, on: true, part: partOf(1) });
        } else if (e.tagName === 'note') {
          const chord = !!kid(e, 'chord');
          const isGrace = !!kid(e, 'grace');
          const dur = isGrace ? 0 : (num(text(e, 'duration')) ?? 0) / div;
          if (!chord && !isGrace) lastPos = pos;
          const at = chord ? lastPos : pos;
          if (!chord && !isGrace) { pos += dur; max = Math.max(max, pos); }
          const notations = kids(e, 'notations');
          if (notations.some((n) => kid(n, 'fermata')) && !chord) fermatas.push({ measure: mi, pos: at, dur });
          const p = kid(e, 'pitch');
          if (!p || kid(e, 'cue')) continue;
          const pitch = STEP[text(p, 'step')] + Math.round(num(text(p, 'alter')) ?? 0) + 12 * ((num(text(p, 'octave')) ?? 4) + 1) + transpose;
          if (!Number.isFinite(pitch)) continue;
          const staff = num(text(e, 'staff')) ?? 1;
          let vel = level.get(staff) ?? level.get(0) ?? 76;
          const art = notations.flatMap((n) => kids(n, 'articulations').flatMap((a) => kids(a)).map((a) => a.tagName));
          if (art.includes('accent')) vel += 12;
          if (art.includes('strong-accent')) vel += 18;
          const own = num(e.getAttribute('dynamics'));
          if (own !== null) vel = own * 0.9;
          const ties = kids(e, 'tie').map((t) => t.getAttribute('type'));
          const n: ScoreNote = {
            pos: at, dur, pitch, vel: Math.min(127, vel), part: partOf(staff), measure: mi,
            tieStart: ties.includes('start'), tieStop: ties.includes('stop'),
            stretch: art.includes('staccatissimo') ? 0.3 : art.includes('staccato') ? 0.5 : 1, shift: 0,
          };
          if (isGrace) { grace.push(n); continue; }
          if (grace.length && !chord) { // 装飾音は次の音の直前にすばやく弾く
            const step = Math.min(0.125, 0.4 / grace.length);
            grace.forEach((g, k) => { g.pos = at; g.shift = -(grace.length - k) * step; g.dur = step; notes.push(g); });
            grace = [];
          }
          if (notations.some((x) => kid(x, 'arpeggiate'))) { // アルペジオは下から順にずらす
            const mates = notes.filter((x) => x.measure === mi && x.pos === at && x.stretch > 0 && x.dur > 0 && x.part === n.part);
            [...mates, n].sort((x, y) => x.pitch - y.pitch).forEach((x, k) => { x.shift = k * 0.05; });
          }
          const orn = notations.flatMap((x) => kids(x, 'ornaments').flatMap((o) => kids(o)).map((o) => o.tagName));
          const first = wedge ? wedge.start : null;
          for (const x of ornament(n, orn)) { notes.push(x); first?.push(x); }
        }
      }
      // 小節の長さ。弱起の小節は中身の長さ、中身が空なら拍子どおり
      lengths[mi] = Math.max(lengths[mi], max || beats);
    });
  });
  if (!count) throw new SongError('この楽譜には小節がありませんでした。');

  const longest = partEls.map((p) => kids(p, 'measure')).sort((a, b) => b.length - a.length)[0];
  const order = playOrder(longest);
  // くり返し記号は 1 段目にしか書かれないことがあるが、上は最長の段を見ているのでふつうは足りる

  const at = <T extends { measure: number }>(list: T[]) => {
    const by = new Map<number, T[]>();
    for (const x of list) (by.get(x.measure) ?? by.set(x.measure, []).get(x.measure)!).push(x);
    return by;
  };
  const nBy = at(notes);
  const tBy = at(tempos);
  const pBy = at(pedals);
  const fBy = at(fermatas);
  const tl: { q: number; bpm: number }[] = [{ q: 0, bpm: 120 }];
  const placed: { q: number; end: number; n: ScoreNote }[] = [];
  const ped: { q: number; on: boolean; part: number }[] = [];
  const hold: { q: number; dur: number }[] = [];
  const bars: BarGrid[] = [];
  let q = 0;
  for (const mi of order) {
    bars.push({ beat: q, len: lengths[mi] });
    for (const t of tBy.get(mi) ?? []) tl.push({ q: q + t.pos, bpm: t.bpm });
    for (const n of nBy.get(mi) ?? []) {
      const s = Math.max(0, q + n.pos + n.shift);
      placed.push({ q: s, end: Math.max(s + 0.02, q + n.pos + n.shift * (n.shift < 0 ? 1 : 0) + n.dur * n.stretch), n });
    }
    for (const p of pBy.get(mi) ?? []) ped.push({ q: q + p.pos, on: p.on, part: p.part });
    for (const f of fBy.get(mi) ?? []) if (!hold.some((h) => Math.abs(h.q - q - f.pos) < 0.01)) hold.push({ q: q + f.pos, dur: f.dur });
    q += lengths[mi];
  }
  // 弱起の小節は、ふつうの長さの小節の終わりの部分とみなす
  const usual = bars.map((b) => b.len).sort((a, b) => a - b)[bars.length >> 1];
  if (bars[0].len < usual) bars[0] = { beat: bars[0].len - usual, len: usual };
  tl.sort((a, b) => a.q - b.q);
  hold.sort((a, b) => a.q - b.q);
  const segs: { q: number; sec: number; bpm: number }[] = [];
  for (const t of tl) {
    const l = segs[segs.length - 1];
    if (!l) segs.push({ q: t.q, sec: 0, bpm: t.bpm });
    else if (t.q === l.q) l.bpm = t.bpm;
    else segs.push({ q: t.q, sec: l.sec + ((t.q - l.q) * 60) / l.bpm, bpm: t.bpm });
  }
  const bpmAt = (x: number) => segs.findLast((s) => s.q <= x + 1e-6)!;
  const sec = (x: number) => {
    const s = bpmAt(x);
    let v = s.sec + ((x - s.q) * 60) / s.bpm;
    // フェルマータはその音を 1.6 倍に伸ばす
    for (const h of hold) {
      if (h.q >= x) break;
      v += Math.min(1, (x - h.q) / Math.max(h.dur, 0.01)) * 0.6 * h.dur * (60 / bpmAt(h.q).bpm);
    }
    return v;
  };

  placed.sort((a, b) => a.q - b.q);
  const tied = new Map<string, RawNote>();
  const raw: RawNote[] = [];
  for (const { q: s, end, n } of placed) {
    const key = `${n.part}/${n.pitch}`;
    const before = tied.get(key);
    if (n.tieStop && before && Math.abs(before.end - sec(s)) < 0.12) {
      before.end = before.soundEnd = sec(end);
      before.beatEnd = end;
      if (!n.tieStart) tied.delete(key);
      continue;
    }
    const r: RawNote = { pitch: n.pitch, t: sec(s), end: sec(end), soundEnd: sec(end), vel: n.vel, part: n.part, beat: s, beatEnd: end };
    raw.push(r);
    if (n.tieStart) tied.set(key, r);
  }
  const pedal: PedalPoint[] = [];
  if (ped.length) {
    const spans: [number, number][] = [];
    let on: number | null = null;
    for (const p of ped.sort((a, b) => a.q - b.q)) {
      if (p.on && on === null) on = sec(p.q);
      else if (!p.on && on !== null) { spans.push([on, sec(p.q)]); on = null; }
    }
    if (on !== null) spans.push([on, sec(q)]);
    for (const n of raw) for (const [a, b] of spans) if (n.end >= a && n.end < b) n.soundEnd = b;
    for (const [a, b] of spans) pedal.push({ t: a, v: 1 }, { t: b, v: 0 });
  }

  const composer = deep(kid(root, 'identification'), 'creator').find((c) => c.getAttribute('type') === 'composer')?.textContent?.trim() ?? '';
  const named = text(root, 'work', 'work-title') || text(root, 'movement-title');
  // 同じ楽器の段は「右手・左手」と呼ぶ
  const label = names.map((name, i) => {
    const same = names.map((x, k) => (x === name ? k : -1)).filter((k) => k >= 0);
    if (same.length !== 2 || partEls.length > 1) return same.length > 1 ? `${name} ${same.indexOf(i) + 1}` : name;
    return same[0] === i ? '右手' : '左手';
  });
  return finishSong(raw, label, { title: named || title, composer, hasPedal: ped.length > 0, pedal, bars });
}

function ramp(list: ScoreNote[], from: number, to: number) {
  list.forEach((n, i) => { n.vel += (to - from) * ((i + 1) / list.length); });
}

/** トリルやモルデントを実際の細かい音に開く */
function ornament(n: ScoreNote, names: string[]): ScoreNote[] {
  const up = 2;
  const make = (seq: number[], unit: number, fill: boolean): ScoreNote[] => seq.map((d, i) => ({
    ...n,
    pitch: n.pitch + d,
    pos: n.pos + i * unit,
    dur: i === seq.length - 1 && fill ? Math.max(unit, n.dur - i * unit) : unit,
    tieStart: i === seq.length - 1 && n.tieStart,
    tieStop: i === 0 && n.tieStop,
  }));
  if (names.includes('trill-mark') && n.dur >= 0.5) {
    const k = Math.floor(n.dur / 0.125 / 2) * 2;
    return make(Array.from({ length: k + 1 }, (_, i) => (i % 2 ? up : 0)).slice(0, Math.max(3, k)), 0.125, true);
  }
  if (names.includes('inverted-mordent') && n.dur >= 0.25) return make([0, up, 0], Math.min(0.125, n.dur / 4), true);
  if (names.includes('mordent') && n.dur >= 0.25) return make([0, -1, 0], Math.min(0.125, n.dur / 4), true);
  if (names.includes('turn') && n.dur >= 0.5) return make([up, 0, -1, 0], Math.min(0.2, n.dur / 4), true);
  return [n];
}
