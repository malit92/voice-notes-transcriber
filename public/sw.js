// Voice Notes — minimal service worker. Required for installable PWA.
// Strategy:
//   - /api/*  → network only (transcription must always hit the server fresh)
//   - static  → cache-first with background revalidation
//   - HTML    → network-first, fall back to cache when offline

const CACHE = 'vn-shell-v1';
const APP_SHELL = ['/', '/manifest.json', '/icon.svg', '/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // Best-effort: don't fail install if any single asset 404s.
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API calls.
  if (url.pathname.startsWith('/api/')) return;

  // Skip Next.js dev-only HMR and RSC streaming requests.
  if (url.pathname.startsWith('/_next/webpack-hmr')) return;
  if (url.searchParams.has('_rsc')) return;

  const isStatic =
    url.pathname.startsWith('/_next/static/') ||
    /\.(js|css|png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname);

  if (isStatic) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const fetched = fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || fetched;
      })
    );
    return;
  }

  // HTML / navigation: network first, fall back to cached '/'.
  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/'))
    );
  }
});
