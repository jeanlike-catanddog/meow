/* 喵喵小小窩 service worker：讓遊戲可以安裝到手機桌面、沒網路也能打開。
   每次發布都要把 CACHE 的數字加一，大家才會拿到新版。 */
const CACHE = "meow-games-v1";

self.addEventListener("install", e => { self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); await self.clients.claim(); })()); });

/* 先問網路（有更新馬上看到），沒網路時才用手機裡存好的 */
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)).catch(() => {}); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
