/* sw.js — ホーム画面に入れたとき、ネットにつながらなくても開けるようにする。
 * ネットにつながっていれば最新を取りにいき、つながらないときだけ取っておいた物を出す
 * (キャッシュ優先にすると「直したのに古い画面が出る」。CLAUDE.md の落とし穴の表)。
 * 中身を変えたら VERSION を上げる */
const VERSION = 'v1';
const CACHE = 'gomokunarabe-' + VERSION;
const CORE = [
  './', './index.html', './styles.css', './core.js', './app.js', './manifest.json',
  './icon.svg', './apple-touch-icon.png', './icon-192.png', './icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('gomokunarabe-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await caches.match('./index.html') : null);
      if (hit) return hit;
      throw err;
    }
  })());
});
