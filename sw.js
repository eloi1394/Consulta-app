// Service worker "network-first": siempre intenta descargar la última versión (para que tus
// actualizaciones le lleguen solas) y solo usa la caché si no hay conexión.
// Solo afecta a archivos de la propia app; las llamadas a la API de GitHub no pasan por aquí.
// `cache: 'no-cache'`: pregunta siempre al servidor (si no ha cambiado responde 304, sin descargar). Sin esto la caché
// HTTP del navegador podía mezclar archivos nuevos y viejos tras una actualización (p. ej. app.js nuevo con store.js viejo).
const CACHE = 'consulta-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
