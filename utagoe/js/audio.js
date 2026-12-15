// マイクの入力と、ガイド音(お手本のメロディ・クリック)。

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; this.start = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        if (this.n === 0) this.start = currentFrame + i;
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) {
          this.port.postMessage({ frame: this.start, data: this.buf }, [this.buf.buffer]);
          this.buf = new Float32Array(1024); this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('tap', Tap);
`;

export class Audio {
  constructor() {
    this.ctx = null;
    this.stream = null;
    this.listeners = new Set();
    this.rec = null; // 録音中: { chunks, startFrame, endFrame }
    this.guideGain = 0.5;
  }

  get sampleRate() { return this.ctx ? this.ctx.sampleRate : 0; }
  get ready() { return !!this.stream; }

  async open(deviceId) {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
      await this.ctx.audioWorklet.addModule(url);
      this.out = this.ctx.createGain();
      this.out.connect(this.ctx.destination);
    }
    await this.ctx.resume();
    if (this.stream) this.close();
    // 加工(エコー除去・ノイズ除去・自動音量)はすべて切る。学習には生の声が要る。
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        channelCount: 1,
      },
    });
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.tap = new AudioWorkletNode(this.ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1 });
    // 出力は無音にしてつなぐ(つながっていないと動かないブラウザがあるため)
    this.mute = this.ctx.createGain();
    this.mute.gain.value = 0;
    this.src.connect(this.tap).connect(this.mute).connect(this.ctx.destination);
    this.tap.port.onmessage = (e) => this._onChunk(e.data.frame, e.data.data);
    const track = this.stream.getAudioTracks()[0];
    this.deviceLabel = track.label;
    this.trackSettings = track.getSettings ? track.getSettings() : {};
  }

  close() {
    if (this.src) this.src.disconnect();
    if (this.mute) this.mute.disconnect();
    if (this.tap) this.tap.port.onmessage = null;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  static async devices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput');
  }

  _onChunk(frame, data) {
    if (this.rec) {
      const r = this.rec;
      if (frame + data.length > r.startFrame && (r.endFrame == null || frame < r.endFrame)) r.chunks.push({ frame, data });
    }
    for (const fn of this.listeners) fn(data, frame);
  }

  onInput(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /** 今から録音を始める(atTime: AudioContext の時刻。省略で今すぐ) */
  startRec(atTime) {
    const t = atTime ?? this.ctx.currentTime;
    this.rec = { chunks: [], startFrame: Math.round(t * this.ctx.sampleRate), endFrame: null };
    return t;
  }

  /** 録音を止めて、[startFrame, endFrame) の Float32Array を返す */
  async stopRec(atTime) {
    const r = this.rec;
    if (!r) return null;
    const sr = this.ctx.sampleRate;
    const t = atTime ?? this.ctx.currentTime;
    r.endFrame = Math.round(t * sr);
    // 最後のかたまりが届くまで少し待つ
    const waitUntil = performance.now() + 400;
    while (performance.now() < waitUntil) {
      const last = r.chunks[r.chunks.length - 1];
      if (last && last.frame + last.data.length >= r.endFrame) break;
      await new Promise((res) => setTimeout(res, 20));
    }
    this.rec = null;
    const len = r.endFrame - r.startFrame;
    const out = new Float32Array(Math.max(0, len));
    for (const c of r.chunks) {
      for (let i = 0; i < c.data.length; i++) {
        const k = c.frame + i - r.startFrame;
        if (k >= 0 && k < len) out[k] = c.data[i];
      }
    }
    return out;
  }

  cancelRec() { this.rec = null; }

  // ---- ガイド音 ----
  get now() { return this.ctx.currentTime; }

  click(t, accent = false, vol = 1) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = accent ? 1760 : 1320;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35 * vol * this.guideGain + 0.0001, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + 0.08);
  }

  tone(t, dur, hz, vol = 1) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = hz;
    o2.type = 'sine'; o2.frequency.value = hz * 2;
    const g2 = ctx.createGain(); g2.gain.value = 0.15;
    f.type = 'lowpass'; f.frequency.value = Math.min(4000, hz * 6);
    const peak = 0.28 * vol * this.guideGain + 0.0001;
    const end = t + Math.max(0.06, dur - 0.03);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.02);
    g.gain.setValueAtTime(peak, end - 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    o.connect(f); o2.connect(g2).connect(f); f.connect(g).connect(this.out);
    o.start(t); o2.start(t); o.stop(end + 0.02); o2.stop(end + 0.02);
  }

  /** 鳴らした音をすべて止める(録り直し・中止のとき) */
  hush() {
    if (!this.out) return;
    this.out.disconnect();
    this.out = this.ctx.createGain();
    this.out.connect(this.ctx.destination);
  }

  /** 録った声を再生 */
  play(samples, sampleRate, from = 0) {
    this.hush();
    const buf = this.ctx.createBuffer(1, samples.length, sampleRate);
    buf.getChannelData(0).set(samples);
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.connect(this.out);
    s.start(this.ctx.currentTime + 0.02, from);
    return s;
  }
}
