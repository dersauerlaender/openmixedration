// Ballen: Anzahl je Charge (verfüttert, verworfen, übrig) und Ballengewicht. Das Gewicht kommt zuerst aus der
// Einlagerung (Menge / Anzahl), sobald Beladungen mit gezählten Ballen gewogen sind, aus diesen.
// Ballen lassen sich auch direkt bei einer Gruppe verbuchen (ohne gewogene Mischration): Menge = Anzahl × Gewicht.

import { effectiveFeedings } from './events.js';
import { voidedIds } from './stock.js';

const EPS = 1e-9;

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/**
 * @param {OmrEvent[]} events
 * @returns {Record<string, {batchId:string, feedId:string, storageId:string, storedCount:number, storedFmKg:number, fedCount:number,
 *   discardedCount:number, remainingCount:number, weighedBales:number, weighedFmKg:number, kgPerBale:number, basis:'weighed'|'stored'}>}
 */
export function baleBatchStats(events) {
  const voided = voidedIds(events);
  /** @type {Record<string, any>} */
  const out = {};
  for (const e of events) {
    if (e.type !== 'batch.stored' || voided.has(e.id) || !(e.payload.count > 0)) continue;
    out[e.id] = { batchId: e.id, feedId: e.payload.feedId, storageId: e.payload.storageId, storedCount: e.payload.count, storedFmKg: e.payload.fmKg,
      fedCount: 0, discardedCount: 0, remainingCount: 0, weighedBales: 0, weighedFmKg: 0, kgPerBale: 0, basis: 'stored' };
  }
  for (const f of effectiveFeedings(events)) {
    for (const b of f.payload.bales ?? []) if (out[b.batchId]) out[b.batchId].fedCount += b.count;
  }
  for (const e of events) {
    if (voided.has(e.id)) continue;
    const s = out[e.payload?.batchId];
    if (!s) continue;
    if (e.type === 'bales.counted') {
      s.fedCount += e.payload.fedCount ?? 0;
      s.discardedCount += e.payload.discardedCount ?? 0;
      if (e.payload.fedCount > 0 && e.payload.fmKg > 0) { s.weighedBales += e.payload.fedCount; s.weighedFmKg += e.payload.fmKg; }
    }
    if (e.type === 'discard.recorded' && e.payload.count > 0) s.discardedCount += e.payload.count;
  }
  for (const s of Object.values(out)) {
    s.remainingCount = s.storedCount - s.fedCount - s.discardedCount;
    if (s.weighedBales > 0) { s.kgPerBale = s.weighedFmKg / s.weighedBales; s.basis = 'weighed'; }
    else s.kgPerBale = s.storedFmKg / s.storedCount;
  }
  return out;
}

/**
 * Inhalt einer direkt verbuchten Ballenfütterung (normale Fütterung ohne Soll, markiert als baleFeeding).
 * @param {{groupId:string, groupName?:string, animalCount:number, hours:number, completedAt:string, newId:() => string,
 *   lines: {batchId:string, feedId:string, name:string, dmFraction:number, count?:number, kgPerBale?:number, fmKg?:number}[]}} input
 */
export function buildBaleFeedingPayload(input) {
  /** @type {Record<string, {name:string, dmFraction:number}>} */
  const feeds = {};
  const items = [];
  const steps = [];
  for (const [i, l] of input.lines.entries()) {
    // Ballen: Anzahl × Ballengewicht; direkt verfüttert in kg: die eingegebene Menge
    const fm = l.fmKg ?? l.count * l.kgPerBale;
    const dm = fm * l.dmFraction;
    feeds[l.feedId] = { name: l.name, dmFraction: l.dmFraction };
    const itemId = `bale-${i + 1}`;
    items.push({ itemId, kind: 'feed', feedId: l.feedId, basis: 'fm', targetFmKg: fm, targetDmKg: dm, actualFmKg: fm, actualDmKg: dm, deviationFmKg: 0, deviationDmKg: 0, deviation: null });
    steps.push({ stepId: itemId, kind: 'load', itemId, actualFmKg: fm, actualDmKg: dm,
      readings: [{ id: input.newId(), at: input.completedAt, kind: 'direct', value: fm, feedId: l.feedId, fmKg: fm, dmKg: dm }] });
  }
  const fmKg = items.reduce((s, x) => s + x.actualFmKg, 0);
  const dmKg = items.reduce((s, x) => s + x.actualDmKg, 0);
  return JSON.parse(JSON.stringify({
    rationName: input.lines.some((l) => l.count > 0) ? 'Ballen' : 'Direkt verfüttert', groupId: input.groupId, groupName: input.groupName, startedAt: input.completedAt, completedAt: input.completedAt,
    animalCount: input.animalCount, refusalAllowance: 0, hours: input.hours, scaleMode: 'perStep', startReading: 0,
    feeds, items, steps, baleFeeding: true,
    batches: Object.fromEntries(input.lines.map((l) => [l.feedId, l.batchId])),
    bales: input.lines.filter((l) => l.count > 0).map((l) => ({ batchId: l.batchId, feedId: l.feedId, count: l.count, kgPerBale: l.kgPerBale })),
    totals: { targetFmKg: fmKg, targetDmKg: dmKg, actualFmKg: fmKg, actualDmKg: dmKg, deviationFmKg: 0, deviationDmKg: 0, deviationFm: null, deviationDm: null },
  }));
}

