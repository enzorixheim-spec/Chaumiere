// Change ce numéro à chaque modification de l'app : c'est ce qui la met à jour sur le téléphone.
const VERSION = 'v1';
const APP = 'chaumiere-' + VERSION, COUV = 'couvertures';
const FICHIERS = ['./','index.html','style.css','app.js','zxing.js','zxing_reader.wasm','almendra-700.woff2','alegreya-400.woff2','alegreya-700.woff2','manifest.webmanifest','icone-180.png','icone-192.png','icone-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(APP).then(c => c.addAll(FICHIERS.map(f => new Request(f, {cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('chaumiere-') && k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin) {
    e.respondWith(caches.open(APP).then(c => c.match(e.request, {ignoreSearch:true})).then(r => r || fetch(e.request)));
  } else if (e.request.destination === 'image') {
    // Les couvertures déjà vues restent visibles sans réseau.
    e.respondWith(caches.open(COUV).then(async c => {
      const deja = await c.match(e.request); if (deja) return deja;
      const r = await fetch(e.request);
      if (r.ok || r.type === 'opaque') e.waitUntil(c.put(e.request, r.clone()).catch(() => {}));
      return r;
    }));
  }
});
