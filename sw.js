// Service Worker: macht die App offline nutzbar.
// Wichtig: Unter github.io teilen sich alle Apps eines Kontos denselben Ursprung.
// Deshalb tragen alle Caches das Präfix "omr-", und beim Aufräumen werden nur eigene Caches gelöscht.
//
// Ein neuer Service Worker übernimmt nicht sofort (kein skipWaiting), sondern erst, wenn die App
// geschlossen und neu geöffnet wurde. So greift ein Update nie mitten in einer Fütterung.

const VERSION = 'omr-shell-v10';

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'src/app/style.css',
  'src/app/main.js',
  'src/app/format.js',
  'src/app/demo-data.js',
  'src/app/ids.js',
  'src/app/store.js',
  'src/app/wakelock.js',
  'src/app/home.js',
  'src/app/masterdata-view.js',
  'src/app/ration-view.js',
  'src/core/index.js',
  'src/core/units.js',
  'src/core/ration.js',
  'src/core/sequence.js',
  'src/core/loading.js',
  'src/core/events.js',
  'src/core/backup.js',
  'src/core/masterdata.js',
  'src/core/rationedit.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('omr-') && k !== VERSION).map((k) => caches.delete(k))),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Nur Dateien dieser App bedienen, nichts von anderen Apps unter derselben Adresse.
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL('./', self.location).pathname)) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
