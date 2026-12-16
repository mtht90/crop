/** タッチ端末用の画面キーボード。ローマ字用の QWERTY と、スマホ向けのフリック(かな)を切りかえられる */
import { MOD, baseOf } from './kana';

const ROWS = ['qwertyuiop', 'asdfghjkl-', 'zxcvbnm,./'];

/** フリックのキー: [タップ, 左, 上, 右, 下] */
const FLICK: (string | null)[][] = [
  ['あ', 'い', 'う', 'え', 'お'],
  ['か', 'き', 'く', 'け', 'こ'],
  ['さ', 'し', 'す', 'せ', 'そ'],
  ['た', 'ち', 'つ', 'て', 'と'],
  ['な', 'に', 'ぬ', 'ね', 'の'],
  ['は', 'ひ', 'ふ', 'へ', 'ほ'],
  ['ま', 'み', 'む', 'め', 'も'],
  ['や', null, 'ゆ', null, 'よ'],
  ['ら', 'り', 'る', 'れ', 'ろ'],
  ['わ', 'を', 'ん', 'ー', null],
  ['、', '。', '？', '！', '・'],
];
/** あ段の字 → そのキー */
const KEY_OF = new Map<string, number>();
FLICK.forEach((k, i) => k.forEach((c) => c && KEY_OF.set(c, i)));

export type Layout = 'qwerty' | 'flick';

export const isTouch = () =>
  'ontouchstart' in window || navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
/** スマホくらいの大きさならフリック */
export const isPhone = () => Math.min(screen.width, screen.height) < 560;

export class TouchKeyboard {
  readonly el: HTMLDivElement;
  layout: Layout;
  private qwerty: HTMLDivElement;
  private flick: HTMLDivElement;
  private keys = new Map<string, HTMLElement>();
  private fkeys: HTMLElement[] = [];
  private modKey!: HTMLElement;
  private lit: HTMLElement | null = null;
  private pop: HTMLDivElement;

  constructor(
    private onKey: (k: string) => void,
    private onQuit: () => void,
    private onLayout: (l: Layout) => void,
  ) {
    const el = (this.el = document.createElement('div'));
    el.id = 'tkb';
    el.hidden = true;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('uchikomi.kb');
    } catch {
      /* なし */
    }
    this.layout = saved === 'qwerty' || saved === 'flick' ? saved : isPhone() ? 'flick' : 'qwerty';

