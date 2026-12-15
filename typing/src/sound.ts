// 効果音はその場で合成する(音声ファイルなし)
let ctx: AudioContext | null = null;
let enabled = localStorage.getItem('uchikomi.sound') !== 'off';

export const sound = {
  get on() {
    return enabled;
  },
  toggle() {
    enabled = !enabled;
    localStorage.setItem('uchikomi.sound', enabled ? 'on' : 'off');
    return enabled;
  },
  key(combo: number) {
    tone(900 + Math.min(combo, 40) * 12, 0.035, 'triangle', 0.08);
  },
  word(combo: number) {
    const base = 660 + Math.min(combo, 30) * 10;
    tone(base, 0.09, 'sine', 0.12);
    tone(base * 1.5, 0.14, 'sine', 0.1, 0.07);
  },
  miss() {
    tone(160, 0.12, 'square', 0.06);
  },
  count() {
    tone(520, 0.12, 'sine', 0.12);
  },
  go() {
    tone(1040, 0.25, 'sine', 0.14);
  },
  finish() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.12, i * 0.1));
  },
};

function tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  if (!enabled) return;
  ctx ??= new AudioContext();
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}
