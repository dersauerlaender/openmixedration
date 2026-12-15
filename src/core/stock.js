// Lager: Bestände je Charge, Lagerort und Futtermittel, immer aus Ereignissen berechnet.
// Einlagerung legt eine Charge an (ID der Charge = ID des Ereignisses). Fütterungen entnehmen nach FIFO
// (älteste Charge des Futtermittels zuerst), Verwurf mindert den Bestand ohne als gefüttert zu zählen,
// Inventur setzt den gezählten Bestand. Stornierte Einträge zählen nicht.

import { effectiveFeedings } from './events.js';
import { berlinDayStart, supplementSummary, supplementUse } from './supplements.js';
import { levelPoints, consumptionSegments, currentUse, lastActualUse } from './consumption.js';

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
 * @property {number} remainingFmKg
 * @property {number} remainingDmKg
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

/** Datum (YYYY-MM-DD) in Europe/Berlin @param {number} ms */
export const localDate = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(ms));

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
 * Lagerbestände zum Stichtag.
 * @param {OmrEvent[]} events
 * @param {{feeds: Record<string, Feed & {archived?:boolean}>, storages: Record<string, {id:string, name:string}>, asOf: string, rangeDays?: number}} options
 */
export function computeStock(events, { feeds, storages, asOf, rangeDays = 7 }) {
  const voided = voidedIds(events);
  const tracked = (feedId) => feeds[feedId]?.stockTracked !== false;
  // Fütterungen in ihrer gültigen (ggf. korrigierten) Fassung
  const effective = new Map(effectiveFeedings(events).map((f) => [f.id, f]));
  // Zurückdatierte Einlagerungen gelten ab dem korrigierten Zeitpunkt
  const storedAt = correctedStoredAt(events);
  const relevant = events
    .filter((e) => ['batch.stored', 'batch.priceChanged', 'batch.moved', 'feeding.completed', 'discard.recorded', 'inventory.counted'].includes(e.type))
    .filter((e) => !voided.has(e.id))
    .map((e) => { const f = e.type === 'feeding.completed' ? effective.get(e.id) : undefined; return f ? { ...e, occurredAt: f.occurredAt, payload: f.payload } : e; })
    .map((e) => (e.type === 'batch.stored' && storedAt.has(e.id) ? { ...e, occurredAt: /** @type {string} */ (storedAt.get(e.id)) } : e))
    .filter((e) => e.occurredAt <= asOf);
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
  supplementUse(events, { asOf }).supplements.forEach((c, k) => {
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
    if (!levelTracked(feeds[feedId])) continue;
    const points = levelPoints(events, feedId, { feeds }).filter((pt) => pt.at <= asOf);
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
  /** @type {Record<string, {unbookedFmKg:number, unbooked:{at:string, fmKg:number}[], preStockFmKg:number, preStock:{at:string, fmKg:number}[], consumedFmKg:{at:string, fmKg:number, until?:string|null}[]}>} */
  const feedInfo = {};
  /** Entnahmen je Lagerort mit Zeitpunkt (Reichweite, Lagerdichte aus Silomaßen) @type {Record<string, {at:string, fmKg:number, dmKg:number}[]>} */
  const withdrawals = {};
  /** @type {{code:'noStock'|'blockedBySequence'|'noBatchForDiscard', feedId:string, fmKg:number, at:string}[]} */
  const warnings = [];
  /** Inventurdifferenzen mit Zeitpunkt (für Auswertungen) @type {{at:string, batchId:string, feedId:string, diffFmKg:number}[]} */
  const inventoryLog = [];
  const infoOf = (feedId) => (feedInfo[feedId] ??= { unbookedFmKg: 0, unbooked: [], consumedFmKg: [], preStockFmKg: 0, preStock: [] });
  /**
   * Menge ohne Bestand vermerken. Vor der ersten Charge des Futtermittels ist es Altbestand (Futter, das schon vor
   * Beginn der Lagerführung da war): zählt für den Verbrauch, ohne Warnung. Danach fehlt eine Einlagerung.
   * @param {string} feedId @param {number} fmKg @param {string} at @param {boolean} warn
   */
  const noStock = (feedId, fmKg, at, warn) => {
    const info = infoOf(feedId);
    if (!Object.values(batches).some((b) => b.feedId === feedId)) {
      logCost(feedId, null, fmKg, at);
      info.preStockFmKg += fmKg;
      info.preStock.push({ at, fmKg });
      return;
    }
    logCost(feedId, null, fmKg, at);
    info.unbookedFmKg += fmKg;
    info.unbooked.push({ at, fmKg });
    if (warn) warnings.push({ code: blocked(feedId) ? 'blockedBySequence' : 'noStock', feedId, fmKg, at });
  };
  // Bis wann reicht die Entnahme des gerade verarbeiteten Ereignisses? Fütterung: ihre Stunden (ohne feste Dauer bis
  // zum Stichtag), Zufütterung: ihr Tagesabschnitt, Verwurf: gar nicht. Für den Verbrauch je Tag.
  /** @type {string|null} */
  let coverUntil = null;
  /**
   * Abbuchungen mit Quelle und Charge, für die Futterkosten (Preis der Charge × Menge)
   * @type {{sourceId:string, kind:'feeding'|'supplement'|'discard'|'consumption', feedId:string, batchId:string|null, fmKg:number, at:string, groupId?:string}[]}
   */
  const costLog = [];
  /** Quelle der gerade gebuchten Entnahme @type {{sourceId:string, kind:'feeding'|'supplement'|'discard'|'consumption', groupId?:string}|null} */
  let source = null;
  /** @param {string} feedId @param {string|null} batchId @param {number} fmKg @param {string} at */
  const logCost = (feedId, batchId, fmKg, at) => {
    if (source && fmKg > EPS) costLog.push({ ...source, feedId, batchId, fmKg, at });
  };
  // Vorlagen nach Bedarf (ohne Stunden) reichen, bis alle ihre Gruppen wieder etwas bekommen; ohne nächste Vorlage
  // laufen sie noch (Ende unbekannt).
  const feedingsInOrder = relevant.filter((e) => e.type === 'feeding.completed');
  const groupsOf = (/** @type {any} */ p) => (p.groups?.length ? p.groups.map((/** @type {any} */ g) => g.groupId) : p.groupId ? [p.groupId] : []);
  /** @type {Map<string, string|null>} */
  const openEndUntil = new Map();
  for (const [i, f] of feedingsInOrder.entries()) {
    if (!(f.payload.openEnded || f.payload.hours === null)) continue;
    const groups = groupsOf(f.payload);
    const nexts = groups.map((g) => feedingsInOrder.slice(i + 1).find((x) => x.occurredAt > f.occurredAt && groupsOf(x.payload).includes(g))?.occurredAt);
    openEndUntil.set(f.id, groups.length && nexts.every(Boolean) ? /** @type {string} */ (nexts.sort().at(-1)) : null);
  }

  const byAge = (a, b) => (a.storedAt < b.storedAt ? -1 : a.storedAt > b.storedAt ? 1 : a.id < b.id ? -1 : 1);
  /** Chargen mit Bestand eines Lagers in seiner Entnahme-Reihenfolge (FIFO oder LIFO) @param {string} storageId */
  const storageSeq = (storageId) => {
    const list = Object.values(batches).filter((x) => x.storageId === storageId && x.remainingFmKg > EPS).sort(byAge);
    return batchOrder(storages[storageId]) === 'lifo' ? list.reverse() : list;
  };
  /** Bei „nacheinander“ ist nur die erste Charge des Lagers (nach seiner Reihenfolge) entnehmbar @param {BatchStock} b */
  const available = (b) => withdrawalMode(storages[b.storageId]) !== 'sequential' || storageSeq(b.storageId)[0]?.id === b.id;
  /**
   * Entnehmbare Chargen eines Futtermittels in Entnahme-Reihenfolge: je Lager nach dessen Reihenfolge, über die Lager
   * hinweg zuerst das Lager, dessen nächste Charge am ältesten ist (bei reinem FIFO = älteste Charge zuerst).
   * @param {string} feedId @param {string} [storageId]
   */
  const fifo = (feedId, storageId, excluded = NO_EXCLUSIONS) => {
    const ids = storageId ? [storageId] : [...new Set(Object.values(batches).filter((b) => b.feedId === feedId).map((b) => b.storageId))];
    const queues = ids.map((s) => storageSeq(s).filter((b) => b.feedId === feedId && available(b) && !excluded.has(b.id))).filter((q) => q.length);
    /** @type {BatchStock[]} */
    const out = [];
    while (queues.some((q) => q.length)) {
      const next = queues.filter((q) => q.length).sort((a, b) => byAge(a[0], b[0]))[0];
      out.push(/** @type {BatchStock} */ (next.shift()));
    }
    return out;
  };
  /** Gibt es Bestand, der nur wegen „nacheinander“ gesperrt ist? @param {string} feedId */
  const blocked = (feedId) => Object.values(batches).some((b) => b.feedId === feedId && b.remainingFmKg > EPS && !available(b));

  /**
   * Menge nach FIFO entnehmen. Gibt den Rest zurück, für den kein Bestand da war.
   * @param {string} feedId @param {number} fmKg @param {'fedFmKg'|'discardedFmKg'|'usedFmKg'} field @param {string} at @param {string} [storageId]
   * @param {number} [dmFraction] TS-Gehalt bei der Entnahme (Fütterung), sonst der Charge bzw. des Futtermittels
   * @param {Set<string>} [excluded] für die Ration ausgeschlossene Chargen
   */
  const take = (feedId, fmKg, field, at, storageId, dmFraction, excluded) => {
    let rest = fmKg;
    for (const b of fifo(feedId, storageId, excluded)) {
      if (rest <= EPS) break;
      const amount = Math.min(rest, b.remainingFmKg);
      b[field] += amount;
      b.remainingFmKg -= amount;
      rest -= amount;
      withdraw(b, at, amount, dmFraction);
    }
    return rest > EPS ? rest : 0;
  };

  /** Entnahme für Reichweite und Lagerdichte vermerken @param {BatchStock} b @param {string} at @param {number} fmKg @param {number} [dmFraction] */
  const withdraw = (b, at, fmKg, dmFraction) => {
    logCost(b.feedId, b.id, fmKg, at);
    (withdrawals[b.storageId] ??= []).push({ at, fmKg, dmKg: fmKg * (dmFraction ?? b.dmFraction ?? feeds[b.feedId]?.dmFraction ?? 0), until: coverUntil ?? at, ...(coverUntil === null ? { running: true } : {}) });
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
      let part = kg / n;
      const chosen = openId ? batches[openId] : undefined;
      if (chosen && chosen.feedId === feedId && chosen.remainingFmKg > EPS) {
        const amount = Math.min(part, chosen.remainingFmKg);
        chosen.usedFmKg += amount;
        chosen.remainingFmKg -= amount;
        part -= amount;
        withdraw(chosen, at, amount);
      }
      if (part > EPS) take(feedId, part, 'usedFmKg', at);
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
        list[list.length - 1].remainingFmKg += diff;
        list[list.length - 1].inventoryDiffFmKg += diff;
      } else if (diff < 0) {
        let rest = -diff;
        for (const b of list) {
          const amount = Math.min(rest, b.remainingFmKg);
          b.remainingFmKg -= amount;
          b.inventoryDiffFmKg -= amount;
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
      batches[e.id] = {
        id: e.id, feedId: p.feedId, storageId: p.storageId, storedAt: e.occurredAt, storedFmKg: p.fmKg,
        count: p.count, dmFraction: p.dmFraction, pricePerT: p.pricePerT, pricePerTDm: p.pricePerTDm, priceProvisional: p.priceProvisional, note: p.note,
        fedFmKg: 0, discardedFmKg: 0, usedFmKg: 0, inventoryDiffFmKg: 0, remainingFmKg: p.fmKg, remainingDmKg: 0, empty: false,
      };
    } else if (e.type === 'batch.moved') {
      // Umlagern: Teil der Charge wird eine eigene Charge im anderen Lager, mit Alter, Preis und TS der alten
      const from = batches[p.batchId];
      const kg = from ? Math.min(p.fmKg, from.remainingFmKg) : 0;
      if (from && kg > EPS) {
        from.movedFmKg = (from.movedFmKg ?? 0) + kg;
        from.remainingFmKg -= kg;
        const whole = Math.abs(kg - from.storedFmKg) < EPS;
        batches[e.id] = {
          ...from, id: e.id, storageId: p.toStorageId, storedFmKg: kg, count: whole ? from.count : undefined, movedFrom: from.id,
          note: from.note, fedFmKg: 0, discardedFmKg: 0, usedFmKg: 0, inventoryDiffFmKg: 0, movedFmKg: 0, remainingFmKg: kg, remainingDmKg: 0, empty: false,
        };
      }
    } else if (e.type === 'batch.priceChanged') {
      const b = batches[p.batchId];
      if (b) { b.pricePerT = p.pricePerT; b.pricePerTDm = p.pricePerTDm; b.priceProvisional = p.provisional; }
    } else if (e.type === 'feeding.completed') {
      const excluded = p.excludedBatchIds?.length ? new Set(/** @type {string[]} */ (p.excludedBatchIds)) : NO_EXCLUSIONS;
      for (const [feedId, fmKg] of Object.entries(feedingConsumption(p))) {
        // Restbeladung: schon bei ihrer eigenen Fütterung abgebucht
        if (feedId.startsWith('@rest:') || fmKg <= EPS) continue;
        // Ohne Lagerführung: kein Bestand, aber für die Kosten sichtbar („ohne Preis“)
        if (!tracked(feedId)) { logCost(feedId, null, fmKg, e.occurredAt); continue; }
        // Mischsilo: nach den mit der Fütterung gespeicherten Anteilen auf die Futtermittel des Silos verteilen,
        // zuerst aus diesem Silo, ein Rest nach FIFO aus anderen Lagerorten
        const mix = p.feeds?.[feedId]?.components;
        const storageId = storageOfFeedId(feedId);
        if (storageId && mix?.length) {
          for (const c of mix) {
            const kg = fmKg * c.share;
            if (kg <= EPS) continue;
            if (!tracked(c.feedId)) { logCost(c.feedId, null, kg, e.occurredAt); continue; }
            noteFlow(c.feedId, kg, e.occurredAt);
            infoOf(c.feedId).consumedFmKg.push({ at: e.occurredAt, fmKg: kg, until: coverUntil, ...(coverUntil === null ? { running: true } : {}), kind: 'feeding', eventId: e.id, label: p.groupName });
            const rest = take(c.feedId, take(c.feedId, kg, 'fedFmKg', e.occurredAt, storageId, c.dmFraction, excluded), 'fedFmKg', e.occurredAt, undefined, c.dmFraction, excluded);
            if (rest) noStock(c.feedId, rest, e.occurredAt, true);
          }
          continue;
        }
        infoOf(feedId).consumedFmKg.push({ at: e.occurredAt, fmKg, until: coverUntil, ...(coverUntil === null ? { running: true } : {}), kind: p.baleFeeding ? 'bales' : 'feeding', eventId: e.id, label: p.groupName });
        // Ganze Ballen nach Anzahl sind ein Abgang, der Rest der Fütterung zählt als Futteraufnahme
        noteFlow(feedId, fmKg, e.occurredAt, !!p.bales?.some((/** @type {any} */ x) => x.feedId === feedId));
        // Von Hand gewählte Charge zuerst (bei Verbrauch ohne Futteraufnahme nach dem ersten Stand der offene Ballen), der Rest nach FIFO
        let open = fmKg;
        const chosen = batches[p.batches?.[feedId] ?? (levelState[feedId]?.last ? levelState[feedId].openBatchId : undefined)];
        if (chosen && chosen.feedId === feedId && chosen.remainingFmKg > EPS) {
          const amount = Math.min(open, chosen.remainingFmKg);
          chosen.fedFmKg += amount;
          chosen.remainingFmKg -= amount;
          open -= amount;
          withdraw(chosen, e.occurredAt, amount, p.feeds?.[feedId]?.dmFraction);
        }
        const rest = open > EPS ? take(feedId, open, 'fedFmKg', e.occurredAt, undefined, p.feeds?.[feedId]?.dmFraction, excluded) : 0;
        if (rest) noStock(feedId, rest, e.occurredAt, true);
      }
    } else if (e.type === 'supplement.use') {
      if (!tracked(p.feedId) || !(p.fmKg > EPS)) continue;
      noteFlow(p.feedId, p.fmKg, e.occurredAt);
      infoOf(p.feedId).consumedFmKg.push({ at: e.occurredAt, fmKg: p.fmKg, until: coverUntil, kind: 'supplement', source: p.source, label: p.stationName });
      // Zuerst aus dem Lager der Zufütterung, ein Rest nach FIFO aus anderen Lagerorten
      const first = p.storageId ? take(p.feedId, p.fmKg, 'fedFmKg', e.occurredAt, p.storageId) : p.fmKg;
      const rest = first > EPS ? take(p.feedId, first, 'fedFmKg', e.occurredAt) : 0;
      if (rest) noStock(p.feedId, rest, e.occurredAt, false);
    } else if (e.type === 'level.point') {
      standAt(p.feedId, e.occurredAt, p.fmKg, p);
    } else if (e.type === 'discard.recorded') {
      noteFlow(p.feedId, p.fmKg, e.occurredAt, true);
      const b = p.batchId ? batches[p.batchId] : undefined;
      if (b) {
        b.discardedFmKg += p.fmKg;
        b.remainingFmKg = Math.max(0, b.remainingFmKg - p.fmKg);
        withdraw(b, e.occurredAt, p.fmKg);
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
        b.inventoryDiffFmKg += p.fmKg - b.remainingFmKg;
        inventoryLog.push({ at: e.occurredAt, batchId: b.id, feedId: b.feedId, diffFmKg: p.fmKg - b.remainingFmKg });
        b.remainingFmKg = p.fmKg;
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
  // Geteilt wird durch die Zeit, für die die Entnahmen reichen: von der ersten im Zeitraum bis zum Ende der
  // letzten (eine Fütterung reicht für ihre Stunden), mindestens bis zum Stichtag, höchstens rangeDays. So zählt die
  // Fütterung von heute früh nicht als schon verbrauchter Tag, und die ersten Tage der Lagerführung stimmen.
  // Eine noch laufende Vorlage nach Bedarf (Ende unbekannt) zählt nicht mit: Der Zeitraum endet dann an ihrem Beginn.
  // Gibt es nur laufende, reichen sie bis zum Stichtag.
  /** @param {{at:string, until?:string|null, running?:boolean, fmKg:number}[]} list */
  const window = (list) => {
    const inWindow = list.filter((w) => Date.parse(w.at) > from);
    if (!inWindow.length) return null;
    const done = inWindow.filter((w) => !w.running);
    const running = inWindow.filter((w) => w.running);
    const counted = done.length ? done : inWindow;
    const first = Math.min(...counted.map((w) => Date.parse(w.at)));
    const ends = counted.map((w) => Date.parse(w.until ?? w.at));
    const end = done.length && running.length ? Math.max(...ends, ...running.map((w) => Date.parse(w.at))) : Math.max(asOfMs, ...ends);
    return { entries: inWindow, counted, first, end, days: Math.min(rangeDays, Math.max(1, (end - first) / DAY_MS)), totalFmKg: counted.reduce((s, w) => s + w.fmKg, 0), totalDmKg: counted.reduce((s, w) => s + (w.dmKg ?? 0), 0) };
  };
  const useDays = (/** @type {any[]} */ list) => window(list)?.days ?? 0;
  /** Rechnung zum Verbrauch je Tag: Entnahmen im Zeitraum, von–bis, Summe und Tage @param {any[]} list */
  const usageOf = (list) => {
    const w = window(list);
    if (!w) return null;
    const capped = (w.end - w.first) / DAY_MS > rangeDays;
    return { entries: w.entries, from: new Date(capped ? w.end - rangeDays * DAY_MS : w.first).toISOString(), to: new Date(w.end).toISOString(),
      days: w.days, capped, totalFmKg: w.totalFmKg, rangeDays };
  };
  const perDay = (/** @type {any[]} */ list) => {
    const w = window(list);
    return w ? w.totalFmKg / w.days : 0;
  };
  const perDayDm = (/** @type {any[]} */ list) => {
    const w = window(list);
    return w ? w.totalDmKg / w.days : 0;
  };
  const range = (remaining, use) => {
    if (!(use > EPS)) return { daysLeft: null, emptyOn: null };
    const daysLeft = remaining / use;
    return { daysLeft, emptyOn: localDate(asOfMs + daysLeft * DAY_MS) };
  };

  const dmOf = (b) => b.remainingFmKg * (b.dmFraction ?? feeds[b.feedId]?.dmFraction ?? 0);
  for (const b of Object.values(batches)) {
    b.remainingDmKg = dmOf(b);
    b.empty = b.remainingFmKg <= EPS;
  }

  /** @type {Record<string, {remainingFmKg:number, remainingDmKg:number, batchIds:string[], usePerDayFmKg:number, usePerDayDmKg:number, daysLeft:number|null, emptyOn:string|null}>} */
  const byStorage = {};
  for (const storageId of new Set([...Object.keys(storages), ...Object.values(batches).map((b) => b.storageId)])) {
    const list = Object.values(batches).filter((b) => b.storageId === storageId);
    const remainingFmKg = list.reduce((s, b) => s + b.remainingFmKg, 0);
    const use = perDay(withdrawals[storageId] ?? []);
    byStorage[storageId] = {
      remainingFmKg, remainingDmKg: list.reduce((s, b) => s + b.remainingDmKg, 0),
      batchIds: list.sort((a, b) => (a.storedAt < b.storedAt ? -1 : 1)).map((b) => b.id),
      usePerDayFmKg: use, usePerDayDmKg: perDayDm(withdrawals[storageId] ?? []), ...range(remainingFmKg, use),
    };
  }

  /** @type {Record<string, {remainingFmKg:number, remainingDmKg:number, unbookedFmKg:number, recentUnbookedFmKg:number, preStockFmKg:number, recentPreStockFmKg:number, usePerDayFmKg:number, useDays:number, daysLeft:number|null, emptyOn:string|null}>} */
  const byFeed = {};
  for (const feedId of new Set([...Object.values(batches).map((b) => b.feedId), ...Object.keys(feedInfo)])) {
    const list = Object.values(batches).filter((b) => b.feedId === feedId);
    const remainingFmKg = list.reduce((s, b) => s + b.remainingFmKg, 0);
    const cons = consumption[feedId];
    const use = cons && cons.use.basis !== 'none' ? (cons.use.restPerDayFmKg ?? 0) + cons.use.fedPerDayFmKg : perDay(feedInfo[feedId]?.consumedFmKg ?? []);
    byFeed[feedId] = {
      remainingFmKg, remainingDmKg: list.reduce((s, b) => s + b.remainingDmKg, 0),
      unbookedFmKg: feedInfo[feedId]?.unbookedFmKg ?? 0,
      recentUnbookedFmKg: (feedInfo[feedId]?.unbooked ?? []).filter((w) => Date.parse(w.at) > from).reduce((s, w) => s + w.fmKg, 0),
      preStockFmKg: feedInfo[feedId]?.preStockFmKg ?? 0,
      recentPreStockFmKg: (feedInfo[feedId]?.preStock ?? []).filter((w) => Date.parse(w.at) > from).reduce((s, w) => s + w.fmKg, 0),
      usePerDayFmKg: use, useDays: useDays(feedInfo[feedId]?.consumedFmKg ?? []), usage: cons ? null : usageOf(feedInfo[feedId]?.consumedFmKg ?? []), ...range(remainingFmKg, use),
    };
  }

  // Reihenfolge, in der die nächste Fütterung je Futtermittel abbuchen würde (für die Vorauswahl der Charge)
  /** @type {Record<string, string[]>} */
  const nextOrder = {};
  for (const feedId of new Set(Object.values(batches).map((b) => b.feedId))) nextOrder[feedId] = fifo(feedId).map((b) => b.id);
  return { batches, storages: byStorage, feeds: byFeed, warnings, inventoryLog, nextOrder, withdrawals, costLog, consumption };
}

/**
 * Preise einer Charge: eingegeben je t FM oder je t TM, das andere mit dem aktuellen TS-Gehalt der Charge
 * (sonst des Futtermittels) berechnet. Ohne TS-Gehalt ist der nicht eingegebene Preis `undefined`.
 * @param {{pricePerT?:number, pricePerTDm?:number, dmFraction?:number}} batch
 * @param {{dmFraction?:number}|undefined} feed
 * @returns {{fm?:number, dm?:number, basis?:'fm'|'dm'}}
 */
export function batchPrices(batch, feed) {
  const dmf = batch.dmFraction ?? feed?.dmFraction;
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
 * € je t FM einer Charge für die Kostenrechnung (TM-Preis × aktueller TS-Gehalt).
 * @param {{pricePerT?:number, pricePerTDm?:number, dmFraction?:number}} batch
 * @param {{dmFraction?:number}|undefined} feed
 * @returns {number|undefined}
 */
export function batchPricePerTFm(batch, feed) {
  return batchPrices(batch, feed).fm;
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

/**
 * Prüft eine neue Charge vor dem Speichern. Leere Liste = in Ordnung.
 * @param {{feedId:string, storageId:string, fmKg:number, date:string, count?:number, balesWeighed?:boolean, dmFraction?:number, pricePerT?:number, pricePerTDm?:number}} batch
 * @param {{feeds: Record<string, Feed>, storages: Record<string, {id:string}>, today: string}} context
 * @returns {string[]}
 */
export function validateBatch(batch, { feeds, storages, today }) {
  const problems = [];
  if (!feeds[batch.feedId]) problems.push('Bitte ein Futtermittel auswählen.');
  if (!storages[batch.storageId]) problems.push('Bitte einen Lagerort auswählen.');
  if (!(Number.isFinite(batch.fmKg) && batch.fmKg > 0)) problems.push('Die Menge muss größer als 0 sein.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(batch.date ?? '')) problems.push('Bitte ein Datum eingeben.');
  else if (batch.date > today) problems.push('Das Datum darf nicht in der Zukunft liegen.');
  if (batch.count !== undefined && !(Number.isInteger(batch.count) && batch.count >= 1)) problems.push('Die Stückzahl muss eine ganze Zahl ab 1 sein.');
  if (batch.balesWeighed !== undefined && typeof batch.balesWeighed !== 'boolean') problems.push('Bitte angeben, ob das Stückgewicht gewogen ist.');
  if (batch.dmFraction !== undefined && !(Number.isFinite(batch.dmFraction) && batch.dmFraction > 0 && batch.dmFraction <= 1)) problems.push('Der TS-Gehalt muss über 0 % und höchstens 100 % sein.');
  problems.push(...validateBatchPrice(batch));
  return problems;
}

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
