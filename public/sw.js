const CACHE_NAME = 'polaris-cache-v1';
const IMG_CACHE_NAME = 'polaris-img-v1';
const MAX_IMG_ENTRIES = 120;
const APP_SHELL = [
  '/',
  '/favorites',
  '/settings',
  '/manifest.webmanifest?v=21',
  '/icons/favicon-32.png?v=21',
  '/icons/icon-192.png?v=21',
  '/icons/apple-touch-icon.png?v=21',
  '/icons/favicon-light-32.png?v=21',
  '/icons/icon-light-192.png?v=21',
  '/icons/icon-light-180.png?v=21',
  '/icons/sources/appinn.png',
  '/icons/sources/iplaysoft.svg',
  '/icons/sources/sspai.png',
  '/icons/sources/widget.svg',
  '/icons/sources/jianjiao.svg',
  '/icons/sources/oschina.png',
  '/data/config/site.json',
  '/data/feed/sources.json',
  '/data/feed/latest.json',
  '/data/apps/ios-index.json',
  '/data/apps/android-index.json'
];

async function trimImageCache(cache, maxEntries) {
  try {
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch {
    // ignore trim errors
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== IMG_CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isHtmlRequest(request) {
  if (request.mode === 'navigate') return true;
  const accept = request.headers.get('accept') || '';
  return accept.includes('text/html');
}

function isStaticImmutable(pathname) {
  return (
    pathname.startsWith('/_astro/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/images/')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 有限容量图标与外链头像缓存（纯前端 Cache API，不经服务端代理）
  if (
    request.destination === 'image' &&
    url.protocol === 'https:' &&
    !(url.origin === self.location.origin && url.pathname.startsWith('/icons/'))
  ) {
    event.respondWith(
      caches.open(IMG_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const networkPromise = fetch(request)
            .then((response) => {
              if (response && (response.ok || response.type === 'opaque')) {
                cache.put(request, response.clone()).then(() => trimImageCache(cache, MAX_IMG_ENTRIES));
              }
              return response;
            })
            .catch(() => cached);
          return cached || networkPromise;
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // HTML 导航强制 Network-First，避免旧 HTML 引用已淘汰的 hashed JS
  if (isHtmlRequest(request)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() =>
            cache.match(request).then(
              (cached) =>
                cached ||
                new Response('离线状态下暂无缓存页面，请联网后重试。', {
                  status: 503,
                  headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                })
            )
          )
      )
    );
    return;
  }

  // 构建产物静态资源 Cache-First
  if (isStaticImmutable(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          });
        })
      )
    );
    return;
  }

  // 显式强制刷新（?t= 或 no-store）绕过缓存走 Network-First，并回写稳定路径缓存
  const bypassCache = url.searchParams.has('t') || request.cache === 'no-store';
  if (bypassCache) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(url.pathname, response.clone());
            }
            return response;
          })
          .catch(() =>
            cache.match(url.pathname).then((cached) => {
              if (cached) return cached;
              return new Response(JSON.stringify({ error: 'offline' }), {
                status: 503,
                headers: { 'Content-Type': 'application/json; charset=utf-8' }
              });
            })
          )
      )
    );
    return;
  }

  // 运行时 JSON 改为 Network-First（确保发版后立即拿到最新数据，避免旧作者/旧版本/旧信息流回弹）
  if (url.pathname.startsWith('/data/') && url.pathname.endsWith('.json')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(url.pathname, response.clone());
            }
            return response;
          })
          .catch(() =>
            cache.match(url.pathname).then((cached) => {
              if (cached) return cached;
              return new Response(JSON.stringify({ error: 'offline' }), {
                status: 503,
                headers: { 'Content-Type': 'application/json; charset=utf-8' }
              });
            })
          )
      )
    );
    return;
  }

  // 其他同源 GET 走 stale-while-revalidate
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);

        return cached || networkPromise.then((res) => {
          if (res) return res;
          return new Response(JSON.stringify({ error: 'offline' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
        });
      })
    )
  );
});
