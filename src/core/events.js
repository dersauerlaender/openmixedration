// Ereignisse: unveränderliche Bewegungsdaten. Alles Weitere (Historie, Lager, Statistik) wird daraus berechnet.

import { feedingTargets } from './ration.js';
import { evaluateLoading, readingAmounts, summarizeLoading, sessionFeeds } from './loading.js';
import { unloadAmounts, groupTargets } from './unloading.js';
import { fmToDm } from './units.js';
import { loadingTargets, compensatedGroupTargets } from './compensation.js';

/** @typedef {import('./types.js').Ration} Ration */
/** @typedef {import('./types.js').Feed} Feed */

export const EVENT_TYPES = /** @type {const} */ ({
  feedingCompleted: 'feeding.completed',
  feedingVoided: 'feeding.voided',
  masterDataChanged: 'masterdata.changed',
  batchStored: 'batch.stored',
  batchPriceChanged: 'batch.priceChanged',
  discardRecorded: 'discard.recorded',
  inventoryCounted: 'inventory.counted',
  entryVoided: 'entry.voided',
  feedingCorrected: 'feeding.corrected',
  conflictResolved: 'masterdata.conflictResolved',
  dmMeasured: 'dm.measured',
  wagonUnloaded: 'wagon.unloaded',
  wagonDiscarded: 'wagon.discarded',
  wagonStored: 'wagon.stored',
  balesCounted: 'bales.counted',
  batchMoved: 'batch.moved',
  batchBaleWeightSet: 'batch.baleWeightSet',
  batchCorrected: 'batch.corrected',
  supplementConsumed: 'supplement.consumed',
  siloMeasured: 'silo.measured',
  siloDimensioned: 'silo.dimensioned',
  mixDmMeasured: 'mix.dmMeasured',
  feedLevelRecorded: 'feed.levelRecorded',
  milkRecorded: 'milk.recorded',
  milkPriceSet: 'milk.priceSet',
  duplicateConfirmed: 'duplicate.confirmed',
  weatherDayRecorded: 'weather.dayRecorded',
  feedAnalysed: 'feed.analysed',
  milkAnalysed: 'milk.analysed',
});

/** Aktuelle Schemaversion je Ereignistyp */
export const SCHEMA_VERSIONS = {
  'feeding.completed': 1, 'feeding.voided': 1, 'masterdata.changed': 1,
  'batch.stored': 1, 'batch.priceChanged': 1, 'discard.recorded': 1, 'inventory.counted': 1, 'entry.voided': 1, 'feeding.corrected': 1, 'masterdata.conflictResolved': 1, 'dm.measured': 1,
  'wagon.unloaded': 1, 'wagon.discarded': 1, 'wagon.stored': 1, 'bales.counted': 1, 'batch.moved': 1, 'batch.baleWeightSet': 1, 'batch.corrected': 1,
  'supplement.consumed': 1, 'silo.measured': 1, 'silo.dimensioned': 1, 'mix.dmMeasured': 1,
  'feed.levelRecorded': 1, 'milk.recorded': 1, 'milk.priceSet': 1, 'duplicate.confirmed': 1, 'weather.dayRecorded': 1, 'feed.analysed': 1, 'milk.analysed': 1,
};

/**
 * @typedef {Object} OmrEvent
 * @property {string} id UUIDv7
 * @property {string} type
 * @property {number} schemaVersion
 * @property {string} deviceId
 * @property {string} occurredAt ISO, wann es passiert ist
 * @property {string} recordedAt ISO, wann es erfasst wurde
 * @property {any} payload
 */

/**
 * Baut ein Ereignis in der Grundform und prüft die Pflichtfelder.
 * @param {{id:string, type:string, deviceId:string, occurredAt:string, recordedAt:string, payload:any}} input
 * @returns {OmrEvent}
 */
