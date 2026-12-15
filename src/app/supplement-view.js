// Zufütterung (Kraftfutterstation, von Hand) und Weide im Rations-Editor, Ist-Verbrauch eintragen.
// Nur Darstellung; Mengen rechnet der Kern.

import { actionBar } from './form.js';
import { activeEntities, rationGroupIds, plannedSupplementUse } from '../core/index.js';
import { esc } from './home.js';
import { formatKg, formatStock, formatDate } from './format.js';

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

export const MODE_LABELS = { station: 'Station', manual: 'von Hand' };
export const QUALITY_LABELS = { low: 'wenig', medium: 'mittel', high: 'viel' };

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '');
/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${problems.map(esc).join('<br>')}</div>` : '');
/** @param {Record<string,string>} labels @param {string} current */
const options = (labels, current) => Object.entries(labels).map(([k, l]) => `<option value="${k}" ${k === current ? 'selected' : ''}>${esc(l)}</option>`).join('');

/**
 * Abschnitt „Außerhalb des Mischwagens“ im Rations-Editor.
 * @param {any} draft @param {MasterData} master
 */
export function renderRationExtras(draft, master) {
  const groupIds = rationGroupIds(draft).filter((g) => master.feedGroup[g]);
  const groupSelect = (/** @type {string} */ bind, /** @type {string} */ current) => (groupIds.length > 1
    ? `<label class="input"><span class="label">Gruppe</span><select data-bind="${bind}" data-rerender>${groupIds.map((g) => `<option value="${esc(g)}" ${g === current ? 'selected' : ''}>${esc(master.feedGroup[g].name)}</option>`).join('')}</select></label>`
    : '');
  const feeds = activeEntities(master.feed).filter((f) => !(/** @type {any} */ (f).storageId) && !(/** @type {any} */ (f).restGroupId));
  const storages = activeEntities(master.storage).filter((s) => s.kind !== 'temporary');

  const supplements = (draft.supplements ?? []).map((/** @type {any} */ s, /** @type {number} */ i) => {
    const g = master.feedGroup[s.groupId];
    const perDay = g ? plannedSupplementUse({ ...draft, supplements: [s] }, master.feed, s.groupId, g.animalCount)[s.feedId] : undefined;
    return `<div class="extra-row">
      <div class="item-row">
        <select data-bind="supplements.${i}.feedId" data-rerender aria-label="Futtermittel">
          <option value="">Futtermittel wählen …</option>
          ${feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === s.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
        </select>
        <button class="icon" data-action="ration-remove-supplement" data-index="${i}" aria-label="Zufütterung entfernen">✕</button>
        <input data-bind="supplements.${i}.amount.value" data-type="number" type="text" inputmode="decimal" value="${num(s.amount?.value)}" placeholder="0" aria-label="Menge">
        <select data-bind="supplements.${i}.amount.basis" data-rerender aria-label="Bezug">
          <option value="fm" ${s.amount?.basis !== 'dm' ? 'selected' : ''}>kg FM je Tier und Tag</option>
          <option value="dm" ${s.amount?.basis === 'dm' ? 'selected' : ''}>kg TM je Tier und Tag</option>
        </select>
      </div>
      <div class="two">
        <label class="input"><span class="label">Art</span><select data-bind="supplements.${i}.mode" data-rerender>${options(MODE_LABELS, s.mode)}</select></label>
        ${s.mode === 'station' ? `<label class="input"><span class="label">Station</span><input data-bind="supplements.${i}.stationName" type="text" value="${esc(s.stationName ?? '')}" placeholder="Melkroboter"></label>` : groupSelect(`supplements.${i}.groupId`, s.groupId)}
      </div>
      <div class="two">
        ${s.mode === 'station' ? groupSelect(`supplements.${i}.groupId`, s.groupId) : ''}
        <label class="input"><span class="label">Abbuchen aus</span><select data-bind="supplements.${i}.storageId" data-rerender>
          <option value="">automatisch</option>
          ${storages.map((st) => `<option value="${esc(st.id)}" ${st.id === s.storageId ? 'selected' : ''}>${esc(st.name)}</option>`).join('')}
        </select></label>
      </div>
      ${perDay ? `<p class="muted small">≈ ${formatKg(perDay)} FM am Tag für ${g.animalCount} Tiere${groupIds.length > 1 ? ` (${esc(g.name)})` : ''}</p>` : ''}
    </div>`;
  }).join('');

  const usedPasture = new Set((draft.pasture ?? []).map((/** @type {any} */ p) => p.groupId));
  const pasture = (draft.pasture ?? []).map((/** @type {any} */ p, /** @type {number} */ i) => `<div class="extra-row">
      <div class="seq-head"><strong>${esc(master.feedGroup[p.groupId]?.name ?? 'Gruppe')}</strong>
        <button class="icon" data-action="ration-remove-pasture" data-index="${i}" aria-label="Weide entfernen">✕</button></div>
      <div class="two">
        <label class="input"><span class="label">Weidezeit h/Tag</span><input data-bind="pasture.${i}.hoursPerDay" data-type="number" type="text" inputmode="decimal" value="${num(p.hoursPerDay)}"></label>
        <label class="input"><span class="label">Aufwuchs</span><select data-bind="pasture.${i}.quality">${options(QUALITY_LABELS, p.quality)}</select></label>
      </div>
      <label class="input"><span class="label">Geschätzte Aufnahme in kg TM je Tier und Tag</span><input data-bind="pasture.${i}.dmKgPerAnimal" data-type="number" type="text" inputmode="decimal" value="${num(p.dmKgPerAnimal)}"></label>
    </div>`).join('');
  const freeGroups = groupIds.filter((g) => !usedPasture.has(g));

  const html = `
    <h3>Kraftfutterstation und Zufütterung</h3>
    <div class="items">${supplements || '<p class="muted small">Futter außerhalb des Mischwagens, z. B. Kraftfutter am Melkroboter oder von Hand für die Kälber.</p>'}</div>
    ${feeds.length ? '<div class="row"><button class="secondary" data-action="ration-add-supplement">+ Zufütterung</button></div>' : ''}
    <details class="small"><summary>Erklärung</summary><p class="muted small">Gerechnet wird mit der mittleren Menge je Tier und Tag und der jeweiligen Tierzahl, ab dem Speichern. Abgebucht wird täglich aus dem Lager. Trägst du im Lager den echten Verbrauch ein (z. B. aus der Robotersoftware), ersetzt er die Schätzung für diesen Zeitraum.</p></details>

    <h3>Weide</h3>
    <div class="items">${pasture || '<p class="muted small">Keine Weide.</p>'}</div>
    ${freeGroups.length ? `<div class="row">${freeGroups.map((g) => `<button class="secondary" data-action="ration-add-pasture" data-group="${esc(g)}">+ Weide${groupIds.length > 1 ? ` ${esc(master.feedGroup[g].name)}` : ''}</button>`).join('')}</div>` : ''}
    <details class="small"><summary>Erklärung</summary><p class="muted small">Die Aufnahme auf der Weide ist eine Schätzung. Sie erscheint in der Auswertung neben der Mischration und ändert die Mischung nicht. Wechselt die Weidezeit, einfach hier anpassen; das gilt ab dem Speichern.</p></details>`;
  // Ohne Zufütterung und Weide eingeklappt, damit das Formular kurz bleibt
  return supplements || pasture ? html : `<details class="extras"><summary>Zufütterung und Weide</summary>${html}</details>`;
}

/**
 * Ist-Verbrauch einer Zufütterung für einen Zeitraum.
 * @param {any} draft {feedId, from, to, fmKg, note}
 * @param {{master: MasterData, problems: string[], feedIds: string[], estimateFmKg?: number, last?: {from:string, to:string, fmKg:number}, today: string, fromStock?: {from:string, to:string, fmKg:number, bookStockFmKg:number}}} info
 */
export function renderSupplementReadingForm(draft, info) {
  const feeds = info.feedIds.map((id) => info.master.feed[id]).filter(Boolean);
  const day = (/** @type {string} */ d) => formatDate(`${d}T12:00:00Z`);
  return `
    <section class="card">
      <h2>Verbrauch eintragen</h2>
      ${problemList(info.problems)}
      <p class="muted small">Zum Beispiel die Kraftfuttermenge aus der Robotersoftware. Sie ersetzt für diesen Zeitraum die Schätzung aus der Ration.</p>
      <div class="form">
        <label class="input"><span class="label">Futtermittel</span>
          <select data-bind="feedId" data-rerender><option value="">wählen …</option>${feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
        ${info.last ? `<p class="muted small">Zuletzt eingetragen: ${formatStock(info.last.fmKg)} vom ${day(info.last.from)} bis ${day(info.last.to)}</p>` : ''}
        <div class="input"><span class="label">Eingabe</span>
          <div class="choice-list">
            <label class="choice ${draft.entry !== 'stock' ? 'on' : ''}"><input type="radio" name="entry" value="use" data-bind="entry" data-rerender ${draft.entry !== 'stock' ? 'checked' : ''}> <span><strong>Verbrauch</strong></span></label>
            <label class="choice ${draft.entry === 'stock' ? 'on' : ''}"><input type="radio" name="entry" value="stock" data-bind="entry" data-rerender ${draft.entry === 'stock' ? 'checked' : ''}> <span><strong>Bestand im Lager</strong><br><span class="small">Der Verbrauch wird aus dem Bestand laut App berechnet.</span></span></label>
          </div></div>
        ${draft.entry === 'stock'
    ? `<div class="two">
          <label class="input"><span class="label">Stand am</span><input data-bind="stockDate" data-rerender type="date" max="${esc(info.today)}" value="${esc(draft.stockDate || info.today)}"></label>
          <label class="input"><span class="label">Bestand</span><span class="with-unit"><input data-bind="stockFmKg" data-type="number" data-rerender type="text" inputmode="decimal" value="${num(draft.stockFmKg)}"> kg FM</span></label>
        </div>
        <p class="muted small">${(draft.stockDate || info.today) === info.today ? 'Gilt jetzt.' : 'Gilt am Ende des Tages.'}${info.fromStock ? ` Verbrauch seit ${day(info.fromStock.from)}${info.last ? ' (Tag nach dem letzten Eintrag)' : ''}.` : ''}</p>
        ${info.fromStock && Number.isFinite(info.fromStock.fmKg) ? `<p class="small">Laut App: ${formatStock(info.fromStock.bookStockFmKg)} · Verbrauch daraus: <strong>${formatStock(info.fromStock.fmKg)}</strong></p>` : ''}`
    : `<div class="two">
          <label class="input"><span class="label">von</span><input data-bind="from" data-rerender type="date" value="${esc(draft.from ?? '')}"></label>
          <label class="input"><span class="label">bis einschließlich</span><input data-bind="to" data-rerender type="date" value="${esc(draft.to ?? '')}"></label>
        </div>
        <label class="input"><span class="label">Verbraucht</span><span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}"> kg FM</span></label>
        ${info.estimateFmKg !== undefined ? `<p class="muted small">Geschätzt für diesen Zeitraum: ${formatStock(info.estimateFmKg)}</p>` : ''}`}
        <label class="input"><span class="label">Notiz</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="optional"></label>
      </div>
      ${actionBar({ ok: 'Speichern', okAction: 'save-supplement-reading', cancel: 'Abbrechen' })}
    </section>`;
}
