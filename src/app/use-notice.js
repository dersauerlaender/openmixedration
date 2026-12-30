// Nutzungshinweis: Die App ist eine Rechenhilfe für Fachkundige, die Entscheidung trifft der Nutzer. Einmal je Gerät zu bestätigen,
// auch bei bestehenden Nutzern, nie während einer Beladung. Gespeichert nur auf dem Gerät; kein Nachweis gegenüber Dritten.

const KEY = 'omr-useNotice';
/** Erhöhen, wenn sich der Inhalt wesentlich ändert: Dann fragt die App noch einmal */
export const NOTICE_VERSION = 1;

export const noticePoints = () => [
  tr('OpenMixedRation ist eine Rechenhilfe für landwirtschaftliche Betriebe.'),
  tr('Ergebnisse und Vorschläge können falsch sein, zum Beispiel durch falsche Eingaben, ungenaue Futterwerte oder Fehler in der App.'),
  tr('Die App ersetzt keine Fütterungsberatung und keinen Tierarzt. Was gefüttert wird, entscheidest du.'),
];
export const noticeConfirm = () => tr('Ich habe Fachkenntnis in der Fütterung oder arbeite unter Anleitung einer Fachperson. Ich prüfe die Ergebnisse, bevor ich danach füttere.');

let session = false; // ohne Speicher (privater Modus) gilt die Bestätigung bis zum Schließen

/** Zeitpunkt der Bestätigung oder null, auch bei älterer Fassung @returns {string|null} */
export function noticeAcceptedAt() {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return x?.version >= NOTICE_VERSION && typeof x.at === 'string' ? x.at : null;
  } catch { return null; }
}

/** @param {string} at */
function accept(at) {
  session = true;
  try { localStorage.setItem(KEY, JSON.stringify({ version: NOTICE_VERSION, at })); } catch { /* privater Modus: nur für diese Sitzung */ }
}

export const renderNoticeText = () => `<ul>${noticePoints().map((t) => `<li>${t}</li>`).join('')}</ul>`;

/** Muss der Hinweis jetzt erscheinen? @param {boolean} loading laufende Beladung */
export const noticeDue = (loading) => !loading && !session && noticeAcceptedAt() === null;

/** Hinweis über der App zeigen oder wegnehmen, bei jedem Zeichnen aufgerufen @param {boolean} loading */
export function syncUseNotice(loading) {
  const old = document.getElementById('use-notice');
  if (!noticeDue(loading)) { old?.remove(); return; }
  if (old) return;
  const wrap = document.createElement('div');
  wrap.id = 'use-notice';
  wrap.className = 'dialog-scrim';
  wrap.innerHTML = `<div class="dialog use-notice" role="alertdialog" aria-modal="true" aria-labelledby="notice-title" aria-describedby="notice-text">
      <h2 id="notice-title">${tr('Bitte einmal bestätigen')}</h2>
      <div id="notice-text">${renderNoticeText()}<p><strong>${noticeConfirm()}</strong></p></div>
      <button class="primary big" data-notice="accept">${tr('Bestätigen')}</button></div>`;
  wrap.addEventListener('click', (ev) => {
    if (!(/** @type {HTMLElement} */ (ev.target).closest('[data-notice="accept"]'))) return;
    accept(new Date().toISOString());
    wrap.remove();
  });
  // Mit der Tastatur nicht hinter den Hinweis
  wrap.addEventListener('keydown', (ev) => { if (ev.key === 'Tab') ev.preventDefault(); });
  document.body.append(wrap);
  /** @type {HTMLElement} */ (wrap.querySelector('[data-notice="accept"]')).focus({ preventScroll: true });
}import { tr } from './i18n.js';

