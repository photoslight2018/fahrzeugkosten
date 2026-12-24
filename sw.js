// Bei jeder Änderung an den Dateien erhöhen, sonst behalten installierte Apps die alte Fassung.
const VERSION = '14';
const PREFIX = 'fahrzeugkosten-';
const CACHE = PREFIX + VERSION;
const FILES = ['./', 'app.css', 'app.js', 'calc.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith(PREFIX) && k !== CACHE);
  await Promise.all(old.map(k => caches.delete(k)));
  await self.clients.claim();
  // Die Versionen 1 und 2 laden sich nach einem Update nicht selbst neu, spätere schon (app.js).
  // Ziel ohne #-Teil, sonst wäre es nur ein Sprung innerhalb der Seite.
  // navigate() nicht abwarten: Die neue Seite wartet ihrerseits auf das Ende dieser Aktivierung.
  if (old.some(k => k === PREFIX + '1' || k === PREFIX + '2'))
    for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(self.registration.scope).catch(() => {});
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(r => r || fetch(e.request)));
});