export function makeEvent(input) {
  const schemaVersion = SCHEMA_VERSIONS[/** @type {keyof typeof SCHEMA_VERSIONS} */ (input.type)];
  if (!schemaVersion) throw new Error(`Unbekannter Ereignistyp: ${input.type}`);
  const event = { id: input.id, type: input.type, schemaVersion, deviceId: input.deviceId, occurredAt: input.occurredAt, recordedAt: input.recordedAt, payload: input.payload };
  const problem = validateEvent(event);
  if (problem) throw new Error(problem);
  return event;
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/**
 * Prüft die Grundform eines Ereignisses. Gibt eine Fehlermeldung zurück oder null.
 * @param {any} e
 * @returns {string|null}
 */
export function validateEvent(e) {
  if (!e || typeof e !== 'object') return 'Ereignis ist kein Objekt';
  for (const key of ['id', 'type', 'deviceId', 'occurredAt', 'recordedAt']) {
    if (typeof e[key] !== 'string' || !e[key]) return `Ereignis ohne ${key}`;
  }
  if (!ISO.test(e.occurredAt) || !ISO.test(e.recordedAt)) return `Ereignis ${e.id}: Zeitpunkte müssen ISO-8601 in UTC sein`;
  if (typeof e.schemaVersion !== 'number' || e.schemaVersion < 1) return `Ereignis ${e.id}: ungültige Schemaversion`;
  if (e.payload === undefined || e.payload === null || typeof e.payload !== 'object') return `Ereignis ${e.id}: Inhalt fehlt`;
  return null;
}

/**
 * Ohne erfasstes Entladen bleibt eine Reserve (Rest für eine andere Gruppe) anteilig zur geladenen Menge im Wagen.
 * @param {any} perGroup @param {{actualFmKg:number, targetFmKg:number}} total
 */
function reserveWithoutUnloading(perGroup, total) {
  const reserve = (perGroup?.groups ?? []).filter((/** @type {any} */ g) => g.reserve).reduce((/** @type {number} */ s, /** @type {any} */ g) => s + g.targetFmKg, 0);
  if (!(reserve > 0)) return undefined;
  return total.targetFmKg > 0 ? reserve * (total.actualFmKg / total.targetFmKg) : 0;
}

/**
 * Inhalt eines Ereignisses „Fütterung abgeschlossen“: eine vollständige Momentaufnahme mit Soll, Ist,
 * allen Waagenständen und den damals gültigen TS-Gehalten. Spätere Änderungen an Ration oder Futtermitteln
 * ändern eine gespeicherte Fütterung nicht.
 * @param {{
 *   ration: Ration, feedsById: Record<string, Feed>, groupName?: string,
 *   setup: {animalCount:number, refusalAllowance:number, hours:number, scaleMode:'cumulative'|'perStep', startReading?:number},
 *   session: import('./loading.js').LoadingSession, startedAt: string, completedAt: string
 * }} input
 */
export function buildFeedingCompletedPayload(input) {
  const { ration, setup, session } = input;
  // Während der Beladung geänderte TS-Gehalte gelten für die ganze Fütterung
  const feedsById = sessionFeeds(session, input.feedsById);
  /** @type {{feedId:string, from:number, to:number, at:string}[]} */
  const dmChanges = [];
  /** @type {Record<string, number>} */
  const current = {};
  for (const c of session.dmChanges ?? []) {
    const from = current[c.feedId] ?? input.feedsById[c.feedId]?.dmFraction;
    dmChanges.push({ feedId: c.feedId, from, to: c.dmFraction, at: c.at });
    current[c.feedId] = c.dmFraction;
  }
  // Mit mitgefütterten Gruppen ist das Soll die Summe aller Gruppen
  const basePerGroup = input.groups?.length ? groupTargets(ration, feedsById, input.groups, setup.hours) : undefined;
  const baseTargets = basePerGroup
    ? basePerGroup.total
    : feedingTargets(ration, feedsById, { animalCount: setup.animalCount, refusalAllowance: setup.refusalAllowance, hours: setup.hours });
  // Ausgleich einer Fehlbeladung: Soll ab dem Schritt angepasst; das Mehr an die Hauptgruppe oder als Rest
  const adjust = /** @type {any} */ (session).adjust;
  const targets = loadingTargets(session, ration, feedsById, baseTargets);
  const adjustment = /** @type {any} */ (targets).adjustment;
  const restMode = adjust?.unloadMode === 'rest';
  const perGroup = basePerGroup && adjustment
    ? { ...basePerGroup, groups: compensatedGroupTargets(basePerGroup.groups, adjustment.extraFmKg, adjust.unloadMode) }
    : basePerGroup;
  const evaluation = evaluateLoading(session, ration, feedsById, targets);
  if (evaluation.currentStepId !== undefined) throw new Error('Die Beladung hat noch offene Schritte');
  const summary = summarizeLoading(evaluation, targets);
  const unloadAmountsById = input.unloading ? unloadAmounts(input.unloading) : new Map();
  const unloads = (input.unloading?.readings ?? []).map((r) => ({ id: r.id, groupId: r.groupId, at: r.at, value: r.value, fmKg: unloadAmountsById.get(r.id) ?? 0 }));
  const amounts = readingAmounts(session);

  /** @type {Record<string, {name:string, dmFraction:number}>} */
  const feeds = {};
  const useFeed = (id) => {
    if (!id || !feedsById[id]) return;
    const f = /** @type {any} */ (feedsById[id]);
    // Mischsilo: Anteile und TS-Gehalte der Futtermittel im Silo mitspeichern
    feeds[id] = { name: f.name, dmFraction: f.dmFraction, ...(f.components ? { components: f.components } : {}) };
  };
  for (const item of ration.items) {
    if (item.kind === 'feed') useFeed(item.feedId);
    if (item.kind === 'category') item.feeds.forEach((f) => useFeed(f.feedId));
  }

  const steps = evaluation.steps.map((s) => {
    const state = session.steps[s.stepId] ?? {};
    if (s.kind !== 'load') return { stepId: s.stepId, kind: s.kind, ...state };
    const ls = /** @type {any} */ (s);
    const readings = session.readings
      .filter((r) => r.stepId === s.stepId)
      .map((r) => {
        const fmKg = amounts.get(r.id) ?? 0;
        return { id: r.id, at: r.at, kind: r.kind, value: r.value, feedId: r.feedId, fmKg, dmKg: r.feedId ? fmToDm(fmKg, feedsById[r.feedId].dmFraction) : 0 };
      });
    return { stepId: s.stepId, kind: 'load', itemId: ls.itemId, target: ls.target, actualFmKg: ls.actualFmKg, actualDmKg: ls.actualDmKg, readings, ...state };
  });

  // Als reines JSON zurückgeben (ohne undefined-Felder), damit gespeicherte und gelesene Ereignisse gleich sind
  return JSON.parse(JSON.stringify({
    rationId: ration.id,
    rationName: ration.name,
    // Rationsübergang: Tag, Anteil der neuen und Kennung der vorherigen Ration
    transition: /** @type {any} */ (ration).transition?.failed ? undefined : /** @type {any} */ (ration).transition,
    // Weide: Aufnahme und Wirkung auf die Mischung
    pasture: /** @type {any} */ (ration).pastureApplied?.failed ? undefined : /** @type {any} */ (ration).pastureApplied,
    // Gerechnete Ration, wenn sie von der gespeicherten abweicht: zum Korrigieren, auch nach späteren Änderungen
    fed: /** @type {any} */ (ration).pastureApplied || /** @type {any} */ (ration).transition ? { items: ration.items, sequence: ration.sequence, coGroups: /** @type {any} */ (ration).coGroups } : undefined,
    // Für diese Ration ausgeschlossene Chargen: die Lagerrechnung bucht nicht von ihnen ab
    excludedBatchIds: /** @type {any} */ (ration).excludedBatchIds?.length ? /** @type {any} */ (ration).excludedBatchIds : undefined,
    groupId: input.groups?.[0]?.groupId ?? ration.groupId,
    groupName: input.groupName,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    animalCount: setup.animalCount,
    refusalAllowance: setup.refusalAllowance,
    hours: setup.hours,
    scaleMode: setup.scaleMode,
    startReading: setup.startReading ?? 0,
    // Stufe der Waage und Feinwaage-Grenze, für den möglichen Mischindex
    scaleStepKg: session.scaleStep,
    fineScaleLimitKg: session.scaleStep ? session.fineScaleLimitKg : undefined,
    feeds,
    // shownDeviation ist nur Anzeige beim Beladen; gespeichert wird genau gerechnet
    items: summary.items.map(({ shownDeviation: _shown, ...i }) => ({ ...i, feedId: /** @type {any} */ (ration.items.find((x) => x.id === i.itemId))?.feedId })),
    steps,
    dmChanges: dmChanges.length ? dmChanges : undefined,
    batches: session.batchChoice && Object.keys(session.batchChoice).length ? session.batchChoice : undefined,
    // Mitgefütterte Gruppen und Entladen (ohne Entladen geht alles an die Hauptgruppe)
    groups: input.groups?.length ? input.groups.map((g, i) => ({ ...g, targetFmKg: perGroup?.groups[i].targetFmKg ?? summary.total.targetFmKg })) : undefined,
    unloads: unloads.length ? unloads : undefined,
    // Aus dem Wagen übernommener Rest der vorigen Mischung (schon bei seiner Fütterung vom Lager abgebucht)
    carriedOver: input.carriedOver?.length ? input.carriedOver : undefined,
    wagonRemainderFmKg: input.unloading
      ? summary.total.actualFmKg + (input.carriedOver ?? []).reduce((s, c) => s + c.fmKg, 0) - unloads.reduce((s, u) => s + u.fmKg, 0)
      : reserveWithoutUnloading(perGroup ?? (restMode && adjustment ? { groups: compensatedGroupTargets([], adjustment.extraFmKg, 'rest') } : undefined), summary.total),
    adjustment: adjustment ? { stepId: adjustment.stepId, factor: adjustment.factor, extraFmKg: adjustment.extraFmKg, extraDmKg: adjustment.extraDmKg, unloadMode: adjust.unloadMode ?? 'main' } : undefined,
    totals: summary.total,
  }));
}

/**
 * Für eine Position geladene Futtermittel (freie Kategorie: mehrere), größte Menge zuerst
 * @param {any} payload Inhalt einer Fütterung @param {string} itemId @returns {{feedId:string, fmKg:number}[]}
 */
export function loadedFeeds(payload, itemId) {
  /** @type {Record<string, number>} */
  const sum = {};
  for (const s of payload.steps ?? []) if (s.itemId === itemId) for (const r of s.readings ?? []) if (r.feedId) sum[r.feedId] = (sum[r.feedId] ?? 0) + (r.fmKg ?? 0);
  return Object.entries(sum).filter(([, fmKg]) => fmKg > 0).map(([feedId, fmKg]) => ({ feedId, fmKg })).sort((x, y) => y.fmKg - x.fmKg);
}

/**
 * Historie der Fütterungen: abgeschlossene Fütterungen ohne stornierte, neueste zuerst.
 * @param {OmrEvent[]} events
 */
export function feedingHistory(events) {
  return resolveFeedings(events).sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0));
}

