// Milch: Eintrag für einen Zeitraum und die letzten Einträge. Nur Darstellung; Verteilung und Prüfung im Kern.

import { actionBar } from './form.js';
import { esc } from './home.js';
import { formatKg, formatDate } from './format.js';
import { MILK_SOURCES } from '../core/index.js';

/** @typedef {import('../core/masterdata.js').MasterData} MasterData */

/** @param {string} month YYYY-MM */
export const monthLabel = (month) => new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));
/** @param {number} ct */
export const formatCt = (ct) => `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(ct)} ct/kg`;

const num = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 100) / 100).replace('.', ',') : '');
const problemList = (/** @type {string[]} */ problems) => (problems?.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${problems.map(esc).join('<br>')}</div>` : '');

/**
 * @param {any} draft {from, to, groupId, mode: 'total'|'perCow', amount, source}
 * @param {{groups: {id:string, name:string}[], entries: any[], prices: {month:string, ctPerKg:number, eventId:string}[], master: MasterData, problems: string[]}} info lactating groups, recent entries, Milchpreise
 */
export function renderMilk(draft, info) {
  const priceCard = `
    <section class="card">
      <h2>Milchpreis</h2>
      <div class="form">
        <div class="two">
          <label class="input"><span class="label">Monat</span><input data-bind="priceMonth" type="month" value="${esc(draft.priceMonth ?? '')}"></label>
          <label class="input"><span class="label">Preis</span><span class="with-unit"><input data-bind="priceCt" data-type="number" type="text" inputmode="decimal" value="${num(draft.priceCt)}"> ct/kg</span></label>
        </div>
      </div>
      <p class="muted small help-text">Gesamtpreis mit allen Zuschlägen, kommt etwa 14 Tage nach Monatsende und lässt sich rückwirkend eintragen. Ein neuer Eintrag für denselben Monat ersetzt den alten. Fehlt ein Monat, rechnet die App vorläufig mit dem letzten bekannten Preis.</p>
      ${actionBar({ ok: 'Preis eintragen', okAction: 'save-milk-price' })}
      ${info.prices.length ? `<div class="list">${info.prices.map((p) => `<div class="list-row"><span>${esc(monthLabel(p.month))}<br><span class="muted small">${esc(formatCt(p.ctPerKg))}</span></span>
        <button class="secondary" data-action="void-milk" data-id="${esc(p.eventId)}">Stornieren</button></div>`).join('')}</div>` : ''}
    </section>`;
  if (!info.groups.length) {
    return `<section class="card"><h2>Milch</h2>
      <p class="muted">Noch keine laktierende Gruppe. Bitte unter Stammdaten → Gruppen bei den Milchkühen „Laktierend (Milch, IOFC)“ ankreuzen.</p></section>${priceCard}`;
  }
  const mode = draft.mode ?? 'total';
  const entry = (/** @type {any} */ e) => {
    const p = e.payload;
    const days = p.from === p.to ? formatDate(p.from) : `${formatDate(p.from)}–${formatDate(p.to)}`;
    const amount = p.totalKg !== undefined ? formatKg(p.totalKg) : `${formatKg(p.perCowKg)} je Kuh und Tag`;
    const who = p.groupId ? info.master.feedGroup[p.groupId]?.name ?? '' : 'alle laktierenden';
    return `<div class="list-row"><span>${esc(amount)}<br><span class="muted small">${esc(days)} · ${esc(who)} · ${esc(MILK_SOURCES.find((s) => s.key === p.source)?.label ?? '')}</span></span>
      <button class="secondary" data-action="void-milk" data-id="${esc(e.id)}">Stornieren</button></div>`;
  };
  return `
    <section class="card">
      <h2>Milch eintragen</h2>
      ${problemList(info.problems)}
      <div class="form">
        <div class="two">
          <label class="input"><span class="label">von</span><input data-bind="from" type="date" value="${esc(draft.from ?? '')}"></label>
          <label class="input"><span class="label">bis</span><input data-bind="to" type="date" value="${esc(draft.to ?? '')}"></label>
        </div>
        <label class="input"><span class="label">Gruppe</span>
          <select data-bind="groupId"><option value="">alle laktierenden</option>${info.groups.map((g) => `<option value="${esc(g.id)}" ${g.id === draft.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
        <div class="segmented">
          <button data-action="milk-mode" data-value="total" class="${mode === 'total' ? 'on' : ''}">Menge gesamt</button>
          <button data-action="milk-mode" data-value="perCow" class="${mode === 'perCow' ? 'on' : ''}">je Kuh und Tag</button></div>
        <label class="input"><span class="label">${mode === 'total' ? 'Milchmenge gesamt' : 'Milchmenge je Kuh und Tag'}</span>
          <span class="with-unit"><input data-bind="amount" data-type="number" type="text" inputmode="decimal" value="${num(draft.amount)}"> kg</span></label>
        <div class="segmented">${MILK_SOURCES.filter((s) => s.key !== 'robot').map((s) => `<button data-action="milk-source" data-value="${s.key}" class="${(draft.source ?? 'tanker') === s.key ? 'on' : ''}">${s.label}</button>`).join('')}</div>
      </div>
      <p class="muted small help-text">Milchwagen (bezahlte Milch) ist die bevorzugte Quelle. Mehrtägige Mengen werden gleichmäßig auf die Tage verteilt, „alle laktierenden“ nach Tierzahl auf die Gruppen. Trägt man zusätzlich eine einzelne Gruppe ein, ist ihre Menge in „alle laktierenden“ enthalten: sie wird abgezogen, der Rest verteilt sich auf die übrigen Gruppen. Ohne neuen Eintrag rechnet die App mit der letzten Menge je Tag weiter, markiert als vorläufig.</p>
      ${actionBar({ ok: 'Eintragen', okAction: 'save-milk', cancel: 'Abbrechen' })}
    </section>
    ${info.entries.length ? `<section class="card"><h2>Letzte Einträge</h2><div class="list">${info.entries.map(entry).join('')}</div></section>` : ''}
    ${priceCard}`;
}
