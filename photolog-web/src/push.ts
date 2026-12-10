/**
 * 通知(Web Push)。サーバーは ../push-worker。
 *   今日のログ … 毎日決めた時刻に「今日のログができました」
 *   声かけ     … 9〜21時の各 30 分、その時間にまだ撮っていなければ
 * 撮ったらサーバーに「撮った」とだけ知らせる(写真は送らない)。
 * ビルド時の環境変数: VITE_PUSH_API(Worker の URL)、VITE_VAPID_PUBLIC_KEY
 */
import { HOURLY_FROM, HOURLY_TO, type Settings } from './settings';

const API = (import.meta.env.VITE_PUSH_API as string | undefined)?.replace(/\/$/, '') ?? '';
const VAPID_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '';

export type PushState = 'unconfigured' | 'unsupported' | 'needs-install' | 'denied' | 'available';

export function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function pushState(): PushState {
  if (!API || !VAPID_KEY) return 'unconfigured';
  if (isIOS() && !isStandalone()) return 'needs-install'; // iOS はホーム画面に追加したアプリだけ
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'available';
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`通知サーバーのエラー (${res.status} ${String(json.error ?? '')})`);
  return json;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Service Worker が動いていません(公開版で開いてください)')), 5000)),
  ]);
  return reg;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  return (await registration()).pushManager.getSubscription();
}

export type PushPrefs = Pick<Settings, 'reminderTime' | 'dailyOn' | 'hourlyOn'>;

/** 通知を許可してもらい、購読してサーバーに設定を登録する(ボタンのクリックから呼ぶ) */
export async function enablePush(prefs: PushPrefs): Promise<{ nextAt: number | null; hourlyAt: number | null }> {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('通知が許可されませんでした');
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_KEY) }));
  return syncPush(prefs, sub);
}

/** 設定の変更・起動時の再登録(購読が入れ替わっていても追従する) */
export async function syncPush(prefs: PushPrefs, sub?: PushSubscription | null): Promise<{ nextAt: number | null; hourlyAt: number | null }> {
  sub ??= await currentSubscription();
  if (!sub) throw new Error('通知の登録が見つかりません。もう一度オンにしてください');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const r = await post('/subscribe', {
    subscription: sub.toJSON(), tz, time: prefs.reminderTime,
    daily: prefs.dailyOn, hourly: prefs.hourlyOn, from: HOURLY_FROM, to: HOURLY_TO,
  });
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  return { nextAt: num(r.nextAt), hourlyAt: num(r.hourlyAt) };
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return;
  await post('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

export async function testPush(kind: 'daily' | 'hourly'): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) throw new Error('通知がオンになっていません');
  await post('/test', { endpoint: sub.endpoint, kind });
}

/** 撮ったことを知らせる(その時間の声かけを止める)。1時間に1回だけ、失敗しても気にしない */
export function reportShot(now = new Date()): void {
  if (pushState() !== 'available') return;
  const hourKey = `${now.toDateString()} ${now.getHours()}`;
  if (localStorage.getItem('photolog.shotReported') === hourKey) return;
  void currentSubscription()
    .then((sub) => sub && post('/shot', { endpoint: sub.endpoint }))
    .then((r) => r && localStorage.setItem('photolog.shotReported', hourKey))
    .catch(() => {});
}
