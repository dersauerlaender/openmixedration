// Stammdaten-Ansichten: Futtermittel und Futtergruppen. Nur Darstellung; Prüfen und Speichern im Kern bzw. in main.js.

import { trMessage, tr } from './i18n.js';
import { archivedEntities, activeEntities, categoryPath, isMainCategory, mainCategoryId, ownCategoryPath, sortedCategories } from '../core/index.js';
import { esc } from './home.js';
import { formatPercent } from './format.js';
import { actionBar, moreFields, pageActions } from './form.js';

const newButton = (/** @type {string} */ action, /** @type {string} */ label) => `<button class="secondary big" data-action="${action}">＋ ${label}</button>`;
/** Archivieren wie bei Charge und Ration unter „Weitere Aktionen“ (rot, mit Rückfrage); Wiederherstellen sichtbar */
export const archiveButton = (/** @type {string} */ action, /** @type {boolean|undefined} */ archived) => archived
  ? pageActions({ main: [{ label: tr('Wiederherstellen'), action, data: { value: 0 } }] })
  : pageActions({ main: [], more: [{ label: tr('Archivieren'), action, data: { value: 1 }, danger: true }] });

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** Zahl für ein Eingabefeld (deutsches Komma) @param {number|undefined} x @param {number} [digits] */
const inputNumber = (x, digits = 1) => (x === undefined || !Number.isFinite(x) ? '' : String(Math.round(x * 10 ** digits) / 10 ** digits).replace('.', ','));

/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message">${problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : '');

/** Übersicht im Bereich Stammdaten @param {MasterData} master @param {number} withNutrients Futtermittel mit Nährstoffen */
export function renderMasterMenu(master, withNutrients) {
  const row = (view, label, n, hint) => `<button class="list-row" data-action="open-view" data-view="${view}">
      <span>${label}<br><span class="muted small">${hint}</span></span><span class="num">${n} ›</span></button>`;
  const card = (title, rows) => `<section class="card">${title ? `<h2>${title}</h2>` : ''}<div class="list">${rows.join('')}</div></section>`;
  return card(tr('Tiere und Rationen'), [
    row('groups', tr('Gruppen'), activeEntities(master.feedGroup).length, tr('Futtergruppen mit Tierzahl')),
    row('rations', tr('Rationen'), activeEntities(master.ration).length, tr('Positionen und Beladereihenfolge je Gruppe')),
  ]) + card(tr('Futter und Lager'), [
    row('feeds', tr('Futtermittel'), activeEntities(master.feed).length, tr('Name, TS-Gehalt, Kategorie, Lagerführung')),
    row('nutrients', tr('Nährstoffe'), withNutrients, tr('Energie, Eiweiß und mehr je Futtermittel')),
    row('categories', tr('Kategorien'), activeEntities(master.feedCategory).filter((c) => !isMainCategory(c.id)).length, tr('Feste Hauptkategorien, eigene Unterkategorien')),
    row('storages', tr('Lagerorte'), activeEntities(master.storage).length, tr('Silos, Ballenlager, Behälter')),
  ]) + card('', [row('archive', tr('Archiv'), archivedEntities(master).length, tr('Archiviertes ansehen und wiederherstellen'))]);
}

// ---------- Futtermittel ----------

/** @param {MasterData} master @param {boolean} showArchived */
export function renderFeedList(master, showArchived) {
  const all = activeEntities(master.feed, { includeArchived: true });
  const active = all.filter((f) => !f.archived);
  const archived = all.filter((f) => f.archived);
  const row = (f) => `<button class="list-row" data-action="edit-feed" data-id="${esc(f.id)}">
      <span>${esc(f.name)}${f.stockTracked === false ? ` <span class="muted small">${tr('ohne Lager')}</span>` : ''}${f.categoryId && master.feedCategory[f.categoryId] ? `<br><span class="muted small">${esc(categoryPath(f.categoryId, master.feedCategory))}</span>` : ''}</span>
      <span class="num">${tr('TS {percent}', { percent: formatPercent(f.dmFraction) })}</span></button>`;
  return `
    <section class="card">
      <h2>${tr('Futtermittel')}</h2>
      ${newButton('new-feed', tr('Neues Futtermittel'))}
      <div class="list">${active.length ? active.map(row).join('') : `<p class="muted">${tr('Noch keine Futtermittel.')}</p>`}</div>
      ${archived.length
        ? showArchived
          ? `<h3>${tr('Archiviert')}</h3><div class="list archived">${archived.map(row).join('')}</div>`
          : `<button class="link" data-action="show-archived">${tr('{count} archivierte anzeigen', { count: archived.length })}</button>`
        : ''}
    </section>`;
}

