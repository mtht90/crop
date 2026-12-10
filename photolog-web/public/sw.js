// オフラインでも開けるようにするキャッシュ(写真そのものは IndexedDB にあり、ここでは扱わない)
//   ページ本体 … ネット優先、つながらないときは保存した物
//   それ以外 … 保存した物を優先
const CACHE = 'photolog-v1';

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

// ---- 毎日の通知(push-worker から届く) ----
// 中身: { type: 'daily', dateKey: 'YYYY-MM-DD', url: './#day-YYYY-MM-DD', test?: boolean }

/** その日の枚数を IndexedDB から数える(DB がまだ無ければ作らずに 0) */
function countOn(dateKey) {
  return new Promise((resolve) => {
    const req = indexedDB.open('photolog');
    req.onupgradeneeded = () => req.transaction.abort(); // 存在しない DB を空で作らない
    req.onerror = () => resolve(0);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const r = db.transaction('photos').objectStore('photos').index('byDate')
          .count(IDBKeyRange.bound([dateKey, -Infinity], [dateKey, Infinity]));
        r.onsuccess = () => { resolve(r.result); db.close(); };
        r.onerror = () => { resolve(0); db.close(); };
      } catch { resolve(0); db.close(); }
    };
  });
}

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { /* 空でも通知は出す */ }
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(data.dateKey || '') ? data.dateKey : null;
  e.waitUntil((async () => {
    const n = dateKey ? await countOn(dateKey) : 0;
    const body = n > 0 ? `今日は ${n} 枚撮りました。見返してみましょう。` : '今日はまだ写真がありません。1枚撮っておきませんか？';
    await self.registration.showNotification(data.test ? 'フォトログ(テスト)' : 'フォトログ', {
      body,
      tag: 'daily',
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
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
