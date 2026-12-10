/**
 * カメラ: getUserMedia で映像を流し、撮影は「今の1コマを canvas に描いて JPEG にする」だけ。
 * OS のシャッター処理を通らないので、iPhone(日本)でも Android でも音は鳴らない。
 */
export type Shot = { blob: Blob; width: number; height: number };

const JPEG_QUALITY = 0.9;

export class Camera {
  private stream: MediaStream | null = null;
  constructor(private video: HTMLVideoElement) {}

  get running(): boolean {
    return this.stream?.active ?? false;
  }

  async start(): Promise<void> {
    if (this.running) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('このブラウザではカメラを使えません(https で開いているか確認してください)');
    }
    // 背面カメラ・できるだけ高解像度。無理なら端末が近い値を選ぶ
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 3840 },
        height: { ideal: 2160 },
      },
    });
    this.video.srcObject = this.stream;
    await this.video.play().catch(() => {});
    if (this.video.videoWidth === 0) {
      await new Promise<void>((r) => this.video.addEventListener('loadedmetadata', () => r(), { once: true }));
    }
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  async capture(): Promise<Shot> {
    const v = this.video;
    const width = v.videoWidth;
    const height = v.videoHeight;
    if (!this.running || width === 0) throw new Error('カメラの準備ができていません');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('画像を作れませんでした');
    ctx.drawImage(v, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', JPEG_QUALITY));
    // iOS は大きな canvas を明示的に縮めないとメモリが解放されにくい
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error('画像を作れませんでした');
    return { blob, width, height };
  }
}

/** getUserMedia のエラーを日本語の案内にする */
export function describeCameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return 'カメラが許可されていません。ブラウザ(または設定アプリ)でカメラを許可してください。';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'カメラが見つかりませんでした。';
  if (name === 'NotReadableError') return '他のアプリがカメラを使っています。閉じてからもう一度試してください。';
  return e instanceof Error ? e.message : 'カメラを起動できませんでした。';
}
