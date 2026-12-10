import { THUMB_SIZE } from './db';

/** canvas → JPEG Blob。使い終わった canvas は幅0にしてメモリを返す(iOS 対策) */
export async function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('画像を作れませんでした');
  return blob;
}

/** 画像ソースから長辺 THUMB_SIZE のサムネイルを作る */
export async function makeThumb(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const k = THUMB_SIZE / Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('画像を作れませんでした');
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return canvasToJpeg(c, 0.75);
}

/** 保存済み JPEG からサムネイルを作る(旧データの補完・復元時) */
export async function thumbFromBlob(blob: Blob): Promise<{ thumb: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  try {
    return { thumb: await makeThumb(bmp, bmp.width, bmp.height), width: bmp.width, height: bmp.height };
  } finally {
    bmp.close();
  }
}
