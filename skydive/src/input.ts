// キーボードとゲームパッドの入力をまとめる
export interface Controls {
  steerX: number; // -1 左 .. 1 右
  fwd: number; // -1 後ろ .. 1 前
  dive: boolean; // 頭を下にして速く落ちる
  action: boolean; // ジャンプ / 開傘 / フレア(押している間)
  actionPressed: boolean; // 押した瞬間
  pausePressed: boolean;
  camPressed: boolean;
}

const keys = new Set<string>();
const pressed = new Set<string>();

window.addEventListener('keydown', (e) => {
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

let padPrev: boolean[] = [];

export function readControls(): Controls {
  const k = (c: string) => keys.has(c);
  let steerX = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
  let fwd = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
  let dive = k('ShiftLeft') || k('ShiftRight');
  let action = k('Space') || k('Enter');
  let actionPressed = pressed.has('Space') || pressed.has('Enter');
  let pausePressed = pressed.has('Escape') || pressed.has('KeyP');
  let camPressed = pressed.has('KeyC');
  pressed.clear();

  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const ax = p.axes[0] ?? 0;
    const ay = p.axes[1] ?? 0;
    if (Math.abs(ax) > 0.15) steerX = ax;
    if (Math.abs(ay) > 0.15) fwd = -ay;
    const b = p.buttons.map((x) => x.pressed);
    if (b[12]) fwd = 1;
    if (b[13]) fwd = -1;
    if (b[14]) steerX = -1;
    if (b[15]) steerX = 1;
    if (b[7] || b[6] || b[1]) dive = true;
    if (b[0]) action = true;
    if (b[0] && !padPrev[0]) actionPressed = true;
    if (b[9] && !padPrev[9]) pausePressed = true;
    if (b[3] && !padPrev[3]) camPressed = true;
    padPrev = b;
    break;
  }
  return { steerX, fwd, dive, action, actionPressed, pausePressed, camPressed };
}
