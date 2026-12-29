// TS-Messung und eingetragener Verbrauch der Zufütterung: Entwürfe, Vorschau und Speichern.
// Der TS-Gehalt und die Schätzung kommen aus dem Kern.

import { activeEntities, dmEstimate, dmFromWeights, fifoBatch, dmHistory, EVENT_TYPES, rationsInUse, rationSupplements, supplementSummary, supplementUse, validateDmMeasurement, validateSupplementReading, effectiveFeedings, mixDmFraction, validateMixDmMeasurement, supplementUseFromStock } from '../core/index.js';
import { formatPercent, formatStock } from './format.js';
import { tr } from './i18n.js';
import { saveMasterData } from './masterdata-actions.js';
import { currentStock, goBack, hhmm, now, rationOfGroup, recordEvent, reloadEvents, state, todayLocal, update } from './runtime.js';

/** Futtermittel aus den heute gültigen Rationen (für die Auswahl zuerst) */
export function feedsInActiveRations() {
  const ids = [];
  for (const g of activeEntities(state.master.feedGroup)) {
    for (const i of rationsInUse(state.master.ration, g.id, todayLocal()).flatMap((r) => r.items ?? [])) {
      for (const f of i.kind === 'feed' ? [i.feedId] : i.kind === 'category' ? i.feeds.map((x) => x.feedId) : []) if (!ids.includes(f)) ids.push(f);
    }
  }
  return ids;
}

/** Futtermittel der aktiven Rationen mit geschätztem TS, bezogen auf die Charge, von der als Nächstes geladen wird */
export function estimatedFeeds() {
  const stock = currentStock();
  const excluded = activeEntities(state.master.feedGroup).flatMap((g) => /** @type {any} */ (rationOfGroup(g.id))?.excludedBatchIds ?? []);
  return feedsInActiveRations().flatMap((feedId) => {
    const feed = state.master.feed[feedId];
    const estimate = feed ? dmEstimate(state.events, feed, fifoBatch(stock, feedId, excluded) ?? fifoBatch(stock, feedId)) : null;
    return estimate ? [{ feedId, name: feed.name, estimate }] : [];
  });
}

/** TS von der Startseite aus auf den Ursprungswert zurückstellen (Stammdaten-Änderung, keine Schätzung) @param {string} feedId */
export async function resetDm(feedId) {
  const row = estimatedFeeds().find((x) => x.feedId === feedId);
  if (!row) return;
  const feed = state.master.feed[feedId];
  try {
    await saveMasterData('feed', feed, { ...feed, dmFraction: row.estimate.base });
    await reloadEvents();
    update(() => { state.message = tr('TS-Gehalt {name}: wieder {percent}.', { name: feed.name, percent: formatPercent(row.estimate.base) }); });
  } catch (err) {
    update(() => { state.message = tr('TS-Gehalt konnte nicht gespeichert werden: {error}', { error: String(err) }); });
  }
}

/** Futtermittel mit Zufütterung in nicht archivierten Rationen */
export function supplementFeedIds() {
  return [...new Set(activeEntities(state.master.ration).flatMap((r) => rationSupplements(r).map((x) => x.feedId)))].filter((id) => state.master.feed[id]);
}

/** Futtermittel, die in den aktiven Rationen an einer Station (z. B. Melkroboter) gefüttert werden */
export function stationFeedIds() {
  return [...new Set(activeEntities(state.master.feedGroup).flatMap((g) => rationSupplements(rationOfGroup(g.id)).filter((x) => x.mode === 'station').map((x) => x.feedId)))].filter((id) => state.master.feed[id]);
}

