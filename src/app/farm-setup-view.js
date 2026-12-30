// Einrichtungs-Assistent für einen neuen Betrieb: Tiere, Technik, Futter, Rationen, Lager, Übersicht. Nur Darstellung; Ablauf und Speichern in farm-setup-actions.js,
// Vorlagen und Prüfungen im Kern (feedtemplates.js, farmsetup.js).

import { tr } from './i18n.js';
import { DM_SOURCE_TEXT, GROUP_TEMPLATES, MAIN_CATEGORIES, sameDm, templatesByCategory } from '../core/index.js';
import { moreFields, reviewBlock, wizardFrame } from './form.js';
import { esc } from './home.js';
import { entryFacts, entryTitle, tableHelpBody } from './nutrient-view.js';
import { storageKinds, withdrawalModes } from './stock-view.js';

/** @typedef {'animals'|'technique'|'feeds'|'nutrients'|'rations'|'stock'|'done'} SetupStep */
/** „nutrients“ gehört zum Futter-Schritt und kommt nur mit eingelesener Futterwerttabelle @type {SetupStep[]} */
export const SETUP_STEPS = ['animals', 'technique', 'feeds', 'rations', 'stock', 'done'];
const TITLES = { get animals() { return tr('Welche Tiere fütterst du?'); }, get technique() { return tr('Womit fütterst du?'); }, get feeds() { return tr('Welche Futter setzt du ein?'); }, get nutrients() { return tr('Nährstoffe zuordnen'); }, get rations() { return tr('Was bekommen die Gruppen?'); }, get stock() { return tr('Was liegt heute noch da?'); }, get done() { return tr('Alles eingerichtet'); } };
const PART_LABELS = { get animals() { return tr('Tiere'); }, get technique() { return tr('Technik'); }, get feeds() { return tr('Futter'); }, get rations() { return tr('Rationen'); }, get stock() { return tr('Lager'); } };
/** Arten für neue Lagerorte; das Zwischenlager entsteht beim Füttern */
const newKinds = () => storageKinds().filter((k) => k.key !== 'temporary');

const num = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
const pick = (/** @type {string} */ list, /** @type {{key:string, name:string}} */ t, /** @type {boolean} */ on) => `<button data-action="setup-pick" data-list="${list}" data-key="${esc(t.key)}" class="${on ? 'on' : ''}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(t.name)}</button>`;
const remove = (/** @type {string} */ list, /** @type {number} */ i, /** @type {string} */ name) => `<button class="icon" data-action="setup-remove" data-list="${list}" data-index="${i}" aria-label="${tr('{name} entfernen', { name: esc(name || tr('Zeile')) })}">✕</button>`;
/** Zeilen mit ihrer Stelle im Entwurf, ohne abgewählte @param {any[]} rows */
const shown = (rows) => rows.map((row, i) => ({ row, i })).filter((x) => !x.row.removed);

/** @param {any} d */
function animals(d) {
  const rows = shown(d.animals);
  return `<p class="muted small">${tr('Antippen und die Tierzahl eintragen. Eine Gruppe sind Tiere, die dieselbe Ration bekommen.')}</p>
    <div class="picks">${GROUP_TEMPLATES.map((t) => pick('animals', t, rows.some((x) => x.row.template === t.key))).join('')}
      <button data-action="setup-add" data-list="animals">${tr('＋ Eigene Gruppe')}</button></div>
    ${rows.map(({ row, i }) => `<div class="setup-row"><label class="input grow"><span class="label">${tr('Name')}</span><input data-bind="animals.${i}.name" type="text" value="${esc(row.name)}"></label>
      <label class="input"><span class="label">${tr('Tierzahl')}</span><input class="short" data-bind="animals.${i}.animalCount" data-type="number" type="text" inputmode="numeric" value="${num(row.animalCount)}"></label>
      ${row.template ? '' : remove('animals', i, row.name)}</div>`).join('')}`;
}

