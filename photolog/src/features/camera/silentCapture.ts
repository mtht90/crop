import type { RefObject } from 'react';
import { Platform } from 'react-native';
import type { CameraPhotoOutput, CameraRef } from 'react-native-vision-camera';

export type CapturedImage = {
  /** 一時ファイルのパス（file:// なしの場合あり） */
  tempPath: string;
  width: number | null;
  height: number | null;
};

const JPEG_QUALITY = 90;

/**
 * シャッター音なしで 1 枚撮る。
 *
 * - Android: PreviewView.takeSnapshot()。プレビュー画面のキャプチャなので無音。
 *   解像度はプレビュー（≒画面）サイズになる。
 * - iOS: VisionCamera v5 では takeSnapshot が Android 専用。
 *   暫定で PhotoOutput を enableShutterSound:false で使うが、
 *   日本など地域設定で OS が強制的に音を鳴らす端末では無音にならない。
 *   → CLAUDE.md「iOS の無音撮影」参照（Frame Output 方式へ置き換え予定）。
 */
export async function captureSilently(
  camera: RefObject<CameraRef | null>,
  photoOutput: CameraPhotoOutput,
): Promise<CapturedImage> {
  if (Platform.OS === 'android') {
    const ref = camera.current;
    if (ref == null) throw new Error('カメラの準備ができていません');
    const image = await ref.takeSnapshot();
    try {
      const tempPath = await image.saveToTemporaryFileAsync('jpg', JPEG_QUALITY);
      return { tempPath, width: image.width, height: image.height };
    } finally {
      image.dispose();
    }
  }

  // iOS 暫定実装
  const file = await photoOutput.capturePhotoToFile({ enableShutterSound: false }, {});
  return { tempPath: file.filePath, width: null, height: null };
}
