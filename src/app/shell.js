// App-Rahmen nach Material Design 3: untere Navigationsleiste, Aktionsknopf (FAB) mit Menü, Einstellungsseite,
// Installation und Updatesuche. Vorbild ist die Mulchkarten-App unter derselben Adresse.

import { esc } from './home.js';
import { APP_VERSION } from './version.js';
import { tr, trMessage } from './i18n.js';

/** Bereiche der Navigationsleiste */
export const TABS = /** @type {const} */ ([
  { key: 'feed', icon: '🐄', get label() { return tr('Füttern'); }, get title() { return tr('OpenMixedRation'); } },
  { key: 'stock', icon: '🏚', get label() { return tr('Lager'); }, get title() { return tr('Lager'); } },
  { key: 'history', icon: '📋', get label() { return tr('Verlauf'); }, get title() { return tr('Verlauf'); } },
  { key: 'master', icon: '🗂', get label() { return tr('Stammdaten'); }, get title() { return tr('Stammdaten'); } },
]);

/** @typedef {typeof TABS[number]['key']} TabKey */
/** @typedef {{icon:string, label:string, action:string, data?:Record<string,string>}} FabAction */

/** @param {TabKey} tab @param {TabKey[]} [visible] */
export function renderNav(tab, visible = TABS.map((t) => t.key)) {
  const label = { feed: tr('Füttern'), stock: tr('Lager'), history: tr('Verlauf'), master: tr('Stammdaten') };
  return TABS.filter((t) => visible.includes(t.key))
    .map((t) => `<button data-action="tab" data-tab="${t.key}" class="${t.key === tab ? 'active' : ''}" ${t.key === tab ? 'aria-current="page"' : ''}>
      <span class="ni">${t.icon}</span><span>${label[t.key]}</span></button>`)
    .join('');
}

/** @param {FabAction[]} actions @param {boolean} open */
export function renderFab(actions, open) {
  if (!actions.length) return '';
  const data = (a) => Object.entries(a.data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  const menu = open
    ? `<div class="fab-scrim" data-action="fab-close"></div>
       <div class="fab-menu">${actions.map((a, i) => `<button data-action="${a.action}"${data(a)} style="animation-delay:${(actions.length - 1 - i) * 30}ms"><span class="fi">${a.icon}</span>${esc(a.label)}</button>`).join('')}</div>`
    : '';
  return `${menu}<button class="fab-main" data-action="fab-toggle" aria-label="${tr('Aktionen')}" aria-expanded="${open}">＋</button>`;
}

// ---------- Installation ----------

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true;

/** @type {any} */
let installPrompt = null;
let installedElsewhere = false;

/** Installation beobachten. @param {() => void} onChange */
export function initInstall(onChange) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // eigene Leiste des Browsers unterdrücken, es gibt den Knopf in den Einstellungen
    installPrompt = e;
    onChange();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    installedElsewhere = true;
    onChange();
  });
  /** @type {any} */ (navigator).getInstalledRelatedApps?.().then((apps) => {
    if (apps?.length) { installedElsewhere = true; onChange(); }
  }).catch(() => {});
}

/** @returns {{state:'standalone'|'elsewhere'|'prompt'|'ios'|'manual', text:string}} */
export function installState() {
  if (isStandalone()) return { state: 'standalone', text: tr('Du nutzt die installierte App.') };
  if (installedElsewhere) return { state: 'elsewhere', text: tr('Die App ist auf diesem Gerät installiert. Öffne sie über das Symbol, hier im Browser sind die Daten getrennt.') };
  if (installPrompt) return { state: 'prompt', text: tr('Läuft gerade im Browser.') };
  if (isIOS) return { state: 'ios', text: tr('Auf dem iPhone: unten in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.') };
  return { state: 'manual', text: tr('Läuft gerade im Browser. Falls der Knopf nichts tut: in Chrome über ⋮ → „App installieren“.') };
}

/** Installationsdialog des Browsers öffnen. Gibt eine Meldung zurück. */
export async function promptInstall() {
  if (!installPrompt) return installState().text;
  const p = installPrompt;
  installPrompt = null;
  p.prompt();
  const { outcome } = await p.userChoice;
  return outcome === 'accepted' ? tr('Installiert. Öffne OpenMixedRation ab jetzt über das neue Symbol.') : tr('Installation abgebrochen.');
}

// ---------- Updates ----------

/** @param {string} a @param {string} b */
export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

