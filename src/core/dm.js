// TS-Messung: Trockenmasse-Gehalt aus Nass- und Trockengewicht (Mikrowelle, Fritteuse, Trockenschrank) oder als
// Laborwert. Eine Messung wird zum aktuellen TS-Gehalt des Futtermittels (die App schreibt dazu eine
// Stammdaten-Änderung). Gespeicherte Fütterungen behalten ihren Wert; eine als rückwirkend markierte Messung gilt in
// den Auswertungen für Fütterungen ab ihrem „gültig ab“.

import { voidedIds, localDate } from './stock.js';
import { activeEntities } from './masterdata.js';
import { rationsInUse } from './transition.js';
import { mixDmAlerts } from './mixdm.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

export const DM_METHODS = /** @type {const} */ (['microwave', 'fryer', 'oven', 'lab', 'estimate']);

/**
 * Gründe einer Schätzung. 'other' braucht einen eigenen Text (reasonText).
 * Vorbereitet für Wetterdaten: Eine Schätzung trägt optional das Lager (storageId) und ihre Quelle (source): 'manual'
 * von Hand, 'loading' beim Laden geändert; später 'weather' für einen aus lokalen Wetterdaten vorgeschlagenen und bestätigten Wert.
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
    for (const i of rationsInUse(master.ration, g.id, today).flatMap((r) => r.items ?? [])) {
      if (i.kind === 'feed') inRations.add(i.feedId);
      if (i.kind === 'category') i.feeds.forEach((f) => inRations.add(f.feedId));
    }
  }
  /** Letzte Messung; eine Änderung beim Laden ersetzt keine */
  const lastDm = (/** @type {string} */ feedId) => dmHistory(events, feedId).find((e) => e.payload.source !== 'loading');
  const due = [];
  for (const feedId of inRations) {
    const feed = /** @type {any} */ (master.feed[feedId]);
    const interval = feed?.dmIntervalDays;
    if (!feed || feed.archived || !(interval > 0)) continue;
    const last = lastDm(feedId);
    const days = last ? daysBetween(localDate(Date.parse(last.payload.validFrom)), today) : null;
    if ((days === null || days >= interval) && !mix.some((m) => m.feedId === feedId)) due.push({ feedId, days, intervalDays: interval });
  }
  const lastDays = (/** @type {string} */ feedId) => { const l = lastDm(feedId); return l ? daysBetween(localDate(Date.parse(l.payload.validFrom)), today) : null; };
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
 * Schätzung (neueste „gültig ab“) mit Alter in Tagen. `changed`: nach der letzten Messung ohne neue Messung geändert.
 * @param {OmrEvent[]} events @param {{id:string, dmFraction?:number}} feed @param {string} today YYYY-MM-DD
 */
export function dmStatus(events, feed, today) {
  const last = dmHistory(events, feed.id)[0];
  // Nach dem Zurückstellen auf den Ursprungswert stammt der Wert nicht mehr aus der letzten Schätzung
  const reset = last?.payload.method === 'estimate' && feed.dmFraction !== undefined && !sameDm(feed.dmFraction, last.payload.dmFraction);
  if (!last || reset) return { dmFraction: feed.dmFraction ?? null, kind: 'masterdata', ageDays: null };
  const p = last.payload;
  const ageDays = Math.max(0, daysBetween(localDate(Date.parse(p.validFrom)), today));
  // Nach der Messung von Hand geändert (Futtermittel-Formular): die Messung nur noch als Vergleich nennen.
  // Unterschiede unter 0,05 Prozentpunkten kommen vom Runden der Anzeige
  if (p.method !== 'estimate' && feed.dmFraction !== undefined && Math.abs(feed.dmFraction - p.dmFraction) > 0.00051) {
    return { dmFraction: feed.dmFraction, kind: 'changed', ageDays, lastMeasured: p.dmFraction, validFrom: p.validFrom };
  }
  return {
    dmFraction: feed.dmFraction ?? p.dmFraction,
    kind: p.method === 'estimate' ? 'estimated' : 'measured',
    ageDays,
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
 * ersten Änderung deren alter Wert, sonst ihr neuer: Beim Anlegen gibt es keinen alten, und der aktuelle Wert würde bei jeder TS-Änderung
 * zurückdatierte Einlagerungen umrechnen). `fallback` gilt nur ohne jede Änderung.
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
    return list[0].from > 0 ? list[0].from : list[0].to;
  };
}