/**
 * Fütterungen mit ihrer gültigen Fassung: Gibt es Korrekturen, gilt die zuletzt erfasste (recordedAt, dann ID).
 * Das Original bleibt erhalten. Stornierte Fütterungen tragen `voided`.
 * @param {OmrEvent[]} events
 * @returns {{id:string, event:OmrEvent, original:OmrEvent, payload:any, occurredAt:string, corrections:OmrEvent[], voided?:OmrEvent}[]}
 */
export function resolveFeedings(events) {
  const voided = new Map();
  /** @type {Map<string, OmrEvent[]>} */
  const corrections = new Map();
  for (const e of events) {
    if (e.type === EVENT_TYPES.feedingVoided) voided.set(e.payload.feedingId, e);
    if (e.type === EVENT_TYPES.feedingCorrected) corrections.set(e.payload.feedingId, [...(corrections.get(e.payload.feedingId) ?? []), e]);
  }
  const byRecorded = (a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : 1);
  return events
    .filter((e) => e.type === EVENT_TYPES.feedingCompleted)
    .map((e) => {
      const list = (corrections.get(e.id) ?? []).sort(byRecorded);
      const last = list.at(-1);
      return { id: e.id, event: e, original: e, payload: last ? last.payload.replacement : e.payload, occurredAt: last ? last.occurredAt : e.occurredAt, corrections: list, voided: voided.get(e.id) };
    });
}

