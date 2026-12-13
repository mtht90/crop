// 抑揚と長さを手で直すエディター
// 横は時間、縦は半音。辞書と規則で決めた高さ(灰色の点線)の上に、手で直した高さ(だいだい色)を重ねて見せる。
// 直したものは「拍の番号 + 拍の中の割合」で持つので、長さを変えても描いた線は拍についてくる。
import { posToTime, timeToPos, type ProsodyEdit, type Utterance } from './articulate';
import type { Mora } from './lang/ja/kana';

export interface EditSource {
  /** 手直しを覚えておくための名前(読みと、話す・歌うの別) */
  key: string;
  morae: Mora[];
  /** 基準の高さ(MIDI ノート番号)。縦の目盛りの音名に使う */
  pitch: number;
  /** 手直しをかけた計画(音は計算しない) */
  plan: (e: ProsodyEdit) => Utterance;
}

type Tool = 'move' | 'draw' | 'erase';
const NAMES = ['ド', 'ド#', 'レ', 'レ#', 'ミ', 'ファ', 'ファ#', 'ソ', 'ソ#', 'ラ', 'ラ#', 'シ'];
const midiName = (m: number) => `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
const STORE = 'koe.prosodyEdits.v1';
const LABEL_H = 22; // 下の拍の名前の帯
const PAD_L = 40; // 左の音名の帯

const clone = (e: ProsodyEdit): ProsodyEdit => ({ len: [...(e.len ?? [])], semi: [...(e.semi ?? [])], draw: (e.draw ?? []).map((l) => l.map((p) => [p[0], p[1]] as [number, number])) });
const isEmpty = (e: ProsodyEdit) => !(e.len?.some((v) => v !== 1) || e.semi?.some((v) => v !== 0) || e.draw?.length);

export class PitchEditor {
  private src: EditSource | null = null;
  private edit: ProsodyEdit = { len: [], semi: [], draw: [] };
  private undo: ProsodyEdit[] = [];
  private auto: Utterance | null = null;
  private cur: Utterance | null = null;
  private tool: Tool = 'move';
  private sel = -1;
  private yMin = -8;
  private yMax = 8;
  private playT = -1;
  private stroke: [number, number][] | null = null;
  private drag: null | { kind: 'semi'; i: number; y0: number; semi0: number; mean0: number } | { kind: 'len'; i: number; d0: number; L0: number; start: number } | { kind: 'erase'; p0: number; p1: number } = null;
  private dpr = 1;
  private saveTimer = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private info: HTMLElement,
    private snapEl: HTMLInputElement,
    private onPlay: () => void,
  ) {
    canvas.tabIndex = 0;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', (e) => this.up(e));
    canvas.addEventListener('dblclick', (e) => this.dbl(e));
    canvas.addEventListener('keydown', (e) => this.key(e));
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  /** 今の文を見せる(同じ文の手直しが残っていれば読みこむ) */
  setSource(src: EditSource) {
    const same = this.src?.key === src.key;
    this.src = src;
    if (!same) {
      this.edit = this.load(src.key, src.morae.length);
      this.undo = [];
      this.sel = -1;
    }
    this.replan(true);
  }

  /** 今の文に手直しがあれば返す */
  editFor(key: string): ProsodyEdit | undefined {
    if (this.src?.key === key) return isEmpty(this.edit) ? undefined : clone(this.edit);
    const e = this.load(key, -1);
    return isEmpty(e) ? undefined : e;
  }

  setTool(t: Tool) { this.tool = t; this.canvas.style.cursor = t === 'move' ? 'default' : 'crosshair'; }

  /** 再生中の位置(秒、止まっていれば -1) */
  setPlayhead(t: number) {
    if (Math.abs(t - this.playT) < 0.004) return;
    this.playT = t;
    this.draw();
  }

  undoLast() {
    const e = this.undo.pop();
    if (!e) return;
    this.edit = e;
    this.changed();
  }

  /** この文の手直しをすべて消す */
  clear() {
    if (!this.src) return;
    this.push();
    this.edit = { len: [], semi: [], draw: [] };
    this.changed();
  }

  // ---------- 内部 ----------
  private push() {
    this.undo.push(clone(this.edit));
    if (this.undo.length > 100) this.undo.shift();
  }

  private changed(full = true) {
    this.replan(full);
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), 300);
  }

  private replan(fitY: boolean) {
    if (!this.src) return;
    this.auto = this.src.plan({ len: this.edit.len });
    this.cur = this.src.plan(this.edit);
    if (fitY) {
      let lo = Infinity, hi = -Infinity;
      for (const u of [this.auto, this.cur]) for (const v of this.voicedSemis(u)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (!isFinite(lo)) { lo = -6; hi = 6; }
      const mid = (lo + hi) / 2, half = Math.max(7, (hi - lo) / 2 + 3);
      this.yMin = Math.floor(mid - half);
      this.yMax = Math.ceil(mid + half);
    }
    this.draw();
    this.showInfo();
  }

  /** 声の出ている拍(区切り以外)の中の半音の値 */
  private *voicedSemis(u: Utterance) {
    const base = this.baseHz();
    for (let i = 0; i < u.timing.length; i++) {
      if (this.src!.morae[i]?.kind === 'pause') continue;
      const a = Math.floor(u.timing[i].start / u.f0Step), b = Math.ceil(u.timing[i].end / u.f0Step);
      for (let k = a; k < b && k < u.f0Plan.length; k += 2) yield 12 * Math.log2(u.f0Plan[k] / base);
    }
  }

  private baseHz() { return 440 * Math.pow(2, ((this.src?.pitch ?? 60) - 69) / 12); }

  private semiAt(u: Utterance, t: number) {
    const k = Math.max(0, Math.min(u.f0Plan.length - 1, Math.round(t / u.f0Step)));
    return 12 * Math.log2(u.f0Plan[k] / this.baseHz());
  }

  /** 拍の母音の部分の平均の高さ(半音) */
  private moraMean(u: Utterance, i: number) {
    const tm = u.timing[i];
    const a = tm.vowelOn ?? tm.start;
    let s = 0, n = 0;
    for (let t = a; t < tm.end; t += u.f0Step) { s += this.semiAt(u, t); n++; }
    return n ? s / n : this.semiAt(u, (tm.start + tm.end) / 2);
  }

  // 座標
  private get W() { return this.canvas.clientWidth; }
  private get H() { return this.canvas.clientHeight; }
  private dur() { return this.cur ? this.cur.duration : 1; }
  private xOf(t: number) { return PAD_L + (t / this.dur()) * (this.W - PAD_L - 6); }
  private tOf(x: number) { return ((x - PAD_L) / (this.W - PAD_L - 6)) * this.dur(); }
  private yOf(v: number) { return 6 + ((this.yMax - v) / (this.yMax - this.yMin)) * (this.H - LABEL_H - 12); }
  private vOf(y: number) { return this.yMax - ((y - 6) / (this.H - LABEL_H - 12)) * (this.yMax - this.yMin); }

  private moraAt(t: number) {
    const tm = this.cur?.timing ?? [];
    for (let i = 0; i < tm.length; i++) if (t >= tm[i].start && t < tm[i].end) return i;
    return -1;
  }

  private snapV(v: number) {
    if (!this.snapEl.checked) return Math.round(v * 20) / 20;
    return Math.round(v + (this.src?.pitch ?? 0)) - (this.src?.pitch ?? 0);
  }

  private local(e: PointerEvent | MouseEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down(e: PointerEvent) {
    if (!this.cur || !this.src) return;
    this.canvas.focus();
    const { x, y } = this.local(e);
    const t = this.tOf(x);
    const tm = this.cur.timing;
    this.canvas.setPointerCapture(e.pointerId);
    if (this.tool === 'draw') {
      this.push();
      const p = timeToPos(tm, t);
      this.stroke = [[p, this.snapV(this.vOf(y))]];
      this.draw();
      return;
    }
    if (this.tool === 'erase') {
      this.push();
      const p = timeToPos(tm, t);
      this.drag = { kind: 'erase', p0: p, p1: p };
      this.eraseRange(p, p);
      return;
    }
    // 下の帯で境目をつかむと長さ、それ以外は拍の高さ
    if (y > this.H - LABEL_H - 4) {
      let best = -1, bd = 8;
      for (let i = 0; i < tm.length; i++) {
        const d = Math.abs(this.xOf(tm[i].end) - x);
        if (d < bd) { bd = d; best = i; }
      }
      if (best >= 0) {
        this.push();
        this.sel = best;
        this.drag = { kind: 'len', i: best, d0: tm[best].end - tm[best].start, L0: this.edit.len![best] ?? 1, start: tm[best].start };
        this.showInfo();
        return;
      }
    }
    const i = this.moraAt(t);
    this.sel = i;
    if (i >= 0 && this.src.morae[i].kind !== 'pause') {
      this.push();
      this.drag = { kind: 'semi', i, y0: y, semi0: this.edit.semi![i] ?? 0, mean0: this.moraMean(this.cur, i) };
    }
    this.draw();
    this.showInfo();
  }

  private move(e: PointerEvent) {
    if (!this.cur) return;
    const { x, y } = this.local(e);
    if (this.stroke) {
      const p = timeToPos(this.cur.timing, this.tOf(x));
      const last = this.stroke[this.stroke.length - 1];
      if (Math.abs(p - last[0]) > 0.01) this.stroke.push([p, this.snapV(this.vOf(y))]);
      this.draw();
      return;
    }
    const d = this.drag;
    if (!d) {
      // 境目の上では、つかめることを見せる
      if (this.tool === 'move') {
        const near = y > this.H - LABEL_H - 4 && this.cur.timing.some((m) => Math.abs(this.xOf(m.end) - x) < 8);
        this.canvas.style.cursor = near ? 'ew-resize' : 'default';
      }
      return;
    }
    if (d.kind === 'semi') {
      const dv = this.vOf(y) - this.vOf(d.y0);
      const target = this.snapEl.checked ? Math.round(d.mean0 + dv + this.src!.pitch) - this.src!.pitch : d.mean0 + dv;
      this.setArr('semi', d.i, Math.round((d.semi0 + target - d.mean0) * 100) / 100, 0);
      this.changed(false);
    } else if (d.kind === 'len') {
      const nd = Math.max(0.02, this.tOf(x) - d.start);
      this.setArr('len', d.i, Math.max(0.2, Math.min(5, Math.round(d.L0 * (nd / d.d0) * 100) / 100)), 1);
      this.changed(false);
    } else {
      const p = timeToPos(this.cur.timing, this.tOf(x));
      d.p0 = Math.min(d.p0, p); d.p1 = Math.max(d.p1, p);
      this.eraseRange(d.p0, d.p1);
    }
  }

  private up(e: PointerEvent) {
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    if (this.stroke) {
      const s = this.stroke.sort((a, b) => a[0] - b[0]);
      this.stroke = null;
      if (s.length >= 2) {
        // 新しい線が重なるところの古い線は消す
        this.cutDrawn(s[0][0], s[s.length - 1][0]);
        this.edit.draw!.push(s);
      } else this.undo.pop();
      this.changed(false);
    }
    if (this.drag) { this.drag = null; this.changed(true); }
  }

  private dbl(e: MouseEvent) {
    if (!this.cur || this.tool !== 'move') return;
    const i = this.moraAt(this.tOf(this.local(e).x));
    if (i < 0) return;
    this.push();
    this.setArr('semi', i, 0, 0);
    this.setArr('len', i, 1, 1);
    const [a, b] = [i, i + 1];
    this.cutDrawn(a, b);
    this.changed(true);
  }

  private key(e: KeyboardEvent) {
    e.stopPropagation(); // 母音のキー操作と重ならないように
    if (!this.src || !this.cur) return;
    const n = this.src.morae.length;
    const step = e.shiftKey ? 1 : 0.1;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); this.undoLast(); return; }
    if (e.key === ' ') { e.preventDefault(); this.onPlay(); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      let i = this.sel;
      do { i += e.key === 'ArrowLeft' ? -1 : 1; } while (i >= 0 && i < n && this.src.morae[i].kind === 'pause');
      if (i >= 0 && i < n) { this.sel = i; this.draw(); this.showInfo(); }
      return;
    }
    const i = this.sel;
    if (i < 0) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      this.push();
      const v = (this.edit.semi![i] ?? 0) + (e.key === 'ArrowUp' ? step : -step);
      this.setArr('semi', i, Math.round(v * 100) / 100, 0);
      this.changed(false);
    } else if (e.key === ']' || e.key === '[') {
      e.preventDefault();
      this.push();
      const k = e.shiftKey ? 1.2 : 1.05;
      const v = (this.edit.len![i] ?? 1) * (e.key === ']' ? k : 1 / k);
      this.setArr('len', i, Math.max(0.2, Math.min(5, Math.round(v * 100) / 100)), 1);
      this.changed(true);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.push();
      this.setArr('semi', i, 0, 0);
      this.setArr('len', i, 1, 1);
      this.cutDrawn(i, i + 1);
      this.changed(true);
    }
  }

  private setArr(k: 'semi' | 'len', i: number, v: number, def: number) {
    const a = (this.edit[k] ??= []);
    while (a.length <= i) a.push(def);
    a[i] = v;
  }

  /** 描いた線のうち、[p0, p1] に入る部分を消す(線は二つに分かれることもある) */
  private cutDrawn(p0: number, p1: number) {
    const out: [number, number][][] = [];
    for (const l of this.edit.draw ?? []) {
      let part: [number, number][] = [];
      for (const pt of l) {
        if (pt[0] >= p0 && pt[0] <= p1) { if (part.length >= 2) out.push(part); part = []; }
        else part.push(pt);
      }
      if (part.length >= 2) out.push(part);
    }
    this.edit.draw = out;
  }

  private eraseRange(p0: number, p1: number) {
    this.cutDrawn(p0 - 0.05, p1 + 0.05);
    this.changed(false);
  }

  private showInfo() {
    const i = this.sel, u = this.cur, m = this.src?.morae[i];
    if (!u || !m || i < 0) {
      this.info.textContent = this.src ? '拍をドラッグで上下(高さ)、下の帯の境目を左右(長さ)。ダブルクリックでその拍を元に戻す。' : '';
      return;
    }
    const tm = u.timing[i];
    const semi = this.edit.semi?.[i] ?? 0, L = this.edit.len?.[i] ?? 1;
    if (m.kind === 'pause') {
      this.info.textContent = `区切り・長さ ×${L.toFixed(2)}(${((tm.end - tm.start) * 1000).toFixed(0)} ms)。下の帯の境目で長さを変えられます`;
      return;
    }
    const mean = this.moraMean(u, i) + this.src!.pitch;
    const near = Math.round(mean);
    const cents = Math.round((mean - near) * 100);
    this.info.textContent = `「${m.kana}」 高さ ${semi >= 0 ? '+' : ''}${semi.toFixed(2)} 半音(${midiName(near)} ${cents >= 0 ? '+' : ''}${cents} セント)・長さ ×${L.toFixed(2)}(${((tm.end - tm.start) * 1000).toFixed(0)} ms)`;
  }

  private draw() {
    const c = this.canvas, W = this.W, H = this.H;
    if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr) || dpr !== this.dpr) {
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); this.dpr = dpr;
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#0d1117';
    g.fillRect(0, 0, W, H);
    const u = this.cur, a = this.auto, src = this.src;
    if (!u || !a || !src) {
      g.fillStyle = '#8b949e'; g.font = '12px system-ui'; g.textAlign = 'center';
      g.fillText('「しゃべる」か「うたう」を押すと、ここに声の高さが出ます', W / 2, H / 2);
      return;
    }
    // 半音の目盛り(ドは強く)
    g.font = '10px system-ui'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let v = Math.ceil(this.yMin); v <= this.yMax; v++) {
      const midi = v + src.pitch, y = this.yOf(v), isC = ((midi % 12) + 12) % 12 === 0;
      const black = [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
      g.fillStyle = black ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.0)';
      const h = Math.abs(this.yOf(v - 0.5) - this.yOf(v + 0.5));
      g.fillRect(PAD_L, y - h / 2, W - PAD_L, h);
      g.strokeStyle = isC ? '#30363d' : '#1c2128';
      g.beginPath(); g.moveTo(PAD_L, y); g.lineTo(W, y); g.stroke();
      if (isC || (this.yMax - this.yMin <= 16 && !black)) { g.fillStyle = isC ? '#8b949e' : '#484f58'; g.fillText(midiName(midi), PAD_L - 4, y); }
    }
    // 拍の境目と名前
    const tm = u.timing;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '12px system-ui';
    for (let i = 0; i < tm.length; i++) {
      const x0 = this.xOf(tm[i].start), x1 = this.xOf(tm[i].end), m = src.morae[i];
      if (m.kind === 'pause') { g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(x0, 0, x1 - x0, H - LABEL_H); }
      if (i === this.sel) { g.fillStyle = 'rgba(31,111,235,0.12)'; g.fillRect(x0, 0, x1 - x0, H); }
      g.strokeStyle = '#21262d';
      g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0, H); g.stroke();
      const lenEd = (this.edit.len?.[i] ?? 1) !== 1;
      g.fillStyle = m.kind === 'pause' ? '#484f58' : i === this.sel ? '#fff' : '#c9d1d9';
      if (x1 - x0 > 9) g.fillText(m.kind === 'pause' ? '·' : m.kana, (x0 + x1) / 2, H - LABEL_H / 2);
      // 境目のつまみ
      g.fillStyle = lenEd ? '#d29922' : '#30363d';
      g.fillRect(x1 - 1.5, H - LABEL_H + 3, 3, LABEL_H - 6);
    }
    g.strokeStyle = '#30363d';
    g.beginPath(); g.moveTo(PAD_L, H - LABEL_H); g.lineTo(W, H - LABEL_H); g.stroke();
    // 描いた線のあるところ
    for (const l of this.edit.draw ?? []) {
      const x0 = this.xOf(posToTime(tm, l[0][0])), x1 = this.xOf(posToTime(tm, l[l.length - 1][0]));
      g.fillStyle = 'rgba(57,197,207,0.08)'; g.fillRect(x0, 0, x1 - x0, H - LABEL_H);
    }
    // 高さの線: 自動(点線)と手直しのあと
    const curve = (p: Utterance, color: string, dash: number[], width: number) => {
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
      for (let i = 0; i < p.timing.length; i++) {
        if (src.morae[i].kind === 'pause') continue;
        g.beginPath();
        let first = true;
        for (let t = p.timing[i].start; t <= p.timing[i].end; t += p.f0Step) {
          const x = this.xOf(t), y = this.yOf(this.semiAt(p, t));
          if (first) { g.moveTo(x, y); first = false; } else g.lineTo(x, y);
        }
        g.stroke();
      }
      g.setLineDash([]); g.lineWidth = 1;
    };
    curve(a, '#6e7681', [3, 3], 1.2);
    curve(u, '#f0883e', [], 2);
    // 拍ごとの高さのつまみ(母音の部分の平均)
    for (let i = 0; i < tm.length; i++) {
      if (src.morae[i].kind === 'pause') continue;
      const x0 = this.xOf(tm[i].vowelOn ?? tm[i].start), x1 = this.xOf(tm[i].end), y = this.yOf(this.moraMean(u, i));
      const ed = (this.edit.semi?.[i] ?? 0) !== 0;
      g.fillStyle = i === this.sel ? 'rgba(88,166,255,0.9)' : ed ? 'rgba(240,136,62,0.55)' : 'rgba(201,209,217,0.25)';
      g.fillRect(x0 + 1, y - 2.5, Math.max(3, x1 - x0 - 2), 5);
    }
    // 描いている途中の線
    if (this.stroke) {
      g.strokeStyle = '#39c5cf'; g.lineWidth = 2; g.beginPath();
      const s = [...this.stroke].sort((p, q) => p[0] - q[0]);
      s.forEach(([p, v], k) => { const x = this.xOf(posToTime(tm, p)), y = this.yOf(v); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke(); g.lineWidth = 1;
    }
    // 再生中の位置
    if (this.playT >= 0 && this.playT <= u.duration) {
      const x = this.xOf(this.playT);
      g.strokeStyle = '#58a6ff'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    }
  }

  private load(key: string, n: number): ProsodyEdit {
    try {
      const all = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, ProsodyEdit & { n: number }>;
      const e = all[key];
      if (e && (n < 0 || e.n === n)) return clone(e);
    } catch { /* 読めなければ空から */ }
    return { len: [], semi: [], draw: [] };
  }

  private save() {
    if (!this.src) return;
    try {
      const all = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, unknown>;
      if (isEmpty(this.edit)) delete all[this.src.key];
      else all[this.src.key] = { ...clone(this.edit), n: this.src.morae.length };
      // 古いものから消して、多くなりすぎないように
      const keys = Object.keys(all);
      for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete all[k];
      localStorage.setItem(STORE, JSON.stringify(all));
    } catch { /* 保存できない環境では覚えない */ }
  }
}
