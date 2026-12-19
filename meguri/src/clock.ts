// 現実の時刻。端末の時計がずれていたら、サーバーが返す Date ヘッダーに合わせる。
// (Date ヘッダーは1秒単位なので、ずれが2秒未満なら端末の時計をそのまま信じる)

let offsetMs = 0;
export let synced: 'server' | 'device' = 'device';

export const now = () => Date.now() + offsetMs;

export async function sync(): Promise<void> {
  try {
    const t0 = Date.now();
    const res = await fetch(location.href.split('#')[0], { method: 'HEAD', cache: 'no-store' });
    const t1 = Date.now();
    const date = res.headers.get('date');
    if (!date) return;
    const server = Date.parse(date) + 500; // 秒の途中のどこかなので真ん中をとる
    const diff = server - (t0 + t1) / 2;
    offsetMs = Math.abs(diff) < 2000 ? 0 : diff;
    synced = 'server';
  } catch {
    // つながらないときは端末の時計で動かす
  }
}
