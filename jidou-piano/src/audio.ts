import type { Note, PedalPoint } from './music/types.ts';
import data from './samples.json' with { type: 'json' };

interface Buf { buffer: AudioBuffer; offset: number }
interface Voice { src: AudioBufferSourceNode; gain: GainNode; at: number; end: number; level: number; decay: number }

const L = data.layers;
const lerpTable = (xs: number[], ys: number[], x: number) => {
  let i = 1;
  while (i < xs.length - 1 && xs[i] < x) i++;
  const k = Math.min(1, Math.max(0, (x - xs[i - 1]) / (xs[i] - xs[i - 1])));
  return ys[i - 1] + (ys[i] - ys[i - 1]) * k;
};
const LEVEL = 0.62;
const TRIM = 0.794;
const noise = () => Math.random() * 2 - 1;

/**
 * 録音したコンサートグランドの音を鳴らす。3半音ごと・強さ6段階の録音から、曲で使う音だけを読み込む。
 * ペダルを踏むと全部の弦が共鳴し、ホールの響きがつく。離鍵とペダルの小さな機械音も入れている。
 */
export class PianoSound {
  readonly ctx: BaseAudioContext & { outputLatency?: number; baseLatency?: number };
  private bus: GainNode;
  private master: GainNode;
  private halo: GainNode;
  private clicks: GainNode;
  private hall: ConvolverNode;
  private wet: GainNode;
  private strings: ConvolverNode;
  private bufs = new Map<string, Buf>();
  private jobs = new Map<string, Promise<void>>();
  private voices: Voice[] = [];
  private knocks = new Set<AudioBufferSourceNode>(); // 予約した離鍵・ペダルの音
  private layers: number[]; // この端末で使う強さの段
  private most: number; // 同時に鳴らす数の上限
  private longest: number; // 1つの音の長さの上限(秒)

