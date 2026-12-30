// Lager: Bestände je Charge, Lagerort und Futtermittel, immer aus Ereignissen berechnet.
// Führend ist die TM: Jede Bewegung wird mit dem TS-Gehalt umgerechnet, der zu ihrem Zeitpunkt galt (Fütterung: ihr
// gespeicherter TS); die Charge behält ihren Bezugs-TS aus der Einlagerung. FM des Bestands ist nur Anzeige (TM ÷
// aktueller TS). Eine TS-Änderung am Futtermittel ändert so nicht die TM im Lager.
// Einlagerung legt eine Charge an (ID der Charge = ID des Ereignisses). Fütterungen entnehmen nach FIFO
// (älteste Charge des Futtermittels zuerst), Verwurf mindert den Bestand ohne als gefüttert zu zählen,
// Inventur setzt den gezählten Bestand. Stornierte Einträge zählen nicht.

import { effectiveFeedings } from './events.js';
import { berlinDayStart, supplementSummary, supplementUse } from './supplements.js';
import { levelPoints, consumptionSegments, currentUse, lastActualUse } from './consumption.js';
import { feedDmTimeline, dmForFeeding } from './dm.js';
import { feedingGroupShares } from './unloading.js';

/** Keine ausgeschlossenen Chargen @type {Set<string>} */
const NO_EXCLUSIONS = new Set();

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {import('./types.js').Feed} Feed */

const EPS = 1e-6;
const DAY_MS = 86_400_000;

/**
 * @typedef {Object} BatchStock
 * @property {string} id
 * @property {string} feedId
 * @property {string} storageId
 * @property {string} storedAt
 * @property {number} storedFmKg
 * @property {number} [count] Stückzahl, z. B. Ballen
 * @property {number} [dmFraction] TS-Gehalt der Charge, sonst der des Futtermittels
 * @property {number} [pricePerT] € je t FM, wie eingegeben
 * @property {number} [pricePerTDm] € je t TM, wie eingegeben (statt `pricePerT`)
 * @property {boolean} [priceProvisional]
 * @property {string} [note]
 * @property {number} fedFmKg
 * @property {number} discardedFmKg
 * @property {number} usedFmKg Verbrauch ohne Futteraufnahme (Rest zwischen zwei Ständen)
 * @property {number} [movedFmKg] in ein anderes Lager umgelagert
 * @property {string} [movedFrom] Charge, aus der diese umgelagert wurde
 * @property {number} inventoryDiffFmKg gezählt minus berechnet, aufsummiert
 * @property {number} remainingFmKg FM zur Anzeige: Rest-TM ÷ aktueller TS-Gehalt
 * @property {number} remainingDmKg führend
 * @property {number} refDmFraction Bezugs-TS: TS der Charge, sonst des Futtermittels zum Einlagerungszeitpunkt
 * @property {true} [dmUnknown] ohne bekannten TS-Gehalt: Es zählt nur die FM, der Bezugs-TS 1 ist dann bloß ein Platzhalter und die TM des Bestands steht auf 0
 * @property {number} storedDmKg
 * @property {number} fedDmKg
 * @property {number} discardedDmKg
 * @property {number} usedDmKg
 * @property {number} [movedDmKg]
 * @property {number} inventoryDiffDmKg
 * @property {boolean} empty
 */

/**
 * Verbrauch einer Fütterung in kg FM je Futtermittel (aus allen Waageneingaben).
 * @param {any} payload Inhalt eines Ereignisses feeding.completed
 * @returns {Record<string, number>}
 */
export function feedingConsumption(payload) {
  /** @type {Record<string, string>} */
  const feedOfItem = Object.fromEntries((payload.items ?? []).filter((i) => i.feedId).map((i) => [i.itemId, i.feedId]));
  /** @type {Record<string, number>} */
  const result = {};
  for (const step of payload.steps ?? []) {
    if (step.kind !== 'load') continue;
    for (const r of step.readings ?? []) {
      const feedId = r.feedId ?? feedOfItem[step.itemId];
      if (!feedId) continue;
      result[feedId] = (result[feedId] ?? 0) + (r.fmKg ?? 0);
    }
  }
  return result;
}

/**
 * Verbrauch ohne Futteraufnahme (Heu, Einstreu, Lockfutter): gewogene Fütterungen zählen zur Futteraufnahme und buchen
 * ab (ab dem ersten Stand vom offenen Ballen bzw. Stand); den übrigen Verbrauch rechnet die App aus den Ständen.
 * @param {any} feed
 */
export const levelTracked = (feed) => !!feed?.consumption && feed.stockTracked !== false;

/** @param {OmrEvent} a @param {OmrEvent} b */
const chronological = (a, b) =>
  a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** Einmal angelegt: Das Anlegen ist teuer, localDate läuft je Auswertung tausendfach */
const DATE_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' });

/** Datum je Viertelstunde: Innerhalb einer Viertelstunde wechselt es nie, das Formatieren ist teuer @type {Map<number, string>} */
const dateCache = new Map();

/** Datum (YYYY-MM-DD) in Europe/Berlin @param {number} ms */
export const localDate = (ms) => {
  const slot = Math.floor(ms / 900_000);
  let date = dateCache.get(slot);
  if (date === undefined) { date = DATE_FORMAT.format(new Date(ms)); dateCache.set(slot, date); }
  return date;
};

/**
 * Leer-Datum in Europe/Berlin; null, wenn der Bestand über 100 Jahre reicht (winziger Verbrauch, kein sinnvolles Datum).
 * @param {number} startMs @param {number} daysLeft @returns {string|null}
 */
export const emptyDate = (startMs, daysLeft) => (daysLeft <= 36_500 ? localDate(startMs + daysLeft * DAY_MS) : null);

/** IDs stornierter Ereignisse @param {OmrEvent[]} events */
export function voidedIds(events) {
  const ids = new Set();
  for (const e of events) {
    if (e.type === 'entry.voided') ids.add(e.payload.eventId);
    if (e.type === 'feeding.voided') ids.add(e.payload.feedingId);
  }
  return ids;
}

/**
 * Korrigierte Einlagerungszeitpunkte: je Charge die zuletzt erfasste, nicht stornierte Korrektur.
 * @param {OmrEvent[]} events
 * @returns {Map<string, string>}
 */
export function correctedStoredAt(events) {
  const voided = voidedIds(events);
  /** @type {Map<string, string>} */
  const out = new Map();
  const list = events.filter((e) => e.type === 'batch.corrected' && !voided.has(e.id) && e.payload.storedAt)
    .sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : 1));
  for (const e of list) out.set(e.payload.batchId, e.payload.storedAt);
  return out;
}

/**
 * Eingelagerte Menge von Ballen-Chargen mit geschätztem Gewicht, für die später ein Ballengewicht gesetzt wurde: schon
 * vorgelegte Ballen mit ihrem gebuchten Gewicht, alle übrigen mit dem gesetzten. Beim Einlagern gewogene bleiben.
 * @param {OmrEvent[]} events @param {ReturnType<typeof effectiveFeedings>} feedings @param {Set<string>} voided
 * @returns {Map<string, number>} kg FM je Charge
 */
function storedByBaleWeight(events, feedings, voided) {
  /** @type {Map<string, number>} */
  const weights = new Map();
  for (const e of events) if (e.type === 'batch.baleWeightSet' && !voided.has(e.id) && e.payload.kgPerBale > 0) weights.set(e.payload.batchId, e.payload.kgPerBale);
  /** @type {Map<string, number>} */
  const out = new Map();
  if (!weights.size) return out;
  for (const e of events) {
    const kg = weights.get(e.id);
    if (e.type === 'batch.stored' && kg && e.payload.count > 0 && e.payload.balesWeighed !== true) out.set(e.id, e.payload.count * kg);
  }
  for (const f of feedings) {
    for (const b of f.payload.bales ?? []) {
      const sum = out.get(b.batchId);
      if (sum !== undefined && b.kgPerBale > 0) out.set(b.batchId, sum + b.count * (b.kgPerBale - /** @type {number} */ (weights.get(b.batchId))));
    }
  }
  return out;
}

/** @typedef {{feeds: Record<string, Feed & {archived?:boolean}>, storages: Record<string, {id:string, name:string}>, asOf: string, rangeDays?: number}} StockOptions */

/**
 * Lagerbestände zum Stichtag.
 * @param {OmrEvent[]} events @param {StockOptions} options
 */
export const computeStock = (events, options) => bookStock(prepareStock(events), options);

/** Was für jeden Stichtag gleich ist @param {OmrEvent[]} events */
function prepareStock(events) {
  const voided = voidedIds(events);
  // Fütterungen in ihrer gültigen (ggf. korrigierten) Fassung
  const feedings = effectiveFeedings(events);
  const effective = new Map(feedings.map((f) => [f.id, f]));
  const storedFm = storedByBaleWeight(events, feedings, voided);
  // Zurückdatierte Einlagerungen gelten ab dem korrigierten Zeitpunkt
  const storedAt = correctedStoredAt(events);
  const movements = events
    .filter((e) => ['batch.stored', 'batch.priceChanged', 'batch.moved', 'feeding.completed', 'discard.recorded', 'inventory.counted'].includes(e.type))
    .filter((e) => !voided.has(e.id))
    .map((e) => { const f = e.type === 'feeding.completed' ? effective.get(e.id) : undefined; return f ? { ...e, occurredAt: f.occurredAt, payload: f.payload } : e; })
    .map((e) => (e.type === 'batch.stored' && storedAt.has(e.id) ? { ...e, occurredAt: /** @type {string} */ (storedAt.get(e.id)) } : e))
    .map((e) => (storedFm.has(e.id) ? { ...e, payload: { ...e.payload, fmKg: storedFm.get(e.id) } } : e));
  /** @type {Map<string, ReturnType<typeof levelPoints>>} */
  const levels = new Map();
  return {
    events, movements,
    dmTimeline: feedDmTimeline(events),
    dmMeasurements: events.filter((e) => e.type === 'dm.measured' && !voided.has(e.id)),
    /** Stände eines Futtermittels @param {string} feedId @param {Record<string, any>} feeds */
    levelsOf: (feedId, feeds) => levels.get(feedId) ?? /** @type {any} */ (levels.set(feedId, levelPoints(events, feedId, { feeds })).get(feedId)),
  };
}

