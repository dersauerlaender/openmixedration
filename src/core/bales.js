// Ballen: Anzahl je Charge (verfüttert, verworfen, übrig) und Ballengewicht. Das Gewicht kommt zuerst aus der
// Einlagerung (Menge / Anzahl), sobald Beladungen mit gezählten Ballen gewogen sind, aus diesen.
// Ballen lassen sich auch direkt bei einer Gruppe verbuchen (ohne gewogene Mischration): Menge = Anzahl × Gewicht.

import { effectiveFeedings } from './events.js';
import { batchOrder, storageMixFeeds, voidedIds, withdrawalMode, levelTracked } from './stock.js';
import { feedingIntake } from './trough.js';
import { eatingHours } from './eating.js';
import { feedingGroupShares as feedingGroupSharesOf } from './unloading.js';

const EPS = 1e-9;

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/**
 * @param {OmrEvent[]} events
 * @returns {Record<string, {batchId:string, feedId:string, storageId:string, storedCount:number, storedFmKg:number, fedCount:number,
 *   discardedCount:number, openedCount:number, remainingCount:number, inventoryCountDiff:number, weighedBales:number, weighedFmKg:number, setKgPerBale?:number, kgPerBale:number, storedWeighed:boolean,
 *   basis:'weighed'|'set'|'stored'}>}
 */
export function baleBatchStats(events) {
  const voided = voidedIds(events);
  /** @type {Record<string, any>} */
  const out = {};
  for (const e of events) {
    if (e.type !== 'batch.stored' || voided.has(e.id) || !(e.payload.count > 0)) continue;
    out[e.id] = { batchId: e.id, feedId: e.payload.feedId, storageId: e.payload.storageId, storedCount: e.payload.count, storedFmKg: e.payload.fmKg,
      storedWeighed: e.payload.balesWeighed === true,
      fedCount: 0, discardedCount: 0, openedCount: 0, remainingCount: 0, weighedBales: 0, weighedFmKg: 0, kgPerBale: 0, basis: 'stored' };
  }
  // Abgänge mit Zeitpunkt, damit eine Inventur in Stück den Stand zu ihrem Zeitpunkt ersetzen kann
  /** @type {Record<string, {at:string, count:number}[]>} */
  const outflow = {};
  const leave = (/** @type {string} */ batchId, /** @type {string} */ at, /** @type {number} */ count) => { (outflow[batchId] ??= []).push({ at, count }); };
  for (const f of effectiveFeedings(events)) {
    for (const b of f.payload.bales ?? []) if (out[b.batchId]) { out[b.batchId].fedCount += b.count; leave(b.batchId, f.occurredAt, b.count); }
  }
  /** @type {OmrEvent[]} */
  const counts = [];
  for (const e of events) {
    if (voided.has(e.id)) continue;
    const s = out[e.payload?.batchId];
    if (!s) continue;
    if (e.type === 'bales.counted') {
      s.fedCount += e.payload.fedCount ?? 0;
      s.discardedCount += e.payload.discardedCount ?? 0;
      leave(s.batchId, e.occurredAt, (e.payload.fedCount ?? 0) + (e.payload.discardedCount ?? 0));
      if (e.payload.fedCount > 0 && e.payload.fmKg > 0) { s.weighedBales += e.payload.fedCount; s.weighedFmKg += e.payload.fmKg; }
    }
    if (e.type === 'discard.recorded' && e.payload.count > 0) { s.discardedCount += e.payload.count; leave(s.batchId, e.occurredAt, e.payload.count); }
    if (e.type === 'batch.baleWeightSet') s.setKgPerBale = e.payload.kgPerBale;
    // Neu geöffneter Ballen (Verbrauch ohne Futteraufnahme): zählt als verbraucht, der Rest steckt im Stand
    if (e.type === 'feed.levelRecorded' && e.payload.opened) { s.openedCount += 1; leave(s.batchId, e.occurredAt, 1); }
    if (e.type === 'inventory.counted' && Number.isFinite(e.payload.count)) counts.push(e);
  }
  // Inventur in Stück: Differenz zum Stand zu ihrem Zeitpunkt (einschließlich früherer Inventuren)
  counts.sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0));
  for (const e of counts) {
    const s = out[e.payload.batchId];
    const gone = (outflow[s.batchId] ?? []).filter((x) => x.at <= e.occurredAt).reduce((sum, x) => sum + x.count, 0);
    s.inventoryCountDiff = (s.inventoryCountDiff ?? 0) + e.payload.count - (s.storedCount - gone + (s.inventoryCountDiff ?? 0));
  }
  for (const s of Object.values(out)) {
    s.inventoryCountDiff ??= 0;
    s.remainingCount = s.storedCount - s.fedCount - s.discardedCount - s.openedCount + s.inventoryCountDiff;
    // Gewogene Beladungen schlagen von Hand gesetzt schlägt die Einlagerung (dort gewogen oder geschätzt)
    if (s.weighedBales > 0) { s.kgPerBale = s.weighedFmKg / s.weighedBales; s.basis = 'weighed'; }
    else if (s.setKgPerBale > 0) { s.kgPerBale = s.setKgPerBale; s.basis = 'set'; }
    else { s.kgPerBale = s.storedFmKg / s.storedCount; if (s.storedWeighed) s.basis = 'weighed'; }
  }
  return out;
}

