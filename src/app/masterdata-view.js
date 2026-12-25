// Stammdaten-Ansichten: Futtermittel und Futtergruppen. Nur Darstellung; Prüfen und Speichern im Kern bzw. in main.js.

import { archivedEntities, activeEntities, categoryPath } from '../core/index.js';
import { esc } from './home.js';
import { FEED_TYPE_LABELS } from './pasture-view.js';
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
        ${row('categories', 'Kategorien', activeEntities(master.feedCategory).length, 'z. B. Grundfutter › Grassilage')}
        ${row('groups', 'Gruppen', activeEntities(master.feedGroup).length, 'Futtergruppen mit Tierzahl')}
        ${row('rations', 'Rationen', activeEntities(master.ration).length, 'Positionen und Beladereihenfolge je Gruppe')}
        ${row('storages', 'Lagerorte', activeEntities(master.storage).length, 'Silos, Ballenlager, Behälter')}
        ${row('archive', 'Archiv', archivedEntities(master).length, 'Archiviertes ansehen und wiederherstellen')}
      </div>
    </section>`;
}

/** Leerer Start: noch keine Gruppe oder Ration */
export function renderEmptyStart() {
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
          <select name="categoryId"><option value="">keine</option>${activeEntities(info.categories ?? {})
            .map((c) => ({ c, path: categoryPath(c.id, info.categories ?? {}) })).sort((a, b) => a.path.localeCompare(b.path, 'de'))
            .map(({ c, path }) => `<option value="${esc(c.id)}" ${c.id === feed.categoryId ? 'selected' : ''}>${esc(path)}</option>`).join('')}</select></label>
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
        <label class="input"><span class="label">Futterart (für die Weide)</span>
          <select name="feedType"><option value="">keine Angabe</option>${Object.entries(FEED_TYPE_LABELS).map(([k, l]) => `<option value="${k}" ${k === /** @type {any} */ (feed).feedType ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          <span class="muted small help-text">Bestimmt, wie die Weide dieses Futter in der Ration ersetzt: Mineralfutter behält beim gleichmäßigen Kürzen seine Menge, Grassilage und Eiweißkraftfutter bekommen empfohlene Werte.</span></label>
        <label class="input"><span class="label">Reichweite zusammen mit</span>
          <input name="rangeGroup" type="text" list="range-groups" value="${esc(/** @type {any} */ (feed).rangeGroup ?? '')}" placeholder="z. B. Ballen 4./5. Schnitt" autocomplete="off">
          <datalist id="range-groups">${(info.rangeGroups ?? []).map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
          <span class="muted small help-text">Futtermittel mit demselben Namen hier werden im Lager als eine Reichweite gezeigt, weil sie sich gegenseitig ersetzen. Bestand und Verbrauch werden addiert.</span></label>
        <label class="input"><span class="label">An TS-Messung erinnern</span>
          <span class="with-unit">alle <input name="dmIntervalDays" type="text" inputmode="numeric" value="${/** @type {any} */ (feed).dmIntervalDays ?? ''}" placeholder="–" style="max-width:80px"> Tage</span></label>
        `, { key: 'feed', open: !!(/** @type {any} */ (feed).feedType || /** @type {any} */ (feed).rangeGroup || /** @type {any} */ (feed).dmIntervalDays) })}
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

/**
 * @param {{id?:string, name?:string, animalCount?:number, lactating?:boolean, bodyMassKg?:number, milkFatPercent?:number, milkProteinPercent?:number, archived?:boolean}} group Entwurf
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
        <label class="input"><span class="label">Gewicht je Tier (optional)</span>
          <span class="with-unit"><input name="bodyMassKg" type="text" inputmode="decimal" value="${inputNumber(group.bodyMassKg)}" placeholder="z. B. 650"> kg</span></label>
        <div class="two if-lactating">
          <label class="input"><span class="label">Fett in der Milch</span><span class="with-unit"><input name="milkFatPercent" type="text" inputmode="decimal" value="${inputNumber(group.milkFatPercent, 2)}" placeholder="z. B. 4,2"> %</span></label>
          <label class="input"><span class="label">Eiweiß in der Milch</span><span class="with-unit"><input name="milkProteinPercent" type="text" inputmode="decimal" value="${inputNumber(group.milkProteinPercent, 2)}" placeholder="z. B. 3,5"> %</span></label>
        </div>
      </form>
      <p class="muted small help-text">Die Tierzahl wird beim Start vorgeschlagen und lässt sich dort anpassen. Ob die Gruppe eine Mischration oder Ballen frei bekommt, legt ihre Ration fest (Stammdaten → Rationen). Mit Gewicht, Fett und Eiweiß rechnet die App bei der Ration, für wie viel Milch das Futter reicht. Ohne Angabe nimmt sie 700 kg, 4,0 % Fett und 3,4 % Eiweiß an.</p>
      ${actionBar({ ok: 'Speichern', okAction: 'save-group', cancel: 'Abbrechen' })}
      ${info.isNew ? '' : archiveButton('archive-group', group.archived)}
    </section>`;
}

// ---------- Kategorien ----------

/** @param {MasterData} master */
export function renderCategoryList(master) {
  const cats = activeEntities(master.feedCategory);
  const depth = (c) => { let d = 0; for (let p = c.parentId; p && master.feedCategory[p] && d < 10; p = master.feedCategory[p].parentId) d++; return d; };
  const within = (cid, id) => { for (let c = cid, i = 0; c && i < 10; c = master.feedCategory[c]?.parentId, i++) if (c === id) return true; return false; };
  const sorted = cats.map((c) => ({ c, path: categoryPath(c.id, master.feedCategory) })).sort((a, b) => a.path.localeCompare(b.path, 'de'));
  // Mit allen Unterkategorien: Grundfutter zählt auch Grassilage und Maissilage
  const count = (id) => activeEntities(master.feed).filter((f) => within(f.categoryId, id)).length;
  return `
    <section class="card">
      <h2>Kategorien</h2>
      ${newButton('new-category', 'Neue Kategorie')}
      <div class="list">${sorted.length ? sorted.map(({ c }) => `<button class="list-row" data-action="edit-category" data-id="${esc(c.id)}" style="padding-left:${depth(c) * 18}px">
        <span>${depth(c) ? '└ ' : ''}${esc(c.name)}</span><span class="num muted small">${count(c.id)} Futtermittel</span></button>`).join('') : '<p class="muted">Noch keine Kategorien.</p>'}</div>
      <p class="muted small help-text">Kategorien fassen Futtermittel zusammen, z. B. Grundfutter › Grassilage mit „3. Schnitt“ und „Ballensilage“. In einer Ration kann dann eine Kategorie-Position stehen: ein TM-Ziel, das frei aus mehreren Futtermitteln geladen wird.</p>
    </section>`;
}

/** @param {any} draft @param {{isNew:boolean, problems:string[], master: MasterData}} info */
export function renderCategoryForm(draft, info) {
  const others = activeEntities(info.master.feedCategory).filter((c) => c.id !== draft.id)
    .map((c) => ({ c, path: categoryPath(c.id, info.master.feedCategory) })).sort((a, b) => a.path.localeCompare(b.path, 'de'));
  return `
    <section class="card">
      <h2>${info.isNew ? 'Neue Kategorie' : esc(draft.name ?? '')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        <label class="input"><span class="label">Name</span><input data-bind="name" type="text" value="${esc(draft.name ?? '')}" placeholder="z. B. Grassilage"></label>
        <label class="input"><span class="label">Gehört zu (optional)</span>
          <select data-bind="parentId"><option value="">keine (oberste Ebene)</option>${others.map(({ c, path }) => `<option value="${esc(c.id)}" ${c.id === draft.parentId ? 'selected' : ''}>${esc(path)}</option>`).join('')}</select></label>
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
