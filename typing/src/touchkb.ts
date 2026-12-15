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
    this.qwerty.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.tk');
      e.preventDefault();
      if (!b) return;
      this.hit(b);
      const k = b.dataset.key!;
      if (k === 'Escape') this.onQuit();
      else if (k === 'Switch') this.setLayout('flick');
      else this.onKey(k);
    });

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
    this.flick.appendChild(this.pop);
    this.bindFlick(grid);

    el.append(this.qwerty, this.flick);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.appendChild(el);
    this.apply();
  }

  private bindFlick(grid: HTMLElement) {
    let start: { x: number; y: number; i: number; id: number } | null = null;
    const dirOf = (dx: number, dy: number) => {
      if (Math.hypot(dx, dy) < 22) return 0;
      if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 1 : 3;
      return dy < 0 ? 2 : 4;
    };
    const showPop = (i: number, d: number, b: HTMLElement) => {
      const ch = FLICK[i][d] ?? FLICK[i][0];
      const r = b.getBoundingClientRect();
      const host = this.el.getBoundingClientRect();
      this.pop.textContent = ch;
      this.pop.hidden = false;
      this.pop.style.left = `${r.left - host.left + r.width / 2}px`;
      this.pop.style.top = `${r.top - host.top}px`;
    };
    grid.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const b = (e.target as HTMLElement).closest<HTMLElement>('.tk');
      if (!b) return;
      if (b.dataset.act) {
        this.hit(b);
        const a = b.dataset.act;
        if (a === 'quit') this.onQuit();
        else if (a === 'switch') this.setLayout('qwerty');
        else if (a === 'mod') this.onKey(MOD);
        else if (a !== 'none') this.onKey(a);
        return;
      }
      const i = Number(b.dataset.i);
      start = { x: e.clientX, y: e.clientY, i, id: e.pointerId };
      b.classList.add('down');
      grid.setPointerCapture(e.pointerId);
      showPop(i, 0, b);
    });
    grid.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      showPop(start.i, dirOf(e.clientX - start.x, e.clientY - start.y), this.fkeys[start.i]);
    });
    const end = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const s = start;
      start = null;
      const b = this.fkeys[s.i];
      b.classList.remove('down');
      this.pop.hidden = true;
      const d = dirOf(e.clientX - s.x, e.clientY - s.y);
      const ch = FLICK[s.i][d];
      if (!ch) return;
      this.hit(b);
      this.onKey(ch);
    };
    grid.addEventListener('pointerup', end);
    grid.addEventListener('pointercancel', (e) => {
      if (start && e.pointerId === start.id) {
        this.fkeys[start.i].classList.remove('down');
        this.pop.hidden = true;
        start = null;
      }
    });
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
