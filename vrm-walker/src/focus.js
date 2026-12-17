// タイマー・ポモドーロ・休憩のおしらせ(メインプロセス側)。
// 時間はここで数えて、パネルとキャラには「いつ終わるか」を送る(表示はそれぞれがなめらかに数える)。
const { EventEmitter } = require('events');

const MIN = 60 * 1000;

class Focus extends EventEmitter {
  constructor(opts) {
    super();
    this.opts = { pomoWork: 25, pomoBreak: 5, pomoLong: 15, breakEvery: 60, ...opts };
    this.t = null; // 動いているタイマー
    this.active = 0; // 休まずに操作している時間(ミリ秒)
    this.lastPoll = Date.now();
    this.remindedAt = 0;
    this.loop = setInterval(() => this.tick(), 250);
  }

  setOptions(o) {
    Object.assign(this.opts, o);
  }

  // ---------- タイマー ----------
  start(minutes, label = '') {
    const total = Math.max(1, Math.round(minutes * 60)) * 1000;
    this.t = { kind: 'timer', phase: 'work', label, total, endAt: Date.now() + total, paused: false, remain: total, round: 0 };
    this.changed('start');
  }
  startPomo() {
    const total = this.opts.pomoWork * MIN;
    this.t = { kind: 'pomo', phase: 'work', label: '集中', total, endAt: Date.now() + total, paused: false, remain: total, round: 1 };
    this.changed('start');
  }
  pause() {
    const t = this.t;
    if (!t || t.paused) return;
    t.remain = Math.max(0, t.endAt - Date.now());
    t.paused = true;
    this.changed('pause');
  }
  resume() {
    const t = this.t;
    if (!t || !t.paused) return;
    t.endAt = Date.now() + t.remain;
    t.paused = false;
    this.changed('resume');
  }
  stop() {
    if (!this.t) return;
    this.t = null;
    this.changed('stop');
  }
  // ポモドーロの今の区切りを飛ばす
  skip() {
    if (this.t?.kind === 'pomo') this.finishPhase(true);
  }
  addMinutes(m) {
    const t = this.t;
    if (!t) return;
    const add = m * MIN;
    t.total = Math.max(MIN, t.total + add);
    if (t.paused) t.remain = Math.max(1000, t.remain + add);
    else t.endAt = Math.max(Date.now() + 1000, t.endAt + add);
    this.changed('adjust');
  }

  finishPhase(skipped = false) {
    const t = this.t;
    if (t.kind === 'timer') {
      this.t = null;
      this.emit('event', { kind: 'timer-done', label: t.label, minutes: Math.round(t.total / MIN) });
      this.changed('done');
      return;
    }
    // ポモドーロ: 集中 → 休憩 → 集中 …(4 回ごとに長めの休憩)
    if (t.phase === 'work') {
      if (!skipped) this.emit('event', { kind: 'pomo-work-done', round: t.round, minutes: Math.round(t.total / MIN) });
      const long = t.round % 4 === 0;
      const total = (long ? this.opts.pomoLong : this.opts.pomoBreak) * MIN;
      Object.assign(t, { phase: 'break', label: long ? 'ながめの休憩' : '休憩', total, endAt: Date.now() + total, remain: total, paused: false });
    } else {
      if (!skipped) this.emit('event', { kind: 'pomo-break-done', round: t.round });
      const total = this.opts.pomoWork * MIN;
      Object.assign(t, { phase: 'work', label: '集中', round: t.round + 1, total, endAt: Date.now() + total, remain: total, paused: false });
    }
    this.active = 0;
    this.changed('phase');
  }

  // ---------- 休憩のおしらせ ----------
  // idleSec: パソコンが操作されていない秒数
  pollIdle(idleSec) {
    const now = Date.now();
    const dt = Math.min(now - this.lastPoll, 10000);
    this.lastPoll = now;
    if (idleSec >= 5 * 60) {
      this.active = 0; // 5 分離れていたら、休んだことにする
      return;
    }
    if (idleSec < 60) this.active += dt;
    const every = this.opts.breakEvery * MIN;
    if (!every || this.t?.kind === 'pomo') return;
    if (this.active >= every && now - this.remindedAt > 10 * MIN) {
      this.remindedAt = now;
      this.active = 0;
      this.emit('event', { kind: 'break-remind', minutes: this.opts.breakEvery });
    }
  }

  tick() {
    const t = this.t;
    if (t && !t.paused && Date.now() >= t.endAt) this.finishPhase();
  }

  snapshot() {
    const t = this.t;
    return t ? { ...t, now: Date.now() } : null;
  }
  changed(why) {
    this.emit('change', this.snapshot(), why);
  }
  dispose() {
    clearInterval(this.loop);
  }
}

module.exports = { Focus };