/**
 * Positionen, die sich in kg FM vorlegen lassen (alles ohne gezählte Ballen), nach Name sortiert: je offene Charge,
 * bei Entnahme „nacheinander“ nur die vorderste des Lagers, ein Lager mit Entnahme „zusammen“ als eine Position.
 * @param {ReturnType<typeof import('./stock.js').computeStock>} stock
 * @param {{feed: Record<string, any>, storage: Record<string, any>}} master
 * @param {ReturnType<typeof baleBatchStats>} baleStats
 * @returns {{key:string, kind:'batch'|'storage', batchId?:string, feedId:string, name:string, storageName:string, storedAt?:string,
 *   remainingFmKg:number, dmFraction:number, components?: {feedId:string, name:string, share:number, dmFraction:number}[]}[]}
 */
export function freeFeedOptions(stock, master, baleStats) {
  const open = Object.values(stock.batches).filter((b) => !b.empty && b.remainingFmKg > EPS);
  const counted = (/** @type {{id:string, storageId:string}} */ b) => master.storage[b.storageId]?.kind === 'bales' && (baleStats[b.id]?.remainingCount ?? 0) > 0;
  /** @type {ReturnType<typeof freeFeedOptions>} */
  const out = [];
  // Reihenfolge wie bei der Abbuchung: nach Alter, bei „neueste zuerst“ umgekehrt
  const first = (/** @type {string} */ storageId) => {
    const list = open.filter((b) => b.storageId === storageId).sort((a, b) => (a.storedAt < b.storedAt ? -1 : a.storedAt > b.storedAt ? 1 : a.id < b.id ? -1 : 1));
    return batchOrder(master.storage[storageId]) === 'lifo' ? list.at(-1) : list[0];
  };
  for (const b of open) {
    const mode = withdrawalMode(master.storage[b.storageId]);
    if (mode === 'together' || counted(b) || (mode === 'sequential' && first(b.storageId)?.id !== b.id)) continue;
    const feed = master.feed[b.feedId];
    out.push({ key: b.id, kind: 'batch', batchId: b.id, feedId: b.feedId, name: feed?.name ?? '', storageName: master.storage[b.storageId]?.name ?? '',
      storedAt: b.storedAt, remainingFmKg: b.remainingFmKg, dmFraction: b.dmFraction ?? feed?.dmFraction ?? 0 });
  }
  for (const mix of Object.values(storageMixFeeds(stock, master))) {
    const remainingFmKg = open.filter((b) => b.storageId === mix.storageId).reduce((s, b) => s + b.remainingFmKg, 0);
    if (!(remainingFmKg > EPS)) continue;
    out.push({ key: mix.id, kind: 'storage', feedId: mix.id, name: mix.name, storageName: master.storage[mix.storageId]?.name ?? '',
      remainingFmKg, dmFraction: mix.dmFraction, components: mix.components });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'de') || ((a.storedAt ?? '') < (b.storedAt ?? '') ? -1 : 1));
}

