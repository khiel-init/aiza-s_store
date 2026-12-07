'use strict';
/* Bump VERSION whenever you change the list of cached files or want to force-clear old caches. */
const VERSION = 'v8';
const PREFIX = 'iza-store-';
const PAGES = PREFIX + 'pages-' + VERSION;   // index.html, style.css, script.js, data.json, manifest
const ICONS = PREFIX + 'icons-' + VERSION;   // icons (cache-first)

const PAGE_FILES = ['./', 'index.html', 'assets/css/style.css', 'assets/js/script.js', 'data.json', 'manifest.json'];
const ICON_FILES = [
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-192.png', 'assets/icons/icon-maskable-512.png',
  'assets/icons/apple-touch-icon.png'
];

/* Cache each file on its own so one missing file can never break installation. */
async function precache(name, files) {
  const cache = await caches.open(name);
  await Promise.all(files.map(async f => {
    try {
      const res = await fetch(new Request(f, { cache: 'reload' }));
      if (res.ok) await cache.put(f, res);
    } catch (e) { /* offline or missing: skip */ }
  }));
}

self.addEventListener('install', e => {
  e.waitUntil(
    Promise.all([precache(PAGES, PAGE_FILES), precache(ICONS, ICON_FILES)])
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith(PREFIX) && k !== PAGES && k !== ICONS)
            .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* Network-first: always try the network (bypassing the HTTP cache) so prices are never stale;
   fall back to the cached copy when offline or the server errors. */
async function networkFirst(req) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) {
      cache.put(req, res.clone());
      return res;
    }
    if (res.status >= 500) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
    }
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const page = await cache.match('index.html') || await cache.match('./');
      if (page) return page;
    }
    throw err;
  }
}

/* Cache-first for icons. */
async function cacheFirst(req) {
  const cache = await caches.open(ICONS);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                                  // GitHub saves (PUT) pass straight through
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                   // api.github.com etc. are never touched
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;                   // stay inside /iza-s_store/
  const file = url.pathname.slice(scopePath.length);
  if (ICON_FILES.includes(file)) e.respondWith(cacheFirst(req));
  else e.respondWith(networkFirst(req));
});

        
