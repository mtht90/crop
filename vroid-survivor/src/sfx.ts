// 効果音はファイルを使わず、その場で合成する(差し替えやすいよう名前で呼ぶ)
export type SfxName = 'shoot' | 'wave' | 'thunder' | 'pickup' | 'levelup' | 'hurt' | 'special' | 'boss' | 'select' | 'win' | 'lose';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private last = new Map<SfxName, number>();
  muted = localStorage.getItem('vs-muted') === '1';

  private ensure(): AudioContext | null {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.35;
        this.master.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    localStorage.setItem('vs-muted', this.muted ? '1' : '0');
    return this.muted;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const gn = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(gn).connect(this.master!);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number): void {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const gn = ctx.createGain();
    gn.gain.value = vol;
    src.connect(f).connect(gn).connect(this.master!);
    src.start();
  }

  play(name: SfxName): void {
    if (this.muted) return;
    const now = performance.now();
    const minGap: Partial<Record<SfxName, number>> = { shoot: 90, pickup: 40, thunder: 120, wave: 120, hurt: 150 };
    if (now - (this.last.get(name) ?? 0) < (minGap[name] ?? 0)) return;
    this.last.set(name, now);
    if (!this.ensure()) return;
    switch (name) {
      case 'shoot': this.tone(880, 0.08, 'triangle', 0.08, 1400); break;
      case 'wave': this.tone(220, 0.35, 'sine', 0.25, 90); this.noise(0.25, 0.15, 900); break;
      case 'thunder': this.noise(0.35, 0.35, 2400); this.tone(140, 0.25, 'sawtooth', 0.08, 60); break;
      case 'pickup': this.tone(1320 + Math.random() * 300, 0.06, 'sine', 0.08); break;
      case 'levelup': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.18, undefined, i * 0.07)); break;
      case 'hurt': this.tone(200, 0.18, 'square', 0.12, 90); break;
      case 'special': this.noise(0.8, 0.3, 1800); [392, 523, 784].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.08, f * 2, i * 0.05)); break;
      case 'boss': [110, 104, 98].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.15, undefined, i * 0.4)); break;
      case 'select': this.tone(660, 0.08, 'sine', 0.15, 990); break;
      case 'win': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.18, undefined, i * 0.12)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, undefined, i * 0.25)); break;
    }
  }
}
