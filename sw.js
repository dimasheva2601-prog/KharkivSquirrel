// Офлайн-режим: оболонка й дані — у кеші під час першого відкриття,
// плитки мапи й маршрути — у міру перегляду (щоб працювали в укритті без зв’язку).
const V = 'hb-v10', T = 'hb-tiles', A = 'hb-audio', MAX_TILES = 600;
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/geo.js', 'js/route.js', 'js/games.js', 'js/camera.js', 'js/plate.js', 'js/progress.js', 'js/packs.js', 'vendor/papaparse.min.js', 'js/config.js',
  'data/places.json', 'data/routes.json', 'data/shelters.json', 'data/sets.json', 'data/audio-files.json', 'img/logo.svg', 'img/lockup.svg', 'img/nik-silhouette.svg', 'img/slovo-names.svg',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'vendor/jsQR.js', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== T && x !== A).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Статус тривоги — завжди свіжий, ніколи з кешу.
  if (u.pathname.includes('alert')) return;
  // Аудіогід — лише ті файли, які людина слухала (кеш окремо, щоб не завантажувати 4 МБ одразу).
  if (u.origin === location.origin && u.pathname.includes('/audio/')) {
    e.respondWith(caches.open(A).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok && r.status === 200) c.put(e.request, r.clone()); return r; })));
    return;
  }
  // Тайли (OSM і запасні CARTO) — лише ті, що людина переглянула; кеш обмежено 600 тайлами (≈ 10–15 МБ).
  if (u.hostname === 'tile.openstreetmap.org' || u.hostname.endsWith('basemaps.cartocdn.com')) {
    e.respondWith(caches.open(T).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) { c.put(e.request, r.clone()).then(() => trim(c)); } return r; })));
    return;
  }
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }).catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' ? caches.match('index.html') : caches.match(e.request, { ignoreSearch: true }))));
  }
});
async function trim(c) { const k = await c.keys(); for (let i = 0; i < k.length - MAX_TILES; i++) await c.delete(k[i]); }