/** Letzter Ist-Verbrauch eines Futtermittels @param {string} feedId */
export function lastSupplementReading(feedId) {
  const voided = new Set(state.events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  return state.events.filter((e) => e.type === EVENT_TYPES.supplementConsumed && !voided.has(e.id) && e.payload.feedId === feedId)
    .sort((a, b) => (a.payload.to < b.payload.to ? 1 : -1))[0]?.payload;
}

/** @param {string} [feedId] */
export function newSupplementReadingDraft(feedId) {
  const ids = supplementFeedIds();
  const id = feedId ?? (ids.length === 1 ? ids[0] : '');
  const last = id ? lastSupplementReading(id) : undefined;
  const shift = (/** @type {string} */ d, /** @type {number} */ n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const to = shift(todayLocal(), -1);
  const from = last && last.to < to ? shift(last.to, 1) : shift(to, -6);
  return { feedId: id, from, to };
}

/** Geschätzter Verbrauch eines Futtermittels in einem Zeitraum (ohne Ist-Werte) @param {any} d */
export function supplementEstimate(d) {
  if (!d.feedId || !/^\d{4}-\d{2}-\d{2}$/.test(d.from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(d.to ?? '') || d.from > d.to) return undefined;
  const events = state.events.filter((e) => e.type !== EVENT_TYPES.supplementConsumed);
  const sum = supplementSummary(supplementUse(events, { asOf: now() }), { from: d.from, to: d.to });
  return sum.feeds.find((f) => f.feedId === d.feedId)?.fmKg ?? 0;
}

/** Tag, an dem der Bestand gilt (Eingabe „Bestand“), ohne Angabe heute @param {any} d */
export const stockDate = (d) => d.stockDate || todayLocal();

/** Verbrauch aus dem eingegebenen Lagerbestand zu einem Zeitpunkt (Eingabe „Bestand“) @param {any} d */
export function supplementFromStock(d) {
  const date = stockDate(d);
  if (d.entry !== 'stock' || !d.feedId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayLocal()) return undefined;
  return supplementUseFromStock(state.events, { feeds: state.master.feed, storages: state.master.storage, feedId: d.feedId, date, now: now(), stockFmKg: Number.isFinite(d.stockFmKg) ? d.stockFmKg : NaN });
}

export async function saveSupplementReading() {
  const v = state.view;
  if (v?.kind !== 'supplement-reading') return;
  const d = v.draft;
  const byStock = d.entry === 'stock';
  const fromStock = supplementFromStock(d);
  const reading = { feedId: d.feedId, from: byStock ? fromStock?.from ?? stockDate(d) : d.from, to: byStock ? stockDate(d) : d.to, fmKg: byStock ? fromStock?.fmKg : d.fmKg, ...(byStock ? { stockFmKg: d.stockFmKg } : {}), note: d.note?.trim() || undefined };
  const problems = validateSupplementReading(reading, { feeds: state.master.feed, today: todayLocal(), events: state.events });
  if (byStock) {
    const i = problems.indexOf('Die Menge muss größer als 0 sein.');
    if (i >= 0) problems.splice(i, 1);
    if (!(Number.isFinite(d.stockFmKg) && d.stockFmKg >= 0)) problems.push('Bitte den Bestand im Lager eingeben.');
    else if (fromStock && !(fromStock.fmKg > 0) && !problems.some((x) => x.startsWith('Für diesen Zeitraum'))) {
      problems.push(`Der Bestand ist nicht kleiner als laut App vor dem Verbrauch (${formatStock(fromStock.bookStockFmKg + fromStock.estimateFmKg)}). Fehlt eine Einlagerung?`);
    }
  }
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  try {
    await recordEvent(EVENT_TYPES.supplementConsumed, reading);
    state.message = `Verbrauch gespeichert: ${state.master.feed[d.feedId]?.name ?? ''} ${formatStock(reading.fmKg)}.`;
    goBack();
  } catch (err) {
    update(() => { v.problems = [String(err)]; });
  }
}

/**
 * @param {string} [feedId] @param {string} [storageId] Lager, aus dem die Probe stammt (z. B. aus der Lagerübersicht)
 * @param {string} [feedingId] Probe der Mischung dieser Fütterung
 * @param {string} [reason] aus dem Wetterhinweis: gleich als Schätzung mit diesem Grund, ausgehend vom bisherigen Wert
 */
export function newDmDraft(feedId, storageId, feedingId, reason) {
  const cur = feedId ? state.master.feed[feedId]?.dmFraction : undefined;
  const estimate = reason ? { method: 'estimate', reason, ...(cur !== undefined ? { dmPercent: Math.round(cur * 1000) / 10 } : {}) } : {};
  return { target: feedingId ? 'mix' : 'feed', feedingId: feedingId ?? '', feedId: feedId ?? '', storageId: storageId || undefined, method: 'microwave', date: todayLocal(), time: hhmm(), retroactive: false, ...estimate };
}

/** Fütterungen mit Mischwagen der letzten 7 Tage zur Auswahl einer Mischungsprobe, neueste zuerst */
export function mixFeedingOptions() {
  const since = Date.parse(now()) - 7 * 86_400_000;
  return effectiveFeedings(state.events)
    .filter((f) => !f.payload.baleFeeding && !f.payload.openEnded && Date.parse(f.occurredAt) > since && mixDmFraction(f.payload) !== null)
    .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1))
    .map((f) => ({ id: f.event.id, at: f.occurredAt, groupName: f.payload.groupName ?? '', rationName: f.payload.rationName ?? '', computed: /** @type {number} */ (mixDmFraction(f.payload)) }));
}

/** Berechneter TS-Gehalt der Mischung einer Fütterung @param {string} feedingId */
export function computedMixDm(feedingId) {
  const f = effectiveFeedings(state.events).find((x) => x.event.id === feedingId);
  return f ? mixDmFraction(f.payload) ?? undefined : undefined;
}

/** Messung der Mischung speichern (nur Vergleich, ändert keine Fütterung) @param {any} v */
async function saveMixDm(v) {
  const d = v.draft;
  const measuredAt = /^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') && /^\d{2}:\d{2}$/.test(d.time ?? '') ? new Date(`${d.date}T${d.time}:00`).toISOString() : '';
  const lab = d.method === 'lab';
  const m = {
    feedingId: d.feedingId, method: d.method, measuredAt, note: d.note?.trim() || undefined,
    ...(lab ? { dmFraction: Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : NaN } : { wetG: d.wetG, dryG: d.dryG, tareG: Number.isFinite(d.tareG) ? d.tareG : undefined }),
  };
  const problems = validateMixDmMeasurement(m, { events: state.events, now: now() });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const dmFraction = /** @type {number} */ (draftDm(d));
  const { measuredAt: at, ...payload } = m;
  await recordEvent(EVENT_TYPES.mixDmMeasured, { ...payload, dmFraction, computedDmFraction: computedMixDm(d.feedingId) }, at);
  state.message = tr('TS der Mischung gespeichert: {percent}.', { percent: formatPercent(dmFraction) });
  goBack();
}

/** TS-Gehalt aus dem Entwurf (rechnet der Kern), null wenn unvollständig @param {any} d */
export function draftDm(d) {
  if (d.method === 'lab' || d.method === 'estimate') return Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : null;
  if (!Number.isFinite(d.wetG) || !Number.isFinite(d.dryG)) return null;
  return dmFromWeights({ wetG: d.wetG, dryG: d.dryG, tareG: Number.isFinite(d.tareG) ? d.tareG : 0 });
}

export async function saveDm() {
  const v = state.view;
  if (v?.kind !== 'dm') return;
  if (/** @type {any} */ (v.draft).target === 'mix') return saveMixDm(v);
  const d = v.draft;
  const validFrom = /^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') && /^\d{2}:\d{2}$/.test(d.time ?? '') ? new Date(`${d.date}T${d.time}:00`).toISOString() : '';
  const lab = d.method === 'lab' || d.method === 'estimate';
  const estimate = d.method === 'estimate' ? { reason: d.reason, reasonText: d.reason === 'other' ? d.reasonText?.trim() || undefined : undefined, source: 'manual' } : {};
  const m = {
    feedId: d.feedId, method: d.method, validFrom, retroactive: d.retroactive || undefined, note: d.note?.trim() || undefined,
    storageId: d.storageId || undefined, ...estimate,
    ...(lab ? { dmFraction: Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : NaN }
      : { wetG: d.wetG, dryG: d.dryG, tareG: Number.isFinite(d.tareG) ? d.tareG : undefined }),
  };
  const problems = validateDmMeasurement(m, { feeds: state.master.feed, now: now() });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const dmFraction = /** @type {number} */ (draftDm(d));
  try {
    await recordEvent(EVENT_TYPES.dmMeasured, { ...m, dmFraction }, validFrom);
    // Neueste Messung wird zum aktuellen TS-Gehalt des Futtermittels
    const newest = dmHistory(state.events, d.feedId)[0];
    const feed = state.master.feed[d.feedId];
    if (newest?.payload.validFrom === validFrom && feed.dmFraction !== dmFraction) {
      await saveMasterData('feed', feed, { ...feed, dmFraction });
      await reloadEvents();
    }
    const saved = { name: feed.name, percent: formatPercent(dmFraction) };
    state.message = d.method === 'estimate' ? tr('TS-Schätzung gespeichert: {name} {percent}.', saved) : tr('TS-Messung gespeichert: {name} {percent}.', saved);
    state.okMessage = state.message;
    goBack();
  } catch (err) {
    update(() => { v.problems = [String(err)]; });
  }
}
