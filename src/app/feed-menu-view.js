// Beladen: Knopf mit dem TS-Gehalt in der Kopfzeile und sein Menü (TS ändern, zurück auf den Ursprungswert, Charge).
// Startseite: Karte „TS geschätzt“. Nur Darstellung.

import { esc } from './home.js';
import { formatPercent, formatDate } from './format.js';
import { tr } from './i18n.js';

/** @typedef {ReturnType<typeof import('../core/index.js').dmEstimate>} DmEstimate */

/** Prozentzahl für ein Eingabefeld, z. B. „28,5“ @param {number} fraction */
export const percentInput = (fraction) => String(Math.round(fraction * 1000) / 10).replace('.', ',');

/** Beginn und Grund der Schätzung, z. B. „seit 20.12.26 (Regen)“ @param {NonNullable<DmEstimate>} e */
function estimateDetail(e) {
  const reason = e.reason === 'other' ? e.reasonText : { rain: tr('Regen'), sun: tr('Sonne') }[/** @type {'rain'|'sun'} */ (e.reason)];
  return [e.since ? tr('seit {date}', { date: formatDate(e.since) }) : '', reason ? `(${reason})` : ''].filter(Boolean).join(' ');
}

/** Wie oben mit „geschätzt“ davor @param {NonNullable<DmEstimate>} e */
export const estimateText = (e) => `${tr('geschätzt')} ${estimateDetail(e)}`.trim();

/** @param {{feedId:string, dmFraction:number, estimate:DmEstimate, editable:boolean, short?:boolean}} o short: ohne „TS“ davor (Einfachansicht) */
export function feedMenuButton(o) {
  const text = `${o.estimate ? '~' : ''}${formatPercent(o.dmFraction)}`;
  const label = o.short ? text : tr('TS {percent}', { percent: text });
  if (!o.editable) return `<span class="ts-btn static">${label}</span>`;
  return `<button class="ts-btn ${o.estimate ? 'estimated' : ''}" data-action="feed-menu" data-feed="${esc(o.feedId)}" aria-label="${o.estimate ? tr('TS-Gehalt {percent}, geschätzt, Menü öffnen', { percent: text }) : tr('TS-Gehalt {percent}, Menü öffnen', { percent: text })}">${label} ▾</button>`;
}

/**
 * @param {{name:string, input:string, problem?:string, estimate:DmEstimate, batchHtml:string}} o input: Eingabe in Prozent; batchHtml: fertiges HTML zur Charge
 */
export function renderFeedMenu(o) {
  return `<div class="dialog-scrim">
    <button class="scrim-close" data-action="feed-menu-close" aria-label="${tr('Menü schließen')}"></button>
    <div class="dialog feed-menu" role="dialog" aria-modal="true" aria-label="${esc(o.name)}">
      <h2>${esc(o.name)}</h2>
      ${o.problem ? `<div class="message">${esc(o.problem)}</div>` : ''}
      <span class="label">${tr('TS-Gehalt')}</span>
      <div class="dm-stepper">
        <button class="secondary big" data-action="feed-menu-step" data-value="-1">−1</button>
        <span class="with-unit"><input data-feed-dm type="text" inputmode="decimal" aria-label="${tr('TS-Gehalt in Prozent')}" value="${esc(o.input)}"> %</span>
        <button class="secondary big" data-action="feed-menu-step" data-value="1">+1</button>
      </div>
      ${o.estimate ? `<p class="muted small">${esc(estimateText(o.estimate))}</p>
      <button class="secondary big" data-action="feed-menu-reset">${tr('Zurück auf {percent}', { percent: formatPercent(o.estimate.base) })}</button>` : ''}
      ${o.batchHtml}
      <div class="form-actions"><button class="secondary big" data-action="feed-menu-close">${tr('Abbrechen')}</button><button class="primary big" data-action="feed-menu-save">${tr('Übernehmen')}</button></div>
    </div></div>`;
}

/** Karte auf der Startseite, nur solange ein TS geschätzt ist @param {{feedId:string, name:string, estimate:NonNullable<DmEstimate>}[]} rows */
export function renderEstimateCard(rows) {
  if (!rows.length) return '';
  return `<section class="card estimate-card">
    <h2>${tr('TS geschätzt')}</h2>
    ${rows.map((r) => `<div class="estimate-row">
      <button class="estimate-feed" data-action="new-dm" data-feed="${esc(r.feedId)}">${esc(r.name)}<br><span class="muted small">${formatPercent(r.estimate.current)} ${esc(estimateDetail(r.estimate))}</span></button>
      <button class="secondary" data-action="dm-reset" data-feed="${esc(r.feedId)}" aria-label="${tr('{name} zurück auf {percent}', { name: esc(r.name), percent: formatPercent(r.estimate.base) })}">↶ ${formatPercent(r.estimate.base)}</button></div>`).join('')}
  </section>`;
}