/**
 * Gültige, nicht stornierte Fütterungen (für Lager und Auswertungen), nach Fütterungszeit, älteste zuerst. Die Ereignisse
 * selbst stehen in der Reihenfolge der Erfassung; eine nachgetragene Fütterung gehört aber an ihren Zeitpunkt.
 * @param {OmrEvent[]} events
 */
export function effectiveFeedings(events) {
  return resolveFeedings(events).filter((f) => !f.voided)
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0));
}

/** Lagerbewegungen, die ohne Menge nichts aussagen */
const NEEDS_AMOUNT = new Set(['batch.stored', 'batch.moved', 'discard.recorded', 'inventory.counted']);

/**
 * Fehlt die Menge oder ist sie keine brauchbare Zahl? Die Lagerrechnung bricht daran nicht ab, sondern zeigt falsche Bestände
 * (eine Inventur ohne Menge setzt eine volle Charge auf 0). Einzelne Eingaben beim Laden dürfen negativ sein oder fehlen.
 * @param {OmrEvent} e
 */
export function hasDamagedAmount(e) {
  const p = e.payload;
  const amount = (/** @type {any} */ x) => Number.isFinite(x) && x >= 0;
  if (NEEDS_AMOUNT.has(e.type)) return !amount(p?.fmKg) || !(p.dmKg === undefined || p.dmKg === null || amount(p.dmKg));
  if (e.type !== 'feeding.completed' || !Array.isArray(p?.steps)) return false;
  return p.steps.some((/** @type {any} */ s) => Array.isArray(s?.readings) && s.readings.some((/** @type {any} */ r) => r && r.fmKg !== undefined && r.fmKg !== null && !Number.isFinite(r.fmKg)));
}

