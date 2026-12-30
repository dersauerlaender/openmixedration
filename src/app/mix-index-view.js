// Mischindex anzeigen: vor dem Laden der mögliche, danach der erreichte. Nur Darstellung; gerechnet wird im Kern (mixindex.js).

import { formatPercent } from './format.js';
import { esc } from './home.js';
import { tr } from './i18n.js';

/** Eine Nachkommastelle, abgerundet: 100 steht nur da, wenn es genau passt @param {number} x */
export const formatIndex = (x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(Math.floor(x * 10 + 1e-6) / 10);

/**
 * @param {(import('../core/mixindex.js').MixIndex & {possible?:number})|null} m @param {(itemId:string) => string} nameOf
 */
export function renderMixIndex(m, nameOf) {
  if (!m) return '';
  const possible = m.possible === undefined ? '' : tr('höchstens möglich {value}', { value: formatIndex(m.possible) });
  const reason = m.index < 99.95 ? tr('am knappsten {low} ({lowPercent}), am reichlichsten {high} ({highPercent})', {
    low: esc(nameOf(m.low.itemId)), lowPercent: formatPercent(m.low.deviation, true), high: esc(nameOf(m.high.itemId)), highPercent: formatPercent(m.high.deviation, true) }) : '';
  return `<div class="totals"><div class="totals-row"><span class="label">${tr('Mischindex')}</span><span class="num">${formatIndex(m.index)}</span><strong></strong>
    <span class="sub">${[possible, reason].filter(Boolean).join(' · ')}</span></div></div>`;
}

/**
 * Vor dem Laden: was die Rundung der Waage höchstens zulässt
 * @param {import('../core/mixindex.js').MixIndex|null} m @param {number} scaleStepKg @param {(itemId:string) => string} nameOf
 */
export function renderPossibleMixIndex(m, scaleStepKg, nameOf) {
  if (!m) return '';
  // Das Futtermittel, dessen Ziel durch das Runden am weitesten vom Plan liegt
  const worst = Math.abs(m.low.deviation) > Math.abs(m.high.deviation) ? m.low : m.high;
  return `<p class="muted small">${tr('Mischindex höchstens {value} (Waage in {step}-kg-Stufen)', { value: formatIndex(m.index), step: scaleStepKg })}${m.index < 99 ? `. ${tr('Am stärksten gerundet: {name} ({percent})', { name: esc(nameOf(worst.itemId)), percent: formatPercent(worst.deviation, true) })}` : ''}</p>`;
}
