const urls = import.meta.glob('./assets/sfx/*.mp3', { query: '?inline', import: 'default', eager: true }) as Record<string, string>;
let ctx: AudioContext | null = null, out: GainNode;
const buf: Record<string, AudioBuffer> = {}, last: Record<string, number> = {};
export let muted = false;
export function setMuted(m: boolean) { muted = m; if (ctx) out.gain.value = m ? 0 : 0.6; }
// クリックの中から呼ぶこと
export async function startAudio() {
  if (ctx) { void ctx.resume(); return; }
  try { ctx = new AudioContext(); } catch { return; }
  out = ctx.createGain(); out.gain.value = muted ? 0 : 0.6;
  const comp = ctx.createDynamicsCompressor(); out.connect(comp).connect(ctx.destination);
  void ctx.resume();
  for (const [p, u] of Object.entries(urls)) {
    const bin = Uint8Array.from(atob(u.slice(u.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    ctx.decodeAudioData(bin.buffer).then((b) => { buf[p.split('/').pop()!.replace('.mp3', '')] = b; }, () => {});
  }
}
export function play(name: string, vol = 1, rate = 1, gap = 0.03) {
  if (!ctx || muted || !buf[name] || ctx.currentTime - (last[name] ?? -9) < gap) return;
  last[name] = ctx.currentTime;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = buf[name]; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(out); s.start();
}
export const pickOne = (...n: string[]) => n[Math.floor(Math.random() * n.length)];
