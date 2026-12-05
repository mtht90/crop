// 操作(自分の選手を自分で動かす)
//
// PC:   WASD 移動 / Ctrl ダッシュ / マウスで狙う / 左クリック レシーブ・スパイク(空中で長押しでため)
//       E トス(長押しで低く速いトス)/ Space ジャンプ(長押しでため)/ 右クリック 飛びつき・ブロック
// スマホ(横持ち): 左で移動スティック、右のボタンで各アクション(狙いは自動)
import { view, toView } from './view';

export type Btn = 'hit' | 'set' | 'jump' | 'dive';

interface BtnState { held: boolean; down: number; up: number; pressedAt: number }

export class Input {
  enabled = false;
  move = { x: 0, y: 0 }; // 画面の右, 画面の奥(ネットの方)
  sprint = false;
  // 狙い: PC はマウスの画面上の位置(-1..1)、スマホはなぞった量
  pointer: { x: number; y: number } | null = null;
  aimDelta = { x: 0, y: 0 }; // スマホ: 前回から動いた量(px)
  touchMode = false;
  private btns: Record<Btn, BtnState> = {
    hit: { held: false, down: 0, up: 0, pressedAt: 0 },
    set: { held: false, down: 0, up: 0, pressedAt: 0 },
    jump: { held: false, down: 0, up: 0, pressedAt: 0 },
    dive: { held: false, down: 0, up: 0, pressedAt: 0 },
  };
  private keys = new Set<string>();
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private stickMove = { x: 0, y: 0 };
  private aimId: number | null = null;
  private aimLast = { x: 0, y: 0 };
  private lastW = 0;

  constructor(
    layer: HTMLElement,
    private stickEl: HTMLElement,
    private knobEl: HTMLElement,
    buttons: Record<Btn, HTMLElement>,
  ) {
    // ---- タッチ ----
    layer.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.touchMode = true;
      document.body.classList.add('touch');
      if (!this.enabled) return;
      for (const t of Array.from(e.changedTouches)) {
        const p = toView(t.clientX, t.clientY);
        if (p.x < view.w * 0.45) {
          if (this.stickId !== null) continue;
          this.stickId = t.identifier;
          this.stickOrigin = { x: p.x, y: p.y };
          this.stickEl.style.display = 'block';
          this.stickEl.style.left = `${p.x}px`;
          this.stickEl.style.top = `${p.y}px`;
          this.knobEl.style.transform = 'translate(-50%,-50%)';
        } else if (this.aimId === null) {
          this.aimId = t.identifier;
          this.aimLast = { x: p.x, y: p.y };
        }
      }
    }, { passive: false });
    window.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        const p = toView(t.clientX, t.clientY);
        if (t.identifier === this.stickId) {
          let dx = p.x - this.stickOrigin.x, dy = p.y - this.stickOrigin.y;
          const d = Math.hypot(dx, dy), R = 56;
          if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
          this.stickMove = { x: dx / R, y: -dy / R };
          this.knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
          e.preventDefault();
        } else if (t.identifier === this.aimId) {
          this.aimDelta.x += p.x - this.aimLast.x;
          this.aimDelta.y += p.y - this.aimLast.y;
          this.aimLast = { x: p.x, y: p.y };
          e.preventDefault();
        }
      }
    }, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickId) {
          this.stickId = null;
          this.stickMove = { x: 0, y: 0 };
          this.stickEl.style.display = 'none';
        }
        if (t.identifier === this.aimId) this.aimId = null;
      }
    };
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    for (const [k, el] of Object.entries(buttons) as [Btn, HTMLElement][]) {
      el.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.touchMode = true;
        document.body.classList.add('touch');
        el.classList.add('on');
        this.press(k);
        // ボタンを押したまま指をずらしても狙える
        const t = e.changedTouches[0];
        if (this.aimId === null) { this.aimId = t.identifier; this.aimLast = toView(t.clientX, t.clientY); }
      }, { passive: false });
      const up = (e: TouchEvent) => { e.preventDefault(); el.classList.remove('on'); this.release(k); };
      el.addEventListener('touchend', up, { passive: false });
      el.addEventListener('touchcancel', up, { passive: false });
    }

    // ---- マウス ----
    layer.addEventListener('mousemove', (e) => {
      if (this.touchMode) return;
      const p = toView(e.clientX, e.clientY);
      this.pointer = { x: (p.x / view.w) * 2 - 1, y: -(p.y / view.h) * 2 + 1 };
    });
    layer.addEventListener('mousedown', (e) => {
      if (this.touchMode) return;
      e.preventDefault();
      if (e.button === 0) this.press('hit');
      if (e.button === 2) this.press('dive');
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.release('hit');
      if (e.button === 2) this.release('dive');
    });
    layer.addEventListener('contextmenu', (e) => e.preventDefault());

    // ---- キーボード ----
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyW') {
        // W の2度押しでダッシュ
        const t = performance.now();
        if (t - this.lastW < 280) this.keys.add('DashW');
        this.lastW = t;
      }
      if (e.code === 'Space') this.press('jump');
      if (e.code === 'KeyE') this.press('set');
      if (e.code === 'KeyJ') this.press('hit');
      if (e.code === 'KeyK') this.press('dive');
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyW') this.keys.delete('DashW');
      if (e.code === 'Space') this.release('jump');
      if (e.code === 'KeyE') this.release('set');
      if (e.code === 'KeyJ') this.release('hit');
      if (e.code === 'KeyK') this.release('dive');
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      for (const k of Object.keys(this.btns) as Btn[]) this.release(k);
    });
  }

  private press(k: Btn) {
    if (!this.enabled) return;
    const b = this.btns[k];
    if (b.held) return;
    b.held = true;
    b.down++;
    b.pressedAt = performance.now() / 1000;
  }
  private release(k: Btn) {
    const b = this.btns[k];
    if (!b.held) return;
    b.held = false;
    b.up++;
  }

  // 押された(このフレームで1回だけ true)
  pressed(k: Btn) { const b = this.btns[k]; if (b.down > 0) { b.down = 0; return true; } return false; }
  released(k: Btn) { const b = this.btns[k]; if (b.up > 0) { b.up = 0; return true; } return false; }
  held(k: Btn) { return this.btns[k].held; }
  heldFor(k: Btn) { const b = this.btns[k]; return b.held ? performance.now() / 1000 - b.pressedAt : 0; }

  poll() {
    const k = this.keys;
    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const ky = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (kx || ky) {
      const d = Math.hypot(kx, ky);
      this.move = { x: kx / d, y: ky / d };
    } else this.move = { ...this.stickMove };
    const stickLen = Math.hypot(this.stickMove.x, this.stickMove.y);
    this.sprint = k.has('ControlLeft') || k.has('ControlRight') || k.has('DashW') || (this.touchMode && stickLen > 0.97);
  }

  takeAimDelta() {
    const d = { ...this.aimDelta };
    this.aimDelta = { x: 0, y: 0 };
    return d;
  }

  clear() {
    for (const b of Object.values(this.btns)) { b.down = 0; b.up = 0; }
  }
}