/**
 * Bestand weniger Futtermittel zu vielen Zeitpunkten, für Verläufe: dieselbe Rechnung wie `computeStock`, aber nur mit den Bewegungen,
 * die diese Futtermittel betreffen. Bei Lagern mit Entnahme „nacheinander“ gehören alle Futtermittel des Lagers dazu, weil sie sich
 * gegenseitig sperren.
 * @param {OmrEvent[]} events
 * @param {{feeds: StockOptions['feeds'], storages: StockOptions['storages'], feedIds: string[], at: string[]}} options at = Zeitpunkte
 * @returns {Record<string, {remainingFmKg:number, remainingDmKg:number}>[]} je Zeitpunkt; ohne Charge fehlt das Futtermittel
 */
export function stockHistory(events, { feeds, storages, feedIds, at }) {
  const prep = prepareStock(events);
  /** @type {Map<string, string>} */
  const feedOfBatch = new Map(prep.movements.filter((e) => e.type === 'batch.stored').map((e) => [e.id, e.payload.feedId]));
  const moves = prep.movements.filter((e) => e.type === 'batch.moved').sort(chronological);
  for (const e of moves) { const f = feedOfBatch.get(e.payload.batchId); if (f) feedOfBatch.set(e.id, f); }
  /** Futtermittel je Lager mit Entnahme „nacheinander“ @type {Map<string, Set<string>>} */
  const chains = new Map();
  for (const e of prep.movements) {
    const storageId = e.type === 'batch.stored' ? e.payload.storageId : e.type === 'batch.moved' ? e.payload.toStorageId : undefined;
    const feedId = feedOfBatch.get(e.id);
    if (storageId && feedId && withdrawalMode(storages[storageId]) === 'sequential') (chains.get(storageId) ?? chains.set(storageId, new Set()).get(storageId))?.add(feedId);
  }
  const only = new Set(feedIds);
  for (let size = 0; size !== only.size;) {
    size = only.size;
    for (const set of chains.values()) if ([...set].some((f) => only.has(f))) set.forEach((f) => only.add(f));
  }
  const concerns = (/** @type {OmrEvent} */ e) => {
    const p = e.payload;
    if (e.type === 'feeding.completed') return Object.keys(feedingConsumption(p)).some((id) => only.has(id) || p.feeds?.[id]?.components?.some((/** @type {any} */ c) => only.has(c.feedId)));
    const feedId = e.type === 'batch.stored' || (e.type === 'discard.recorded' && !p.batchId) ? p.feedId : feedOfBatch.get(p.batchId);
    return feedId === undefined || only.has(feedId) || only.has(p.feedId);
  };
  const supplied = (/** @type {OmrEvent} */ e) => (e.type === 'supplement.consumed' ? only.has(e.payload.feedId)
    : e.type === 'masterdata.changed' && e.payload.entity === 'ration' && e.payload.changes.some((/** @type {any} */ c) => c.field === 'supplements' && Array.isArray(c.to) && c.to.some((/** @type {any} */ s) => only.has(s.feedId))));
  const own = { ...prep, movements: prep.movements.filter(concerns) };
  const supplements = events.some(supplied);
  return at.map((asOf) => bookStock(own, { feeds, storages, asOf }, { feedIds: only, supplements }));
}

/**
 * @param {ReturnType<typeof prepareStock>} prep @param {StockOptions} options
 * @param {{feedIds:Set<string>, supplements:boolean}} [part] nur diese Futtermittel rechnen und nur ihren Bestand zurückgeben
 *   (supplements: kommen sie in einer Zufütterung vor?)
 */
