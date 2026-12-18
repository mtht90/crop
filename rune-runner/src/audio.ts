// 音: BGM とジングル・UI音は素材、射撃などの効果音は Web Audio で合成
import type { Assets, SoundName } from './assets';
import { store } from './look';

export class Sound {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private musicGain!: GainNode;
  private buffers = new Map<SoundName, AudioBuffer>();
  private bgm: AudioBufferSourceNode | null = null;
  private noise!: AudioBuffer;
  private comp!: DynamicsCompressorNode;
  muted = store('rr_mute') === '1';
  private lastShot = 0;
  private lastHit = 0;

  constructor(private assets: Assets) {}

  /** 最初のタップのときに呼ぶ(ブラウザの自動再生制限) */
  async unlock() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') await this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.comp.connect(this.master).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.55;
    this.sfx.connect(this.comp);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.42;
    this.musicGain.connect(this.master);
    const n = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = n;
    await Promise.all(
      Object.entries(this.assets.sounds).map(async ([k, buf]) => {
        try {
          this.buffers.set(k as SoundName, await ctx.decodeAudioData(buf!.slice(0)));
        } catch {
          /* 読めない音は鳴らさない */
        }
      }),
    );
  }

  setMuted(m: boolean) {
    this.muted = m;
    store('rr_mute', m ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  play(name: SoundName, vol = 1) {
    const ctx = this.ctx, b = this.buffers.get(name);
    if (!ctx || !b) return;
    const s = ctx.createBufferSource();
    s.buffer = b;
    const g = ctx.createGain();
    g.gain.value = vol;
    s.connect(g).connect(name === 'click' || name === 'confirm' || name === 'cards' ? this.sfx : this.comp);
    s.start();
  }

  startMusic() {
    const ctx = this.ctx, b = this.buffers.get('bgm');
    if (!ctx || !b || this.bgm) return;
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    // MP3 の頭と末尾の無音を飛ばしてつなぎ目を消す
    s.loopStart = 0.026;
    s.loopEnd = Math.min(b.duration, 108.0);
    s.connect(this.musicGain);
    this.musicGain.gain.cancelScheduledValues(ctx.currentTime);
    this.musicGain.gain.setValueAtTime(0, ctx.currentTime);
    this.musicGain.gain.linearRampToValueAtTime(0.42, ctx.currentTime + 1.5);
    s.start(ctx.currentTime, 0.026);
    this.bgm = s;
  }

  stopMusic(fade = 0.6) {
    const ctx = this.ctx;
    if (!ctx || !this.bgm) return;
    const s = this.bgm;
    this.bgm = null;
    this.musicGain.gain.cancelScheduledValues(ctx.currentTime);
    this.musicGain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    s.stop(ctx.currentTime + fade + 0.2);
  }

  duckMusic(on: boolean) {
    if (!this.ctx) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.16 : 0.42, this.ctx.currentTime, 0.15);
  }

  // ---- 合成する効果音 ----
  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  shoot() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (t - this.lastShot < 0.045) return;
    this.lastShot = t;
    // 魔法銃: 高い音の下降 + 短いノイズ
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(1500 + Math.random() * 200, t);
    o.frequency.exponentialRampToValueAtTime(260, t + 0.09);
    const g = ctx.createGain();
    this.env(g, t, 0.003, 0.09, 0.09);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 3200;
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.12);
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 2400;
    nf.Q.value = 0.8;
    const ng = ctx.createGain();
    this.env(ng, t, 0.002, 0.12, 0.05);
    n.connect(nf).connect(ng).connect(this.sfx);
    n.start(t, Math.random() * 0.5, 0.08);
  }

  hit(crit = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (t - this.lastHit < 0.03) return;
    this.lastHit = t;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(crit ? 5000 : 2600, t);
    f.frequency.exponentialRampToValueAtTime(400, t + 0.08);
    const g = ctx.createGain();
    this.env(g, t, 0.002, crit ? 0.45 : 0.28, 0.08);
    n.connect(f).connect(g).connect(this.sfx);
    n.start(t, Math.random() * 0.5, 0.12);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(crit ? 900 : 520, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.07);
    const og = ctx.createGain();
    this.env(og, t, 0.002, 0.2, 0.07);
    o.connect(og).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.1);
  }

  explode(big = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const dur = big ? 1.4 : 0.5;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(big ? 2200 : 1600, t);
    f.frequency.exponentialRampToValueAtTime(80, t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.005, big ? 1.0 : 0.5, dur);
    n.connect(f).connect(g).connect(this.sfx);
    n.start(t);
    n.stop(t + dur + 0.1);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(big ? 110 : 150, t);
    o.frequency.exponentialRampToValueAtTime(35, t + dur * 0.8);
    const og = ctx.createGain();
    this.env(og, t, 0.005, big ? 0.9 : 0.45, dur * 0.8);
    o.connect(og).connect(this.sfx);
    o.start(t);
    o.stop(t + dur);
  }

  pickup(combo: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const base = 880 * Math.pow(2, (Math.min(combo, 14) * 2) / 12);
    [1, 1.5].forEach((m, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = base * m;
      const g = ctx.createGain();
      this.env(g, t + i * 0.04, 0.003, 0.13, 0.12);
      o.connect(g).connect(this.sfx);
      o.start(t + i * 0.04);
      o.stop(t + i * 0.04 + 0.2);
    });
  }

  /** 金属の「カチッ」(リロード用) */
  private clack(t: number, freq: number, vol: number) {
    const ctx = this.ctx!;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 6;
    const g = ctx.createGain();
    this.env(g, t, 0.001, 0.06, vol);
    n.connect(f).connect(g).connect(this.sfx);
    n.start(t);
    n.stop(t + 0.08);
  }
  reloadStart() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.clack(t, 2600, 0.35);
    this.clack(t + 0.09, 1800, 0.25);
  }
  reloadDone() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.clack(t, 3200, 0.3);
    this.clack(t + 0.05, 4200, 0.35);
  }

  hurt() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.3);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = ctx.createGain();
    this.env(g, t, 0.005, 0.5, 0.32);
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.4);
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const ng = ctx.createGain();
    this.env(ng, t, 0.002, 0.35, 0.15);
    const nf = ctx.createBiquadFilter();
    nf.type = 'lowpass';
    nf.frequency.value = 1200;
    n.connect(nf).connect(ng).connect(this.sfx);
    n.start(t, 0, 0.2);
  }

  fireball() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(1400, t + 0.35);
    f.Q.value = 1.2;
    const g = ctx.createGain();
    this.env(g, t, 0.05, 0.6, 0.4);
    n.connect(f).connect(g).connect(this.sfx);
    n.start(t, Math.random() * 0.4, 0.5);
  }
}
