// 画面を撮る。Claude に送る大きさに縮め、その倍率を覚えておいて座標を戻す
import { desktopCapturer, screen, type NativeImage } from 'electron';

export interface Shot {
  png: string; // base64
  w: number; // 送った画像の大きさ
  h: number;
  physW: number; // 実際の画面の大きさ(物理ピクセル)
  physH: number;
}

// 画面全体を送るときの上限。小さいほど速く安い。1366x768 程度が目安
const MAX_W = 1366;
const MAX_H = 768;
// Claude の画像の上限(computer toolset: 長辺 2576px・4784 visual tokens)
const LIMIT_EDGE = 2576;
const LIMIT_TOKENS = 4784;

function fitLimits(w: number, h: number): { w: number; h: number } {
  let s = Math.min(1, LIMIT_EDGE / Math.max(w, h));
  while (Math.ceil((w * s) / 28) * Math.ceil((h * s) / 28) > LIMIT_TOKENS) s *= 0.97;
  return { w: Math.max(1, Math.floor(w * s)), h: Math.max(1, Math.floor(h * s)) };
}

function primaryPhysical() {
  const d = screen.getPrimaryDisplay();
  return {
    id: String(d.id),
    physW: Math.round(d.size.width * d.scaleFactor),
    physH: Math.round(d.size.height * d.scaleFactor),
  };
}

async function grab(width: number, height: number): Promise<NativeImage> {
  const { id } = primaryPhysical();
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } });
  const src = sources.find((s) => s.display_id === id) ?? sources[0];
  if (!src) throw new Error('画面を撮れませんでした');
  return src.thumbnail;
}

export async function screenshot(): Promise<Shot> {
  const { physW, physH } = primaryPhysical();
  const s = Math.min(1, MAX_W / physW, MAX_H / physH);
  let w = Math.round(physW * s);
  let h = Math.round(physH * s);
  ({ w, h } = fitLimits(w, h));
  let img = await grab(w, h);
  const size = img.getSize();
  if (size.width !== w || size.height !== h) img = img.resize({ width: w, height: h, quality: 'good' });
  return { png: img.toPNG().toString('base64'), w, h, physW, physH };
}

/** 画面の一部を細かく撮る(zoom)。region はスクリーンショットの座標 */
export async function zoom(region: number[], base: { w: number; h: number }): Promise<string> {
  const { physW, physH } = primaryPhysical();
  const full = await grab(physW, physH);
  const fs = full.getSize();
  const sx = fs.width / base.w;
  const sy = fs.height / base.h;
  const [x0, y0, x1, y1] = region.map(Number);
  const rect = {
    x: Math.max(0, Math.round(Math.min(x0, x1) * sx)),
    y: Math.max(0, Math.round(Math.min(y0, y1) * sy)),
    width: Math.max(1, Math.round(Math.abs(x1 - x0) * sx)),
    height: Math.max(1, Math.round(Math.abs(y1 - y0) * sy)),
  };
  rect.width = Math.min(rect.width, fs.width - rect.x);
  rect.height = Math.min(rect.height, fs.height - rect.y);
  let img = full.crop(rect);
  // 小さい領域は拡大して見やすく。上限には収める
  const target = Math.min(4, 1280 / Math.max(rect.width, rect.height));
  let tw = Math.max(1, Math.round(rect.width * Math.max(1, target)));
  let th = Math.max(1, Math.round(rect.height * Math.max(1, target)));
  ({ w: tw, h: th } = fitLimits(tw, th));
  img = img.resize({ width: tw, height: th, quality: 'best' });
  return img.toPNG().toString('base64');
}
