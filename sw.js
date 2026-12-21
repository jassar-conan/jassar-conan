/* ============================================================
   GG Gaming — مكتبة أفلام كونان | Service Worker
   استراتيجية:
   - HTML (تنقل):      network-first → cache → offline.html
   - الصور (بوسترات):  cache-first مع سقف 150 عنصراً
   - CDN (خطوط/أكواد): stale-while-revalidate
   - الفيديو/HLS:      تجاوز كامل (شبكة فقط — لا تخزين)
   ============================================================ */
const VERSION = 'v1.0.2';
const SHELL_CACHE = `gg-shell-${VERSION}`;
const IMG_CACHE = `gg-img-${VERSION}`;
const CDN_CACHE = `gg-cdn-${VERSION}`;
const IMG_LIMIT = 150;

/* الملفات الأساسية التي تُخزَّن عند أول زيارة */
const SHELL_ASSETS = [
  './',
  './index.html',
  './conan-guide.html',
  './kaito.html',
  './conan-songs.html',
  './comments.html',
  './offline.html',
  './manifest.json',
  './logo.png',
  './favicon.ico',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/icon.svg'
];

/* ─── التثبيت: تخزين هيكل التطبيق ─── */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

/* ─── التفعيل: حذف الكاش القديم ─── */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => ![SHELL_CACHE, IMG_CACHE, CDN_CACHE].includes(k))
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* ─── رسائل من الصفحة (تحديث فوري) ─── */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

/* أدوات */
function isImageRequest(url, req) {
  return req.destination === 'image' || /\.(png|jpe?g|webp|gif|svg|ico)(\?|$)/i.test(url.pathname);
}
function isCdnRequest(url) {
  return /fonts\.(googleapis|gstatic)\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net/.test(url.hostname);
}
function isVideoish(url, req) {
  return req.destination === 'video' || req.destination === 'audio' ||
    /\.(m3u8|ts|mp4|webm|m4s)(\?|$)/i.test(url.pathname) ||
    req.headers.has('range') ||
    /mega\.nz|drive\.google\.com|files\.fm|ccdko80\.com|animesilver|savefiles|uqload|workers\.dev/.test(url.hostname);
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    for (const key of keys.slice(0, keys.length - maxEntries)) {
      await cache.delete(key);
    }
  }
}

/* ─── اعتراض الطلبات ─── */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  /* فيديو / HLS / سيرفرات البث — تجاوز نهائياً */
  if (isVideoish(url, req)) return;

  /* تنقل بين الصفحات: شبكة أولاً → كاش → صفحة عدم الاتصال */
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(SHELL_CACHE);
        cache.put(req, fresh.clone());
        return fresh;
      } catch (e) {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        const shell = await caches.match('./index.html');
        if (shell && !/\.(html?)$/i.test(url.pathname)) return shell;
        const offline = await caches.match('./offline.html');
        return offline || new Response('<h1>لا يوجد اتصال</h1>', {
          headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503
        });
      }
    })());
    return;
  }

  /* الصور — cache-first (بوسترات، أيقونات، بانرات، حتى عبر النطاقات) */
  if (isImageRequest(url, req)) {
    event.respondWith((async () => {
      const cached = await caches.match(req, { ignoreVary: true });
      if (cached) return cached;
      try {
        const fresh = await fetch(req);
        if (fresh && (fresh.ok || fresh.type === 'opaque')) {
          const cache = await caches.open(IMG_CACHE);
          cache.put(req, fresh.clone());
          trimCache(IMG_CACHE, IMG_LIMIT);
        }
        return fresh;
      } catch (e) {
        return cached || Response.error();
      }
    })());
    return;
  }

  /* CDN: خطوط وأكواد — stale-while-revalidate */
  if (isCdnRequest(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CDN_CACHE);
      const cached = await cache.match(req, { ignoreVary: true });
      const network = fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (cached) {
        event.waitUntil(network);/* تحديث الكاش في الخلفية */
        return cached;
      }
      const fresh = await network;
      return fresh || Response.error();
    })());
  }
  /* البقية تمر كما هي (شبكة) */
});