/**
 * Inhalt einer direkt verbuchten Ballenfütterung (normale Fütterung ohne Soll, markiert als baleFeeding).
 * @param {{groupId?:string, groupName?:string, animalCount?:number, hours?:number|null, groups?: {groupId:string, groupName?:string, animalCount:number}[],
 *   completedAt:string, newId:() => string, rationId?:string, rationName?:string,
 *   lines: {batchId?:string, feedId:string, name:string, dmFraction:number, count?:number, kgPerBale?:number, fmKg?:number, discardFmKg?:number,
 *     components?: {feedId:string, name:string, share:number, dmFraction:number}[]}[]}} input
 */
export function buildBaleFeedingPayload(input) {
  /** @type {Record<string, {name:string, dmFraction:number, components?:any[]}>} */
  const feeds = {};
  const items = [];
  const steps = [];
  for (const [i, l] of input.lines.entries()) {
    // Ballen: Anzahl × Ballengewicht minus Verwurf dieser Charge; direkt verfüttert in kg: die eingegebene Menge
    const fm = (l.fmKg ?? l.count * l.kgPerBale) - (l.discardFmKg ?? 0);
    const dm = fm * l.dmFraction;
    feeds[l.feedId] = { name: l.name, dmFraction: l.dmFraction, components: l.components };
    const itemId = `bale-${i + 1}`;
    items.push({ itemId, kind: 'feed', feedId: l.feedId, basis: 'fm', targetFmKg: fm, targetDmKg: dm, actualFmKg: fm, actualDmKg: dm, deviationFmKg: 0, deviationDmKg: 0, deviation: null });
    steps.push({ stepId: itemId, kind: 'load', itemId, actualFmKg: fm, actualDmKg: dm,
      readings: [{ id: input.newId(), at: input.completedAt, kind: 'direct', value: fm, feedId: l.feedId, fmKg: fm, dmKg: dm }] });
  }
  const fmKg = items.reduce((s, x) => s + x.actualFmKg, 0);
  const dmKg = items.reduce((s, x) => s + x.actualDmKg, 0);
  // Mehrere Gruppen: nach Tierzahl aufgeteilt. Ohne Stunden (nach Bedarf) ergibt sich die Dauer aus der nächsten Vorlage.
  const groups = input.groups ?? [{ groupId: /** @type {string} */ (input.groupId), groupName: input.groupName, animalCount: /** @type {number} */ (input.animalCount) }];
  const animals = groups.reduce((s, g) => s + g.animalCount, 0);
  const hours = input.hours === undefined && input.groups ? null : input.hours;
  return JSON.parse(JSON.stringify({
    rationId: input.rationId, rationName: input.rationName ?? (input.lines.some((l) => l.count > 0) ? 'Ballen' : 'Direkt verfüttert'), groupId: groups[0].groupId, groupName: groups.length > 1 ? groups.map((g) => g.groupName).join(', ') : groups[0].groupName,
    startedAt: input.completedAt, completedAt: input.completedAt,
    animalCount: groups[0].animalCount, refusalAllowance: 0, hours, openEnded: hours === null ? true : undefined, scaleMode: 'perStep', startReading: 0,
    feeds, items, steps, baleFeeding: true,
    groups: groups.map((g) => ({ groupId: g.groupId, groupName: g.groupName, animalCount: g.animalCount, refusalAllowance: 0, targetFmKg: animals > 0 ? (fmKg * g.animalCount) / animals : fmKg / groups.length })),
    discards: input.lines.filter((l) => (l.discardFmKg ?? 0) > 0).map((l) => ({ batchId: l.batchId, feedId: l.feedId, fmKg: l.discardFmKg })),
    batches: Object.fromEntries(input.lines.filter((l) => l.batchId).map((l) => [l.feedId, l.batchId])),
    bales: input.lines.filter((l) => l.count > 0).map((l) => ({ batchId: l.batchId, feedId: l.feedId, count: l.count, kgPerBale: l.kgPerBale })),
    totals: { targetFmKg: fmKg, targetDmKg: dmKg, actualFmKg: fmKg, actualDmKg: dmKg, deviationFmKg: 0, deviationDmKg: 0, deviationFm: null, deviationDm: null },
  }));
}

