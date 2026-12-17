// Service worker Sistem PASTI (F-19).
// Hanya cache fail statik. JANGAN cache respons /api/* atau data peribadi.
const VERSION = 'v1';
const CACHE = `pasti-static-${VERSION}`;
const STATIC = [
  '/offline.html',
  '/css/tokens.css',
  '/css/app.css',
  '/css/pasti.css',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/icons/logo.png',
  '/icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(STATIC)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('pasti-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/setup') return; // sentiasa dari rangkaian

  if (req.mode === 'navigate') {
    // Halaman: rangkaian dahulu; jika gagal, papar mesej luar talian.
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }
  // Aset statik: rangkaian dahulu (supaya kemas kini cepat), cache sebagai sandaran.
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && /\.(css|js|png|svg|webmanifest)$/.test(url.pathname)) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req))
  );
});
