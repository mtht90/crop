import { isTouch } from './render';

/** Keyboard + mouse (PC) and floating dual virtual sticks (touch). */
export const input = {
  move: { x: 0, y: 0 },       // -1..1, y = forward (screen up)
  aim: { x: 0, y: 0, on: false }, // right stick direction (touch)
  mouse: { x: 0, y: 0, on: false }, // NDC
  usingTouch: isTouch,
  pausePressed: false,
  burstPressed: false,
  enabled: false,
};
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Escape' || e.code === 'KeyP') input.pausePressed = true;
  if (e.code === 'Space' || e.code === 'Enter') input.burstPressed = true;
  input.usingTouch = false;
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); input.pausePressed = true; });
window.addEventListener('mousemove', (e) => {
  input.mouse.x = (e.clientX / window.innerWidth) * 2 - 1; input.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1; input.mouse.on = true;
  input.usingTouch = false;
});
document.addEventListener('mouseleave', () => { input.mouse.on = false; });

// ---------- touch sticks ----------
interface Stick { id: number; ox: number; oy: number; x: number; y: number; base: HTMLDivElement; knob: HTMLDivElement }
const R = 56;
const sticks: { L: Stick | null; R: Stick | null } = { L: null, R: null };
let layer: HTMLDivElement;
function mk(side: 'L' | 'R', id: number, x: number, y: number): Stick {
  const base = document.createElement('div'); base.className = 'stick ' + side; const knob = document.createElement('div'); knob.className = 'knob'; base.appendChild(knob);
  base.style.left = x + 'px'; base.style.top = y + 'px'; layer.appendChild(base);
  return { id, ox: x, oy: y, x: 0, y: 0, base, knob };
}
function upd(s: Stick, x: number, y: number) {
  let dx = x - s.ox, dy = y - s.oy; const L = Math.hypot(dx, dy);
  if (L > R) { // drag the base along so the stick never "runs out"
    const k = (L - R) / L; s.ox += dx * k; s.oy += dy * k; dx = x - s.ox; dy = y - s.oy;
    s.base.style.left = s.ox + 'px'; s.base.style.top = s.oy + 'px';
  }
  s.x = dx / R; s.y = -dy / R; s.knob.style.transform = `translate(${dx}px, ${dy}px)`;
}
export function initTouch(host: HTMLElement) {
  layer = document.createElement('div'); layer.id = 'sticks'; host.appendChild(layer);
  const opts = { passive: false } as AddEventListenerOptions;
  layer.addEventListener('touchstart', (e) => {
    if (!input.enabled) return; e.preventDefault(); input.usingTouch = true;
    for (const t of Array.from(e.changedTouches)) {
      const side = 'L'; // the whole screen is a floating move stick (attacks + aiming are automatic)
      if (!sticks[side]) sticks[side] = mk(side, t.identifier, t.clientX, t.clientY);
    }
  }, opts);
  layer.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) for (const s of [sticks.L, sticks.R]) if (s && s.id === t.identifier) upd(s, t.clientX, t.clientY);
  }, opts);
  const end = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) for (const side of ['L', 'R'] as const) { const s = sticks[side]; if (s && s.id === t.identifier) { s.base.remove(); sticks[side] = null; } }
  };
  layer.addEventListener('touchend', end); layer.addEventListener('touchcancel', end);
}
export function clearSticks() { for (const side of ['L', 'R'] as const) { sticks[side]?.base.remove(); sticks[side] = null; } }

export function pollInput() {
  let x = 0, y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  if (sticks.L) { x = sticks.L.x; y = sticks.L.y; }
  // gamepad (bonus): left stick move, right stick aim
  const gp = navigator.getGamepads?.()[0];
  let gax = 0, gay = 0;
  if (gp) {
    const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
    if (dz(gp.axes[0]) || dz(gp.axes[1])) { x = dz(gp.axes[0]); y = -dz(gp.axes[1]); }
    gax = dz(gp.axes[2] ?? 0); gay = -dz(gp.axes[3] ?? 0);
    if (gp.buttons[9]?.pressed && !(input as any)._gpStart) input.pausePressed = true;
    if (gp.buttons[0]?.pressed && !(input as any)._gpA) input.burstPressed = true; (input as any)._gpA = gp.buttons[0]?.pressed;
    (input as any)._gpStart = gp.buttons[9]?.pressed;
  }
  const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L; }
  input.move.x = x; input.move.y = y;
  void gax; void gay; input.aim.on = false; // aiming is fully automatic
}