/**
 * @param {{groupId?:string, animalCount?:number, hours?:number, groups?: {groupId:string, animalCount:number}[],
 *   lines: {batchId?:string, feedId:string, count?:number, kgPerBale?:number, fmKg?:number, discardFmKg?:number}[]}} input
 * @returns {string[]}
 */
export function validateBaleFeeding(input) {
  /** @type {string[]} */ const problems = [];
  const groups = input.groups ?? (input.groupId ? [{ groupId: input.groupId, animalCount: /** @type {number} */ (input.animalCount) }] : []);
  if (!groups.length) problems.push('Bitte eine Gruppe wählen.');
  if (groups.some((g) => !(g.animalCount > 0))) problems.push('Bitte die Tierzahl angeben.');
  if (input.hours !== undefined && !(input.hours > 0 && input.hours <= 24 * 14)) problems.push('Die Stunden bis zur nächsten Fütterung müssen zwischen 0 und 336 liegen.');
  if (input.lines.some((l) => (l.discardFmKg ?? 0) < 0 || (l.discardFmKg ?? 0) > (l.fmKg ?? (l.count ?? 0) * (l.kgPerBale ?? 0)) + 1e-9)) problems.push('Der Verwurf ist größer als die vorgelegte Menge.');
  const direct = input.lines.filter((l) => l.fmKg !== undefined);
  if (direct.some((l) => !(l.fmKg > 0))) problems.push('Bitte eine Menge größer 0 eingeben.');
  const lines = [...input.lines.filter((l) => l.fmKg === undefined && l.count > 0), ...direct.filter((l) => l.fmKg > 0)];
  if (!lines.length && !direct.length) problems.push('Bitte die Anzahl der Ballen eingeben.');
  if (input.lines.some((l) => l.fmKg === undefined && !(Number.isInteger((l.count ?? 0) * 2) && (l.count ?? 0) >= 0))) problems.push('Ballen bitte in ganzen oder halben Ballen eingeben.');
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
 * Futtermittel mit Verbrauch ohne Futteraufnahme werden nicht gefragt (ihr Bestand folgt den Ständen).
 * @param {any} payload @param {ReturnType<typeof baleBatchStats>} stats @param {ReturnType<typeof import('./stock.js').computeStock>} stock
 * @param {Record<string, any>} [feeds] Stammdaten der Futtermittel
 */
export function baleBatchesOfFeeding(payload, stats, stock, feeds = {}) {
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
    if (!(fmKg > EPS) || payload.baleFeeding || levelTracked(feeds[feedId])) continue;
    const chosen = payload.batches?.[feedId];
    const candidates = Object.values(stats).filter((s) => s.feedId === feedId && (s.remainingCount > 0 || s.batchId === chosen));
    const b = candidates.find((s) => s.batchId === chosen)
      ?? candidates.sort((x, y) => ((stock.batches[x.batchId]?.storedAt ?? '') < (stock.batches[y.batchId]?.storedAt ?? '') ? -1 : 1))[0];
    if (b) out.push({ batchId: b.batchId, feedId, fmKg });
  }
  return out;
}

/** Kürzere Vorlagen sind keine Grundlage für eine Hochrechnung (z. B. eine nachgetragene Korrektur kurz danach) */
export const MIN_ESTIMATE_BASIS_HOURS = 1;

/** Aus den letzten so vielen abgeschlossenen Vorlagen einer Gruppe wird ihr Verbrauch gemittelt */
export const ESTIMATE_BASIS_COUNT = 3;

/**
 * Verbrauch einer Gruppe aus ihren letzten Vorlagen nach Bedarf (Stichproben, neueste zuerst), egal mit welchen anderen
 * Gruppen zusammen: aufgenommene TM der Gruppe (ihr Anteil, vorgelegt plus Reste aus dem Trog minus später gefundene
 * Reste) und Tier-Stunden über die Fressstunden (Stand 12.12.2026). Eine noch offene Vorlage zählt nur, wenn die
 * nächste Vorlage geplant ist (`pending`): sie endet dann dort (bzw. bei „leer seit“) und hat die dort gefundenen Reste.
 * @param {{feedings:any[], hours:Map<string, Map<string, number|null>>, intake:ReturnType<typeof feedingIntake>}} ctx
 * @param {string} groupId @param {string} before nur Vorlagen davor
 * @param {{at:string, refusedDmKg:number, emptyAt?:string, feedingId?:string}} [pending] feedingId: die Vorlage, zu der die Reste angegeben sind
 */
