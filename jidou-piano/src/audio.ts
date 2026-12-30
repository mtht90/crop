import type { Note } from './music/types.ts';

const NAMES = ['A0', ...[1, 2, 3, 4, 5, 6, 7].flatMap((o) => [`C${o}`, `Ds${o}`, `Fs${o}`, `A${o}`]), 'C8'];
interface Buf { pitch: number; buffer: AudioBuffer; offset: number }
interface Voice { src: AudioBufferSourceNode; gain: GainNode; at: number; end: number; pitch: number }

/** 録音したグランドピアノの音(3半音ごと・弱い音と強い音の2種類)を鳴らす */
export class PianoSound {
  readonly ctx: AudioContext;
  private bus: GainNode;
  private master: GainNode;
  private layers: (Buf[] | null)[] = [null, null];
  private voices: Voice[] = [];
  private loading: Promise<void> | null = null;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    // iPhone の消音スイッチが入っていても鳴るようにする(対応している OS だけ)
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const c = this.ctx;
    this.bus = c.createGain();
    this.bus.gain.value = 1.7;
    this.master = c.createGain();
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -12; limit.ratio.value = 5; limit.attack.value = 0.004; limit.release.value = 0.2; limit.knee.value = 10;
    const wet = c.createGain();
    wet.gain.value = 0.2;
    const room = c.createConvolver();
    room.buffer = this.hall();
    this.bus.connect(limit);
    this.bus.connect(room).connect(wet).connect(limit);
    limit.connect(this.master).connect(c.destination);
  }

  /** 小さなホールの響き */
  private hall(): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const n = Math.floor(rate * 1.9);
    const b = this.ctx.createBuffer(2, n, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate;
        const k = 0.5 * Math.exp(-t * 1.6) + 0.06; // 時間がたつほど高い音から消える
        low += (Math.random() * 2 - 1 - low) * k;
        d[i] = low * Math.exp(-t * 3.4) * Math.min(1, t / 0.012);
      }
    }
    return b;
  }

  /** 先に弱い音だけ読んで鳴らせるようにし、強い音はあとから足す */
  load(progress: (r: number) => void): Promise<void> {
    this.loading ??= (async () => {
      this.layers[0] = await this.loadLayer(6, progress);
      this.loadLayer(12, () => {}).then((l) => { this.layers[1] = l; }, () => {});
    })().catch((e) => { this.loading = null; throw e; });
    return this.loading;
  }

  private async loadLayer(layer: number, progress: (r: number) => void): Promise<Buf[]> {
    let done = 0;
    return Promise.all(NAMES.map(async (name, i) => {
      const res = await fetch(`./piano/${name}-${layer}.mp3`);
      if (!res.ok) throw new Error(`${name}: ${res.status}`);
      const buffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
      // MP3 の頭につく無音の長さはブラウザで違うので、音の立ち上がりを探す
      const d = buffer.getChannelData(0);
      let peak = 0;
      const span = Math.min(d.length, buffer.sampleRate * 0.4);
      for (let k = 0; k < span; k++) peak = Math.max(peak, Math.abs(d[k]));
      let k = 0;
      while (k < span && Math.abs(d[k]) < peak * 0.06) k++;
      progress(++done / NAMES.length);
      return { pitch: 21 + i * 3, buffer, offset: Math.max(0, k / buffer.sampleRate - 0.004) };
    }));
  }

  get ready() { return !!this.layers[0]; }
  set volume(v: number) { this.master.gain.setTargetAtTime(v * v * 1.7, this.ctx.currentTime, 0.02); }
  /** 耳に届いている時刻 */
  get heard() { return this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0); }

  play(n: Note, when: number, length: number) {
    const loud = this.layers[1] && n.vel >= 72 ? 1 : 0;
    const layer = this.layers[loud] ?? this.layers[0];
    if (!layer) return;
    const s = layer[Math.min(layer.length - 1, Math.round((n.pitch - 21) / 3))];
    const c = this.ctx;
    const at = Math.max(when, c.currentTime + 0.002);
    const src = c.createBufferSource();
    src.buffer = s.buffer;
    src.playbackRate.value = 2 ** ((n.pitch - s.pitch) / 12);
    const v = n.vel / 127;
    const g = c.createGain();
    g.gain.setValueAtTime((loud ? 0.62 * (v / 0.78) ** 1.5 : 0.62 * (v / 0.5) ** 1.35) * 0.62, at);
    const tone = c.createBiquadFilter(); // 弱く弾くほど音をやわらかく
    tone.type = 'lowpass';
    tone.frequency.value = loud ? 5000 + 13000 * v : 1400 + 9000 * v + n.pitch * 14;
    tone.Q.value = 0.3;
    src.connect(tone).connect(g).connect(this.bus);
    // いちばん高い音域には音を止める仕組みがないので、伸ばしたままにする
    const damp = n.pitch >= 90 ? 0.6 : 0.06 + 0.09 * (1 - (n.pitch - 21) / 69);
    const end = at + Math.max(0.05, length);
    g.gain.setTargetAtTime(0, end, damp);
    src.start(at, s.offset);
    src.stop(end + damp * 8);
    const voice: Voice = { src, gain: g, at, end: end + damp * 8, pitch: n.pitch };
    this.voices.push(voice);
    src.onended = () => {
      g.disconnect();
      const i = this.voices.indexOf(voice);
      if (i >= 0) this.voices.splice(i, 1);
    };
    if (this.voices.length > 110) this.fade(this.voices.shift()!, 0.03);
  }

  private fade(v: Voice, tau: number) {
    const now = this.ctx.currentTime;
    if (v.at > now) { v.gain.gain.cancelScheduledValues(0); v.gain.gain.value = 0; v.src.stop(); return; }
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, tau);
    v.src.stop(now + tau * 8);
  }

  silence() {
    for (const v of this.voices.splice(0)) this.fade(v, 0.05);
  }
}