function bookStock({ events, movements, dmTimeline, dmMeasurements, levelsOf }, { feeds, storages, asOf, rangeDays = 7 }, part) {
  // TS-Gehalt zu einem Zeitpunkt: je Futtermittel aus den Stammdaten-Änderungen, sonst der aktuelle
  const feedDm = (/** @type {string} */ feedId, /** @type {string} */ at) => dmTimeline(feedId, at, feeds[feedId]?.dmFraction);
  const tracked = (feedId) => feeds[feedId]?.stockTracked !== false;
  const skipped = (/** @type {string} */ feedId) => !!part && !part.feedIds.has(feedId);
  const relevant = movements.filter((e) => e.occurredAt <= asOf);
  // Zufütterung (Station, von Hand): geschätzt aus der Ration oder als Ist-Wert, je Tagesabschnitt (gebucht zu
  // dessen Beginn; Abschnitte enden spätestens am Stichtag)
  // Anteilig über die Zeit: ein Abschnitt wird an Einlagerung, Umlagerung, Verwurf und Inventur desselben
  // Futtermittels geteilt, damit jeder Teil vom Bestand dieses Zeitpunkts abgeht.
  const feedOfBatch = new Map(relevant.filter((e) => e.type === 'batch.stored').map((e) => [e.id, e.payload.feedId]));
  /** @type {Map<string, number[]>} */
  const cuts = new Map();
  for (const e of relevant) {
    const feedId = e.type === 'batch.stored' || e.type === 'discard.recorded' ? e.payload.feedId
      : e.type === 'batch.moved' || e.type === 'inventory.counted' ? feedOfBatch.get(e.payload.batchId) : undefined;
    if (feedId) (cuts.get(feedId) ?? cuts.set(feedId, []).get(feedId))?.push(Date.parse(e.occurredAt));
  }
  if (!part || part.supplements) supplementUse(events, { asOf }).supplements.forEach((c, k) => {
    if (skipped(c.feedId)) return;
    const a = Date.parse(c.start);
    const b = Date.parse(c.at);
    const inner = [...new Set((cuts.get(c.feedId) ?? []).filter((t) => t > a && t < b))].sort((x, y) => x - y);
    const bounds = [a, ...inner, b];
    for (let i = 0; i + 1 < bounds.length; i += 1) {
      const share = b > a ? (bounds[i + 1] - bounds[i]) / (b - a) : 1;
      const start = new Date(bounds[i]).toISOString();
      // Ein Teil, der an einer Einlagerung oder Inventur beginnt, kommt nach ihr
      const recordedAt = i === 0 ? c.start : '9999-12-31T23:59:59.999Z';
      const payload = i === 0 && inner.length === 0 ? c : { ...c, start, at: new Date(bounds[i + 1]).toISOString(), fmKg: c.fmKg * share, dmKg: c.dmKg * share };
      relevant.push({ id: `@supplement:${k}:${i}`, type: 'supplement.use', schemaVersion: 1, deviceId: '', occurredAt: start, recordedAt, payload });
    }
  });
  // Verbrauch ohne Futteraufnahme: Stände als eigene Punkte in der Zeitfolge (ab dem ersten gilt der Stand als Bestand)
  /** @type {Set<string>} */
  const standFeeds = new Set();
  for (const feedId of Object.keys(feeds)) {
    if (skipped(feedId) || !levelTracked(feeds[feedId])) continue;
    const points = levelsOf(feedId, feeds).filter((pt) => pt.at <= asOf);
    if (!points.length) continue;
    standFeeds.add(feedId);
    for (const pt of points) {
      const source = events.find((x) => x.id === pt.eventId);
      relevant.push({ id: `@level:${pt.eventId}`, type: 'level.point', schemaVersion: 1, deviceId: '', occurredAt: pt.at, recordedAt: source?.recordedAt ?? pt.at, payload: { feedId, ...pt } });
    }
  }
  relevant.sort(chronological);

  /** @type {Record<string, BatchStock>} */
  const batches = {};
  /**
   * TS-Gehalt, mit dem eine Fütterung ein Futtermittel abbucht: aus den Waageneingaben (TM ÷ FM), sonst der mit der
   * Fütterung gespeicherte; eine rückwirkende TS-Messung gilt wie in den Auswertungen.
   * @param {OmrEvent} e @param {string} feedId
   */
  const feedingDm = (e, feedId) => {
    const p = e.payload;
    let fm = 0; let dm = 0; let complete = true;
    const feedOfItem = Object.fromEntries((p.items ?? []).filter((/** @type {any} */ i) => i.feedId).map((/** @type {any} */ i) => [i.itemId, i.feedId]));
    for (const step of p.steps ?? []) {
      if (step.kind !== 'load') continue;
      for (const r of step.readings ?? []) {
        if ((r.feedId ?? feedOfItem[step.itemId]) !== feedId || !(r.fmKg > 0)) continue;
        fm += r.fmKg;
        if (Number.isFinite(r.dmKg)) dm += r.dmKg; else complete = false;
      }
    }
    const stored = complete && fm > EPS && dm > EPS ? dm / fm : p.feeds?.[feedId]?.dmFraction;
    const ts = dmForFeeding(dmMeasurements, feedId, e.occurredAt, stored);
    return ts.adjusted ? ts.dmFraction : stored;
  };
  /** @type {Record<string, {unbookedFmKg:number, unbooked:{at:string, fmKg:number}[], preStockFmKg:number, preStock:{at:string, fmKg:number}[], consumedFmKg:{at:string, fmKg:number, until?:string|null}[]}>} */
  const feedInfo = {};
  /** Entnahmen je Lagerort mit Zeitpunkt (Reichweite, Lagerdichte aus Silomaßen) @type {Record<string, {at:string, fmKg:number, dmKg:number}[]>} */
  const withdrawals = {};
  /** @type {{code:'noStock'|'blockedBySequence'|'noBatchForDiscard', feedId:string, fmKg:number, at:string}[]} */
  const warnings = [];
  /** Inventurdifferenzen mit Zeitpunkt (für Auswertungen) @type {{at:string, batchId:string, feedId:string, diffFmKg:number, diffDmKg:number}[]} */
  const inventoryLog = [];
  const infoOf = (feedId) => (feedInfo[feedId] ??= { unbookedFmKg: 0, unbooked: [], consumedFmKg: [], preStockFmKg: 0, preStock: [] });
  /**
   * Menge ohne Bestand vermerken. Vor der ersten Charge des Futtermittels ist es Altbestand (Futter, das schon vor
   * Beginn der Lagerführung da war): zählt für den Verbrauch, ohne Warnung. Danach fehlt eine Einlagerung.
   * @param {string} feedId @param {number} fmKg @param {string} at @param {boolean} warn @param {number} [dmFraction] TS der Fütterung
   */
  const noStock = (feedId, fmKg, at, warn, dmFraction) => {
    const info = infoOf(feedId);
    logCost(feedId, null, fmKg, at, dmFraction > 0 ? fmKg * /** @type {number} */ (dmFraction) : undefined);
    if (!storedFeeds.has(feedId)) {
      info.preStockFmKg += fmKg;
      info.preStock.push({ at, fmKg });
      return;
    }
    info.unbookedFmKg += fmKg;
    info.unbooked.push({ at, fmKg });
    if (warn) warnings.push({ code: blocked(feedId) ? 'blockedBySequence' : 'noStock', feedId, fmKg, at });
  };
  // Bis wann reicht die Entnahme des gerade verarbeiteten Ereignisses? Fütterung: ihre Stunden (ohne feste Dauer bis
  // zum Stichtag), Zufütterung: ihr Tagesabschnitt, Verwurf: gar nicht. Für den Verbrauch je Tag.
  /** @type {string|null} */
  let coverUntil = null;
  /** Wer von der Entnahme frisst: Gruppen einer Fütterung bzw. Gruppe der Zufütterung @type {{kind:'feeding'|'supplement'|'discard'|'consumption', parts?:any[], groupId?:string}} */
  let eater = { kind: 'consumption' };
  /**
   * Abbuchungen mit Quelle und Charge, für die Futterkosten (Preis der Charge × Menge)
   * @type {{sourceId:string, kind:'feeding'|'supplement'|'discard'|'consumption', feedId:string, batchId:string|null, fmKg:number, dmKg?:number, at:string, groupId?:string}[]}
   */
  const costLog = [];
  /** Quelle der gerade gebuchten Entnahme @type {{sourceId:string, kind:'feeding'|'supplement'|'discard'|'consumption', groupId?:string}|null} */
  let source = null;
  /** @param {string} feedId @param {string|null} batchId @param {number} fmKg @param {string} at @param {number} [dmKg] */
  const logCost = (feedId, batchId, fmKg, at, dmKg) => {
    if (source && fmKg > EPS) costLog.push({ ...source, feedId, batchId, fmKg, ...(dmKg !== undefined ? { dmKg } : {}), at });
  };
  // Vorlagen nach Bedarf (ohne Stunden) reichen, bis alle ihre Gruppen wieder etwas bekommen; ohne nächste Vorlage
  // laufen sie noch (Ende unbekannt).
  const feedingsInOrder = relevant.filter((e) => e.type === 'feeding.completed');
  const groupsOf = (/** @type {any} */ p) => (p.groups?.length ? p.groups.map((/** @type {any} */ g) => g.groupId) : p.groupId ? [p.groupId] : []);
  /** Fütterungszeiten je Gruppe, älteste zuerst @type {Map<string, string[]>} */
  const timesOfGroup = new Map();
  for (const f of feedingsInOrder) for (const g of new Set(groupsOf(f.payload))) (timesOfGroup.get(g) ?? timesOfGroup.set(g, []).get(g))?.push(f.occurredAt);
  /** Nächste Fütterung einer Gruppe nach einem Zeitpunkt @param {string} groupId @param {string} at @returns {string|undefined} */
  const nextFeedingAt = (groupId, at) => {
    const times = timesOfGroup.get(groupId) ?? [];
    let lo = 0;
    for (let hi = times.length; lo < hi;) { const mid = (lo + hi) >> 1; if (times[mid] > at) hi = mid; else lo = mid + 1; }
    return times[lo];
  };
  /** @type {Map<string, string|null>} */
  const openEndUntil = new Map();
  for (const f of feedingsInOrder) {
    if (!(f.payload.openEnded || f.payload.hours === null)) continue;
    const groups = groupsOf(f.payload);
    const nexts = groups.map((g) => nextFeedingAt(g, f.occurredAt));
    openEndUntil.set(f.id, groups.length && nexts.every(Boolean) ? /** @type {string} */ (nexts.sort().at(-1)) : null);
  }

  /**
   * Anteil und Ende einer Fütterung je Gruppe, für den Verbrauch austauschbarer Futtermittel (`combineRanges`): Vorlagen
   * nach Bedarf bis zur nächsten Vorlage dieser Gruppe (null: läuft noch), sonst ihre Stunden.
   * @param {any} e @returns {{groupId:string, name:string, share:number, until:string|null}[]}
   */
  const groupPartsOf = (e) => {
    const p = e.payload;
    const shares = feedingGroupShares(p);
    const sum = shares.reduce((s, x) => s + x.share, 0);
    if (!(sum > 0)) return [];
    const onDemand = p.openEnded || p.hours === null;
    return shares.map((x) => ({
      groupId: /** @type {string} */ (x.groupId), name: x.groupName, share: x.share / sum,
      until: onDemand ? nextFeedingAt(/** @type {string} */ (x.groupId), e.occurredAt) ?? null
        : new Date(Date.parse(e.occurredAt) + (x.hours ?? p.hours ?? 24) * 3600_000).toISOString(),
    }));
  };

  const byAge = (a, b) => (a.storedAt < b.storedAt ? -1 : a.storedAt > b.storedAt ? 1 : a.id < b.id ? -1 : 1);
  /** Futtermittel, von denen schon eine Charge eingelagert wurde @type {Set<string>} */
  const storedFeeds = new Set();
  /** Chargen mit Bestand je Lager, älteste zuerst: Leere sammeln sich über die Jahre an und bremsen sonst jede Entnahme @type {Map<string, BatchStock[]>} */
  const openByStorage = new Map();
  /** Charge nach einer Änderung ihres Bestands ein- oder austragen @param {BatchStock} b */
  const trackOpen = (b) => {
    const list = openByStorage.get(b.storageId) ?? [];
    const i = list.indexOf(b);
    if (b.remainingFmKg > 0 ? i >= 0 : i < 0) return;
    if (i >= 0) list.splice(i, 1);
    else { const at = list.findIndex((x) => byAge(b, x) < 0); list.splice(at < 0 ? list.length : at, 0, b); }
    openByStorage.set(b.storageId, list);
  };
  /** Neue Charge aufnehmen @param {BatchStock} b */
  const addBatch = (b) => { batches[b.id] = b; storedFeeds.add(b.feedId); trackOpen(b); };
  /** Chargen mit Bestand eines Lagers in seiner Entnahme-Reihenfolge (FIFO oder LIFO) @param {string} storageId */
  const storageSeq = (storageId) => {
    const list = (openByStorage.get(storageId) ?? []).filter((x) => x.remainingFmKg > EPS);
    return batchOrder(storages[storageId]) === 'lifo' ? list.reverse() : list;
  };
  /** Entnehmbare Chargen eines Lagers: bei „nacheinander“ nur die erste (nach seiner Reihenfolge) @param {string} storageId */
  const availableIn = (storageId) => { const seq = storageSeq(storageId); return withdrawalMode(storages[storageId]) === 'sequential' ? seq.slice(0, 1) : seq; };
  /**
   * Entnehmbare Chargen eines Futtermittels in Entnahme-Reihenfolge: je Lager nach dessen Reihenfolge, über die Lager
   * hinweg zuerst das Lager, dessen nächste Charge am ältesten ist (bei reinem FIFO = älteste Charge zuerst).
   * @param {string} feedId @param {string} [storageId]
   */
  const fifo = (feedId, storageId, excluded = NO_EXCLUSIONS) => {
    const queues = (storageId ? [storageId] : [...openByStorage.keys()])
      .map((s) => availableIn(s).filter((b) => b.feedId === feedId && !excluded.has(b.id))).filter((q) => q.length);
    if (queues.length < 2) return queues[0] ?? [];
    /** @type {BatchStock[]} */
    const out = [];
    while (queues.some((q) => q.length)) {
      const next = queues.filter((q) => q.length).sort((a, b) => byAge(a[0], b[0]))[0];
      out.push(/** @type {BatchStock} */ (next.shift()));
    }
    return out;
  };
  /** Gibt es Bestand, der nur wegen „nacheinander“ gesperrt ist? @param {string} feedId */
  const blocked = (feedId) => [...openByStorage.keys()].some((s) => { const free = availableIn(s); return storageSeq(s).some((b) => b.feedId === feedId && !free.includes(b)); });

  /**
   * Menge nach FIFO entnehmen. Gibt den Rest zurück, für den kein Bestand da war.
   * @param {string} feedId @param {number} fmKg @param {'fedFmKg'|'discardedFmKg'|'usedFmKg'} field @param {string} at @param {string} [storageId]
   * @param {number} [dmFraction] TS-Gehalt bei der Entnahme (Fütterung), sonst der Charge bzw. des Futtermittels
   * @param {Set<string>} [excluded] für die Ration ausgeschlossene Chargen
   */
  const take = (feedId, fmKg, field, at, storageId, dmFraction, excluded) => {
    let rest = fmKg;
    // Bei „nacheinander“ wird die nächste Charge erst frei, wenn die vorige leer ist: deshalb weiter, solange etwas abgeht
    for (let before = Infinity; rest > EPS && rest < before;) {
      before = rest;
      for (const b of fifo(feedId, storageId, excluded)) {
        if (rest <= EPS) break;
        rest -= deduct(b, rest, field, at, dmFraction);
      }
    }
    return rest > EPS ? rest : 0;
  };

  /** TS-Gehalt einer Bewegung der Charge zu einem Zeitpunkt: der eigene der Charge, sonst des Futtermittels damals; TM unbekannt: 1, gerechnet wird in FM @param {BatchStock} b @param {string} at */
  const dmAt = (b, at) => (b.dmUnknown ? 1 : b.dmFraction ?? feedDm(b.feedId, at) ?? b.refDmFraction);
  /** TM der Charge setzen; FM hält während der Rechnung den Bestand beim Bezugs-TS (Reihenfolge, Grenzen) @param {BatchStock} b @param {number} dmKg */
  const setDm = (b, dmKg) => {
    b.remainingDmKg = dmKg > EPS * b.refDmFraction ? dmKg : 0;
    b.remainingFmKg = b.remainingDmKg / b.refDmFraction;
    trackOpen(b);
  };
  /** @type {Record<string, 'fedDmKg'|'discardedDmKg'|'usedDmKg'>} */
  const DM_FIELD = { fedFmKg: 'fedDmKg', discardedFmKg: 'discardedDmKg', usedFmKg: 'usedDmKg' };
  /**
   * Höchstens fmKg (FM beim TS dieser Bewegung) von einer Charge abbuchen, in TM. Gibt die abgebuchte FM zurück.
   * @param {BatchStock} b @param {number} fmKg @param {'fedFmKg'|'discardedFmKg'|'usedFmKg'} field @param {string} at
   * @param {number} [dmFraction] TS der Bewegung (Fütterung), sonst der Charge zu diesem Zeitpunkt; 'ref' = Bezugs-TS
   */
  const deduct = (b, fmKg, field, at, dmFraction) => {
    const dmf = b.dmUnknown ? 1 : /** @type {any} */ (dmFraction) === 'ref' ? b.refDmFraction : dmFraction > 0 ? /** @type {number} */ (dmFraction) : dmAt(b, at);
    const amount = Math.min(fmKg, b.remainingDmKg / dmf);
    if (!(amount > EPS)) return 0;
    b[field] += amount;
    // TM unbekannt: Der TS der Fütterung gilt für das Gefressene, nicht für den Bestand
    const own = !b.dmUnknown ? dmf : typeof dmFraction === 'number' && dmFraction > 0 ? dmFraction : undefined;
    b[DM_FIELD[field]] += amount * (own ?? 0);
    setDm(b, b.remainingDmKg - amount * dmf);
    withdraw(b, at, amount, own);
    return amount;
  };

  /** Entnahme für Reichweite und Lagerdichte vermerken @param {BatchStock} b @param {string} at @param {number} fmKg @param {number|undefined} dmFraction undefined = unbekannt */
  const withdraw = (b, at, fmKg, dmFraction) => {
    logCost(b.feedId, b.id, fmKg, at, dmFraction === undefined ? undefined : fmKg * dmFraction);
    (withdrawals[b.storageId] ??= []).push({ at, fmKg, dmKg: fmKg * (dmFraction ?? 0), until: coverUntil ?? at, ...(coverUntil === null ? { running: true } : {}), ...eater });
  };

  /** Stände, Zu- und Abgänge je Futtermittel mit Stand @type {Record<string, {last:{at:string, fmKg:number}|null, points:any[], inflows:{at:string, fmKg:number}[], outflows:{at:string, fmKg:number}[], feedings:{at:string, fmKg:number}[], openBatchId?:string, open?:{batchId:string, kgPerBale:number, fraction:number, at:string}}>} */
  const levelState = {};
  const stateOf = (/** @type {string} */ feedId) => (levelState[feedId] ??= { last: null, points: [], inflows: [], outflows: [], feedings: [] });
  /** Menge für die Abschnittsrechnung vermerken: whole = ganze Ballen / Verwurf (Abgang), sonst Fütterungsanteil */
  const noteFlow = (/** @type {string} */ feedId, /** @type {number} */ fmKg, /** @type {string} */ at, whole = false) => {
    if (standFeeds.has(feedId)) (whole ? stateOf(feedId).outflows : stateOf(feedId).feedings).push({ at, fmKg });
  };
  const feedTotal = (/** @type {string} */ feedId) => Object.values(batches).filter((b) => b.feedId === feedId).reduce((sum, b) => sum + b.remainingFmKg, 0);
  /** Rest ohne Futteraufnahme zwischen zwei Zeitpunkten buchen: je Tag ein Teil, zuerst vom offenen Ballen, sonst FIFO */
  const bookUsed = (/** @type {string} */ feedId, /** @type {number} */ kg, /** @type {string} */ fromAt, /** @type {string} */ toAt) => {
    if (!(kg > EPS)) return;
    const a = Date.parse(fromAt);
    const span = Math.max(0, Date.parse(toAt) - a);
    const n = Math.max(1, Math.ceil(span / DAY_MS - 1e-9));
    const openId = stateOf(feedId).openBatchId;
    for (let i = 0; i < n; i += 1) {
      const at = new Date(a + (span * (i + 0.5)) / n).toISOString();
      coverUntil = new Date(a + (span * (i + 1)) / n).toISOString();
      source = { sourceId: `@consumption:${feedId}:${toAt}`, kind: 'consumption' };
      eater = { kind: 'consumption' };
      let part = kg / n;
      const chosen = openId ? batches[openId] : undefined;
      if (chosen && chosen.feedId === feedId && chosen.remainingFmKg > EPS) part -= deduct(chosen, part, 'usedFmKg', at, /** @type {any} */ ('ref'));
      if (part > EPS) take(feedId, part, 'usedFmKg', at, undefined, /** @type {any} */ ('ref'));
    }
  };
  /** Stand zu einem Zeitpunkt: den Rest seit dem vorigen Stand buchen, dann gilt der Stand als Bestand (Regel 4) */
  const standAt = (/** @type {string} */ feedId, /** @type {string} */ at, /** @type {number} */ standKg, /** @type {any} */ pt) => {
    const st = stateOf(feedId);
    if (st.last) bookUsed(feedId, Math.max(0, feedTotal(feedId) - standKg), st.last.at, at);
    const diff = standKg - feedTotal(feedId);
    if (Math.abs(diff) > EPS) {
      const list = Object.values(batches).filter((b) => b.feedId === feedId).sort(byAge);
      if (diff > 0 && list.length) {
        const b = list[list.length - 1];
        setDm(b, b.remainingDmKg + diff * b.refDmFraction);
        b.inventoryDiffFmKg += diff;
        b.inventoryDiffDmKg += diff * b.refDmFraction;
      } else if (diff < 0) {
        let rest = -diff;
        for (const b of list) {
          const amount = Math.min(rest, b.remainingFmKg);
          setDm(b, b.remainingDmKg - amount * b.refDmFraction);
          b.inventoryDiffFmKg -= amount;
          b.inventoryDiffDmKg -= amount * b.refDmFraction;
          rest -= amount;
          if (rest <= EPS) break;
        }
      }
    }
    st.last = { at, fmKg: standKg };
    st.points.push({ at, fmKg: standKg, kind: pt.kind });
    if (pt.kind === 'open') st.openBatchId = pt.batchId;
    if (pt.openFraction !== undefined) st.open = { batchId: pt.batchId ?? st.openBatchId, kgPerBale: pt.kgPerBale, fraction: pt.openFraction, at };
  };

  for (const e of relevant) {
    const p = e.payload;
    source = e.type === 'feeding.completed' ? { sourceId: e.id, kind: 'feeding' }
      : e.type === 'supplement.use' ? { sourceId: e.id, kind: 'supplement', ...(p.groupId ? { groupId: p.groupId } : {}) }
        : e.type === 'discard.recorded' ? { sourceId: e.id, kind: 'discard' } : null;
    coverUntil = e.type === 'feeding.completed'
      ? (p.openEnded || p.hours === null ? openEndUntil.get(e.id) ?? null : new Date(Date.parse(e.occurredAt) + (p.hours ?? 24) * 3600_000).toISOString())
      : e.type === 'supplement.use' ? p.at ?? e.occurredAt : e.occurredAt;
    if (e.type === 'batch.stored') {
      if (standFeeds.has(p.feedId)) stateOf(p.feedId).inflows.push({ at: e.occurredAt, fmKg: p.fmKg });
      // Bezugs-TS: der eigene der Charge, sonst der des Futtermittels zum Einlagerungszeitpunkt (ohne TS: 1, TM unbekannt)
      const known = p.dmFraction > 0 ? p.dmFraction : feedDm(p.feedId, e.occurredAt);
      const ref = known > 0 ? /** @type {number} */ (known) : 1;
      addBatch({
        id: e.id, feedId: p.feedId, storageId: p.storageId, storedAt: e.occurredAt, storedFmKg: p.fmKg,
        count: p.count, dmFraction: p.dmFraction, pricePerT: p.pricePerT, pricePerTDm: p.pricePerTDm, priceProvisional: p.priceProvisional, note: p.note,
        fedFmKg: 0, discardedFmKg: 0, usedFmKg: 0, inventoryDiffFmKg: 0, remainingFmKg: p.fmKg, remainingDmKg: p.fmKg * ref, empty: false, ...(known > 0 ? {} : { dmUnknown: /** @type {const} */ (true) }),
        refDmFraction: ref, storedDmKg: p.fmKg * ref, fedDmKg: 0, discardedDmKg: 0, usedDmKg: 0, inventoryDiffDmKg: 0,
      });
    } else if (e.type === 'batch.moved') {
      // Umlagern: Teil der Charge wird eine eigene Charge im anderen Lager, mit Alter, Preis und TS der alten
      const from = batches[p.batchId];
      // Menge in TM: angegeben, sonst FM mit dem TS der Charge zu diesem Zeitpunkt; höchstens der Bestand
      const dmKg = from ? Math.min(p.dmKg > 0 && !from.dmUnknown ? p.dmKg : p.fmKg * dmAt(from, e.occurredAt), from.remainingDmKg) : 0;
      if (from && dmKg > EPS) {
        const kg = dmKg / dmAt(from, e.occurredAt);
        from.movedFmKg = (from.movedFmKg ?? 0) + kg;
        from.movedDmKg = (from.movedDmKg ?? 0) + dmKg;
        const whole = Math.abs(dmKg - from.storedDmKg) < EPS;
        setDm(from, from.remainingDmKg - dmKg);
        addBatch({
          ...from, id: e.id, storageId: p.toStorageId, storedFmKg: dmKg / from.refDmFraction, storedDmKg: dmKg, count: whole ? from.count : undefined, movedFrom: from.id,
          note: from.note, fedFmKg: 0, discardedFmKg: 0, usedFmKg: 0, inventoryDiffFmKg: 0, movedFmKg: 0, empty: false,
          fedDmKg: 0, discardedDmKg: 0, usedDmKg: 0, inventoryDiffDmKg: 0, movedDmKg: 0, remainingFmKg: 0, remainingDmKg: 0,
        });
        setDm(batches[e.id], dmKg);
      }
    } else if (e.type === 'batch.priceChanged') {
      const b = batches[p.batchId];
      if (b) { b.pricePerT = p.pricePerT; b.pricePerTDm = p.pricePerTDm; b.priceProvisional = p.provisional; }
    } else if (e.type === 'feeding.completed') {
      const parts = groupPartsOf(e);
      eater = { kind: 'feeding', parts };
      const excluded = p.excludedBatchIds?.length ? new Set(/** @type {string[]} */ (p.excludedBatchIds)) : NO_EXCLUSIONS;
      for (const [feedId, fmKg] of Object.entries(feedingConsumption(p))) {
        // Restbeladung: schon bei ihrer eigenen Fütterung abgebucht
        if (feedId.startsWith('@rest:') || fmKg <= EPS) continue;
        if (skipped(feedId) && !p.feeds?.[feedId]?.components?.length) continue;
        // Ohne Lagerführung: kein Bestand, aber für die Kosten sichtbar („ohne Preis“)
        if (!tracked(feedId)) { const ts = feedingDm(e, feedId); logCost(feedId, null, fmKg, e.occurredAt, ts > 0 ? fmKg * ts : undefined); continue; }
        // Mischsilo: nach den mit der Fütterung gespeicherten Anteilen auf die Futtermittel des Silos verteilen,
        // zuerst aus diesem Silo, ein Rest nach FIFO aus anderen Lagerorten
        const mix = p.feeds?.[feedId]?.components;
        const storageId = storageOfFeedId(feedId);
        if (storageId && mix?.length) {
          for (const c of mix) {
            const kg = fmKg * c.share;
            if (kg <= EPS || skipped(c.feedId)) continue;
            if (!tracked(c.feedId)) { logCost(c.feedId, null, kg, e.occurredAt, c.dmFraction > 0 ? kg * c.dmFraction : undefined); continue; }
            noteFlow(c.feedId, kg, e.occurredAt);
            infoOf(c.feedId).consumedFmKg.push({ at: e.occurredAt, fmKg: kg, dmKg: kg * (c.dmFraction ?? 0), until: coverUntil, ...(coverUntil === null ? { running: true } : {}), kind: 'feeding', eventId: e.id, label: p.groupName, parts });
            const rest = take(c.feedId, take(c.feedId, kg, 'fedFmKg', e.occurredAt, storageId, c.dmFraction, excluded), 'fedFmKg', e.occurredAt, undefined, c.dmFraction, excluded);
            if (rest) noStock(c.feedId, rest, e.occurredAt, true, c.dmFraction);
          }
          continue;
        }
        const dmf = feedingDm(e, feedId);
        infoOf(feedId).consumedFmKg.push({ at: e.occurredAt, fmKg, dmKg: fmKg * (dmf ?? 0), until: coverUntil, ...(coverUntil === null ? { running: true } : {}), kind: p.baleFeeding ? 'bales' : 'feeding', eventId: e.id, label: p.groupName, parts });
        // Ganze Ballen nach Anzahl sind ein Abgang, der Rest der Fütterung zählt als Futteraufnahme
        noteFlow(feedId, fmKg, e.occurredAt, !!p.bales?.some((/** @type {any} */ x) => x.feedId === feedId));
        // Von Hand gewählte Charge zuerst (bei Verbrauch ohne Futteraufnahme nach dem ersten Stand der offene Ballen), der Rest nach FIFO
        let open = fmKg;
        const chosen = batches[p.batches?.[feedId] ?? (levelState[feedId]?.last ? levelState[feedId].openBatchId : undefined)];
        if (chosen && chosen.feedId === feedId && chosen.remainingFmKg > EPS) open -= deduct(chosen, open, 'fedFmKg', e.occurredAt, dmf);
        const rest = open > EPS ? take(feedId, open, 'fedFmKg', e.occurredAt, undefined, dmf, excluded) : 0;
        if (rest) noStock(feedId, rest, e.occurredAt, true, dmf);
      }
    } else if (e.type === 'supplement.use') {
      if (!tracked(p.feedId) || !(p.fmKg > EPS)) continue;
      noteFlow(p.feedId, p.fmKg, e.occurredAt);
      eater = { kind: 'supplement', groupId: p.groupId };
      infoOf(p.feedId).consumedFmKg.push({ at: e.occurredAt, fmKg: p.fmKg, dmKg: p.dmKg ?? 0, until: coverUntil, kind: 'supplement', source: p.source, label: p.stationName, groupId: p.groupId });
      // Zuerst aus dem Lager der Zufütterung, ein Rest nach FIFO aus anderen Lagerorten
      const sdm = p.dmKg > 0 ? p.dmKg / p.fmKg : undefined;
      const first = p.storageId ? take(p.feedId, p.fmKg, 'fedFmKg', e.occurredAt, p.storageId, sdm) : p.fmKg;
      const rest = first > EPS ? take(p.feedId, first, 'fedFmKg', e.occurredAt, undefined, sdm) : 0;
      if (rest) noStock(p.feedId, rest, e.occurredAt, false, sdm);
    } else if (e.type === 'level.point') {
      standAt(p.feedId, e.occurredAt, p.fmKg, p);
    } else if (e.type === 'discard.recorded') {
      noteFlow(p.feedId, p.fmKg, e.occurredAt, true);
      eater = { kind: 'discard' };
      const b = p.batchId ? batches[p.batchId] : undefined;
      if (b) {
        // Verwurf auf eine Charge: ganz gebucht, höchstens bis der Bestand leer ist
        const dmf = dmAt(b, e.occurredAt);
        b.discardedFmKg += p.fmKg;
        b.discardedDmKg += b.dmUnknown ? 0 : p.fmKg * dmf;
        setDm(b, b.remainingDmKg - p.fmKg * dmf);
        withdraw(b, e.occurredAt, p.fmKg, b.dmUnknown ? undefined : dmf);
      } else {
        const rest = take(p.feedId, p.fmKg, 'discardedFmKg', e.occurredAt, p.storageId);
        if (rest) warnings.push({ code: 'noBatchForDiscard', feedId: p.feedId, fmKg: rest, at: e.occurredAt });
      }
    } else if (e.type === 'inventory.counted') {
      const b = batches[p.batchId];
      if (b && levelState[b.feedId]?.last) {
        // Inventur eines Futtermittels mit Stand zählt als Stand (Regel 2): kein Inventurdifferenz-Hinweis
        standAt(b.feedId, e.occurredAt, feedTotal(b.feedId) - b.remainingFmKg + p.fmKg, { kind: 'inventory' });
      } else if (b) {
        // Gezählte Menge in TM: angegeben, bei Ballen mit dem Bezugs-TS, sonst mit dem TS der Charge zu diesem Zeitpunkt
        const dmf = p.count !== undefined ? b.refDmFraction : dmAt(b, e.occurredAt);
        const dmKg = !b.dmUnknown && p.dmKg >= 0 && p.dmKg !== null && p.dmKg !== undefined ? p.dmKg : p.fmKg * dmf;
        const beforeFmKg = b.remainingDmKg / dmf;
        b.inventoryDiffFmKg += p.fmKg - beforeFmKg;
        b.inventoryDiffDmKg += dmKg - b.remainingDmKg;
        inventoryLog.push({ at: e.occurredAt, batchId: b.id, feedId: b.feedId, diffFmKg: p.fmKg - beforeFmKg, diffDmKg: b.dmUnknown ? 0 : dmKg - b.remainingDmKg });
        setDm(b, dmKg);
      }
    }
  }

  // Verbrauch ohne Futteraufnahme: Abschnitte zwischen den Ständen, Verbrauch jetzt; nach dem letzten Stand wird der Rest
  // je Tag weitergebucht, höchstens bis der Bestand leer ist (Regel 5)
  /** @type {Record<string, {points:any[], segments:ReturnType<typeof consumptionSegments>, use:ReturnType<typeof currentUse>, lastActual:ReturnType<typeof lastActualUse>, last:{at:string, fmKg:number}, open:any, openBatchId:string|null}>} */
  const consumption = {};
  for (const feedId of standFeeds) {
    const st = stateOf(feedId);
    if (!st.last) continue;
    const segments = consumptionSegments(st.points, st);
    const use = currentUse(segments, { asOf, perDayFmKg: feeds[feedId]?.consumption?.perDayFmKg, feedings: st.feedings });
    const days = Math.max(0, (Date.parse(asOf) - Date.parse(st.last.at)) / DAY_MS);
    if ((use.restPerDayFmKg ?? 0) > 0) bookUsed(feedId, Math.min(/** @type {number} */ (use.restPerDayFmKg) * days, feedTotal(feedId)), st.last.at, asOf);
    consumption[feedId] = { points: st.points, segments, use, lastActual: lastActualUse(segments), last: st.last, open: st.open ?? null, openBatchId: st.openBatchId ?? null };
  }

  // Reichweite: Entnahmen der letzten rangeDays Tage bis zum Stichtag
  const asOfMs = Date.parse(asOf);
  const from = asOfMs - rangeDays * DAY_MS;
  /** Verbrauch je Gruppe. Nur Zufütterung und noch kein voller Tag: sagt nichts über den Verbrauch je Tag, bis dahin gilt der Plan @param {any[]} list */
  const groupUse = (list) => {
    const w = useWindow(list, asOfMs, rangeDays);
    return !w || (w.end - w.first < DAY_MS && w.entries.every((x) => /** @type {any} */ (x).kind === 'supplement')) ? [] : useByGroup(list, asOfMs, rangeDays);
  };
  const useDays = (/** @type {any[]} */ list) => Math.max(0, ...groupUse(list).map((g) => g.days));
  /**
   * Zufütterung je Tag (Europe/Berlin), Art und Station zu einer Entnahme zusammenfassen: Gebucht wird sie in Abschnitten, die
   * an jeder Stammdaten-Änderung, Einlagerung und Inventur enden. Für die Anzeige zählt der Tag.
   * @param {any[]} entries
   */
  const mergeSupplementDays = (entries) => {
    /** @type {Map<string, any>} */
    const days = new Map();
    const out = [];
    for (const w of entries) {
      if (w.kind !== 'supplement') { out.push(w); continue; }
      const key = `${localDate(Date.parse(w.at))}|${w.source}|${w.label ?? ''}`;
      const d = days.get(key);
      if (!d) { const first = { ...w }; days.set(key, first); out.push(first); continue; }
      d.fmKg += w.fmKg;
      d.dmKg += w.dmKg;
      if (w.at < d.at) d.at = w.at;
      if (w.until > d.until) d.until = w.until;
    }
    return out;
  };
  /** Rechnung zum Verbrauch je Tag: Entnahmen im Zeitraum, je Gruppe von–bis, Summe und Tage @param {any[]} list */
  const usageOf = (list) => {
    const groups = groupUse(list);
    if (!groups.length) return null;
    // Vor dem Zeitraum vorgelegt, für eine Gruppe aber bis in ihn hinein gereicht (für `combineRanges`)
    const earlier = list.filter((x) => Date.parse(x.at) <= from && x.parts?.some((/** @type {any} */ p) => p.until && Date.parse(p.until) > from));
    return { entries: mergeSupplementDays(list.filter((x) => Date.parse(x.at) > from)), earlier, groups,
      from: groups.map((g) => g.from).sort()[0], to: /** @type {string} */ (groups.map((g) => g.to).sort().at(-1)),
      days: Math.max(...groups.map((g) => g.days)), totalFmKg: groups.reduce((s, g) => s + g.totalFmKg, 0), totalDmKg: groups.reduce((s, g) => s + g.totalDmKg, 0), rangeDays };
  };
  const perDay = (/** @type {any[]} */ list) => groupUse(list).reduce((s, g) => s + g.totalFmKg / g.days, 0);
  const perDayDm = (/** @type {any[]} */ list) => groupUse(list).reduce((s, g) => s + g.totalDmKg / g.days, 0);
  /** Entnahme eines Lagers je Tag: dazu Verwurf, verteilt auf denselben Zeitraum @param {any[]} list @returns {{fm:number, dm:number}} */
  const storageUse = (list) => {
    const eaten = list.filter((w) => w.kind !== 'discard');
    const lost = list.filter((w) => w.kind === 'discard' && Date.parse(w.at) > from);
    const days = Math.max(1, useDays(eaten) || (useWindow(lost, asOfMs, rangeDays)?.days ?? 0));
    return { fm: perDay(eaten) + lost.reduce((s, w) => s + w.fmKg, 0) / days, dm: perDayDm(eaten) + lost.reduce((s, w) => s + w.dmKg, 0) / days };
  };
  /** Steckt im Bestand Futter ohne bekannten TS-Gehalt? Dann zählt die FM @param {BatchStock[]} list */
  const partlyUnknown = (list) => list.some((b) => b.dmUnknown && !b.empty);
  /**
   * Reichweite in TM (Bestand und Verbrauch je Tag in TM); ohne TM (TS unbekannt) in FM.
   * @param {number} remainingFmKg @param {number} useFmKg @param {number} remainingDmKg @param {number} useDmKg @param {BatchStock[]} list Chargen des Bestands
   */
  const rangeDm = (remainingFmKg, useFmKg, remainingDmKg, useDmKg, list) => (useDmKg > EPS && !partlyUnknown(list) ? range(remainingDmKg, useDmKg) : range(remainingFmKg, useFmKg));
  const range = (remaining, use) => {
    if (!(use > EPS)) return { daysLeft: null, emptyOn: null };
    const daysLeft = remaining / use;
    return { daysLeft, emptyOn: emptyDate(asOfMs, daysLeft) };
  };

  // FM zur Anzeige: Rest-TM mit dem aktuellen TS-Gehalt (der Charge, sonst des Futtermittels). Ohne bekannten TS
  // bleibt es bei der FM, die TM ist dann 0.
  for (const b of Object.values(batches)) {
    const current = b.dmFraction ?? feeds[b.feedId]?.dmFraction;
    if (b.dmUnknown) {
      b.remainingDmKg = 0;
      b.storedDmKg = 0;
      b.inventoryDiffDmKg = 0;
      if (b.movedDmKg) b.movedDmKg = 0;
    } else if (current > 0) b.remainingFmKg = b.remainingDmKg / /** @type {number} */ (current);
    b.empty = b.remainingFmKg <= EPS;
  }
  if (part) {
    /** @type {Record<string, {remainingFmKg:number, remainingDmKg:number}>} */
    const left = {};
    for (const b of Object.values(batches)) {
      const x = (left[b.feedId] ??= { remainingFmKg: 0, remainingDmKg: 0 });
      x.remainingFmKg += b.remainingFmKg;
      x.remainingDmKg += b.remainingDmKg;
    }
    return /** @type {any} */ (left);
  }

  /** @type {Record<string, {remainingFmKg:number, remainingDmKg:number, batchIds:string[], usePerDayFmKg:number, usePerDayDmKg:number, daysLeft:number|null, emptyOn:string|null}>} */
  const byStorage = {};
  for (const storageId of new Set([...Object.keys(storages), ...Object.values(batches).map((b) => b.storageId)])) {
    const list = Object.values(batches).filter((b) => b.storageId === storageId);
    const remainingFmKg = list.reduce((s, b) => s + b.remainingFmKg, 0);
    const remainingDmKg = list.reduce((s, b) => s + b.remainingDmKg, 0);
    const taken = storageUse(withdrawals[storageId] ?? []);
    const useDm = taken.dm;
    // FM je Tag zur Anzeige mit dem TS des Bestands (passt zur FM des Bestands), sonst die entnommene FM
    const use = useDm > EPS && remainingDmKg > EPS && !partlyUnknown(list) ? (useDm * remainingFmKg) / remainingDmKg : taken.fm;
    byStorage[storageId] = {
      remainingFmKg, remainingDmKg,
      batchIds: list.sort((a, b) => (a.storedAt < b.storedAt ? -1 : 1)).map((b) => b.id),
      usePerDayFmKg: use, usePerDayDmKg: useDm, ...rangeDm(remainingFmKg, use, remainingDmKg, useDm, list),
    };
  }

  /** @type {Record<string, {remainingFmKg:number, remainingDmKg:number, usePerDayDmKg:number, unbookedFmKg:number, recentUnbookedFmKg:number, preStockFmKg:number, recentPreStockFmKg:number, usePerDayFmKg:number, useDays:number, daysLeft:number|null, emptyOn:string|null}>} */
  const byFeed = {};
  for (const feedId of new Set([...Object.values(batches).map((b) => b.feedId), ...Object.keys(feedInfo)])) {
    const list = Object.values(batches).filter((b) => b.feedId === feedId);
    const remainingFmKg = list.reduce((s, b) => s + b.remainingFmKg, 0);
    const cons = consumption[feedId];
    const remainingDmKg = list.reduce((s, b) => s + b.remainingDmKg, 0);
    // Verbrauch je Tag in TM; FM je Tag zur Anzeige mit dem aktuellen TS. Verbrauch aus Ständen (Heu, Einstreu) in FM.
    const current = feeds[feedId]?.dmFraction;
    const standUse = cons && cons.use.basis !== 'none' ? (cons.use.restPerDayFmKg ?? 0) + cons.use.fedPerDayFmKg : null;
    const useDm = standUse !== null ? standUse * (current ?? 0) : perDayDm(feedInfo[feedId]?.consumedFmKg ?? []);
    const use = standUse !== null ? standUse : useDm > EPS && current > 0 ? useDm / /** @type {number} */ (current) : perDay(feedInfo[feedId]?.consumedFmKg ?? []);
    byFeed[feedId] = {
      remainingFmKg, remainingDmKg, usePerDayDmKg: useDm,
      unbookedFmKg: feedInfo[feedId]?.unbookedFmKg ?? 0,
      recentUnbookedFmKg: (feedInfo[feedId]?.unbooked ?? []).filter((w) => Date.parse(w.at) > from).reduce((s, w) => s + w.fmKg, 0),
      preStockFmKg: feedInfo[feedId]?.preStockFmKg ?? 0,
      recentPreStockFmKg: (feedInfo[feedId]?.preStock ?? []).filter((w) => Date.parse(w.at) > from).reduce((s, w) => s + w.fmKg, 0),
      usePerDayFmKg: use, useDays: useDays(feedInfo[feedId]?.consumedFmKg ?? []), usage: cons ? null : usageOf(feedInfo[feedId]?.consumedFmKg ?? []), ...rangeDm(remainingFmKg, use, remainingDmKg, useDm, list),
    };
  }

  // Reihenfolge, in der die nächste Fütterung je Futtermittel abbuchen würde (für die Vorauswahl der Charge)
  /** @type {Record<string, string[]>} */
  const nextOrder = {};
  for (const feedId of new Set(Object.values(batches).map((b) => b.feedId))) nextOrder[feedId] = fifo(feedId).map((b) => b.id);
  return { batches, storages: byStorage, feeds: byFeed, warnings, inventoryLog, nextOrder, withdrawals, costLog, consumption };
}