/**
 * TS-Gehalt eines Futtermittels zu einem Zeitpunkt (siehe feedDmTimeline).
 * @param {OmrEvent[]} events @param {string} feedId @param {string} at @param {number} [fallback]
 */
export function feedDmAt(events, feedId, at, fallback) {
  return feedDmTimeline(events)(feedId, at, fallback);
}

// ---------- Geschätzter TS-Gehalt und Ursprungswert ----------

/** TS-Gehalte gleich (gerechnet wird mit Anteilen aus eingegebenen Prozenten) @param {number} a @param {number} b */
export const sameDm = (a, b) => Math.abs(a - b) < 1e-6;

/** Stammdaten-Änderungen des TS-Gehalts, älteste zuerst @param {OmrEvent[]} events @param {string} feedId @param {Set<string>} voided */
function dmChanges(events, feedId, voided) {
  return events
    .filter((e) => e.type === 'masterdata.changed' && !voided.has(e.id) && e.payload?.entity === 'feed' && e.payload.entityId === feedId)
    .flatMap((e) => (e.payload.changes ?? []).filter((/** @type {any} */ c) => c.field === 'dmFraction' && c.to > 0).map((/** @type {any} */ c) => ({ at: e.occurredAt, from: c.from, to: c.to })))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * Letzter nicht geschätzter TS-Gehalt des Futtermittels bis `until`. Eine Änderung zählt als geschätzt, wenn sie zu einer
 * Schätzung gehört oder der TS davor schon geschätzt war (Änderungen beim Laden aus älteren Versionen tragen keine Markierung).
 * @param {OmrEvent[]} events @param {string} feedId @param {string|undefined} until @param {Set<string>} voided
 * @returns {number|undefined}
 */
function lastKnownDm(events, feedId, until, voided) {
  const changes = dmChanges(events, feedId, voided);
  const upTo = (/** @type {string} */ at) => until === undefined || at <= until;
  const measured = dmHistory(events, feedId).map((e) => ({ at: e.payload.validFrom, to: e.payload.dmFraction, method: e.payload.method }));
  // Bei gleicher Zeit zuerst die Messung oder Schätzung, dann die zugehörige Stammdaten-Änderung
  const steps = [...measured.reverse(), ...changes.map((c) => ({ ...c, method: '' }))].filter((x) => upTo(x.at)).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  /** @type {number|undefined} */
  let base;
  let estimated = false;
  /** @type {number|undefined} Wert der letzten Schätzung */
  let pending;
  for (const x of steps) {
    if (x.method === 'estimate') pending = x.to;
    else if (x.method) { base = x.to; estimated = false; pending = undefined; }
    else if (base !== undefined && (estimated || (pending !== undefined && sameDm(pending, x.to)))) estimated = !sameDm(base, x.to);
    else base = x.to;
  }
  // Vor der ersten Änderung: deren alter Wert, sonst der erste bekannte
  return base ?? (changes[0]?.from > 0 ? changes[0].from : changes[0]?.to);
}

/**
 * Ursprungswert des TS-Gehalts: der letzte, der keine Schätzung ist. TS der Charge bei der Einlagerung (eigener Wert, sonst der
 * des Futtermittels), ersetzt durch die neueste Messung oder den neuesten Laborwert danach (mit Lager nur für Chargen dort).
 * Ohne Charge der letzte nicht geschätzte Wert des Futtermittels.
 * @param {OmrEvent[]} events @param {string} feedId
 * @param {{storedAt:string, storageId:string, dmFraction?:number}} [batch] Charge, von der geladen wird
 * @returns {{dmFraction:number, origin:'stored'|'measured'|'lab'|'masterdata'}|null}
 */
export function dmBase(events, feedId, batch) {
  const m = dmHistory(events, feedId).find((e) => e.payload.method !== 'estimate'
    && (!batch || (e.payload.validFrom > batch.storedAt && (!e.payload.storageId || e.payload.storageId === batch.storageId))));
  if (m) return { dmFraction: m.payload.dmFraction, origin: m.payload.method === 'lab' ? 'lab' : 'measured' };
  const own = batch?.dmFraction;
  const dm = own && own > 0 ? own : lastKnownDm(events, feedId, batch?.storedAt, voidedIds(events));
  return dm === undefined ? null : { dmFraction: dm, origin: batch ? 'stored' : 'masterdata' };
}

/**
 * Geschätzter TS-Gehalt: solange der aktuelle Wert vom Ursprungswert abweicht. Sonst null, auch wenn sich Charge und
 * Futtermittel nur von Anfang an unterscheiden, ohne dass der TS danach geändert wurde.
 * @param {OmrEvent[]} events @param {{id:string, dmFraction?:number}} feed
 * @param {{storedAt:string, storageId:string, dmFraction?:number}} [batch]
 * @returns {{current:number, base:number, origin:'stored'|'measured'|'lab'|'masterdata', since?:string, reason?:string, reasonText?:string}|null}
 *   since: seit wann der Wert ohne Unterbrechung abweicht; reason: Grund der letzten Schätzung in dieser Zeit
 */
export function dmEstimate(events, feed, batch) {
  const base = dmBase(events, feed.id, batch);
  const current = feed.dmFraction;
  if (!base || !(current && current > 0) || sameDm(current, base.dmFraction)) return null;
  let since;
  for (const c of dmChanges(events, feed.id, voidedIds(events)).reverse()) {
    if (sameDm(c.to, base.dmFraction) || (batch && c.at <= batch.storedAt)) break;
    since = c.at;
  }
  if (!since) {
    const known = lastKnownDm(events, feed.id, undefined, voidedIds(events));
    if (known === undefined || sameDm(known, current)) return null;
  }
  const entry = dmHistory(events, feed.id)[0];
  const last = entry?.payload;
  // Die Stammdaten-Änderung folgt kurz nach der Schätzung. „gültig ab“ ist der Zeitpunkt, an dem das Formular geöffnet wurde, und kann Minuten davor liegen: Es zählt die Erfassung.
  const reason = last?.method === 'estimate' && since && (last.validFrom.slice(0, 16) >= since.slice(0, 16) || Date.parse(entry.recordedAt) >= Date.parse(since) - 60_000) ? { reason: last.reason, reasonText: last.reasonText } : {};
  return { current, base: base.dmFraction, origin: base.origin, since, ...reason };
}

/**
 * Beim Laden geänderter TS-Gehalt als Schätzung (`dm.measured`). Grund der laufenden Schätzung, sonst „beim Laden geändert“.
 * Zurück auf den Ursprungswert ist keine Schätzung: null.
 * @param {OmrEvent[]} events @param {{id:string, dmFraction?:number}} feed @param {number} dmFraction neuer Wert
 * @param {{storedAt:string, storageId:string, dmFraction?:number}|undefined} batch @param {string} at
 */
export function loadingDmEstimate(events, feed, dmFraction, batch, at) {
  const base = dmBase(events, feed.id, batch);
  if (base && sameDm(base.dmFraction, dmFraction)) return null;
  const running = dmEstimate(events, feed, batch);
  return {
    feedId: feed.id, method: 'estimate', dmFraction, validFrom: `${at.slice(0, 16)}:00.000Z`, source: 'loading',
    ...(batch ? { storageId: batch.storageId } : {}),
    ...(running?.reason ? { reason: running.reason, ...(running.reasonText ? { reasonText: running.reasonText } : {}) } : { reason: 'other', reasonText: 'beim Laden geändert' }),
  };
}