/** Fragt version.json beim Server ab. @returns {Promise<{version:string, assets:string[], newer:boolean}>} */
export async function checkForUpdate() {
  if (!navigator.onLine) throw new Error(tr('Kein Internet, Updatesuche nicht möglich.'));
  const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(tr('Server antwortet {value}', { value: res.status }));
  const info = await res.json();
  return { ...info, newer: compareVersions(info.version, APP_VERSION) > 0 };
}

/**
 * Neue Version laden. Über den Service Worker: Er installiert die neue Version und lädt dabei nur geänderte Dateien
 * (Prüfwerte in version.json), die übrigen kommen aus dem Offline-Cache. Danach wechselt er auf Wunsch sofort, und
 * die App startet neu. Ohne Service Worker (oder wenn er nicht antwortet) wie früher: alles frisch laden.
 * Die Daten bleiben erhalten.
 * @param {string[]} assets
 */
export async function applyUpdate(assets) {
  const overlay = updateOverlay();
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('./') : undefined;
  if (!reg || new URL(reg.scope).pathname !== new URL('./', location.href).pathname) return fullUpdate(assets, overlay);
  overlay.progress(0, 0, tr('Suche geänderte Dateien …'));
  const onMessage = (/** @type {MessageEvent} */ ev) => {
    const d = ev.data;
    if (d?.type !== 'omr-update-progress' || d.error || !d.total) return;
    overlay.progress(d.done, d.total, `${tr('{value} von {value2} Dateien', { value: d.done, value2: d.total })} · ${tr('{value} neu geladen', { value: d.fetched })}`);
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  try {
    const waiting = reg.waiting ?? await installNewWorker(reg);
    navigator.serviceWorker.removeEventListener('message', onMessage);
    await overlay.finish();
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    waiting.postMessage({ type: 'omr-skip-waiting' });
    // Falls der Wechsel ausbleibt, trotzdem neu laden
    setTimeout(() => location.reload(), 4000);
  } catch (err) {
    navigator.serviceWorker.removeEventListener('message', onMessage);
    document.getElementById('update-overlay')?.remove();
    throw err;
  }
}

/**
 * Neue Fassung des Service Workers holen und warten, bis sie installiert ist.
 * @param {ServiceWorkerRegistration} reg @returns {Promise<ServiceWorker>}
 */
async function installNewWorker(reg) {
  await reg.update();
  const worker = reg.installing ?? reg.waiting;
  if (!worker) throw new Error(tr('Die neue Version ist noch nicht verfügbar. Bitte in ein paar Minuten noch einmal versuchen.'));
  if (worker.state === 'installed') return worker;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(tr('Das Update dauert zu lange. Bitte später noch einmal versuchen.'))), 180000);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') { clearTimeout(timer); resolve(worker); }
      if (worker.state === 'redundant') { clearTimeout(timer); reject(new Error(tr('Der Server liefert noch nicht alle neuen Dateien. Bitte in ein paar Minuten noch einmal versuchen.'))); }
    });
  });
}

/** Früherer Weg ohne Service Worker: alle Dateien frisch holen, eigene Caches leeren, neu laden */
async function fullUpdate(/** @type {string[]} */ assets, /** @type {ReturnType<typeof updateOverlay>} */ overlay) {
  let done = 0;
  overlay.progress(0, assets.length);
  for (const u of assets) {
    await fetch(u, { cache: 'reload' }).catch(() => {});
    overlay.progress(++done, assets.length);
  }
  await overlay.finish();
  for (const k of await caches.keys()) if (k.startsWith('omr-') && k !== 'omr-share-inbox') await caches.delete(k);
  location.replace(`${location.pathname}?v=${Date.now()}`);
}

/** So lange ist die Anzeige beim Update mindestens zu sehen; oft ist die neue Version im Hintergrund schon geladen */
const UPDATE_SHOWN_MS = 3000;

/**
 * Ladeanzeige über der ganzen App während des Updates (außerhalb des normalen Zeichnens, damit sie bis zum
 * Neuladen stehen bleibt), mit dem Schlepper und den Sprüchen der Startanzeige aus index.html.
 * `progress` zählt weiter, `finish` fährt bis ans Ende und wartet, bis die Anzeige lange genug zu sehen war.
 */
