const CACHE_NAME = 'turiwara-offline-v14';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/game.css',
  './css/responsive.css',
  './js/audio.js',
  './js/assets.js',
  './js/environments.js',
  './js/physics.js',
  './js/arrows.js',
  './js/coins.js',
  './js/obstacles.js',
  './js/hunters.js',
  './js/player.js',
  './js/scoring.js',
  './js/controls.js',
  './js/offline.js',
  './js/integration.js',
  './js/game.js',
  './assets/interface/turiawara-capa.jpg',
  './assets/interface/icon-192.png',
  './assets/backgrounds/forest-bg.jpg',
  './assets/backgrounds/trees-sheet.jpg',
  './assets/characters/hero-sheet.jpg',
  './assets/hunters/hunter-sheet.jpg',
  './assets/animals/piranha.png',
  './assets/animals/piranha-sheet.jpg',
  './assets/animals/onca.jpg',
  './assets/animals/onca-sheet.jpg',
  './assets/animals/capivara.png',
  './assets/animals/macaco.jpg',
  './assets/animals/monkey-sheet.jpg',
  './assets/animals/jacare-sheet.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;

  const isCodeOrDoc = req.mode === 'navigate' || /\.(html|css|js|json)(\?|$)/.test(url.pathname);
  if (isCodeOrDoc) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req))
  );
});
