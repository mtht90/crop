import './style.css';
import { CalendarView } from './calendar';
import { Camera, describeCameraError } from './camera';
import { addPhoto, lastOn, requestPersistence, shotsOn } from './db';
import { hhmm, isDateKey, toDateKey } from './date';
import { pushState, reportShot, syncPush } from './push';
import { loadSettings, saveSettings, todayAt } from './settings';
import { SettingsView } from './settingsView';
import { Slideshow } from './show';
import { $ } from './ui';

{
  const screens = { camera: $('camera'), show: $('show'), cal: $('cal'), settings: $('settings') };
  const camera = new Camera($<HTMLVideoElement>('video'));
  const show = new Slideshow();
  const cal = new CalendarView((h) => (location.hash = h));
  const settings = new SettingsView();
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

  /** 6〜24時のタイムライン(1マス=1時間)。撮った時間が黄緑で伸び、今の時間は白枠 */
  const TL_FROM = 6;
  const tl = $('timeline');
  tl.replaceChildren(...Array.from({ length: 24 - TL_FROM }, () => document.createElement('span')));

  function paintClock() {
    $('clock').textContent = hhmm(new Date());
  }

  async function refreshToday() {
    const now = new Date();
    const key = toDateKey(now);
    const shots = await shotsOn(key);
    const n = shots.length;
    $('count').textContent = `今日 ${n} カット`;
    paintClock();

    const perHour = new Map<number, number>();
    for (const s of shots) {
      const h = new Date(s.takenAt).getHours();
      perHour.set(h, (perHour.get(h) ?? 0) + 1);
    }
    const nowH = now.getHours();
    [...tl.children].forEach((el, k) => {
      const h = TL_FROM + k;
      const c = perHour.get(h) ?? 0;
      el.className = [c ? 'on' : '', c > 1 ? 'many' : '', !c && h < nowH ? 'past' : '', h === nowH ? 'now' : ''].filter(Boolean).join(' ');
    });
    const filled = [...perHour.keys()].filter((h) => h >= TL_FROM).length;
    tl.setAttribute('aria-label', `今日のタイムライン: ${24 - TL_FROM}時間のうち ${filled}時間で撮影`);
    $('nudge').textContent = perHour.has(nowH) ? `${nowH}時台は撮れています ・ 無音で撮影` : `${nowH}時台はまだ ・ 1枚どうぞ`;

    const last = await lastOn(key);
    if (thumbUrl) URL.revokeObjectURL(thumbUrl);
    thumbUrl = last ? URL.createObjectURL(last.blob) : '';
    $('thumb').style.backgroundImage = thumbUrl ? `url("${thumbUrl}")` : '';
    $('thumb').classList.toggle('empty', !last);
    $('thumbTime').textContent = last ? hhmm(last.takenAt) : '';
    // アプリ内リマインダー: 通知時刻を過ぎていて、今日の写真があり、まだ再生していない
    const s = loadSettings();
    $('reminder').hidden = !(n > 0 && s.lastViewedDay !== key && now.getTime() >= todayAt(s.reminderTime, now).getTime());
  }

  function bump() {
    for (const id of ['thumb', 'count']) {
      const el = $(id);
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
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
    if (busy || screens.camera.hidden) return;
    busy = true;
    const flash = $('flash');
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on'); // 無音なので画面のフラッシュで知らせる
    navigator.vibrate?.(15);
    try {
      const { thumb, ...shot } = await camera.capture();
      const now = new Date();
      await addPhoto({ ...shot, dateKey: toDateKey(now), takenAt: now.getTime() }, thumb);
      await refreshToday();
      bump();
      if (loadSettings().hourlyOn) reportShot(now); // この時間の声かけを止める
      void requestPersistence();
    } catch (e) {
      toast(e instanceof Error ? e.message : '撮影に失敗しました');
    } finally {
      busy = false;
    }
  }

  function showOnly(name: keyof typeof screens) {
    for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
    if (name !== 'camera') camera.stop();
    if (name !== 'show') show.close();
    if (name !== 'cal') cal.close();
  }

  // ルーティング(location.hash)
  //   なし / #camera … カメラ   #day-YYYY-MM-DD / #today … その日のログ(再生)
  //   #calendar / #calendar-YYYY-MM … これまでのログ   #settings … 設定
  async function route() {
    const h = location.hash.slice(1);
    const day = h === 'today' ? toDateKey() : h.startsWith('day-') && isDateKey(h.slice(4)) ? h.slice(4) : null;
    if (day) {
      showOnly('show');
      if (day === toDateKey()) saveSettings({ lastViewedDay: day });
      await show.open(day);
    } else if (h === 'calendar' || /^calendar-\d{4}-\d{2}$/.test(h)) {
      showOnly('cal');
      await cal.open(h.slice(9) || undefined);
    } else if (h === 'settings') {
      showOnly('settings');
      await settings.open();
    } else {
      showOnly('camera');
      await Promise.all([startCamera(), refreshToday()]);
    }
  }

  $('shutter').addEventListener('click', shoot);
  $('retry').addEventListener('click', startCamera);
  $('thumb').addEventListener('click', () => (location.hash = `day-${toDateKey()}`));
  // スライドショーを閉じたら、来た画面(カレンダーなど)へ戻る。直接開いたときはカメラへ
  let cameFrom = '';
  window.addEventListener('hashchange', (e) => {
    const prev = new URL(e.oldURL).hash.slice(1);
    if (!location.hash.startsWith('#day-') && location.hash !== '#today') cameFrom = '';
    else if (prev.startsWith('calendar')) cameFrom = prev;
    void route();
  });
  const closeShow = () => (location.hash = cameFrom || '');
  $('close').addEventListener('click', closeShow);
  $('endClose').addEventListener('click', closeShow);
  // 時計と「今の時間」の表示を進める(時間が変わったらタイムラインも)
  let lastHour = new Date().getHours();
  setInterval(() => {
    if (screens.camera.hidden || document.hidden) return;
    paintClock();
    if (new Date().getHours() !== lastHour) { lastHour = new Date().getHours(); void refreshToday(); }
  }, 10_000);
  document.addEventListener('keydown', (e) => {
    if (!screens.camera.hidden && (e.key === ' ' || e.key === 'Enter') && e.target === document.body) {
      e.preventDefault();
      void shoot();
    }
  });

  // 裏に回ったらカメラを止め、戻ったら再開(日付が変わっていれば枚数も更新)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) camera.stop();
    else if (!screens.camera.hidden) void Promise.all([startCamera(), refreshToday()]);
  });

  void route();

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
    // 通知の購読はブラウザ側で入れ替わることがあるので、1日1回サーバーに登録し直す
    const s = loadSettings();
    const today = toDateKey();
    if ((s.dailyOn || s.hourlyOn) && pushState() === 'available' && localStorage.getItem('photolog.pushSynced') !== today) {
      syncPush(s).then(() => localStorage.setItem('photolog.pushSynced', today)).catch(() => {});
    }
  }
}
