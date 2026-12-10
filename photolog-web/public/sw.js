// オフラインでも開けるようにするキャッシュ(写真そのものは IndexedDB にあり、ここでは扱わない)
//   ページ本体 … ネット優先、つながらないときは保存した物
//   それ以外 … 保存した物を優先
const CACHE = 'photolog-v2';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const list = await (await fetch('./precache.json', { cache: 'no-cache' })).json();
    await c.addAll(['./', ...list]);
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); return res; })
        .catch(() => caches.match('./')),
    );
    return;
  }

  e.respondWith(
    caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});

// ---- 通知(push-worker から届く) ----
// 今日のログ: { type: 'daily',  dateKey: 'YYYY-MM-DD', url, test? }
// 声かけ:     { type: 'hourly', dateKey, hour: 0-23, url, test? }

/** その日の撮影時刻(epoch ms)を古い順に IndexedDB から読む。DB がまだ無ければ作らずに [] */
function timesOn(dateKey) {
  return new Promise((resolve) => {
    const req = indexedDB.open('photolog');
    req.onupgradeneeded = () => req.transaction.abort(); // 存在しない DB を空で作らない
    req.onerror = () => resolve([]);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const out = [];
        const c = db.transaction('photos').objectStore('photos').index('byDate')
          .openKeyCursor(IDBKeyRange.bound([dateKey, -Infinity], [dateKey, Infinity]));
        c.onsuccess = () => {
          const cur = c.result;
          if (!cur) { resolve(out); db.close(); return; }
          out.push(cur.key[1]);
          cur.continue();
        };
        c.onerror = () => { resolve(out); db.close(); };
      } catch { resolve([]); db.close(); }
    };
  });
}

const hhmm = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { /* 空でも通知は出す */ }
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(data.dateKey || '') ? data.dateKey : null;
  const title = data.test ? 'フォトログ(テスト)' : 'フォトログ';
  const base = { icon: './icons/icon-192.png', badge: './icons/icon-192.png' };
  e.waitUntil((async () => {
    if (data.type === 'hourly') {
      const hour = Number.isInteger(data.hour) ? data.hour : new Date().getHours();
      return self.registration.showNotification(title, {
        ...base, tag: 'hourly', renotify: true,
        body: `${hour}時台のカットがまだです。いまの景色を1枚。`,
        data: { url: './' },
      });
    }
    const times = dateKey ? await timesOn(dateKey) : [];
    const n = times.length;
    const span = n > 1 ? `・${hhmm(times[0])}–${hhmm(times[n - 1])}` : n === 1 ? `・${hhmm(times[0])}` : '';
    return self.registration.showNotification(title, {
      ...base, tag: 'daily',
      body: n > 0 ? `今日のログができました。${n}カット${span}` : '今日はまだ1カットもありません。1枚撮っておきませんか？',
      data: { url: n > 0 && dateKey ? `./#day-${dateKey}` : './' },
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) {
        await w.focus();
        return w.navigate(url);
      }
    }
    return self.clients.openWindow(url);
  })());
});
