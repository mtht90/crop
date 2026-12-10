import './style.css';
import { Camera, describeCameraError } from './camera';
import { addPhoto, countOn, lastOn, requestPersistence } from './db';
import { isDateKey, toDateKey } from './date';
import { Slideshow } from './show';

{
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const cameraScreen = $('camera');
  const showScreen = $('show');
  const camera = new Camera($<HTMLVideoElement>('video'));
  const show = new Slideshow();
  let busy = false;
  let thumbUrl = '';
  let toastTimer = 0;

  const toast = (msg: string) => {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (t.hidden = true), 3000);
  };

  async function refreshToday() {
    const key = toDateKey();
    $('count').textContent = `今日 ${await countOn(key)} 枚`;
    const last = await lastOn(key);
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    thumbUrl = last ? URL.createObjectURL(last.blob) : '';
    $('thumb').style.backgroundImage = thumbUrl ? `url("${thumbUrl}")` : '';
    $('thumb').classList.toggle('empty', !last);
  }

  async function startCamera() {
    $('notice').hidden = true;
    try {
      await camera.start();
    } catch (e) {
      $('noticeText').textContent = describeCameraError(e);
      $('notice').hidden = false;
    }
  }

  async function shoot() {
    if (busy) return;
    busy = true;
    const flash = $('flash');
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on'); // 無音なので画面のフラッシュで知らせる
    navigator.vibrate?.(15);
    try {
      const shot = await camera.capture();
      const now = new Date();
      await addPhoto({ ...shot, dateKey: toDateKey(now), takenAt: now.getTime() });
      await refreshToday();
      void requestPersistence();
    } catch (e) {
      toast(e instanceof Error ? e.message : '撮影に失敗しました');
    } finally {
      busy = false;
    }
  }

  // ルーティング: '' = カメラ / '#day-YYYY-MM-DD' = その日のスライドショー / '#today' = 今日
  async function route() {
    const h = location.hash.slice(1);
    const key = h === 'today' ? toDateKey() : h.startsWith('day-') && isDateKey(h.slice(4)) ? h.slice(4) : null;
    if (key) {
      camera.stop();
      cameraScreen.hidden = true;
      showScreen.hidden = false;
      await show.open(key);
    } else {
      show.close();
      showScreen.hidden = true;
      cameraScreen.hidden = false;
      await Promise.all([startCamera(), refreshToday()]);
    }
  }

  $('shutter').addEventListener('click', shoot);
  $('retry').addEventListener('click', startCamera);
  $('thumb').addEventListener('click', () => (location.hash = `day-${toDateKey()}`));
  $('close').addEventListener('click', () => (location.hash = ''));
  document.addEventListener('keydown', (e) => {
    if (!cameraScreen.hidden && (e.key === ' ' || e.key === 'Enter') && e.target === document.body) {
      e.preventDefault();
      void shoot();
    }
  });
  window.addEventListener('hashchange', route);

  // 裏に回ったらカメラを止め、戻ったら再開(日付が変わっていれば枚数も更新)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) camera.stop();
    else if (!cameraScreen.hidden) void Promise.all([startCamera(), refreshToday()]);
  });

  void route();

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
