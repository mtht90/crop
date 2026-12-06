// 効果音はすべて WebAudio で合成(音声ファイルなし)
export class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  init(): void {
    try {
      if (!this.ctx) {
        const ctx = new AudioContext();
        const out = ctx.createGain();
        out.gain.value = 0.6;
        out.connect(ctx.destination);
        const buf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.ctx = ctx; this.out = out; this.noiseBuf = buf;
      }
      void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  private tone(f: number, dur: number, type: OscillatorType, vol: number, f2?: number, at = 0): void {
    const c = this.ctx, out = this.out;
    if (!c || !out) return;
    const t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, q = 1): void {
    const c = this.ctx, out = this.out;
    if (!c || !out || !this.noiseBuf) return;
    const t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t); s.stop(t + dur + 0.02);
  }

  bounce(speed: number): void { this.tone(220 + Math.min(speed, 60) * 14, 0.05, 'triangle', Math.min(0.22, 0.03 + speed / 250)); }
  hit(perfect: boolean): void {
    this.noise(0.06, 0.7, 3000);
    this.tone(perfect ? 1200 : 520, 0.1, 'square', 0.12, perfect ? 1800 : 260);
  }
  swoosh(): void { this.noise(0.14, 0.18, 900, 0.7); }
  dash(): void { this.noise(0.2, 0.22, 500, 0.6); }
  dead(): void { this.tone(300, 0.25, 'sine', 0.12, 150); }
  score(good: boolean): void {
    if (good) { this.tone(660, 0.12, 'sine', 0.25); this.tone(990, 0.22, 'sine', 0.25, undefined, 0.1); }
    else { this.tone(330, 0.15, 'sawtooth', 0.12); this.tone(165, 0.3, 'sawtooth', 0.12, undefined, 0.12); }
  }
}