function consumptionSamples(ctx, groupId, before, pending) {
  /** @type {{feedingId:string, eatenDmKg:number, animalHours:number}[]} */
  const out = [];
  let newest = true;
  for (let i = ctx.feedings.length - 1; i >= 0 && out.length < ESTIMATE_BASIS_COUNT; i--) {
    const f = ctx.feedings[i];
    if (f.occurredAt >= before || !f.payload.openEnded) continue;
    const sh = feedingGroupSharesOf(f.payload).find((x) => x.groupId === groupId);
    if (!sh) continue;
    const first = newest;
    newest = false;
    let hours = ctx.hours.get(f.event.id)?.get(groupId);
    let eaten = ctx.intake[f.event.id]?.byGroup[groupId]?.intakeDmKg ?? 0;
    if (hours === null || hours === undefined) {
      if (!pending || !first || (pending.feedingId && pending.feedingId !== f.event.id)) continue;
      const end = pending.emptyAt && pending.emptyAt < pending.at ? pending.emptyAt : pending.at;
      hours = (Date.parse(end) - Date.parse(f.occurredAt)) / 3600_000;
      eaten -= pending.refusedDmKg;
    }
    const animals = sh.animalCount ?? 0;
    if (!(hours >= MIN_ESTIMATE_BASIS_HOURS) || !(eaten > EPS) || !(animals > 0)) continue;
    out.push({ feedingId: f.event.id, eatenDmKg: eaten, animalHours: animals * hours });
  }
  return out;
}

/** Gemeinsame Grundlage der Schätzungen @param {OmrEvent[]} events */
function holdContext(events) {
  const feedings = effectiveFeedings(events).sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0));
  return { feedings, hours: eatingHours(events), intake: feedingIntake(events) };
}

/**
 * @param {ReturnType<typeof consumptionSamples>} samples @param {number} availableDmKg @param {number} animals @param {string} startIso @param {string} nowIso
 * @returns {Omit<BaleHoldEstimate, 'groups'|'lastEmptyAt'>|null}
 */
function holdFromSamples(samples, availableDmKg, animals, startIso, nowIso) {
  if (!samples.length || !(animals > 0) || !(availableDmKg > EPS)) return null;
  const rate = samples.reduce((s, x) => s + x.eatenDmKg, 0) / samples.reduce((s, x) => s + x.animalHours, 0);
  const hours = availableDmKg / (rate * animals);
  if (!(hours > 0) || !Number.isFinite(hours)) return null;
  const emptyAt = new Date(Date.parse(startIso) + hours * 3600_000).toISOString();
  const remainingHours = (Date.parse(emptyAt) - Date.parse(nowIso)) / 3600_000;
  return { basedOnFeedingId: samples[0].feedingId, basisCount: samples.length, dmPerAnimalHour: rate, dmPerAnimalDay: rate * 24, availableDmKg, animals, hours, emptyAt, remainingHours, overdue: remainingHours < 0 };
}

/**
 * Schätzungen je Gruppe zusammenfassen: Zeitpunkt der zuerst leeren Gruppe, Menge und Tiere aller geschätzten Gruppen.
 * @param {(Omit<BaleHoldEstimate, 'groups'|'lastEmptyAt'> & {groupId:string})[]} groups
 * @returns {BaleHoldEstimate|null}
 */
function combineHold(groups) {
  if (!groups.length) return null;
  const sorted = [...groups].sort((a, b) => (a.emptyAt < b.emptyAt ? -1 : a.emptyAt > b.emptyAt ? 1 : 0));
  const first = sorted[0];
  const animals = groups.reduce((s, g) => s + g.animals, 0);
  const rate = groups.reduce((s, g) => s + g.dmPerAnimalHour * g.animals, 0) / animals;
  return {
    ...first, basisCount: Math.max(...groups.map((g) => g.basisCount)), availableDmKg: groups.reduce((s, g) => s + g.availableDmKg, 0), animals,
    dmPerAnimalHour: rate, dmPerAnimalDay: rate * 24, lastEmptyAt: sorted[sorted.length - 1].emptyAt, groups: sorted,
  };
}