/**
 * @param {{groupId:string, animalCount:number, hours:number, lines: {batchId:string, feedId:string, count?:number, kgPerBale?:number, fmKg?:number}[]}} input
 * @returns {string[]}
 */
export function validateBaleFeeding(input) {
  /** @type {string[]} */ const problems = [];
  if (!input.groupId) problems.push('Bitte eine Gruppe wählen.');
  if (!(input.animalCount > 0)) problems.push('Bitte die Tierzahl angeben.');
  if (!(input.hours > 0 && input.hours <= 24 * 14)) problems.push('Die Stunden bis zur nächsten Fütterung müssen zwischen 0 und 336 liegen.');
  const direct = input.lines.filter((l) => l.fmKg !== undefined);
  if (direct.some((l) => !(l.fmKg > 0))) problems.push('Bitte eine Menge größer 0 eingeben.');
  const lines = [...input.lines.filter((l) => l.fmKg === undefined && l.count > 0), ...direct.filter((l) => l.fmKg > 0)];
  if (!lines.length && !direct.length) problems.push('Bitte die Anzahl der Ballen eingeben.');
  if (input.lines.some((l) => l.fmKg === undefined && !(Number.isInteger(l.count) && l.count >= 0))) problems.push('Ballen bitte als ganze Zahl eingeben.');
  if (lines.some((l) => l.fmKg === undefined && !(l.kgPerBale > 0))) problems.push('Für diese Charge ist kein Ballengewicht bekannt.');
  const feedIds = lines.map((l) => l.feedId);
  if (new Set(feedIds).size !== feedIds.length) problems.push('Ein Futtermittel ist zweimal dabei. Bitte je Futtermittel nur eine Charge.');
  return problems;
}

/**
 * Vorschlag „Fütterung für … Stunden“: Zeit seit der letzten Fütterung der Gruppe (mindestens 12 Stunden), sonst 24.
 * @param {OmrEvent[]} events @param {string} groupId @param {string} nowIso
 */
export function defaultBaleHours(events, groupId, nowIso) {
  const last = effectiveFeedings(events).filter((f) => f.payload.groupId === groupId && f.occurredAt <= nowIso).sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1))[0];
  if (!last) return 24;
  const h = Math.round((Date.parse(nowIso) - Date.parse(last.occurredAt)) / 3600_000);
  return h >= 12 && h <= 24 * 14 ? h : 24;
}

/**
 * Ballen-Chargen, von denen eine Fütterung genommen hat (für die Nachfrage „wie viele ganze Ballen?“): je
 * Futtermittel die gewählte Charge, sonst die älteste offene Ballen-Charge.
 * @param {any} payload @param {ReturnType<typeof baleBatchStats>} stats @param {ReturnType<typeof import('./stock.js').computeStock>} stock
 */
export function baleBatchesOfFeeding(payload, stats, stock) {
  /** @type {Record<string, number>} */
  const byFeed = {};
  for (const step of payload.steps ?? []) {
    if (step.kind !== 'load') continue;
    const item = (payload.items ?? []).find((/** @type {any} */ i) => i.itemId === step.itemId);
    for (const r of step.readings ?? []) { const f = r.feedId ?? item?.feedId; if (f) byFeed[f] = (byFeed[f] ?? 0) + (r.fmKg ?? 0); }
  }
  /** @type {{batchId:string, feedId:string, fmKg:number}[]} */
  const out = [];
  for (const [feedId, fmKg] of Object.entries(byFeed)) {
    if (!(fmKg > EPS) || payload.baleFeeding) continue;
    const chosen = payload.batches?.[feedId];
    const candidates = Object.values(stats).filter((s) => s.feedId === feedId && (s.remainingCount > 0 || s.batchId === chosen));
    const b = candidates.find((s) => s.batchId === chosen)
      ?? candidates.sort((x, y) => ((stock.batches[x.batchId]?.storedAt ?? '') < (stock.batches[y.batchId]?.storedAt ?? '') ? -1 : 1))[0];
    if (b) out.push({ batchId: b.batchId, feedId, fmKg });
  }
  return out;
}
