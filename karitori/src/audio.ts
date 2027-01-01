// 効果音は WebAudio、曲は <audio> で鳴らす
const SFX = ['cut', 'coin', 'pop', 'poof', 'click', 'hover', 'buy', 'error', 'fanfare', 'wind', 'rooster', 'door', 'vac', 'shut', 'open', 'step1', 'step2', 'step3', 'step4', 'pluck', 'dig', 'thud', 'box', 'punch', 'boom', 'sock1', 'sock2', 'crack', 'splat', 'ouch1', 'ouch2', 'ouch3', 'ouch4', 'buzz', 'flip'] as const;
/** 鳴りつづける音と、くり返す長さ(秒)。ファイルの終わりには、つなぎ目がわからないよう、はじめの0.4秒がもう一度入っている */
const LOOP = { birds: 36, crickets: 9, belt: 6, robot: 4, engine: 8, water: 4.6 } as const;
export type Loop = keyof typeof LOOP;
export type Sfx = (typeof SFX)[number];
const GAP: Partial<Record<Sfx, number>> = { cut: 0.07, coin: 0.05, pop: 0.05, poof: 0.1, hover: 0.04, pluck: 0.04, thud: 0.08, dig: 0.08 };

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
    void Promise.all((Object.keys(LOOP) as Loop[]).map(async (n) => { try { this.long.set(n, await this.ctx!.decodeAudioData(await (await fetch(`./audio/${n}.mp3`)).arrayBuffer())); } catch { /* 鳴らせない音は飛ばす */ } }));
    await Promise.all(SFX.map(async (n) => { try { this.buf.set(n, await this.ctx!.decodeAudioData(await (await fetch(`./audio/${n}.mp3`)).arrayBuffer())); } catch { /* 鳴らせない音は飛ばす */ } }));
  }
  sfx(n: Sfx, vol = 1, rate = 1) {
    const c = this.ctx, b = this.buf.get(n);
    if (!c || !b || this.se <= 0 || c.state !== 'running') return;
    if (c.currentTime - (this.last.get(n) ?? -9) < (GAP[n] ?? 0)) return;
    this.last.set(n, c.currentTime);
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(this.out); s.start();
  }
  private long = new Map<Loop, AudioBuffer>(); /** 鳴っている音 */ readonly on = new Map<Loop, { s: AudioBufferSourceNode; g: GainNode; v: number; r: number }>();
  /** 鳴りつづける音の大きさと高さ。毎コマ呼ぶ。0 なら、だんだん消える */
  loop(n: Loop, vol: number, rate = 1): void {
    const c = this.ctx, b = this.long.get(n), q = this.on.get(n); if (!c || !b) return; if (vol < 0.004) vol = 0;
    if (!q) { if (!vol) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; s.loopStart = 0.1; s.loopEnd = 0.1 + LOOP[n]; s.playbackRate.value = rate; g.gain.value = 0; s.connect(g).connect(this.out); s.start(0, 0.1 + Math.random() * (LOOP[n] - 0.2)); this.on.set(n, { s, g, v: -1, r: rate }); return this.loop(n, vol, rate); }
    if (Math.abs(q.v - vol) > 0.004 || (!vol && q.v)) { q.v = vol; q.g.gain.setTargetAtTime(vol, c.currentTime, n === 'birds' || n === 'crickets' ? 0.8 : 0.12); if (!vol) { q.s.stop(c.currentTime + 4); this.on.delete(n); } }
    if (Math.abs(q.r - rate) > 0.01) { q.r = rate; q.s.playbackRate.setTargetAtTime(rate, c.currentTime, 0.1); }
  }
  hush() { for (const n of [...this.on.keys()]) this.loop(n, 0); }
  private foot = 0;
  /** 足音。同じ音がつづかないように、4つを順に少しずつ変えて鳴らす */
  step(vol: number, rate = 1) { this.foot = (this.foot + 1 + Math.floor(Math.random() * 2)) % 4; this.sfx((['step1', 'step2', 'step3', 'step4'] as const)[this.foot], vol * (0.85 + Math.random() * 0.3), rate * (0.92 + Math.random() * 0.16)); }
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