/**
 * @typedef {{basedOnFeedingId:string, basisCount:number, dmPerAnimalHour:number, dmPerAnimalDay:number, availableDmKg:number, animals:number,
 *   hours:number, emptyAt:string, remainingHours:number, overdue:boolean, lastEmptyAt:string,
 *   groups:{groupId:string, basedOnFeedingId:string, basisCount:number, dmPerAnimalHour:number, dmPerAnimalDay:number, availableDmKg:number, animals:number,
 *     hours:number, emptyAt:string, remainingHours:number, overdue:boolean}[]}} BaleHoldEstimate
 *   Oben: die zuerst leere Gruppe (emptyAt, hours, remainingHours), Menge und Tiere aller geschätzten Gruppen; lastEmptyAt: die zuletzt leere
 */

/**
 * Wie lange hält eine laufende Vorlage nach Bedarf, je Gruppe (eigener Trog)? Grundlage ist der tatsächliche Verbrauch
 * der Gruppe in ihren letzten (bis zu 3) abgeschlossenen Vorlagen, gemittelt über Tier-Stunden. Der Anteil der Gruppe an
 * der laufenden Vorlage (plus Reste, die im Trog blieben) wird damit hochgerechnet. Geschätzt werden die Gruppen, für die
 * die Vorlage noch läuft; ohne Grundlage für eine Gruppe fehlt sie. Keine Gruppe: null.
 * @param {OmrEvent[]} events @param {string} feedingId laufende Vorlage @param {string} nowIso
 * @param {string[]} [groupIds] nur diese Gruppen
 * @returns {BaleHoldEstimate|null}
 */
export function baleHoldEstimate(events, feedingId, nowIso, groupIds) {
  const ctx = holdContext(events);
  const current = ctx.feedings.find((f) => f.event.id === feedingId);
  if (!current || !current.payload.openEnded) return null;
  const hours = ctx.hours.get(feedingId);
  const groups = [];
  for (const sh of feedingGroupSharesOf(current.payload)) {
    const g = /** @type {string} */ (sh.groupId);
    if (hours?.get(g) !== null || (groupIds && !groupIds.includes(g))) continue;
    const available = ctx.intake[feedingId]?.byGroup[g]?.intakeDmKg ?? 0;
    const e = holdFromSamples(consumptionSamples(ctx, g, current.occurredAt), available, sh.animalCount ?? 0, current.occurredAt, nowIso);
    if (e) groups.push({ groupId: g, ...e });
  }
  return combineHold(groups);
}

/**
 * Anzahl beim Vorlegen mit − und ＋ ändern: von 0 gleich auf einen ganzen Ballen (der Normalfall), sonst in halben Schritten.
 * Ist nur noch ein halber da, kommt ein halber.
 * @param {number} count bisher @param {1|-1} direction @param {number} [remaining] Ballen übrig
 */
export function stepBaleCount(count, direction, remaining = Infinity) {
  if (direction > 0 && !(count > 0)) return remaining >= 1 || !(remaining > 0) ? 1 : 0.5;
  return Math.max(0, count + direction / 2);
}

/**
 * Gruppen nach Bedarf, zusammengefasst nach ihrer letzten Fütterung (wer zuletzt zusammen Futter bekam, bekommt es meist wieder
 * zusammen), dringendste zuerst: nach dem geschätzten Leer-Zeitpunkt, ohne Schätzung nach der letzten Fütterung; noch nie
 * gefütterte ganz vorn. Reihenfolge der Gruppen wie übergeben.
 * @param {OmrEvent[]} events @param {string[]} groupIds @param {string} nowIso
 * @returns {{groupIds:string[], feedingId:string|null, fedAt:string|null, estimate:BaleHoldEstimate|null}[]}
 */
