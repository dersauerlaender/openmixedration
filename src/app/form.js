// Gemeinsame Bausteine für Formulare und Seitenaktionen (nur Darstellung, keine Fachlogik).
// Muster siehe konzepte/ui-muster.md: eine Hauptaktion unten, links „Abbrechen“; Optionales unter „Weitere Angaben“;
// bei Seitenaktionen die häufigsten sichtbar, der Rest unter „Weitere Aktionen“.
import { esc } from './home.js';

/** Vom Nutzer geöffnete „Weitere Angaben“ je Schlüssel, damit die Gruppe bei jedem Neuzeichnen offen bleibt */
const openKeys = new Set();
/** Zustand merken (vom toggle-Ereignis des Browsers aufgerufen) @param {string} key @param {boolean} open */
export function rememberMore(key, open) { if (open) openKeys.add(key); else openKeys.delete(key); }
/** Hat der Nutzer diesen Bereich geöffnet? @param {string} key */
export const isMoreOpen = (key) => openKeys.has(key);

/** Aufgeklappte Lagerorte (Schlüssel „storage:<ID>“) überstehen einen Neustart, anders als Bereiche in Formularen */
export const openStorageKeys = () => [...openKeys].filter((k) => k.startsWith('storage:'));

/** Zusätzliche data-Attribute als HTML: { id: 'x' } → ` data-id="x"`. */
const dataAttrs = (data = {}) => Object.entries(data).map(([k, v]) => ` data-${esc(k)}="${esc(v)}"`).join('');

/**
 * Aktionszeile unten im Formular: links „Abbrechen“ (falls `cancel` gesetzt), rechts die Hauptaktion.
 * `fixed`: fest am unteren Bildschirmrand (Schritte im Fütterungsablauf: Weiter steht immer an derselben Stelle).
 * @param {{ok:string, okAction:string, okData?:object, cancel?:string, cancelAction?:string, cancelData?:object, danger?:boolean, disabled?:boolean, fixed?:boolean}} o
 */
export function actionBar(o) {
  const cancel = o.cancel === undefined && !o.cancelAction ? '' : `<button class="secondary big" data-action="${esc(o.cancelAction ?? 'back')}"${dataAttrs(o.cancelData)}>${esc(o.cancel ?? 'Abbrechen')}</button>`;
  const ok = `<button class="primary big${o.danger ? ' danger' : ''}" data-action="${esc(o.okAction)}"${dataAttrs(o.okData)}${o.disabled ? ' disabled' : ''}>${esc(o.ok)}</button>`;
  return `<div class="form-actions${o.fixed ? ' action-bar' : ''}">${cancel}${ok}</div>`;
}

/**
 * Zuklappbare Gruppe für Optionales. Offen, wenn `open` gesetzt ist (z. B. wenn dort schon ein Wert steht
 * oder die Prüfung dort einen Fehler meldet). Ohne Inhalt entfällt die Gruppe.
 * @param {string} inner bereits gebautes (escaptes) HTML der Felder
 * @param {{title?:string, open?:boolean, key?:string}} [o] `key`: Name der Gruppe; mit Schlüssel bleibt ein vom Nutzer geöffneter Bereich offen
 */
export function moreFields(inner, o = {}) {
  if (!inner || !inner.trim()) return '';
  return `<details class="extras more-fields"${o.key ? ` data-more="${esc(o.key)}"` : ''}${o.open || (o.key && openKeys.has(o.key)) ? ' open' : ''}><summary>${esc(o.title ?? 'Weitere Angaben')}</summary>${inner}</details>`;
}

/**
 * Seitenaktionen: die häufigsten als `secondary` nebeneinander (`main`, höchstens 3), der Rest unter
 * „Weitere Aktionen“ (`more`). Zerstörende Aktionen mit `danger: true` erhalten die Warnfarbe.
 * @typedef {{label:string, action:string, data?:object, danger?:boolean}} PageAction
 * @param {{main:PageAction[], more?:PageAction[]}} o
 */
export function pageActions(o) {
  const btn = (a) => `<button class="secondary${a.danger ? ' danger' : ''}" data-action="${esc(a.action)}"${dataAttrs(a.data)}>${esc(a.label)}</button>`;
  const main = o.main.length ? `<div class="actions-row page-actions">${o.main.slice(0, 3).map(btn).join('')}</div>` : '';
  const rest = [...o.main.slice(3), ...(o.more ?? [])];
  const more = rest.length
    ? `<details class="extras more-actions"><summary>Weitere Aktionen</summary><div class="actions-row page-actions">${rest.map(btn).join('')}</div></details>`
    : '';
  return main + more;
}
