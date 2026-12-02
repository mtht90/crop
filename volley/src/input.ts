// スマホのタッチ(かんたん/マニュアル)とキーボード入力
export type Mode = 'auto' | 'manual';

export class Input {
  mode: Mode = 'auto';
  move = { x: 0, y: 0 }; // スティック(画面の右, 画面の奥)
  aim = { x: 0, y: 0 }; // 狙い(画面の右, 画面の奥) -1..1
  aimSet = false;
  private actions: number[] = [];
  private jumps: number[] = [];
  private keys = new Set<string>();
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private swipeId: number | null = null;
  private swipeStart = { x: 0, y: 0 };
  enabled = false;

  constructor(
    layer: HTMLElement,
    private stickEl: HTMLElement,
    private knobEl: HTMLElement,
    btnA: HTMLElement,
    btnB: HTMLElement,
  ) {
    layer.addEventListener('touchstart', (e) => this.onStart(e), { passive: false });
    layer.addEventListener('touchmove', (e) => this.onMove(e), { passive: false });
    layer.addEventListener('touchend', (e) => this.onEnd(e), { passive: false });
    layer.addEventListener('touchcancel', (e) => this.onEnd(e), { passive: false });
    layer.addEventListener('mousedown', (e) => {
      if (this.mode === 'auto' && this.enabled) {
        this.swipeId = -1;
        this.swipeStart = { x: e.clientX, y: e.clientY };
        this.press('a');
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (this.swipeId === -1) this.updateSwipe(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', () => { if (this.swipeId === -1) this.swipeId = null; });
    const bind = (el: HTMLElement, k: 'a' | 'b') => {
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); this.press(k); }, { passive: false });
      el.addEventListener('touchend', (e) => { e.preventDefault(); el.classList.remove('on'); }, { passive: false });
      el.addEventListener('mousedown', (e) => { e.stopPropagation(); this.press(k); });
    };
    bind(btnA, 'a');
    bind(btnB, 'b');
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (!this.enabled) return;
      if (e.code === 'Space' || e.code === 'KeyJ' || e.code === 'Enter') this.press('a');
      if (e.code === 'KeyK' || e.code === 'ShiftLeft') this.press('b');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  private press(k: 'a' | 'b') {
    if (!this.enabled) return;
    const t = performance.now() / 1000;
    (k === 'a' ? this.actions : this.jumps).push(t);
  }

  takeAction(): boolean { return this.actions.splice(0).length > 0; }
  takeJump(): boolean { return this.jumps.splice(0).length > 0; }
  clear() { this.actions.length = 0; this.jumps.length = 0; this.aimSet = false; this.aim = { x: 0, y: 0 }; }

  private onStart(e: TouchEvent) {
    e.preventDefault();
    if (!this.enabled) return;
    for (const t of Array.from(e.changedTouches)) {
      if (this.mode === 'manual') {
        if (this.stickId === null && t.clientX < window.innerWidth * 0.55) {
          this.stickId = t.identifier;
          this.stickOrigin = { x: t.clientX, y: t.clientY };
          this.stickEl.style.display = 'block';
          this.stickEl.style.left = `${t.clientX}px`;
          this.stickEl.style.top = `${t.clientY}px`;
          this.knobEl.style.transform = 'translate(-50%,-50%)';
        }
      } else if (this.swipeId === null) {
        this.swipeId = t.identifier;
        this.swipeStart = { x: t.clientX, y: t.clientY };
        this.press('a');
      }
    }
  }

  private updateSwipe(x: number, y: number) {
    const dx = x - this.swipeStart.x, dy = y - this.swipeStart.y;
    const d = Math.hypot(dx, dy);
    if (d > 24) {
      this.aim = { x: dx / d, y: -dy / d };
      this.aimSet = true;
    }
  }

  private onMove(e: TouchEvent) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        let dx = t.clientX - this.stickOrigin.x, dy = t.clientY - this.stickOrigin.y;
        const d = Math.hypot(dx, dy), R = 55;
        if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
        this.move = { x: dx / R, y: -dy / R };
        this.knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      }
      if (t.identifier === this.swipeId) this.updateSwipe(t.clientX, t.clientY);
    }
  }

  private onEnd(e: TouchEvent) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        this.stickId = null;
        this.move = { x: 0, y: 0 };
        this.stickEl.style.display = 'none';
      }
      if (t.identifier === this.swipeId) this.swipeId = null;
    }
  }

  // キーボードはスティック扱い
  poll() {
    const k = this.keys;
    const kx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    const ky = (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0);
    if (kx || ky) {
      const d = Math.hypot(kx, ky);
      if (this.mode === 'manual') this.move = { x: kx / d, y: ky / d };
      this.aim = { x: kx / d, y: ky / d };
      this.aimSet = true;
    } else if (this.stickId === null && this.mode === 'manual') {
      this.move = { x: 0, y: 0 };
    }
    if (this.mode === 'manual' && !kx && !ky) {
      // スティックを倒している向きが狙い(離すとおまかせ)
      if (this.move.x || this.move.y) {
        this.aim = { ...this.move };
        this.aimSet = true;
      } else this.aimSet = false;
    }
  }
}
