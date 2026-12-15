// 効果音(すべてその場で合成する。音声ファイルは使わない)
let ctx: AudioContext | null = null;
let windGain: GainNode | null = null;
let windFilter: BiquadFilterNode | null = null;
let master: GainNode | null = null;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  // 風の音: ノイズをフィルタに通す
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
    d[i] = last * 6;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  windFilter = ctx.createBiquadFilter();
  windFilter.type = 'lowpass';
  windFilter.frequency.value = 400;
  windGain = ctx.createGain();
  windGain.gain.value = 0;
  src.connect(windFilter).connect(windGain).connect(master);
  src.start();
}

/** speed: m/s */
export function setWind(speed: number) {
  if (!ctx || !windGain || !windFilter) return;
  const t = ctx.currentTime;
  const v = Math.min(1, speed / 75);
  windGain.gain.setTargetAtTime(v * v * 0.9, t, 0.1);
  windFilter.frequency.setTargetAtTime(250 + v * 1600, t, 0.1);
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slide = 0) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noiseBurst(dur: number, vol: number, freq: number) {
  if (!ctx || !master) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(master);
  s.start(t);
}

export const sfx = {
  ring(combo: number) {
    const base = 660 * Math.pow(2, Math.min(combo, 8) / 12);
    tone(base, 0.18, 'triangle', 0.25);
    tone(base * 1.5, 0.25, 'triangle', 0.2, 0.07);
  },
  gold() {
    [0, 4, 7, 12].forEach((s, i) => tone(880 * Math.pow(2, s / 12), 0.3, 'triangle', 0.22, i * 0.06));
  },
  miss() {
    tone(220, 0.25, 'sawtooth', 0.08, 0, 0.6);
  },
  open() {
    noiseBurst(0.9, 0.9, 500);
    tone(90, 0.4, 'sine', 0.4, 0.05, 0.6);
  },
  land(hard: boolean) {
    noiseBurst(0.3, hard ? 1.2 : 0.5, 200);
    tone(hard ? 70 : 110, 0.3, 'sine', 0.4, 0, 0.5);
  },
  splash() {
    noiseBurst(1.0, 1.2, 1200);
  },
  jump() {
    tone(520, 0.12, 'square', 0.08, 0, 1.6);
  },
  warn() {
    tone(1200, 0.08, 'square', 0.08);
  },
  fanfare() {
    [0, 4, 7, 12, 7, 12].forEach((s, i) => tone(523 * Math.pow(2, s / 12), 0.35, 'triangle', 0.2, i * 0.11));
  },
};
