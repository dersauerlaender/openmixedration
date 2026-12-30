// Fütterung nachtragen oder korrigieren: Ist-Menge je Ladeschritt. Nur Darstellung; Soll und Prüfung im Kern.

import { actionBar } from './form.js';
import { renderPastureNote } from './pasture-view.js';
import { renderTransition } from './transition-view.js';
import { activeEntities } from '../core/index.js';
import { esc } from './home.js';
import { tr, trMessage } from './i18n.js';
import { formatKg, formatKgRange, formatTarget, devBadge, fmDevBadge } from './format.js';

/** @param {number|undefined} x */
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '');
/** „Schritt 2: …“ nennt den Schritt vorn, der Rest ist eine feste Meldung @param {string} text */
const problemText = (text) => {
  const m = /^Schritt (\d+): Die Menge darf nicht negativ sein\.$/.exec(text);
  return m ? `${tr('Schritt {no}', { no: m[1] })}: ${tr('Die Menge darf nicht negativ sein.')}` : trMessage(text);
};
/** @param {string[]} problems */
const problemList = (problems) => (problems?.length ? `<div class="message"><strong>${tr('Bitte prüfen:')}</strong><br>${problems.map((x) => esc(problemText(x))).join('<br>')}</div>` : '');

/** Soll eines Schritts als Text @param {any} t Eintrag aus stepTargets */
export function stepTargetText(t) {
  if (!t) return '';
  if (t.type === 'category') return tr('Soll {kg}', { kg: tr('{kg} TM', { kg: formatTarget(t.dmKg, 5) }) });
  if (t.type === 'range') return tr('Soll {kg}', { kg: formatKgRange(t.minFmKg, t.maxFmKg) });
  if (t.type === 'remainder') return tr('Rest {kg}', { kg: formatTarget(t.fmKg ?? 0, 5) });
  return tr('Soll {kg}', { kg: formatTarget(t.fmKg ?? 0, 5) });
}

/**
 * @param {any} draft {groupId, date, time, animalCount, refusalPercent, hours, amounts, reason, correctionOf}
 * @param {{master: import('../core/masterdata.js').MasterData, ration?: import('../core/types.js').Ration,
 *   feeds: Record<string, import('../core/types.js').Feed>, problems: string[], stepTargets: Record<string, any>, summary: string}} info
 */
