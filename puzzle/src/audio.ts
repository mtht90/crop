// 効果音・BGM(OpenGameArt の CC0 素材。public/audio/CREDITS.md 参照)
const BASE = import.meta.env.BASE_URL;
const SFX = ['pop', 'link', 'bomb', 'fever', 'skill', 'timeup', 'coin', 'click', 'gacha', 'levelup', 'start'] as const;
export type Sfx = (typeof SFX)[number];
const MUSIC = ['bgm_home', 'bgm_game'] as const;
export type Music = (typeof MUSIC)[number];

class AudioMan {
  ctx: AudioContext | null = null;
  private bufs = new Map<string, AudioBuffer>();
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private music: { name: Music; src: AudioBufferSourceNode } | null = null;
  private wantMusic: Music | null = null;
  private lastPlay = new Map<string, number>();
  muted = false;

  /** 最初のタップで呼ぶ(ブラウザは操作があるまで音を出せない) */
  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    const master = this.ctx.createGain();
    master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.8;
    this.sfxGain.connect(master);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.35;
    this.musicGain.connect(master);
    this.setMuted(this.muted);
    const load = async (n: string) => {
      try {
        const res = await fetch(`${BASE}audio/${n}.mp3`);
        if (!res.ok) return;
        this.bufs.set(n, await this.ctx!.decodeAudioData(await res.arrayBuffer()));
      } catch { /* 音が無くても遊べる */ }
    };
    await Promise.all(SFX.map(load));
    await Promise.all(MUSIC.map(load));
    if (this.wantMusic) this.playMusic(this.wantMusic);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) (this.sfxGain.gain.value = m ? 0 : 0.8), (this.musicGain.gain.value = m ? 0 : 0.35);
  }

  play(n: Sfx, opt: { rate?: number; vol?: number; minGap?: number } = {}) {
    const b = this.bufs.get(n);
    if (!this.ctx || !b || this.muted) return;
    const now = this.ctx.currentTime;
    if (opt.minGap && now - (this.lastPlay.get(n) ?? -1) < opt.minGap) return;
    this.lastPlay.set(n, now);
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = opt.rate ?? 1;
    const g = this.ctx.createGain();
    g.gain.value = opt.vol ?? 1;
    s.connect(g).connect(this.sfxGain);
    s.start();
  }

  playMusic(n: Music, rate = 1) {
    this.wantMusic = n;
    if (!this.ctx) return;
    if (this.music?.name === n) {
      this.music.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.1);
      return;
    }
    this.stopMusic();
    this.wantMusic = n;
    const b = this.bufs.get(n);
    if (!b) return;
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(this.musicGain);
    s.start();
    this.music = { name: n, src: s };
  }

  stopMusic() {
    this.wantMusic = null;
    try { this.music?.src.stop(); } catch { /* 停止済み */ }
    this.music = null;
  }
}

export const audio = new AudioMan();
