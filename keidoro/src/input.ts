// 操作:キーボード+マウス、またはスマホのタッチ(左でスティック、右で視点、ボタンでダッシュ)
export class Input {
  moveX = 0; // 右が+
  moveY = 0; // 前が+
  sprint = false;
  lookDX = 0;
  lookDY = 0;
  zoom = 0;
  private keys = new Set<string>();
  private stickId: number | null = null;
  private lookId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private lookLast = { x: 0, y: 0 };
  private mouseDown = false;
  private touchSprint = false;
  readonly touchUI: HTMLElement;
  private stickKnob: HTMLElement;
  private stickBase: HTMLElement;

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    el.addEventListener('mousedown', (e) => {
      if (e.button === 0 || e.button === 2) this.mouseDown = true;
      if (document.pointerLockElement !== el) el.requestPointerLock?.()?.catch?.(() => {});
    });
    addEventListener('mouseup', () => (this.mouseDown = false));
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === el || this.mouseDown) {
        this.lookDX += e.movementX;
        this.lookDY += e.movementY;
      }
    });
    el.addEventListener('wheel', (e) => (this.zoom += Math.sign(e.deltaY)), { passive: true });
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    // タッチ操作のUI
    this.touchUI = document.createElement('div');
    this.touchUI.className = 'touch-ui';
    this.touchUI.innerHTML = '<div class="stick-base"><div class="stick-knob"></div></div><button class="dash-btn" type="button">ダッシュ</button>';
    this.stickBase = this.touchUI.querySelector('.stick-base')!;
    this.stickKnob = this.touchUI.querySelector('.stick-knob')!;
    const dash = this.touchUI.querySelector<HTMLButtonElement>('.dash-btn')!;
    dash.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchSprint = true;
      dash.classList.add('on');
    });
    dash.addEventListener('touchend', (e) => {
      e.preventDefault();
      this.touchSprint = false;
      dash.classList.remove('on');
    });

    el.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
    el.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
    el.addEventListener('touchend', (e) => this.onTouchEnd(e));
    el.addEventListener('touchcancel', (e) => this.onTouchEnd(e));
    if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  }

  private onTouchStart(e: TouchEvent) {
    e.preventDefault();
    document.body.classList.add('touch');
    for (const t of Array.from(e.changedTouches)) {
      if (t.clientX < innerWidth * 0.45 && this.stickId === null) {
        this.stickId = t.identifier;
        this.stickOrigin = { x: t.clientX, y: t.clientY };
        this.stickBase.style.left = `${t.clientX}px`;
        this.stickBase.style.top = `${t.clientY}px`;
        this.stickBase.classList.add('on');
      } else if (this.lookId === null) {
        this.lookId = t.identifier;
        this.lookLast = { x: t.clientX, y: t.clientY };
      }
    }
  }
  private onTouchMove(e: TouchEvent) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        const R = 60;
        let dx = t.clientX - this.stickOrigin.x, dy = t.clientY - this.stickOrigin.y;
        const len = Math.hypot(dx, dy);
        if (len > R) (dx *= R / len), (dy *= R / len);
        this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.moveX = dx / R;
        this.moveY = -dy / R;
      } else if (t.identifier === this.lookId) {
        this.lookDX += (t.clientX - this.lookLast.x) * 1.6;
        this.lookDY += (t.clientY - this.lookLast.y) * 1.6;
        this.lookLast = { x: t.clientX, y: t.clientY };
      }
    }
  }
  private onTouchEnd(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        this.stickId = null;
        this.moveX = this.moveY = 0;
        this.stickKnob.style.transform = '';
        this.stickBase.classList.remove('on');
      } else if (t.identifier === this.lookId) this.lookId = null;
    }
  }

  /** 毎フレーム呼ぶ。キーボードの状態を移動量に反映する */
  poll() {
    if (this.stickId === null) {
      const k = this.keys;
      this.moveX = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      this.moveY = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const len = Math.hypot(this.moveX, this.moveY);
      if (len > 1) (this.moveX /= len), (this.moveY /= len);
    }
    this.sprint = this.touchSprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Space');
  }

  consumeLook() {
    const r = { dx: this.lookDX, dy: this.lookDY, zoom: this.zoom };
    this.lookDX = this.lookDY = this.zoom = 0;
    return r;
  }

  releasePointer() {
    if (document.pointerLockElement === this.el) document.exitPointerLock();
  }
}
