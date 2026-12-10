// ゲーム本体: 顔(まるい玉)がビンの中に積もる。同じ顔を指でなぞって3つ以上つなげると消える
import { CHARS, type Expr, type PlayStats, save } from './data';
import { audio } from './audio';
import { ICONS } from './icons';

const G = 2200; // 重力(px/s²)
const PLAY_TIME = 60;
const FEVER_NEED = 45;
const FEVER_TIME = 7;
const COMBO_TIME = 3;

const enum Sp { None = 0, Bomb = 1, BigBomb = 2, Star = 3 }

interface Piece {
  id: number;
  kind: number; // CHARS の番号
  sp: Sp;
  x: number; y: number; vx: number; vy: number;
  r: number;
  sq: number; sqv: number; // ぷにぷに(つぶれ具合)
  blinkAt: number;
  expr: Expr; exprUntil: number;
  linked: boolean;
  dying: boolean;
  born: number;
}

interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; star: boolean }
interface Popup { x: number; y: number; text: string; t: number; color: string; size: number }

export interface Boosts { time: boolean; bombs: boolean; score: boolean }

export interface GameEnd extends PlayStats { newBest: boolean }

export class Game {
  readonly el: HTMLDivElement;
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  private w = 0; private h = 0;
  private R = 26; // 基本の半径
  private L = 0; private Rt = 0; private B = 0; private corner = 0;
  private pieces: Piece[] = [];
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private nextId = 1;
  private target = 50;
  private spawnCd = 0;
  private sprites = new Map<string, HTMLCanvasElement>();
  private spriteSize = 0;

  private chain: Piece[] = [];
  private pointer: { x: number; y: number; id: number } | null = null;
  private tapSpecial: Piece | null = null;
  private popQueue: { p: Piece; at: number; score: number; rate: number }[] = [];

  private t = 0; // 経過(秒)
  private time: number;
  private state: 'ready' | 'play' | 'timeup' | 'bonus' | 'done' = 'ready';
  private stateT = 0;
  private paused = false;
  private score = 0;
  private shownScore = 0;
  private combo = 0;
  private comboT = 0;
  private fever = 0;
  private feverT = 0;
  private skillGauge = 0;
  private readonly myKind: number;
  private readonly myLv: number;
  private readonly scoreMul: number;
  private shake = 0;
  private flash = 0;
  private banner: { text: string; t: number; color: string } | null = null;
  private raf = 0;
  private last = 0;
  private stats: PlayStats = { score: 0, maxChain: 0, bombs: 0, fevers: 0, maxCombo: 0, skills: 0, pops: 0, charPops: {} };
  private hud: Record<string, HTMLElement> = {};
  private onEnd: (r: GameEnd) => void;
  private onQuit: () => void;
  private best: number;
  private ro: ResizeObserver;

