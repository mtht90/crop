import type { PianoSound } from './audio.ts';
import type { PedalPoint, Song } from './music/types.ts';

const LEAD = 2.6; // 最初の音符が落ちてくるのを待つ秒数

/** その時刻のペダルの深さ */
export function pedalAt(list: PedalPoint[], t: number): number {
  let lo = 0; let hi = list.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].t <= t) lo = m + 1; else hi = m; }
  if (!lo) return 0;
  const a = list[lo - 1];
  const b = list[lo];
  // 次の点までが近いときは、あいだをなめらかにつなぐ
  return b && b.t - a.t < 0.12 ? a.v + ((b.v - a.v) * (t - a.t)) / Math.max(b.t - a.t, 1e-4) : a.v;
}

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
  private foot = 0;
  private timer = 0;

  load(song: Song) {
    this.stop();
    this.song = song;
    this.pos = -LEAD;
  }

  /** 弾き方を変えて曲の長さが変わったときに、同じところから続ける */
  stretch(ratio: number) {
    if (this.pos > 0) this.pos *= ratio;
    this.refresh();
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
    const p = this.song!.pedal;
    this.foot = p.findIndex((x) => x.t >= this.pos);
    if (this.foot < 0) this.foot = p.length;
    const now = pedalAt(p, this.pos);
    if (now > 0) this.sound!.pedal({ t: this.pos, v: now }, now, this.base);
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
      if (parts[n.part].on) this.sound!.play(n, at, (n.soundEnd - n.t) / this.rate, pedalAt(this.song!.pedal, n.end));
      this.next++;
    }
    const p = this.song!.pedal;
    while (this.foot < p.length) {
      const at = this.base + (p[this.foot].t - this.basePos) / this.rate;
      if (at > ahead) break;
      this.sound!.pedal(p[this.foot], p[this.foot - 1]?.v ?? 0, at);
      this.foot++;
    }
    if (this.heardPos() > duration + 4) { this.stop(); this.pos = duration; this.onEnd(); }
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
