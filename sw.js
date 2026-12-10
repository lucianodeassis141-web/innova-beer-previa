// Giro · service worker (10/12): deixa o Giro instalável no celular e abre a casca do sistema sem rede.
// Sempre busca na rede primeiro. Dados (/api/) nunca ficam guardados aqui: só os arquivos do próprio sistema.
const CASCA = 'giro-casca-v1';
const GUARDA = /\.(html|css|js|svg|png|woff2|webmanifest)$/;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CASCA).then((c) => c.addAll(['./', 'app.css', 'base.css', 'app.js', 'gestao.js', 'charts.js', 'marca.svg', 'innova-logo.png'])).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CASCA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin || u.pathname.includes('/api/')) return;
  const navegar = r.mode === 'navigate';
  if (!navegar && !GUARDA.test(u.pathname)) return;
  e.respondWith(fetch(r).then((resp) => {
    if (resp.status === 200 && resp.type === 'basic') { const copia = resp.clone(); caches.open(CASCA).then((c) => c.put(navegar ? './' : r, copia)).catch(() => {}); }
    return resp;
  }).catch(() => caches.match(navegar ? './' : r).then((x) => x || Response.error())));
});
