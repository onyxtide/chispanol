const CACHE_SHELL = 'chispanol-shell-v3';
const CACHE_OFFLINE = 'chispanol-offline-v3';

self.addEventListener('install', () => {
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

  // Network-first for JSON data so content updates appear immediately while keeping offline fallback
  if (url.pathname.startsWith('/data/')) {
    event.respondWith(
      caches.open(CACHE_OFFLINE).then(async (cache) => {
        try {
          const net = await fetch(req);
          if (net.ok) cache.put(req, net.clone());
          return net;
        } catch {
          const hit = await cache.match(req);
          return hit || new Response('Offline', { status: 503 });
        }
      })
    );
    return;
  }

  // Cache-first for binary assets (MP3s, WebPs, covers, sprites, fonts)
  if (
    url.hostname === 'media.chispanol.com' ||
    url.pathname.startsWith('/covers/') ||
    url.pathname.startsWith('/sprites/') ||
    url.pathname.startsWith('/fonts/') ||
    url.pathname.startsWith('/img/')
  ) {
    event.respondWith(
      caches.open(CACHE_OFFLINE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const net = await fetch(req);
          if (net.ok) {
            // Avoid caching huge dict shards unnecessarily unless explicitly downloaded
            if (!url.pathname.startsWith('/dict/')) {
              cache.put(req, net.clone());
            }
          }
          return net;
        } catch {
          return new Response('Offline', { status: 503 });
        }
      })
    );
  }
});
