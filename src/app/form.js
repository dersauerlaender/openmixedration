// Gemeinsame Bausteine für Formulare und Seitenaktionen (nur Darstellung, keine Fachlogik).
// Muster siehe konzepte/ui-muster.md: eine Hauptaktion unten, links „Abbrechen“; Optionales unter „Weitere Angaben“;
// bei Seitenaktionen die häufigsten sichtbar, der Rest unter „Weitere Aktionen“.
import { esc } from './home.js';

/** Zusätzliche data-Attribute als HTML: { id: 'x' } → ` data-id="x"`. */
const dataAttrs = (data = {}) => Object.entries(data).map(([k, v]) => ` data-${esc(k)}="${esc(v)}"`).join('');

/**
 * Aktionszeile unten im Formular: links „Abbrechen“ (falls `cancel` gesetzt), rechts die Hauptaktion.
 * @param {{ok:string, okAction:string, okData?:object, cancel?:string, cancelAction?:string, cancelData?:object, danger?:boolean, disabled?:boolean}} o
 */
export function actionBar(o) {
  const cancel = o.cancel === undefined && !o.cancelAction ? '' : `<button class="secondary big" data-action="${esc(o.cancelAction ?? 'cancel')}"${dataAttrs(o.cancelData)}>${esc(o.cancel ?? 'Abbrechen')}</button>`;
  const ok = `<button class="primary big${o.danger ? ' danger' : ''}" data-action="${esc(o.okAction)}"${dataAttrs(o.okData)}${o.disabled ? ' disabled' : ''}>${esc(o.ok)}</button>`;
  return `<div class="form-actions">${cancel}${ok}</div>`;
}

/**
 * Zuklappbare Gruppe für Optionales. Offen, wenn `open` gesetzt ist (z. B. wenn dort schon ein Wert steht
 * oder die Prüfung dort einen Fehler meldet). Ohne Inhalt entfällt die Gruppe.
 * @param {string} inner bereits gebautes (escaptes) HTML der Felder
 * @param {{title?:string, open?:boolean}} [o]
 */
export function moreFields(inner, o = {}) {
  if (!inner || !inner.trim()) return '';
  return `<details class="extras more-fields"${o.open ? ' open' : ''}><summary>${esc(o.title ?? 'Weitere Angaben')}</summary>${inner}</details>`;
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
