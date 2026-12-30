// Nährstoffe je Futtermittel und Futterwerttabelle. Nur Darstellung.

import { trMessage, tr } from './i18n.js';
import { activeEntities, analysisKeys, cleanComponents, DLG_TABLE_NAME, MIN_KNOWN_PERCENT, mixValues, PASTURE_FEED, TRACE_KEYS, valuesFromInput } from '../core/index.js';
import { actionBar, moreFields, pageActions } from './form.js';
import { formatDate, formatPercent, makerText } from './format.js';
import { esc } from './home.js';

/** @typedef {import('../core/feedtable.js').FeedTableEntry} FeedTableEntry */
/** @typedef {import('../core/feedtable.js').FeedValues} FeedValues */
/** @typedef {import('../core/feedtable.js').FeedNutrients} FeedNutrients */

const DLG_PAGE = 'https://www.dlg.org/landwirtschaft/tierhaltung/futtermittelnet/fachinfos-rinder';

const num = (/** @type {number|undefined} */ x, /** @type {number} */ digits) => (x === undefined ? '–' : new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x));
const day = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));

/** Zeile: Bezeichnung, Feld, Einheit, Nachkommastellen @typedef {[string, keyof FeedValues, string, number]} Row */
const mainRows = () => /** @type {Row[]} */ ([
  [tr('Energie (ME)'), 'me', 'MJ', 1], [tr('Dünndarmverdauliches Protein (sidP)'), 'sidP', 'g', 0], [tr('Stickstoffbilanz im Pansen (RMD)'), 'rmd', 'g N', 0],
  [tr('Rohprotein'), 'cp', 'g', 0], [tr('Rohfaser'), 'crudeFibre', 'g', 0], [tr('Rohfett'), 'fat', 'g', 0], [tr('Stärke'), 'starch', 'g', 0], [tr('davon beständig'), 'resistantStarch', 'g', 0], [tr('Zucker'), 'sugar', 'g', 0],
  ['aNDFom', 'andfom', 'g', 0], ['ADFom', 'adfom', 'g', 0], [tr('Rohasche'), 'ash', 'g', 0], [tr('Verdaulichkeit (OMD)'), 'omd', '%', 0],
]);
/** Älteres System (GfE 2001), nur aus eigenen Werten */
const oldRows = () => /** @type {Row[]} */ ([['NEL', 'nel', 'MJ', 2], [tr('Nutzbares Rohprotein (nXP)'), 'nxp', 'g', 0], [tr('Stickstoffbilanz im Pansen (RNB)'), 'rnb', 'g N', 1]]);
const mineralRows = () => /** @type {Row[]} */ ([
  [tr('Kalzium'), 'ca', 'g', 1], [tr('Phosphor'), 'p', 'g', 1], [tr('Magnesium'), 'mg', 'g', 1], [tr('Natrium'), 'na', 'g', 1], [tr('Kalium'), 'k', 'g', 1], [tr('Chlor'), 'cl', 'g', 1], [tr('Schwefel'), 's', 'g', 1],
  [tr('DCAB'), 'dcab', 'meq', 0], [tr('Eisen'), 'fe', 'mg', 0], [tr('Zink'), 'zn', 'mg', 0], [tr('Mangan'), 'mn', 'mg', 0], [tr('Kupfer'), 'cu', 'mg', 0], [tr('Selen'), 'se', 'mg', 2],
]);
const proteinRows = () => /** @type {Row[]} */ ([
  [tr('Lysin, dünndarmverdaulich'), 'sidLys', 'g', 1], [tr('Methionin, dünndarmverdaulich'), 'sidMet', 'g', 1], [tr('Abbau im Pansen (EDG)'), 'edg', tr('% des Rohproteins'), 0],
  [tr('Verdaulichkeit des UDP'), 'siDUdp', '%', 0], [tr('Verdaulichkeit der aNDFom'), 'ndfd', '%', 0],
]);

/** Zeilen für die Übersicht je Futtermittel im PDF */
export const feedValueRows = () => Object.freeze([...mainRows(), ...oldRows(), ...mineralRows()]);

/** @typedef {ReturnType<typeof import('../core/nutrients.js').effectiveNutrients>} Effective */
/** @typedef {import('../core/nutrients.js').FeedAnalysis} FeedAnalysis */