/** @param {any} t @param {{id:string, name:string}[]} groups */
function technique(t, groups) {
  const seg = (/** @type {string} */ field, /** @type {[any, string][]} */ options) => `<div class="segmented">${options.map(([v, label]) => `<button data-action="setup-set" data-field="${field}" data-value="${v}" class="${t[field] === v ? 'on' : ''}">${label}</button>`).join('')}</div>`;
  // Ja: gleich darunter die Gruppen zum Anhaken
  const perGroup = (/** @type {'station'|'pasture'} */ field, /** @type {string} */ question, /** @type {string} */ which) => `<div class="field"><span class="label">${question}</span>${seg(field, [[true, tr('Ja')], [false, tr('Nein')]])}
      ${t[field] ? `<div class="setup-groups"><span class="label">${which}</span>${groups.map((g) => `<label class="check"><input type="checkbox" data-setup-group="${field}" value="${esc(g.id)}" ${t[`${field}GroupIds`].includes(g.id) ? 'checked' : ''}> ${esc(g.name)}</label>`).join('')}</div>` : ''}</div>`;
  return `<div class="field"><span class="label">${tr('Was zeigt die Waage beim Beladen?')}</span>${seg('scaleMode', [['cumulative', tr('Gesamtgewicht im Wagen')], ['perStep', tr('Jedes Futter ab 0')]])}</div>
    <div class="field"><span class="label">${tr('In welchen Stufen zeigt sie an (kg)?')}</span>${seg('scaleStepKg', [1, 2, 5, 10, 20].map((n) => [n, String(n)]))}</div>
    ${perGroup('station', tr('Bekommt eine Gruppe Kraftfutter an einer Station, z. B. am Melkroboter?'), tr('Welche Gruppen?'))}
    ${perGroup('pasture', tr('Hat eine der Gruppen Weidegang?'), tr('Welche Gruppen, auch wenn sie gerade im Stall sind?'))}
    <label class="input"><span class="label">${tr('Restfutter-Zuschlag')}</span><span class="with-unit"><input data-bind="technique.refusalAllowance" data-type="percent" type="text" inputmode="decimal" value="${num(t.refusalAllowance * 100)}"> %</span>
      <span class="muted small">${tr('So viel mehr wird geladen, als die Tiere fressen sollen. Gilt als Vorgabe für neue Rationen.')}</span></label>`;
}

/** @param {any} d @param {Record<string, {id:string, name:string}>} rations gültige Ration je Gruppe */
function rationList(d, rations) {
  return `<p class="muted small">${tr('Für den Anfang reicht eine Ration, die anderen kannst du später anlegen.')}</p>
    ${shown(d.animals).map(({ row }) => {
    const r = rations[row.id];
    return `<div class="setup-ration"><span><strong>${esc(row.name)}</strong><br><span class="muted small">${r ? `✓ ${esc(r.name)}` : tr('{count} Tiere, noch keine Ration', { count: num(row.animalCount) })}</span></span>
      ${r ? `<button class="secondary" data-action="edit-ration" data-id="${esc(r.id)}" aria-label="${tr('Ration {name} ändern', { name: esc(row.name) })}">${tr('Ändern')}</button>` : `<button class="secondary" data-action="new-ration" data-group="${esc(row.id)}" aria-label="${tr('Ration für {name} anlegen', { name: esc(row.name) })}">${tr('Ration anlegen')}</button>`}</div>`;
  }).join('')}`;
}

/** @param {SetupInfo} info */
function nutrients(info) {
  return `<p class="muted small">${tr('Zu jedem Futter der Eintrag aus der DLG-Tabelle, der am besten passt. Bitte durchsehen, „Weiter“ übernimmt alle. Einen selbst eingetragenen TS-Gehalt ändert das nicht.')}</p>
    ${info.nutrientRows.some((r) => r.state === 'open') ? `<p class="muted small">${tr('Mischfutter und Mineralfutter stehen nicht in der Tabelle. Die Werte vom Lieferschein trägst du später unter Stammdaten → Nährstoffe ein.')}</p>` : ''}
    ${info.nutrientRows.map(({ feed, state, entry }) => {
    const text = state === 'open' ? tr('Kein passender Eintrag gefunden') : state === 'none' ? tr('Ohne Nährstoffe') : state === 'kept' ? `✓ ${esc(entryTitle(feed.nutrients))}` : entry ? `${esc(entryTitle(entry))}<br>${esc(entryFacts(entry))}` : '';
    return `<div class="setup-ration"><span><strong>${esc(feed.name)}</strong><br><span class="muted small">${text}</span></span>
      <button class="secondary" data-action="setup-nutrient-pick" data-id="${esc(feed.id)}" aria-label="${tr('Eintrag für {name} wählen', { name: esc(feed.name) })}">${state === 'open' ? tr('Wählen') : tr('Ändern')}</button></div>`;
  }).join('')}`;
}