/**
 * Letzte Füllungen eines Futtermittels: eingelagerte Chargen, neueste zuerst. Umgelagertes zählt nicht, es war schon da.
 * @param {Pick<ReturnType<typeof computeStock>, 'batches'>} stock @param {string} feedId @param {number} [limit]
 * @returns {{batchId:string, at:string, fmKg:number, count?:number, storageId:string}[]}
 */
export function lastRefills(stock, feedId, limit = 5) {
  return Object.values(stock.batches).filter((b) => b.feedId === feedId && !b.movedFrom)
    .sort((a, b) => (a.storedAt < b.storedAt ? 1 : a.storedAt > b.storedAt ? -1 : a.id < b.id ? 1 : -1)).slice(0, limit)
    .map((b) => ({ batchId: b.id, at: b.storedAt, fmKg: b.storedFmKg, ...(b.count ? { count: b.count } : {}), storageId: b.storageId }));
}

/**
 * Zeitraum, für den Entnahmen reichen (Verbrauch je Tag).
 * Geteilt wird durch die Zeit, für die die Entnahmen reichen: von der ersten im Zeitraum bis zum Ende der
 * letzten (eine Fütterung reicht für ihre Stunden), mindestens bis zum Stichtag. So zählt die
 * Fütterung von heute früh nicht als schon verbrauchter Tag, und die ersten Tage der Lagerführung stimmen.
 * Der Zeitraum darf länger als rangeDays sein: Eine Entnahme, die mitzählt, zählt auch mit ihrer ganzen Zeit (sonst würden
 * 8 Fütterungen durch 7 Tage geteilt, wenn heute früher gefüttert wurde als vor einer Woche).
 * Eine noch laufende Vorlage nach Bedarf (Ende unbekannt) zählt nicht mit: Der Zeitraum endet dann an ihrem Beginn.
 * Gibt es nur laufende, reichen sie bis zum Stichtag.
 * @param {{at:string, until?:string|null, running?:boolean, fmKg:number, dmKg?:number}[]} list @param {number} asOfMs @param {number} rangeDays
 */
