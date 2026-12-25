// Nährstoffe je Futtermittel und Futterwerttabelle. Nur Darstellung.

import { activeEntities, DLG_TABLE_NAME } from '../core/index.js';
import { actionBar, moreFields, pageActions } from './form.js';
import { formatPercent } from './format.js';
import { esc } from './home.js';

/** @typedef {import('../core/feedtable.js').FeedTableEntry} FeedTableEntry */
/** @typedef {import('../core/feedtable.js').FeedValues} FeedValues */
/** @typedef {import('../core/feedtable.js').FeedNutrients} FeedNutrients */

const DLG_PAGE = 'https://www.dlg.org/landwirtschaft/tierhaltung/futtermittelnet/fachinfos-rinder';

const num = (/** @type {number|undefined} */ x, /** @type {number} */ digits) => (x === undefined ? '–' : new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x));
const day = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** Zeile: Bezeichnung, Feld, Einheit, Nachkommastellen @typedef {[string, keyof FeedValues, string, number]} Row */
const MAIN = /** @type {Row[]} */ ([
  ['Energie (ME)', 'me', 'MJ', 1], ['Dünndarmverdauliches Protein (sidP)', 'sidP', 'g', 0], ['Stickstoffbilanz im Pansen (RMD)', 'rmd', 'g N', 0],
  ['Rohprotein', 'cp', 'g', 0], ['Rohfett', 'fat', 'g', 0], ['Stärke', 'starch', 'g', 0], ['davon beständig', 'resistantStarch', 'g', 0], ['Zucker', 'sugar', 'g', 0],
  ['aNDFom', 'andfom', 'g', 0], ['ADFom', 'adfom', 'g', 0], ['Rohasche', 'ash', 'g', 0], ['Verdaulichkeit (OMD)', 'omd', '%', 0],
]);
const MINERALS = /** @type {Row[]} */ ([
  ['Kalzium', 'ca', 'g', 1], ['Phosphor', 'p', 'g', 1], ['Magnesium', 'mg', 'g', 1], ['Natrium', 'na', 'g', 1], ['Kalium', 'k', 'g', 1], ['Chlor', 'cl', 'g', 1], ['Schwefel', 's', 'g', 1],
  ['DCAB', 'dcab', 'meq', 0], ['Eisen', 'fe', 'mg', 0], ['Zink', 'zn', 'mg', 0], ['Mangan', 'mn', 'mg', 0], ['Kupfer', 'cu', 'mg', 0], ['Selen', 'se', 'mg', 2],
]);
const PROTEIN = /** @type {Row[]} */ ([
  ['Lysin, dünndarmverdaulich', 'sidLys', 'g', 1], ['Methionin, dünndarmverdaulich', 'sidMet', 'g', 1], ['Abbau im Pansen (EDG)', 'edg', '% des Rohproteins', 0],
  ['Verdaulichkeit des UDP', 'siDUdp', '%', 0], ['Verdaulichkeit der aNDFom', 'ndfd', '%', 0],
]);

const rows = (/** @type {Row[]} */ list, /** @type {FeedValues} */ v) => `<table class="summary compact"><tbody>${list.map(([label, key, unit, digits]) => `<tr><td>${label}</td><td class="num">${v[key] === undefined ? '–' : `${num(v[key], digits)} ${unit}`}</td></tr>`).join('')}</tbody></table>`;

/** Werte je kg TM @param {FeedValues} v */
export const renderFeedValues = (v) => `<p class="muted small">Je kg TM. „–“ heißt: kein Wert bekannt.</p>
      ${rows(MAIN, v)}
      ${moreFields(rows(MINERALS, v), { title: 'Mineralstoffe', key: 'nutrient-minerals' })}
      ${moreFields(rows(PROTEIN, v), { title: 'Eiweiß und Faser genauer', key: 'nutrient-protein' })}`;

/** Bezeichnung mit Konservierung @param {{name:string, conservation?:string}} e */
const entryTitle = (e) => `${e.name}${e.conservation && !lowerIncludes(e.name, e.conservation) ? ` (${e.conservation})` : ''}`;
const lowerIncludes = (/** @type {string} */ a, /** @type {string} */ b) => a.toLocaleLowerCase('de').includes(b.toLocaleLowerCase('de'));

/**
 * Übersicht: Tabelle einlesen, Futtermittel mit und ohne Werte
 * @param {{table: {readAt:string, entries:FeedTableEntry[]}|null|undefined, master: any, usedIds: Set<string>}} info
 */
export function renderNutrients({ table, master, usedIds }) {
  const feeds = activeEntities(master.feed);
  const row = (/** @type {any} */ f) => {
    const n = /** @type {FeedNutrients|undefined} */ (f.nutrients);
    return `<button class="list-row" data-action="nutrient-feed" data-id="${esc(f.id)}"><span>${esc(f.name)}<br><span class="muted small">${n ? esc(entryTitle(n)) : 'noch keine Werte'}</span></span>
      <span class="num">${n ? `${num(n.values.me, 1)} MJ ›` : 'Zuordnen ›'}</span></button>`;
  };
  const used = feeds.filter((f) => usedIds.has(f.id));
  const other = feeds.filter((f) => !usedIds.has(f.id));
  const tableCard = table === undefined ? '<section class="card"><p class="muted">Lädt …</p></section>'
    : table ? `<section class="card"><h2>Futterwerttabelle</h2>
      <p class="small">${DLG_TABLE_NAME}: ${table.entries.length} Einträge, eingelesen am ${esc(day(table.readAt))}</p>
      <button class="secondary" data-action="feed-table-load">Neu einlesen</button></section>`
      : renderTableHelp();
  return `${tableCard}
    <section class="card"><h2>Futtermittel</h2>
      <p class="muted small">Rechts die Energie (ME) je kg TM.</p>
      ${used.length ? `<h3>In Rationen</h3><div class="list">${used.map(row).join('')}</div>` : ''}
      ${other.length ? `${used.length ? '<h3>Weitere</h3>' : ''}<div class="list">${other.map(row).join('')}</div>` : ''}
      ${feeds.length ? '' : '<p class="muted">Noch keine Futtermittel.</p>'}
    </section>`;
}

