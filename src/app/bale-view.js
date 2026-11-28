// Ballen direkt bei einer Gruppe verbuchen und Ballen nach einer Beladung zählen. Nur Darstellung.

import { esc } from './home.js';
import { formatKg } from './format.js';

const num = (/** @type {number|undefined} */ x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 10) / 10).replace('.', ',') : '');
const problemList = (/** @type {string[]} */ p) => (p.length ? `<div class="message"><strong>Bitte prüfen:</strong><br>${p.map(esc).join('<br>')}</div>` : '');

/**
 * @typedef {{batchId:string, name:string, storageName:string, remainingCount:number, kgPerBale:number, basis:'weighed'|'stored'}} BaleBatchInfo
 */

/** Zähler mit − und + @param {string} kind @param {string} batchId @param {number} value @param {string} label */
const counter = (kind, batchId, value, label) => `<span class="co-step"><button data-action="bale-dec" data-kind="${kind}" data-batch="${esc(batchId)}" aria-label="${esc(label)} weniger">−</button><output>${value}</output><button data-action="bale-inc" data-kind="${kind}" data-batch="${esc(batchId)}" aria-label="${esc(label)} mehr">+</button><span class="hint">${esc(label)}</span></span>`;

const weightText = (/** @type {BaleBatchInfo} */ b) => `≈ ${formatKg(b.kgPerBale)} je Ballen ${b.basis === 'weighed' ? '(gewogen)' : '(aus der Einlagerung)'}`;

/**
 * Ballen bei einer Gruppe verbuchen, ohne gewogene Mischration.
 * @param {{groupId:string, animalCount?:number, hours?:number, date:string, time:string, counts:Record<string, number>, discards:Record<string, number>}} draft
 * @param {{groups:{id:string, name:string}[], batches:BaleBatchInfo[], problems:string[]}} info
 */
export function renderBaleFeedingForm(draft, info) {
  if (!info.batches.length) {
    return `<section class="card"><h2>Ballen verbuchen</h2><p class="muted">Es gibt keine Charge mit Stückzahl. Lagere Ballen mit „Stückzahl“ ein, dann kannst du sie hier verbuchen.</p>
      <button class="primary" data-action="new-batch">Charge einlagern</button></section>`;
  }
  const total = info.batches.reduce((s, b) => s + (draft.counts[b.batchId] ?? 0) * b.kgPerBale, 0);
  const rows = info.batches.map((b) => `<div class="cogroup ${(draft.counts[b.batchId] ?? 0) || (draft.discards[b.batchId] ?? 0) ? 'on' : ''}">
      <strong>${esc(b.name)}</strong><br><span class="muted small">${esc(b.storageName)} · ${b.remainingCount} Ballen übrig · ${esc(weightText(b))}</span>
      <div class="co-steppers">${counter('fed', b.batchId, draft.counts[b.batchId] ?? 0, 'verfüttert')}${counter('disc', b.batchId, draft.discards[b.batchId] ?? 0, 'verworfen')}</div>
    </div>`).join('');
  return `<section class="card">
    <h2>Ballen verbuchen</h2>
    ${problemList(info.problems)}
    <div class="form">
      <div class="field"><span class="label">Gruppe</span><div class="segmented groups">${info.groups.map((g) => `<button data-action="bale-group" data-id="${esc(g.id)}" class="${g.id === draft.groupId ? 'on' : ''}">${esc(g.name)}</button>`).join('')}</div></div>
      <div class="two">
        <label class="input"><span class="label">Tierzahl</span><input data-bind="animalCount" data-type="number" type="text" inputmode="numeric" value="${num(draft.animalCount)}"></label>
        <label class="input"><span class="label">Reicht für (Stunden)</span><input data-bind="hours" data-type="number" type="text" inputmode="numeric" value="${num(draft.hours)}"></label>
      </div>
      <div class="two">
        <label class="input"><span class="label">Datum</span><input data-bind="date" type="date" value="${esc(draft.date)}"></label>
        <label class="input"><span class="label">Uhrzeit</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label>
      </div>
      <div class="field cogroups"><span class="label">Ballen</span>${rows}</div>
      <p class="muted">Zusammen ≈ <strong>${formatKg(total)}</strong> FM verfüttert.</p>
      <button class="primary big" data-action="bale-save">Ballen verbuchen</button>
    </div>
    <p class="muted small">Die Menge ist geschätzt: Anzahl × Ballengewicht der Charge. Sobald Ballen dieser Charge in einer gewogenen Beladung gezählt sind, nimmt die App deren Gewicht. „Reicht für“ ist die Zeit bis zur nächsten Fütterung dieser Gruppe und zählt für die Werte je Tier und Tag.</p>
  </section>`;
}

/**
 * Nach einer Beladung: wie viele ganze Ballen je Charge verfüttert und verworfen?
 * @param {{lines: {batchId:string, fmKg:number, fed:number, disc:number, discardedKg:number}[]}} draft
 * @param {{batches: Record<string, BaleBatchInfo>, problems:string[]}} info
 */
export function renderBaleCountForm(draft, info) {
  const rows = draft.lines.map((l) => {
    const b = info.batches[l.batchId];
    return `<div class="cogroup on">
      <strong>${esc(b?.name ?? '')}</strong><br><span class="muted small">${formatKg(l.fmKg)} gewogen · ${b ? `${b.remainingCount} Ballen übrig` : ''}</span>
      ${l.discardedKg > 0 ? `<p class="message small">In dieser Fütterung als Verwurf eingetragen: ${formatKg(l.discardedKg)}. Ganze verworfene Ballen hier mitzählen.</p>` : ''}
      <div class="co-steppers">${counter('fed', l.batchId, l.fed, 'ganze Ballen verfüttert')}${counter('disc', l.batchId, l.disc, 'verworfen')}</div>
      ${l.fed > 0 ? `<p class="muted small">≈ ${formatKg(l.fmKg / l.fed)} je Ballen</p>` : ''}
    </div>`;
  }).join('');
  return `<section class="card">
    <h2>Ballen gezählt?</h2>
    <p class="muted">Diese Beladung hatte Ballen. Wie viele ganze Ballen sind es gewesen? Daraus rechnet die App das Ballengewicht und die übrigen Ballen je Charge.</p>
    ${problemList(info.problems)}
    <div class="form">${rows}
      <button class="primary big" data-action="bale-count-save">Speichern</button>
      <button class="secondary big" data-action="back">Überspringen</button>
    </div>
  </section>`;
}