const ORIGIN = { get table() { return tr('Tabelle'); }, get calculated() { return tr('berechnet'); }, get mix() { return tr('Zusammensetzung'); } };
/** Zeilen; mit `origin` steht dabei, was nicht aus den eigenen Werten kommt @param {Row[]} list @param {FeedValues} v @param {Record<string, string|undefined>} [origin] */
const rows = (list, v, origin) => `<table class="summary compact"><tbody>${list.map(([label, key, unit, digits]) => {
  const from = ORIGIN[/** @type {keyof typeof ORIGIN} */ (origin?.[key] ?? '')];
  return `<tr><td>${label}${from && v[key] !== undefined ? ` <span class="muted">· ${from}</span>` : ''}</td><td class="num">${v[key] === undefined ? '–' : `${num(v[key], digits)} ${unit}`}</td></tr>`;
}).join('')}</tbody></table>`;

/** Werte je kg TM @param {FeedValues} v @param {Record<string, string|undefined>} [origin] nur bei eigenen Werten */
export const renderFeedValues = (v, origin) => `<p class="muted small">${tr('Je kg TM. „–“ heißt: kein Wert bekannt.')}</p>
      ${rows(mainRows().filter(([, key]) => key !== 'crudeFibre' || v.crudeFibre !== undefined), v, origin)}
      ${oldRows().some(([, key]) => v[key] !== undefined) ? `<h3>${tr('Älteres System')}</h3>${rows(oldRows(), v, origin)}` : ''}
      ${moreFields(rows(mineralRows(), v, origin), { title: tr('Mineralstoffe'), key: 'nutrient-minerals' })}
      ${moreFields(rows(proteinRows(), v, origin), { title: tr('Eiweiß und Faser genauer'), key: 'nutrient-protein' })}`;

const SOURCE = { get lab() { return tr('Laborbericht'); }, get label() { return tr('Lieferschein'); } };
/** „Laborbericht vom 10.08.26“ @param {FeedAnalysis} a */
export const analysisTitle = (a) => tr('{source} vom {date}', { source: SOURCE[a.source] ?? tr('Eigene Werte'), date: formatDate(a.date) });
/** Energie für Listen: ME, sonst NEL @param {FeedValues} v */
const energyText = (v) => (v.me !== undefined ? `${num(v.me, 1)} MJ` : v.nel !== undefined ? tr('NEL {value}', { value: num(v.nel, 1) }) : tr('ohne Energie'));
/** Zeile zu einem Futtermittel: Herkunft und Energie @param {Effective} e */
const summaryOf = (e) => ({ text: e?.own ? analysisTitle(e.own.analysis) : e?.table ? entryTitle(e.table) : tr('noch keine Werte'), value: e ? `${energyText(e.values)} ›` : tr('Eintragen ›') });

/** Bezeichnung mit Konservierung @param {{name:string, conservation?:string}} e */
export const entryTitle = (e) => `${e.name}${e.conservation && !lowerIncludes(e.name, e.conservation) ? ` (${e.conservation})` : ''}`;
const lowerIncludes = (/** @type {string} */ a, /** @type {string} */ b) => a.toLocaleLowerCase('de').includes(b.toLocaleLowerCase('de'));

/**
 * Übersicht: Tabelle einlesen, Futtermittel mit und ohne Werte
 * @param {{table: {readAt:string, entries:FeedTableEntry[]}|null|undefined, master: any, usedIds: Set<string>, effectiveOf: (feedId:string) => Effective}} info
 */
