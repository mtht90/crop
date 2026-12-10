// 効果音と BGM(Web Audio)。スマホは最初のタップまで音が出せないので unlock() で起こす
import { url } from './assets';

const SFX = [
  'hit1', 'hit2', 'hit3', 'hit4', 'slash1', 'slash2', 'clash', 'magic1', 'magic2', 'fire', 'boom', 'boom_s', 'cannon',
  'pop', 'pop2', 'coin', 'levelup', 'powerup', 'error', 'click', 'switch', 'mdie', 'mdie2', 'slime', 'roar', 'basehit',
  'gong', 'boing', 'blade', 'gem', 'jingle_win', 'jingle_lose', 'jingle_clear',
] as const;
export type Sfx = (typeof SFX)[number];

class AudioSys {
  ctx: AudioContext | null = null;
  private buf = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private sfxGain!: GainNode;
  private bgmGain!: GainNode;
  private bgmSrc: AudioBufferSourceNode | null = null;
  private bgmName = '';
  private last = new Map<string, number>();
  vol = { bgm: 0.55, sfx: 0.8 };

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      // 全体を軽くまとめる(音割れ防止)
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      this.sfxGain.connect(comp);
      this.bgmGain.connect(comp);
      comp.connect(this.ctx.destination);
      this.applyVol();
      for (const s of SFX) void this.load(s);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  applyVol() {
    if (!this.ctx) return;
    this.sfxGain.gain.value = this.vol.sfx;
    this.bgmGain.gain.value = this.vol.bgm * 0.7;
  }
  private load(name: string): Promise<AudioBuffer | null> {
    let p = this.loading.get(name);
    if (!p) {
      p = fetch(url(`assets/audio/${name}.mp3`))
        .then((r) => r.arrayBuffer())
        .then((a) => this.ctx!.decodeAudioData(a))
        .then((b) => { this.buf.set(name, b); return b; })
        .catch(() => null);
      this.loading.set(name, p);
    }
    return p;
  }
  play(name: Sfx, o: { vol?: number; rate?: number; jitter?: number } = {}) {
    if (!this.ctx) return;
    const b = this.buf.get(name);
    if (!b) return;
    // 同じ音が一瞬に重なりすぎないように
    const now = this.ctx.currentTime;
    const l = this.last.get(name) ?? -1;
    if (now - l < 0.035) return;
    this.last.set(name, now);
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    const j = o.jitter ?? 0.06;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * j);
    const g = this.ctx.createGain();
    g.gain.value = o.vol ?? 1;
    src.connect(g).connect(this.sfxGain);
    src.start();
  }
  async bgm(name: string | null, fade = 0.8) {
    if (!this.ctx) { this.bgmName = name ?? ''; return; }
    if (name === this.bgmName && this.bgmSrc) return;
    this.bgmName = name ?? '';
    const old = this.bgmSrc;
    if (old) {
      const g = (old as unknown as { _g: GainNode })._g;
      g.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 4);
      setTimeout(() => { try { old.stop(); } catch { /* 済み */ } }, fade * 1000 + 200);
      this.bgmSrc = null;
    }
    if (!name) return;
    const b = await this.load(`bgm_${name}`);
    if (!b || this.bgmName !== name) return;
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, this.ctx.currentTime, fade / 4);
    src.connect(g).connect(this.bgmGain);
    (src as unknown as { _g: GainNode })._g = g;
    src.start();
    this.bgmSrc = src;
  }
  // BGM を少しだけ下げる(ジングル中など)
  duck(on: boolean) {
    if (!this.ctx || !this.bgmSrc) return;
    const g = (this.bgmSrc as unknown as { _g: GainNode })._g;
    g.gain.setTargetAtTime(on ? 0.15 : 1, this.ctx.currentTime, 0.2);
  }
  resumeBgmIfNeeded() {
    if (this.ctx && this.bgmName && !this.bgmSrc) void this.bgm(this.bgmName);
  }
}
export const audio = new AudioSys();
// ページを開いた直後に BGM を指定されていたら、最初のタップで鳴らす
export function setPendingBgm(name: string) { void audio.bgm(name); }
