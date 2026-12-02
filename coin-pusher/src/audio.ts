// 効果音(CC-BY 素材)+ Web Audio で合成するジングル/BGM。

const FILES = [
  'clink_00', 'clink_03', 'clink_07', 'clink_12', 'clink_20', 'clink_33',
  'score_01', 'score_05', 'score_10', 'score_22', 'several_02', 'several_06',
  'pour_00', 'pour_04', 'pour_09', 'gem_00', 'gem_02', 'bigwin',
  'powerup', 'powerup2', 'blip', 'blip2', 'boom', 'pickup', 'rand',
  'jal_1_Coins', 'jal_2_Coins', 'jal_3_Coins', 'jal_5_Coins',
] as const;
type Sfx = (typeof FILES)[number];

export class Audio {
  ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private master!: GainNode;
  private sfxGain!: GainNode;
  private bgmGain!: GainNode;
  private recent: number[] = [];
  sfxVol = 0.9;
  bgmVol = 0.35;
  private bgmOn = false;
  private nextBeat = 0;
  private beat = 0;
  tempo = 112;
  intensity = 0;

  /** ユーザー操作の中で呼ぶ(iOS の自動再生制限) */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVol;
    this.sfxGain.connect(comp);
    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = this.bgmVol;
    this.bgmGain.connect(comp);
    const base = import.meta.env.BASE_URL;
    for (const f of FILES) {
      fetch(`${base}sfx/${f}.mp3`)
        .then((r) => r.arrayBuffer())
        .then((b) => this.ctx!.decodeAudioData(b))
        .then((buf) => this.buffers.set(f, buf))
        .catch(() => {});
    }
    // 無音を鳴らして iOS を起こす
    const b = this.ctx.createBuffer(1, 1, 22050);
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.connect(this.master);
    s.start();
  }

  setVolumes(sfx: number, bgm: number) {
    this.sfxVol = sfx;
    this.bgmVol = bgm;
    if (this.ctx) {
      this.sfxGain.gain.value = sfx;
      this.bgmGain.gain.value = bgm;
    }
  }

  play(name: Sfx, vol = 1, rate = 1, delay = 0) {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf) return;
    const now = ctx.currentTime;
    this.recent = this.recent.filter((t) => now - t < 0.08);
    if (this.recent.length > 7) return;
    this.recent.push(now);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.sfxGain);
    src.start(now + delay);
  }

  pick<T>(a: readonly T[]) {
    return a[Math.floor(Math.random() * a.length)];
  }

  clink(v: number) {
    this.play(this.pick(['clink_00', 'clink_03', 'clink_07', 'clink_12', 'clink_20', 'clink_33'] as const), 0.25 + v * 0.5, 0.92 + Math.random() * 0.16);
  }

  score(pts: number, combo: number) {
    const rate = Math.min(1.8, 1 + combo * 0.025);
    if (pts >= 30) this.play(this.pick(['several_02', 'several_06'] as const), 0.9, rate * 0.95);
    else this.play(this.pick(['score_01', 'score_05', 'score_10'] as const), 0.6, rate);
    // コンボで上がっていく合成チャイム(ドーパミン用の音階)
    this.chime(combo);
  }

  private chime(combo: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const step = Math.min(scale.length - 1, Math.floor((combo - 1) / 2));
    const f = 880 * Math.pow(2, scale[step] / 12);
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.3);
  }

  /** 合成音:種類ごとのジングル */
  synth(kind: 'reelTick' | 'reach' | 'win' | 'bigwin' | 'quota' | 'fail' | 'checker' | 'buy' | 'deny' | 'tick' | 'extend') {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const tone = (f: number, start: number, dur: number, type: OscillatorType = 'square', vol = 0.08) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + start);
      g.gain.exponentialRampToValueAtTime(vol, t + start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(g).connect(this.sfxGain);
      o.start(t + start);
      o.stop(t + start + dur + 0.05);
    };
    const n = (semi: number) => 523.25 * Math.pow(2, semi / 12);
    switch (kind) {
      case 'reelTick': tone(1400, 0, 0.03, 'square', 0.03); break;
      case 'tick': tone(1000, 0, 0.05, 'sine', 0.08); break;
      case 'checker':
        [0, 4, 7, 12].forEach((s, i) => tone(n(s + 12), i * 0.05, 0.12, 'square', 0.06));
        break;
      case 'reach': {
        // ドラムロール風
        for (let i = 0; i < 24; i++) tone(180 + i * 12, i * 0.05, 0.05, 'sawtooth', 0.025 + i * 0.002);
        break;
      }
      case 'win':
        [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => tone(n(s), i * 0.08, 0.16, 'square', 0.07));
        break;
      case 'bigwin':
        [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => {
          tone(n(s), i * 0.09, 0.3, 'square', 0.08);
          tone(n(s - 12), i * 0.09, 0.3, 'triangle', 0.1);
        });
        [24, 19, 24, 28, 31].forEach((s, i) => tone(n(s), 0.75 + i * 0.12, 0.25, 'square', 0.07));
        break;
      case 'quota':
        [0, 7, 12, 16, 19, 24].forEach((s, i) => tone(n(s), i * 0.07, 0.35, 'triangle', 0.12));
        break;
      case 'fail':
        [7, 6, 5, 4, 3].forEach((s, i) => tone(n(s - 12), i * 0.18, 0.3, 'sawtooth', 0.06));
        break;
      case 'buy':
        tone(n(12), 0, 0.08, 'square', 0.06);
        tone(n(19), 0.06, 0.15, 'square', 0.06);
        break;
      case 'deny':
        tone(160, 0, 0.15, 'sawtooth', 0.06);
        break;
      case 'extend':
        tone(n(19), 0, 0.1, 'square', 0.06);
        tone(n(24), 0.08, 0.2, 'square', 0.06);
        break;
    }
  }

  haptic(ms: number | number[]) {
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* noop */
    }
  }

  // ───────────── 生成 BGM ─────────────
  startBgm() {
    this.bgmOn = true;
  }
  stopBgm() {
    this.bgmOn = false;
  }

  /** 毎フレーム呼ぶ。先読みスケジューリング */
  tickBgm() {
    const ctx = this.ctx;
    if (!ctx || !this.bgmOn || this.bgmVol <= 0) return;
    const spb = 60 / (this.tempo * (1 + this.intensity * 0.25)) / 2; // 8分音符
    if (this.nextBeat < ctx.currentTime) this.nextBeat = ctx.currentTime + 0.05;
    while (this.nextBeat < ctx.currentTime + 0.2) {
      this.scheduleStep(this.beat, this.nextBeat, spb);
      this.nextBeat += spb;
      this.beat++;
    }
  }

  private scheduleStep(b: number, t: number, spb: number) {
    const ctx = this.ctx!;
    const prog = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]]; // I vi IV V 風
    const bar = Math.floor(b / 8) % 4;
    const chord = prog[bar];
    const root = 220;
    const f = (s: number) => root * Math.pow(2, s / 12);
    const note = (freq: number, dur: number, type: OscillatorType, vol: number, at = t) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g).connect(this.bgmGain);
      o.start(at);
      o.stop(at + dur + 0.05);
    };
    const step = b % 8;
    // ベース
    if (step % 2 === 0) note(f(chord[0] - 12) / 2 * (step === 4 ? 1.5 : 1), spb * 1.6, 'triangle', 0.22);
    // アルペジオ
    const arp = [0, 1, 2, 1, 2, 1, 0, 2];
    note(f(chord[arp[step]] + 12), spb * 0.9, 'square', 0.035 + this.intensity * 0.02);
    // ハイハット
    const len = ctx.sampleRate * 0.03;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.value = step % 2 ? 0.05 : 0.1;
    src.connect(hp).connect(g).connect(this.bgmGain);
    src.start(t);
    // キック
    if (step === 0 || step === 4 || (this.intensity > 0.5 && step % 2 === 0)) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      const kg = ctx.createGain();
      kg.gain.setValueAtTime(0.35, t);
      kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      o.connect(kg).connect(this.bgmGain);
      o.start(t);
      o.stop(t + 0.2);
    }
  }
}
