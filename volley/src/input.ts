// 操作はボタン1つ(スマホ: 右下のアクションボタン / PC: スペース)
// 押した瞬間だけが入力。押しっぱなしでは次の動作は出ない。
// スパイク・サーブの向き: スマホはボタンから左右に短くスワイプして離す、PCは押した瞬間の ←/→
export interface Press {
  t: number; // performance.now() / 1000
  dir: number | null; // PC はその場で -1/0/1。スマホは離すまで決まらない(null)
}

export class Input {
  enabled = false;
  private presses: Press[] = [];
  private keys = new Set<string>();
  private touchId: number | null = null;
  private startX = 0;
  private dx = 0;
  held = false; // スマホでボタンに触れている間
  releaseDir: number | null = null; // 最後に離したときの向き

  constructor(btn: HTMLElement, private arrowEl: HTMLElement) {
    btn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.enabled || this.touchId !== null) return;
      const t = e.changedTouches[0];
      this.touchId = t.identifier;
      this.startX = t.clientX;
      this.dx = 0;
      this.held = true;
      this.releaseDir = null;
      btn.classList.add('on');
      this.presses.push({ t: performance.now() / 1000, dir: null });
    }, { passive: false });
    const move = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.touchId) continue;
        e.preventDefault();
        this.dx = t.clientX - this.startX;
        this.showArrow();
      }
    };
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== this.touchId) continue;
        e.preventDefault();
        this.dx = t.clientX - this.startX;
        this.releaseDir = this.swipeDir();
        this.touchId = null;
        this.held = false;
        btn.classList.remove('on');
        this.arrowEl.className = '';
      }
    };
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end, { passive: false });
    window.addEventListener('touchcancel', end, { passive: false });
    // マウスでもボタンを押せる(PCで画面をクリックしたい人向け)
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      if (!this.enabled) return;
      this.presses.push({ t: performance.now() / 1000, dir: this.keyDir() });
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
      if (e.repeat || !this.enabled) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        this.presses.push({ t: performance.now() / 1000, dir: this.keyDir() });
        btn.classList.add('on');
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' || e.code === 'Enter') btn.classList.remove('on');
    });
    window.addEventListener('blur', () => this.keys.clear());
  }

  private keyDir() {
    const k = this.keys;
    return (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
  }

  // スワイプの向き(短い横移動で十分)
  swipeDir() {
    return Math.abs(this.dx) > 18 ? Math.sign(this.dx) : 0;
  }

  private showArrow() {
    const d = this.swipeDir();
    this.arrowEl.className = d < 0 ? 'l' : d > 0 ? 'r' : '';
  }

  takePress(): Press | null {
    const p = this.presses.shift() ?? null;
    this.presses.length = 0; // 連打はまとめて1回
    return p;
  }

  clear() {
    this.presses.length = 0;
    this.releaseDir = null;
  }
}
