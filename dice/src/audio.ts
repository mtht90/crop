// 効果音と BGM(出典は README)
import { store } from './store';
const BASE = import.meta.env.BASE_URL;
const SFX = ['dice_roll', 'pop', 'coin', 'coins', 'coin_lose', 'click', 'accept', 'cancel', 'star_get', 'applause', 'shimmer',
  'item_get', 'fanfare', 'lucky', 'buy', 'turn', 'warp', 'magic', 'heal', 'step', 'jump', 'boom', 'tick', 'cheer'] as const;
export type Sfx = (typeof SFX)[number];
export type Bgm = 'title' | 'board' | 'shop' | 'last' | 'result';

class AudioSys {
  ctx: AudioContext | null = null;
  private bufs = new Map<string, AudioBuffer>();
  private sfxGain!: GainNode;
  private bgmGain!: GainNode;
  private master!: GainNode;
  private bgmSrc: { src: AudioBufferSourceNode; g: GainNode; name: Bgm } | null = null;
  private wantBgm: Bgm | null = null;
  muted = store.get('dp.muted') === '1';
  bgmVol = 0.42;

  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.master);
    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = this.bgmVol;
    this.bgmGain.connect(this.master);
    // 効果音を先に、BGM は後から
    await Promise.all(SFX.map((n) => this.load(n)));
    if (this.wantBgm) this.bgm(this.wantBgm);
  }

  private async load(n: string) {
    if (this.bufs.has(n) || !this.ctx) return;
    try {
      const res = await fetch(`${BASE}assets/audio/${n}.mp3`);
      this.bufs.set(n, await this.ctx.decodeAudioData(await res.arrayBuffer()));
    } catch { /* 音が無くても遊べる */ }
  }

  setMuted(m: boolean) {
    this.muted = m;
    store.set('dp.muted', m ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  play(n: Sfx, vol = 1, rate = 1, delay = 0) {
    const b = this.bufs.get(n);
    if (!this.ctx || !b) return;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.connect(g).connect(this.sfxGain);
    s.start(this.ctx.currentTime + delay);
  }

  // BGM を切り替える(クロスフェード)
  async bgm(name: Bgm | null) {
    this.wantBgm = name;
    if (!this.ctx) return;
    if (this.bgmSrc?.name === name) return;
    const t = this.ctx.currentTime;
    if (this.bgmSrc) {
      const old = this.bgmSrc;
      old.g.gain.setTargetAtTime(0, t, 0.35);
      setTimeout(() => { try { old.src.stop(); } catch { /* 済み */ } }, 1800);
      this.bgmSrc = null;
    }
    if (!name) return;
    await this.load('bgm_' + name);
    if (this.wantBgm !== name || this.bgmSrc) return;
    const b = this.bufs.get('bgm_' + name);
    if (!b) return;
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, this.ctx.currentTime, 0.4);
    src.connect(g).connect(this.bgmGain);
    src.start();
    this.bgmSrc = { src, g, name };
  }
  // 一時的に BGM を小さくする(ジングル中など)
  duck(sec: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(t);
    this.bgmGain.gain.setTargetAtTime(this.bgmVol * 0.25, t, 0.08);
    this.bgmGain.gain.setTargetAtTime(this.bgmVol, t + sec, 0.4);
  }
}

export const audio = new AudioSys();
