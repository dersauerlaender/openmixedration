// Stammdaten-Ansichten: Futtermittel und Futtergruppen. Nur Darstellung; Prüfen und Speichern im Kern bzw. in main.js.

import { activeEntities } from '../core/index.js';
import { esc } from './home.js';
import { formatPercent } from './format.js';

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** Zahl für ein Eingabefeld (deutsches Komma) @param {number|undefined} x @param {number} [digits] */
const inputNumber = (x, digits = 1) => (x === undefined || !Number.isFinite(x) ? '' : String(Math.round(x * 10 ** digits) / 10 ** digits).replace('.', ','));

/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message">${problems.map(esc).join('<br>')}</div>` : '');

/** @param {MasterData} master */
export function renderMasterDataCard(master) {
  const feeds = activeEntities(master.feed).length;
  const groups = activeEntities(master.feedGroup).length;
  const rations = activeEntities(master.ration).length;
  return `
    <section class="card">
      <h2>Stammdaten</h2>
      <div class="row">
        <button class="secondary" data-action="open-view" data-view="feeds">Futtermittel · ${feeds}</button>
        <button class="secondary" data-action="open-view" data-view="groups">Gruppen · ${groups}</button>
        <button class="secondary" data-action="open-view" data-view="rations">Rationen · ${rations}</button>
      </div>
    </section>`;
}

/** Leerer Start: noch keine Gruppe oder Ration */
export function renderEmptyStart() {
  return `
    <section class="card">
      <h2>Willkommen</h2>
      <p>Auf diesem Gerät sind noch keine Stammdaten. Lege Futtermittel und Gruppen an, lies eine Sicherung ein oder
        übernimm zum Ausprobieren die Beispieldaten (Laktierende mit vier Futtermitteln).</p>
      <div class="row">
        <button class="primary" data-action="seed-demo">Beispieldaten übernehmen</button>
        <button class="secondary" data-action="open-view" data-view="feeds">Futtermittel anlegen</button>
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
      <span>${esc(f.name)}${f.stockTracked === false ? ' <span class="muted small">ohne Lager</span>' : ''}</span>
      <span class="num">TS ${formatPercent(f.dmFraction)}</span></button>`;
  return `
    <section class="card">
      <button class="link back" data-action="close-view">← Zurück</button>
      <h2>Futtermittel</h2>
      <div class="list">${active.length ? active.map(row).join('') : '<p class="muted">Noch keine Futtermittel.</p>'}</div>
      <button class="primary big" data-action="new-feed">Neues Futtermittel</button>
      ${archived.length
        ? showArchived
          ? `<h3>Archiviert</h3><div class="list archived">${archived.map(row).join('')}</div>`
          : `<button class="link" data-action="show-archived">${archived.length} archivierte anzeigen</button>`
        : ''}
    </section>`;
}

/**
 * @param {{id?:string, name?:string, dmFraction?:number, stockTracked?:boolean, archived?:boolean}} feed Entwurf
 * @param {{isNew:boolean, problems:string[], usedIn:string[]}} info
 */
export function renderFeedForm(feed, info) {
  return `
    <section class="card">
      <button class="link back" data-action="open-view" data-view="feeds">← Futtermittel</button>
      <h2>${info.isNew ? 'Neues Futtermittel' : esc(feed.name ?? '')}</h2>
      ${problemList(info.problems)}
      <form id="md-form" class="form" onsubmit="return false">
        <label class="input"><span class="label">Name</span>
          <input name="name" type="text" value="${esc(feed.name ?? '')}" autocomplete="off" required></label>
        <label class="input"><span class="label">TS-Gehalt</span>
          <span class="with-unit"><input name="dmPercent" type="text" inputmode="decimal" value="${inputNumber(feed.dmFraction === undefined ? undefined : feed.dmFraction * 100)}" placeholder="z. B. 32,5"> %</span></label>
        <label class="check"><input name="stockTracked" type="checkbox" ${feed.stockTracked === false ? '' : 'checked'}> Lagerführung (Bestand aus Chargen)</label>
      </form>
      ${info.isNew ? '' : '<p class="muted small">Ein neuer TS-Gehalt gilt für künftige Fütterungen. Gespeicherte Fütterungen behalten den Wert, mit dem sie gerechnet wurden.</p>'}
      <button class="primary big" data-action="save-feed">Speichern</button>
      ${info.isNew ? '' : feed.archived
        ? '<button class="secondary big" data-action="archive-feed" data-value="0">Wiederherstellen</button>'
        : info.usedIn.length
          ? `<p class="muted small">Wird in ${info.usedIn.map(esc).join(', ')} verwendet und kann deshalb nicht archiviert werden.</p>`
          : '<button class="secondary big" data-action="archive-feed" data-value="1">Archivieren</button>'}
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
      <button class="link back" data-action="close-view">← Zurück</button>
      <h2>Gruppen</h2>
      <div class="list">${groups.length ? groups.map(row).join('') : '<p class="muted">Noch keine Gruppen.</p>'}</div>
      <button class="primary big" data-action="new-group">Neue Gruppe</button>
    </section>`;
}

/**
 * @param {{id?:string, name?:string, animalCount?:number, archived?:boolean}} group Entwurf
 * @param {{isNew:boolean, problems:string[]}} info
 */
export function renderGroupForm(group, info) {
  return `
    <section class="card">
      <button class="link back" data-action="open-view" data-view="groups">← Gruppen</button>
      <h2>${info.isNew ? 'Neue Gruppe' : esc(group.name ?? '')}</h2>
      ${problemList(info.problems)}
      <form id="md-form" class="form" onsubmit="return false">
        <label class="input"><span class="label">Name</span>
          <input name="name" type="text" value="${esc(group.name ?? '')}" autocomplete="off" required></label>
        <label class="input"><span class="label">Tierzahl</span>
          <input name="animalCount" type="text" inputmode="numeric" value="${group.animalCount ?? ''}"></label>
      </form>
      <p class="muted small">Die Tierzahl wird beim Start einer Beladung vorgeschlagen und lässt sich dort anpassen.</p>
      <button class="primary big" data-action="save-group">Speichern</button>
      ${info.isNew ? '' : `<button class="secondary big" data-action="archive-group" data-value="${group.archived ? 0 : 1}">${group.archived ? 'Wiederherstellen' : 'Archivieren'}</button>`}
    </section>`;
}
