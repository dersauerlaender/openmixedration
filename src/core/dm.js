// TS-Messung: Trockenmasse-Gehalt aus Nass- und Trockengewicht (Mikrowelle, Fritteuse, Trockenschrank) oder als
// Laborwert. Eine Messung wird zum aktuellen TS-Gehalt des Futtermittels (die App schreibt dazu eine
// Stammdaten-Änderung). Gespeicherte Fütterungen behalten ihren Wert; eine als rückwirkend markierte Messung gilt in
// den Auswertungen für Fütterungen ab ihrem „gültig ab“.

import { voidedIds, localDate } from './stock.js';
import { activeRation, activeEntities } from './masterdata.js';
import { mixDmAlerts } from './mixdm.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

export const DM_METHODS = /** @type {const} */ (['microwave', 'fryer', 'oven', 'lab', 'estimate']);

/**
 * Gründe einer Schätzung. 'other' braucht einen eigenen Text (reasonText).
 * Vorbereitet für Wetterdaten: Eine Schätzung trägt optional das Lager (storageId) und ihre Quelle (source): 'manual'
 * von Hand; später 'weather' für einen aus lokalen Wetterdaten vorgeschlagenen und bestätigten Wert.
 */
export const DM_ESTIMATE_REASONS = /** @type {const} */ (['rain', 'sun', 'other']);

/**
 * TS-Gehalt aus Gewichten in Gramm. Mit Schale: alle Gewichte inklusive Schale, die Schale wird abgezogen.
 * @param {{wetG:number, dryG:number, tareG?:number}} w
 */
export function dmFromWeights({ wetG, dryG, tareG = 0 }) {
  return (dryG - tareG) / (wetG - tareG);
}

/**
 * Prüft eine Messung. Leere Liste = in Ordnung.
 * @param {{feedId:string, method:string, wetG?:number, dryG?:number, tareG?:number, dmFraction?:number, validFrom:string, reason?:string, reasonText?:string, storageId?:string, source?:string}} m
 * @param {{feeds: Record<string, any>, now: string}} context
 * @returns {string[]}
 */
