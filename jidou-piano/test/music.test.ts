import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { zipSync, strToU8 } from 'fflate';
import { parseSong } from '../src/music/load.ts';
import { parseMidi } from '../src/music/midi.ts';
import { parseMusicXml } from '../src/music/musicxml.ts';
import { features, interpret, isScore, perform, reset, Style } from '../src/music/style.ts';

// ブラウザの DOMParser の代わり
(globalThis as any).DOMParser = DOMParser;

const midi = (div: number, ...tracks: number[][]) => {
  const out = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, div >> 8, div & 255];
  for (const t of tracks) {
    const b = [...t, 0, 0xff, 0x2f, 0];
    out.push(0x4d, 0x54, 0x72, 0x6b, 0, 0, b.length >> 8, b.length & 255, ...b);
  }
  return Uint8Array.from(out);
};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-3, `${a} ≒ ${b}`);

test('MIDI: ランニングステータスとテンポの変更', () => {
  const s = parseMidi(midi(96,
    [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 96, 0xff, 0x51, 3, 0x0f, 0x42, 0x40],
    [0, 0x90, 60, 80, 96, 60, 0, 0, 64, 80, 96, 64, 0]), 'x');
  assert.equal(s.notes.length, 2);
  near(s.notes[0].t, 0); near(s.notes[0].end, 0.5);
  near(s.notes[1].t, 0.5); near(s.notes[1].end, 1.5);
});

test('MIDI: ペダルを踏んでいるあいだは音が続く。打楽器は弾かない', () => {
  const s = parseMidi(midi(96, [
    0, 0xb0, 64, 127, 0, 0x90, 60, 80, 48, 0x80, 60, 0, 96, 0xb0, 64, 0, 0, 0x99, 36, 100, 10, 0x89, 36, 0]), 'x');
  assert.equal(s.notes.length, 1);
  near(s.notes[0].end, 0.25); near(s.notes[0].soundEnd, 0.75);
  assert.ok(s.hasPedal);
});

test('同じ鍵盤が重なったら前の音を短くする。88鍵の外はオクターブで収める', () => {
  const s = parseMidi(midi(96, [0, 0x90, 60, 80, 96, 0x91, 60, 80, 96, 0x80, 60, 0, 0, 0x81, 60, 0, 0, 0x90, 5, 80, 96, 0x80, 5, 0]), 'x');
  const c = s.notes.filter((n) => n.pitch === 60);
  assert.equal(c.length, 2);
  assert.ok(c[0].end < c[1].t);
  assert.ok(s.notes.every((n) => n.pitch >= 21 && n.pitch <= 108));
});

const measure = (inner: string, n: string) => `<measure><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${inner.replace('@', `<note><pitch><step>${n}</step><octave>4</octave></pitch><duration>4</duration></note>`)}</measure>`;
const score = (ms: string[]) => `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${ms.join('')}</part></score-partwise>`;
const names = (xml: string) => parseMusicXml(xml, 'x', new DOMParser() as any).notes.map((n) => 'C D EF G A B'[n.pitch - 60]).join('');
const bar = (s: string) => `<barline>${s}</barline>`;

test('MusicXML: くり返しと 1番・2番かっこ', () => {
  assert.equal(names(score([
    measure('@', 'C'),
    measure(bar('<repeat direction="forward"/>') + '@', 'D'),
    measure(bar('<ending number="1" type="start"/>') + '@' + bar('<ending number="1" type="stop"/><repeat direction="backward"/>'), 'E'),
    measure(bar('<ending number="2" type="start"/>') + '@' + bar('<ending number="2" type="stop"/>'), 'F'),
    measure('@', 'G'),
    measure('@' + bar('<repeat direction="backward"/>'), 'A'),
    measure('@', 'B'),
  ])), 'CDEDFGAGAB');
});

test('MusicXML: D.C. al Fine と D.S. al Coda', () => {
  const snd = (a: string) => `<direction><sound ${a}/></direction>`;
  assert.equal(names(score([measure('@', 'C'), measure('@' + snd('fine="yes"'), 'D'), measure('@' + snd('dacapo="yes"'), 'E')])), 'CDECD');
  assert.equal(names(score([
    measure('@', 'C'), measure(snd('segno="s"') + '@', 'D'), measure('@' + snd('tocoda="c"'), 'E'),
    measure('@' + snd('dalsegno="s"'), 'F'), measure(snd('coda="c"') + '@', 'G')])), 'CDEFDEG');
});