export function renderNutrients({ table, master, usedIds, effectiveOf }) {
  const feeds = [...activeEntities(master.feed), PASTURE_FEED];
  const row = (/** @type {any} */ f) => {
    const s = summaryOf(effectiveOf(f.id));
    return `<button class="list-row" data-action="nutrient-feed" data-id="${esc(f.id)}"><span>${esc(f.name)}<br><span class="muted small">${esc(s.text)}</span></span>
      <span class="num">${s.value}</span></button>`;
  };
  const used = feeds.filter((f) => usedIds.has(f.id));
  const other = feeds.filter((f) => !usedIds.has(f.id));
  const tableCard = table === undefined ? `<section class="card"><p class="muted">${tr('Lädt …')}</p></section>`
    : table ? `<section class="card"><h2>${tr('Futterwerttabelle')}</h2>
      <p class="small">${tr('{value}: {count} Einträge, eingelesen am {value2}', { value: DLG_TABLE_NAME, count: table.entries.length, value2: esc(day(table.readAt)) })}</p>
      <button class="secondary" data-action="feed-table-load">${tr('Neu einlesen')}</button></section>`
      : renderTableHelp();
  return `<section class="card"><h2>${tr('Laborbericht oder Lieferschein')}</h2>
      <p class="muted small">${tr('PDF auswählen, die App liest die Werte heraus. Am Handy geht es auch direkt: PDF öffnen, „Teilen“, OpenMixedRation.')}</p>
      <button class="secondary" data-action="report-load">${tr('PDF einlesen')}</button></section>
    ${tableCard}
    <section class="card"><h2>${tr('Futtermittel')}</h2>
      <p class="muted small">${tr('Rechts die Energie (ME, sonst NEL) je kg TM.')}</p>
      ${used.length ? `<h3>${tr('In Rationen')}</h3><div class="list">${used.map(row).join('')}</div>` : ''}
      ${other.length ? `${used.length ? `<h3>${tr('Weitere')}</h3>` : ''}<div class="list">${other.map(row).join('')}</div>` : ''}
      ${feeds.length > 1 ? '' : `<p class="muted">${tr('Noch keine Futtermittel.')}</p>`}
    </section>`;
}

/**
 * Weide: was heute gilt und die Einträge im Lauf der Saison
 * @param {{effective: Effective, analyses: {id:string, analysis:FeedAnalysis}[]}} info
 */
export function renderPastureNutrients({ effective: e, analyses }) {
  const title = (/** @type {FeedAnalysis} */ a) => (a.table ? entryTitle(a.table) : analysisTitle(a));
  const list = analyses.map(({ id, analysis: a }) => `<button class="list-row" data-action="${a.source === 'table' ? 'pasture-entry-void' : 'nutrient-own-edit'}" data-id="${esc(id)}"><span>${esc(title(a))}<br><span class="muted small">${tr('ab {date}', { date: esc(formatDate(a.date)) })}${a.source === 'table' ? ` · ${tr('antippen zum Stornieren')}` : ''}</span></span><span class="num">${energyText(a.values)} ›</span></button>`).join('');
  return `<section class="card"><h2>${tr('Weide')}</h2>
      ${e ? `<p class="small">${tr('Gilt heute:')} <strong>${esc(e.own ? analysisTitle(e.own.analysis) : entryTitle(/** @type {FeedNutrients} */ (e.table)))}</strong></p>${renderFeedValues(e.values, e.own ? e.origin : undefined)}` : `<p class="muted">${tr('Noch keine Werte. Ohne sie gibt es in der Weidezeit keine Milchschätzung.')}</p>`}
      <p class="muted small help-text">${tr('Das Gras ändert sich im Lauf der Saison. Wähle deshalb zum Beispiel im Mai „Weide, Frühjahr, jung“ und im Sommer den passenden Eintrag dazu. Jeder gilt ab seinem Datum, bis ein neuer kommt; der erste gilt auch davor.')}</p>
      ${pageActions({ main: [{ label: tr('Aus der Tabelle wählen'), action: 'nutrient-pick', data: { id: PASTURE_FEED.id } }, { label: tr('Eigene Werte eintragen'), action: 'nutrient-own' }], more: [] })}
    </section>
    ${list ? `<section class="card"><h2>${tr('Einträge')}</h2><div class="list">${list}</div></section>` : ''}`;
}

/** Woher die Tabelle kommt und Knopf zum Einlesen @param {'primary big'|'secondary'} [cls] */
export const tableHelpBody = (cls = 'primary big') => `<p>${tr('Die DLG stellt ihre Futterwerttabellen für Wiederkäuer (GfE 2023) kostenlos bereit. Die App darf sie nicht mitliefern, deshalb holst du sie einmal selbst:')}</p>
      <ol class="small"><li>${tr('Seite der DLG öffnen und dort „Downloadbare Dateien für Programmierer“ herunterladen.')}</li><li>${tr('Hier das ZIP auswählen. Entpacken ist nicht nötig.')}</li></ol>
      <p><a href="${DLG_PAGE}" target="_blank" rel="noopener noreferrer">${tr('Seite der DLG öffnen')}</a></p>
      <button class="${cls}" data-action="feed-table-load">${tr('ZIP auswählen')}</button>
      <p class="muted small help-text">${tr('Die Tabelle bleibt auf diesem Gerät. Werte, die du einem Futtermittel zuordnest, gehen mit in Sicherung und Abgleich.')}</p>`;