/** Anleitung, solange auf diesem Gerät keine Tabelle eingelesen ist */
export const renderTableHelp = () => `<section class="card"><h2>Futterwerttabelle</h2>
      <p>Die DLG stellt ihre Futterwerttabellen für Wiederkäuer (GfE 2023) kostenlos bereit. Die App darf sie nicht mitliefern, deshalb holst du sie einmal selbst:</p>
      <ol class="small"><li>Seite der DLG öffnen und dort „Downloadbare Dateien für Programmierer“ herunterladen.</li><li>Hier das ZIP auswählen. Entpacken ist nicht nötig.</li></ol>
      <p><a href="${DLG_PAGE}" target="_blank" rel="noopener noreferrer">Seite der DLG öffnen</a></p>
      <button class="primary big" data-action="feed-table-load">ZIP auswählen</button>
      <p class="muted small help-text">Die Tabelle bleibt auf diesem Gerät. Werte, die du einem Futtermittel zuordnest, gehen mit in Sicherung und Abgleich.</p></section>`;

/** Werte eines Futtermittels @param {any} feed */
export function renderFeedNutrients(feed) {
  const n = /** @type {FeedNutrients|undefined} */ (feed.nutrients);
  if (!n) return '<p class="muted">Keine Werte.</p>';
  return `<section class="card"><h2>${esc(feed.name)}</h2>
      <p class="small">${esc(entryTitle(n))}<br><span class="muted">Richtwert aus: ${esc(n.table)}</span></p>
      ${renderFeedValues(n.values)}
      ${pageActions({ main: [{ label: 'Anderen Eintrag wählen', action: 'nutrient-pick', data: { id: feed.id } }], more: [{ label: 'Werte entfernen', action: 'nutrient-remove', danger: true }] })}
    </section>`;
}

/** Eintrag für ein Futtermittel suchen @param {any} feed @param {string} q @param {string} listHtml */
export const renderEntryPicker = (feed, q, listHtml) => `<section class="card"><h2>${esc(feed.name)}</h2>
      <p class="muted small">Welcher Eintrag passt am besten? Mischfutter und Mineralfutter stehen nicht in der Tabelle.</p>
      <label class="input"><span class="label">Suchen</span><input type="search" data-nutrient-search value="${esc(q)}" placeholder="z. B. Grassilage 2. Schnitt" autocomplete="off"></label>
      <div id="nutrient-list">${listHtml}</div>
    </section>`;

/** @param {{suggested?:FeedTableEntry[], found:FeedTableEntry[]}} o ohne Suche: Vorschläge, darunter alle */
export function renderEntryList({ suggested, found }) {
  const row = (/** @type {FeedTableEntry} */ e) => `<button class="list-row" data-action="nutrient-entry" data-id="${esc(e.id)}"><span>${esc(entryTitle(e))}<br><span class="muted small">${e.dmFraction === undefined ? '' : `TS ${formatPercent(e.dmFraction)} · `}Rohprotein ${num(e.values.cp, 0)} g${e.values.starch ? ` · Stärke ${num(e.values.starch, 0)} g` : ''}</span></span>
      <span class="num">${num(e.values.me, 1)} MJ ›</span></button>`;
  const list = (/** @type {FeedTableEntry[]} */ es) => `<div class="list">${es.map(row).join('')}</div>`;
  if (!found.length) return '<p class="muted">Nichts gefunden. Versuche ein kürzeres Wort.</p>';
  if (!suggested) return list(found);
  return `${suggested.length ? `<h3>Passt vielleicht</h3>${list(suggested)}` : ''}<h3>Alle</h3>${list(found)}`;
}

/** Eintrag vor dem Übernehmen ansehen @param {any} feed @param {FeedTableEntry} e */
export const renderEntryPreview = (feed, e) => `<section class="card"><h2>${esc(entryTitle(e))}</h2>
      <p class="small">Für: <strong>${esc(feed.name)}</strong></p>
      ${renderFeedValues(e.values)}
      <p class="muted small help-text">Der TS-Gehalt deines Futtermittels bleibt, wie er ist.</p>
      ${actionBar({ ok: 'Übernehmen', okAction: 'nutrient-save', cancel: 'Zurück' })}
    </section>`;

/** Abschnitt im Futtermittel @param {any} feed */
export function renderNutrientRow(feed) {
  const n = /** @type {FeedNutrients|undefined} */ (feed.nutrients);
  return `<button class="list-row" data-action="nutrient-feed" data-id="${esc(feed.id)}"><span>Nährstoffe<br><span class="muted small">${n ? esc(entryTitle(n)) : 'noch keine Werte'}</span></span><span class="num">${n ? `${num(n.values.me, 1)} MJ ›` : 'Zuordnen ›'}</span></button>`;
}