export function validateDmMeasurement(m, { feeds, now }) {
  const problems = [];
  if (!feeds[m.feedId]) problems.push('Bitte ein Futtermittel auswählen.');
  if (!DM_METHODS.includes(/** @type {any} */ (m.method))) problems.push('Bitte ein Verfahren auswählen.');
  if (!/^\d{4}-\d{2}-\d{2}T/.test(m.validFrom ?? '')) problems.push('Bitte angeben, ab wann die Messung gilt.');
  else if (m.validFrom > now) problems.push('Eine Messung kann nicht in der Zukunft gelten.');
  if (m.method === 'estimate') {
    const r = /** @type {any} */ (m).reason;
    if (!DM_ESTIMATE_REASONS.includes(r) || (r === 'other' && !String(/** @type {any} */ (m).reasonText ?? '').trim())) problems.push('Bitte einen Grund für die Schätzung angeben.');
  }
  let dm = m.dmFraction;
  if (m.method !== 'lab' && m.method !== 'estimate') {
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
 * Messung so alt oder älter ist oder die noch nie gemessen wurden. Älteste zuerst. Mit Grenzwerten zuerst die
 * Futtermittel, deren Mischung stark abweichend gemessen wurde (reason 'mix').
 * @param {{events: OmrEvent[], master: import('./masterdata.js').MasterData, today: string, thresholds?: {mixDm:{diff:number, feedLimit:number}}}} input
 * @returns {{feedId:string, days:number|null, intervalDays?:number, reason?:'mix', mix?:{measured:number, computed:number, at:string}}[]}
 */
export function dmReminders({ events, master, today, thresholds }) {
  const mix = thresholds ? mixDmAlerts(events, thresholds).filter((a) => master.feed[a.feedId] && !master.feed[a.feedId].archived) : [];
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
    if ((days === null || days >= interval) && !mix.some((m) => m.feedId === feedId)) due.push({ feedId, days, intervalDays: interval });
  }
  const lastDays = (/** @type {string} */ feedId) => { const l = dmHistory(events, feedId)[0]; return l ? daysBetween(localDate(Date.parse(l.payload.validFrom)), today) : null; };
  return [
    ...mix.map((m) => ({ feedId: m.feedId, days: lastDays(m.feedId), reason: /** @type {const} */ ('mix'), mix: { measured: m.measured, computed: m.computed, at: m.at } })),
    ...due.sort((a, b) => (b.days ?? Infinity) - (a.days ?? Infinity)),
  ];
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

/**
 * Aktueller TS-Gehalt eines Futtermittels für die Anzeige: Wert aus den Stammdaten, dazu die letzte Messung oder
 * Schätzung (neueste „gültig ab“) mit Alter in Tagen.
 * @param {OmrEvent[]} events @param {{id:string, dmFraction?:number}} feed @param {string} today YYYY-MM-DD
 */
export function dmStatus(events, feed, today) {
  const last = dmHistory(events, feed.id)[0];
  if (!last) return { dmFraction: feed.dmFraction ?? null, kind: 'masterdata', ageDays: null };
  const p = last.payload;
  return {
    dmFraction: feed.dmFraction ?? p.dmFraction,
    kind: p.method === 'estimate' ? 'estimated' : 'measured',
    ageDays: Math.max(0, daysBetween(localDate(Date.parse(p.validFrom)), today)),
    method: p.method, reason: p.reason, reasonText: p.reasonText, validFrom: p.validFrom,
  };
}

/**
 * Futtermittel mit Bestand in wetteroffenen Lagern, je Futtermittel die Lager. Grundlage für Hinweise bei der Schätzung
 * und später für Vorschläge aus lokalen Wetterdaten.
 * @param {{batches: Record<string, {feedId:string, storageId:string, empty?:boolean}>}} stock
 * @param {{storage: Record<string, {id:string, weatherExposed?:boolean, archived?:boolean}>}} master
 * @returns {Record<string, string[]>}
 */
export function weatherExposedFeeds(stock, master) {
  /** @type {Record<string, string[]>} */
  const out = {};
  for (const b of Object.values(stock.batches)) {
    const st = master.storage[b.storageId];
    if (b.empty || !st?.weatherExposed || st.archived) continue;
    (out[b.feedId] ??= []).includes(b.storageId) || out[b.feedId].push(b.storageId);
  }
  return out;
}

/**
 * Verlauf der TS-Gehalte je Futtermittel aus den Stammdaten-Änderungen (nicht storniert), für TS zu einem Zeitpunkt.
 * Gibt eine Funktion (feedId, at, fallback) zurück: TS-Gehalt, der zu `at` galt (letzte Änderung bis `at`; vor der
 * ersten Änderung deren alter Wert, sonst `fallback`).
 * @param {OmrEvent[]} events
 * @returns {(feedId:string, at:string, fallback?:number) => number|undefined}
 */
export function feedDmTimeline(events) {
  const voided = voidedIds(events);
  /** @type {Map<string, {at:string, from?:number, to:number}[]>} */
  const byFeed = new Map();
  for (const e of events) {
    if (e.type !== 'masterdata.changed' || voided.has(e.id) || e.payload?.entity !== 'feed') continue;
    const c = (e.payload.changes ?? []).find((/** @type {any} */ x) => x.field === 'dmFraction');
    if (!c || !(c.to > 0)) continue;
    const list = byFeed.get(e.payload.entityId) ?? byFeed.set(e.payload.entityId, []).get(e.payload.entityId);
    list?.push({ at: e.occurredAt, from: c.from, to: c.to });
  }
  for (const list of byFeed.values()) list.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return (feedId, at, fallback) => {
    const list = byFeed.get(feedId);
    if (!list?.length) return fallback;
    let value;
    for (const x of list) { if (x.at <= at) value = x.to; else break; }
    if (value !== undefined) return value;
    return list[0].from > 0 ? list[0].from : fallback;
  };
}

/**
 * TS-Gehalt eines Futtermittels zu einem Zeitpunkt (siehe feedDmTimeline).
 * @param {OmrEvent[]} events @param {string} feedId @param {string} at @param {number} [fallback]
 */
export function feedDmAt(events, feedId, at, fallback) {
  return feedDmTimeline(events)(feedId, at, fallback);
}
