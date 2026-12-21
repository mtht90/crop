// 効果音(Kenney Casino Audio, CC0)と BGM(Kevin MacLeod "Bossa Antigua", CC-BY 4.0)

const SFX = {
  shuffle: ['card-shuffle'],
  deal: ['card-slide-1', 'card-slide-5'],
  place: ['card-place-1', 'card-place-3'],
  fan: ['card-fan-1'],
  shove: ['card-shove-2'],
  open: ['cards-pack-open-1'],
  chip: ['chip-lay-1', 'chips-stack-3', 'chips-collide-2', 'chips-handle-4'],
} as const;
export type Sfx = keyof typeof SFX;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
let bgm: HTMLAudioElement | null = null;
let muted = false;
try {
  muted = localStorage.getItem('cards-muted') === '1';
} catch {
  /* 保存できない環境 */
}

export function isMuted() {
  return muted;
}

/** クリックの中で呼ぶ(ブラウザは操作なしに音を出せない) */
export async function unlockAudio() {
  if (ctx) return;
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    await ctx.resume();
  } catch {
    ctx = null;
    return;
  }
  const names = [...new Set(Object.values(SFX).flat())];
  await Promise.all(
    names.map(async (n) => {
      try {
        const r = await fetch(`assets/audio/${n}.mp3`);
        buffers.set(n, await ctx!.decodeAudioData(await r.arrayBuffer()));
      } catch {
        /* 音が無くても遊べる */
      }
    }),
  );
  bgm = new Audio('assets/audio/bgm_bossa_antigua.mp3');
  bgm.loop = true;
  bgm.volume = 0.32;
  if (!muted) bgm.play().catch(() => {});
}

export function play(k: Sfx, vol = 0.8) {
  if (!ctx || !master || muted) return;
  const list = SFX[k];
  const b = buffers.get(list[Math.floor(Math.random() * list.length)]);
  if (!b) return;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = 0.95 + Math.random() * 0.1;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(g).connect(master);
  src.start();
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('cards-muted', m ? '1' : '0');
  } catch {
    /* 保存できない環境 */
  }
  if (master) master.gain.value = m ? 0 : 0.9;
  if (bgm) {
    if (m) bgm.pause();
    else bgm.play().catch(() => {});
  }
}