  constructor(boosts: Boosts, onEnd: (r: GameEnd) => void, onQuit: () => void) {
    this.onEnd = onEnd;
    this.onQuit = onQuit;
    this.best = save.best;
    this.myKind = Math.max(0, CHARS.findIndex((c) => c.id === save.selected));
    this.myLv = save.owned[save.selected] ?? 1;
    this.time = PLAY_TIME + (boosts.time ? 10 : 0);
    this.scoreMul = boosts.score ? 1.1 : 1;
    const me = CHARS[this.myKind];

    this.el = document.createElement('div');
    this.el.className = 'screen game';
    this.el.innerHTML = `
      <div class="ghud">
        <div class="scorebox"><small>SCORE</small><b class="stroke" id="gScore">0</b><div class="bestdiff" id="gBest"></div></div>
        <div class="clock" id="gTime"><b id="gTimeN">60</b></div>
        <button class="rbtn" id="gPause" aria-label="一時停止"><img src="${ICONS.pause}" alt=""></button>
      </div>
      <div class="stage"><canvas></canvas><div class="combo" id="gCombo"></div></div>
      <div class="gbottom">
        <div class="fever"><span class="stroke">FEVER</span><div class="bar"><i id="gFever"></i></div></div>
        <button class="skill" id="gSkill" style="--c:${me.color}">
          <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" class="bg"/><circle cx="50" cy="50" r="45" class="fg" id="gSkillRing" pathLength="100"/></svg>
          <img src="${me.img.normal.src}" alt="">
          <span>${me.skill.name}</span>
        </button>
      </div>
      <div class="modal" hidden id="gPauseMenu">
        <div class="dialog-wrap"><div class="ribbon">一時停止</div><div class="dialog card">
          <button class="btn" id="gResume">つづける</button>
          <button class="btn grey small" id="gQuit">やめる</button>
        </div></div>
      </div>`;
    for (const id of ['gScore', 'gBest', 'gTime', 'gTimeN', 'gFever', 'gSkill', 'gSkillRing', 'gCombo', 'gPauseMenu']) {
      this.hud[id] = this.el.querySelector('#' + id)!;
    }
    this.cv = this.el.querySelector('canvas')!;
    this.ctx = this.cv.getContext('2d')!;

    this.el.querySelector('#gPause')!.addEventListener('click', () => this.setPaused(true));
    this.el.querySelector('#gResume')!.addEventListener('click', () => this.setPaused(false));
    this.el.querySelector('#gQuit')!.addEventListener('click', () => {
      this.destroy();
      this.onQuit();
    });
    this.hud.gSkill.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.useSkill();
    });

    this.cv.addEventListener('pointerdown', (e) => this.down(e));
    this.cv.addEventListener('pointermove', (e) => this.move(e));
    this.cv.addEventListener('pointerup', (e) => this.up(e));
    this.cv.addEventListener('pointercancel', (e) => this.up(e));
    document.addEventListener('visibilitychange', this.onVis);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.cv.parentElement!);

    if (boosts.bombs) this.pendingBombs = 2;
  }
  private pendingBombs = 0;
  private idleT = 0;
  private hint: Piece[] = [];

  /** しばらく触らないと、つなげられる場所を光らせる */
  private findHint(): Piece[] {
    const ps = this.pieces.filter((q) => !q.dying && !q.sp && q.y > 0);
    let best: Piece[] = [];
    for (const s of ps) {
      const ch = [s];
      const used = new Set([s]);
      for (;;) {
        const l = ch[ch.length - 1];
        const n = ps.find((q) => !used.has(q) && q.kind === s.kind && Math.hypot(q.x - l.x, q.y - l.y) < (q.r + l.r) * 1.4);
        if (!n) break;
        ch.push(n);
        used.add(n);
      }
      if (ch.length > best.length) best = ch;
    }
    return best.length >= 3 ? best : [];
  }

  start() {
    (window as unknown as { __game: Game }).__game = this; // デバッグ用
    this.resize();
    // 最初にビンを満たしておく(上から降ってくる)
    for (let i = 0; i < this.target; i++) this.spawn(this.L + Math.random() * (this.Rt - this.L), -this.R - i * this.R * 0.55);
    this.banner = { text: 'よーい…', t: 0, color: '#fff' };
    audio.playMusic('bgm_game');
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused) this.update(dt);
      this.draw();
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    document.removeEventListener('visibilitychange', this.onVis);
    this.el.remove();
  }

  private onVis = () => {
    if (document.hidden && (this.state === 'play' || this.state === 'ready')) this.setPaused(true);
  };

  private setPaused(p: boolean) {
    this.paused = p;
    this.hud.gPauseMenu.hidden = !p;
    if (p) this.cancelChain();
    this.last = performance.now();
  }

  // ---------- 大きさ ----------
  private resize() {
    const box = this.cv.parentElement!.getBoundingClientRect();
    const w = Math.round(box.width), h = Math.round(box.height);
    if (w === this.w && h === this.h) return;
    const old = { w: this.w, R: this.R, L: this.L };
    this.w = w; this.h = h;
    this.cv.width = w * this.dpr;
    this.cv.height = h * this.dpr;
    this.cv.style.width = w + 'px';
    this.cv.style.height = h + 'px';
    const pad = 6;
    this.L = pad; this.Rt = w - pad; this.B = h - pad;
    this.R = (this.Rt - this.L) / 11.5;
    this.corner = this.R * 3.2;
    // ビンの面積からおおよその個数を決める
    const area = (this.Rt - this.L) * (this.B - this.R * 2);
    this.target = Math.max(28, Math.min(70, Math.floor((area * 0.86) / (Math.PI * this.R * this.R * 1.06))));
    if (old.w) {
      const k = this.R / old.R;
      for (const p of this.pieces) {
        p.x = this.L + (p.x - old.L) * k;
        p.y = this.B - (old.R ? (this.B - p.y) * k : 0);
        p.r *= k;
      }
    }
    this.spriteSize = Math.ceil(this.R * 1.1 * 2.4 * this.dpr);
    this.sprites.clear();
  }

  // ---------- 顔の絵(キャッシュ) ----------
  private sprite(p: Piece): HTMLCanvasElement {
    const expr = p.sp ? 'normal' : this.exprOf(p);
    const key = p.sp ? `s${p.sp}` : `${p.kind}:${expr}`;
    let c = this.sprites.get(key);
    if (c) return c;
    const S = this.spriteSize;
    c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    const r = S / 2 - S * 0.03;
    g.translate(S / 2, S / 2);
    if (p.sp === Sp.None) {
      // 頭の形そのものがピース。まわりにキャラ色と白のふちどり
      const ch = CHARS[p.kind];
      const im = ch.img[expr];
      // 絵の中身(透明でないところ)を S*0.84 の四角にぴったり収める
      const bb = alphaBox(ch.img.normal);
      const k = (S * 0.84) / Math.max(bb.w, bb.h);
      const dw = bb.w * k, dh = bb.h * k;
      const put = (gg: CanvasRenderingContext2D, ox: number, oy: number) =>
        gg.drawImage(im, bb.x, bb.y, bb.w, bb.h, ox - dw / 2, oy - dh / 2, dw, dh);
      const tint = (color: string) => {
        const t = document.createElement('canvas');
        t.width = t.height = S;
        const tg = t.getContext('2d')!;
        put(tg, S / 2, S / 2);
        tg.globalCompositeOperation = 'source-in';
        tg.fillStyle = color;
        tg.fillRect(0, 0, S, S);
        return t;
      };
      const ring = (t: HTMLCanvasElement, w: number, dy = 0) => {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          g.drawImage(t, -S / 2 + Math.cos(a) * w, -S / 2 + Math.sin(a) * w + dy);
        }
      };
      ring(tint('rgba(40,30,60,0.35)'), S * 0.05, S * 0.03); // 影
      ring(tint(ch.color), S * 0.05);
      ring(tint('#ffffff'), S * 0.022);
      put(g, 0, 0);
    } else {
      const cols: Record<number, [string, string]> = { 1: ['#5a6b9a', '#1d2342'], 2: ['#ff7a6b', '#9a1630'], 3: ['#fff38a', '#ff8a00'] };
      const [a, b] = cols[p.sp];
      const grd = g.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r);
      grd.addColorStop(0, a);
      grd.addColorStop(1, b);
      g.fillStyle = grd;
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      const icon = p.sp === Sp.Star ? ICONS.img.star : ICONS.img.bomb;
      const d = r * 1.35;
      if (icon.complete) g.drawImage(icon, -d / 2, -d / 2, d, d);
      g.lineWidth = S * 0.04;
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.beginPath(); g.arc(0, 0, r * 0.94, 0, Math.PI * 2); g.stroke();
    }
    if (p.sp) {
      // つや
      g.fillStyle = 'rgba(255,255,255,0.32)';
      g.beginPath(); g.ellipse(-r * 0.38, -r * 0.5, r * 0.32, r * 0.17, -0.6, 0, Math.PI * 2); g.fill();
    }
    this.sprites.set(key, c);
    return c;
  }

  private exprOf(p: Piece): Expr {
    if (p.linked) return 'happy';
    if (this.t < p.exprUntil) return p.expr;
    if (this.feverT > 0) return 'happy';
    if (this.state === 'play' && this.time < 5 && !this.feverT) return 'wow';
    if (this.t > p.blinkAt) {
      if (this.t > p.blinkAt + 0.13) p.blinkAt = this.t + 1.5 + Math.random() * 4;
      else return 'blink';
    }
    return 'normal';
  }

  // ---------- 生成 ----------
  private spawn(x: number, y: number, sp: Sp = Sp.None, kind?: number): Piece {
    const k = kind ?? Math.floor(Math.random() * CHARS.length);
    const size = sp ? 1.08 : 0.95 + Math.random() * 0.1;
    const p: Piece = {
      id: this.nextId++, kind: k, sp, x, y, vx: (Math.random() - 0.5) * 40, vy: 250,
      r: this.R * size, sq: 0, sqv: 0, blinkAt: this.t + Math.random() * 4, expr: 'normal', exprUntil: 0,
      linked: false, dying: false, born: this.t,
    };
    this.pieces.push(p);
    return p;
  }

  // ---------- 物理 ----------
  private physics(dt: number) {
    const ps = this.pieces;
    for (const p of ps) {
      if (p.dying) continue;
      p.vy += G * dt;
      p.vx *= 0.996;
      p.vy *= 0.998;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      // ぷにぷに(ばね)
      p.sqv += (-p.sq * 320 - p.sqv * 14) * dt;
      p.sq += p.sqv * dt;
    }
    for (let it = 0; it < 4; it++) {
      for (let i = 0; i < ps.length; i++) {
        const a = ps[i];
        if (a.dying) continue;
        for (let j = i + 1; j < ps.length; j++) {
          const b = ps[j];
          if (b.dying) continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const min = a.r + b.r;
          if (dx > min || dx < -min || dy > min || dy < -min) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min || d2 < 1e-6) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d, ny = dy / d;
          const ma = a.r * a.r, mb = b.r * b.r, mt = ma + mb;
          const ov = (min - d) * 0.8;
          a.x -= nx * ov * (mb / mt); a.y -= ny * ov * (mb / mt);
          b.x += nx * ov * (ma / mt); b.y += ny * ov * (ma / mt);
          if (it === 0) {
            const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (rel < 0) {
              const jn = (-(1.15) * rel) / (1 / ma + 1 / mb);
              a.vx -= (jn * nx) / ma; a.vy -= (jn * ny) / ma;
              b.vx += (jn * nx) / mb; b.vy += (jn * ny) / mb;
              if (rel < -220) {
                const s = Math.min(0.25, -rel / 3500);
                a.sqv += s * 9; b.sqv += s * 9;
              }
              // 横すべりを少しおさえる(積み上がりやすく)
              const tx = -ny, ty = nx;
              const rt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty;
              const jt = (-rt * 0.12) / (1 / ma + 1 / mb);
              a.vx -= (jt * tx) / ma; a.vy -= (jt * ty) / ma;
              b.vx += (jt * tx) / mb; b.vy += (jt * ty) / mb;
            }
          }
        }
      }
      for (const p of ps) if (!p.dying) this.walls(p);
    }
  }

  private walls(p: Piece) {
    const { L, Rt, B, corner } = this;
    if (p.x - p.r < L) { p.x = L + p.r; if (p.vx < 0) p.vx *= -0.25; }
    if (p.x + p.r > Rt) { p.x = Rt - p.r; if (p.vx > 0) p.vx *= -0.25; }
    if (p.y + p.r > B) {
      p.y = B - p.r;
      if (p.vy > 0) {
        if (p.vy > 300) p.sqv += Math.min(0.25, p.vy / 3500) * 9;
        p.vy *= -0.2;
        p.vx *= 0.9;
      }
    }
    // 下の角はまるい
    for (const cx of [L + corner, Rt - corner]) {
      const cy = B - corner;
      const inCorner = (cx < (L + Rt) / 2 ? p.x < cx : p.x > cx) && p.y > cy;
      if (!inCorner) continue;
      const dx = p.x - cx, dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      const lim = corner - p.r;
      if (d > lim) {
        const nx = dx / d, ny = dy / d;
        p.x = cx + nx * lim; p.y = cy + ny * lim;
        const vn = p.vx * nx + p.vy * ny;
        if (vn > 0) { p.vx -= vn * nx * 1.2; p.vy -= vn * ny * 1.2; }
      }
    }
  }

  // ---------- 入力 ----------
  private toLocal(e: PointerEvent) {
    const b = this.cv.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  }

  private hit(x: number, y: number, k = 1): Piece | null {
    let best: Piece | null = null, bd = Infinity;
    for (const p of this.pieces) {
      if (p.dying) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < p.r * k && d < bd) { best = p; bd = d; }
    }
    return best;
  }

  private canInput() {
    return this.state === 'play' && !this.paused;
  }

  private down(e: PointerEvent) {
    e.preventDefault();
    audio.unlock();
    if (!this.canInput() || this.pointer) return;
    this.idleT = 0;
    this.hint = [];
    const { x, y } = this.toLocal(e);
    this.cv.setPointerCapture(e.pointerId);
    this.pointer = { x, y, id: e.pointerId };
    const p = this.hit(x, y, 1.05);
    if (!p) return;
    if (p.sp) {
      this.tapSpecial = p;
      p.sqv += 3;
      return;
    }
    this.link(p);
  }

  private move(e: PointerEvent) {
    if (!this.pointer || e.pointerId !== this.pointer.id) return;
    const { x, y } = this.toLocal(e);
    if (this.canInput() && this.chain.length) {
      // 速くなぞっても取りこぼさないよう、前の位置から細かく調べる
      const px = this.pointer.x, py = this.pointer.y;
      const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (this.R * 0.4)));
      for (let i = 1; i <= n; i++) this.tryLink(px + ((x - px) * i) / n, py + ((y - py) * i) / n);
    } else if (!this.chain.length && !this.tapSpecial && this.canInput()) {
      const p = this.hit(x, y, 0.9);
      if (p && !p.sp) this.link(p);
    }
    this.pointer.x = x; this.pointer.y = y;
  }

  private tryLink(x: number, y: number) {
    const c = this.hit(x, y, 0.92);
    const last = this.chain[this.chain.length - 1];
    if (!c || c === last) return;
    if (this.chain.length >= 2 && c === this.chain[this.chain.length - 2]) {
      last.linked = false;
      this.chain.pop();
      audio.play('link', { rate: 0.8 + this.chain.length * 0.06, vol: 0.5 });
      return;
    }
    if (c.linked || c.sp || c.kind !== this.chain[0].kind) return;
    if (Math.hypot(c.x - last.x, c.y - last.y) > (c.r + last.r) * 1.5) return;
    this.link(c);
  }

  private link(p: Piece) {
    p.linked = true;
    p.sqv += 4;
    this.chain.push(p);
    audio.play('link', { rate: 0.8 + this.chain.length * 0.06, vol: 0.6 });
  }

  private up(e: PointerEvent) {
    if (!this.pointer || e.pointerId !== this.pointer.id) return;
    this.pointer = null;
    if (this.tapSpecial) {
      const { x, y } = this.toLocal(e);
      const p = this.tapSpecial;
      this.tapSpecial = null;
      if (this.canInput() && !p.dying && Math.hypot(p.x - x, p.y - y) < p.r * 1.6) this.activate(p);
      return;
    }
    if (this.chain.length >= 3 && this.canInput()) this.popChain();
    else this.cancelChain();
  }

  private cancelChain() {
    for (const p of this.chain) p.linked = false;
    this.chain = [];
    this.tapSpecial = null;
    this.pointer = null;
  }

  // ---------- 得点 ----------
  private mult() {
    return (1 + Math.min(this.combo, 60) * 0.02) * (this.feverT > 0 ? 2 : 1) * this.scoreMul;
  }

  private pieceValue(kind: number) {
    return kind === this.myKind ? 100 + this.myLv * 12 : 100;
  }

  private bumpCombo() {
    this.combo++;
    this.comboT = COMBO_TIME;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);
    if (this.combo >= 2) {
      const el = this.hud.gCombo;
      el.innerHTML = `<b class="stroke">${this.combo}</b><span class="stroke">COMBO</span>`;
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  }

  private addScore(n: number) {
    this.score += Math.round(n);
    this.stats.score = this.score;
  }

  private popChain() {
    const ch = this.chain;
    this.chain = [];
    const n = ch.length;
    this.bumpCombo();
    const base = ch.reduce((s, p) => s + this.pieceValue(p.kind), 0);
    const bonus = 30 * (n - 2) * (n - 2);
    const total = (base + bonus) * this.mult();
    this.addScore(total);
    this.stats.maxChain = Math.max(this.stats.maxChain, n);
    const lastP = ch[n - 1];
    ch.forEach((p, i) => {
      p.dying = true;
      this.popQueue.push({ p, at: this.t + i * 0.045, score: 0, rate: Math.min(2.2, 0.9 + i * 0.055) });
    });
    const tail = this.t + n * 0.045;
    this.popups.push({ x: lastP.x, y: lastP.y - lastP.r, text: `+${Math.round(total).toLocaleString()}`, t: -n * 0.045, color: CHARS[ch[0].kind].color, size: 22 + Math.min(n, 20) });
    // 長くつなげるとボムができる
    let sp: Sp = Sp.None;
    if (n >= 13) sp = Sp.Star;
    else if (n >= 10) sp = Sp.BigBomb;
    else if (n >= 7) sp = Sp.Bomb;
    if (sp) {
      const bx = lastP.x, by = lastP.y;
      this.later(tail, () => {
        const b = this.spawn(bx, by, sp);
        b.vy = -200;
        b.sqv = 6;
        audio.play('skill', { vol: 0.5, rate: 1.4 });
      });
    }
    if (n >= 10) this.say(n >= 13 ? 'すごすぎ!!' : 'すごい!', CHARS[ch[0].kind].color);
    else if (n >= 7) this.say('いいね!', CHARS[ch[0].kind].color);
    this.countPops(ch);
  }

  private countPops(ps: Piece[]) {
    for (const p of ps) {
      if (p.sp) continue;
      this.stats.pops++;
      const id = CHARS[p.kind].id;
      this.stats.charPops[id] = (this.stats.charPops[id] ?? 0) + 1;
      if (this.feverT <= 0 && this.state === 'play') this.fever++;
      if (p.kind === this.myKind) this.skillGauge++;
    }
    if (this.fever >= FEVER_NEED && this.feverT <= 0 && this.state === 'play') this.startFever();
  }

  private timers: { at: number; f: () => void }[] = [];
  private later(at: number, f: () => void) {
    this.timers.push({ at, f });
  }

  private startFever() {
    this.fever = 0;
    this.feverT = FEVER_TIME;
    this.stats.fevers++;
    this.flash = 1;
    this.say('FEVER!!', '#ff4fa3');
    audio.play('fever');
    audio.playMusic('bgm_game', 1.12);
    for (const p of this.pieces) p.sqv += 5;
  }

  // ボム・スター
  private activate(p: Piece) {
    if (p.dying) return;
    p.dying = true;
    this.stats.bombs++;
    this.bumpCombo();
    if (p.sp === Sp.Star) {
      // いちばん多い顔をぜんぶ消す
      const cnt = new Array(CHARS.length).fill(0);
      for (const q of this.pieces) if (!q.dying && !q.sp) cnt[q.kind]++;
      const k = cnt.indexOf(Math.max(...cnt));
      const targets = this.pieces.filter((q) => !q.dying && !q.sp && q.kind === k);
      this.blast(p, targets, 160, '#ffd34a');
      this.say('スター!!', '#ffb000');
    } else {
      const rad = this.R * (p.sp === Sp.BigBomb ? 4.2 : 3.1);
      const targets = this.pieces.filter((q) => !q.dying && q !== p && Math.hypot(q.x - p.x, q.y - p.y) < rad + q.r * 0.5);
      // 範囲内のボムは連鎖して爆発
      const chained = targets.filter((q) => q.sp);
      this.blast(p, targets.filter((q) => !q.sp), 120, p.sp === Sp.BigBomb ? '#ff6b5a' : '#8fa4ff');
      chained.forEach((q, i) => this.later(this.t + 0.18 + i * 0.12, () => this.activate(q)));
      this.shake = Math.max(this.shake, p.sp === Sp.BigBomb ? 14 : 9);
    }
    this.pieces.forEach((q) => {
      if (!q.dying && Math.hypot(q.x - p.x, q.y - p.y) < this.R * 7) {
        q.expr = 'wow'; q.exprUntil = this.t + 0.7;
        const d = Math.max(this.R, Math.hypot(q.x - p.x, q.y - p.y));
        q.vx += ((q.x - p.x) / d) * 380; q.vy += ((q.y - p.y) / d) * 380 - 200;
      }
    });
    audio.play('bomb', { rate: p.sp === Sp.BigBomb ? 0.85 : 1 });
    this.burst(p.x, p.y, '#ffffff', 26, 1.6);
    this.removeNow(p);
  }

  private blast(src: Piece, targets: Piece[], each: number, color: string) {
    const total = targets.length * each * this.mult() + 300;
    this.addScore(total);
    this.popups.push({ x: src.x, y: src.y - src.r, text: `+${Math.round(total).toLocaleString()}`, t: 0, color, size: 30 });
    targets.sort((a, b) => Math.hypot(a.x - src.x, a.y - src.y) - Math.hypot(b.x - src.x, b.y - src.y));
    targets.forEach((q, i) => {
      q.dying = true;
      q.linked = false;
      this.popQueue.push({ p: q, at: this.t + 0.04 + i * 0.018, score: 0, rate: 1 + Math.min(i, 30) * 0.03 });
    });
    this.countPops(targets);
  }

  // ---------- スキル ----------
  private skillNeed() {
    return CHARS[this.myKind].skill.need(this.myLv);
  }

  private useSkill() {
    if (!this.canInput() || this.skillGauge < this.skillNeed()) return;
    this.skillGauge = 0;
    this.stats.skills++;
    this.cancelChain();
    this.bumpCombo();
    const me = CHARS[this.myKind];
    const lv = this.myLv;
    audio.play('skill');
    this.flash = 0.7;
    this.say(me.skill.name, me.color);
    const live = this.pieces.filter((p) => !p.dying && p.y > 0);
    const cx = (this.L + this.Rt) / 2;
    const ys = live.map((p) => p.y).sort((a, b) => a - b);
    const cy = ys[Math.floor(ys.length * 0.55)] ?? this.h / 2;
    const fake = { x: cx, y: cy, r: this.R } as Piece;
    switch (me.id) {
      case 'kon': {
        const n = 5 + 2 * lv;
        const cand = live.filter((p) => !p.sp && p.kind !== this.myKind)
          .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)).slice(0, n);
        cand.forEach((p, i) => this.later(this.t + i * 0.06, () => {
          p.kind = this.myKind; p.sqv += 7; p.expr = 'happy'; p.exprUntil = this.t + 1;
          this.burst(p.x, p.y, me.color, 8, 0.8);
          audio.play('link', { rate: 1.2 + i * 0.05, vol: 0.6 });
        }));
        break;
      }
      case 'kii': {
        const half = this.R * (1.6 + 0.3 * lv);
        this.blast(fake, live.filter((p) => !p.sp && Math.abs(p.x - cx) < half), 110, me.color);
        break;
      }
      case 'neon': {
        const n = 2 + Math.floor(lv / 2);
        const cand = live.filter((p) => !p.sp).sort(() => Math.random() - 0.5).slice(0, n);
        cand.forEach((p, i) => this.later(this.t + i * 0.15, () => {
          p.sp = i === 0 && lv >= 4 ? Sp.BigBomb : Sp.Bomb; p.sqv += 8;
          this.burst(p.x, p.y, me.color, 12, 1);
        }));
        break;
      }
      default: {
        const rad = this.R * (me.id === 'kuroha' ? 2.6 + 0.35 * lv : 2.2 + 0.3 * lv);
        this.blast(fake, live.filter((p) => !p.sp && Math.hypot(p.x - cx, p.y - cy) < rad), 110, me.color);
        this.shake = 8;
      }
    }
  }

  // ---------- 演出 ----------
  private burst(x: number, y: number, color: string, n: number, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (120 + Math.random() * 380) * power;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, life: 0, max: 0.45 + Math.random() * 0.4, color, size: 3 + Math.random() * 5 * power, star: Math.random() < 0.4 });
    }
  }

  private say(text: string, color: string) {
    this.banner = { text, t: 0, color };
  }

  private removeNow(p: Piece) {
    const i = this.pieces.indexOf(p);
    if (i >= 0) this.pieces.splice(i, 1);
  }

  // ---------- 更新 ----------
  private update(dt: number) {
    this.t += dt;
    this.stateT += dt;
    if (this.banner) this.banner.t += dt;

    if (this.state === 'ready' && this.stateT > 1.4) {
      this.state = 'play';
      this.stateT = 0;
      this.say('スタート!', '#ffe14d');
      audio.play('start');
      for (let i = 0; i < this.pendingBombs; i++) {
        const c = this.pieces.filter((p) => !p.sp);
        const p = c[Math.floor(Math.random() * c.length)];
        if (p) p.sp = Sp.Bomb;
      }
    }

    if (this.state === 'play') {
      if (this.feverT > 0) {
        this.feverT -= dt;
        if (this.feverT <= 0) {
          this.feverT = 0;
          audio.playMusic('bgm_game', 1);
        }
      } else {
        this.time -= dt;
        if (this.time <= 0) {
          this.time = 0;
          this.state = 'timeup';
          this.stateT = 0;
          this.cancelChain();
          this.say('タイムアップ!', '#ffffff');
          audio.play('timeup');
          audio.stopMusic();
        }
      }
      if (!this.pointer) {
        this.idleT += dt;
        if (this.idleT > 3.5 && (!this.hint.length || this.hint.some((p) => p.dying))) this.hint = this.findHint();
      }
      if (this.comboT > 0) {
        this.comboT -= dt;
        if (this.comboT <= 0) {
          this.combo = 0;
          this.hud.gCombo.innerHTML = '';
        }
      }
    }

    // タイムアップ後: 残ったボムを順番に爆発(ラストボーナス)
    if (this.state === 'timeup' && this.stateT > 1.5) {
      this.state = 'bonus';
      this.stateT = 0;
      if (this.pieces.some((p) => p.sp && !p.dying)) this.say('ラストボーナス!', '#ffd34a');
    }
    if (this.state === 'bonus' && this.stateT > 0.45 && !this.popQueue.length) {
      const b = this.pieces.find((p) => p.sp && !p.dying);
      if (b) {
        this.stateT = 0;
        this.activate(b);
      } else if (this.stateT > 1.2) {
        this.state = 'done';
        this.finish();
      }
    }

    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.t >= this.timers[i].at) {
        const f = this.timers[i].f;
        this.timers.splice(i, 1);
        f();
      }
    }

    // 消える順番
    for (let i = this.popQueue.length - 1; i >= 0; i--) {
      const q = this.popQueue[i];
      if (this.t < q.at) continue;
      this.popQueue.splice(i, 1);
      this.removeNow(q.p);
      const ch = CHARS[q.p.kind];
      this.burst(q.p.x, q.p.y, ch.color, 7, 0.7);
      audio.play('pop', { rate: q.rate, vol: 0.7, minGap: 0.02 });
    }

    // 足りない分を上から補充
    const alive = this.pieces.length + this.popQueue.length;
    this.spawnCd -= dt;
    if (alive < this.target && this.spawnCd <= 0 && this.state !== 'done') {
      this.spawnCd = this.feverT > 0 ? 0.02 : 0.045;
      this.spawn(this.L + this.R + Math.random() * (this.Rt - this.L - this.R * 2), -this.R * 1.2);
    }

    const sub = 2;
    for (let i = 0; i < sub; i++) this.physics(dt / sub);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life > p.max) { this.particles.splice(i, 1); continue; }
      p.vy += 900 * dt;
      p.vx *= 0.97; p.vy *= 0.97;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      this.popups[i].t += dt;
      if (this.popups[i].t > 1.1) this.popups.splice(i, 1);
    }
    this.shake = Math.max(0, this.shake - dt * 40);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.updateHud(dt);
  }

  private updateHud(dt: number) {
    this.shownScore += (this.score - this.shownScore) * Math.min(1, dt * 10);
    if (Math.abs(this.score - this.shownScore) < 2) this.shownScore = this.score;
    this.hud.gScore.textContent = Math.round(this.shownScore).toLocaleString();
    const tot = PLAY_TIME + 10;
    this.hud.gTime.style.setProperty('--p', String(Math.min(100, (this.time / Math.max(PLAY_TIME, tot - 10)) * 100)));
    this.hud.gTime.classList.toggle('low', this.time < 10);
    this.hud.gTimeN.textContent = String(Math.ceil(this.time));
    this.hud.gFever.style.width = `${this.feverT > 0 ? (this.feverT / FEVER_TIME) * 100 : (this.fever / FEVER_NEED) * 100}%`;
    this.hud.gFever.parentElement!.parentElement!.classList.toggle('on', this.feverT > 0);
    const need = this.skillNeed();
    const k = Math.min(1, this.skillGauge / need);
    this.hud.gSkillRing.style.strokeDashoffset = String(100 - k * 100);
    this.hud.gSkill.classList.toggle('ready', k >= 1);
    if (this.best > 0) {
      const d = this.best - this.score;
      this.hud.gBest.innerHTML = d > 0 ? `ベストまで <b>${d.toLocaleString()}</b>` : `<b class="nb">ベスト更新中!</b>`;
    }
  }

  private finish() {
    audio.stopMusic();
    const newBest = this.score > save.best;
    setTimeout(() => {
      this.destroy();
      this.onEnd({ ...this.stats, score: this.score, newBest });
    }, 300);
  }

  // ---------- 描画 ----------
  private draw() {
    const g = this.ctx;
    const { dpr, w, h } = this;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    g.translate(sx, sy);

    // ビン
    g.save();
    this.jarPath(g);
    const jg = g.createLinearGradient(0, 0, 0, this.B);
    jg.addColorStop(0, 'rgba(255,255,255,0.04)');
    jg.addColorStop(1, 'rgba(255,255,255,0.16)');
    g.fillStyle = this.feverT > 0 ? `hsla(${(this.t * 120) % 360}, 90%, 70%, 0.3)` : jg;
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.stroke();
    g.restore();

    // つないでいる線
    if (this.chain.length) {
      const col = CHARS[this.chain[0].kind].color;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      for (const [lw, c] of [[this.R * 0.55, 'rgba(255,255,255,0.9)'], [this.R * 0.3, col]] as const) {
        g.lineWidth = lw;
        g.strokeStyle = c;
        g.beginPath();
        this.chain.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.stroke();
      }
    }

    // ヒント
    if (this.hint.length && this.state === 'play') {
      g.lineWidth = 4;
      g.strokeStyle = `rgba(255,255,255,${0.5 + Math.sin(this.t * 6) * 0.4})`;
      for (const p of this.hint) {
        if (p.dying) continue;
        g.beginPath(); g.arc(p.x, p.y, p.r * 1.1, 0, Math.PI * 2); g.stroke();
      }
    }

    // 顔
    const ordered = [...this.pieces].sort((a, b) => Number(a.linked) - Number(b.linked));
    for (const p of ordered) {
      const spr = this.sprite(p);
      const pop = Math.min(1, (this.t - p.born) * 6);
      const lift = p.linked ? 1.12 : 1;
      const sq = Math.max(-0.25, Math.min(0.25, p.sq));
      const pulse = p.sp ? 1 + Math.sin(this.t * 8 + p.id) * 0.05 : 1;
      const base = ((p.r * 2) / (p.sp ? 0.97 : 0.86)) * lift * pulse * (0.6 + 0.4 * pop);
      const dw = base * (1 + sq);
      const dh = base * (1 - sq);
      if (p.linked) {
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.beginPath(); g.arc(p.x, p.y, p.r * 1.12, 0, Math.PI * 2); g.fill();
      }
      g.drawImage(spr, p.x - dw / 2, p.y - dh / 2 + (base - dh) / 2, dw, dh);
    }

    // 数(なぞっている最中)
    if (this.chain.length) {
      const l = this.chain[this.chain.length - 1];
      const n = this.chain.length;
      g.font = `900 ${20 + Math.min(n, 15)}px "M PLUS Rounded 1c", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 6;
      g.strokeStyle = '#fff';
      g.fillStyle = n >= 7 ? '#ff4f8a' : '#4a3b5c';
      g.strokeText(String(n), l.x, l.y - l.r - 18);
      g.fillText(String(n), l.x, l.y - l.r - 18);
    }

    // 粒
    for (const p of this.particles) {
      const a = 1 - p.life / p.max;
      g.globalAlpha = a;
      g.fillStyle = p.color;
      if (p.star) this.sparkle(g, p.x, p.y, p.size * 1.5);
      else { g.beginPath(); g.arc(p.x, p.y, p.size * a + 1, 0, Math.PI * 2); g.fill(); }
    }
    g.globalAlpha = 1;

    // 点数
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const u of this.popups) {
      if (u.t < 0) continue;
      const a = Math.min(1, (1.1 - u.t) * 3);
      const sc = Math.min(1, u.t * 8) * (1 + Math.max(0, 0.3 - u.t));
      g.globalAlpha = Math.max(0, a);
      g.font = `900 ${u.size * sc}px "M PLUS Rounded 1c", sans-serif`;
      g.lineWidth = 6;
      g.strokeStyle = '#fff';
      g.fillStyle = u.color;
      const y = u.y - u.t * 50;
      g.strokeText(u.text, u.x, y);
      g.fillText(u.text, u.x, y);
    }
    g.globalAlpha = 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (this.flash > 0) {
      g.fillStyle = `rgba(255,255,255,${this.flash * 0.6})`;
      g.fillRect(0, 0, w, h);
    }

    // 大きい文字
    if (this.banner && this.banner.t < 1.3) {
      const t = this.banner.t;
      const sc = t < 0.15 ? 0.5 + (t / 0.15) * 0.7 : t < 0.3 ? 1.2 - ((t - 0.15) / 0.15) * 0.2 : 1;
      const a = t > 1 ? 1 - (t - 1) / 0.3 : 1;
      g.save();
      g.globalAlpha = a;
      g.translate(w / 2, h * 0.38);
      g.scale(sc, sc);
      g.rotate(-0.06);
      g.font = `900 ${Math.min(56, w / 7)}px "M PLUS Rounded 1c", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 12;
      g.lineJoin = 'round';
      g.strokeStyle = '#4a3b5c';
      g.strokeText(this.banner.text, 0, 0);
      g.fillStyle = this.banner.color;
      g.fillText(this.banner.text, 0, 0);
      g.restore();
    }
  }

  private jarPath(g: CanvasRenderingContext2D) {
    const { L, Rt, B, corner } = this;
    g.beginPath();
    g.moveTo(L, 0);
    g.lineTo(L, B - corner);
    g.arc(L + corner, B - corner, corner, Math.PI, Math.PI / 2, true);
    g.lineTo(Rt - corner, B);
    g.arc(Rt - corner, B - corner, corner, Math.PI / 2, 0, true);
    g.lineTo(Rt, 0);
  }

  private sparkle(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
    g.beginPath();
    g.moveTo(x, y - s);
    g.quadraticCurveTo(x, y, x + s, y);
    g.quadraticCurveTo(x, y, x, y + s);
    g.quadraticCurveTo(x, y, x - s, y);
    g.quadraticCurveTo(x, y, x, y - s);
    g.fill();
  }
}

// 画像の透明でない範囲(キャッシュ)
const boxes = new WeakMap<HTMLImageElement, { x: number; y: number; w: number; h: number }>();
function alphaBox(im: HTMLImageElement) {
  let b = boxes.get(im);
  if (b) return b;
  const W = im.naturalWidth, H = im.naturalHeight;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (d[(y * W + x) * 4 + 3] > 24) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  b = x1 >= x0 ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } : { x: 0, y: 0, w: W, h: H };
  boxes.set(im, b);
  return b;
}
