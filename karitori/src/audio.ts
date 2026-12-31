// 効果音は WebAudio、曲は <audio> で鳴らす
const SFX = ['cut', 'coin', 'pop', 'poof', 'click', 'hover', 'buy', 'error', 'fanfare', 'wind', 'rooster', 'door', 'vac', 'shut', 'open'] as const;
export type Sfx = (typeof SFX)[number];
const GAP: Partial<Record<Sfx, number>> = { cut: 0.07, coin: 0.05, pop: 0.05, poof: 0.1, hover: 0.04 };

export class Sound {
  se = 0.7; bgm = 0.5;
  private ctx: AudioContext | null = null; private out!: GainNode;
  private buf = new Map<Sfx, AudioBuffer>(); private last = new Map<Sfx, number>();
  private songs = new Map<string, HTMLAudioElement>(); private now = ''; private paused = false;

  /** 最初の操作のときに呼ぶ(ブラウザの決まりで、それまでは鳴らせない) */
  async unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    this.ctx = new AudioContext(); this.out = this.ctx.createGain(); this.out.gain.value = this.se;
    const lim = this.ctx.createDynamicsCompressor(); this.out.connect(lim).connect(this.ctx.destination);
    if (this.now) this.play(this.now, true);
    await Promise.all(SFX.map(async (n) => { try { this.buf.set(n, await this.ctx!.decodeAudioData(await (await fetch(`./audio/${n}.mp3`)).arrayBuffer())); } catch { /* 鳴らせない音は飛ばす */ } }));
  }
  sfx(n: Sfx, vol = 1, rate = 1) {
    const c = this.ctx, b = this.buf.get(n);
    if (!c || !b || this.se <= 0 || c.state !== 'running') return;
    if (c.currentTime - (this.last.get(n) ?? -9) < (GAP[n] ?? 0)) return;
    this.last.set(n, c.currentTime);
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(this.out); s.start();
  }
  private hum: { s: AudioBufferSourceNode; g: GainNode } | null = null;
  /** 掃除機の、押しているあいだ鳴りつづける音 */
  vacuum(on: boolean, rate = 1) {
    const c = this.ctx, b = this.buf.get('vac'); if (!c || !b) return;
    if (on && !this.hum) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; s.playbackRate.value = 0.7; s.playbackRate.linearRampToValueAtTime(1.1, c.currentTime + 0.35); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.35, c.currentTime + 0.15); s.connect(g).connect(this.out); s.start(); this.hum = { s, g }; }
    else if (on && this.hum) this.hum.s.playbackRate.setTargetAtTime(rate, c.currentTime + 0.35, 0.1);
    else if (!on && this.hum) { const { s, g } = this.hum; this.hum = null; g.gain.setTargetAtTime(0, c.currentTime, 0.08); s.playbackRate.setTargetAtTime(0.5, c.currentTime, 0.15); s.stop(c.currentTime + 0.5); }
  }
  play(name: string, force = false) {
    if (this.now === name && !force) return;
    this.now = name; if (!this.ctx) return;
    if (!this.songs.has(name)) { const a = new Audio(`./audio/bgm_${name}.mp3`); a.loop = true; a.volume = 0; this.songs.set(name, a); }
    void this.songs.get(name)!.play().catch(() => {});
  }
  update(dt: number) {
    for (const [n, a] of this.songs) {
      const to = n === this.now && !this.paused ? this.bgm * 0.8 : 0, d = to - a.volume;
      a.volume = Math.max(0, Math.min(1, Math.abs(d) < 0.01 ? to : a.volume + d * Math.min(1, dt * 3)));
      if (a.volume === 0 && !a.paused) a.pause(); else if (to > 0 && a.paused && this.ctx) void a.play().catch(() => {});
    }
  }
  hold(v: boolean) { this.paused = v; if (this.ctx) void (v ? this.ctx.suspend() : this.ctx.resume()); if (v) for (const a of this.songs.values()) a.pause(); }
  setVol(se: number, bgm: number) { this.se = se; this.bgm = bgm; if (this.out) this.out.gain.value = se; }
}
