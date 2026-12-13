// 試作の声: 声帯の代わりの「ブー」という音(のこぎり波)を、母音ごとの共鳴(フォルマント)のフィルターに通す。
// 次の段階で、頭のモデルの形から共鳴を計算する方式(声道モデル)に差しかえる予定。

export type Vowel = 'a' | 'i' | 'u' | 'e' | 'o';

/** 日本語の母音の共鳴の高さ(Hz)。F1 は口の開き、F2 は舌の前後でおおむね決まる */
const FORMANTS: Record<Vowel, [number, number, number, number]> = {
  a: [800, 1250, 2800, 3600],
  i: [300, 2300, 3000, 3700],
  u: [340, 1350, 2500, 3500],
  e: [480, 1950, 2700, 3600],
  o: [500, 850, 2800, 3500],
};
const BANDWIDTH = [80, 100, 140, 200];
const GAIN = [1.0, 0.6, 0.25, 0.12];

export class Voice {
  private ctx: AudioContext | null = null;
  private osc!: OscillatorNode;
  private vib!: OscillatorNode;
  private vibGain!: GainNode;
  private filters: BiquadFilterNode[] = [];
  private amp!: GainNode;
  private noiseGain!: GainNode;
  /** いま声が出ているか(声帯の動きの表示に使う) */
  sounding = false;
  pitch = 261.63;

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    this.ctx = ctx;

    // 声帯の音の代わり: のこぎり波を少しこもらせる(声帯の音は高い音ほど弱い)
    this.osc = ctx.createOscillator();
    this.osc.type = 'sawtooth';
    this.osc.frequency.value = this.pitch;
    const tilt = ctx.createBiquadFilter();
    tilt.type = 'lowpass';
    tilt.frequency.value = 1800;
    tilt.Q.value = 0.5;

    // ビブラート
    this.vib = ctx.createOscillator();
    this.vib.frequency.value = 5.5;
    this.vibGain = ctx.createGain();
    this.vibGain.gain.value = 0;
    this.vib.connect(this.vibGain).connect(this.osc.frequency);

    // 息の音(少しだけ)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.02;
    noise.connect(this.noiseGain);

    const src = ctx.createGain();
    this.osc.connect(tilt).connect(src);
    this.noiseGain.connect(src);

    // 口とのどの共鳴(フォルマント)
    const mix = ctx.createGain();
    mix.gain.value = 1.2;
    this.filters = BANDWIDTH.map((bw, i) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = FORMANTS.a[i];
      f.Q.value = FORMANTS.a[i] / bw;
      const g = ctx.createGain();
      g.gain.value = GAIN[i];
      src.connect(f).connect(g).connect(mix);
      return f;
    });

    this.amp = ctx.createGain();
    this.amp.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    mix.connect(this.amp).connect(comp).connect(ctx.destination);

    this.osc.start();
    this.vib.start();
    noise.start();
    return ctx;
  }

  setPitch(hz: number, glide = 0.03) {
    this.pitch = hz;
    if (!this.ctx) return;
    this.osc.frequency.setTargetAtTime(hz, this.ctx.currentTime, glide);
  }

  setVowel(v: Vowel, glide = 0.04) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.filters.forEach((f, i) => {
      const fr = FORMANTS[v][i];
      f.frequency.setTargetAtTime(fr, t, glide);
      f.Q.setTargetAtTime(fr / BANDWIDTH[i], t, glide);
    });
  }

  start(v: Vowel) {
    const ctx = this.ensure();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    this.setVowel(v, this.sounding ? 0.04 : 0.001);
    this.osc.frequency.setTargetAtTime(this.pitch, t, this.sounding ? 0.03 : 0.001);
    this.amp.gain.cancelScheduledValues(t);
    this.amp.gain.setTargetAtTime(0.5, t, 0.02);
    // のばすと少しあとからビブラートがかかる
    this.vibGain.gain.cancelScheduledValues(t);
    this.vibGain.gain.setValueAtTime(0, t);
    this.vibGain.gain.setTargetAtTime(this.pitch * 0.012, t + 0.35, 0.25);
    this.sounding = true;
  }

  stop() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.amp.gain.cancelScheduledValues(t);
    this.amp.gain.setTargetAtTime(0, t, 0.05);
    this.sounding = false;
  }
}

const NAMES = ['ド', 'ド#', 'レ', 'レ#', 'ミ', 'ファ', 'ファ#', 'ソ', 'ソ#', 'ラ', 'ラ#', 'シ'];
export const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const midiName = (m: number) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;
