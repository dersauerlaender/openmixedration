// Zufütterung (Kraftfutterstation, von Hand) und Weide im Rations-Editor, Ist-Verbrauch eintragen.
// Nur Darstellung; Mengen rechnet der Kern.

import { tr, trMessage } from './i18n.js';
import { actionBar, isMoreOpen } from './form.js';
import { activeEntities, rationGroupIds, plannedSupplementUse } from '../core/index.js';
import { esc } from './home.js';
import { pastureRows, renderPastureEffect } from './pasture-view.js';
import { formatStock, formatDate } from './format.js';

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

export const modeLabels = () => ({ station: tr('Station'), manual: tr('von Hand') });

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '');
/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${problems.map((/** @type {string} */ x) => esc(trMessage(x))).join('<br>')}</div>` : '');
/** @param {Record<string,string>} labels @param {string} current */
const options = (labels, current) => Object.entries(labels).map(([k, l]) => `<option value="${k}" ${k === current ? 'selected' : ''}>${esc(l)}</option>`).join('');

/** Gesamtmenge einer Gruppe am Tag @param {number} fmKg @param {{name:string, animalCount:number}} group @param {boolean} named Gruppe nennen, wenn die Ration mehrere füttert */
export const dayTotalText = (fmKg, group, named) => `${tr('≈ {value}\u00a0kg FM am Tag für {count} Tiere', { value: new Intl.NumberFormat('de-DE', { maximumFractionDigits: fmKg >= 100 ? 0 : fmKg >= 1 ? 1 : 3 }).format(fmKg), count: group.animalCount })}${named ? ` (${group.name})` : ''}`;

/**
 * Abschnitt „Außerhalb des Mischwagens“ im Rations-Editor.
 * @param {any} draft @param {MasterData} master @param {(s:any, i:number, full:string) => string} [wrap] Kurzform einer Zufütterung am Handy
 */
export function renderRationExtras(draft, master, wrap) {
  const groupIds = rationGroupIds(draft).filter((g) => master.feedGroup[g]);
  const groupSelect = (/** @type {string} */ bind, /** @type {string} */ current) => (groupIds.length > 1
    ? `<label class="input"><span class="label">${tr('Gruppe')}</span><select data-bind="${bind}" data-rerender>${groupIds.map((g) => `<option value="${esc(g)}" ${g === current ? 'selected' : ''}>${esc(master.feedGroup[g].name)}</option>`).join('')}</select></label>`
    : '');
  const feeds = activeEntities(master.feed).filter((f) => !(/** @type {any} */ (f).storageId) && !(/** @type {any} */ (f).restGroupId));
  const storages = activeEntities(master.storage).filter((s) => s.kind !== 'temporary');

  const supplements = (draft.supplements ?? []).map((/** @type {any} */ s, /** @type {number} */ i) => {
    const g = master.feedGroup[s.groupId];
    const perDay = g ? plannedSupplementUse({ ...draft, supplements: [s] }, master.feed, s.groupId, g.animalCount)[s.feedId] : undefined;
    const full = `<div class="extra-row">
      <div class="item-row">
        <select data-bind="supplements.${i}.feedId" data-rerender aria-label="${tr('Futtermittel')}">
          <option value="">${tr('Futtermittel wählen …')}</option>
          ${feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === s.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
        </select>
        <button class="icon" data-action="ration-remove-supplement" data-index="${i}" aria-label="${tr('Zufütterung entfernen')}">✕</button>
        <input data-bind="supplements.${i}.amount.value" data-type="number" type="text" inputmode="decimal" value="${num(s.amount?.value)}" placeholder="0" aria-label="${tr('Menge')}">
        <select data-bind="supplements.${i}.amount.basis" data-rerender aria-label="${tr('Bezug')}">
          <option value="fm" ${s.amount?.basis !== 'dm' ? 'selected' : ''}>${tr('kg FM je Tier')}</option>
          <option value="dm" ${s.amount?.basis === 'dm' ? 'selected' : ''}>${tr('kg TM je Tier')}</option>
        </select>
      </div>
      <div class="two">
        <label class="input"><span class="label">${tr('Art')}</span><select data-bind="supplements.${i}.mode" data-rerender>${options(modeLabels(), s.mode)}</select></label>
        ${s.mode === 'station' ? `<label class="input"><span class="label">${tr('Station')}</span><input data-bind="supplements.${i}.stationName" type="text" value="${esc(s.stationName ?? '')}" placeholder="${tr('Melkroboter')}"></label>` : groupSelect(`supplements.${i}.groupId`, s.groupId)}
      </div>
      <div class="two">
        ${s.mode === 'station' ? groupSelect(`supplements.${i}.groupId`, s.groupId) : ''}
        <label class="input"><span class="label">${tr('Abbuchen aus')}</span><select data-bind="supplements.${i}.storageId" data-rerender>
          <option value="">${tr('automatisch')}</option>
          ${storages.map((st) => `<option value="${esc(st.id)}" ${st.id === s.storageId ? 'selected' : ''}>${esc(st.name)}</option>`).join('')}
        </select></label>
      </div>
      <p class="muted small"${s.id ? ` data-row-text="day:${esc(s.id)}"` : ''}>${perDay ? esc(dayTotalText(perDay, g, groupIds.length > 1)) : ''}</p>
    </div>`;
    return wrap ? wrap(s, i, full) : full;
  }).join('');

  const usedPasture = new Set((draft.pasture ?? []).map((/** @type {any} */ p) => p.groupId));
  const pasture = pastureRows(draft.pasture ?? [], master, true);
  const freeGroups = groupIds.filter((g) => !usedPasture.has(g));

  const html = `
    <h3>${tr('Kraftfutterstation und Zufütterung')}</h3>
    <div class="items">${supplements || `<p class="muted small">${tr('Futter außerhalb des Mischwagens, z. B. Kraftfutter am Melkroboter oder von Hand für die Kälber.')}</p>`}</div>
    ${feeds.length ? `<div class="row"><button class="secondary" data-action="ration-add-supplement">${tr('+ Zufütterung')}</button></div>` : ''}
    <p class="muted small help-text">${tr('Gerechnet wird mit der mittleren Menge je Tier und Tag und der jeweiligen Tierzahl, ab dem Speichern. Abgebucht wird täglich aus dem Lager. Trägst du im Lager den echten Verbrauch ein (z. B. aus der Robotersoftware), ersetzt er die Schätzung für diesen Zeitraum.')}</p>

    ${wrap ? '' : `<h3>${tr('Weide')}</h3>`}${wrap ? `<details class="extras more-fields" data-more="ration-pasture"${pasture || isMoreOpen('ration-pasture') ? ' open' : ''}><summary>${tr('Weide')}</summary>` : ''}
    <div class="items">${pasture || `<p class="muted small">${tr('Keine Weide.')}</p>`}${renderPastureEffect(draft, master)}</div>
    ${freeGroups.length ? `<div class="row">${freeGroups.map((g) => `<button class="secondary" data-action="ration-add-pasture" data-group="${esc(g)}">${groupIds.length > 1 ? `+ ${tr('Weide')} ${esc(master.feedGroup[g].name)}` : `+ ${tr('Weide')}`}</button>`).join('')}</div>` : ''}
    <p class="muted small help-text">${tr('Die Aufnahme auf der Weide ist eine Schätzung. Vorgeschlagen werden je Stunde 0,5 kg TM bei wenig, 1 kg bei mittlerem und 1,5 kg bei viel Aufwuchs, höchstens 16 kg am Tag. Ob und wie die Mischration kleiner wird, stellst du darunter ein. Wechselt die Weidezeit, geht das auch vor dem Beladen über „Weide ändern“; es gilt ab dem Speichern. Kraftfutter am Roboter ändert die App nicht.')}</p>${wrap ? '</details>' : ''}`;
  // Ohne Zufütterung und Weide eingeklappt, damit das Formular kurz bleibt
  return wrap || supplements || pasture ? html : `<details class="extras"><summary>${tr('Zufütterung und Weide')}</summary>${html}</details>`;
}

/**
 * Kraftfutter an der Station im Schritt „Futtermittel“ der Eingabehilfe: nur Futter und Menge; Name der Station und Lager stehen bei „Zusätzlich“.
 * @param {any} draft @param {MasterData} master
 */
export function renderStationFields(draft, master) {
  const feeds = activeEntities(master.feed).filter((f) => !(/** @type {any} */ (f).storageId) && !(/** @type {any} */ (f).restGroupId));
  const rows = (draft.supplements ?? []).map((/** @type {any} */ s, /** @type {number} */ i) => (s.mode !== 'station' || s.groupId !== draft.groupId ? '' : `<div class="item-row station-row">
        <select data-bind="supplements.${i}.feedId" data-rerender aria-label="${tr('Futtermittel an der Station')}">
          <option value="">${tr('Futtermittel wählen …')}</option>
          ${feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === s.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
        </select>
        <button class="icon" data-action="ration-remove-supplement" data-index="${i}" aria-label="${tr('Zufütterung entfernen')}">✕</button>
        <input data-bind="supplements.${i}.amount.value" data-type="number" type="text" inputmode="decimal" value="${num(s.amount?.value)}" placeholder="0" aria-label="${tr('Menge an der Station')}">
        <span class="unit">${s.amount?.basis === 'dm' ? tr('kg TM je Tier, im Mittel') : tr('kg FM je Tier, im Mittel')}</span></div>`)).join('');
  return `<h3>${tr('Kraftfutter an der Station')}</h3><p class="muted small">${tr('Kommt nicht in den Mischwagen.')}</p>
    <div class="items">${rows}</div><button class="secondary" data-action="ration-add-supplement">${tr('+ Kraftfutter an der Station')}</button>`;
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
      <h2>${tr('Verbrauch eintragen')}</h2>
      ${problemList(info.problems)}
      <p class="muted small help-text">${tr('Zum Beispiel die Kraftfuttermenge aus der Robotersoftware. Sie ersetzt für diesen Zeitraum die Schätzung aus der Ration.')}</p>
      <div class="form">
        <label class="input"><span class="label">${tr('Futtermittel')}</span>
          <select data-bind="feedId" data-rerender><option value="">${tr('wählen …')}</option>${feeds.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.feedId ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
        ${info.last ? `<p class="muted small">${tr('Zuletzt eingetragen: {amount} vom {from} bis {to}', { amount: formatStock(info.last.fmKg), from: day(info.last.from), to: day(info.last.to) })}</p>` : ''}
        <div class="input"><span class="label">${tr('Eingabe')}</span>
          <div class="choice-list">
            <label class="choice ${draft.entry !== 'stock' ? 'on' : ''}"><input type="radio" name="entry" value="use" data-bind="entry" data-rerender ${draft.entry !== 'stock' ? 'checked' : ''}> <span><strong>${tr('Verbrauch')}</strong></span></label>
            <label class="choice ${draft.entry === 'stock' ? 'on' : ''}"><input type="radio" name="entry" value="stock" data-bind="entry" data-rerender ${draft.entry === 'stock' ? 'checked' : ''}> <span><strong>${tr('Bestand im Lager')}</strong><br><span class="small">${tr('Der Verbrauch wird aus dem Bestand laut App berechnet.')}</span></span></label>
          </div></div>
        ${draft.entry === 'stock'
    ? `<div class="two">
          <label class="input"><span class="label">${tr('Stand am')}</span><input data-bind="stockDate" data-rerender type="date" max="${esc(info.today)}" value="${esc(draft.stockDate || info.today)}"></label>
          <label class="input"><span class="label">${tr('Bestand')}</span><span class="with-unit"><input data-bind="stockFmKg" data-type="number" data-rerender type="text" inputmode="decimal" value="${num(draft.stockFmKg)}"> ${tr('kg FM')}</span></label>
        </div>
        <p class="muted small">${(draft.stockDate || info.today) === info.today ? tr('Gilt jetzt.') : tr('Gilt am Ende des Tages.')}${info.fromStock ? ` ${info.last ? tr('Verbrauch seit {date} (Tag nach dem letzten Eintrag).', { date: day(info.fromStock.from) }) : tr('Verbrauch seit {date}.', { date: day(info.fromStock.from) })}` : ''}</p>
        ${info.fromStock && Number.isFinite(info.fromStock.fmKg) ? `<p class="small">${tr('Laut App: {amount}', { amount: formatStock(info.fromStock.bookStockFmKg) })} · ${tr('Verbrauch daraus:')} <strong>${formatStock(info.fromStock.fmKg)}</strong></p>` : ''}`
    : `<div class="two">
          <label class="input"><span class="label">${tr('von')}</span><input data-bind="from" data-rerender type="date" value="${esc(draft.from ?? '')}"></label>
          <label class="input"><span class="label">${tr('bis einschließlich')}</span><input data-bind="to" data-rerender type="date" value="${esc(draft.to ?? '')}"></label>
        </div>
        <label class="input"><span class="label">${tr('Verbraucht')}</span><span class="with-unit"><input data-bind="fmKg" data-type="number" type="text" inputmode="decimal" value="${num(draft.fmKg)}"> ${tr('kg FM')}</span></label>
        ${info.estimateFmKg !== undefined ? `<p class="muted small">${tr('Geschätzt für diesen Zeitraum: {amount}', { amount: formatStock(info.estimateFmKg) })}</p>` : ''}`}
        <label class="input"><span class="label">${tr('Notiz')}</span><input data-bind="note" type="text" value="${esc(draft.note ?? '')}" placeholder="${tr('optional')}"></label>
      </div>
      ${actionBar({ ok: tr('Speichern'), okAction: 'save-supplement-reading', cancel: tr('Abbrechen') })}
    </section>`;
}