/** @param {any} d @param {SetupInfo} info */
function feeds(d, info) {
  const rows = shown(d.feeds);
  const line = (/** @type {{row:any, i:number}} */ { row, i }) => {
    const guess = row.suggested && Number.isFinite(row.dmFraction) && sameDm(row.suggested.dmFraction, row.dmFraction);
    return `<div class="setup-row"><label class="input grow"><span class="label">${tr('Name')}</span><input data-bind="feeds.${i}.name" type="text" value="${esc(row.name)}"></label>
      <label class="input"><span class="label">${tr('TS-Gehalt')}</span><span class="with-unit"><input class="short" data-bind="feeds.${i}.dmFraction" data-type="percent" data-rerender type="text" inputmode="decimal" value="${num(row.dmFraction * 100)}"> %</span></label>
      ${row.template ? '' : remove('feeds', i, row.name)}
      <span class="setup-note"><label class="check small"><input type="checkbox" data-bind="feeds.${i}.homeGrown" data-type="check" ${row.homeGrown ? 'checked' : ''}> ${tr('selbst erzeugt')}</label>
        <span class="muted small">${guess ? tr('{value}, geschätzt', { value: DM_SOURCE_TEXT[/** @type {'template'|'table'} */ (row.suggested.source)] }) : ''}</span></span></div>`;
  };
  const categories = templatesByCategory({ station: d.technique.station });
  const own = rows.filter(({ row }) => !categories.some((c) => c.templates.some((t) => t.key === row.template)));
  return `<p class="muted small">${tr('Alles antippen, was du fütterst. Der TS-Gehalt ist ein Vorschlag; trag deinen Wert ein, wenn du ihn kennst.')}</p>
    ${info.tableSize ? `<p class="small">${tr('✓ DLG-Tabelle eingelesen, {value} Einträge. Die Nährstoffe ordnest du auf der nächsten Seite zu.', { value: info.tableSize })}</p>` : moreFields(tableHelpBody('secondary'), { title: tr('DLG-Futterwerttabelle einlesen (freiwillig)'), key: 'setup-table' })}
    ${categories.map((c) => `<h3>${esc(c.name)}</h3><div class="picks">${c.templates.map((t) => pick('feeds', t, rows.some((x) => x.row.template === t.key))).join('')}</div>
      ${rows.filter((x) => c.templates.some((t) => t.key === x.row.template)).map(line).join('')}`).join('')}
    <h3>${tr('Eigenes Futter')}</h3>
    ${own.map((x) => `${line(x)}${x.row.saved ? '' : `<label class="input"><span class="label">${tr('Kategorie')}</span><select data-bind="feeds.${x.i}.feedType">
      ${MAIN_CATEGORIES.map((m) => `<option value="${m.feedType}" ${m.feedType === (x.row.feedType ?? 'other') ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>`}`).join('')}
    <button class="secondary" data-action="setup-add" data-list="feeds">${tr('＋ Eigenes Futter')}</button>`;
}

/**
 * @typedef {Object} SetupInfo Angaben aus den gespeicherten Daten
 * @property {Record<string, {id:string, name:string}>} rations gültige Ration je Gruppe
 * @property {Record<string, string>} feedNames @property {Record<string, string>} booked schon eingelagert, als Text je Futtermittel
 * @property {{storeId:string, feedIds:string[]}[]} mixed Orte, bei denen nach der Entnahme gefragt wird
 * @property {number} tableSize Einträge der eingelesenen Futterwerttabelle, 0: keine
 * @property {ReturnType<typeof import('../core/farmsetup.js').setupNutrientRows>} nutrientRows
 * @property {{key:string, label?:string, text:string}[]} summary Übersicht je Teil @property {string} firstGroup Gruppe der ersten Fütterung, leer: keine
 */

/** @param {any} d @param {SetupInfo} info @param {boolean} edit */
function stock(d, info, edit) {
  const { rows, stores } = d.stock;
  const store = (/** @type {string} */ id) => stores.find((/** @type {any} */ s) => s.id === id);
  const seg = (/** @type {string} */ action, /** @type {string} */ id, /** @type {any} */ value, /** @type {string[][]} */ options) => `<div class="picks">${options.map(([v, label]) => `<button data-action="${action}" data-store="${esc(id)}" data-value="${esc(v)}" class="${v === value ? 'on' : ''}" aria-pressed="${v === value}">${esc(label)}</button>`).join('')}</div>`;
  const question = (/** @type {{storeId:string, feedIds:string[]}} */ m) => {
    const s = store(m.storeId);
    const mode = withdrawalModes().find((x) => x.key === s.withdrawal);
    const old = m.feedIds.some((id) => info.booked[id]);
    return `<div class="setup-groups"><span class="label">${esc(s.name)}: ${m.feedIds.map((id) => esc(info.feedNames[id] ?? '?')).join(tr(' und '))}. ${tr('Wie entnimmst du?')}</span>
      ${seg('setup-withdrawal', s.id, s.withdrawal, withdrawalModes().map((x) => [x.key, x.label]))}
      ${mode ? `<p class="muted small">${esc(mode.text)}</p>` : ''}
      ${s.withdrawal === 'sequential' && !old ? `<span class="label">${tr('Was kommt zuerst dran?')}</span>${seg('setup-first', s.id, s.firstFeedId, m.feedIds.map((id) => [id, info.feedNames[id] ?? '?']))}` : ''}</div>`;
  };
  const field = (/** @type {number} */ i, /** @type {string} */ key, /** @type {string} */ label, /** @type {string} */ mode) => `<label class="input"><span class="label">${label}</span><input class="short" data-bind="stock.rows.${i}.${key}" data-type="number" type="text" inputmode="${mode}" value="${num(rows[i][key])}"></label>`;
  const line = (/** @type {any} */ row, /** @type {number} */ i) => {
    const name = info.feedNames[row.feedId] ?? '?';
    if (info.booked[row.feedId]) return `<div class="setup-ration"><span><strong>${esc(name)}</strong><br><span class="muted small">✓ ${esc(info.booked[row.feedId])}</span></span></div>`;
    // Die Frage zur Entnahme steht unter der letzten Zeile dieses Lagers
    const ask = info.mixed.find((m) => m.storeId === row.storeId && i === rows.findLastIndex((/** @type {any} */ r) => r.storeId === m.storeId && !info.booked[r.feedId]));
    return `<div class="setup-row${store(row.storeId)?.kind === 'bales' ? ' bales' : ''}"><strong class="setup-name">${esc(name)}</strong>
      <label class="input grow"><span class="label">${tr('Ort')}</span><select data-setup-store="${i}">
        ${stores.map((/** @type {any} */ s) => `<option value="${esc(s.id)}" ${s.id === row.storeId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        <optgroup label="Neuer Ort">${newKinds().map((k) => `<option value="new:${k.key}">＋ ${esc(k.label)}</option>`).join('')}</optgroup></select></label>
      ${store(row.storeId)?.kind === 'bales' ? field(i, 'count', tr('Ballen'), 'numeric') + field(i, 'kgPerBale', tr('kg je Ballen'), 'decimal') : field(i, 'tonnes', tr('Menge (t)'), 'decimal')}
      </div>${ask ? question(ask) : ''}`;
  };
  const fresh = stores.map((/** @type {any} */ s, /** @type {number} */ i) => ({ s, i })).filter((/** @type {any} */ x) => !x.s.saved && rows.some((/** @type {any} */ r) => r.storeId === x.s.id && !info.booked[r.feedId]));
  return `<p class="muted small">${tr('Nur eintragen, was du weißt, geschätzt reicht. Leere Zeilen bleiben ohne Bestand und lassen sich später im Lager nachtragen.')}</p>
    ${edit ? '' : `<button class="secondary" data-action="setup-stock-skip">${tr('Lager später eintragen')}</button>`}
    ${rows.map(line).join('')}
    ${moreFields(fresh.map((/** @type {any} */ { s, i }) => `<label class="input"><span class="label">${esc(storageKinds().find((k) => k.key === s.kind)?.label ?? tr('Lager'))}</span><input data-bind="stock.stores.${i}.name" data-rerender type="text" value="${esc(s.name)}"></label>`).join(''), { title: tr('Orte umbenennen'), key: 'setup-stores' })}`;
}

/** @param {SetupInfo} info */
const done = (info) => `<p>${info.firstGroup ? tr('Du kannst jetzt füttern.') : tr('Du findest alles auf der Startseite.')} ${tr('Preise, Laborwerte, Milch und Weide kannst du später ergänzen.')}</p>
    ${info.summary.map((x) => reviewBlock(x.label ?? PART_LABELS[/** @type {keyof typeof PART_LABELS} */ (x.key)], `<p>${esc(x.text)}</p>`, 'setup-edit', x.key)).join('')}
    ${info.firstGroup ? `<button class="secondary" data-action="setup-home">${tr('Zur Startseite')}</button>` : ''}`;

/** @param {{step:SetupStep, draft:any, problems:string[], edit?:boolean}} v `edit`: aus der Übersicht geöffnet @param {SetupInfo} info */
export function renderFarmSetup(v, info) {
  const body = { animals: () => animals(v.draft), technique: () => technique(v.draft.technique, shown(v.draft.animals).map((x) => x.row)), feeds: () => feeds(v.draft, info), nutrients: () => nutrients(info), rations: () => rationList(v.draft, info.rations), stock: () => stock(v.draft, info, !!v.edit), done: () => done(info) }[v.step];
  return wizardFrame({ no: SETUP_STEPS.indexOf(v.step === 'nutrients' ? 'feeds' : v.step) + 1, count: SETUP_STEPS.length, title: TITLES[v.step], body: `<div class="form">${body()}</div>`, problems: v.problems, next: 'setup-next', fromReview: v.edit,
    save: info.firstGroup ? { ok: tr('Erste Fütterung starten'), action: 'setup-feed' } : { ok: tr('Zur Startseite'), action: 'setup-home' }, cls: 'farm-setup' });
}

/** Leere App @returns {string} */
const welcome = () => `<section class="card">
    <h2>${tr('Willkommen')}</h2>
    <p>${tr('Lege in wenigen Schritten deinen Betrieb an: Tiere, Technik, Futter, Rationen und, wenn du willst, das Lager. Danach kannst du die erste Fütterung starten.')}</p>
    <div class="form"><button class="primary big" data-action="setup-start">${tr('Betrieb einrichten')}</button></div>
    <h3>${tr('Schon Daten auf einem anderen Gerät?')}</h3>
    <div class="form"><button class="secondary big" data-action="relay-setup" data-mode="join">${tr('Mit Betriebscode verbinden')}</button>
      <button class="secondary big" data-action="backup-load">${tr('Sicherung oder Stand einlesen')}</button></div>
    <h3>${tr('Erst umsehen?')}</h3>
    <div class="form"><button class="secondary big" data-action="data-mode" data-value="demo">${tr('Demo ansehen')}</button>
      <span class="muted small">${tr('Eigene Beispieldaten, getrennt von deinen echten Daten.')}</span></div>
  </section>`;

/**
 * Startseite ohne Daten, danach die Karte mit dem Stand der Einrichtung. Fehlt nur noch das Lager, lässt sie sich ausblenden.
 * @param {ReturnType<typeof import('../core/farmsetup.js').setupProgress>} p
 */
export function renderSetupStart(p) {
  if (p.empty) return welcome();
  if (!p.active || !p.next) return '';
  return `<section class="card setup-card"><h2>${tr('Einrichtung')}</h2>
    <ul class="setup-parts">${Object.entries(PART_LABELS).map(([k, label]) => { const done = p.done[/** @type {keyof typeof PART_LABELS} */ (k)]; return `<li class="${done ? 'done' : ''}" aria-label="${label}: ${done ? tr('erledigt') : tr('offen')}"><span aria-hidden="true">${done ? '✓' : '○'}</span> ${label}</li>`; }).join('')}</ul>
    ${p.next === 'stock' ? `<div class="actions-row"><button class="secondary" data-action="setup-start">${tr('Lager eintragen')}</button><button class="secondary" data-action="setup-stock-later">${tr('Ausblenden')}</button></div>`
    : `<button class="primary big" data-action="setup-start">${tr('Weiter: {value}', { value: PART_LABELS[p.next] })}</button>`}</section>`;
}