export function useWindow(list, asOfMs, rangeDays) {
  const from = asOfMs - rangeDays * DAY_MS;
  const inWindow = list.filter((w) => Date.parse(w.at) > from);
  if (!inWindow.length) return null;
  const done = inWindow.filter((w) => !w.running);
  const running = inWindow.filter((w) => w.running);
  const counted = done.length ? done : inWindow;
  const first = Math.min(...counted.map((w) => Date.parse(w.at)));
  const ends = counted.map((w) => Date.parse(w.until ?? w.at));
  const end = done.length && running.length ? Math.max(...ends, ...running.map((w) => Date.parse(w.at))) : Math.max(asOfMs, ...ends);
  return { entries: inWindow, counted, first, end, days: Math.max(1, (end - first) / DAY_MS), totalFmKg: counted.reduce((s, w) => s + w.fmKg, 0), totalDmKg: counted.reduce((s, w) => s + (w.dmKg ?? 0), 0) };
}

/**
 * Verbrauch je Gruppe, jede mit ihrem eigenen Zeitraum (`useWindow`): Ein gemeinsamer wäre zu lang, sobald Gruppen zu verschiedenen Zeiten oder
 * verschieden oft gefüttert werden, und der Verbrauch je Tag zu klein. Liegt im Zeitraum nur eine laufende Vorlage nach Bedarf, zählt
 * die letzte abgeschlossene davor, wenn sie bis in den Zeitraum gereicht hat.
 * @param {any[]} list Entnahmen eines oder mehrerer Futtermittel, mit `parts` je Gruppe; Zufütterung und Übriges je für sich
 * @param {number} asOfMs @param {number} rangeDays
 * @returns {{groupId:string, name:string, days:number, from:string, to:string, totalFmKg:number, totalDmKg:number, totalBales:number}[]}
 */
