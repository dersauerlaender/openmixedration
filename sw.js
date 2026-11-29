// Service Worker: macht die App offline nutzbar.
// Wichtig: Unter github.io teilen sich alle Apps eines Kontos denselben Ursprung.
// Deshalb tragen alle Caches das Präfix "omr-", und beim Aufräumen werden nur eigene Caches gelöscht.
//
// Ein neuer Service Worker übernimmt nicht sofort (kein skipWaiting), sondern erst, wenn die App
// geschlossen und neu geöffnet wurde, oder über „Aktualisieren“ in den Einstellungen, das nur ohne laufende
// Fütterung geht. So greift ein Update nie mitten in einer Fütterung.
//
// Version und Dateiliste müssen mit version.json übereinstimmen (prüft tests/release.test.js).

const VERSION = 'omr-shell-0.42.2';

// Posteingang für Dateien aus dem Teilen-Menü (Android: WhatsApp → Teilen → OpenMixedRation)
const INBOX = 'omr-share-inbox';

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
  'src/app/version.js',
  'src/app/shell.js',
  'src/core/stock.js',
  'src/app/stock-view.js',
  'src/core/reports.js',
  'src/app/report-view.js',
  'src/app/settings.js',
  'src/core/manual.js',
  'src/app/manual-view.js',
  'src/core/sync.js',
  'src/app/sync-view.js',
  'src/core/ranges.js',
  'src/core/dm.js',
  'src/app/dm-view.js',
  'src/core/journal.js',
  'src/app/journal-view.js',
  'src/core/unloading.js',
  'src/app/unload-view.js',
  'src/app/bar.js',
  'src/core/wagon.js',
  'src/app/wagon-view.js',
  'src/core/bales.js',
  'src/app/bale-view.js',
  'src/core/foldersync.js',
  'src/app/folder-sync.js',
  'src/core/supplements.js',
  'src/app/supplement-view.js',
  'src/core/compensation.js',
  'src/core/setup.js',
  'src/app/dialog.js',
  'src/app/runtime.js',
  'src/app/masterdata-actions.js',
  'src/app/stock-actions.js',
  'src/app/dm-actions.js',
  'src/app/manual-actions.js',
  'src/app/category-actions.js',
  'src/app/start-setup.js',
  'src/app/ration-actions.js',
  'src/app/folder-actions.js',
  'src/app/sync-actions.js',
  'src/app/feeding-actions.js',
  'src/app/bale-actions.js',
  'src/app/wagon-actions.js',
  'src/app/journal-actions.js',
  'src/core/trough.js',
  'src/app/trough-view.js',
  'src/core/silo.js',
  'src/app/silo-view.js',
  'src/core/weather.js',
  'src/app/weather-actions.js',
  'src/app/weather-view.js',
  'src/core/overview.js',
  'src/app/home-view.js',
  'src/core/analysis.js',
  'src/app/analysis-view.js',
  'src/app/analysis-actions.js',
  'src/core/balerations.js',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' umgeht den HTTP-Cache von GitHub Pages, sonst landen alte Dateien im neuen Cache
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('omr-') && k !== VERSION && k !== INBOX).map((k) => caches.delete(k))),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const scope = new URL('./', self.location).pathname;
  // Geteilte Dateien entgegennehmen, im Posteingang ablegen und die App öffnen; die App liest sie dann ein
  if (request.method === 'POST' && url.pathname === `${scope}share-target`) {
    event.respondWith((async () => {
      const form = await request.formData();
      const inbox = await caches.open(INBOX);
      let i = 0;
      for (const f of form.getAll('files')) {
        if (!(f instanceof File)) continue;
        await inbox.put(new Request(`${scope}share-inbox/${Date.now()}-${i++}`), new Response(f, {
          headers: { 'X-Filename': encodeURIComponent(f.name), 'Content-Type': f.type || 'application/octet-stream' },
        }));
      }
      return Response.redirect(`${scope}?share=1`, 303);
    })());
    return;
  }
  if (request.method !== 'GET') return;
  // Nur Dateien dieser App bedienen, nichts von anderen Apps unter derselben Adresse.
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL('./', self.location).pathname)) return;
  // Die Versionsdatei für die Updatesuche immer frisch vom Server
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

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
