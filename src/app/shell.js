// App-Rahmen nach Material Design 3: untere Navigationsleiste, Aktionsknopf (FAB) mit Menü, Einstellungsseite,
// Installation und Updatesuche. Vorbild ist die Mulchkarten-App unter derselben Adresse.

import { esc } from './home.js';
import { APP_VERSION } from './version.js';

/** Bereiche der Navigationsleiste */
export const TABS = /** @type {const} */ ([
  { key: 'feed', icon: '🐄', label: 'Füttern', title: 'OpenMixedRation' },
  { key: 'stock', icon: '🏚', label: 'Lager', title: 'Lager' },
  { key: 'history', icon: '📋', label: 'Verlauf', title: 'Verlauf' },
  { key: 'master', icon: '🗂', label: 'Stammdaten', title: 'Stammdaten' },
]);

/** @typedef {typeof TABS[number]['key']} TabKey */
/** @typedef {{icon:string, label:string, action:string, data?:Record<string,string>}} FabAction */

/** @param {TabKey} tab @param {TabKey[]} [visible] */
export function renderNav(tab, visible = TABS.map((t) => t.key)) {
  return TABS.filter((t) => visible.includes(t.key))
    .map((t) => `<button data-action="tab" data-tab="${t.key}" class="${t.key === tab ? 'active' : ''}" ${t.key === tab ? 'aria-current="page"' : ''}>
      <span class="ni">${t.icon}</span><span>${t.label}</span></button>`)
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
  return `${menu}<button class="fab-main" data-action="fab-toggle" aria-label="Aktionen" aria-expanded="${open}">＋</button>`;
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
  if (isStandalone()) return { state: 'standalone', text: 'Du nutzt die installierte App.' };
  if (installedElsewhere) return { state: 'elsewhere', text: 'Die App ist auf diesem Gerät installiert. Öffne sie über das Symbol, hier im Browser sind die Daten getrennt.' };
  if (installPrompt) return { state: 'prompt', text: 'Läuft gerade im Browser.' };
  if (isIOS) return { state: 'ios', text: 'Auf dem iPhone: unten in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.' };
  return { state: 'manual', text: 'Läuft gerade im Browser. Falls der Knopf nichts tut: in Chrome über ⋮ → „App installieren“.' };
}