/** Anleitung, solange auf diesem Gerät keine Tabelle eingelesen ist */
export const renderTableHelp = () => `<section class="card"><h2>${tr('Futterwerttabelle')}</h2>${tableHelpBody()}</section>`;

/**
 * Werte eines Futtermittels, allgemein oder für eine Charge
 * @param {any} feed
 * @param {{effective: Effective, analyses: {id:string, analysis:FeedAnalysis}[], batches: {id:string, label:string}[], batchId?: string}} info
 */
export function renderFeedNutrients(feed, { effective: e, analyses, batches, batchId }) {
  const label = (/** @type {string|undefined} */ id) => (id ? batches.find((b) => b.id === id)?.label ?? tr('frühere Charge') : tr('alle Chargen'));
  const own = e?.own?.analysis;
  const table = /** @type {FeedNutrients|undefined} */ (feed.nutrients);
  const head = !e ? `<p class="muted">${tr('Noch keine Werte.')}</p>`
    : own ? `<p class="small">${esc(analysisTitle(own))}${own.batchId || batchId ? ` <span class="muted">· ${esc(label(own.batchId))}</span>` : ''}${own.note ? `<br><span class="muted">${esc(own.note)}</span>` : ''}${e.mix?.values ? `<br><span class="muted">${tr('Lücken aus der Zusammensetzung gerechnet')}</span>` : table ? `<br><span class="muted">${tr('Lücken aus der Tabelle: {value}', { value: esc(entryTitle(table)) })}</span>` : ''}</p>`
      : `<p class="small">${esc(entryTitle(/** @type {FeedNutrients} */ (table)))}<br><span class="muted">${tr('Richtwert aus: {value}', { value: esc(table?.table ?? '') })}</span></p>`;
  const list = analyses.map(({ id, analysis }) => `<button class="list-row" data-action="nutrient-own-edit" data-id="${esc(id)}"><span>${esc(analysisTitle(analysis))}<br><span class="muted small">${esc(label(analysis.batchId))}</span></span><span class="num">${energyText(analysis.values)} ›</span></button>`).join('');
  return `<section class="card"><h2>${esc(feed.name)}</h2>
      ${batches.length ? `<label class="input"><span class="label">${tr('Werte für')}</span><select data-nutrient-batch><option value="">${tr('alle Chargen')}</option>${batches.map((b) => `<option value="${esc(b.id)}" ${b.id === batchId ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}</select></label>` : ''}
      ${head}
      ${e ? renderFeedValues(e.values, own ? e.origin : undefined) : ''}
      ${own?.additives ? `<p class="small">${tr('Dazu Zusätze laut Lieferschein, je kg TM:')} ${TRACE_KEYS.filter((k) => own.additives?.[k] !== undefined).map((k) => `${fieldInfo()[k].label} ${num(own.additives?.[k], k === 'se' ? 2 : 0)}\u00a0mg`).join(', ')}.</p>` : ''}${!e?.maker ? '' : `<p class="small">${tr('Höchstens {value} laut Hersteller', { value: makerText(e.maker) })}${e.maker.id === e.own?.id ? '' : tr(', aus dem Eintrag vom {date}. Gilt weiter, bis ein neuerer Eintrag eine andere Grenze nennt. Ändern oder löschen kannst du sie dort', { date: formatDate(e.maker.date) })}.</p>`}
      ${own?.components ? moreFields(renderComposition(own.components, own.values), { title: tr('Zusammensetzung'), key: 'nutrient-composition' }) : ''}
      ${own && !table && !e?.mix?.values ? `<p class="muted small help-text">${tr('Bei Mischfutter: Trage beim Lieferschein auch die Zusammensetzung ein. Sonst ordne zusätzlich einen Eintrag aus der Tabelle zu, wenn einer passt. Damit füllt die App Lücken und rechnet dünndarmverdauliches Protein (sidP) und RMD.')}</p>` : ''}
      ${pageActions({
    main: [{ label: tr('Eigene Werte eintragen'), action: 'nutrient-own' }, { label: table ? tr('Anderen Eintrag wählen') : tr('Aus der Tabelle wählen'), action: 'nutrient-pick', data: { id: feed.id } }],
    more: table ? [{ label: tr('Tabelleneintrag entfernen'), action: 'nutrient-remove', danger: true }] : [],
  })}
    </section>
    ${list ? `<section class="card"><h2>${tr('Eigene Werte')}</h2><div class="list">${list}</div></section>` : ''}`;
}

const fieldInfo = () => Object.fromEntries([...mainRows(), ...oldRows(), ...mineralRows()].map(([label, key, unit]) => [key, { label, unit }]));
/** @typedef {import('../core/feedmix.js').FeedComponent} FeedComponent */

/** Rechnung und Lieferschein nebeneinander, je kg TM @param {FeedValues} mix @param {FeedValues} declared */
const compareRows = (mix, declared) => mainRows().concat(mineralRows()).filter(([, key]) => ['cp', 'fat', 'ash', 'ca', 'p', 'na', 'mg'].includes(key) && mix[key] !== undefined && declared[key] !== undefined)
  .map(([label, key, unit, digits]) => `<tr><td>${label}</td><td class="num">${num(mix[key], digits)} ${unit}</td><td class="num">${num(declared[key], digits)} ${unit}</td></tr>`).join('');

/** Bestandteile mit Zuordnung und Vergleich mit den Angaben vom Lieferschein @param {FeedComponent[]} components @param {FeedValues} declared */
function renderComposition(components, declared) {
  const list = components.map((c) => `<tr><td>${esc(c.entry?.name ?? c.name)}${c.entry ? '' : ` <span class="muted">${tr('· ohne Werte')}</span>`}</td><td class="num">${num(c.percent, 1)} %</td></tr>`).join('');
  return `<table class="summary compact"><tbody>${list}</tbody></table>${renderMixResult(components, declared)}`;
}

/** Ergebnis der Zusammensetzung, im Formular schon beim Tippen @param {FeedComponent[]} components @param {FeedValues} declared je kg TM */
function renderMixResult(components, declared) {
  const m = mixValues(components);
  const sum = `<p class="small">${tr('Zusammen {value} %', { value: num(m.sum, 1) })}${m.sum - m.known > 0.05 ? tr(', davon {value} % ohne Werte', { value: num(m.sum - m.known, 1) }) : ''}.</p>`;
  if (!m.values) return `${sum}<p class="muted small">${tr('Gerechnet wird, sobald für mindestens {percent} % Werte bekannt sind.', { percent: MIN_KNOWN_PERCENT })}</p>`;
  const compare = compareRows(m.values, declared);
  return `${sum}<p class="small">${tr('Gerechnet:')} <strong>${tr('{value} MJ ME', { value: num(m.values.me, 1) })}</strong>${tr(', {value} g sidP je kg TM.', { value: num(m.values.sidP, 0) })}</p>
    ${compare ? `<table class="summary compact"><thead><tr><th>${tr('je kg TM')}</th><th class="num">${tr('gerechnet')}</th><th class="num">${tr('Lieferschein')}</th></tr></thead><tbody>${compare}</tbody></table>
    <p class="muted small help-text">${tr('Es gelten die Werte vom Lieferschein; ME und sidP rechnet die App damit neu. Weichen die Spalten stark ab, stimmt wahrscheinlich eine Zuordnung nicht.')}</p>` : ''}`;
}

/** Ergebnis zum Entwurf @param {any} d */
export const compositionResultHtml = (d) => {
  const components = cleanComponents(d.components);
  return components ? renderMixResult(components, Number(d.dmPercent) > 0 ? valuesFromInput('label', d.values, d.dmPercent / 100) : {}) : '';
};

/** Abschnitt „Zusammensetzung“ im Formular @param {any} d @param {boolean} hasTable */
function renderCompositionFields(d, hasTable) {
  const rowsHtml = (d.components ?? []).map((/** @type {any} */ c, /** @type {number} */ i) => `<div class="value-row"><button class="link component" data-action="component-pick" data-index="${i}">${esc(c.entry?.name ?? c.name)}${c.entry ? (c.name && !lowerIncludes(c.entry.name, c.name) ? `<br><span class="muted small">${esc(c.name)}</span>` : '') : `<br><span class="muted small">${tr('ohne Werte, antippen zum Zuordnen')}</span>`}</button>
        <span class="with-unit"><input data-bind="components.${i}.percent" data-type="number" type="text" inputmode="decimal" value="${inputText(c.percent)}" placeholder="–" aria-label="${tr('Anteil {name}', { name: esc(c.entry?.name ?? c.name) })}"> <span class="unit">%</span></span></div>`).join('');
  return `<h3>${tr('Zusammensetzung (für Mischfutter)')}</h3>
        <div class="components">${rowsHtml}</div>
        <button class="secondary" data-action="component-add">${tr('＋ Bestandteil')}</button>
        ${hasTable ? '' : `<p class="muted small">${tr('Zum Zuordnen muss auf diesem Gerät die Futterwerttabelle eingelesen sein (Stammdaten → Nährstoffe).')}</p>`}
        <div id="composition-result">${compositionResultHtml(d)}</div>
        <p class="muted small help-text">${tr('Mit der Zusammensetzung rechnet die App Energie (ME) und dünndarmverdauliches Protein (sidP), die auf dem Lieferschein meist fehlen. Einen Bestandteil entfernst du, indem du den Anteil leerst.')}</p>`;
}

/** Kürzer als in der Anzeige, wie es im Bericht steht @type {Record<string, string>} */
const FORM_LABEL = { me: 'ME (GfE 2023)', sidP: 'sidP', rmd: 'RMD', omd: 'OMD', nxp: 'nXP', rnb: 'RNB' };
const formGroups = () => /** @type {[string, string[], boolean][]} */ ([
  [tr('Nährstoffe'), ['ash', 'cp', 'crudeFibre', 'fat', 'starch', 'sugar', 'andfom', 'adfom'], false],
  [tr('Energie und Eiweiß, GfE 2023'), ['me', 'omd', 'sidP', 'rmd'], false],
  [tr('Älteres System'), ['nel', 'nxp', 'rnb'], false],
  [tr('Mineralstoffe'), ['ca', 'p', 'na', 'mg', 'k', 'cl', 's', 'dcab', 'cu', 'zn', 'mn', 'fe', 'se'], true],
]);
const LABEL_IN_PERCENT = ['cp', 'fat', 'crudeFibre', 'ash', 'starch', 'sugar', 'ca', 'p', 'na', 'mg'];
const inputText = (/** @type {number|undefined} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '');

/**
 * Eigene Werte eintragen: Laborbericht oder Lieferschein
 * @param {any} d Entwurf {source, date, batchId, dmPercent, values, components, text, note}
 * @param {{feed:any, batches:{id:string, label:string}[], problems:string[], isNew:boolean, hasTable?:boolean}} info
 */
export function renderAnalysisForm(d, info) {
  const keys = /** @type {readonly string[]} */ (analysisKeys(d.source));
  const label = d.source === 'label';
  const unit = (/** @type {string} */ key) => (label && LABEL_IN_PERCENT.includes(key) ? '%' : fieldInfo()[key].unit);
  const field = (/** @type {string} */ key) => `<label class="value-row"><span>${FORM_LABEL[key] ?? fieldInfo()[key].label}</span><span class="with-unit"><input data-bind="values.${key}" data-type="number" type="text" inputmode="${['rmd', 'rnb', 'dcab'].includes(key) ? 'text' : 'decimal'}" value="${inputText(d.values[key])}" placeholder="–"> <span class="unit">${unit(key)}</span></span></label>`;
  const seg = (/** @type {string} */ value, /** @type {string} */ text) => `<button data-action="nutrient-source" data-value="${value}" class="${d.source === value ? 'on' : ''}">${text}</button>`;
  // Reihenfolge wie auf dem Papier: auf dem Lieferschein stehen Mineralstoffe und NEL vor den neuen Werten
  const groups = (label ? [0, 3, 2, 1] : [0, 1, 2, 3]).map((i) => {
    const [title, all, folded] = formGroups()[i];
    const list = keys.filter((k) => all.includes(k));
    if (!list.length) return '';
    const html = list.map(field).join('');
    return folded && !label ? moreFields(html, { title, key: 'analysis-minerals', open: list.some((k) => Number.isFinite(d.values[k])) }) : `<h3>${title}</h3>${html}`;
  }).join('');
  const additive = (/** @type {string} */ key) => `<label class="value-row"><span>${fieldInfo()[key].label}</span><span class="with-unit"><input data-bind="additives.${key}" data-type="number" type="text" inputmode="decimal" value="${inputText(d.additives?.[key])}" placeholder="–"> <span class="unit">mg</span></span></label>`;
  const limits = label ? `<h3>${tr('Zusätze je kg Futter')}</h3>${TRACE_KEYS.map(additive).join('')}
        <p class="muted small help-text">${tr('Stehen auf dem Lieferschein unter „Zusatzstoffe“. Gibt es ein Element zweimal, zum Beispiel als Oxid und als Chelat, zähle beide zusammen. Die App rechnet den Gehalt der Bestandteile dazu und vergleicht die ganze Ration mit dem gesetzlichen Höchstgehalt, als Hinweis.')}</p>
        <label class="value-row"><span>${tr('Höchstens in der Ration')}</span><span class="with-unit"><input data-bind="maxPercent" data-type="number" type="text" inputmode="decimal" value="${inputText(d.maxPercent)}" placeholder="–"> <span class="unit">%</span></span></label>
        <label class="value-row"><span>${tr('Höchstens je Tier und Tag')}</span><span class="with-unit"><input data-bind="maxFmKg" data-type="number" type="text" inputmode="decimal" value="${inputText(d.maxFmKg)}" placeholder="–"> <span class="unit">${tr('kg FM')}</span></span></label>
        <p class="muted small help-text">${tr('Steht im Fütterungshinweis, zum Beispiel „nur bis 20 % der Ration“ oder „max. 5 kg je Tier und Tag“. 200 g sind 0,2 kg. Meint der Hinweis Kälber oder Jungvieh, trage ihn hier nicht ein.')}</p>` : '';
  return `<section class="card"><h2>${esc(info.feed.name)}</h2>
      ${info.problems.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${info.problems.map((x) => esc(trMessage(x))).join('<br>')}</div>` : ''}
      <div class="form">
        <div class="segmented">${seg('lab', tr('Laborbericht'))}${seg('label', tr('Lieferschein, Sack'))}</div>
        ${info.isNew ? `<button class="secondary" data-action="report-load">${tr('Aus PDF einlesen')}</button>` : ''}
        <div class="two">
          <label class="input"><span class="label">${tr('Datum')}</span><input data-bind="date" type="date" value="${esc(d.date)}"></label>
          <label class="input"><span class="label">${tr('TS-Gehalt')}${label ? '' : ` (${tr('optional')})`}</span><span class="with-unit"><input data-bind="dmPercent" data-type="number" type="text" inputmode="decimal" value="${inputText(d.dmPercent)}" placeholder="–"> %</span></label>
        </div>
        ${info.batches.length ? `<label class="input"><span class="label">${tr('Gilt für')}</span><select data-bind="batchId"><option value="">${tr('alle Chargen')}</option>${info.batches.map((b) => `<option value="${esc(b.id)}" ${b.id === d.batchId ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}</select></label>` : ''}
        ${label ? moreFields(`<label class="input"><span class="label">${tr('Text vom Lieferschein')}</span><textarea data-bind="text" rows="5" placeholder="${tr('Hier einfügen')}">${esc(d.text ?? '')}</textarea></label>
        <button class="secondary" data-action="label-read">${tr('Auslesen')}</button>
        <p class="muted small help-text">${tr('Vom Papier zum Beispiel mit Google Lens kopieren. Ein PDF liest die App oben direkt ein. Die App sucht Gehalte und Zusammensetzung heraus, der Rest wird nicht gespeichert.')}</p>`, { title: tr('Text einfügen statt tippen'), key: 'label-text' }) : ''}
        <p class="muted small">${label ? tr('Werte so eintragen, wie sie auf dem Lieferschein stehen. Die App rechnet mit dem TS-Gehalt auf Trockenmasse um.') : tr('Nimm die Spalte „pro kg TS“. Was nicht im Bericht steht, bleibt leer.')}</p>
        ${groups}
        ${limits}
        ${label ? renderCompositionFields(d, info.hasTable !== false) : ''}
        ${label ? '' : `<p class="muted small help-text">${tr('Manche Berichte nennen zwei ME-Werte: Hier gehört der nach GfE 2023 hin. Fehlen ME, sidP oder RMD, rechnet die App sie, wenn die anderen Werte reichen.')}</p>`}
        <label class="input"><span class="label">${tr('Notiz (optional)')}</span><input data-bind="note" type="text" value="${esc(d.note ?? '')}" placeholder="${tr('z. B. Berichtsnummer, Partie')}"></label>
      </div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'nutrient-own-save', cancel: tr('Abbrechen') })}
      ${info.isNew ? '' : pageActions({ main: [], more: [{ label: tr('Eintrag stornieren'), action: 'nutrient-own-void', danger: true }] })}
    </section>`;
}

/** Eintrag für ein Futtermittel oder einen Bestandteil suchen @param {string} title @param {string} q @param {string} listHtml @param {boolean} [component] @param {boolean} [setup] aus der Einrichtung: auch ohne Nährstoffe */
export const renderEntryPicker = (title, q, listHtml, component = false, setup = false, mix = false) => `<section class="card"><h2>${esc(title)}</h2>
      <p class="muted small">${tr('Welcher Eintrag passt am besten?')} ${mix ? tr('Nur Einträge mit Energie und Eiweiß lassen sich verwenden.') : component ? tr('Gibt es keinen, bleibt der Bestandteil ohne Werte.') : tr('Mischfutter steht nicht in der Tabelle, dafür gibt es „Eigene Werte eintragen“ mit der Zusammensetzung.')}</p>
      ${component && !mix ? `<p><button class="secondary" data-action="component-none">${tr('Ohne Werte lassen')}</button></p>` : ''}${setup ? `<p><button class="secondary" data-action="setup-nutrient-none">${tr('Ohne Nährstoffe')}</button></p>` : ''}
      <label class="input"><span class="label">${tr('Suchen')}</span><input type="search" data-nutrient-search value="${esc(q)}" placeholder="z. B. ${component ? tr('Weizenkleie') : tr('Grassilage 2. Schnitt')}" autocomplete="off"></label>
      <div id="nutrient-list">${listHtml}</div>
    </section>`;

/** Die wichtigsten Angaben eines Eintrags in einer Zeile @param {FeedTableEntry} e */
export const entryFacts = (e) => `${e.dmFraction === undefined ? '' : `${tr('TS {percent}', { percent: formatPercent(e.dmFraction) })} · `}${tr('Rohprotein {value} g', { value: num(e.values.cp, 0) })}${e.values.starch ? ` · ${tr('Stärke {value} g', { value: num(e.values.starch, 0) })}` : ''}`;

/** @param {{suggested?:FeedTableEntry[], found:FeedTableEntry[]}} o ohne Suche: Vorschläge, darunter alle */
export function renderEntryList({ suggested, found }) {
  const row = (/** @type {FeedTableEntry} */ e) => `<button class="list-row" data-action="nutrient-entry" data-id="${esc(e.id)}"><span>${esc(entryTitle(e))}<br><span class="muted small">${entryFacts(e)}</span></span>
      <span class="num">${tr('{value} MJ ›', { value: num(e.values.me, 1) })}</span></button>`;
  const list = (/** @type {FeedTableEntry[]} */ es) => `<div class="list">${es.map(row).join('')}</div>`;
  if (!found.length) return `<p class="muted">${tr('Nichts gefunden. Versuche ein kürzeres Wort.')}</p>`;
  if (!suggested) return list(found);
  return `${suggested.length ? `<h3>${tr('Passt vielleicht')}</h3>${list(suggested)}` : ''}<h3>${tr('Alle')}</h3>${list(found)}`;
}

/** Eintrag vor dem Übernehmen ansehen @param {any} feed @param {FeedTableEntry} e @param {{date:string}} [draft] nur Weide: gilt ab */
export const renderEntryPreview = (feed, e, draft = undefined) => `<section class="card"><h2>${esc(entryTitle(e))}</h2>
      <p class="small">${tr('Für:')} <strong>${esc(feed.name)}</strong></p>
      ${draft ? `<label class="input"><span class="label">${tr('Gilt ab')}</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>` : ''}
      ${renderFeedValues(e.values)}
      ${draft ? '' : `<p class="muted small help-text">${tr('Der TS-Gehalt deines Futtermittels bleibt, wie er ist.')}</p>`}
      ${actionBar({ ok: tr('Übernehmen'), okAction: 'nutrient-save', cancel: tr('Zurück') })}
    </section>`;

/** Abschnitt im Futtermittel und an der Charge @param {string} feedId @param {Effective} e @param {string} [batchId] */
export function renderNutrientRow(feedId, e, batchId) {
  const s = summaryOf(e);
  return `<div class="list"><button class="list-row" data-action="nutrient-feed" data-id="${esc(feedId)}"${batchId ? ` data-batch="${esc(batchId)}"` : ''}><span>${tr('Nährstoffe')}<br><span class="muted small">${esc(s.text)}</span></span><span class="num">${s.value}</span></button></div>`;
}
