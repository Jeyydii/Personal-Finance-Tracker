/* Service worker: caches the app shell only. Supabase/auth/AI traffic is never intercepted. */
const CACHE_NAME = 'finance-insight-v1';

const APP_SHELL = [
  './',
  './index.html',
  './login.html',
  './register.html',
  './forgot-password.html',
  './reset-password.html',
  './transactions.html',
  './budgets.html',
  './categories.html',
  './insights.html',
  './settings.html',
  './offline.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/supabaseClient.js',
  './js/auth.js',
  './js/utils.js',
  './js/data.js',
  './js/app.js',
  './js/charts.js',
  './js/dashboard.js',
  './js/transactions.js',
  './js/budgets.js',
  './js/categories.js',
  './js/insights.js',
  './js/settings.js',
  './js/pwa.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      for (const url of APP_SHELL) {
        try {
          await cache.add(url);
        } catch (error) {
          console.warn('Could not precache', url, error);
        }
      }
    } catch (error) {
      console.warn('Precache skipped:', error);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    } catch (error) {
      console.warn('Old cache cleanup failed:', error);
    }
    await self.clients.claim();
  })());
});

function isStaticAsset(url) {
  if (url.hostname === 'cdn.jsdelivr.net') return true;
  if (url.origin !== self.location.origin) return false;
  return /\.(css|js|mjs|png|svg|ico|webp|woff2?|ttf|otf|webmanifest)$/i.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  try {
    const request = event.request;
    if (request.method !== 'GET') return;
    if (request.headers.has('Authorization')) return;

    const url = new URL(request.url);
    if (url.hostname === 'supabase.co' || url.hostname.endsWith('.supabase.co')) return;
    if (url.origin !== self.location.origin && url.hostname !== 'cdn.jsdelivr.net') return;

    if (request.mode === 'navigate') {
      event.respondWith((async () => {
        try {
          const response = await fetch(request);
          if (response && response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
          return response;
        } catch (error) {
          const cache = await caches.open(CACHE_NAME);
          const cached = await cache.match(request) || await cache.match('./index.html');
          return cached || await cache.match('./offline.html') ||
            new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
        }
      })());
      return;
    }

    if (isStaticAsset(url)) {
      event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        const network = fetch(request).then((response) => {
          if (response && response.ok) cache.put(request, response.clone());
          return response;
        }).catch(() => null);

        if (cached) return cached;
        const fresh = await network;
        return fresh || await cache.match('./offline.html') ||
          new Response('Asset unavailable offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      })());
    }
  } catch (error) {
    console.warn('Service worker fetch skipped:', error);
  }
});
