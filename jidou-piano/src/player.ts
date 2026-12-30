import type { PianoSound } from './audio.ts';
import type { Song } from './music/types.ts';

const LEAD = 2.6; // 最初の音符が落ちてくるのを待つ秒数

/** 曲のどこを演奏しているかを、音の時計に合わせて進める */
export class Player {
  song: Song | null = null;
  playing = false;
  rate = 1;
  sound: PianoSound | null = null;
  onEnd: () => void = () => {};
  private pos = -LEAD;
  private base = 0; // sound の時計で、base の時刻に曲の basePos を演奏する
  private basePos = 0;
  private next = 0;
  private timer = 0;

  load(song: Song) {
    this.stop();
    this.song = song;
    this.pos = -LEAD;
  }

  get position() { return this.pos; }

  play() {
    if (!this.song || !this.sound || this.playing) return;
    if (this.pos >= this.song.duration) this.pos = -LEAD;
    this.playing = true;
    this.anchor();
    this.timer = window.setInterval(() => this.schedule(), 40);
    this.schedule();
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    this.sound?.silence();
  }

  seek(p: number) {
    if (!this.song) return;
    this.pos = Math.min(this.song.duration, Math.max(-LEAD, p));
    if (this.playing) { this.sound!.silence(); this.anchor(); this.schedule(); }
  }

  setRate(r: number) {
    if (this.playing) { this.sync(); this.rate = r; this.sound!.silence(); this.anchor(); this.schedule(); } else this.rate = r;
  }

  /** 強さやペダル、弾くパートを変えたあとに呼ぶ */
  refresh() { if (this.playing) { this.sound!.silence(); this.anchor(); this.schedule(); } }

  private anchor() {
    this.base = this.sound!.ctx.currentTime + 0.06;
    this.basePos = this.pos;
    const n = this.song!.notes;
    let lo = 0; let hi = n.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (n[m].t < this.pos - 0.001) lo = m + 1; else hi = m; }
    this.next = lo;
  }

  private schedule() {
    if (!this.playing) return;
    // 画面が隠れるとタイマーが 1 秒に 1 回まで遅くなるので、そのぶん先まで予約する
    const ahead = this.sound!.ctx.currentTime + (document.hidden ? 2.5 : 0.25);
    const { notes, parts, duration } = this.song!;
    while (this.next < notes.length) {
      const n = notes[this.next];
      const at = this.base + (n.t - this.basePos) / this.rate;
      if (at > ahead) break;
      if (parts[n.part].on) this.sound!.play(n, at, (n.soundEnd - n.t) / this.rate);
      this.next++;
    }
    if (this.heardPos() > duration + 2.2) { this.stop(); this.pos = duration; this.onEnd(); }
  }

  private heardPos() {
    return Math.max(this.basePos, this.basePos + (this.sound!.heard - this.base) * this.rate);
  }
  private sync() { this.pos = this.heardPos(); }

  /** 毎フレーム呼ぶ。音の時計は粗く進むことがあるので、画面の時計でなめらかにつなぐ */
  tick(dt: number): number {
    if (!this.playing) return this.pos;
    const before = this.pos;
    this.sync();
    if (this.sound!.ctx.state !== 'running') return this.pos;
    const guess = before + dt * this.rate;
    const diff = this.pos - guess;
    if (Math.abs(diff) < 0.08) this.pos = Math.max(this.basePos, guess + diff * 0.15);
    return this.pos;
  }
}