export function useByGroup(list, asOfMs, rangeDays) {
  const from = asOfMs - rangeDays * DAY_MS;
  /** @type {Map<string, {name:string, list:any[], earlier:any[]}>} */
  const byGroup = new Map();
  for (const w of list) {
    const recent = Date.parse(w.at) > from;
    const supplement = w.kind === 'supplement';
    for (const p of w.parts?.length ? w.parts : [{ groupId: supplement ? `@supplement:${w.groupId ?? w.label ?? ''}` : `@${w.kind ?? ''}`, name: w.label ?? (supplement ? 'Zufütterung' : ''), share: 1, until: w.running ? null : w.until ?? w.at }]) {
      if (!recent && !(p.until && Date.parse(p.until) > from)) continue;
      const g = byGroup.get(p.groupId) ?? { name: p.name, list: [], earlier: [] };
      (recent ? g.list : g.earlier).push({ at: w.at, until: p.until, ...(p.until === null ? { running: true } : {}), fmKg: w.fmKg * p.share, dmKg: (w.dmKg ?? 0) * p.share, bales: (w.bales ?? 0) * p.share });
      byGroup.set(p.groupId, g);
    }
  }
  return [...byGroup].flatMap(([groupId, g]) => {
    const last = g.list.length && g.list.every((x) => x.running) ? g.earlier.sort((a, b) => (a.at < b.at ? 1 : -1))[0] : undefined;
    const w = last ? useWindow([last, ...g.list], asOfMs, Infinity) : useWindow(g.list, asOfMs, rangeDays);
    if (!w) return [];
    return [{ groupId, name: g.name, days: w.days, from: new Date(w.first).toISOString(), to: new Date(w.end).toISOString(), totalFmKg: w.totalFmKg, totalDmKg: w.totalDmKg,
      totalBales: w.counted.reduce((s, x) => s + /** @type {any} */ (x).bales, 0) }];
  });
}

