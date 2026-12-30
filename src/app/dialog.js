// Eigene Rückfragen statt confirm() und prompt() des Browsers: groß genug für Handschuhe, in den App-Farben und im
// Vollbild der installierten App nicht als fremdes Fenster. Nur Darstellung; die Entscheidung trifft der Aufrufer.

import { esc } from './home.js';
import { currentLanguage, tr } from './i18n.js';

/**
 * Rückfrage anzeigen. Ohne Eingabefeld: true/false. Mit Eingabefeld: der Text oder null bei Abbrechen.
 * Mit `choice` sind beide Knöpfe eine Antwort; daneben tippen oder Escape ergibt null.
 * @param {{text:string, ok:string, cancel?:string, danger?:boolean, choice?:boolean, input?:{label:string, placeholder?:string}}} o
 * @returns {Promise<any>}
 */
function ask(o) {
  return new Promise((resolve) => {
    const before = /** @type {HTMLElement|null} */ (document.activeElement);
    const wrap = document.createElement('div');
    wrap.className = 'dialog-scrim';
    wrap.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialog-text">
      <p id="dialog-text">${esc(o.text)}</p>
      ${o.input ? `<label class="field"><span class="label">${esc(o.input.label)}</span><input type="text" data-dialog-input placeholder="${esc(o.input.placeholder ?? '')}" enterkeyhint="done"></label>` : ''}
      <div class="dialog-actions">
        <button class="secondary big" data-dialog="cancel">${esc(o.cancel ?? tr('Abbrechen'))}</button>
        <button class="primary big ${o.danger ? 'danger' : ''}" data-dialog="ok">${esc(o.ok)}</button>
      </div></div>`;
    const input = /** @type {HTMLInputElement|null} */ (wrap.querySelector('[data-dialog-input]'));
    const close = (/** @type {boolean|null} */ ok) => {
      wrap.remove();
      document.removeEventListener('keydown', onKey, true);
      before?.focus?.();
      resolve(o.input ? (ok ? (input?.value ?? '').trim() : null) : ok);
    };
    const onKey = (/** @type {KeyboardEvent} */ ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); close(o.choice ? null : false); }
      if (ev.key === 'Enter' && input && document.activeElement === input) { ev.preventDefault(); close(true); }
    };
    wrap.addEventListener('click', (ev) => {
      const t = /** @type {HTMLElement} */ (ev.target);
      if (t === wrap) return close(o.choice ? null : false); // daneben getippt
      const which = t.closest('[data-dialog]')?.getAttribute('data-dialog');
      if (which) close(which === 'ok');
    });
    document.addEventListener('keydown', onKey, true);
    document.body.append(wrap);
    // Auf den Knopf, nicht ins Feld: sonst schiebt sich die Tastatur sofort über die Rückfrage
    /** @type {HTMLElement} */ (wrap.querySelector('[data-dialog="ok"]')).focus();
  });
}

/** Ja/Nein-Rückfrage @param {string} text @param {{ok?:string, cancel?:string, danger?:boolean}} [o] @returns {Promise<boolean>} */
export const confirmDialog = (text, o = {}) => ask({ text, ok: o.ok ?? 'OK', cancel: o.cancel, danger: o.danger });

/** Auswahl aus zwei Antworten: true = `first` (hervorgehoben), false = `second`, null = abgebrochen @param {string} text @param {string} first @param {string} second @returns {Promise<boolean|null>} */
export const choiceDialog = (text, first, second) => ask({ text, ok: first, cancel: second, choice: true });

/** Storno mit optionalem Grund; null = abgebrochen @param {string} text @returns {Promise<string|null>} */
/** Text abfragen (z. B. Name); null bei Abbrechen @param {string} text @param {{label:string, placeholder?:string, ok?:string}} o */
export const textDialog = (text, o) => ask({ text, ok: o.ok ?? tr('Speichern'), input: { label: o.label, placeholder: o.placeholder } });
// Andere Sprachen haben für „Abbrechen“ und „Stornieren“ oft dasselbe Wort, dort steht links „Zurück“
export const voidReasonDialog = (text) => ask({ text, ok: tr('Stornieren'), cancel: currentLanguage() === 'de' ? undefined : tr('Zurück'), danger: true, input: { label: tr('Grund (optional)'), placeholder: tr('z. B. doppelt erfasst') } });
