// 画面の向き: スマホを縦に持っているとき(画面の回転ロック中・iPhone のホーム画面アプリなど)は、
// ページ全体を 90° 回して横向きで表示する。スマホを左に倒して(横持ちで)遊ぶ。
//
// view.w / view.h … ゲームから見た画面の幅・高さ(回しているときは入れ替わる)
// toView(x, y) … タッチの位置(画面の座標)を、ゲームの座標に直す
export const view = { rot: false, w: window.innerWidth, h: window.innerHeight };

const coarse = window.matchMedia('(pointer: coarse)');

export function updateView() {
  const W = window.innerWidth, H = window.innerHeight;
  const rot = coarse.matches && W < H;
  view.rot = rot;
  view.w = rot ? H : W;
  view.h = rot ? W : H;
  const root = document.documentElement, b = document.body;
  root.classList.toggle('rot', rot);
  // 横長でたて幅の小さい画面(横持ちのスマホ)用のレイアウト
  root.classList.toggle('phoneL', view.w > view.h && view.h <= 520);
  if (rot) {
    // 縦の画面の上に、横長の body を 90° 回して置く(右回り。上端が画面の右へ)
    b.style.width = `${H}px`;
    b.style.height = `${W}px`;
  } else {
    b.style.width = '';
    b.style.height = '';
  }
}

export function toView(x: number, y: number) {
  return view.rot ? { x: y, y: window.innerWidth - x } : { x, y };
}

// 回しているときは、ブラウザのスクロールが向きと合わないので、指の動きで自分でスクロールする
let scrollEl: HTMLElement | null = null;
let last = { x: 0, y: 0 };
function scrollable(el: Element | null): HTMLElement | null {
  for (let e = el as HTMLElement | null; e && e !== document.body; e = e.parentElement) {
    const s = getComputedStyle(e).overflowY;
    if ((s === 'auto' || s === 'scroll') && e.scrollHeight > e.clientHeight + 1) return e;
  }
  return null;
}
window.addEventListener('touchstart', (e) => {
  if (!view.rot) return;
  const t = e.touches[0];
  scrollEl = scrollable(e.target as Element);
  last = toView(t.clientX, t.clientY);
}, { passive: true });
window.addEventListener('touchmove', (e) => {
  if (!view.rot || !scrollEl) return;
  const t = e.touches[0];
  const p = toView(t.clientX, t.clientY);
  scrollEl.scrollTop -= p.y - last.y;
  last = p;
}, { passive: true });
window.addEventListener('touchend', () => { scrollEl = null; }, { passive: true });

window.addEventListener('resize', updateView);
coarse.addEventListener?.('change', updateView);
updateView();
