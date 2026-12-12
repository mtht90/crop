import { load, save } from './store';

// 音: BGM(<audio> を Web Audio に通す)・効果音・ボイス。BGM の低音の強さを拾って画面の鼓動に使う

const SFX = ['move', 'select', 'stageup', 'crash'] as const;
const VOICE = ['ready', 'go', 'level_up', 'game_over', 'new_high_score', 'try_again'] as const;
export type SfxName = (typeof SFX)[number] | (typeof VOICE)[number];

class Audio_ {
  ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private music: HTMLAudioElement | null = null;
  private musicSrc = '';
  private filter!: BiquadFilterNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private analyser!: AnalyserNode;
  private master!: GainNode;
  private freq = new Uint8Array(0);
  private slow = 0;
  /** 0〜1 の鼓動(拍で跳ね上がり、すぐ減る) */
  beat = 0;
  /** なめらかな音量感(0〜1) */
  level = 0;
  muted = load('pulse.muted') === '1';

  /** 最初のタップ/キーで呼ぶ(ブラウザの自動再生制限のため) */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 20000;
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.8;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.5;
    this.freq = new Uint8Array(this.analyser.frequencyBinCount);
    this.sfxGain = ctx.createGain();
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.filter.connect(this.musicGain).connect(this.analyser).connect(this.master);
    this.sfxGain.connect(this.master);
    this.applyMute();
    const base = import.meta.env.BASE_URL;
    for (const n of SFX) void this.load(n, `${base}audio/sfx/${n}.mp3`);
    for (const n of VOICE) void this.load(n, `${base}audio/voice/${n}.mp3`);
  }

  private async load(name: string, url: string): Promise<void> {
    try {
      const res = await fetch(url);
      const buf = await this.ctx!.decodeAudioData(await res.arrayBuffer());
      this.buffers.set(name, buf);
    } catch {
      /* 読めなくても遊べる */
    }
  }

  play(name: SfxName, vol = 1, rate = 1): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.sfxGain);
    src.start();
  }

  private blobs = new Map<string, Promise<string>>();
  private menuMode = false;

  /** 曲を丸ごと読み込んで blob: URL にする(埋め込み表示でも再生できるように) */
  private blobUrl(url: string): Promise<string> {
    let p = this.blobs.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.blob();
        })
        .then((b) => URL.createObjectURL(b))
        .catch(() => url);
      this.blobs.set(url, p);
    }
    return p;
  }

  /** 先に読み込んでおく */
  prefetch(url: string): void {
    void this.blobUrl(url);
  }

  /** BGM を最初から流す */
  startMusic(url: string, menu = false): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.menuMode = menu;
    if (this.musicSrc !== url) {
      this.music?.pause();
      this.music = null;
      this.musicSrc = url;
      void this.blobUrl(url).then((src) => {
        if (this.musicSrc !== url || this.music) return;
        const el = new Audio(src);
        el.loop = true;
        el.preload = 'auto';
        (el as HTMLAudioElement & { preservesPitch: boolean }).preservesPitch = false;
        ctx.createMediaElementSource(el).connect(this.filter);
        this.music = el;
        this.restart();
      });
      return;
    }
    this.restart();
  }

  private restart(): void {
    const ctx = this.ctx;
    const el = this.music;
    if (!ctx || !el) return;
    el.currentTime = 0;
    el.playbackRate = 1;
    const now = ctx.currentTime;
    this.filter.frequency.cancelScheduledValues(now);
    this.filter.frequency.setValueAtTime(this.menuMode ? 900 : 20000, now);
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(this.menuMode ? 0.55 : 0.8, now);
    void el.play().catch(() => {});
  }

  /** メニュー用: 曲をこもらせて小さく流す */
  menuMusic(url: string): void {
    this.startMusic(url, true);
  }

  /** 死んだ時: テープが止まるように音程を下げ、こもらせる */
  crash(): void {
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    const now = ctx.currentTime;
    this.filter.frequency.cancelScheduledValues(now);
    this.filter.frequency.setValueAtTime(this.filter.frequency.value, now);
    this.filter.frequency.exponentialRampToValueAtTime(500, now + 0.6);
    this.musicGain.gain.setTargetAtTime(0.5, now, 0.2);
    const el = this.music;
    const t0 = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 700);
      el.playbackRate = 1 - 0.45 * k;
      if (k < 1 && el.playbackRate > 0.5) requestAnimationFrame(tick);
    };
    tick();
  }

  stopMusic(): void {
    this.music?.pause();
  }

  pause(on: boolean): void {
    if (!this.music) return;
    if (on) this.music.pause();
    else void this.music.play().catch(() => {});
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    save('pulse.muted', this.muted ? '1' : '0');
    this.applyMute();
    return this.muted;
  }
  private applyMute(): void {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : 1;
  }

  /** 毎フレーム呼ぶ: 低音の強さから拍を拾う */
  update(dt: number): void {
    this.beat = Math.max(0, this.beat - dt * 4.5);
    if (!this.ctx || !this.music || this.music.paused) {
      this.level *= 0.9;
      return;
    }
    this.analyser.getByteFrequencyData(this.freq);
    // 約 40〜170Hz
    const hz = this.ctx.sampleRate / this.analyser.fftSize;
    const a = Math.max(1, Math.floor(40 / hz));
    const b = Math.max(a + 1, Math.floor(170 / hz));
    let e = 0;
    for (let i = a; i <= b; i++) e += this.freq[i];
    e /= (b - a + 1) * 255;
    this.slow += (e - this.slow) * Math.min(1, dt * 3);
    this.level += (e - this.level) * Math.min(1, dt * 10);
    const kick = (e - this.slow * 1.08) / 0.12;
    if (kick > this.beat) this.beat = Math.min(1, kick);
  }
}

export const audio = new Audio_();
