/** キーボードとスマホのスティック */
export class Input {
  private keys = new Set<string>();
  private touchId: number | null = null;
  private origin = { x: 0, y: 0 };
  private stick = { x: 0, y: 0 };
  onKey: (code: string) => void = () => {};

  constructor(surface: HTMLElement, private joy: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.onKey(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || this.touchId !== null) return;
      this.touchId = e.pointerId;
      this.origin = { x: e.clientX, y: e.clientY };
      this.stick = { x: 0, y: 0 };
      joy.style.left = `${e.clientX}px`;
      joy.style.top = `${e.clientY}px`;
      joy.classList.add('on');
      this.moveKnob(0, 0);
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.touchId) return;
      let dx = e.clientX - this.origin.x;
      let dy = e.clientY - this.origin.y;
      const d = Math.hypot(dx, dy);
      const max = 48;
      if (d > max) {
        dx = (dx / d) * max;
        dy = (dy / d) * max;
      }
      this.stick = { x: dx / max, y: dy / max };
      this.moveKnob(dx, dy);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.touchId) return;
      this.touchId = null;
      this.stick = { x: 0, y: 0 };
      joy.classList.remove('on');
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  private moveKnob(dx: number, dy: number): void {
    const k = this.joy.firstElementChild as HTMLElement;
    k.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  /** 画面上の移動方向(x: 右, y: 下)。長さは0〜1 */
  axis(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (x || y) {
      const d = Math.hypot(x, y);
      return { x: x / d, y: y / d };
    }
    const d = Math.hypot(this.stick.x, this.stick.y);
    if (d < 0.15) return { x: 0, y: 0 };
    return { x: this.stick.x, y: this.stick.y };
  }

  reset(): void {
    this.keys.clear();
    this.touchId = null;
    this.stick = { x: 0, y: 0 };
    this.joy.classList.remove('on');
  }
}
