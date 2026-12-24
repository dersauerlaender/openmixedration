// Eingabehilfe „Charge einlagern“: dieselben Felder wie in der Maske (stock-view.js), Abschnitt für Abschnitt.
// Nur Darstellung; Prüfen und Rechnen übernimmt der Kern, Ablauf in wizard-actions.js.

import { batchPrices } from '../core/index.js';
import { moreFields, reviewBlock, wizardFrame } from './form.js';
import { formatDate, formatEuroPerT, formatPercent, formatStock } from './format.js';
import { esc } from './home.js';
import { batchAmountFields, batchBaleFields, batchBaseFields, batchPriceFields, isBaleBatch } from './stock-view.js';

/** @typedef {'base'|'amount'|'price'|'review'} BatchStep */
/** @type {BatchStep[]} */
export const BATCH_STEPS = ['base', 'amount', 'price', 'review'];
const TITLES = { base: 'Was und wohin', amount: 'Menge', price: 'Preis und Notiz', review: 'Prüfen und einlagern' };

/** @param {any} d @param {import('./stock-view.js').BatchFormInfo & {mixesWith?:string[]}} info */
function review(d, info) {
  const { master } = info;
  const feed = master.feed[d.feedId];
  const line = (/** @type {string} */ t) => `<p>${esc(t)}</p>`;
  const pieces = Number.isFinite(d.count) ? `${d.count} Stück${Number.isFinite(d.kgPerBale) ? ` je ${formatStock(d.kgPerBale)}, ${d.balesWeighed ? 'gewogen' : 'geschätzt'}` : ''}` : '';
  const dm = Number.isFinite(d.dmPercent) ? `TS ${formatPercent(d.dmPercent / 100)}` : feed ? `TS ${formatPercent(feed.dmFraction)} vom Futtermittel` : '';
  const p = batchPrices({ pricePerT: d.pricePerT, pricePerTDm: d.pricePerTDm, dmFraction: Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : undefined }, feed);
  const price = p.basis ? `${[Number.isFinite(p.fm) ? `${formatEuroPerT(/** @type {number} */ (p.fm))} FM` : '', Number.isFinite(p.dm) ? `${formatEuroPerT(/** @type {number} */ (p.dm))} TM` : ''].filter(Boolean).join(' = ')}${d.priceProvisional ? ', vorläufig' : ''}` : 'Kein Preis. Er lässt sich später in der Charge nachtragen.';
  const mixes = info.mixesWith?.length ? `<p class="muted small">Dort liegt schon ${esc(info.mixesWith.join(', '))}. Danach fragt die App, wie entnommen wird.</p>` : '';
  return reviewBlock(TITLES.base, `<p><strong>${esc(feed?.name ?? '?')}</strong><br>${esc(master.storage[d.storageId]?.name ?? '?')} · ${esc(d.date ? formatDate(d.date) : '?')}</p>${mixes}`, 'wizard-edit', 'base')
    + reviewBlock(TITLES.amount, `<p><strong>${esc(Number.isFinite(d.fmKg) ? formatStock(d.fmKg) : '?')} FM</strong>${pieces ? `<br>${esc(pieces)}` : ''}${dm ? `<br>${esc(dm)}` : ''}</p>`, 'wizard-edit', 'amount')
    + reviewBlock(TITLES.price, line(price) + (d.note?.trim() ? line(`Notiz: ${d.note.trim()}`) : ''), 'wizard-edit', 'price');
}

/**
 * @param {any} draft
 * @param {import('./stock-view.js').BatchFormInfo & {step:BatchStep, fromReview?:boolean, mixesWith?:string[]}} info `mixesWith`: andere Futtermittel mit Bestand im Lager, nach deren Entnahme gefragt wird
 */
export function renderBatchWizard(draft, info) {
  const { step, master } = info;
  const body = {
    base: () => `<div class="form">${batchBaseFields(draft, master)}</div>`,
    // Stückzahl nur bei Ballen im Hauptteil, sonst zugeklappt
    amount: () => `<div class="form">${batchAmountFields(draft, master)}
        ${isBaleBatch(draft, master) ? '' : moreFields(batchBaleFields(draft), { title: 'In Stück eingelagert (z. B. Ballen, Big Bags)', key: 'batch-pieces', open: Number.isFinite(draft.count) || Number.isFinite(draft.kgPerBale) })}</div>`,
    price: () => `<p class="muted small">Alles hier ist freiwillig. Mit Preis rechnet die App die Futterkosten.</p><div class="form">${batchPriceFields(draft, info)}</div>`,
    review: () => review(draft, info),
  }[step];
  return wizardFrame({ no: BATCH_STEPS.indexOf(step) + 1, count: BATCH_STEPS.length, title: TITLES[step], body: body(), problems: info.problems, fromReview: info.fromReview,
    asForm: 'wizard-as-form', next: 'wizard-next', save: { ok: 'Einlagern', action: 'save-batch' } });
}