/**
 * Einträge mit unbrauchbarer Menge und solche, an denen eine Rechnung scheitert, für die Anzeige übergehen: Ein einziger beschädigter Eintrag (über Server oder Ordner auch von einem anderen Gerät)
 * würde sonst die ganze App lahmlegen, und löschen lässt er sich nicht. Gespeichert bleibt er, nach einem App-Update kann er wieder lesbar sein.
 * @param {OmrEvent[]} events @param {(events: OmrEvent[]) => void} probe Rechnung, die bei beschädigtem Inhalt wirft
 * @returns {{events: OmrEvent[], skipped: OmrEvent[]}} lässt sich die Ursache eines Abbruchs nicht einzeln finden, bleiben diese Einträge
 */
export function readableEvents(events, probe) {
  const damaged = events.filter(hasDamagedAmount);
  if (damaged.length) {
    const rest = readableEvents(events.filter((e) => !hasDamagedAmount(e)), probe);
    return { events: rest.events, skipped: [...damaged, ...rest.skipped] };
  }
  const works = (/** @type {OmrEvent[]} */ list) => { try { probe(list); return true; } catch { return false; } };
  if (works(events)) return { events, skipped: [] };
  /** @type {OmrEvent[]} */
  const good = [];
  /** @type {OmrEvent[]} */
  const skipped = [];
  for (const e of events) (works([e]) ? good : skipped).push(e);
  return skipped.length && works(good) ? { events: good, skipped } : { events, skipped: [] };
}