/**
 * Preise einer Charge: eingegeben je t FM oder je t TM, das andere mit dem TS-Gehalt der Charge berechnet (eigener,
 * sonst bei der Einlagerung, sonst des Futtermittels). Ohne TS-Gehalt ist der nicht eingegebene Preis `undefined`.
 * @param {{pricePerT?:number, pricePerTDm?:number, dmFraction?:number, refDmFraction?:number, dmUnknown?:boolean}} batch
 * @param {{dmFraction?:number}|undefined} feed
 * @returns {{fm?:number, dm?:number, basis?:'fm'|'dm'}}
 */
export function batchPrices(batch, feed) {
  // Charge aus der Bestandsrechnung: TS bei der Einlagerung (wie die Kosten), sonst der eigene bzw. des Futtermittels
  const dmf = batch.dmUnknown ? undefined : batch.dmFraction ?? batch.refDmFraction ?? feed?.dmFraction;
  const dmOk = Number.isFinite(dmf) && /** @type {number} */ (dmf) > 0;
  if (Number.isFinite(batch.pricePerTDm)) {
    const dm = /** @type {number} */ (batch.pricePerTDm);
    return { dm, basis: 'dm', ...(dmOk ? { fm: dm * /** @type {number} */ (dmf) } : {}) };
  }
  if (Number.isFinite(batch.pricePerT)) {
    const fm = /** @type {number} */ (batch.pricePerT);
    return { fm, basis: 'fm', ...(dmOk ? { dm: fm / /** @type {number} */ (dmf) } : {}) };
  }
  return {};
}

/**
 * € je t FM einer Charge für die Kostenrechnung ohne TM-Menge (TM-Preis × TS-Gehalt wie batchPrices).
 * @param {{pricePerT?:number, pricePerTDm?:number, dmFraction?:number, refDmFraction?:number, dmUnknown?:boolean}} batch
 * @param {{dmFraction?:number}|undefined} feed
 * @returns {number|undefined}
 */
export function batchPricePerTFm(batch, feed) {
  return batchPrices(batch, feed).fm;
}

/**
 * € je t TM einer Charge für die Kostenrechnung: eingegebener TM-Preis, sonst FM-Preis ÷ Bezugs-TS der Charge (TS bei
 * der Einlagerung, nicht der aktuelle). So verteuert ein nasserer Anschnitt das Futter nicht und eine TS-Änderung
 * verschiebt keine früheren Kosten. Ohne TS `undefined`.
 * @param {{pricePerT?:number, pricePerTDm?:number, dmFraction?:number, refDmFraction?:number, dmUnknown?:boolean}} batch
 * @param {{dmFraction?:number}|undefined} feed
 * @returns {number|undefined}
 */
export function batchPricePerTDm(batch, feed) {
  if (Number.isFinite(batch.pricePerTDm)) return batch.pricePerTDm;
  const dmf = batch.dmUnknown ? undefined : batch.refDmFraction ?? batch.dmFraction ?? feed?.dmFraction;
  return Number.isFinite(batch.pricePerT) && Number.isFinite(dmf) && /** @type {number} */ (dmf) > 0 ? /** @type {number} */ (batch.pricePerT) / /** @type {number} */ (dmf) : undefined;
}

/**
 * Preisvorschlag für eine neue Charge: der aktuelle Preis der zuletzt eingelagerten Charge desselben Futtermittels,
 * mit dem Bezug (FM oder TM), in dem er eingegeben wurde.
 * @param {OmrEvent[]} events
 * @param {string} feedId
 * @returns {{value:number, basis:'fm'|'dm'}|undefined}
 */
export function suggestBatchPrice(events, feedId) {
  const voided = voidedIds(events);
  const valid = events.filter((e) => !voided.has(e.id));
  const hasPrice = (/** @type {any} */ p) => p.pricePerT !== undefined || p.pricePerTDm !== undefined;
  const last = valid.filter((e) => e.type === 'batch.stored' && e.payload.feedId === feedId && hasPrice(e.payload)).sort(chronological).at(-1);
  if (!last) return undefined;
  const change = valid.filter((e) => e.type === 'batch.priceChanged' && e.payload.batchId === last.id).sort(chronological).at(-1);
  const p = (change ?? last).payload;
  return p.pricePerTDm !== undefined ? { value: p.pricePerTDm, basis: 'dm' } : { value: p.pricePerT, basis: 'fm' };
}

/**
 * Prüft die Preisangabe einer Charge: höchstens eines von € je t FM und € je t TM, nicht negativ.
 * @param {{pricePerT?:number, pricePerTDm?:number}} price
 * @returns {string[]}
 */
export function validateBatchPrice({ pricePerT, pricePerTDm }) {
  const problems = [];
  if (pricePerT !== undefined && pricePerTDm !== undefined) problems.push('Bitte den Preis entweder je t FM oder je t TM angeben.');
  for (const x of [pricePerT, pricePerTDm]) if (x !== undefined && !(Number.isFinite(x) && x >= 0)) problems.push('Der Preis darf nicht negativ sein.');
  return [...new Set(problems)];
}

/** @typedef {'base'|'amount'|'price'} BatchSection Abschnitt der Eingabe, zu dem eine Meldung gehört */

/**
 * Prüft eine neue Charge vor dem Speichern, je Meldung mit dem Abschnitt, in dem man sie behebt. Leere Liste = in Ordnung.
 * @param {{feedId:string, storageId:string, fmKg:number, date:string, count?:number, balesWeighed?:boolean, dmFraction?:number, pricePerT?:number, pricePerTDm?:number}} batch
 * @param {{feeds: Record<string, Feed>, storages: Record<string, {id:string}>, today: string}} context
 * @returns {{section:BatchSection, text:string}[]}
 */
