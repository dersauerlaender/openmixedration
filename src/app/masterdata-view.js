// Stammdaten-Ansichten: Futtermittel und Futtergruppen. Nur Darstellung; Prüfen und Speichern im Kern bzw. in main.js.

import { archivedEntities, activeEntities, categoryPath, isMainCategory, mainCategoryId, ownCategoryPath, sortedCategories } from '../core/index.js';
import { esc } from './home.js';
import { formatPercent } from './format.js';
import { actionBar, moreFields, pageActions } from './form.js';

const newButton = (/** @type {string} */ action, /** @type {string} */ label) => `<button class="secondary big" data-action="${action}">＋ ${label}</button>`;
/** Archivieren wie bei Charge und Ration unter „Weitere Aktionen“ (rot, mit Rückfrage); Wiederherstellen sichtbar */
export const archiveButton = (/** @type {string} */ action, /** @type {boolean|undefined} */ archived) => archived
  ? pageActions({ main: [{ label: 'Wiederherstellen', action, data: { value: 0 } }] })
  : pageActions({ main: [], more: [{ label: 'Archivieren', action, data: { value: 1 }, danger: true }] });

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** Zahl für ein Eingabefeld (deutsches Komma) @param {number|undefined} x @param {number} [digits] */
const inputNumber = (x, digits = 1) => (x === undefined || !Number.isFinite(x) ? '' : String(Math.round(x * 10 ** digits) / 10 ** digits).replace('.', ','));

/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message">${problems.map(esc).join('<br>')}</div>` : '');

/** Übersicht im Bereich Stammdaten @param {MasterData} master @param {number} withNutrients Futtermittel mit Nährstoffen */
export function renderMasterMenu(master, withNutrients) {
  const row = (view, label, n, hint) => `<button class="list-row" data-action="open-view" data-view="${view}">
      <span>${label}<br><span class="muted small">${hint}</span></span><span class="num">${n} ›</span></button>`;
  return `
    <section class="card">
      <div class="list">
        ${row('feeds', 'Futtermittel', activeEntities(master.feed).length, 'Name, TS-Gehalt, Kategorie, Lagerführung')}
        ${row('nutrients', 'Nährstoffe', withNutrients, 'Energie, Eiweiß und mehr je Futtermittel')}
        ${row('categories', 'Kategorien', activeEntities(master.feedCategory).filter((c) => !isMainCategory(c.id)).length, 'Feste Hauptkategorien, eigene Unterkategorien')}
        ${row('groups', 'Gruppen', activeEntities(master.feedGroup).length, 'Futtergruppen mit Tierzahl')}
        ${row('rations', 'Rationen', activeEntities(master.ration).length, 'Positionen und Beladereihenfolge je Gruppe')}
        ${row('storages', 'Lagerorte', activeEntities(master.storage).length, 'Silos, Ballenlager, Behälter')}
        ${row('archive', 'Archiv', archivedEntities(master).length, 'Archiviertes ansehen und wiederherstellen')}
      </div>
    </section>`;
}

/** Leerer Start: noch keine Gruppe oder Ration. Sind schon Futtermittel da, führt er zum nächsten Schritt. @param {MasterData} master */
export function renderEmptyStart(master) {
  const feeds = activeEntities(master.feed).length;
  if (feeds) {
    return `
    <section class="card">
      <h2>Einrichtung</h2>
      <p>${feeds === 1 ? '1 Futtermittel ist' : `${feeds} Futtermittel sind`} angelegt. Als Nächstes brauchst du eine Gruppe mit Tierzahl, danach ihre Ration.</p>
      <div class="form">
        <button class="primary big" data-action="open-view" data-view="groups">Weiter: Gruppe anlegen</button>
        <button class="secondary big" data-action="open-view" data-view="feeds">Weitere Futtermittel</button>
      </div>
    </section>`;
  }
  return `
    <section class="card">
      <h2>Willkommen</h2>
      <p>Auf diesem Gerät sind noch keine Stammdaten. Lies eine Sicherung oder den Stand eines anderen Geräts ein,
        oder lege Futtermittel, Gruppen und eine Ration an. Zum Ausprobieren gibt es den Demo-Modus mit eigenen
        Beispieldaten, getrennt von deinen echten Daten.</p>
      <div class="form">
        <button class="primary big" data-action="backup-load">Sicherung oder Stand einlesen</button>
        <button class="secondary big" data-action="open-view" data-view="feeds">Futtermittel anlegen</button>
        <button class="secondary big" data-action="data-mode" data-value="demo">Demo ansehen</button>
      </div>
    </section>`;
}

