// Kawaii GUI Pack(PocoGamesCo)の 1枚絵(3000×3000)から、部品を切り出して表示する。
// 座標は scripts でアルファから測ったもの。

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SHEET = './assets/ui/kawaii-panels.png';
const SHEET_SIZE = 3000;

export const KAWAII = {
  squareOrange: { x: 24, y: 28, w: 268, h: 264 },
  squarePink: { x: 1024, y: 28, w: 272, h: 264 },
  squareGreen: { x: 2016, y: 28, w: 272, h: 264 },
  pillBlue: { x: 24, y: 1856, w: 472, h: 188 },
  pillOrange: { x: 520, y: 1856, w: 472, h: 188 },
  pillPink: { x: 1512, y: 1856, w: 472, h: 188 },
  pillPurple: { x: 2508, y: 1856, w: 472, h: 188 },
} satisfies Record<string, Box>;

/** 部品を幅 width(px)で表示する要素を作る */
export function sprite(box: Box, width: number) {
  const k = width / box.w;
  const e = document.createElement('div');
  e.className = 'sprite';
  e.style.width = `${width}px`;
  e.style.height = `${box.h * k}px`;
  e.style.backgroundImage = `url(${SHEET})`;
  e.style.backgroundSize = `${SHEET_SIZE * k}px ${SHEET_SIZE * k}px`;
  e.style.backgroundPosition = `${-box.x * k}px ${-box.y * k}px`;
  return e;
}
