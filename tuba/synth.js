// 音を出すところ。画面のことは知らない。
'use strict';
const midiHz = m => 440 * 2 ** ((m - 69) / 12);
// 強さ pp〜ff。金管は強く吹くほど音が明るくなるので、音量と明るさを両方変える
const DYNAMICS = [
  { name: 'pp', vol: .22, bright: .5 },
  { name: 'p', vol: .38, bright: .7 },
  { name: 'mf', vol: .6, bright: 1 },
  { name: 'f', vol: .8, bright: 1.4 },
  { name: 'ff', vol: 1, bright: 2 },
];

class Voice {
  constructor(ctx, out, noise, tone, midi, dyn) {
    Object.assign(this, { ctx, tone, midi, dyn });
    const t = ctx.currentTime, hz = midiHz(midi);
    const n = tone.harm.length + 1, im = new Float32Array(n);
    tone.harm.forEach((h, i) => { im[i + 1] = h; });
    const wave = ctx.createPeriodicWave(new Float32Array(n), im);

    this.amp = new GainNode(ctx, { gain: 0 });
    this.lp = new BiquadFilterNode(ctx, { type: 'lowpass', Q: .5, frequency: this.cutoff() * tone.open });
    this.lfo = new OscillatorNode(ctx, { frequency: 5.2 });
    this.vib = new GainNode(ctx, { gain: 0 });
    this.lfo.connect(this.vib);
    this.oscs = (tone.detune ? [-tone.detune / 2, tone.detune / 2] : [0]).map(d => {
      const o = new OscillatorNode(ctx, { periodicWave: wave, frequency: hz, detune: d });
      this.vib.connect(o.detune);
      o.connect(this.lp);
      return o;
    });
    this.sources = [...this.oscs, this.lfo];
    if (tone.breath) {
      const src = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
      src.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 900, Q: .6 }))
        .connect(new GainNode(ctx, { gain: tone.breath }))
        .connect(this.amp);
      this.sources.push(src);
    }
    this.lp.connect(this.amp).connect(out);
    this.sources.forEach(s => s.start(t));

    const lv = this.level();
    this.amp.gain.setTargetAtTime(lv, t, tone.attack);
    this.lp.frequency.setTargetAtTime(this.cutoff() * 1.25, t, tone.attack * 1.3);
    if (tone.decay) {
      this.amp.gain.setTargetAtTime(0, t + tone.attack * 5, tone.decay);
      this.lp.frequency.setTargetAtTime(this.cutoff() * .3, t + tone.attack * 5, tone.decay * .6);
    } else {
      this.amp.gain.setTargetAtTime(lv * .82, t + tone.attack * 4, .09);
      this.lp.frequency.setTargetAtTime(this.cutoff(), t + tone.attack * 4, .1);
    }
    this.vib.gain.setTargetAtTime(tone.vib, t + .35, .25);
  }
  level() { return this.tone.gain * DYNAMICS[this.dyn].vol * .5 / Math.sqrt(this.tone.detune ? 2 : 1); }
  cutoff() {
    const hz = midiHz(this.midi) * this.tone.cut * DYNAMICS[this.dyn].bright;
    return Math.min(Math.max(hz, 260), 14000);
  }
  settle(dip) { // 鳴らしたまま高さや強さを変えたとき、落ち着く先を引き直す
    const t = this.ctx.currentTime, g = this.amp.gain, f = this.lp.frequency;
    g.cancelScheduledValues(t);
    f.cancelScheduledValues(t);
    if (dip) g.setTargetAtTime(this.level() * .5, t, .008);
    g.setTargetAtTime(this.level() * .82, t + (dip ? .025 : 0), .02);
    f.setTargetAtTime(this.cutoff(), t, .02);
  }
  slur(midi, dip) {
    this.midi = midi;
    const t = this.ctx.currentTime;
    this.oscs.forEach(o => o.frequency.setTargetAtTime(midiHz(midi), t, .009));
    this.settle(dip);
  }
  setDyn(dyn) { this.dyn = dyn; if (!this.tone.decay) this.settle(false); }
  stop() {
    const t = this.ctx.currentTime, r = this.tone.release;
    this.amp.gain.cancelScheduledValues(t);
    this.amp.gain.setTargetAtTime(0, t, r);
    this.sources.forEach(s => s.stop(t + r * 9));
    this.sources[0].onended = () => this.amp.disconnect();
  }
}

class Synth {
  constructor(ctx = new AudioContext({ latencyHint: 'interactive' })) {
    this.ctx = ctx;
    this.voice = null;
    const len = ctx.sampleRate * 1.4 | 0;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
    }
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    this.bus = new GainNode(ctx);
    this.master = new GainNode(ctx, { gain: .7 });
    this.meter = new AnalyserNode(ctx, { fftSize: 1024 });
    const limit = new DynamicsCompressorNode(ctx, { threshold: -8, ratio: 12, attack: .003, release: .15 });
    this.bus.connect(this.master);
    this.bus.connect(new ConvolverNode(ctx, { buffer: ir })).connect(new GainNode(ctx, { gain: .22 })).connect(this.master);
    this.bus.connect(this.meter);
    this.master.connect(limit).connect(ctx.destination);
  }
  setVolume(v) { this.master.gain.setTargetAtTime(v * v * 1.6, this.ctx.currentTime, .02); }
  attack(tone, midi, dyn) {
    this.release();
    this.voice = new Voice(this.ctx, this.bus, this.noise, tone, midi, dyn);
  }
  move(midi, dip) { // 息を切らずに次の音へ。減衰する音色は弾き直す
    const v = this.voice;
    if (!v || v.midi === midi) return;
    if (v.tone.decay) this.attack(v.tone, midi, v.dyn);
    else v.slur(midi, dip);
  }
  setDyn(d) { this.voice?.setDyn(d); }
  release() { this.voice?.stop(); this.voice = null; }
}