export function onDemandClusters(events, groupIds, nowIso) {
  const feedings = effectiveFeedings(events);
  /** @type {Map<string, {groupIds:string[], feedingId:string|null, fedAt:string|null, openEnded:boolean}>} */
  const byLast = new Map();
  for (const g of groupIds) {
    let last = null;
    for (const f of feedings) {
      if (!feedingGroupSharesOf(f.payload).some((sh) => sh.groupId === g)) continue;
      if (!last || f.occurredAt > last.occurredAt) last = f;
    }
    const key = last?.event.id ?? '';
    const x = byLast.get(key) ?? { groupIds: [], feedingId: last?.event.id ?? null, fedAt: last?.occurredAt ?? null, openEnded: !!last?.payload.openEnded };
    x.groupIds.push(g);
    byLast.set(key, x);
  }
  const order = (/** @type {any} */ x) => x.estimate?.emptyAt ?? x.fedAt ?? '';
  return [...byLast.values()]
    .map(({ openEnded, ...x }) => ({ ...x, estimate: openEnded && x.feedingId ? baleHoldEstimate(events, x.feedingId, nowIso, x.groupIds) : null }))
    .sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

/**
 * Wie lange reicht eine geplante Vorlage (noch vor dem Speichern), je Gruppe? Wie `baleHoldEstimate`, zusätzlich zählt
 * die zuletzt laufende Vorlage jeder Gruppe als abgeschlossen zum geplanten Zeitpunkt (bzw. bei „leer seit“), mit den
 * dabei gefundenen Resten. Sind die Reste noch nicht angegeben (`trough` fehlt), zählt sie nicht mit. Die neue Vorlage
 * verteilt sich nach Tierzahl.
 * @param {OmrEvent[]} events
 * @param {{groups:{groupId:string, animalCount:number}[], fedDmKg:number, at:string, previousFeedingId?:string,
 *   trough?:{dmKg:number, action?:string, leaveDmKg?:number, byGroup?:Record<string, {dmKg:number, leaveDmKg:number, emptyAt?:string}>}|null}} input
 *   fedDmKg: vorgelegte TM; trough: Reste der letzten Vorlage (null = keine, undefined = noch nicht angegeben), byGroup je Gruppe,
 *   sonst die Summe nach Tierzahl verteilt; Reste, die im Trog bleiben („leave“ bzw. leaveDmKg), zählen zur neuen Vorlage
 *   previousFeedingId: die Vorlage, nach deren Resten gefragt wurde (nur sie zählt als gerade abgeschlossen)
 * @param {string} nowIso
 * @returns {BaleHoldEstimate|null}
 */
export function baleHoldPlan(events, input, nowIso) {
  const ctx = holdContext(events);
  const animals = input.groups.reduce((s, g) => s + g.animalCount, 0);
  if (!(animals > 0)) return null;
  const restDm = input.trough ? Math.max(0, input.trough.dmKg) : 0;
  const leftAll = Math.max(0, input.trough?.leaveDmKg ?? (input.trough?.action === 'leave' ? restDm : 0));
  const groups = [];
  for (const g of input.groups) {
    const part = g.animalCount / animals;
    const own = input.trough?.byGroup?.[g.groupId];
    const pending = input.trough === undefined ? undefined
      : { at: input.at, refusedDmKg: own ? Math.max(0, own.dmKg) : restDm * part, emptyAt: own?.emptyAt, feedingId: input.previousFeedingId };
    const available = input.fedDmKg * part + (own ? Math.max(0, own.leaveDmKg) : leftAll * part);
    const e = holdFromSamples(consumptionSamples(ctx, g.groupId, input.at, pending), available, g.animalCount, input.at, nowIso);
    if (e) groups.push({ groupId: g.groupId, ...e });
  }
  return combineHold(groups);
}

/**
 * Fütterungen so, wie sie für Mengen je Tier und Tag und je Gruppe zählen (Stand 12.12.2026), als gemeinsame Grundlage
 * für Auswertung, Kosten, Analyse und Verlauf. Gespeichert wird nichts, die Angaben im payload werden ersetzt:
 * - Stunden je Gruppe (`groups[].hours`, `hours` der Hauptgruppe) = Fressstunden: Vorlagen nach Bedarf bis zur
 *   nächsten Fütterung der Gruppe (null solange offen), jeweils höchstens bis „Trog leer seit“. Die geplanten Stunden
 *   stehen in `plannedHours`.
 * - Gemeinsame Vorlagen, deren Gefressenes aufgeteilt ist: `groups[].targetFmKg` nach dieser Aufteilung, sodass
 *   `feedingGroupShares` die aufgeteilten Anteile liefert.
 * @template {{event:{id:string}, payload:any}} F
 * @param {F[]} feedings @param {OmrEvent[]} events
 * @returns {F[]}
 */
export function withEffectiveGroups(feedings, events) {
  const hours = eatingHours(events);
  const intake = feedingIntake(events);
  return feedings.map((f) => {
    const h = hours.get(f.event.id);
    if (!h) return f;
    const p = f.payload;
    const by = intake[f.event.id]?.byGroup ?? {};
    const planned = (p.groups ?? []).reduce((/** @type {number} */ s, /** @type {any} */ g) => s + (g.targetFmKg ?? 0), 0);
    const groups = (p.groups ?? []).map((/** @type {any} */ g) => ({
      ...g, ...(h.has(g.groupId) ? { hours: h.get(g.groupId) } : {}),
      ...(by[g.groupId]?.allocated && planned > EPS ? { targetFmKg: planned * by[g.groupId].share } : {}),
    }));
    const mainHours = h.has(p.groupId) ? h.get(p.groupId) : p.hours;
    return { ...f, payload: { ...p, ...(p.groups ? { groups } : {}), hours: mainHours, plannedHours: p.hours } };
  });
}

const BALE_FIELDS = /** @type {const} */ (['count', 'fmKg', 'kgPerBale']);

/**
 * Ballen einlagern: Anzahl, Gesamtmenge und Gewicht je Ballen hängen zusammen. Aus den zwei zuletzt
 * eingegebenen Werten ergibt sich der dritte; eine berechnete Anzahl wird auf ganze Ballen gerundet. Eine
 * eingetragene Anzahl bleibt stehen: dann rechnet sich das länger nicht geänderte von Menge und Gewicht.
 * @param {{count?:number, fmKg?:number, kgPerBale?:number}} values
 * @param {('count'|'fmKg'|'kgPerBale')[]} edited Felder in der Reihenfolge der Eingabe, das letzte zuletzt
 * @returns {{field:'count'|'fmKg'|'kgPerBale', value:number}|null} das berechnete Feld, null wenn nichts zu rechnen ist
 */
export function completeBaleFields(values, edited) {
  const ok = (/** @type {any} */ x) => Number.isFinite(x) && x > 0;
  const recent = [...new Set([...edited].reverse())].filter((f) => BALE_FIELDS.includes(f) && ok(values[f]));
  // Die Stückzahl ist meist der sicherste Wert: steht sie da, wird sie nicht überschrieben
  const given = ok(values.count) ? ['count', ...recent.filter((f) => f !== 'count').slice(0, 1)] : recent.slice(0, 2);
  if (given.length < 2) return null;
  const field = /** @type {'count'|'fmKg'|'kgPerBale'} */ (BALE_FIELDS.find((f) => !given.includes(f)));
  const { count = 0, fmKg = 0, kgPerBale = 0 } = values;
  if (field === 'fmKg') return { field, value: count * kgPerBale };
  if (field === 'kgPerBale') return { field, value: fmKg / count };
  return { field, value: Math.max(1, Math.round(fmKg / kgPerBale)) };
}

/**
 * Ballen je Futtermittel: übrige Anzahl und mittleres Gewicht der Chargen mit übrigen Ballen.
 * @param {ReturnType<typeof baleBatchStats>} stats
 * @returns {Record<string, {remainingCount:number, kgPerBale:number}>}
 */
export function balesByFeed(stats) {
  /** @type {Record<string, {remainingCount:number, kgPerBale:number}>} */
  const out = {};
  for (const s of Object.values(stats)) {
    if (!(s.remainingCount > 0)) continue;
    const x = (out[s.feedId] ??= { remainingCount: 0, kgPerBale: 0 });
    // gewichtetes Mittel über die übrigen Ballen
    x.kgPerBale = (x.kgPerBale * x.remainingCount + s.kgPerBale * s.remainingCount) / (x.remainingCount + s.remainingCount);
    x.remainingCount += s.remainingCount;
  }
  return out;
}
