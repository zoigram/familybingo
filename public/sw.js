// Páginas y código: primero la red, para que cada despliegue llegue al momento; la copia es para cortes.
// Voces: primero la copia, y se renueva por detrás.
const APP = 'app-1';
const VOCES = 'voces-1';
const JUGADOR = '/j/000000'; // todas las direcciones /j/... son la misma página
const BASE = ['/', '/maestro', JUGADOR, '/estilo.css', '/rimas.json', '/icono.svg', '/iconos/192.png',
  '/fuentes/lilita.woff2', '/fuentes/figtree.woff2',
  ...['app', 'util', 'red', 'voz', 'maestro', 'jugador'].map((m) => `/js/${m}.js`)];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(APP).then((c) => c.addAll(BASE)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== APP && k !== VOCES) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function traer(peticion, cache, clave) {
  const r = await fetch(peticion);
  if (r.status === 200) {
    const copia = r.clone();
    caches.open(cache).then((c) => c.put(clave, copia)).catch(() => {});
  }
  return r;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/voces/')) {
    e.respondWith((async () => {
      const copia = await caches.match(url.pathname);
      const nueva = traer(e.request, VOCES, url.pathname);
      if (!copia) return nueva;
      e.waitUntil(nueva.catch(() => {}));
      return copia;
    })());
    return;
  }
  const clave = url.pathname.startsWith('/j/') ? JUGADOR : url.pathname;
  e.respondWith(traer(e.request, APP, clave).catch(async () => (await caches.match(clave)) ?? Response.error()));
});