// ---------- Futtermittel ----------

/** @param {MasterData} master @param {boolean} showArchived */
export function renderFeedList(master, showArchived) {
  const all = activeEntities(master.feed, { includeArchived: true });
  const active = all.filter((f) => !f.archived);
  const archived = all.filter((f) => f.archived);
  const row = (f) => `<button class="list-row" data-action="edit-feed" data-id="${esc(f.id)}">
      <span>${esc(f.name)}${f.stockTracked === false ? ' <span class="muted small">ohne Lager</span>' : ''}${f.categoryId && master.feedCategory[f.categoryId] ? `<br><span class="muted small">${esc(categoryPath(f.categoryId, master.feedCategory))}</span>` : ''}</span>
      <span class="num">TS ${formatPercent(f.dmFraction)}</span></button>`;
  return `
    <section class="card">
      <h2>Futtermittel</h2>
      ${newButton('new-feed', 'Neues Futtermittel')}
      <div class="list">${active.length ? active.map(row).join('') : '<p class="muted">Noch keine Futtermittel.</p>'}</div>
      ${archived.length
        ? showArchived
          ? `<h3>Archiviert</h3><div class="list archived">${archived.map(row).join('')}</div>`
          : `<button class="link" data-action="show-archived">${archived.length} archivierte anzeigen</button>`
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
      <h2>${info.isNew ? 'Neues Futtermittel' : esc(feed.name ?? '')}</h2>
      ${problemList(info.problems)}
      <form id="md-form" class="form" onsubmit="return false">
        <label class="input"><span class="label">Name</span>
          <input name="name" type="text" value="${esc(feed.name ?? '')}" autocomplete="off" required></label>
        <label class="input"><span class="label">TS-Gehalt</span>
          <span class="with-unit"><input name="dmPercent" type="text" inputmode="decimal" value="${inputNumber(feed.dmFraction === undefined ? undefined : feed.dmFraction * 100)}" placeholder="z. B. 32,5"> %</span></label>
        <label class="input"><span class="label">Kategorie (optional)</span>
          <select name="categoryId"><option value="">keine</option>${categoryOptions(info.categories ?? {}, feed.categoryId)}</select>
          <span class="muted small help-text">Die Hauptkategorien sind fest, Unterkategorien legst du unter Stammdaten → Kategorien an. Die Hauptkategorie bestimmt auch, wie die Weide dieses Futter in der Ration ersetzt: Mineralfutter behält beim gleichmäßigen Kürzen seine Menge, Grassilage und Eiweißkraftfutter bekommen empfohlene Werte.</span></label>
        <label class="check"><input name="stockTracked" type="checkbox" ${feed.stockTracked === false ? '' : 'checked'}> Lagerführung (Bestand aus Chargen)</label>
        <label class="check"><input name="homeGrown" type="checkbox" ${feed.homeGrown ? 'checked' : ''}> Selbst erzeugt (zählt nicht in „IOFC Zukauf“)</label>
        <label class="input"><span class="label">Verbrauch ohne Futteraufnahme</span>
          <select name="consumptionInput">
            <option value="" ${/** @type {any} */ (feed).consumption ? '' : 'selected'}>aus</option>
            <option value="bales" ${/** @type {any} */ (feed).consumption?.input === 'bales' ? 'selected' : ''}>Ballen (neu geöffnet, Stand)</option>
            <option value="amount" ${/** @type {any} */ (feed).consumption?.input === 'amount' ? 'selected' : ''}>Menge (Stand in kg, leer)</option>
          </select>
          <span class="muted small help-text">Für Heu, Einstreu, Lockfutter. Gewogene Fütterungen zählen zur Futteraufnahme und buchen vom offenen Ballen ab; den übrigen Verbrauch rechnet die App aus den eingegebenen Ständen.</span></label>
        <label class="input if-consumption"><span class="label">Startschätzung (optional)</span>
          <span class="with-unit"><input name="consumptionPerDay" type="text" inputmode="decimal" value="${inputNumber(/** @type {any} */ (feed).consumption?.perDayFmKg)}" placeholder="–" style="max-width:100px"> kg FM je Tag</span></label>
        ${moreFields(`
        <label class="input"><span class="label">Reichweite zusammen mit</span>
          <input name="rangeGroup" type="text" list="range-groups" value="${esc(/** @type {any} */ (feed).rangeGroup ?? '')}" placeholder="z. B. Ballen 4./5. Schnitt" autocomplete="off">
          <datalist id="range-groups">${(info.rangeGroups ?? []).map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
          <span class="muted small help-text">Futtermittel mit demselben Namen hier werden im Lager als eine Reichweite gezeigt, weil sie sich gegenseitig ersetzen. Bestand und Verbrauch werden addiert.</span></label>
        <label class="input"><span class="label">An TS-Messung erinnern</span>
          <span class="with-unit">alle <input name="dmIntervalDays" type="text" inputmode="numeric" value="${/** @type {any} */ (feed).dmIntervalDays ?? ''}" placeholder="–" style="max-width:80px"> Tage</span></label>
        `, { key: 'feed', open: !!(/** @type {any} */ (feed).rangeGroup || /** @type {any} */ (feed).dmIntervalDays) })}
      </form>
      ${info.isNew ? '' : '<p class="muted small help-text">Ein neuer TS-Gehalt gilt für künftige Fütterungen. Gespeicherte Fütterungen behalten den Wert, mit dem sie gerechnet wurden.</p>'}
      ${actionBar({ ok: 'Speichern', okAction: 'save-feed', cancel: 'Abbrechen' })}
      ${info.nutrientRow ?? ''}
      ${info.dmHistory ?? ''}
      ${info.isNew ? '' : feed.archived
        ? archiveButton('archive-feed', true)
        : info.usedIn.length
          ? `<p class="muted small">Wird in ${info.usedIn.map(esc).join(', ')} verwendet und kann deshalb nicht archiviert werden.</p>`
          : info.stockBlock || archiveButton('archive-feed', false)}
    </section>`;
}

// ---------- Gruppen ----------

/** @param {MasterData} master @param {Record<string, string>} rationNames aktuelle Ration je Gruppe */
export function renderGroupList(master, rationNames) {
  const groups = activeEntities(master.feedGroup);
  const row = (g) => `<button class="list-row" data-action="edit-group" data-id="${esc(g.id)}">
      <span>${esc(g.name)}<br><span class="muted small">${rationNames[g.id] ? esc(rationNames[g.id]) : 'keine gültige Ration'}</span></span>
      <span class="num">${g.animalCount} Tiere</span></button>`;
  return `
    <section class="card">
      <h2>Gruppen</h2>
      ${newButton('new-group', 'Neue Gruppe')}
      <div class="list">${groups.length ? groups.map(row).join('') : '<p class="muted">Noch keine Gruppen.</p>'}</div>
    </section>`;
}

/** Trockensteher nach der Zeit vor der Kalbung */
export const DRY_NAMES = { single: 'ja, eine Ration für die ganze Zeit', early: 'ja, früh (bis 3 Wochen vor der Kalbung)', close: 'ja, Vorbereitung (letzte 3 Wochen)' };

/**
 * @param {{id?:string, name?:string, animalCount?:number, lactating?:boolean, dryPhase?:string, bodyMassKg?:number, milkFatPercent?:number, milkProteinPercent?:number, archived?:boolean}} group Entwurf
 * @param {{isNew:boolean, problems:string[]}} info
 */
export function renderGroupForm(group, info) {
  return `
    <section class="card">
      <h2>${info.isNew ? 'Neue Gruppe' : esc(group.name ?? '')}</h2>
      ${problemList(info.problems)}
      <form id="md-form" class="form" onsubmit="return false">
        <label class="input"><span class="label">Name</span>
          <input name="name" type="text" value="${esc(group.name ?? '')}" autocomplete="off" required></label>
        <label class="input"><span class="label">Tierzahl</span>
          <input name="animalCount" type="text" inputmode="numeric" value="${group.animalCount ?? ''}"></label>
        <label class="check"><input name="lactating" type="checkbox" ${group.lactating ? 'checked' : ''}> Laktierend (Milch, IOFC)</label>
        <label class="input if-not-lactating"><span class="label">Trockensteher</span>
          <select name="dryPhase">${Object.entries({ '': 'nein', ...DRY_NAMES }).map(([key, text]) => `<option value="${key}" ${key === (group.dryPhase ?? '') ? 'selected' : ''}>${text}</option>`).join('')}</select></label>
        <label class="input"><span class="label">Gewicht je Tier (optional)</span>
          <span class="with-unit"><input name="bodyMassKg" type="text" inputmode="decimal" value="${inputNumber(group.bodyMassKg)}" placeholder="z. B. 650"> kg</span></label>
        <div class="two if-lactating">
          <label class="input"><span class="label">Fett in der Milch</span><span class="with-unit"><input name="milkFatPercent" type="text" inputmode="decimal" value="${inputNumber(group.milkFatPercent, 2)}" placeholder="z. B. 4,2"> %</span></label>
          <label class="input"><span class="label">Eiweiß in der Milch</span><span class="with-unit"><input name="milkProteinPercent" type="text" inputmode="decimal" value="${inputNumber(group.milkProteinPercent, 2)}" placeholder="z. B. 3,5"> %</span></label>
        </div>
      </form>
      <p class="muted small help-text">Die Tierzahl wird beim Start vorgeschlagen und lässt sich dort anpassen. Ob die Gruppe eine Mischration oder Ballen frei bekommt, legt ihre Ration fest (Stammdaten → Rationen). Für Trockensteher gelten in der Ration eigene Richtwerte. Mit Gewicht, Fett und Eiweiß rechnet die App bei der Ration, für wie viel Milch das Futter reicht. Ohne Angabe nimmt sie 700 kg, 4,0 % Fett und 3,4 % Eiweiß an. Werte, die unter „Milch eintragen“ stehen oder aus der Roboter-Tabelle kommen, gehen vor.</p>
      ${actionBar({ ok: 'Speichern', okAction: 'save-group', cancel: 'Abbrechen' })}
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
  const archived = selected && categories[selected]?.archived ? option(selected, `${categories[selected].name} (archiviert)`) : '';
  return mains + (open.length ? `<optgroup label="Noch ohne Hauptkategorie">${open.join('')}</optgroup>` : '') + archived;
}

/** Bisherige Kategorien ohne Hauptkategorie mit Vorschlag @param {ReturnType<typeof import('../core/index.js').categorySuggestions>} suggestions @param {MasterData} master */
function renderCategoryAssign(suggestions, master) {
  if (!suggestions.length) return '';
  const target = (/** @type {typeof suggestions[number]} */ s) => (s.action === 'assign' ? `→ ${master.feedCategory[mainCategoryId(s.feedType ?? '')]?.name}` : s.action === 'drop' ? 'entfällt, kommt ins Archiv' : 'bitte antippen und selbst zuordnen');
  return `<section class="card">
      <h2>Kategorien zuordnen</h2>
      <p>Die Hauptkategorien sind jetzt fest. Deine bisherigen Kategorien brauchen noch einen Platz darunter. Bis dahin gelten sie weiter.</p>
      <div class="list">${suggestions.map((s) => `<button class="list-row" data-action="edit-category" data-id="${esc(s.category.id)}">
        <span>${esc(s.category.name)}<br><span class="muted small">${esc(target(s))}</span></span><span class="num">›</span></button>`).join('')}</div>
      ${suggestions.some((s) => s.action !== 'none') ? '<button class="primary big" data-action="assign-categories">Vorschläge übernehmen</button>' : ''}
    </section>`;
}

/** @param {MasterData} master @param {ReturnType<typeof import('../core/index.js').categorySuggestions>} [suggestions] */
export function renderCategoryList(master, suggestions = []) {
  const within = (cid, id) => { for (let c = cid, i = 0; c && i < 10; c = master.feedCategory[c]?.parentId, i++) if (c === id) return true; return false; };
  // Mit allen Unterkategorien
  const count = (id) => `${activeEntities(master.feed).filter((f) => within(f.categoryId, id)).length} Futtermittel`;
  const row = ({ category: c, depth }) => (isMainCategory(c.id)
    ? `<div class="list-row"><span><strong>${esc(c.name)}</strong><br><span class="muted small">${count(c.id)}</span></span>
        <button class="secondary" data-action="new-category" data-parent="${esc(c.id)}" aria-label="Neue Unterkategorie in ${esc(c.name)}">＋</button></div>`
    : `<button class="list-row" data-action="edit-category" data-id="${esc(c.id)}" style="padding-left:${depth * 18}px">
        <span>└ ${esc(c.name)}</span><span class="num muted small">${count(c.id)}</span></button>`);
  return `${renderCategoryAssign(suggestions, master)}
    <section class="card">
      <h2>Kategorien</h2>
      ${newButton('new-category', 'Neue Unterkategorie')}
      <div class="list">${sortedCategories(master.feedCategory).filter((r) => r.mainId).map(row).join('')}</div>
      <p class="muted small help-text">Die Hauptkategorien sind fest. Darunter fasst du Futtermittel zusammen, z. B. Grassilage, Grünfutter › Ballensilage. In einer Ration kann dann eine Kategorie-Position stehen: ein TM-Ziel, das frei aus mehreren Futtermitteln geladen wird.</p>
    </section>`;
}

/** @param {any} draft @param {{isNew:boolean, problems:string[], master: MasterData}} info */
export function renderCategoryForm(draft, info) {
  return `
    <section class="card">
      <h2>${info.isNew ? 'Neue Unterkategorie' : esc(draft.name ?? '')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        <label class="input"><span class="label">Name</span><input data-bind="name" type="text" value="${esc(draft.name ?? '')}" placeholder="z. B. Ballensilage"></label>
        <label class="input"><span class="label">Gehört zu</span>
          <select data-bind="parentId"><option value="">Hauptkategorie wählen …</option>${categoryOptions(info.master.feedCategory, draft.parentId, draft.id)}</select></label>
      </div>
      ${actionBar({ ok: 'Speichern', okAction: 'save-category', cancel: 'Abbrechen' })}
      ${info.isNew ? '' : archiveButton('archive-category', draft.archived)}
    </section>`;
}

const ENTITY_LABEL = { feed: 'Futtermittel', feedCategory: 'Kategorie', feedGroup: 'Gruppe', ration: 'Ration', storage: 'Lagerort' };

/** Archiv: alles Archivierte mit Wiederherstellen @param {MasterData} master */
export function renderArchive(master) {
  const items = archivedEntities(master);
  const groupNames = (/** @type {any} */ r) => [r.groupId, ...(r.coGroups ?? []).map((/** @type {any} */ c) => c.groupId)].map((g) => master.feedGroup[g]?.name).filter(Boolean).join(', ');
  const rows = items.map((x) => {
    const label = ENTITY_LABEL[/** @type {keyof typeof ENTITY_LABEL} */ (x.entity)];
    if (x.reason === 'groupArchived') {
      return `<div class="list-row"><span>${esc(x.name)}<br><span class="muted small">${label} · Gruppe ${esc(groupNames(master.ration[x.id]))} ist archiviert</span></span>
        <button class="secondary" data-action="archive-entity" data-entity="ration" data-id="${esc(x.id)}">Archivieren</button></div>`;
    }
    return `<div class="list-row"><span>${esc(x.name)}<br><span class="muted small">${label}</span></span>
      <button class="secondary" data-action="restore-entity" data-entity="${esc(x.entity)}" data-id="${esc(x.id)}">Wiederherstellen</button></div>`;
  }).join('');
  return `<section class="card">
    <h2>Archiv</h2>
    <div class="list">${rows || '<p class="muted">Nichts archiviert.</p>'}</div>
    <p class="muted small help-text">Archiviertes bleibt in alten Fütterungen und Auswertungen erhalten, erscheint aber nicht mehr zur Auswahl. Einzelne Änderungen lassen sich auch im Protokoll stornieren.</p>
  </section>`;
}