export function renderManualForm(draft, info) {
  const correction = !!draft.correctionOf;
  const groups = activeEntities(info.master.feedGroup);
  const r = info.ration;
  const label = (itemId) => {
    const item = r?.items.find((i) => i.id === itemId);
    if (!item) return '?';
    return item.kind === 'feed' ? info.feeds[item.feedId]?.name ?? '?' : tr('{name} (Kategorie)', { name: info.feeds[/** @type {any} */ (item).feeds?.[0]?.feedId]?.name ?? '?' });
  };
  const steps = r ? r.sequence.steps.map((s, i) => {
    if (s.kind !== 'load') return '';
    const item = /** @type {any} */ (r.items.find((x) => x.id === s.itemId));
    if (item?.kind === 'category') {
      return `<div class="manual-step category">
        <span class="seq-no">${i + 1}</span>
        <span class="manual-name">${tr('{name} (frei)', { name: esc(info.master.feedCategory[item.categoryId]?.name ?? tr('Kategorie')) })}<br><span class="muted small" id="t-${esc(s.id)}">${esc(stepTargetText(info.stepTargets[s.id]))}</span></span>
        <span></span>
        ${item.feeds.map((f) => `<span></span><span class="manual-name small">${esc(info.feeds[f.feedId]?.name ?? '?')}</span>
          <span class="with-unit"><input data-bind="amounts.${esc(s.id)}.${esc(f.feedId)}" data-type="number" type="text" inputmode="decimal" value="${num(draft.amounts[s.id]?.[f.feedId])}" placeholder="0" aria-label="${tr('Ist kg FM')} ${esc(info.feeds[f.feedId]?.name ?? '')}"> kg</span>`).join('')}
      </div>`;
    }
    return `
      <div class="manual-step">
        <span class="seq-no">${i + 1}</span>
        <span class="manual-name">${esc(label(s.itemId))}<br><span class="muted small" id="t-${esc(s.id)}">${esc(stepTargetText(info.stepTargets[s.id]))}</span></span>
        <span class="with-unit"><input data-bind="amounts.${esc(s.id)}" data-type="number" type="text" inputmode="decimal" value="${num(draft.amounts[s.id])}" placeholder="0" aria-label="${tr('Ist kg FM')}"> kg</span>
      </div>`;
  }).join('') : '';
  return `
    <section class="card">
      <h2>${correction ? tr('Fütterung korrigieren') : tr('Fütterung nachtragen')}</h2>
      ${problemList(info.problems)}
      <div class="form">
        ${correction ? `<label class="input"><span class="label">${tr('Grund der Korrektur')}</span><input data-bind="reason" type="text" value="${esc(draft.reason ?? '')}" placeholder="${tr('z. B. Pressschnitzel falsch eingetippt')}"></label>` : `<label class="input"><span class="label">${tr('Gruppe')}</span>
          <select data-bind="groupId" data-rerender>${groups.map((g) => `<option value="${esc(g.id)}" ${g.id === draft.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>`}
        <div class="two">
          <label class="input"><span class="label">${tr('Datum')}</span><input data-bind="date" data-rerender type="date" value="${esc(draft.date)}"></label>
          <label class="input"><span class="label">${tr('Uhrzeit')}</span><input data-bind="time" type="time" value="${esc(draft.time)}"></label>
        </div>
        <div class="three">
          <label class="input"><span class="label">${tr('Tierzahl')}</span><input data-bind="animalCount" data-type="number" type="text" inputmode="numeric" value="${num(draft.animalCount)}"></label>
          <label class="input"><span class="label">${tr('Restfutter %')}</span><input data-bind="refusalPercent" data-type="number" type="text" inputmode="decimal" value="${num(draft.refusalPercent)}"></label>
          <label class="input"><span class="label">${tr('Stunden')}</span><input data-bind="hours" data-type="number" type="text" inputmode="decimal" value="${num(draft.hours)}"></label>
        </div>
      </div>
      ${r ? `<p class="muted">${tr('Ration: {name}', { name: esc(r.name) })}</p>${renderTransition(/** @type {any} */ (r).transition)}${renderPastureNote(/** @type {any} */ (r).pastureApplied)}
        <h3>${tr('Ist je Ladeschritt (kg FM)')}</h3>
        <div class="manual-steps">${steps}</div>
        <div class="manual-summary" id="manual-summary">${info.summary}</div>`
        : `<p class="message">${correction ? tr('Die Ration dieser Fütterung lässt sich nicht mehr herstellen. Korrigieren geht nicht, stornieren und nachtragen schon.') : tr('Für diese Gruppe gab es an diesem Tag keine gültige Ration.')}</p>`}
      ${correction ? `<p class="muted small help-text">${tr('Das Original bleibt erhalten und lässt sich in der Fütterung anzeigen. Lager und Auswertung rechnen mit der Korrektur.')}</p>`
        : `<p class="muted small help-text">${tr('Für Fütterungen, die nicht am Mischwagen erfasst wurden. Die Mengen werden wie eine normale Fütterung gebucht, auch im Lager.')}</p>`}
      ${actionBar({ ok: correction ? tr('Speichern') : tr('Nachtragen'), okAction: 'save-manual', cancel: tr('Abbrechen'), disabled: !r })}
    </section>`;
}

/** Zusammenfassung unter den Schritten @param {{totalFmKg:number, totalDmKg:number}} targets @param {any} totals aus dem Kern @param {any[]} [items] Positionen */
export function manualSummary(targets, totals, items) {
  // Ohne Eingabe noch keine Bewertung (−100 % wäre nur Lärm)
  const empty = !(totals.actualFmKg > 0);
  // Feste Tabelle mit gleicher Höhe: Die Summe ändert sich beim Verlassen eines Felds, dabei darf der Knopf
  // darunter nicht springen, sonst geht der Tipp auf „Nachtragen“ ins Leere.
  return `<table class="manual-totals"><tbody>
    <tr><td>${tr('FM')}</td><td class="num">${tr('Soll {kg}', { kg: formatTarget(targets.totalFmKg, 5) })}</td><td class="num"><strong>${formatKg(totals.actualFmKg)}</strong></td><td class="num">${fmDevBadge(empty ? null : totals.deviationFm, items)}</td></tr>
    <tr><td>${tr('TM')}</td><td class="num">${tr('Soll {kg}', { kg: formatTarget(targets.totalDmKg, 5) })}</td><td class="num"><strong>${formatKg(totals.actualDmKg)}</strong></td><td class="num">${devBadge(empty ? null : totals.deviationDm)}</td></tr>
  </tbody></table>`;
}
