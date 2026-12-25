import { settings } from './save';
import { bytes } from './files';

/** WebAudio sound: decoded SFX buffers with voice limiting + crossfading music. */
const BASE = 'assets/audio/';
export const SFX_NAMES = ['alarm', 'back', 'bell', 'blade1', 'blade2', 'blade3', 'boom', 'bossdie', 'bubble1', 'bubble2', 'bubble3', 'chest', 'click', 'coin1', 'coin2', 'coinbit', 'draw1', 'draw2', 'evolve', 'fire1', 'fire2', 'fire3', 'gameover', 'gem1', 'gem2', 'gem3', 'gem4', 'glass1', 'glass2', 'glass3', 'gong', 'heal', 'hit1', 'hit2', 'hit3', 'hover', 'hurt', 'knife1', 'knife2', 'levelup', 'magic1', 'magic2', 'magic3', 'magic4', 'magic5', 'page1', 'page2', 'page3', 'pop1', 'pop2', 'roar1', 'roar2', 'roar3', 'rock1', 'rock2', 'select', 'spell1', 'spell2', 'splash1', 'splash2', 'splash3', 'spring', 'squish1', 'squish2', 'squish3', 'squish4', 'stomp', 'thunder', 'tink1', 'tink2', 'toggle', 'whoosh1', 'whoosh2', 'whoosh3'] as const;
export type Sfx = (typeof SFX_NAMES)[number];

let ctx: AudioContext | null = null;
let sfxGain: GainNode, musGain: GainNode, comp: DynamicsCompressorNode;
const bufs = new Map<string, AudioBuffer>();
const lastPlay = new Map<string, number>();
const active = new Map<string, number>();

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
  comp.connect(ctx.destination);
  sfxGain = ctx.createGain(); sfxGain.connect(comp);
  musGain = ctx.createGain(); musGain.connect(ctx.destination);
  applyVolumes();
  return ctx;
}
export function applyVolumes() {
  if (!ctx) return;
  sfxGain.gain.value = settings.sfx * 0.9;
  musGain.gain.value = settings.bgm * 0.6;
}
/** Must be called from a user gesture (browser autoplay rules). */
export function unlock() { const c = ensure(); if (c.state === 'suspended') c.resume(); }

async function fetchBuf(name: string): Promise<AudioBuffer | null> {
  const c = ensure();
  try { return await c.decodeAudioData(await bytes(BASE + name + '.mp3')); } catch { return null; }
}
export async function loadSfx(onProgress?: (k: number) => void) {
  let n = 0;
  await Promise.all(SFX_NAMES.map(async (s) => { const b = await fetchBuf(s); if (b) bufs.set(s, b); onProgress?.(++n / SFX_NAMES.length); }));
}

/** How loud the fight is: it goes on behind an open menu, but softly. */
export const field = { vol: 1 };
/** Play a sound. Same-name sounds are throttled and voice-limited so hordes don't clip. */
export function sfx(name: Sfx | Sfx[], o: { vol?: number; rate?: number; jitter?: number; gap?: number; max?: number; pan?: number } = {}) {
  if (!ctx || ctx.state !== 'running') return;
  const n = Array.isArray(name) ? name[(Math.random() * name.length) | 0] : name;
  const b = bufs.get(n); if (!b) return;
  const key = Array.isArray(name) ? name[0] : name;
  const now = ctx.currentTime;
  if (now - (lastPlay.get(key) ?? -9) < (o.gap ?? 0.04)) return;
  if ((active.get(key) ?? 0) >= (o.max ?? 4)) return;
  lastPlay.set(key, now); active.set(key, (active.get(key) ?? 0) + 1);
  const src = ctx.createBufferSource(); src.buffer = b;
  src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (o.jitter ?? 0.06));
  const g = ctx.createGain(); g.gain.value = (o.vol ?? 1) * field.vol;
  let last: AudioNode = g;
  if (o.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); last = p; }
  src.connect(g); last.connect(sfxGain);
  src.onended = () => active.set(key, Math.max(0, (active.get(key) ?? 1) - 1));
  src.start();
}

// ---------- music ----------
let musEl: HTMLAudioElement | null = null; let musNode: MediaElementAudioSourceNode | null = null; let musTrack = '';
const musFade: GainNode[] = [];
/** Music streams for minutes: it waits until the first things to load are through. */
let hold = true, wanted = '';
export function allowMusic() { hold = false; if (wanted) music(wanted); }
export function music(track: string, fade = 1.2) {
  wanted = track; if (hold || silent) return;
  const c = ensure(); if (track === musTrack) return; musTrack = track;
  // fade out old
  if (musEl && musNode) {
    const oldEl = musEl; const g = musFade[musFade.length - 1];
    if (g) { g.gain.setTargetAtTime(0, c.currentTime, fade / 4); }
    setTimeout(() => { oldEl.pause(); oldEl.src = ''; }, fade * 1000 + 200);
  }
  if (!track) { musEl = null; musNode = null; return; }
  const el = new Audio(BASE + track + '.mp3'); el.loop = true; el.crossOrigin = 'anonymous';
  const node = c.createMediaElementSource(el); const g = c.createGain(); g.gain.value = 0; node.connect(g); g.connect(musGain);
  g.gain.setTargetAtTime(1, c.currentTime + 0.05, fade / 4);
  musFade.push(g); if (musFade.length > 4) musFade.shift();
  el.play().catch(() => { /* retried on next unlock */ });
  musEl = el; musNode = node;
}
let silent = false;
/** No sound at all, and no work for it, while the power-saving screen is on. */
export function quiet(on: boolean) { silent = on; if (!ctx) return; if (on) { musEl?.pause(); void ctx.suspend(); } else { void ctx.resume(); if (wanted) music(wanted); resumeMusic(); } }
export function musicDuck(v: number) { if (!ctx) return; musGain.gain.setTargetAtTime(settings.bgm * 0.6 * v, ctx.currentTime, 0.15); }
export function resumeMusic() { if (musEl && musEl.paused) musEl.play().catch(() => {}); }
