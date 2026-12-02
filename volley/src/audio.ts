// 効果音(OpenGameArt の CC0 素材)
const BASE = import.meta.env.BASE_URL;
const NAMES = ['bump', 'set', 'spike', 'thud', 'whistle', 'applause', 'crowd'] as const;
export type Sfx = (typeof NAMES)[number];

export class Audio {
  ctx: AudioContext | null = null;
  private bufs = new Map<Sfx, AudioBuffer>();
  private master: GainNode | null = null;
  private crowdSrc: AudioBufferSourceNode | null = null;
  muted = false;

  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    await Promise.all(NAMES.map(async (n) => {
      try {
        const res = await fetch(`${BASE}assets/audio/${n}.mp3`);
        this.bufs.set(n, await this.ctx!.decodeAudioData(await res.arrayBuffer()));
      } catch { /* 音が無くても遊べる */ }
    }));
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 1;
  }

  play(n: Sfx, vol = 1, rate = 1) {
    const b = this.bufs.get(n);
    if (!this.ctx || !b || !this.master) return;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    s.connect(g).connect(this.master);
    s.start();
  }

  crowd(on: boolean) {
    if (!this.ctx || !this.master) return;
    if (on && !this.crowdSrc) {
      const b = this.bufs.get('crowd');
      if (!b) return;
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0.18;
      s.connect(g).connect(this.master);
      s.start();
      this.crowdSrc = s;
    } else if (!on && this.crowdSrc) {
      this.crowdSrc.stop();
      this.crowdSrc = null;
    }
  }
}
