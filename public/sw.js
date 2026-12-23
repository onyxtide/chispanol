const CACHE_SHELL = 'chispanol-shell-v1';
const CACHE_OFFLINE = 'chispanol-offline-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_SHELL && k !== CACHE_OFFLINE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Serve explicitly offline-downloaded media/data from CACHE_OFFLINE first
  if (
    url.hostname === 'media.chispanol.com' ||
    url.pathname.startsWith('/data/') ||
    url.pathname.startsWith('/covers/') ||
    url.pathname.startsWith('/fonts/')
  ) {
    event.respondWith(
      caches.open(CACHE_OFFLINE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const net = await fetch(req);
          if (net.ok && (url.pathname.startsWith('/data/') || url.pathname.startsWith('/covers/') || url.pathname.startsWith('/fonts/'))) {
            cache.put(req, net.clone());
          }
          return net;
        } catch (err) {
          return new Response('Offline', { status: 503 });
        }
      })
    );
  }
});
