// TS-Messung: Trockenmasse-Gehalt aus Nass- und Trockengewicht (Mikrowelle, Fritteuse, Trockenschrank) oder als
// Laborwert. Eine Messung wird zum aktuellen TS-Gehalt des Futtermittels (die App schreibt dazu eine
// Stammdaten-Änderung). Gespeicherte Fütterungen behalten ihren Wert; eine als rückwirkend markierte Messung gilt in
// den Auswertungen für Fütterungen ab ihrem „gültig ab“.

import { voidedIds, localDate } from './stock.js';
import { activeRation, activeEntities } from './masterdata.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

export const DM_METHODS = /** @type {const} */ (['microwave', 'fryer', 'oven', 'lab']);

/**
 * TS-Gehalt aus Gewichten in Gramm. Mit Schale: alle Gewichte inklusive Schale, die Schale wird abgezogen.
 * @param {{wetG:number, dryG:number, tareG?:number}} w
 */
export function dmFromWeights({ wetG, dryG, tareG = 0 }) {
  return (dryG - tareG) / (wetG - tareG);
}

/**
 * Prüft eine Messung. Leere Liste = in Ordnung.
 * @param {{feedId:string, method:string, wetG?:number, dryG?:number, tareG?:number, dmFraction?:number, validFrom:string}} m
 * @param {{feeds: Record<string, any>, now: string}} context
 * @returns {string[]}
 */
export function validateDmMeasurement(m, { feeds, now }) {
  const problems = [];
  if (!feeds[m.feedId]) problems.push('Bitte ein Futtermittel auswählen.');
  if (!DM_METHODS.includes(/** @type {any} */ (m.method))) problems.push('Bitte ein Verfahren auswählen.');
  if (!/^\d{4}-\d{2}-\d{2}T/.test(m.validFrom ?? '')) problems.push('Bitte angeben, ab wann die Messung gilt.');
  else if (m.validFrom > now) problems.push('Eine Messung kann nicht in der Zukunft gelten.');
  let dm = m.dmFraction;
  if (m.method !== 'lab') {
    const tare = m.tareG ?? 0;
    if (!(Number.isFinite(tare) && tare >= 0)) problems.push('Das Gewicht der Schale darf nicht negativ sein.');
    if (!(Number.isFinite(m.wetG) && /** @type {number} */ (m.wetG) > tare)) {
      problems.push(tare > 0 ? 'Das Nassgewicht muss größer sein als die Schale.' : 'Bitte das Nassgewicht eingeben.');
      return problems;
    }
    if (!(Number.isFinite(m.dryG) && /** @type {number} */ (m.dryG) > tare)) {
      problems.push(tare > 0 ? 'Das Trockengewicht muss größer sein als die Schale.' : 'Bitte das Trockengewicht eingeben.');
      return problems;
    }
    if (/** @type {number} */ (m.dryG) > /** @type {number} */ (m.wetG)) { problems.push('Die trockene Probe muss leichter sein als die nasse.'); return problems; }
    dm = dmFromWeights({ wetG: /** @type {number} */ (m.wetG), dryG: /** @type {number} */ (m.dryG), tareG: tare });
  }
  if (!(Number.isFinite(dm) && /** @type {number} */ (dm) > 0 && /** @type {number} */ (dm) <= 1)) problems.push('Der TS-Gehalt muss über 0 % und höchstens 100 % sein.');
  return problems;
}

/**
 * Messungen eines Futtermittels, neueste („gültig ab“) zuerst, ohne stornierte.
 * @param {OmrEvent[]} events @param {string} feedId
 */
export function dmHistory(events, feedId) {
  const voided = voidedIds(events);
  return events
    .filter((e) => e.type === 'dm.measured' && e.payload.feedId === feedId && !voided.has(e.id))
    .sort((a, b) => (a.payload.validFrom < b.payload.validFrom ? 1 : a.payload.validFrom > b.payload.validFrom ? -1 : a.recordedAt < b.recordedAt ? 1 : -1));
}

/** Ganze Tage zwischen zwei Daten (YYYY-MM-DD) @param {string} a @param {string} b */
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/**
 * Fällige TS-Messungen: Futtermittel aus aktiven Rationen mit eingestelltem Abstand (dmIntervalDays), deren letzte
 * Messung so alt oder älter ist oder die noch nie gemessen wurden. Älteste zuerst.
 * @param {{events: OmrEvent[], master: import('./masterdata.js').MasterData, today: string}} input
 * @returns {{feedId:string, days:number|null, intervalDays:number}[]}
 */
export function dmReminders({ events, master, today }) {
  const inRations = new Set();
  for (const g of activeEntities(master.feedGroup)) {
    const r = activeRation(master.ration, g.id, today);
    for (const i of r?.items ?? []) {
      if (i.kind === 'feed') inRations.add(i.feedId);
      if (i.kind === 'category') i.feeds.forEach((f) => inRations.add(f.feedId));
    }
  }
  const due = [];
  for (const feedId of inRations) {
    const feed = /** @type {any} */ (master.feed[feedId]);
    const interval = feed?.dmIntervalDays;
    if (!feed || feed.archived || !(interval > 0)) continue;
    const last = dmHistory(events, feedId)[0];
    const days = last ? daysBetween(localDate(Date.parse(last.payload.validFrom)), today) : null;
    if (days === null || days >= interval) due.push({ feedId, days, intervalDays: interval });
  }
  return due.sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity));
}

/**
 * TS-Gehalt, mit dem eine Fütterung in Auswertungen gerechnet wird: der gespeicherte, außer eine als rückwirkend
 * markierte Messung gilt für den Zeitpunkt der Fütterung (letzte Messung mit „gültig ab“ bis zur Fütterung).
 * @param {OmrEvent[]} measurements nicht stornierte dm.measured
 * @param {string} feedId @param {string} feedingAt @param {number|undefined} stored
 * @returns {{dmFraction:number|undefined, adjusted:boolean}}
 */
export function dmForFeeding(measurements, feedId, feedingAt, stored) {
  let best;
  for (const m of measurements) {
    if (m.payload.feedId !== feedId || m.payload.validFrom > feedingAt) continue;
    if (!best || m.payload.validFrom > best.payload.validFrom || (m.payload.validFrom === best.payload.validFrom && m.recordedAt > best.recordedAt)) best = m;
  }
  if (best?.payload.retroactive && best.recordedAt > feedingAt) return { dmFraction: best.payload.dmFraction, adjusted: best.payload.dmFraction !== stored };
  return { dmFraction: stored, adjusted: false };
}