/**
 * @param {{id?:string, name?:string, dmFraction?:number, stockTracked?:boolean, homeGrown?:boolean, archived?:boolean, categoryId?:string}} feed Entwurf
 * @param {{isNew:boolean, problems:string[], usedIn:string[], categories?: Record<string, any>, dmHistory?: string, stockBlock?: string, rangeGroups?: string[], nutrientRow?: string}} info
 */
export function renderFeedForm(feed, info) {
  return `
    <section class="card">
      <h2>${info.isNew ? tr('Neues Futtermittel') : esc(feed.name ?? '')}</h2>
      ${problemList(info.problems)}
      <form id="md-form" class="form" onsubmit="return false">
        <label class="input"><span class="label">${tr('Name')}</span>
          <input name="name" type="text" value="${esc(feed.name ?? '')}" autocomplete="off" required></label>
        <label class="input"><span class="label">${tr('TS-Gehalt')}</span>
          <span class="with-unit"><input name="dmPercent" type="text" inputmode="decimal" value="${inputNumber(feed.dmFraction === undefined ? undefined : feed.dmFraction * 100)}" placeholder="z. B. 32,5"> %</span></label>
        <label class="input"><span class="label">${tr('Kategorie (optional)')}</span>
          <select name="categoryId"><option value="">${tr('keine')}</option>${categoryOptions(info.categories ?? {}, feed.categoryId)}</select>
          <span class="muted small help-text">${tr('Die Hauptkategorien sind fest, Unterkategorien legst du unter Stammdaten → Kategorien an. Die Hauptkategorie bestimmt auch, wie die Weide dieses Futter in der Ration ersetzt: Mineralfutter behält beim gleichmäßigen Kürzen seine Menge, Grassilage und Eiweißkraftfutter bekommen empfohlene Werte.')}</span></label>
        <label class="check"><input name="stockTracked" type="checkbox" ${feed.stockTracked === false ? '' : 'checked'}> ${tr('Lagerführung (Bestand aus Chargen)')}</label>
        <label class="check"><input name="homeGrown" type="checkbox" ${feed.homeGrown ? 'checked' : ''}> ${tr('Selbst erzeugt (zählt nicht in „IOFC Zukauf“)')}</label>
        <label class="input"><span class="label">${tr('Verbrauch ohne Futteraufnahme')}</span>
          <select name="consumptionInput">
            <option value="" ${(feed).consumption ? '' : 'selected'}>${tr('aus')}</option>
            <option value="bales" ${(feed).consumption?.input === 'bales' ? 'selected' : ''}>${tr('Ballen (neu geöffnet, Stand)')}</option>
            <option value="amount" ${(feed).consumption?.input === 'amount' ? 'selected' : ''}>${tr('Menge (Stand in kg, leer)')}</option>
          </select>
          <span class="muted small help-text">${tr('Für Heu, Einstreu, Lockfutter. Gewogene Fütterungen zählen zur Futteraufnahme und buchen vom offenen Ballen ab; den übrigen Verbrauch rechnet die App aus den eingegebenen Ständen.')}</span></label>
        <label class="input if-consumption"><span class="label">${tr('Startschätzung (optional)')}</span>
          <span class="with-unit"><input name="consumptionPerDay" type="text" inputmode="decimal" value="${inputNumber(/** @type {any} */ (feed).consumption?.perDayFmKg)}" placeholder="–" style="max-width:100px"> ${tr('kg FM je Tag')}</span></label>
        ${moreFields(`
        <label class="input"><span class="label">${tr('Reichweite zusammen mit')}</span>
          <input name="rangeGroup" type="text" list="range-groups" value="${esc(/** @type {any} */ (feed).rangeGroup ?? '')}" placeholder="${tr('z. B. Ballen 4./5. Schnitt')}" autocomplete="off">
          <datalist id="range-groups">${(info.rangeGroups ?? []).map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
          <span class="muted small help-text">${tr('Futtermittel mit demselben Namen hier werden im Lager als eine Reichweite gezeigt, weil sie sich gegenseitig ersetzen. Bestand und Verbrauch werden addiert.')}</span></label>
        <label class="input"><span class="label">${tr('An TS-Messung erinnern')}</span>
          <span class="with-unit">${tr('alle')} <input name="dmIntervalDays" type="text" inputmode="numeric" value="${(feed).dmIntervalDays ?? ''}" placeholder="–" style="max-width:80px"> ${tr('Tage')}</span></label>
        `, { key: 'feed', open: !!(/** @type {any} */ (feed).rangeGroup || /** @type {any} */ (feed).dmIntervalDays) })}
      </form>
      ${info.isNew ? '' : `<p class="muted small help-text">${tr('Ein neuer TS-Gehalt gilt für künftige Fütterungen. Gespeicherte Fütterungen behalten den Wert, mit dem sie gerechnet wurden.')}</p>`}
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-feed', cancel: tr('Abbrechen') })}
      ${info.nutrientRow ?? ''}
      ${info.dmHistory ?? ''}
      ${info.isNew ? '' : feed.archived
        ? archiveButton('archive-feed', true)
        : info.usedIn.length
          ? `<p class="muted small">${tr('Wird in {list} verwendet und kann deshalb nicht archiviert werden.', { list: info.usedIn.map(esc).join(', ') })}</p>`
          : info.stockBlock || archiveButton('archive-feed', false)}
    </section>`;
}

// ---------- Gruppen ----------

/** @param {MasterData} master @param {Record<string, string>} rationNames aktuelle Ration je Gruppe */
export function renderGroupList(master, rationNames) {
  const groups = activeEntities(master.feedGroup);
  const row = (g) => `<button class="list-row" data-action="edit-group" data-id="${esc(g.id)}">
      <span>${esc(g.name)}<br><span class="muted small">${rationNames[g.id] ? esc(rationNames[g.id]) : tr('keine gültige Ration')}</span></span>
      <span class="num">${tr('{count} Tiere', { count: g.animalCount })}</span></button>`;
  return `
    <section class="card">
      <h2>${tr('Gruppen')}</h2>
      ${newButton('new-group', tr('Neue Gruppe'))}
      <div class="list">${groups.length ? groups.map(row).join('') : `<p class="muted">${tr('Noch keine Gruppen.')}</p>`}</div>
    </section>`;
}

/** Trockensteher nach der Zeit vor der Kalbung */
export const DRY_NAMES = { get single() { return tr('ja, eine Ration für die ganze Zeit'); }, get early() { return tr('ja, früh (bis 3 Wochen vor der Kalbung)'); }, get close() { return tr('ja, Vorbereitung (letzte 3 Wochen)'); } };

/**
 * @param {{id?:string, name?:string, animalCount?:number, lactating?:boolean, dryPhase?:string, bodyMassKg?:number, milkFatPercent?:number, milkProteinPercent?:number, archived?:boolean}} group Entwurf
 * @param {{isNew:boolean, problems:string[], station:boolean, pasture:boolean}} info `station`, `pasture`: Kraftfutterstation und Weidegang dieser Gruppe
 */
export function renderGroupForm(group, info) {
  return `
    <section class="card">
      <h2>${info.isNew ? tr('Neue Gruppe') : esc(group.name ?? '')}</h2>
      ${problemList(info.problems)}
      <form id="md-form" class="form" onsubmit="return false">
        <label class="input"><span class="label">${tr('Name')}</span>
          <input name="name" type="text" value="${esc(group.name ?? '')}" autocomplete="off" required></label>
        <label class="input"><span class="label">${tr('Tierzahl')}</span>
          <input name="animalCount" type="text" inputmode="numeric" value="${group.animalCount ?? ''}"></label>
        <label class="check"><input name="lactating" type="checkbox" ${group.lactating ? 'checked' : ''}> ${tr('Laktierend (Milch, IOFC)')}</label>
        <label class="input if-not-lactating"><span class="label">${tr('Trockensteher')}</span>
          <select name="dryPhase">${Object.entries({ '': tr('nein'), ...DRY_NAMES }).map(([key, text]) => `<option value="${key}" ${key === (group.dryPhase ?? '') ? 'selected' : ''}>${text}</option>`).join('')}</select></label>
        <label class="check"><input name="station" type="checkbox" ${info.station ? 'checked' : ''}> ${tr('Kraftfutter an einer Station (auch Melkroboter)')}</label>
        <label class="check"><input name="pasture" type="checkbox" ${info.pasture ? 'checked' : ''}> ${tr('Weidegang in der Weidezeit')}</label>
        <label class="input"><span class="label">${tr('Gewicht je Tier (optional)')}</span>
          <span class="with-unit"><input name="bodyMassKg" type="text" inputmode="decimal" value="${inputNumber(group.bodyMassKg)}" placeholder="z. B. 650"> kg</span></label>
        <div class="two if-lactating">
          <label class="input"><span class="label">${tr('Fett in der Milch')}</span><span class="with-unit"><input name="milkFatPercent" type="text" inputmode="decimal" value="${inputNumber(group.milkFatPercent, 2)}" placeholder="z. B. 4,2"> %</span></label>
          <label class="input"><span class="label">${tr('Eiweiß in der Milch')}</span><span class="with-unit"><input name="milkProteinPercent" type="text" inputmode="decimal" value="${inputNumber(group.milkProteinPercent, 2)}" placeholder="z. B. 3,5"> %</span></label>
        </div>
      </form>
      <p class="muted small help-text">${tr('Die Tierzahl wird beim Start vorgeschlagen und lässt sich dort anpassen. Ob die Gruppe eine Mischration oder Ballen frei bekommt, legt ihre Ration fest (Stammdaten → Rationen). Für Trockensteher gelten in der Ration eigene Richtwerte. Bei Station oder Weidegang hilft die App beim Anlegen einer neuen Ration: Die Zeile für das Kraftfutter ist vorbereitet, und sie fragt nach der Weide. Vorhandene Rationen ändern sich nicht. Mit Gewicht, Fett und Eiweiß rechnet die App bei der Ration, für wie viel Milch das Futter reicht. Ohne Angabe nimmt sie 700 kg, 4,0 % Fett und 3,4 % Eiweiß an. Werte, die unter „Milch eintragen“ stehen oder aus der Roboter-Tabelle kommen, gehen vor.')}</p>
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-group', cancel: tr('Abbrechen') })}
      ${info.isNew ? '' : archiveButton('archive-group', group.archived)}
    </section>`;
}

// ---------- Kategorien ----------

/**
 * Auswahl einer Kategorie: je Hauptkategorie gruppiert, ältere ohne Hauptkategorie am Ende. Eine gewählte archivierte bleibt sichtbar.
 * @param {Record<string, any>} categories @param {string|undefined} selected @param {string} [exceptId] diese Kategorie nicht anbieten
 */
export function categoryOptions(categories, selected, exceptId) {
  const rows = sortedCategories(categories).filter((r) => r.category.id !== exceptId);
  const option = (/** @type {string} */ id, /** @type {string} */ label) => `<option value="${esc(id)}" ${id === selected ? 'selected' : ''}>${esc(label)}</option>`;
  const mains = rows.filter((r) => r.category.id === r.mainId).map(({ category }) => {
    const subs = rows.filter((r) => r.mainId === category.id && r.category.id !== category.id).map((r) => option(r.category.id, ownCategoryPath(r.category.id, categories)));
    return subs.length ? `<optgroup label="${esc(category.name)}">${option(category.id, category.name)}${subs.join('')}</optgroup>` : option(category.id, category.name);
  }).join('');
  const open = rows.filter((r) => !r.mainId).map((r) => option(r.category.id, r.path));
  const archived = selected && categories[selected]?.archived ? option(selected, tr('{name} (archiviert)', { name: categories[selected].name })) : '';
  return mains + (open.length ? `<optgroup label="Noch ohne Hauptkategorie">${open.join('')}</optgroup>` : '') + archived;
}

/** Bisherige Kategorien ohne Hauptkategorie mit Vorschlag @param {ReturnType<typeof import('../core/index.js').categorySuggestions>} suggestions @param {MasterData} master */
function renderCategoryAssign(suggestions, master) {
  if (!suggestions.length) return '';
  const target = (/** @type {typeof suggestions[number]} */ s) => (s.action === 'assign' ? `→ ${master.feedCategory[mainCategoryId(s.feedType ?? '')]?.name}` : s.action === 'drop' ? tr('entfällt, kommt ins Archiv') : tr('bitte antippen und selbst zuordnen'));
  return `<section class="card">
      <h2>${tr('Kategorien zuordnen')}</h2>
      <p>${tr('Die Hauptkategorien sind jetzt fest. Deine bisherigen Kategorien brauchen noch einen Platz darunter. Bis dahin gelten sie weiter.')}</p>
      <div class="list">${suggestions.map((s) => `<button class="list-row" data-action="edit-category" data-id="${esc(s.category.id)}">
        <span>${esc(s.category.name)}<br><span class="muted small">${esc(target(s))}</span></span><span class="num">›</span></button>`).join('')}</div>
      ${suggestions.some((s) => s.action !== 'none') ? `<button class="primary big" data-action="assign-categories">${tr('Vorschläge übernehmen')}</button>` : ''}
    </section>`;
}

/** @param {MasterData} master @param {ReturnType<typeof import('../core/index.js').categorySuggestions>} [suggestions] */
export function renderCategoryList(master, suggestions = []) {
  const within = (cid, id) => { for (let c = cid, i = 0; c && i < 10; c = master.feedCategory[c]?.parentId, i++) if (c === id) return true; return false; };
  // Mit allen Unterkategorien
  const count = (id) => tr('{name} Futtermittel', { name: activeEntities(master.feed).filter((f) => within(f.categoryId, id)).length });
  const row = ({ category: c, depth }) => (isMainCategory(c.id)
    ? `<div class="list-row"><span><strong>${esc(c.name)}</strong><br><span class="muted small">${count(c.id)}</span></span>
        <button class="secondary" data-action="new-category" data-parent="${esc(c.id)}" aria-label="${tr('Neue Unterkategorie in {name}', { name: esc(c.name) })}">＋</button></div>`
    : `<button class="list-row" data-action="edit-category" data-id="${esc(c.id)}" style="padding-left:${depth * 18}px">
        <span>└ ${esc(c.name)}</span><span class="num muted small">${count(c.id)}</span></button>`);
  return `${renderCategoryAssign(suggestions, master)}
    <section class="card">
      <h2>${tr('Kategorien')}</h2>
      ${newButton('new-category', tr('Neue Unterkategorie'))}
      <div class="list">${sortedCategories(master.feedCategory).filter((r) => r.mainId).map(row).join('')}</div>
      <p class="muted small help-text">${tr('Die Hauptkategorien sind fest. Darunter fasst du Futtermittel zusammen, z. B. Grassilage, Grünfutter › Ballensilage. In einer Ration kann dann eine Kategorie-Position stehen: ein TM-Ziel, das frei aus mehreren Futtermitteln geladen wird.')}</p>
    </section>`;
}

/** @param {any} draft @param {{isNew:boolean, problems:string[], master: MasterData}} info */
export function renderCategoryForm(draft, info) {
  return `
    <section class="card">
      <h2>${info.isNew ? tr('Neue Unterkategorie') : esc(draft.name ?? '')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        <label class="input"><span class="label">${tr('Name')}</span><input data-bind="name" type="text" value="${esc(draft.name ?? '')}" placeholder="${tr('z. B. Ballensilage')}"></label>
        <label class="input"><span class="label">${tr('Gehört zu')}</span>
          <select data-bind="parentId"><option value="">${tr('Hauptkategorie wählen …')}</option>${categoryOptions(info.master.feedCategory, draft.parentId, draft.id)}</select></label>
      </div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-category', cancel: tr('Abbrechen') })}
      ${info.isNew ? '' : archiveButton('archive-category', draft.archived)}
    </section>`;
}

const ENTITY_LABEL = { get feed() { return tr('Futtermittel'); }, get feedCategory() { return tr('Kategorie'); }, get feedGroup() { return tr('Gruppe'); }, get ration() { return tr('Ration'); }, get storage() { return tr('Lagerort'); } };

/** Archiv: alles Archivierte mit Wiederherstellen @param {MasterData} master */
export function renderArchive(master) {
  const items = archivedEntities(master);
  const groupNames = (/** @type {any} */ r) => [r.groupId, ...(r.coGroups ?? []).map((/** @type {any} */ c) => c.groupId)].map((g) => master.feedGroup[g]?.name).filter(Boolean).join(', ');
  const rows = items.map((x) => {
    const label = ENTITY_LABEL[/** @type {keyof typeof ENTITY_LABEL} */ (x.entity)];
    if (x.reason === 'groupArchived') {
      return `<div class="list-row"><span>${esc(x.name)}<br><span class="muted small">${label} · ${tr('Gruppe {name} ist archiviert', { name: esc(groupNames(master.ration[x.id])) })}</span></span>
        <button class="secondary" data-action="archive-entity" data-entity="ration" data-id="${esc(x.id)}">${tr('Archivieren')}</button></div>`;
    }
    return `<div class="list-row"><span>${esc(x.name)}<br><span class="muted small">${label}</span></span>
      <button class="secondary" data-action="restore-entity" data-entity="${esc(x.entity)}" data-id="${esc(x.id)}">${tr('Wiederherstellen')}</button></div>`;
  }).join('');
  return `<section class="card">
    <h2>${tr('Archiv')}</h2>
    <div class="list">${rows || `<p class="muted">${tr('Nichts archiviert.')}</p>`}</div>
    <p class="muted small help-text">${tr('Archiviertes bleibt in alten Fütterungen und Auswertungen erhalten, erscheint aber nicht mehr zur Auswahl. Einzelne Änderungen lassen sich auch im Protokoll stornieren.')}</p>
  </section>`;
}
