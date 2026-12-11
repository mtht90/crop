// 効果音(Kenney の素材を MP3 にしたもの)。最初のタップで音を鳴らせるようにする
const NAMES = ['correct', 'wrong', 'trash', 'swipe', 'combo', 'leave', 'click', 'gold', 'start', 'gameover', 'levelup'] as const;
export type Sfx = (typeof NAMES)[number];

let ctx: AudioContext | null = null;
const buffers = new Map<Sfx, AudioBuffer>();
let muted = false;
let quiet = false; // タイトルなどで CPU が遊んでいるあいだは鳴らさない

export async function loadAudio(base: string): Promise<void> {
  ctx = new AudioContext();
  await Promise.all(
    NAMES.map(async (n) => {
      try {
        const res = await fetch(`${base}audio/${n}.mp3`);
        const data = await res.arrayBuffer();
        buffers.set(n, await ctx!.decodeAudioData(data));
      } catch {
        // 音が読めなくてもゲームは続ける
      }
    }),
  );
}

export function unlockAudio(): void {
  if (ctx && ctx.state !== 'running') void ctx.resume();
}

export function play(name: Sfx, volume = 0.6, rate = 1): void {
  if (!ctx || muted || quiet) return;
  const buf = buffers.get(name);
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  src.connect(gain).connect(ctx.destination);
  src.start();
}

export function setMuted(m: boolean): void {
  muted = m;
}

export function setQuiet(q: boolean): void {
  quiet = q;
}
