// 効果音と BGM(assets/audio の音源を WebAudio で鳴らす)
const BASE = 'assets/audio/';
const SFX = [
  'slash1', 'slash2', 'slash3', 'blade1', 'blade2', 'hit1', 'hit2', 'slam', 'clang', 'clang2', 'draw', 'draw2', 'play', 'place',
  'shuffle', 'fan', 'fire', 'fire2', 'fireBig', 'poison', 'spell', 'spell2', 'power', 'heal', 'coin', 'coin2', 'roar', 'roar2',
  'ehurt', 'edie', 'gong', 'gong2', 'win', 'click', 'page', 'step', 'gem', 'unsheathe', 'wind', 'ice', 'bang', 'chest', 'bell',
] as const;
export type SfxName = (typeof SFX)[number];
export type BgmName = 'map' | 'battle' | 'elite' | 'boss';

function store(key: string, v?: string) {
  try {
    if (v === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, v);
  } catch { /* 保存できない環境では覚えない */ }
  return null;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
const loading = new Map<string, Promise<AudioBuffer | null>>();
let muted = store('onibarai-mute') === '1';
let bgmName: BgmName | null = null;
let bgmEl: HTMLAudioElement | null = null;
let bgmWanted: BgmName | null = null;
const BGM_VOL = 0.42;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.8;
    sfxBus.connect(master);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function load(name: string) {
  if (buffers.has(name)) return Promise.resolve(buffers.get(name)!);
  if (loading.has(name)) return loading.get(name)!;
  const a = ac();
  if (!a) return Promise.resolve(null);
  const p = fetch(BASE + name + '.mp3')
    .then((r) => r.arrayBuffer())
    .then((b) => a.decodeAudioData(b))
    .then((buf) => { buffers.set(name, buf); return buf; })
    .catch(() => null);
  loading.set(name, p);
  return p;
}

/** 最初の操作のあとで、よく使う音を読み込んでおく */
let warmed = false;
function warm() {
  if (warmed) return;
  warmed = true;
  SFX.forEach((n, i) => setTimeout(() => void load(n), i * 30));
}

function play(name: SfxName, vol = 1, rate = 1, delay = 0) {
  if (muted) return;
  const a = ac();
  if (!a || !sfxBus) return;
  warm();
  void load(name).then((buf) => {
    if (!buf || !sfxBus) return;
    const s = a.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const g = a.createGain();
    g.gain.value = vol;
    s.connect(g).connect(sfxBus);
    s.start(a.currentTime + delay);
  });
}

function startBgm() {
  if (muted || !bgmWanted) return;
  if (bgmName === bgmWanted && bgmEl && !bgmEl.paused) return;
  const old = bgmEl;
  if (old) fade(old, 0, 700, () => old.pause());
  const el = new Audio(BASE + 'bgm-' + bgmWanted + '.mp3');
  el.loop = true;
  el.volume = 0;
  bgmEl = el;
  bgmName = bgmWanted;
  void el.play().then(() => fade(el, BGM_VOL, 1200)).catch(() => { bgmName = null; });
}

function fade(el: HTMLAudioElement, to: number, ms: number, done?: () => void) {
  const from = el.volume;
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    el.volume = Math.max(0, Math.min(1, from + (to - from) * k));
    if (k < 1) requestAnimationFrame(step);
    else done?.();
  };
  requestAnimationFrame(step);
}

// ブラウザは操作のあとでないと音を出せないので、最初の操作で鳴らしはじめる
const unlock = () => { ac(); warm(); startBgm(); };
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

const pickOne = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

export const sfx = {
  get muted() { return muted; },
  toggle() {
    muted = !muted;
    store('onibarai-mute', muted ? '1' : '0');
    if (master) master.gain.value = muted ? 0 : 1;
    if (muted) { bgmEl?.pause(); bgmName = null; } else startBgm();
  },
  bgm(name: BgmName | null) {
    bgmWanted = name;
    if (!name) { const el = bgmEl; if (el) fade(el, 0, 800, () => el.pause()); bgmEl = null; bgmName = null; return; }
    startBgm();
  },
  play,
  click: () => play('click', 0.5),
  page: () => play('page', 0.7),
  card: () => play('draw', 0.8),
  draw: () => play(pickOne(['draw', 'draw2'] as const), 0.45),
  shuffle: () => play('shuffle', 0.6),
  grab: () => play('fan', 0.35, 1.2),
  slash: () => { play(pickOne(['slash1', 'slash2', 'slash3'] as const), 0.9); play(pickOne(['hit1', 'hit2'] as const), 0.6, 1, 0.05); },
  heavy: () => { play(pickOne(['blade1', 'blade2'] as const), 0.9); play('slam', 0.8, 1, 0.06); },
  fire: () => play(pickOne(['fire', 'fire2'] as const), 0.8),
  fireBig: () => play('fireBig', 0.9),
  poison: () => play('poison', 0.8),
  skill: () => play('spell', 0.7),
  block: () => play(pickOne(['clang', 'clang2'] as const), 0.6),
  power: () => { play('power', 0.8); play('bell', 0.35, 1, 0.1); },
  hurt: () => { play('slam', 0.8, 0.9); play('hit2', 0.6, 0.8); },
  ehurt: () => play('ehurt', 0.5),
  edie: () => play('edie', 0.8),
  roar: () => play(pickOne(['roar', 'roar2'] as const), 0.7),
  enemyBuff: () => play('spell2', 0.6, 0.8),
  heal: () => play('heal', 0.8),
  coin: () => play(pickOne(['coin', 'coin2'] as const), 0.8),
  gem: () => play('gem', 0.8),
  chest: () => play('chest', 0.9),
  step: () => play('step', 0.7),
  start: () => { play('gong', 0.7); play('unsheathe', 0.7, 1, 0.25); },
  boss: () => { play('gong2', 0.9); play('roar', 0.8, 0.8, 0.4); },
  turn: () => play('bell', 0.5),
  win: () => play('win', 0.85),
  lose: () => play('gong', 0.9, 0.7),
  wind: () => play('wind', 0.7),
  ice: () => play('ice', 0.7),
};
