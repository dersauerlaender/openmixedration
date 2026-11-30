// TS-Gehalt der gefütterten Mischung: berechnet aus den geladenen Mengen, gemessen per Probe (nur zum Vergleich, die TM
// der Fütterung bleibt aus den Futtermitteln gerechnet). Weicht die Messung stark ab, sollen die Futtermittel der
// Fütterung mit veränderlichem TS-Gehalt (unter der eingestellten Grenze, z. B. Silagen) gemessen werden.

import { effectiveFeedings } from './events.js';
import { voidedIds } from './stock.js';
import { dmFromWeights, DM_METHODS } from './dm.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/**
 * TS-Gehalt der Mischung einer Fütterung: TM ÷ FM der geladenen Mengen, mit Rest aus dem Wagen. null ohne Menge.
 * @param {any} p Inhalt einer Fütterung
 */
export function mixDmFraction(p) {
  const t = p.totals ?? {};
  const fm = (t.actualFmKg ?? 0) + (p.carriedOver ?? []).reduce((/** @type {number} */ s, /** @type {any} */ c) => s + (c.fmKg ?? 0), 0);
  const dm = (t.actualDmKg ?? 0) + (p.carriedOver ?? []).reduce((/** @type {number} */ s, /** @type {any} */ c) => s + (c.fmKg ?? 0) * (c.dmFraction ?? 0), 0);
  return fm > 0 ? dm / fm : null;
}

/**
 * Prüft eine Messung der Mischung. Leere Liste = in Ordnung.
 * @param {{feedingId:string, method:string, wetG?:number, dryG?:number, tareG?:number, dmFraction?:number, measuredAt:string}} m
 * @param {{events: OmrEvent[], now: string}} context
 */
export function validateMixDmMeasurement(m, { events, now }) {
  const problems = [];
  if (!effectiveFeedings(events).some((f) => f.event.id === m.feedingId)) problems.push('Bitte eine Fütterung auswählen.');
  if (!DM_METHODS.includes(/** @type {any} */ (m.method)) || m.method === 'estimate') problems.push('Bitte ein Messverfahren auswählen.');
  if (!/^\d{4}-\d{2}-\d{2}T/.test(m.measuredAt ?? '')) problems.push('Bitte angeben, wann gemessen wurde.');
  else if (m.measuredAt > now) problems.push('Eine Messung kann nicht in der Zukunft liegen.');
  let dm = m.dmFraction;
  if (m.method !== 'lab') {
    const tare = m.tareG ?? 0;
    if (!(Number.isFinite(m.wetG) && /** @type {number} */ (m.wetG) > tare)) return [...problems, 'Bitte das Nassgewicht eingeben (größer als die Schale).'];
    if (!(Number.isFinite(m.dryG) && /** @type {number} */ (m.dryG) > tare)) return [...problems, 'Bitte das Trockengewicht eingeben (größer als die Schale).'];
    if (/** @type {number} */ (m.dryG) > /** @type {number} */ (m.wetG)) return [...problems, 'Die trockene Probe muss leichter sein als die nasse.'];
    dm = dmFromWeights({ wetG: /** @type {number} */ (m.wetG), dryG: /** @type {number} */ (m.dryG), tareG: tare });
  }
  if (!(Number.isFinite(dm) && /** @type {number} */ (dm) > 0 && /** @type {number} */ (dm) <= 1)) problems.push('Der TS-Gehalt muss über 0 % und höchstens 100 % sein.');
  return problems;
}

/**
 * Messungen der Mischung mit berechnetem Wert, Abweichung (gemessen − berechnet, in Anteilen) und ob sie die Schwelle
 * überschreitet. Älteste zuerst.
 * @param {OmrEvent[]} events @param {{mixDm:{diff:number, feedLimit:number}}} thresholds
 */
export function mixDmMeasurements(events, thresholds) {
  const voided = voidedIds(events);
  const feedings = new Map(effectiveFeedings(events).map((f) => [f.event.id, f]));
  return events
    .filter((e) => e.type === 'mix.dmMeasured' && !voided.has(e.id) && feedings.has(e.payload.feedingId))
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0))
    .map((e) => {
      const f = /** @type {any} */ (feedings.get(e.payload.feedingId));
      const computed = mixDmFraction(f.payload);
      const diff = computed === null ? null : e.payload.dmFraction - computed;
      return { eventId: e.id, at: e.occurredAt, feedingId: e.payload.feedingId, feedingAt: f.occurredAt, groupName: f.payload.groupName, rationName: f.payload.rationName,
        method: e.payload.method, note: e.payload.note, measured: /** @type {number} */ (e.payload.dmFraction), computed, diff,
        exceeds: diff !== null && Math.abs(diff) > thresholds.mixDm.diff + 1e-12, feeding: f };
    });
}

/**
 * Futtermittel, die nach einer stark abweichenden Messung der Mischung gemessen werden sollen: je Futtermittel zählt
 * die neueste Mischungsmessung einer Fütterung mit diesem Futtermittel. Weicht sie über die Schwelle ab, hat das
 * Futtermittel in der Fütterung einen TS-Gehalt unter der Grenze und wurde danach nicht gemessen, ist es fällig.
 * @param {OmrEvent[]} events @param {{mixDm:{diff:number, feedLimit:number}}} thresholds
 * @returns {{feedId:string, at:string, measured:number, computed:number, feedingId:string}[]}
 */
export function mixDmAlerts(events, thresholds) {
  const voided = voidedIds(events);
  /** @type {Map<string, any>} */
  const latest = new Map();
  for (const m of mixDmMeasurements(events, thresholds)) {
    for (const i of m.feeding.payload.items ?? []) if (i.feedId && !String(i.feedId).startsWith('@')) latest.set(i.feedId, m);
  }
  const measuredSince = (/** @type {string} */ feedId, /** @type {string} */ at) => events.some((e) => e.type === 'dm.measured' && !voided.has(e.id) && e.payload.feedId === feedId && e.payload.method !== 'estimate' && e.occurredAt >= at);
  const out = [];
  for (const [feedId, m] of latest) {
    if (!m.exceeds) continue;
    const dm = m.feeding.payload.feeds?.[feedId]?.dmFraction;
    if (!(Number.isFinite(dm) && dm < thresholds.mixDm.feedLimit)) continue;
    if (measuredSince(feedId, m.at)) continue;
    out.push({ feedId, at: m.at, measured: m.measured, computed: m.computed, feedingId: m.feedingId });
  }
  return out;
}
