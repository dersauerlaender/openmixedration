// Gemeinsame Bausteine für Formulare und Seitenaktionen (nur Darstellung, keine Fachlogik).
// Muster siehe konzepte/ui-muster.md: eine Hauptaktion unten, links „Abbrechen“; Optionales unter „Weitere Angaben“;
// bei Seitenaktionen die häufigsten sichtbar, der Rest unter „Weitere Aktionen“.
import { esc } from './home.js';
import { tr, trMessage } from './i18n.js';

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
  const cancel = o.cancel === undefined && !o.cancelAction ? '' : `<button class="secondary big" data-action="${esc(o.cancelAction ?? 'back')}"${dataAttrs(o.cancelData)}>${esc(o.cancel ?? tr('Abbrechen'))}</button>`;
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
  return `<details class="extras more-fields"${o.key ? ` data-more="${esc(o.key)}"` : ''}${o.open || (o.key && openKeys.has(o.key)) ? ' open' : ''}><summary>${esc(o.title ?? tr('Weitere Angaben'))}</summary>${inner}</details>`;
}

/**
 * Aufklappbare Zeile mit ihrem Ergebnis, damit man nur öffnet, was man wissen will. Ohne Inhalt entfällt sie.
 * @param {string} title @param {string} result Ergebnis in wenigen Worten, reiner Text @param {string} inner fertiges HTML @param {string} key wie bei `moreFields` @param {boolean} [warn] Ergebnis in Warnfarbe
 */
export const resultRow = (title, result, inner, key, warn = false) => (inner && inner.trim() ? `<details class="extras more-fields result-row" data-more="${esc(key)}"${openKeys.has(key) ? ' open' : ''}><summary><span class="row-name">${esc(title)}</span>${result ? `<span class="row-sub${warn ? ' nutrition-warn' : ''}">${esc(result)}</span>` : ''}</summary>${inner}</details>` : '');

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
    ? `<details class="extras more-actions"><summary>${tr('Weitere Aktionen')}</summary><div class="actions-row page-actions">${rest.map(btn).join('')}</div></details>`
    : '';
  return main + more;
}

/**
 * Rahmen eines Schritts der Eingabehilfen: „Schritt 2 von 4“ mit Balken, Überschrift, Meldungen, Inhalt und feste Knöpfe unten.
 * @param {{no:number, count:number, title:string, body:string, problems:string[], fromReview?:boolean, asForm?:string, next:string, save:{ok:string, action:string}, cls?:string}} o
 *   `asForm`, `next`: Aktionen für „Alles auf einer Seite“ (ohne Angabe kein Knopf) und „Weiter“; `save`: Knopf im letzten Schritt
 */
export function wizardFrame(o) {
  const last = o.no === o.count;
  const bar = last ? actionBar({ cancel: tr('Zurück'), ok: o.save.ok, okAction: o.save.action, fixed: true })
    : actionBar({ cancel: o.no === 1 && !o.fromReview ? tr('Abbrechen') : tr('Zurück'), ok: o.fromReview ? tr('Fertig') : tr('Weiter'), okAction: o.next, fixed: true });
  return `<section class="card ${o.cls ? `${o.cls} ` : ''}wizard">
      <p class="wizard-step">${o.fromReview ? tr('Ändern') : tr('Schritt {no} von {count}', { no: o.no, count: o.count })}</p>
      <div class="wizard-bar" aria-hidden="true"><span style="width:${Math.round((o.no / o.count) * 100)}%"></span></div>
      <h2>${esc(o.title)}</h2>
      ${o.problems?.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${o.problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
      ${o.body}
      ${o.asForm ? `<button class="link" data-action="${o.asForm}">${tr('Alles auf einer Seite')}</button>` : ''}
    </section>
    ${bar}`;
}

/** Abschnitt der Prüfseite mit „Ändern“ @param {string} title @param {string} html @param {string} action @param {string} step */
export const reviewBlock = (title, html, action, step) => `<div class="review-block"><div class="review-head"><h3>${esc(title)}</h3>
      <button class="secondary" data-action="${action}" data-step="${step}" aria-label="${tr('{name} ändern', { name: esc(title) })}">${tr('Ändern')}</button></div>${html}</div>`;
