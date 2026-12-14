// 効果音(ファイルを使わず、その場で音を作る)
let ctx: AudioContext | null = null;
let muted = localStorage.getItem('onibarai-mute') === '1';

function ac() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, slide = 0, delay = 0) {
  if (muted) return;
  const a = ac();
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur);
}

function noise(dur: number, vol = 0.15, freq = 1200, delay = 0) {
  if (muted) return;
  const a = ac();
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = a.createBufferSource();
  s.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = a.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(a.destination);
  s.start(t);
}

export const sfx = {
  get muted() { return muted; },
  toggle() { muted = !muted; localStorage.setItem('onibarai-mute', muted ? '1' : '0'); },
  click: () => tone(660, 0.06, 'triangle', 0.06),
  card: () => { tone(520, 0.08, 'triangle', 0.08); tone(780, 0.1, 'triangle', 0.08, 0, 0.06); },
  hit: () => { noise(0.12, 0.25, 1800); tone(180, 0.12, 'square', 0.05, -100); },
  skill: () => tone(440, 0.15, 'sine', 0.1, 200),
  power: () => { tone(330, 0.25, 'sine', 0.1, 330); tone(495, 0.3, 'sine', 0.06, 495, 0.05); },
  block: () => noise(0.1, 0.2, 600),
  hurt: () => { noise(0.18, 0.3, 500); tone(140, 0.2, 'sawtooth', 0.06, -60); },
  heal: () => { tone(523, 0.15, 'sine', 0.08); tone(659, 0.15, 'sine', 0.08, 0, 0.1); tone(784, 0.25, 'sine', 0.08, 0, 0.2); },
  coin: () => { tone(988, 0.07, 'square', 0.04); tone(1319, 0.15, 'square', 0.04, 0, 0.07); },
  start: () => { tone(220, 0.3, 'sawtooth', 0.04, -80); noise(0.3, 0.1, 300); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.08, 0, i * 0.1)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'sine', 0.08, 0, i * 0.18)),
};
