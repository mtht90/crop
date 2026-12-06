// 効果音と BGM。効果音は Web Audio、BGM は <audio> でループ再生しフェードで切り替える。
import cards from "./cards.json";
import { asset } from "./assets.ts";

const manifest = { sfx: cards.sfx as string[] };

let ctx: AudioContext | null = null;
let sfxGain: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
let music: HTMLAudioElement | null = null;
let musicName = "";
const prefs = loadPrefs();

function loadPrefs(): { music: boolean; sfx: boolean } {
  try {
    return { music: true, sfx: true, ...JSON.parse(localStorage.getItem("senki-audio") || "{}") };
  } catch {
    return { music: true, sfx: true };
  }
}
function savePrefs() {
  try {
    localStorage.setItem("senki-audio", JSON.stringify(prefs));
  } catch {
    /* 保存できなくても続行 */
  }
}

export const audioPrefs = prefs;

/** 最初のクリックで呼ぶ(ブラウザの自動再生制限のため)。 */
export async function unlockAudio() {
  if (ctx) {
    if (ctx.state === "suspended") await ctx.resume();
    return;
  }
  ctx = new AudioContext();
  sfxGain = ctx.createGain();
  sfxGain.gain.value = 0.7;
  sfxGain.connect(ctx.destination);
  await Promise.all(
    manifest.sfx.map(async (n) => {
      try {
        const res = await fetch(asset(`assets/sfx/${n}.mp3`));
        buffers.set(n, await ctx!.decodeAudioData(await res.arrayBuffer()));
      } catch {
        /* 音が読めなくてもゲームは続ける */
      }
    }),
  );
}

export function sfx(name: string, vol = 1, rate = 1) {
  if (!ctx || !sfxGain || !prefs.sfx) return;
  const b = buffers.get(name);
  if (!b) return;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(g).connect(sfxGain);
  src.start();
}

/** 木の駒を置くような短い音や UI のクリック音を合成する。 */
export function tick(kind: "click" | "place" | "hover" | "deny" = "click") {
  if (!ctx || !sfxGain || !prefs.sfx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const f = { click: 880, place: 220, hover: 1400, deny: 160 }[kind];
  o.type = kind === "deny" ? "square" : "triangle";
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * (kind === "place" ? 0.5 : 0.7), t + 0.08);
  const v = { click: 0.12, place: 0.35, hover: 0.04, deny: 0.08 }[kind];
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === "place" ? 0.16 : 0.09));
  o.connect(g).connect(sfxGain);
  o.start(t);
  o.stop(t + 0.2);
  if (kind === "place") {
    // ノイズで「コトッ」という質感を足す
    const n = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
    n.buffer = buf;
    const ng = ctx.createGain();
    ng.gain.value = 0.25;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1800;
    n.connect(bp).connect(ng).connect(sfxGain);
    n.start(t);
  }
}

export function playMusic(name: string, loop = true) {
  if (musicName === name && music && !music.paused) return;
  musicName = name;
  const old = music;
  if (old) fade(old, 0, 700).then(() => old.pause());
  if (!prefs.music) {
    music = null;
    return;
  }
  const a = new Audio(`assets/music/${name}.mp3`);
  a.loop = loop;
  a.volume = 0;
  music = a;
  a.play().then(() => fade(a, 0.38, 1200)).catch(() => {});
}

function fade(a: HTMLAudioElement, to: number, ms: number) {
  return new Promise<void>((res) => {
    const from = a.volume;
    const t0 = performance.now();
    const stepF = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      a.volume = from + (to - from) * k;
      if (k < 1) requestAnimationFrame(stepF);
      else res();
    };
    stepF();
  });
}

export function setMusic(on: boolean) {
  prefs.music = on;
  savePrefs();
  if (!on && music) {
    const m = music;
    fade(m, 0, 400).then(() => m.pause());
    music = null;
  } else if (on && musicName) {
    const n = musicName;
    musicName = "";
    playMusic(n);
  }
}

export function setSfx(on: boolean) {
  prefs.sfx = on;
  savePrefs();
}

// ───────── 宝箱の演出用に合成する音 ─────────
function noiseBuf(sec: number) {
  const buf = ctx!.createBuffer(1, Math.floor(ctx!.sampleRate * sec), ctx!.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** 鈴の和音。level(0〜3)が高いほど音が多く高い。 */
export function chime(level: number, vol = 0.18) {
  if (!ctx || !sfxGain || !prefs.sfx) return;
  const t0 = ctx.currentTime;
  const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093];
  const n = 2 + level;
  for (let i = 0; i < n; i++) {
    const f = scale[Math.min(scale.length - 1, i + level)];
    const t = t0 + i * 0.065;
    for (const [mul, v] of [[1, 1], [2.01, 0.25], [3.02, 0.08]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f * mul;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * v, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(sfxGain);
      o.start(t);
      o.stop(t + 1);
    }
  }
}

/** 風を切る音(カードが飛ぶ)。 */
export function whoosh(vol = 0.22, up = true) {
  if (!ctx || !sfxGain || !prefs.sfx) return;
  const t = ctx.currentTime;
  const n = ctx.createBufferSource();
  n.buffer = noiseBuf(0.4);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(up ? 500 : 2200, t);
  bp.frequency.exponentialRampToValueAtTime(up ? 2600 : 500, t + 0.3);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
  n.connect(bp).connect(g).connect(sfxGain);
  n.start(t);
}

/** 溜めの音(だんだん高くなる)。 */
export function riser(sec = 0.9, vol = 0.16) {
  if (!ctx || !sfxGain || !prefs.sfx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(880, t + sec);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(400, t);
  lp.frequency.exponentialRampToValueAtTime(5000, t + sec);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + sec * 0.9);
  g.gain.exponentialRampToValueAtTime(0.0001, t + sec + 0.05);
  o.connect(lp).connect(g).connect(sfxGain);
  o.start(t);
  o.stop(t + sec + 0.1);
  const n = ctx.createBufferSource();
  n.buffer = noiseBuf(sec);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.setValueAtTime(800, t);
  hp.frequency.exponentialRampToValueAtTime(6000, t + sec);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(vol * 0.8, t + sec);
  n.connect(hp).connect(ng).connect(sfxGain);
  n.start(t);
}

/** 低い衝撃音(箱が着地する・弾ける)。 */
export function boom(vol = 0.5, f = 90) {
  if (!ctx || !sfxGain || !prefs.sfx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(f * 1.6, t);
  o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.35);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  o.connect(g).connect(sfxGain);
  o.start(t);
  o.stop(t + 0.5);
  const n = ctx.createBufferSource();
  n.buffer = noiseBuf(0.25);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 700;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(vol * 0.7, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  n.connect(lp).connect(ng).connect(sfxGain);
  n.start(t);
}
