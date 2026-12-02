// BGMと効果音。ファイルがなければ鳴らさない
import { assetUrl, exists, type GameConfig } from './config';

export class Audio2 {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private available = new Map<string, string>();
  private bgm: HTMLAudioElement | null = null;
  private bgmKey = '';
  volume = 0.7;

  async init(cfg: GameConfig) {
    await Promise.all(
      Object.entries(cfg.audio).map(async ([k, f]) => {
        if (await exists(f)) this.available.set(k, f);
      }),
    );
  }

  /** ユーザー操作の後に呼ぶ(ブラウザの自動再生制限のため) */
  async unlock() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    await Promise.all(
      [...this.available].filter(([k]) => !k.startsWith('bgm')).map(async ([k, f]) => {
        try {
          const data = await (await fetch(assetUrl(f))).arrayBuffer();
          this.buffers.set(k, await this.ctx!.decodeAudioData(data));
        } catch {
          /* 読めない音は鳴らさない */
        }
      }),
    );
  }

  se(key: string, vol = 1) {
    const b = this.buffers.get(key);
    if (!b || !this.ctx) return;
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    g.gain.value = vol * this.volume;
    src.buffer = b;
    src.connect(g).connect(this.ctx.destination);
    src.start();
  }

  playBgm(key: string) {
    if (this.bgmKey === key) return;
    const f = this.available.get(key);
    this.stopBgm();
    if (!f) return;
    this.bgmKey = key;
    this.bgm = new Audio(assetUrl(f));
    this.bgm.loop = true;
    this.bgm.volume = 0.45 * this.volume;
    this.bgm.play().catch(() => {});
  }

  stopBgm() {
    this.bgm?.pause();
    this.bgm = null;
    this.bgmKey = '';
  }
}
