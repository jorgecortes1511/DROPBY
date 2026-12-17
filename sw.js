/* DROPBY: guarda la app para usarla sin internet y sirve las fotos guardadas en este dispositivo. */
const VERSION = 'dropby-sync-v6';
const ARCHIVOS = ['./', 'index.html', 'app.js', 'sync.js', 'config.js', 'firebase.js', 'logo.png', 'jspdf.min.js', 'exceljs.min.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, {cache: 'reload'})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

function foto(id) {
  return new Promise(res => {
    const r = indexedDB.open('dropby-local', 1);
    r.onupgradeneeded = () => { for (const s of ['productos', 'ventas', 'cuentas', 'abonos', 'recordatorios', 'config', 'fotos']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => { try { const q = r.result.transaction('fotos').objectStore('fotos').get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } };
    r.onerror = () => res(null);
  });
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  const i = u.pathname.indexOf('/_blob/');
  if (i >= 0) {
    const id = decodeURIComponent(u.pathname.slice(i + 7));
    e.respondWith(foto(id).then(b => b ? new Response(b, {headers: {'Content-Type': b.type || 'image/jpeg'}}) : new Response('', {status: 404})));
    return;
  }
  if (e.request.method !== 'GET') return;
  // Primero lo guardado (funciona sin internet); si hay internet, se actualiza en segundo plano.
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(hit => {
    const red = fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) caches.open(VERSION).then(c => c.put(e.request, r.clone())); return r; }).catch(() => hit);
    return hit || red;
  }));
});
