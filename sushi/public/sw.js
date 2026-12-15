// オフラインでも遊べるようにするキャッシュ
//   ページ本体 … ネット優先(更新をすぐ反映)、つながらないときは保存した物
//   それ以外 … 保存した物を優先
// キャッシュ名の末尾はビルドのときに全ファイルの中身から作った値に置きかわる(vite.config.ts)。
// 中身が変わると sw.js も変わるので、新しい版が入って古いキャッシュは消える
const CACHE = 'sushi-sabaki-__VERSION__';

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
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sushi-sabaki-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return; // ランキングはいつも最新を取りに行く

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); return res; })
        .catch(() => caches.match('./', { cacheName: CACHE })),
    );
    return;
  }

  e.respondWith(
    caches.open(CACHE).then((c) => c.match(req, { ignoreVary: true, ignoreSearch: true })).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      });
    }),
  );
});
