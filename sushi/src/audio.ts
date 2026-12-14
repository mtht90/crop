// 効果音と BGM(scripts/make_audio.py で作ったもの)。最初のタップで音を鳴らせるようにする
const NAMES = ['clink', 'koto', 'wrong', 'soft', 'trash', 'swipe', 'combo', 'leave', 'click', 'gold', 'start', 'gameover', 'levelup'] as const;
export type Sfx = (typeof NAMES)[number];
export type Bgm = 'title' | 'play';

let ctx: AudioContext | null = null;
let sfxBus: GainNode;
let bgmBus: GainNode;
let base = '';
const buffers = new Map<Sfx, AudioBuffer>();
let muted = false;
let quiet = false; // タイトルなどで CPU が遊んでいるあいだは効果音を鳴らさない

// BGM
const BGM_VOL = 0.42;
let bgmOn = true;
let wanted: Bgm | null = null; // いま流したい曲
let current: { name: Bgm; src: AudioBufferSourceNode; gain: GainNode } | null = null;
const bgmBuf = new Map<Bgm, Promise<AudioBuffer | null>>();

export async function loadAudio(b: string): Promise<void> {
  base = b;
  ctx = new AudioContext();
  sfxBus = ctx.createGain();
  sfxBus.connect(ctx.destination);
  bgmBus = ctx.createGain();
  bgmBus.gain.value = BGM_VOL;
  bgmBus.connect(ctx.destination);
  await Promise.all(
    NAMES.map(async (n) => {
      try {
        const res = await fetch(`${base}audio/${n}.mp3`);
        buffers.set(n, await ctx!.decodeAudioData(await res.arrayBuffer()));
      } catch {
        // 音が読めなくてもゲームは続ける
      }
    }),
  );
  // BGM は大きいので、ゲームが始められるようになってから裏で読む
  for (const n of ['title', 'play'] as Bgm[]) loadBgm(n);
}

function loadBgm(name: Bgm): Promise<AudioBuffer | null> {
  let p = bgmBuf.get(name);
  if (!p) {
    p = fetch(`${base}audio/bgm-${name}.mp3`)
      .then((r) => r.arrayBuffer())
      .then((d) => ctx!.decodeAudioData(d))
      .catch(() => null);
    bgmBuf.set(name, p);
  }
  return p;
}

export function unlockAudio(): void {
  if (!ctx) return;
  if (ctx.state !== 'running') void ctx.resume().then(() => syncBgm());
  else void syncBgm();
}

// pan: -1 で左、1 で右
export function play(name: Sfx, volume = 0.6, rate = 1, pan = 0): void {
  if (!ctx || muted || quiet) return;
  const buf = buffers.get(name);
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  let node: AudioNode = src.connect(gain);
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    node = node.connect(p);
  }
  node.connect(sfxBus);
  src.start();
}

export function setMuted(m: boolean): void {
  muted = m;
}

export function setQuiet(q: boolean): void {
  quiet = q;
}

// ---- BGM ----
export function setBgmOn(on: boolean): void {
  bgmOn = on;
  syncBgm();
}

export function playBgm(name: Bgm | null): void {
  wanted = name;
  syncBgm();
}

// 曲を切りかえるときは、前の曲を小さくしながら次の曲を大きくする
async function syncBgm(): Promise<void> {
  if (!ctx || ctx.state !== 'running') return;
  const target = bgmOn ? wanted : null;
  if (current?.name === target) return;
  const now = ctx.currentTime;
  if (current) {
    const old = current;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + 0.6);
    old.src.stop(now + 0.65);
    current = null;
  }
  if (!target) return;
  const buf = await loadBgm(target);
  // 読みこんでいるあいだに、流したい曲が変わっていたらやめる
  if (!buf || !ctx || (bgmOn ? wanted : null) !== target || current) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = ctx.createGain();
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(1, t + 0.8);
  src.connect(gain).connect(bgmBus);
  src.start();
  current = { name: target, src, gain };
}

// アプリを離れたら音を止める
export function suspendAudio(s: boolean): void {
  if (!ctx) return;
  if (s) void ctx.suspend();
  else void ctx.resume().then(() => syncBgm());
}