  constructor(light: boolean, ctx?: OfflineAudioContext) {
    // 端末の負担をへらすため、スマホでは段を間引く
    this.layers = light ? [0, 2, 3, 5] : [0, 1, 2, 3, 4, 5];
    this.most = light ? 56 : 128;
    this.longest = light ? 7.5 : Infinity;
    // 音は先に予約しているので、反応の速さより、途切れないことを優先する
    this.ctx = ctx ?? new AudioContext({ latencyHint: 'playback' });
    // iPhone の消音スイッチが入っていても鳴るようにする(対応している OS だけ)
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const c = this.ctx;
    const gain = (v: number) => { const g = c.createGain(); g.gain.value = v; return g; };
    this.bus = gain(1);
    this.master = gain(1);
    this.clicks = gain(1);
    // 特に大きな山だけをおさえる。ふだんの音量では働かず、強弱の幅をつぶさない
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -5; limit.ratio.value = 12; limit.attack.value = 0.003; limit.release.value = 0.2; limit.knee.value = 4;
    // 上の部品は自動で音量を持ち上げるので、そのぶんを戻す
    const undo = gain(TRIM);
    // 最後の守り。0.8 までは何もせず、その先は 0.97 を超えないように丸める
    const guard = c.createWaveShaper();
    guard.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = i / 2048 - 1; const m = Math.abs(x) * 2;
      return Math.sign(x) * (m < 0.8 ? m : 0.8 + 0.17 * Math.tanh((m - 0.8) / 0.17));
    });
    this.hall = c.createConvolver();
    this.wet = gain(0);
    // ペダルを踏んでいるあいだの、弦全体の共鳴
    this.halo = gain(0);
    this.strings = c.createConvolver();
    // 弦のすぐ近くで録った音は低音がふくらみすぎるので、客席で聞くくらいに引きしめる
    const body = c.createBiquadFilter();
    // 耳にはほとんど聞こえず、小さなスピーカーをびりつかせるだけの低い響きを落とす
    const floor = c.createBiquadFilter();
    floor.type = 'highpass'; floor.frequency.value = light ? 55 : 38; floor.Q.value = 0.7;
    body.type = 'peaking'; body.frequency.value = 92; body.Q.value = 0.8; body.gain.value = -3.5;
    this.bus.connect(floor).connect(body).connect(limit);
    this.clicks.connect(this.bus);
    body.connect(this.hall).connect(this.wet).connect(limit);
    body.connect(this.halo).connect(this.strings);
    this.strings.connect(limit);
    this.strings.connect(this.hall);
    limit.connect(undo).connect(this.master).connect(gain(0.5)).connect(guard).connect(c.destination);
  }

  /** 響きの録音を、強さをそろえて読み込む */
  private async response(name: string, node: ConvolverNode, level: GainNode | null, amount: number) {
    if (node.buffer) return;
    const b = await this.read(name);
    let e = 0;
    for (let ch = 0; ch < 2; ch++) for (const v of b.getChannelData(ch)) e += (v * v) / 2;
    if (node.buffer) return;
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); const k = 1 / Math.sqrt(e); for (let i = 0; i < d.length; i++) d[i] *= k; }
    node.normalize = false;
    node.buffer = b;
    if (level) level.gain.value = amount;
  }

  private async read(name: string): Promise<AudioBuffer> {
    const res = await fetch(`./piano/${name}.mp3`);
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    return this.ctx.decodeAudioData(await res.arrayBuffer());
  }

  /** スマホではメモリを抑えるため、長い余韻の終わりを切りつめる */
  private shorten(b: AudioBuffer): AudioBuffer {
    if (b.duration <= this.longest) return b;
    const n = Math.floor(this.longest * b.sampleRate);
    const fade = Math.floor(2.5 * b.sampleRate);
    const out = this.ctx.createBuffer(b.numberOfChannels, n, b.sampleRate);
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const d = b.getChannelData(ch).slice(0, n);
      for (let i = 0; i < fade; i++) d[n - 1 - i] *= (i / fade) ** 1.5;
      out.copyToChannel(d, ch);
    }
    return out;
  }

  private get(name: string): Promise<void> {
    let j = this.jobs.get(name);
    if (!j) {
      j = this.read(name).then((whole) => {
        const buffer = this.shorten(whole);
        // MP3 の頭につく無音の長さはブラウザで違うので、音の立ち上がりを探す
        const d = buffer.getChannelData(0);
        const span = Math.min(d.length, buffer.sampleRate * 0.4);
        let peak = 0;
        for (let k = 0; k < span; k++) peak = Math.max(peak, Math.abs(d[k]));
        let k = 0;
        while (k < span && Math.abs(d[k]) < peak * 0.04) k++;
        this.bufs.set(name, { buffer, offset: Math.max(0, k / buffer.sampleRate - 0.0025) });
      });
      j.catch(() => this.jobs.delete(name));
      this.jobs.set(name, j);
    }
    return j;
  }

  private spot(pitch: number) { return Math.min(29, Math.max(0, Math.round((pitch - 21) / 3))); }
  private layerFor(vel: number): number {
    let best = this.layers[0];
    for (const i of this.layers) if (Math.abs(L[i].vel - vel) < Math.abs(L[best].vel - vel)) best = i;
    return best;
  }

  /** 曲で使う音を、よく使うものから読み込む。はじめの分がそろえば弾き始められる */
  load(notes: Note[], progress: (r: number) => void): { ready: Promise<void>; keep: Set<string> } {
    const use = new Map<string, number>();
    for (const n of notes) {
      const k = `${data.names[this.spot(n.pitch)]}-${L[this.layerFor(n.vel)].id}`;
      use.set(k, Math.min(use.get(k) ?? Infinity, n.t));
    }
    const names = [...use].sort((a, b) => a[1] - b[1]).map(([k]) => k);
    const soon = names.filter((k) => use.get(k)! < 40);
    const extra = ['pedalD1', 'pedalD2', 'pedalU1', 'pedalU2', ...Array.from({ length: 13 }, (_, i) => `rel${24 + i * 7}`)];
    let done = 0;
    const tick = () => progress(++done / (soon.length + 1));
    const hall = Promise.all([this.response('hall', this.hall, this.wet, 0.33), this.response('strings', this.strings, null, 0)]);
    const ready = Promise.all([hall.then(tick), this.pool(soon, tick)]).then(() => {
      // 残りは、弾きながら裏で読む。効果音は読めなくても困らない
      void this.pool(names.slice(soon.length), () => {}).then(() => this.pool(extra, () => {})).catch(() => {});
    });
    return { ready, keep: new Set([...names, ...extra]) };
  }

  /** 前の曲だけで使っていた音を手放す */
  trim(keep: Set<string>) {
    if (this.bufs.size < 110) return;
    for (const k of this.bufs.keys()) if (!keep.has(k)) { this.bufs.delete(k); this.jobs.delete(k); }
  }

  private async pool(names: string[], tick: () => void) {
    const q = [...names];
    await Promise.all(Array.from({ length: 8 }, async () => { for (let n = q.shift(); n; n = q.shift()) { await this.get(n); tick(); } }));
  }

  resume() { if (this.ctx instanceof AudioContext) void this.ctx.resume(); }
  set volume(v: number) { this.master.gain.setTargetAtTime(Math.min(1, v) ** 1.5, this.ctx.currentTime, 0.02); }
  /** 耳に届いている時刻 */
  get heard() { return this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0); }

  /** 使いたい録音がまだ届いていなければ、いちばん近いもので代える */
  private pick(pitch: number, vel: number): { i: number; l: number; b: Buf } | null {
    const at = this.spot(pitch);
    const want = this.layerFor(vel);
    let best: { i: number; l: number; b: Buf } | null = null;
    let cost = Infinity;
    for (let d = -2; d <= 2; d++) for (const l of this.layers) {
      const i = at + d;
      const c = Math.abs(d) * 2 + Math.abs(l - want);
      if (c >= cost || i < 0 || i > 29) continue;
      const b = this.bufs.get(`${data.names[i]}-${L[l].id}`);
      if (b) { best = { i, l, b }; cost = c; }
    }
    return best;
  }

  play(n: Note, when: number, length: number, pedal: number) {
    const s = this.pick(n.pitch, n.vel);
    if (!s) return;
    const c = this.ctx;
    const at = Math.max(when, c.currentTime + 0.002);
    const src = c.createBufferSource();
    src.buffer = s.b.buffer;
    // 録音ごとの音程のわずかなずれを直す
    src.playbackRate.value = 2 ** ((n.pitch - (21 + s.i * 3)) / 12 + data.tune[s.i] / 1200);
    // 段と段のあいだの強さは、音量と明るさをなめらかにつなぐ
    const db = lerpTable(data.vel, data.want[s.i], n.vel) - data.level[s.i][s.l];
    const g = c.createGain();
    g.gain.setValueAtTime(data.gain[s.i][s.l] * 10 ** (db / 20) * LEVEL, at);
    const tone = c.createBiquadFilter();
    tone.type = 'highshelf';
    tone.frequency.value = 1400 + n.pitch * 18;
    tone.gain.value = Math.max(-9, Math.min(6, (n.vel - L[s.l].vel) * 0.2));
    // 明るさをほとんど変えない音では、計算を省く
    if (Math.abs(tone.gain.value) > 0.8) src.connect(tone).connect(g); else src.connect(g);
    g.connect(this.bus);
    // いちばん高い音域には音を止める仕組みがないので、伸ばしたままにする
    const open = n.pitch >= 90;
    const damp = open ? 0.6 : 0.045 + 0.085 * (1 - (n.pitch - 21) / 69);
    const end = at + Math.max(0.05, length);
    g.gain.setTargetAtTime(0, end, damp);
    src.start(at, s.b.offset);
    src.stop(end + damp * 8);
    const voice: Voice = { src, gain: g, at, end: end + damp * 8, level: 10 ** (lerpTable(data.vel, data.want[s.i], n.vel) / 20), decay: 7 * 2 ** (-(n.pitch - 21) / 18) + 0.4 };
    this.voices.push(voice);
    src.onended = () => {
      g.disconnect();
      const i = this.voices.indexOf(voice);
      if (i >= 0) this.voices.splice(i, 1);
    };
    if (this.voices.length > this.most) this.thin(at);
    if (!open && pedal < 0.5) this.click(`rel${24 + Math.min(12, Math.round((n.pitch - 24) / 7)) * 7}`, end - 0.01, 0.010 + 0.00005 * n.vel);
  }

  /** 鳴っている音が多すぎるときは、いちばん聞こえていないものから消す */
  private thin(now: number) {
    let best = 0; let least = Infinity;
    this.voices.forEach((v, i) => {
      const heard = v.at >= now - 0.1 ? Infinity : v.level * Math.exp(-(now - v.at) / v.decay);
      if (heard < least) { least = heard; best = i; }
    });
    this.fade(this.voices.splice(best, 1)[0], 0.06);
  }

  private click(name: string, at: number, level: number) {
    const b = this.bufs.get(name);
    if (!b) return;
    const src = this.ctx.createBufferSource();
    src.buffer = b.buffer;
    src.playbackRate.value = 1 + noise() * 0.04;
    const g = this.ctx.createGain();
    g.gain.value = level;
    src.connect(g).connect(this.clicks);
    src.start(Math.max(at, this.ctx.currentTime));
    this.knocks.add(src);
    src.onended = () => { g.disconnect(); this.knocks.delete(src); };
  }

  /** ペダルの動き。踏むと弦の共鳴が開き、足もとの小さな音がする */
  pedal(p: PedalPoint, before: number, when: number) {
    const at = Math.max(when, this.ctx.currentTime);
    this.halo.gain.setTargetAtTime(0.06 * Math.min(1, Math.max(0, p.v - 0.25) / 0.45), at, p.v > before ? 0.05 : 0.09);
    if (before < 0.5 && p.v >= 0.5) this.click(Math.random() < 0.5 ? 'pedalD1' : 'pedalD2', at, 0.028);
    if (before >= 0.5 && p.v < 0.5) this.click(Math.random() < 0.5 ? 'pedalU1' : 'pedalU2', at, 0.02);
  }

  private fade(v: Voice, tau: number) {
    const now = this.ctx.currentTime;
    if (v.at > now) { v.gain.gain.cancelScheduledValues(0); v.gain.gain.value = 0; v.src.stop(); return; }
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, tau);
    v.src.stop(now + tau * 8);
  }

  silence() {
    for (const v of this.voices.splice(0)) this.fade(v, 0.06);
    for (const k of this.knocks) k.stop();
    this.halo.gain.cancelScheduledValues(0);
    this.halo.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
  }
}
