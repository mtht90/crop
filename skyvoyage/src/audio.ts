// 音:風の音と、その場で作る音楽(弦のような和音・ハープのような分散和音・旋律)。
// 録音した音は使わず、Web Audio の発振器と雑音だけで鳴らす。

type Mood = { root: number; scale: number[]; prog: number[][]; bpm: number; bright: number };

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MOODS: Record<string, Mood> = {
  // 和音は音階の度数(0 = 主音)で、[根音, 3 度, 5 度, 足す音]
  opening: { root: 62, scale: MAJOR, prog: [[0, 2, 4, 7], [4, 6, 8, 11], [5, 7, 9, 12], [3, 5, 7, 9]], bpm: 66, bright: 0.8 },
  journey: { root: 67, scale: MAJOR, prog: [[0, 2, 4, 9], [3, 5, 7, 9], [5, 7, 9, 11], [4, 6, 8, 11]], bpm: 72, bright: 1.0 },
  desert: { root: 62, scale: [0, 1, 4, 5, 7, 8, 10], prog: [[0, 2, 4, 7], [1, 3, 5, 8], [6, 1, 3, 8], [0, 2, 4, 6]], bpm: 64, bright: 0.7 },
  sunset: { root: 63, scale: [0, 2, 4, 6, 7, 9, 11], prog: [[0, 2, 4, 6], [1, 3, 5, 8], [5, 7, 9, 11], [3, 5, 7, 9]], bpm: 62, bright: 0.75 },
  finale: { root: 62, scale: MAJOR, prog: [[0, 2, 4, 7], [5, 7, 9, 12], [3, 5, 7, 10], [4, 6, 8, 11]], bpm: 70, bright: 1.0 },
};

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class Sound {
  ctx: AudioContext | null = null;
  master!: GainNode;
  music!: GainNode;
  rev!: ConvolverNode;
  windGain!: GainNode;
  windFilt!: BiquadFilterNode;
  mood: Mood = MOODS.opening;
  nextBeat = 0;
  beat = 0;
  timer = 0;
  muted = false;
  melodyNote = 4;

  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    // 残響
    this.rev = ctx.createConvolver();
    this.rev.buffer = this.impulse(4.2);
    const revGain = ctx.createGain();
    revGain.gain.value = 0.55;
    this.rev.connect(revGain).connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = 0.32;
    this.music.connect(this.master);
    this.music.connect(this.rev);
    // 風
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuf(4);
    noise.loop = true;
    this.windFilt = ctx.createBiquadFilter();
    this.windFilt.type = 'bandpass';
    this.windFilt.frequency.value = 500;
    this.windFilt.Q.value = 0.6;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(this.windFilt).connect(lp).connect(this.windGain).connect(this.master);
    noise.start();
    this.nextBeat = ctx.currentTime + 0.3;
    this.timer = window.setInterval(() => this.schedule(), 80);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.2);
  }

  setMood(name: string) {
    this.mood = MOODS[name] ?? MOODS.journey;
    this.beat = 0;
  }

  /** 速さ(m/s)と高さで風の音を変える */
  wind(speed: number, gust: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.min(1, speed / 90);
    this.windGain.gain.setTargetAtTime(0.05 + v * 0.22 + gust * 0.1, t, 0.3);
    this.windFilt.frequency.setTargetAtTime(300 + v * 900 + gust * 400, t, 0.3);
  }

  fadeMusic(to: number, sec: number) {
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(to * 0.32, this.ctx.currentTime, sec / 3);
  }

  shutter() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf(0.08);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07);
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  // ---------------------------------------------------------------- 音楽

  private schedule() {
    const ctx = this.ctx!;
    const spb = 60 / this.mood.bpm / 2; // 8 分音符
    while (this.nextBeat < ctx.currentTime + 0.4) {
      this.playBeat(this.nextBeat, this.beat, spb);
      this.nextBeat += spb;
      this.beat++;
    }
  }

  private degree(d: number, oct = 0) {
    const s = this.mood.scale;
    const o = Math.floor(d / s.length);
    const i = ((d % s.length) + s.length) % s.length;
    return this.mood.root + s[i] + 12 * (o + oct);
  }

  private playBeat(t: number, b: number, spb: number) {
    const m = this.mood;
    const bar = Math.floor(b / 16);
    const chord = m.prog[bar % m.prog.length];
    const inBar = b % 16;
    if (inBar === 0) {
      // 和音(弦):1 小節ぶん伸ばす
      for (const d of chord.slice(0, 3)) this.pad(t, spb * 16.5, mtof(this.degree(d, -1)), 0.05);
      this.pad(t, spb * 16.5, mtof(this.degree(chord[3], 0)), 0.03);
      this.bass(t, spb * 16, mtof(this.degree(chord[0], -2)));
    }
    // ハープのような分散和音
    const arp = [0, 1, 2, 3, 2, 1, 3, 2];
    if (bar > 0 || inBar >= 8) {
      const d = chord[arp[inBar % 8]] + (inBar >= 8 ? 7 : 0);
      this.pluck(t, mtof(this.degree(d, 0)), 0.06 * m.bright);
    }
    // 旋律:2 拍ごとに音を選ぶ(和音の音に寄りやすい、ゆるやかな上下)
    if (bar >= 2 && inBar % 4 === 0 && Math.random() < 0.75) {
      const target = chord[Math.floor(Math.random() * 3)] + 7;
      const step = Math.sign(target - this.melodyNote) * (Math.random() < 0.6 ? 1 : 2);
      this.melodyNote = Math.max(4, Math.min(14, this.melodyNote + (Math.random() < 0.3 ? -step : step)));
      const len = spb * (inBar === 12 ? 4 : Math.random() < 0.5 ? 4 : 2);
      this.lead(t, len, mtof(this.degree(this.melodyNote, 0)), 0.05 * m.bright);
    }
  }

  private pad(t: number, dur: number, f: number, vol: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 1.6);
    g.gain.setValueAtTime(vol, t + dur - 1.2);
    g.gain.linearRampToValueAtTime(0, t + dur + 1.5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900 + 700 * this.mood.bright;
    lp.Q.value = 0.5;
    lp.connect(g).connect(this.music);
    for (const det of [-7, 0, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      const v = ctx.createOscillator();
      v.frequency.value = 4.5 + Math.random();
      const vg = ctx.createGain();
      vg.gain.value = 3;
      v.connect(vg).connect(o.detune);
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 1.6);
      v.start(t);
      v.stop(t + dur + 1.6);
    }
  }

  private bass(t: number, dur: number, f: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.8);
    g.gain.linearRampToValueAtTime(0, t + dur + 1);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + dur + 1.1);
  }

  private pluck(t: number, f: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 1.4);
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    o.connect(g).connect(this.music);
    o2.connect(g2).connect(g);
    o.start(t);
    o2.start(t);
    o.stop(t + 1.5);
    o2.stop(t + 1.5);
  }

  private lead(t: number, dur: number, f: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const v = ctx.createOscillator();
    v.frequency.value = 5;
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(8, t + dur * 0.6);
    v.connect(vg).connect(o.detune);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(600, t);
    lp.frequency.linearRampToValueAtTime(1800 * this.mood.bright + 400, t + 0.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.25);
    g.gain.setValueAtTime(vol, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
    o.connect(lp).connect(g).connect(this.music);
    o.start(t);
    v.start(t);
    o.stop(t + dur + 0.7);
    v.stop(t + dur + 0.7);
  }

  private noiseBuf(sec: number) {
    const ctx = this.ctx!;
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      // 少し低めに寄せた雑音
      last = last * 0.6 + (Math.random() * 2 - 1) * 0.4;
      d[i] = last * 2;
    }
    return b;
  }

  private impulse(sec: number) {
    const ctx = this.ctx!;
    const n = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2);
    }
    return b;
  }
}