    // ---- QWERTY ----
    this.qwerty = document.createElement('div');
    this.qwerty.className = 'tk-qwerty';
    const mk = (label: string, key: string, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tk ${cls}`;
      b.textContent = label;
      b.dataset.key = key;
      return b;
    };
    for (const row of ROWS) {
      const r = document.createElement('div');
      r.className = 'tkrow';
      for (const ch of row) {
        const b = mk(ch, ch);
        this.keys.set(ch, b);
        r.appendChild(b);
      }
      this.qwerty.appendChild(r);
    }
    const last = document.createElement('div');
    last.className = 'tkrow';
    last.append(mk('やめる', 'Escape', 'wide quit'), mk('かな', 'Switch', 'wide sw'), mk('!', '!'), mk('?', '?'), mk('space', ' ', 'space'));
    this.qwerty.appendChild(last);
    // ---- フリック ----
    this.flick = document.createElement('div');
    this.flick.className = 'tk-flick';
    const grid = document.createElement('div');
    grid.className = 'fgrid';
    const cell = (i: number) => {
      const k = FLICK[i];
      const b = document.createElement('div');
      b.className = 'tk fk';
      b.dataset.i = String(i);
      b.innerHTML = `<b>${k[0]}</b><i class="l">${k[1] ?? ''}</i><i class="u">${k[2] ?? ''}</i><i class="r">${k[3] ?? ''}</i><i class="d">${k[4] ?? ''}</i>`;
      this.fkeys[i] = b;
      return b;
    };
    const side = (label: string, act: string, cls = '') => {
      const b = document.createElement('div');
      b.className = `tk fs ${cls}`;
      b.textContent = label;
      b.dataset.act = act;
      return b;
    };
    this.modKey = side('゛゜小', 'mod', 'mod');
    // 4 列: かなの 3 列 + 右の操作列
    grid.append(
      cell(0), cell(1), cell(2), side('やめる', 'quit', 'quit'),
      cell(3), cell(4), cell(5), side('ー', 'ー'),
      cell(6), cell(7), cell(8), side('ABC', 'switch', 'sw'),
      this.modKey, cell(9), cell(10), side('', 'none', 'blank'),
    );
    this.flick.appendChild(grid);
    this.pop = document.createElement('div');
    this.pop.className = 'fpop';
    this.pop.hidden = true;

    el.append(this.qwerty, this.flick, this.pop);
    this.bindPointer();
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.appendChild(el);
    this.apply();
  }

  /**
   * 指の位置にいちばん近いキーを選ぶ。すき間や少しのはみ出しも拾い、
   * 次に打つキー(光っているキー)は少しだけ当たりやすくする。
   */
  private pick(x: number, y: number): HTMLElement | null {
    const root = this.layout === 'qwerty' ? this.qwerty : this.flick;
    let best: HTMLElement | null = null;
    let bestD = Infinity;
    for (const b of root.querySelectorAll<HTMLElement>('.tk')) {
      if (b.dataset.act === 'none') continue;
      const r = b.getBoundingClientRect();
      // 外にいれば外側までの距離、中にいれば「ふちまでの深さ」をマイナスで(どちらもキーの大きさでわる)
      const dx = Math.max(r.left - x, 0, x - r.right) / r.width;
      const dy = Math.max(r.top - y, 0, y - r.bottom) / r.height;
      let d = Math.hypot(dx, dy);
      if (d === 0) d = -Math.min(x - r.left, r.right - x, y - r.top, r.bottom - y) / Math.min(r.width, r.height);
      // 次に打つキー(光っているキー)は、ふちから 15% ぶん広げる(となりのキーのふちぎりぎりも拾う)
      if (b === this.lit) d -= 0.15;
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return bestD < 0.5 ? best : null;
  }

  private bindPointer() {
    type Touch = { x: number; y: number; i: number; dir: number; dead: number };
    const active = new Map<number, Touch>();
    const dirOf = (t: Touch, x: number, y: number) => {
      const dx = x - t.x;
      const dy = y - t.y;
      if (Math.hypot(dx, dy) < t.dead) return 0;
      if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 1 : 3;
      return dy < 0 ? 2 : 4;
    };
    const commit = (id: number) => {
      const t = active.get(id);
      if (!t) return;
      active.delete(id);
      const b = this.fkeys[t.i];
      b.classList.remove('down');
      if (active.size === 0) this.pop.hidden = true;
      const ch = FLICK[t.i][t.dir] ?? (t.dir ? null : FLICK[t.i][0]);
      if (!ch) return;
      this.hit(b);
      this.onKey(ch);
    };
    this.el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const b = this.pick(e.clientX, e.clientY);
      if (!b) return;
      if (this.layout === 'qwerty') {
        // ローマ字は押した瞬間に入力(はやく打てるように)
        const k = b.dataset.key!;
        this.press(b);
        if (k === 'Escape') this.onQuit();
        else if (k === 'Switch') this.setLayout('flick');
        else {
          this.balloon(b, k === ' ' ? '␣' : k);
          this.onKey(k);
        }
        return;
      }
      if (b.dataset.act) {
        this.press(b);
        const a = b.dataset.act;
        if (a === 'quit') this.onQuit();
        else if (a === 'switch') this.setLayout('qwerty');
        else if (a === 'mod') this.onKey(MOD);
        else this.onKey(a);
        return;
      }
      // 前の指がまだ離れていなければ、その時点の向きで先に確定(重ね打ち)
      for (const id of [...active.keys()]) commit(id);
      const i = Number(b.dataset.i);
      const r = b.getBoundingClientRect();
      // 少し動かせばフリックになる(キーの 15% くらい、10〜14px)
      const dead = Math.min(14, Math.max(10, Math.min(r.width, r.height) * 0.15));
      active.set(e.pointerId, { x: e.clientX, y: e.clientY, i, dir: 0, dead });
      b.classList.add('down');
      try {
        this.el.setPointerCapture(e.pointerId);
      } catch {
        /* なくてもよい */
      }
      this.guide(i, 0);
    });
    this.el.addEventListener('pointermove', (e) => {
      const t = active.get(e.pointerId);
      if (!t) return;
      // 速いフリックは途中の点を全部拾う
      const evs = e.getCoalescedEvents?.() ?? [e];
      const last = evs[evs.length - 1] ?? e;
      const d = dirOf(t, last.clientX, last.clientY);
      if (d !== t.dir) {
        t.dir = d;
        this.guide(t.i, d);
      }
    });
    this.el.addEventListener('pointerup', (e) => {
      const t = active.get(e.pointerId);
      if (t) {
        t.dir = dirOf(t, e.clientX, e.clientY);
        commit(e.pointerId);
      }
      this.release();
    });
    this.el.addEventListener('pointercancel', (e) => {
      const t = active.get(e.pointerId);
      if (t) {
        this.fkeys[t.i].classList.remove('down');
        active.delete(e.pointerId);
        if (active.size === 0) this.pop.hidden = true;
      }
      this.release();
    });
  }

  /** フリック中: キーの上に十字のガイドを出し、いまの向きの字を光らせる */
  private guide(i: number, d: number) {
    const k = FLICK[i];
    const r = this.fkeys[i].getBoundingClientRect();
    const host = this.el.getBoundingClientRect();
    const cls = ['c', 'l', 'u', 'r', 'd'];
    this.pop.className = 'fpop cross';
    this.pop.innerHTML = k.map((c, j) => `<span class="${cls[j]}${j === d ? ' on' : ''}${c ? '' : ' empty'}">${c ?? ''}</span>`).join('');
    this.pop.style.left = `${r.left - host.left + r.width / 2}px`;
    this.pop.style.top = `${r.top - host.top + r.height / 2}px`;
    this.pop.style.setProperty('--w', `${r.width}px`);
    this.pop.style.setProperty('--h', `${r.height}px`);
    this.pop.hidden = false;
  }

  /** ローマ字: 押したキーの上に吹き出しで字を出す */
  private balloonTimer = 0;
  private balloon(b: HTMLElement, ch: string) {
    if (ch.length > 1) return;
    const r = b.getBoundingClientRect();
    const host = this.el.getBoundingClientRect();
    this.pop.className = 'fpop ball';
    this.pop.textContent = ch;
    this.pop.style.left = `${r.left - host.left + r.width / 2}px`;
    this.pop.style.top = `${r.top - host.top}px`;
    this.pop.style.setProperty('--w', `${Math.max(r.width, 40)}px`);
    this.pop.hidden = false;
    clearTimeout(this.balloonTimer);
    this.balloonTimer = window.setTimeout(() => (this.pop.hidden = true), 160);
  }

  private pressed: HTMLElement[] = [];
  private press(b: HTMLElement) {
    b.classList.add('down');
    this.pressed.push(b);
    this.hit(b);
  }
  private release() {
    for (const b of this.pressed) b.classList.remove('down');
    this.pressed = [];
  }

  private hit(b: HTMLElement) {
    b.classList.remove('hit');
    void b.offsetWidth;
    b.classList.add('hit');
    navigator.vibrate?.(8);
  }

  setLayout(l: Layout) {
    if (this.layout === l) return;
    this.layout = l;
    try {
      localStorage.setItem('uchikomi.kb', l);
    } catch {
      /* 覚えられなくてもよい */
    }
    this.apply();
    this.onLayout(l);
  }

  private apply() {
    this.qwerty.hidden = this.layout !== 'qwerty';
    this.flick.hidden = this.layout !== 'flick';
    this.el.dataset.layout = this.layout;
    document.body.dataset.kb = this.layout;
  }

  show(on: boolean) {
    this.el.hidden = !on;
    document.body.classList.toggle('tkb-on', on);
  }

  /** 次に打つキーを光らせる(QWERTY はローマ字 1 文字、フリックはかな) */
  hint(next: string | undefined, needMod = false) {
    this.lit?.classList.remove('next');
    this.lit = null;
    if (!next) return;
    if (this.layout === 'qwerty') this.lit = this.keys.get(next) ?? null;
    else if (needMod) this.lit = this.modKey;
    else {
      const i = KEY_OF.get(next) ?? KEY_OF.get(baseOf(next));
      this.lit = i === undefined ? null : this.fkeys[i];
    }
    this.lit?.classList.add('next');
  }

  miss(key: string) {
    const b = this.layout === 'qwerty' ? this.keys.get(key) : this.fkeys[KEY_OF.get(baseOf(key)) ?? -1];
    if (!b) return;
    b.classList.remove('bad');
    void b.offsetWidth;
    b.classList.add('bad');
  }
}
