/** タッチ端末用の画面キーボード(ローマ字入力用の QWERTY) */

const ROWS = ['qwertyuiop', 'asdfghjkl-', 'zxcvbnm,./'];

export const isTouch = () =>
  'ontouchstart' in window || navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;

export class TouchKeyboard {
  readonly el: HTMLDivElement;
  private keys = new Map<string, HTMLButtonElement>();
  private nextKey: HTMLButtonElement | null = null;

  constructor(onKey: (k: string) => void, onQuit: () => void) {
    const el = (this.el = document.createElement('div'));
    el.id = 'tkb';
    el.hidden = true;
    const mk = (label: string, key: string, cls = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tk ${cls}`;
      b.textContent = label;
      b.dataset.key = key;
      this.keys.set(key, b);
      return b;
    };
    for (const row of ROWS) {
      const r = document.createElement('div');
      r.className = 'tkrow';
      for (const ch of row) r.appendChild(mk(ch, ch));
      el.appendChild(r);
    }
    const last = document.createElement('div');
    last.className = 'tkrow';
    last.appendChild(mk('やめる', 'Escape', 'wide quit'));
    last.appendChild(mk('!', '!'));
    last.appendChild(mk('?', '?'));
    last.appendChild(mk('space', ' ', 'space'));
    el.appendChild(last);

    // pointerdown で即反応(click だと遅れる)。複数の指で同時に押してもよい
    el.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.tk');
      e.preventDefault();
      if (!b) return;
      b.classList.remove('hit');
      void b.offsetWidth;
      b.classList.add('hit');
      navigator.vibrate?.(8);
      const k = b.dataset.key!;
      if (k === 'Escape') onQuit();
      else onKey(k);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.appendChild(el);
  }

  show(on: boolean) {
    this.el.hidden = !on;
    document.body.classList.toggle('tkb-on', on);
  }

  /** 次に打つキーを光らせる */
  hint(ch: string | undefined) {
    this.nextKey?.classList.remove('next');
    this.nextKey = (ch && this.keys.get(ch)) || null;
    this.nextKey?.classList.add('next');
  }

  miss(ch: string) {
    const b = this.keys.get(ch);
    if (!b) return;
    b.classList.remove('bad');
    void b.offsetWidth;
    b.classList.add('bad');
  }
}
