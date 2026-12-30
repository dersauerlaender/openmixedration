// Eingabehilfe „Charge einlagern“: dieselben Felder wie in der Maske (stock-view.js), Abschnitt für Abschnitt.
// Nur Darstellung; Prüfen und Rechnen übernimmt der Kern, Ablauf in wizard-actions.js.

import { tr } from './i18n.js';
import { batchPrices } from '../core/index.js';
import { moreFields, reviewBlock, wizardFrame } from './form.js';
import { formatDate, formatEuroPerT, formatPercent, formatStock } from './format.js';
import { esc } from './home.js';
import { batchAmountFields, batchBaleFields, batchBaseFields, batchPriceFields, isBaleBatch } from './stock-view.js';

/** @typedef {'base'|'amount'|'price'|'review'} BatchStep */
/** @type {BatchStep[]} */
export const BATCH_STEPS = ['base', 'amount', 'price', 'review'];
const titles = () => ({ base: tr('Was und wohin'), amount: tr('Menge'), price: tr('Preis und Notiz'), review: tr('Prüfen und einlagern') });

/** @param {any} d @param {import('./stock-view.js').BatchFormInfo & {mixesWith?:string[]}} info */
function review(d, info) {
  const { master } = info;
  const feed = master.feed[d.feedId];
  const line = (/** @type {string} */ t) => `<p>${esc(t)}</p>`;
  const pieces = Number.isFinite(d.count) ? Number.isFinite(d.kgPerBale) ? `${tr('{count} Stück je {amount}', { count: d.count, amount: formatStock(d.kgPerBale) })}, ${d.balesWeighed ? tr('gewogen') : tr('geschätzt')}` : tr('{count} Stück', { count: d.count }) : '';
  const dm = Number.isFinite(d.dmPercent) ? tr('TS {percent}', { percent: formatPercent(d.dmPercent / 100) }) : feed ? tr('TS {percent} vom Futtermittel', { percent: formatPercent(feed.dmFraction) }) : '';
  const p = batchPrices({ pricePerT: d.pricePerT, pricePerTDm: d.pricePerTDm, dmFraction: Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : undefined }, feed);
  const price = p.basis ? `${[Number.isFinite(p.fm) ? tr('{amount} FM', { amount: formatEuroPerT(/** @type {number} */ (p.fm)) }) : '', Number.isFinite(p.dm) ? tr('{amount} TM', { amount: formatEuroPerT(/** @type {number} */ (p.dm)) }) : ''].filter(Boolean).join(' = ')}${d.priceProvisional ? `, ${tr('vorläufig')}` : ''}` : tr('Kein Preis. Er lässt sich später in der Charge nachtragen.');
  const mixes = info.mixesWith?.length ? `<p class="muted small">${tr('Dort liegt schon {list}. Danach fragt die App, wie entnommen wird.', { list: esc(info.mixesWith.join(', ')) })}</p>` : '';
  return reviewBlock(titles().base, `<p><strong>${esc(feed?.name ?? '?')}</strong><br>${esc(master.storage[d.storageId]?.name ?? '?')} · ${esc(d.date ? formatDate(d.date) : '?')}</p>${mixes}`, 'wizard-edit', 'base')
    + reviewBlock(titles().amount, `<p><strong>${tr('{amount} FM', { amount: esc(Number.isFinite(d.fmKg) ? formatStock(d.fmKg) : '?') })}</strong>${pieces ? `<br>${esc(pieces)}` : ''}${dm ? `<br>${esc(dm)}` : ''}</p>`, 'wizard-edit', 'amount')
    + reviewBlock(titles().price, line(price) + (d.note?.trim() ? line(tr('Notiz: {value}', { value: d.note.trim() })) : ''), 'wizard-edit', 'price');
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
        ${isBaleBatch(draft, master) ? '' : moreFields(batchBaleFields(draft), { title: tr('In Stück eingelagert (z. B. Ballen, Big Bags)'), key: 'batch-pieces', open: Number.isFinite(draft.count) || Number.isFinite(draft.kgPerBale) })}</div>`,
    price: () => `<p class="muted small">${tr('Alles hier ist freiwillig. Mit Preis rechnet die App die Futterkosten.')}</p><div class="form">${batchPriceFields(draft, info)}</div>`,
    review: () => review(draft, info),
  }[step];
  return wizardFrame({ no: BATCH_STEPS.indexOf(step) + 1, count: BATCH_STEPS.length, title: titles()[step], body: body(), problems: info.problems, fromReview: info.fromReview,
    asForm: 'wizard-as-form', next: 'wizard-next', save: { ok: tr('Einlagern'), action: 'save-batch' } });
}