function updateOverlay() {
  const start = /** @type {{scene?: string, jokes?: string[]}} */ (/** @type {any} */ (window).omrStart ?? {});
  const jokes = start.jokes ?? [];
  document.getElementById('update-overlay')?.remove();
  const box = document.createElement('div');
  box.id = 'update-overlay';
  box.setAttribute('role', 'status');
  box.setAttribute('aria-live', 'polite');
  box.innerHTML = `<div class="update-box"><strong>${tr('Update wird geladen …')}</strong>${start.scene ?? ''}${jokes.length ? '<p class="start-line" aria-hidden="true"></p>' : ''}
    <span class="update-count muted small"></span><p class="muted small">${tr('Bitte die App nicht schließen. Deine Daten bleiben erhalten.')}</p></div>`;
  document.body.append(box);
  const shownAt = performance.now();
  const count = /** @type {HTMLElement} */ (box.querySelector('.update-count'));
  const move = /** @type {HTMLElement|null} */ (box.querySelector('.start-move'));
  const go = (/** @type {number} */ part, /** @type {number} */ ms) => {
    if (!move) return;
    void move.offsetWidth; // Ausgangslage festhalten, sonst springt der Schlepper
    move.style.transitionDuration = `${ms}ms`;
    move.style.transform = `translateX(${part * 100}%)`;
  };
  const line = box.querySelector('.start-line');
  let at = Math.floor(Math.random() * jokes.length);
  const say = () => { if (line) line.textContent = `${jokes[at++ % jokes.length]} …`; };
  say();
  const timer = setInterval(() => (box.isConnected ? say() : clearInterval(timer)), 1200);
  return {
    progress(/** @type {number} */ done, /** @type {number} */ total, /** @type {string|undefined} */ text = undefined) {
      go(total ? (done / total) * 0.8 : 0, 1500);
      count.textContent = text ?? tr('{value} von {value2} Dateien', { value: done, value2: total });
    },
    async finish() {
      const left = Math.max(400, UPDATE_SHOWN_MS - (performance.now() - shownAt));
      count.textContent = tr('Neue Version ist geladen, gleich startet die App neu');
      go(1, left);
      await new Promise((resolve) => setTimeout(resolve, left));
      count.textContent = tr('Wird neu gestartet …');
    },
  };
}

/** Hinweisleiste für eine neue Version @param {{version:string}} update @param {boolean} blocked */
export function renderUpdateBar(update, blocked) {
  return `<div class="update-bar"><span>${tr('Neue Version {date} verfügbar (du hast {value})', { date: esc(update.version), value: APP_VERSION })}</span>
    ${blocked ? `<span class="muted small">${tr('nach der Fütterung')}</span>` : `<button data-action="apply-update">${tr('Aktualisieren')}</button>`}</div>`;
}

/**
 * Alle Daten löschen: mit Hinweis auf die Sicherung und Bestätigung durch Eintippen.
 * @param {{confirm:string}} draft @param {{eventCount:number, backup:{days:number|null}, problems:string[], folder:boolean}} info
 */
export function renderWipe(draft, info) {
  const age = info.backup.days === null ? tr('Es gibt noch keine Sicherung.') : info.backup.days === 0 ? tr('Die letzte Sicherung ist von heute.') : info.backup.days === 1 ? tr('Die letzte Sicherung ist 1 Tag alt.') : tr('Die letzte Sicherung ist {days} Tage alt.', { days: info.backup.days });
  return `<section class="card">
    <h2>${tr('Alle Daten löschen')}</h2>
    <p>${tr('Löscht auf diesem Gerät alle {count} Einträge: Fütterungen, Lager, Stammdaten, Einstellungen und eine laufende Beladung. Das lässt sich nicht rückgängig machen.', { count: info.eventCount })}</p>
    <p class="warn-text">${esc(age)} ${tr('Daten auf anderen Geräten und Sicherungsdateien bleiben erhalten.')}${info.folder ? ` ${tr('Der Ordnerabgleich wird getrennt; die Dateien im Ordner bleiben liegen.')}` : ''}</p>
    <button class="secondary big" data-action="backup-save">${tr('Vorher Sicherung speichern')}</button>
    ${info.problems.length ? `<div class="message">${info.problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
    <div class="form">
      <label class="input"><span class="label">${tr('Zur Bestätigung {word} eintippen', { word: tr('LÖSCHEN') })}</span>
        <input data-bind="confirm" type="text" autocomplete="off" autocapitalize="characters" value="${esc(draft.confirm ?? '')}"></label>
      <button class="primary big danger" data-action="wipe-confirm">${tr('Endgültig löschen')}</button>
    </div>
    <p class="muted small">${tr('Demo-Daten sind getrennt und bleiben, ebenso die Darstellung (hell/dunkel).')}</p>
  </section>`;
}
