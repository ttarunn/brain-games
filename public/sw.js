// Service worker: makes repeat visits fast and lets pages and games already
// opened work without a connection. Kept deliberately small.
//
// - Pages: network first. If the network takes longer than 4 s and a saved
//   copy exists, the saved copy is shown (and refreshed in the background).
//   With no connection: the saved copy, or the offline page.
// - /_astro/ files (scripts, styles; names change with every build) and
//   fonts: from the cache once fetched, so a game played once plays offline.
// - Anything else (share images, ads, other sites): not touched.
//
// Bump VERSION when this file's caching rules change.
const VERSION = 'v1';
const PAGES = `pages-${VERSION}`;
const ASSETS = `assets-${VERSION}`;
const OFFLINE_URL = '/offline/';
const MAX_PAGES = 40;
const MAX_ASSETS = 80;
const NETWORK_WAIT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(PAGES).then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' }))).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== PAGES && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) {
    if (new URL(key.url).pathname !== OFFLINE_URL) await cache.delete(key);
  }
}

async function page(event) {
  const cache = await caches.open(PAGES);
  const network = fetch(event.request).then((response) => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      event.waitUntil(cache.put(event.request, copy).then(() => trim(PAGES, MAX_PAGES)));
    }
    return response;
  });
  const saved = await cache.match(event.request, { ignoreSearch: true });
  if (!saved) {
    return network.catch(async () => (await cache.match(OFFLINE_URL)) ?? Response.error());
  }
  // A saved copy exists: use whichever comes first, the network or the timer.
  event.waitUntil(network.catch(() => {}));
  const timer = new Promise((resolve) => setTimeout(() => resolve(saved), NETWORK_WAIT_MS));
  return Promise.race([network.catch(() => saved), timer]);
}

async function asset(event) {
  const cache = await caches.open(ASSETS);
  const saved = await cache.match(event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  if (response.ok && response.type === 'basic') {
    event.waitUntil(cache.put(event.request, response.clone()).then(() => trim(ASSETS, MAX_ASSETS)));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(page(event));
  } else if (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/fonts/')) {
    event.respondWith(asset(event));
  }
});
