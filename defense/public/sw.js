// オフラインでも遊べるようにするキャッシュ
//   ページ本体 … ネット優先(更新をすぐ反映)、つながらないときは保存した物
//   assets/(名前に版が入る)・vrm・音・画像 … 保存した物を優先
const CACHE = 'doubutsu-sensen-v1'; // 名前に版が入らないファイル(vrm・音など)を差し替えたら数字を上げる

self.addEventListener('install', (e) => {
  // ゲームに要るファイルを先に保存(キャラの .vrm は大きいので、使えるようになってから裏で)
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const list = await (await fetch('./precache.json', { cache: 'no-cache' })).json();
    await c.addAll(['./', ...list.filter((f) => !f.endsWith('.vrm') && !f.endsWith('.woff2'))]);
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
  // キャラとフォントは裏で少しずつ(失敗しても次に使ったとき保存される)
  (async () => {
    try {
      const c = await caches.open(CACHE);
      const list = await (await fetch('./precache.json')).json();
      for (const f of list.filter((f) => f.endsWith('.vrm') || f.endsWith('.woff2'))) {
        if (!(await c.match(f))) { const r = await fetch(f); if (r.ok) await c.put(f, r); }
      }
    } catch { /* オフラインなど */ }
  })();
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

  // vrm/index.json はキャラの一覧なので、ネット優先
  if (url.pathname.endsWith('/vrm/index.json')) {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; }).catch(() => caches.match(req, { ignoreVary: true })));
    return;
  }

  e.respondWith(
    caches.match(req, { ignoreVary: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      });
    }),
  );
});