export function batchProblems(batch, { feeds, storages, today }) {
  /** @type {{section:BatchSection, text:string}[]} */
  const problems = [];
  const add = (/** @type {BatchSection} */ section, /** @type {string} */ text) => { problems.push({ section, text }); };
  if (!feeds[batch.feedId]) add('base', 'Bitte ein Futtermittel auswählen.');
  if (!storages[batch.storageId]) add('base', 'Bitte einen Lagerort auswählen.');
  if (!(Number.isFinite(batch.fmKg) && batch.fmKg > 0)) add('amount', 'Die Menge muss größer als 0 sein.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(batch.date ?? '')) add('base', 'Bitte ein Datum eingeben.');
  else if (batch.date > today) add('base', 'Das Datum darf nicht in der Zukunft liegen.');
  if (batch.count !== undefined && !(Number.isInteger(batch.count) && batch.count >= 1)) add('amount', 'Die Stückzahl muss eine ganze Zahl ab 1 sein.');
  if (batch.balesWeighed !== undefined && typeof batch.balesWeighed !== 'boolean') add('amount', 'Bitte angeben, ob das Stückgewicht gewogen ist.');
  if (batch.dmFraction !== undefined && !(Number.isFinite(batch.dmFraction) && batch.dmFraction > 0 && batch.dmFraction <= 1)) add('amount', 'Der TS-Gehalt muss über 0 % und höchstens 100 % sein.');
  validateBatchPrice(batch).forEach((text) => add('price', text));
  return problems;
}

/** Meldungen ohne Abschnitt, siehe batchProblems @param {Parameters<typeof batchProblems>[0]} batch @param {Parameters<typeof batchProblems>[1]} context @returns {string[]} */
export const validateBatch = (batch, context) => batchProblems(batch, context).map((p) => p.text);

/**
 * Prüft einen Verwurf vor dem Buchen. Leere Liste = in Ordnung.
 * @param {{batchId:string, fmKg:number, reason:string}} discard
 * @param {ReturnType<typeof computeStock>} stock aktueller Bestand
 * @returns {string[]}
 */
export function validateDiscard(discard, stock) {
  const problems = [];
  const b = stock.batches[discard.batchId];
  if (!b) problems.push('Bitte eine Charge auswählen.');
  if (!(Number.isFinite(discard.fmKg) && discard.fmKg > 0)) problems.push('Die Menge muss größer als 0 sein.');
  else if (b && discard.fmKg > b.remainingFmKg + EPS) problems.push('Das ist mehr als der Bestand der Charge. Bitte zuerst eine Inventur machen oder die Menge prüfen.');
  if (!discard.reason?.trim()) problems.push('Bitte einen Grund wählen.');
  return problems;
}

/**
 * Charge, von der bei einer Fütterung automatisch (FIFO) abgebucht würde.
 * @param {ReturnType<typeof computeStock>} stock
 * @param {string} feedId
 * @param {string[]} [excludedBatchIds] für die Ration ausgeschlossene Chargen
 * @returns {BatchStock|undefined}
 */
export function fifoBatch(stock, feedId, excludedBatchIds) {
  return openBatches(stock, feedId, excludedBatchIds)[0];
}

/**
 * Chargen eines Futtermittels mit Bestand in FIFO-Reihenfolge.
 * @param {ReturnType<typeof computeStock>} stock
 * @param {string} feedId
 * @param {string[]} [excludedBatchIds] für die Ration ausgeschlossene Chargen
 * @returns {BatchStock[]}
 */
export function openBatches(stock, feedId, excludedBatchIds = []) {
  // Zuerst in der Reihenfolge, in der abgebucht würde (FIFO/LIFO je Lager), dann gesperrte (z. B. „nacheinander“)
  const order = stock.nextOrder?.[feedId] ?? [];
  const rank = (b) => { const i = order.indexOf(b.id); return i < 0 ? Infinity : i; };
  return Object.values(stock.batches)
    .filter((b) => b.feedId === feedId && !b.empty && !excludedBatchIds.includes(b.id))
    .sort((a, b) => rank(a) - rank(b) || (a.storedAt < b.storedAt ? -1 : a.storedAt > b.storedAt ? 1 : a.id < b.id ? -1 : 1));
}

// ---------- Mischsilo ----------
// Ein Silo kann als Position in einer Ration stehen, z. B. Gras mit Mais obendrauf. Es verhält sich wie ein
// Futtermittel mit der ID „@storage:<Lagerort>“. Die Anteile ergeben sich aus den eingelagerten Mengen der Chargen
// mit Bestand, der TS-Gehalt aus deren TS-Gehalten. Beides wird mit jeder Fütterung gespeichert.

const STORAGE_PREFIX = '@storage:';

/** Futtermittel-ID eines Silos als Position @param {string} storageId */
export const storageFeedId = (storageId) => `${STORAGE_PREFIX}${storageId}`;

/** Lagerort zu einer Silo-Futtermittel-ID, sonst undefined @param {string} feedId */
export const storageOfFeedId = (feedId) => (feedId.startsWith(STORAGE_PREFIX) ? feedId.slice(STORAGE_PREFIX.length) : undefined);

/**
 * Silos mit Bestand als „Futtermittel“ für Rationen.
 * @param {ReturnType<typeof computeStock>} stock
 * @param {{feed: Record<string, Feed & {archived?:boolean}>, storage: Record<string, {id:string, name:string, archived?:boolean, mixed?:boolean}>}} master
 * @returns {Record<string, Feed & {storageId:string, components:{feedId:string, name:string, share:number, dmFraction:number}[]}>}
 */
export function storageMixFeeds(stock, master) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const st of Object.values(master.storage)) {
    // Nur Lager mit Entnahme „zusammen“ (z. B. Gras mit Mais obendrauf)
    if (st.archived || withdrawalMode(st) !== 'together') continue;
    const open = Object.values(stock.batches).filter((b) => b.storageId === st.id && !b.empty);
    if (!open.length) continue;
    /** @type {Map<string, {stored:number, remaining:number, dmWeighted:number}>} */
    const byFeed = new Map();
    for (const b of open) {
      const x = byFeed.get(b.feedId) ?? { stored: 0, remaining: 0, dmWeighted: 0 };
      x.stored += b.storedFmKg;
      x.remaining += b.remainingFmKg;
      x.dmWeighted += b.remainingFmKg * (b.dmFraction ?? master.feed[b.feedId]?.dmFraction ?? 0);
      byFeed.set(b.feedId, x);
    }
    const total = [...byFeed.values()].reduce((s, x) => s + x.stored, 0);
    const components = [...byFeed.entries()]
      .map(([feedId, x]) => ({ feedId, name: master.feed[feedId]?.name ?? feedId, share: x.stored / total, dmFraction: x.remaining > EPS ? x.dmWeighted / x.remaining : master.feed[feedId]?.dmFraction ?? 0 }))
      .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name, 'de'));
    const id = storageFeedId(st.id);
    out[id] = {
      id, name: `${st.name} (${components.map((c) => c.name).join(' + ')})`, storageId: st.id, stockTracked: true,
      dmFraction: components.reduce((s, c) => s + c.share * c.dmFraction, 0), components,
    };
  }
  return out;
}

/**
 * Entnahme eines Lagers: „together“ = zusammen im Verhältnis (Mischlager), „sequential“ = nacheinander (FIFO für
 * das Lager), „separate“ = einzeln, jedes Futtermittel unabhängig (Standard). Altes Feld mixed = zusammen.
 * @param {any} storage
 * @returns {'together'|'sequential'|'separate'}
 */
export function withdrawalMode(storage) {
  const w = storage?.withdrawal;
  if (w === 'together' || w === 'sequential' || w === 'separate') return w;
  return storage?.mixed ? 'together' : 'separate';
}

/**
 * Soll beim Einlagern nachgefragt werden, wie entnommen wird? Ja, wenn im Lager schon ein anderes Futtermittel
 * Bestand hat.
 * @param {ReturnType<typeof computeStock>} stock @param {string} storageId @param {string} feedId
 */
export function needsWithdrawalChoice(stock, storageId, feedId) {
  return Object.values(stock.batches).some((b) => b.storageId === storageId && !b.empty && b.feedId !== feedId);
}

/**
 * Reihenfolge der Chargen in einem Lager: „fifo“ = älteste zuerst (Standard), „lifo“ = neueste zuerst
 * (z. B. Rest vom Vorjahr, auf den frisch siliert wurde).
 * @param {any} storage
 * @returns {'fifo'|'lifo'}
 */
export function batchOrder(storage) {
  return storage?.order === 'lifo' ? 'lifo' : 'fifo';
}

/**
 * Verbrauch einer Zufütterung aus dem eingegebenen Lagerbestand zu einem Zeitpunkt (Ende des Tages `date`, bei
 * heute jetzt). Zeitraum: ab dem Tag nach dem letzten Ist-Verbrauch dieses Futtermittels, ohne einen die 7 Tage
 * bis `date`. Verbrauch = Schätzung im Zeitraum + Bestand laut App − eingegebener Bestand. Andere Bewegungen
 * (Einlagerung, Mischwagen, Verwurf) stecken im Bestand laut App und zählen deshalb nicht mit.
 * @param {OmrEvent[]} events
 * @param {{feeds: Record<string, any>, storages: Record<string, any>, feedId: string, date: string, now: string, stockFmKg: number}} options
 * @returns {{from: string, to: string, fmKg: number, estimateFmKg: number, bookStockFmKg: number, asOf: string}}
 */
export function supplementUseFromStock(events, { feeds, storages, feedId, date, now, stockFmKg }) {
  const shift = (/** @type {string} */ d, /** @type {number} */ n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const voided = voidedIds(events);
  const lastTo = events.filter((e) => e.type === 'supplement.consumed' && !voided.has(e.id) && e.payload.feedId === feedId)
    .reduce((m, e) => (e.payload.to > m ? e.payload.to : m), '');
  const from = lastTo && lastTo < date ? shift(lastTo, 1) : shift(date, -6);
  const end = new Date(berlinDayStart(shift(date, 1))).toISOString();
  const asOf = end < now ? end : now;
  const estimateFmKg = supplementSummary(supplementUse(events, { asOf }), { from, to: date }).feeds.find((f) => f.feedId === feedId)?.fmKg ?? 0;
  const bookStockFmKg = computeStock(events, { feeds, storages, asOf }).feeds[feedId]?.remainingFmKg ?? 0;
  return { from, to: date, fmKg: estimateFmKg + bookStockFmKg - stockFmKg, estimateFmKg, bookStockFmKg, asOf };
}