test('MusicXML: タイ・和音・テンポ・スタッカート', () => {
  const p = (s: string, extra = '', d = 2, chord = '') => `<note>${chord}<pitch><step>${s}</step><octave>4</octave></pitch><duration>${d}</duration>${extra}</note>`;
  const s = parseMusicXml(score([
    measure('<direction><sound tempo="60"/></direction>' + p('C') + p('E', '', 2, '<chord/>') + p('G', '<tie type="start"/>'), ''),
    measure(p('G', '<tie type="stop"/>') + p('A', '<notations><articulations><staccato/></articulations></notations>'), ''),
  ]), 'x', new DOMParser() as any);
  assert.equal(s.notes.length, 4);
  const g = s.notes.find((n) => n.pitch === 67)!;
  near(g.t, 2); near(g.end, 6);
  const a = s.notes.find((n) => n.pitch === 69)!;
  near(a.t, 6); near(a.end, 7);
});

test('.mxl(zip)と、対応していないファイルの案内', () => {
  const mxl = zipSync({
    'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="a.xml"/></rootfiles></container>'),
    'a.xml': strToU8(score([measure('@', 'C')])),
  });
  assert.equal(parseSong(mxl, 'a.mxl').notes.length, 1);
  assert.throws(() => parseSong(strToU8('ID3xxxx'), 'a.mp3'), /MP3/);
  assert.throws(() => parseSong(strToU8('%PDF-1.4'), 'a.pdf'), /PDF/);
  assert.throws(() => parseSong(strToU8('hello'), 'a.txt'), /対応していない/);
  assert.throws(() => parseSong(strToU8('<?xml version="1.0"?><html></html>'), 'a.xml'), /MusicXML/);
});

const SCORES = ['turca', 'elise', 'koinu', 'fantaisie', 'gymnopedie', 'arabesque', 'entertainer'];
const LIVE = ['clairdelune', 'nocturne', 'campanella', 'heroique', 'revolution', 'ballade'];
const read = (id: string) => parseMidi(new Uint8Array(readFileSync(new URL(`../src/songs/${id}.mid`, import.meta.url))), id);
const bin = readFileSync(new URL('../src/music/style.bin', import.meta.url));
const style = new Style(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
const playable = (s: ReturnType<typeof read>, id: string) => {
  assert.ok(s.notes.every((n) => n.end > n.t && n.soundEnd >= n.end && n.vel >= 1 && n.vel <= 127), id);
  const last = new Map<number, number>();
  for (const n of s.notes) { assert.ok(n.t >= (last.get(n.pitch) ?? 0), id); last.set(n.pitch, n.end); }
};

test('弾き方のモデル: 学習に使った Python の計算と同じ答えになる', async () => {
  const f = JSON.parse(readFileSync(new URL('./data/style.json', import.meta.url), 'utf8'));
  const x = features(f.q, f.dur, f.pitch, f.bar, f.bp);
  const r = await style.run(x.X, x.N, x.groups, 2);
  const worst = (a: Float32Array, b: number[][]) => Math.max(...b.flat().map((v, i) => Math.abs(v - a[i])));
  assert.ok(worst(r.onset, f.onset) < 2e-3); assert.ok(worst(r.note, f.note) < 2e-3);
});

test('実演の記録には手を加えない。楽譜には弾き方をつける', async () => {
  for (const id of LIVE) { const s = read(id); assert.equal(isScore(s), false, id); assert.ok(s.hasPedal, id); playable(s, id); }
  await Promise.all(SCORES.map(async (id) => {
    const s = read(id);
    assert.ok(isScore(s), id);
    assert.equal(s.parts.length, 2, id);
    const mean = [0, 1].map((p) => { const a = s.notes.filter((n) => n.part === p); return a.reduce((x, n) => x + n.pitch, 0) / a.length; });
    assert.ok(mean[0] > mean[1], `${id}: 右手が先`);
    const before = s.notes.map((n) => [n.pitch, n.t, n.end, n.vel].join());
    const length = s.duration;
    const p = await interpret(style, s);
    for (const amount of [1, 1.5, 0.5]) { perform(s, p, { amount, pedal: true }); playable(s, id); }
    assert.ok(new Set(s.notes.map((n) => n.vel)).size > 20, id);
    assert.ok(s.pedal.length > 10 && Math.abs(s.duration / length - 1) < 0.25, `${id} ${s.duration} / ${length}`);
    reset(s);
    assert.deepEqual(s.notes.map((n) => [n.pitch, n.t, n.end, n.vel].join()).sort(), before.sort(), `${id}: 楽譜どおりに戻せる`);
  }));
});
