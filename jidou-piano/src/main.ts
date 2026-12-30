import './style.css';
import { PianoSound } from './audio.ts';
import { parseSong } from './music/load.ts';
import { loadSample, SAMPLES } from './music/songs.ts';
import { interpret, isScore, perform, type Prediction, reset, ring, Style } from './music/style.ts';
import { type Song, SongError } from './music/types.ts';
import { Player } from './player.ts';
import { partColor } from './scene/layout.ts';
import { Show } from './scene/show.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const body = document.body;
const clock = (s: number) => { const x = Math.max(0, Math.floor(s)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`; };

// ---- 覚えておく設定
const KEY = 'jidou-piano';
const prefs = { volume: 80, ribbons: true, auto: true, touch: 100, pedal: true };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* 保存できない環境では毎回はじめの設定 */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* 同上 */ } };

interface Entry { id: string; title: string; composer: string; length: string; live: boolean; get: () => Song }
const own: Entry[] = [];
const samples: Entry[] = SAMPLES.map((s) => ({ ...s, get: () => loadSample(s) }));

const player = new Player();
let sound: PianoSound | null = null;
let show: Show | null = null;
let current: Entry;
let song: Song;
let started = false; // 最初に再生を押すまでは、音なしで見本を動かしておく
let waiting = false; // 音を読み込んでいて、終わりしだい演奏を始める

try {
  show = new Show($<HTMLCanvasElement>('stage'));
} catch (e) {
  console.error(e);
  toast('このブラウザでは 3D を表示できませんでした。別のブラウザで開いてみてください。', 0);
}

// ---- 曲
const songsEl = $('songs');
function drawSongs() {
  songsEl.replaceChildren(...[...own, ...samples].map((e) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    if (e === current) b.setAttribute('aria-current', 'true');
    const t = document.createElement('b'); t.textContent = e.title;
    const c = document.createElement('small'); c.textContent = e.composer;
    const l = document.createElement('span'); l.textContent = e.length;
    if (e.live) c.append(Object.assign(document.createElement('em'), { textContent: 'ピアニストの実演' }));
    b.append(t, c, l);
    b.onclick = () => { choose(e); start(); };
    li.append(b);
    return li;
  }));
}

// ---- 弾き方
const bytesOf = (uri: string) => Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
let style: Promise<Style> | null = null;
const loadStyle = () => (style ??= import('./music/style.bin?inline').then((m) => bytesOf(m.default)).then((b) => new Style(b)).catch((e) => { style = null; throw e; }));
const thoughts = new WeakMap<Song, Promise<Prediction>>();
let score = false; // いまの曲が、楽譜から作られたファイルかどうか

/** 楽譜のファイルなら、ピアニストの弾き方をのせる。人が弾いた記録はそのまま鳴らす */
async function express() {
  const s = song;
  if (!score) {
    s.pedal = s.hasPedal || prefs.pedal ? s.rawPedal : [];
    if (!prefs.pedal) { s.pedal = []; ring(s); } else reset(s);
    player.refresh();
    return;
  }
  let p = thoughts.get(s);
  if (!p) thoughts.set(s, p = loadStyle().then((m) => interpret(m, s)));
  let plan: Prediction;
  try { plan = await p; } catch (e) {
    console.error(e);
    thoughts.delete(s);
    if (s === song) toast('弾き方のデータを読み込めませんでした。楽譜どおりに弾きます。');
    return;
  }
  if (s !== song) return;
  const before = s.duration;
  perform(s, plan, { amount: prefs.touch / 100, pedal: prefs.pedal });
  if (!prefs.pedal && s.hasPedal) { s.pedal = []; ring(s); }
  player.stretch(s.duration / before);
  show?.setSong(s, true);
  drawRoll();
}

function choose(e: Entry) {
  current = e;
  $('error').hidden = true;
  song = e.get();
  score = isScore(song);
  $('styleBox').hidden = !score;
  $('liveNote').hidden = score;
  player.load(song);
  show?.setSong(song);
  $('now').textContent = e.composer ? `${e.title} ― ${e.composer}` : e.title;
  drawSongs();
  drawParts();
  drawRoll();
  setPlaying();
  styled = express();
}
let styled: Promise<void> = Promise.resolve();

function drawParts() {
  $('partsBox').hidden = song.parts.length < 2;
  $('parts').replaceChildren(...song.parts.map((p, i) => {
    const l = document.createElement('label');
    l.className = 'check';
    l.style.setProperty('--c', partColor(i));
    const c = document.createElement('input');
    c.type = 'checkbox'; c.id = `part${i}`; c.checked = p.on;
    c.onchange = () => { p.on = c.checked; player.refresh(); drawRoll(); };
    const s = document.createElement('span'); s.textContent = p.name;
    l.append(c, s);
    return l;
  }));
}

const fail = (message: string) => { $('error').textContent = message; $('error').hidden = false; open(true); };

async function openFile(f: File) {
  $('error').hidden = true;
  if (f.size > 30e6) return fail('ファイルが大きすぎます(30MB まで)。');
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const s = parseSong(bytes, f.name);
    const e: Entry = {
      id: `${f.name}-${Date.now()}`, title: s.title, composer: s.composer, length: clock(s.duration), live: false,
      get: () => parseSong(bytes, f.name),
    };
    const same = own.findIndex((x) => x.title === e.title);
    if (same >= 0) own.splice(same, 1);
    own.unshift(e);
    choose(e);
    start();
  } catch (e) {
    if (!(e instanceof SongError)) console.error(e);
    fail(e instanceof SongError ? e.message : 'ファイルを読めませんでした。ファイルが壊れているかもしれません。');
  }
}

// ---- 演奏
function setPlaying() {
  const on = player.playing || waiting;
  body.classList.toggle('playing', on);
  $('play').setAttribute('aria-label', on ? '止める' : '演奏する');
  if (player.playing) wake(); else awake?.release().catch(() => {}), awake = null;
  poke();
}

let awake: WakeLockSentinel | null = null;
async function wake() {
  if (awake || !('wakeLock' in navigator)) return;
  try { awake = await navigator.wakeLock.request('screen'); awake.onrelease = () => { awake = null; }; } catch { /* 画面が消えるだけ */ }
}

const bar = $('play').querySelector('i')!;
const light = matchMedia('(pointer: coarse)').matches;
async function prepare() {
  if (!sound) {
    sound = new PianoSound(light);
    sound.volume = prefs.volume / 100;
    player.sound = sound;
  }
  const s = song;
  await styled; // 強さが決まってから、必要な音を選ぶ
  const { ready, keep } = sound.load(s.notes, (r) => { if (s === song) bar.style.width = r < 1 ? `${r * 100}%` : '0'; });
  await ready;
  if (s === song) sound.trim(keep);
}

/** ボタンを押したときに呼ぶ(音を出す許可は、押した瞬間にしか取れない) */
async function start() {
  if (!started) { started = true; player.seek(-9); show?.director.cut(); }
  open(innerWidth > 820 && body.classList.contains('open'));
  waiting = true;
  setPlaying();
  const mine = song;
  try {
    const loading = prepare();
    sound!.resume();
    await loading;
  } catch (e) {
    console.error(e);
    waiting = false;
    setPlaying();
    toast('ピアノの音を読み込めませんでした。通信を確かめて、もう一度押してください。');
    return;
  }
  if (!waiting || mine !== song) return;
  waiting = false;
  player.play();
  setPlaying();
}
function pause() { waiting = false; player.stop(); setPlaying(); }
const toggle = () => (player.playing || waiting ? pause() : void start());
player.onEnd = setPlaying;

$('play').onclick = toggle;
$('restart').onclick = () => { started = true; player.seek(-9); show?.director.cut(); };

// ---- 曲の全体図(ここをなぞると位置を変えられる)
const roll = $('roll');
const rollC = roll.querySelector('canvas')!;
const seek = $<HTMLInputElement>('seek');
let shownPos = 0;
let rollImg: HTMLCanvasElement | null = null;
function drawRoll() {
  const w = Math.max(1, Math.round(roll.clientWidth * devicePixelRatio));
  const h = Math.max(1, Math.round(roll.clientHeight * devicePixelRatio));
  rollC.width = w; rollC.height = h;
  rollImg = document.createElement('canvas');
  rollImg.width = w; rollImg.height = h;
  const x = rollImg.getContext('2d')!;
  let lo = 108; let hi = 21;
  for (const n of song.notes) { lo = Math.min(lo, n.pitch); hi = Math.max(hi, n.pitch); }
  lo -= 2; hi += 2;
  const u = devicePixelRatio;
  for (const n of song.notes) {
    if (!song.parts[n.part].on) continue;
    x.fillStyle = partColor(n.part);
    x.fillRect((n.t / song.duration) * w, h - ((n.pitch - lo) / (hi - lo)) * h, Math.max(u, ((n.end - n.t) / song.duration) * w), Math.max(1.5 * u, h / (hi - lo)));
  }
  paintRoll();
}
function paintRoll() {
  const x = rollC.getContext('2d')!;
  x.clearRect(0, 0, rollC.width, rollC.height);
  if (rollImg) {
    const px = (shownPos / song.duration) * rollC.width;
    x.globalAlpha = 0.4; x.drawImage(rollImg, 0, 0);
    if (px >= 1) { x.globalAlpha = 1; x.drawImage(rollImg, 0, 0, px, rollC.height, 0, 0, px, rollC.height); }
    x.globalAlpha = 1; x.fillStyle = '#f4efe3'; x.fillRect(px - devicePixelRatio, 0, 2 * devicePixelRatio, rollC.height);
  }
}
const seekTo = (r: number) => { started = true; player.seek(r * song.duration); poke(); };
roll.onpointerdown = (e) => { roll.setPointerCapture(e.pointerId); at(e); };
roll.onpointermove = (e) => { if (roll.hasPointerCapture(e.pointerId)) at(e); };
const at = (e: PointerEvent) => { const b = roll.getBoundingClientRect(); seekTo(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width))); };
seek.oninput = () => seekTo(Number(seek.value) / 1000);
seek.onkeydown = (e) => {
  const d = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key];
  if (d) { e.preventDefault(); e.stopPropagation(); seekTo((player.position + d) / song.duration); }
};

// ---- 調整
const speed = $<HTMLInputElement>('speed');
speed.oninput = () => { player.setRate(Number(speed.value) / 100); $('speedOut').textContent = `${speed.value}%`; };
speed.ondblclick = () => { speed.value = '100'; speed.oninput!(new Event('input')); };
const volume = $<HTMLInputElement>('volume');
volume.value = String(prefs.volume);
volume.oninput = () => { prefs.volume = Number(volume.value); if (sound) sound.volume = prefs.volume / 100; save(); };
const press = (id: string, on: boolean) => $(id).setAttribute('aria-pressed', String(on));
$('ribbon').onclick = () => { prefs.ribbons = !prefs.ribbons; if (show) show.ribbons = prefs.ribbons; press('ribbon', prefs.ribbons); save(); };
$('camera').onclick = () => { prefs.auto = !prefs.auto; if (show) show.director.auto = prefs.auto; press('camera', prefs.auto); save(); };
if (show) {
  show.ribbons = prefs.ribbons;
  // 手動のままの保存は引きつがない(開いたときに見当ちがいの向きになるため)
  prefs.auto = true;
  show.director.onManual = () => { prefs.auto = false; press('camera', false); };
}
press('ribbon', prefs.ribbons);
const human = $<HTMLInputElement>('human');
const humanOut = () => { $('humanOut').textContent = prefs.touch === 0 ? '楽譜どおり' : `${prefs.touch}%`; };
human.value = String(prefs.touch);
humanOut();
human.oninput = () => { prefs.touch = Number(human.value); humanOut(); };
// 強さが変わると使う録音も変わるので、足りない分を裏で読み足す
const restyle = () => { styled = express(); save(); const s = song; void styled.then(() => { if (s === song) return sound?.load(s.notes, () => {}).ready; }).catch(() => {}); };
human.onchange = restyle;
$<HTMLInputElement>('ped').checked = prefs.pedal;
$<HTMLInputElement>('ped').onchange = (e) => { prefs.pedal = (e.target as HTMLInputElement).checked; restyle(); };

// ---- パネル・ファイル
function open(on: boolean) {
  body.classList.toggle('open', on);
  $('openPanel').setAttribute('aria-expanded', String(on));
  poke();
}
$('openPanel').onclick = () => { open(true); $('closePanel').focus({ preventScroll: true }); };
$('closePanel').onclick = () => open(false);
const file = $<HTMLInputElement>('file');
$('pick').onclick = () => file.click();
file.onchange = () => { const f = file.files?.[0]; file.value = ''; if (f) void openFile(f); };
let depth = 0;
const hasFile = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', (e) => { if (hasFile(e)) { depth++; $('dropHint').hidden = false; } });
addEventListener('dragleave', (e) => { if (hasFile(e) && --depth <= 0) { depth = 0; $('dropHint').hidden = true; } });
addEventListener('dragover', (e) => { if (hasFile(e)) e.preventDefault(); });
addEventListener('drop', (e) => {
  if (!hasFile(e)) return;
  e.preventDefault();
  depth = 0;
  $('dropHint').hidden = true;
  const f = e.dataTransfer!.files[0];
  if (f) void openFile(f);
});

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const el = e.target as HTMLElement;
  if (e.key === 'Escape') open(false);
  if (el.matches('input, summary')) return;
  if (e.key === ' ' && !el.matches('button')) { e.preventDefault(); toggle(); }
  if (e.key === 'ArrowLeft') seekTo((player.position - 5) / song.duration);
  if (e.key === 'ArrowRight') seekTo((player.position + 5) / song.duration);
});

let toastTimer = 0;
function toast(message: string, ms = 6000) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = window.setTimeout(() => { $('toast').hidden = true; }, ms);
}

// ---- しばらく触らなければ、操作の部分を消して演奏だけを見せる
let touched = performance.now();
function poke() { touched = performance.now(); body.classList.remove('idle'); }
for (const t of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(t, poke, { passive: true });

// ---- 画面
const ins = { left: 0, right: 0, top: 0, bottom: 0 };
let settled = false;
function layout(dt: number) {
  const panel = body.classList.contains('open');
  const side = innerWidth > 820 || innerHeight <= 480;
  const p = $('panel');
  const idle = body.classList.contains('idle');
  const want = {
    left: 0, top: 0,
    right: panel && side ? p.offsetWidth : 0,
    bottom: panel && !side ? p.offsetHeight : idle ? 0 : $('dock').offsetHeight,
  };
  const k = settled ? 1 - Math.exp(-dt * 6) : 1;
  settled = true;
  for (const s of ['left', 'right', 'top', 'bottom'] as const) ins[s] += (want[s] - ins[s]) * k;
  show?.resize(innerWidth, innerHeight, ins);
}
new ResizeObserver(() => { if (song) drawRoll(); }).observe(roll);

let last = performance.now();
let demo = 6; // 見本はちょうど音の多いところから
let sizeKey = '';
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (player.playing && !body.classList.contains('open') && now - touched > 4500) body.classList.add('idle');
  const key = [innerWidth, innerHeight, body.className].join();
  if (key !== sizeKey || moving()) layout(dt);
  sizeKey = key;
  let t = player.tick(dt);
  if (!started) { demo += dt; if (demo > song.duration) demo = 0; t = demo; }
  show?.render(t, dt, player.playing || !started);
  const pos = started ? Math.max(0, Math.min(song.duration, t)) : 0;
  shownPos = pos;
  paintRoll();
  const text = `${clock(pos)} / ${clock(song.duration)}`;
  if ($('time').textContent !== text) {
    $('time').textContent = text;
    seek.value = String(Math.round((pos / song.duration) * 1000));
    seek.setAttribute('aria-valuetext', text);
  }
}
let movedUntil = 0;
let movedKey = '';
function moving() {
  const k = body.className + innerWidth;
  if (k !== movedKey) { movedKey = k; movedUntil = performance.now() + 1500; }
  return performance.now() < movedUntil;
}

choose(samples[0]);
open(true);
show?.load((r) => { $('loading').style.setProperty('--r', String(r)); }).then(() => { $('loading').hidden = true; }, (e) => {
  console.error(e);
  $('loading').hidden = true;
  toast('ピアノの形を読み込めませんでした。通信を確かめて、開き直してください。', 0);
});
requestAnimationFrame(frame);
// 押したらすぐ鳴るように、音は先に読んでおく
prepare().catch((e) => console.error(e));

if (import.meta.env.DEV) Object.assign(window, { __app: { player, show, seekTo, get sound() { return sound; }, get song() { return song; } } });
