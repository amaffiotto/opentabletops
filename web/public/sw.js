/** Minimal deploy-safe Service Worker enabling PWA installability and fast static caching. */

const CACHE_NAME = 'opentabletops-v1';
const CORE_SHELL = ['/', '/manifest.webmanifest', '/svg-cards.svg'];
const STATIC_PREFIXES = ['/assets/', '/icons/', '/avatars/', '/svg-cards.svg', '/logo-'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

/** Fetches fresh HTML on navigation so deploys show up immediately, falling back to cache offline. */
async function networkFirstNavigation(request) {
  try {
    const fresh = await fetch(request);
    if (fresh.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put('/', fresh.clone());
    }
    return fresh;
  } catch {
    const cached = await caches.match('/');
    return cached || Response.error();
  }
}

/** Serves cached static assets immediately while refreshing the cache entry in the background. */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const networkFetch = fetch(request)
    .then((response) => {
      if (response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached);
  return cached || networkFetch;
}