/** Installationsdialog des Browsers öffnen. Gibt eine Meldung zurück. */
export async function promptInstall() {
  if (!installPrompt) return installState().text;
  const p = installPrompt;
  installPrompt = null;
  p.prompt();
  const { outcome } = await p.userChoice;
  return outcome === 'accepted' ? 'Installiert. Öffne OpenMixedRation ab jetzt über das neue Symbol.' : 'Installation abgebrochen.';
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
  if (!navigator.onLine) throw new Error('Kein Internet, Updatesuche nicht möglich.');
  const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Server antwortet ${res.status}`);
  const info = await res.json();
  return { ...info, newer: compareVersions(info.version, APP_VERSION) > 0 };
}

/**
 * Neue Version laden: Dateien frisch holen, nur die eigenen Caches leeren, nur den eigenen Service Worker
 * abmelden, neu laden. Andere Apps unter derselben Adresse bleiben unberührt. Die Daten bleiben erhalten.
 * @param {string[]} assets
 */
export async function applyUpdate(assets) {
  const progress = updateOverlay();
  let done = 0;
  progress(0, assets.length);
  for (const u of assets) {
    await fetch(u, { cache: 'reload' }).catch(() => {});
    progress(++done, assets.length);
  }
  progress(assets.length, assets.length, 'Wird neu gestartet …');
  for (const k of await caches.keys()) if (k.startsWith('omr-') && k !== 'omr-share-inbox') await caches.delete(k);
  const reg = await navigator.serviceWorker?.getRegistration('./');
  if (reg && new URL(reg.scope).pathname === new URL('./', location.href).pathname) await reg.unregister();
  location.replace(`${location.pathname}?v=${Date.now()}`);
}

/**
 * Ladeanzeige über der ganzen App während des Updates (außerhalb des normalen Zeichnens, damit sie bis zum
 * Neuladen stehen bleibt). Gibt eine Funktion zum Weiterzählen zurück.
 */
function updateOverlay() {
  let el = document.getElementById('update-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'update-overlay';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="update-box"><strong>Update wird geladen …</strong><div class="bar"><span class="bar-fill" style="width:0%"></span></div><span class="update-count muted small"></span><p class="muted small">Bitte die App nicht schließen. Deine Daten bleiben erhalten.</p></div>';
    document.body.append(el);
  }
  const box = /** @type {HTMLElement} */ (el);
  return (/** @type {number} */ done, /** @type {number} */ total, /** @type {string|undefined} */ text = undefined) => {
    const fill = /** @type {HTMLElement} */ (box.querySelector('.bar-fill'));
    fill.style.width = `${total ? Math.round((done / total) * 100) : 100}%`;
    /** @type {HTMLElement} */ (box.querySelector('.update-count')).textContent = text ?? `${done} von ${total} Dateien`;
  };
}

// ---------- Einstellungen ----------

/**
 * @param {{backup: {days:number|null, remind:boolean}, eventCount:number, update?: {version:string, newer:boolean}|null,
 *   updateText?: string, storageText?: string, sizeText?: string, theme: 'system'|'light'|'dark', dataMode: 'real'|'demo', syncCard?: string, weatherCard?: string, loading?: boolean}} info
 */
export function renderSettings(info) {
  const seg = (action, value, label, current) => `<button data-action="${action}" data-value="${value}" class="${current === value ? 'on' : ''}">${label}</button>`;
  const display = `
    <section class="card">
      <h2>Darstellung</h2>
      <div class="segmented">${seg('theme', 'system', 'wie System', info.theme)}${seg('theme', 'light', 'Hell', info.theme)}${seg('theme', 'dark', 'Dunkel', info.theme)}</div>
    </section>
    <section class="card">
      <h2>Daten</h2>
      <div class="segmented">${seg('data-mode', 'real', 'Echte Daten', info.dataMode)}${seg('data-mode', 'demo', 'Demo', info.dataMode)}</div>
      <p class="muted small">Der Demo-Modus hat eine eigene Datenbank mit Beispieldaten: Laktierende, drei Lagerorte, 21 Tage Fütterungen bis gestern, Verwurf und Inventur. Zum Ausprobieren, ohne die echten Daten zu berühren. Die Kopfleiste ist im Demo-Modus braun und zeigt „DEMO“.</p>
      ${info.dataMode === 'demo' ? '<button class="secondary big" data-action="demo-reset">Demo-Daten zurücksetzen</button>' : ''}
    </section>`;
  const inst = installState();
  const installed = inst.state === 'standalone' || inst.state === 'elsewhere';
  // Abgleich und Sicherung zuerst: das braucht man im Alltag; Löschen ganz am Ende, weit weg vom Rest
  return `${info.syncCard ?? ''}
    ${display}
    ${info.weatherCard ?? ''}
    <section class="card">
      <h2>App</h2>
      <button class="${installed ? 'secondary' : 'primary'} big" data-action="install" ${installed ? 'disabled' : ''}>${installed ? '✓ App ist installiert' : '📲 Als App installieren'}</button>
      <p class="muted small">${esc(inst.text)}</p>
      <details class="small">
        <summary>Was bringt die Installation?</summary>
        <ul>
          <li>Eigenes Symbol auf dem Startbildschirm, Start ohne Browser und im Vollbild.</li>
          <li>Der Browser räumt die Daten einer installierten App nicht von selbst auf.</li>
          <li>Die App startet auch ohne Netz im Stall.</li>
        </ul>
        <p class="warn-text">Browser und installierte App haben getrennte Daten. Am besten zuerst installieren und dann in der App arbeiten, oder vorher eine Sicherung speichern und in der App einlesen.</p>
      </details>
      ${info.sizeText ? `<p class="muted small">Speicher: ${esc(info.sizeText)}</p>` : ''}
      <button class="secondary big" data-action="check-update">Nach Updates suchen</button>
      ${info.update?.newer ? renderUpdateBar(info.update, !!info.loading) : info.updateText ? `<p class="muted small">${esc(info.updateText)}</p>` : ''}
    </section>
    <section class="card">
      <h2>Über OpenMixedRation</h2>
      <p>Version <strong>${APP_VERSION}</strong> · offene Fütterungsdokumentation für Milchviehbetriebe.</p>
      <p class="small">Open Source unter der Lizenz AGPL-3.0: <a href="https://github.com/dersauerlaender/openmixedration" target="_blank" rel="noopener">github.com/dersauerlaender/openmixedration</a>. Entwickelt von dersauerlaender zusammen mit Claude (KI von Anthropic).</p>
      <h3>Datenschutz</h3>
      <ul class="small">
        <li>Alle Daten bleiben auf diesem Gerät. Es gibt keinen Server, kein Konto und kein Tracking.</li>
        <li>Weitergegeben wird nur, was du selbst als Sicherungsdatei teilst.</li>
        <li>Die Updatesuche fragt nur die Versionsnummer bei GitHub Pages ab.</li>
        <li>Wetter-Hinweise sind aus. Eingeschaltet gehen nur die Koordinaten und der Zeitraum an den gewählten Wetterdienst (Open-Meteo oder Bright Sky).</li>
      </ul>
      <p class="muted small">Ohne Gewähr. Die App enthält keine Daten aus geschützten Futterwerttabellen und keine fremden Bibliotheken.</p>
    </section>
    ${info.dataMode === 'demo' ? '' : `<section class="card">
      <h2>Alle Daten löschen</h2>
      <p class="muted small">Löscht alle Fütterungen, Lager und Stammdaten auf diesem Gerät. Vorher eine Sicherung speichern.</p>
      <button class="secondary big danger" data-action="wipe-open">Alle Daten löschen …</button>
    </section>`}`;
}

/** Hinweisleiste für eine neue Version @param {{version:string}} update @param {boolean} blocked */
export function renderUpdateBar(update, blocked) {
  return `<div class="update-bar"><span>Neue Version ${esc(update.version)} verfügbar (du hast ${APP_VERSION})</span>
    ${blocked ? '<span class="muted small">nach der Fütterung</span>' : '<button data-action="apply-update">Aktualisieren</button>'}</div>`;
}

/**
 * Alle Daten löschen: mit Hinweis auf die Sicherung und Bestätigung durch Eintippen.
 * @param {{confirm:string}} draft @param {{eventCount:number, backup:{days:number|null}, problems:string[], folder:boolean}} info
 */
export function renderWipe(draft, info) {
  const age = info.backup.days === null ? 'Es gibt noch keine Sicherung.' : info.backup.days === 0 ? 'Die letzte Sicherung ist von heute.' : `Die letzte Sicherung ist ${info.backup.days} ${info.backup.days === 1 ? 'Tag' : 'Tage'} alt.`;
  return `<section class="card">
    <h2>Alle Daten löschen</h2>
    <p>Löscht auf diesem Gerät alle ${info.eventCount} Einträge: Fütterungen, Lager, Stammdaten, Einstellungen und eine laufende Beladung. Das lässt sich nicht rückgängig machen.</p>
    <p class="warn-text">${esc(age)} Daten auf anderen Geräten und Sicherungsdateien bleiben erhalten.${info.folder ? ' Der Ordnerabgleich wird getrennt; die Dateien im Ordner bleiben liegen.' : ''}</p>
    <button class="secondary big" data-action="backup-save">Vorher Sicherung speichern</button>
    ${info.problems.length ? `<div class="message">${info.problems.map(esc).join('<br>')}</div>` : ''}
    <div class="form">
      <label class="input"><span class="label">Zur Bestätigung LÖSCHEN eintippen</span>
        <input data-bind="confirm" type="text" autocomplete="off" autocapitalize="characters" value="${esc(draft.confirm ?? '')}"></label>
      <button class="primary big danger" data-action="wipe-confirm">Endgültig löschen</button>
    </div>
    <p class="muted small">Demo-Daten sind getrennt und bleiben, ebenso die Darstellung (hell/dunkel).</p>
  </section>`;
}
