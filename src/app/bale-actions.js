// Ballen nach Bedarf: Vorlage für Gruppen ohne Mischration, Ballenzählung nach einer Beladung.
// Ballengewicht und Abbuchung rechnet der Kern (bales.js).

import { activeEntities, baleBatchStats, buildBaleFeedingPayload, defaultBaleHours, EVENT_TYPES, feedingHistory, makeEvent, validateBaleFeeding, isBaleRation, rationAllowsBatch, groupsNotAllowing, baleRestQuestion, troughEntry, troughNoneEntry, validateTroughEntry, validateEmptyAt, negligibleRest, baleHoldEstimate, baleHoldPlan, freeFeedOptions, storageFeedId, levelTracked } from '../core/index.js';
import { formatKg } from './format.js';
import { holdShort } from './hold-text.js';
import { batchName } from './stock-view.js';
import { saveMasterData } from './masterdata-actions.js';
import { uuidv7 } from './ids.js';
import { currentStock, goBack, hhmm, now, rationOfGroup, recordEvent, reloadEvents, state, todayLocal, update } from './runtime.js';
import * as store from './store.js';

/** Ballen werden in Lagern der Art „Ballenlager“ gezählt (Stückzahl anderswo, z. B. Säcke, bleibt nur Stückzahl) @param {string} storageId */
export const isBaleStorage = (storageId) => state.master.storage[storageId]?.kind === 'bales';

/** Ballen-Statistik nur für Ballenlager */
export function baleStats() {
  return Object.fromEntries(Object.entries(baleBatchStats(state.events)).filter(([, s]) => isBaleStorage(s.storageId)));
}

/** Offene Ballen-Chargen mit Anzahl und Gewicht */
export function baleBatchInfos() {
  const stats = baleBatchStats(state.events);
  const stock = currentStock();
  return Object.values(stats).filter((s) => isBaleStorage(s.storageId) && s.remainingCount > 0 && stock.batches[s.batchId] && !stock.batches[s.batchId].empty && !levelTracked(state.master.feed[s.feedId]))
    .map((s) => ({ ...s, name: batchName(stock.batches[s.batchId], state.master), storageName: state.master.storage[s.storageId]?.name ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Tierzahl und Stunden-Vorschlag für eine Gruppe @param {string} groupId */
export function baleGroupDefaults(groupId) {
  return { groupId, animalCount: state.master.feedGroup[groupId]?.animalCount, hours: defaultBaleHours(state.events, groupId, now()) };
}

/** Startseite: Gruppen „Ballen nach Bedarf“ mit der letzten Vorlage und wie lange sie schon läuft */
export function onDemandSummary() {
  const groups = onDemandGroups();
  if (!groups.length) return null;
  const history = feedingHistory(state.events).filter((h) => !h.voided);
  // Gruppen mit derselben letzten Vorlage zusammenfassen
  /** @type {Map<string, {last:any, names:string[], ids:string[]}>} */
  const byLast = new Map();
  for (const g of groups) {
    const last = history.find((h) => (h.payload.groups ?? [{ groupId: h.payload.groupId }]).some((/** @type {any} */ x) => x.groupId === g.id));
    const key = last?.event.id ?? '';
    const x = byLast.get(key) ?? { last, names: [], ids: [] };
    x.names.push(g.name);
    x.ids.push(g.id);
    byLast.set(key, x);
  }
  const nowIso = new Date().toISOString();
  const parts = [...byLast.values()].map(({ last, names, ids }) => {
    // Läuft die Vorlage noch, dazu die Schätzung, wann sie leer ist (zuerst leere dieser Gruppen)
    const est = last?.payload.openEnded ? baleHoldEstimate(state.events, last.event.id, nowIso, ids) : null;
    return `${byLast.size > 1 ? `${names.join(', ')} ` : ''}${last ? `seit ${Math.round((Date.now() - Date.parse(last.event.occurredAt)) / 3600_000)} h${est ? ` · ${holdShort(est)}` : ''}` : 'noch keine Vorlage'}`;
  });
  return { names: groups.map((g) => g.name).join(', '), sinceText: parts.join('; ') };
}

/** Gruppen, die nach Bedarf mit Ballen gefüttert werden */
export const onDemandGroups = () => activeEntities(state.master.feedGroup).filter((g) => isBaleRation(rationOfGroup(g.id)));

/**
 * Ballenchargen für die gewählten Gruppen: erlaubt, wenn die Ballen-Ration mindestens einer gewählten Gruppe sie
 * zulässt (und nicht ausschließt). Ohne Ballen-Ration unter den Gruppen alle. hidden: die übrigen.
 * @param {string[]} groupIds
 */
export function baleBatchesFor(groupIds) {
  const all = baleBatchInfos();
  const stock = currentStock();
  const byGroup = Object.fromEntries(groupIds.map((id) => [id, rationOfGroup(id)]));
  const rations = Object.values(byGroup).filter(isBaleRation);
  // Je Charge die gewählten Gruppen, deren Ration sie nicht zulässt (Hinweis an der Charge)
  const withNote = (/** @type {any} */ b) => {
    const notFor = groupsNotAllowing(byGroup, { id: b.batchId, feedId: stock.batches[b.batchId]?.feedId ?? '' }, state.master);
    return { ...b, notFor: notFor.map((g) => state.master.feedGroup[g]?.name ?? g) };
  };
  if (!rations.length) return { shown: all.map(withNote), hidden: [] };
  const ok = (/** @type {any} */ b) => rations.some((r) => rationAllowsBatch(r, { id: b.batchId, feedId: stock.batches[b.batchId]?.feedId ?? '' }, state.master));
  return { shown: all.filter(ok).map(withNote), hidden: all.filter((b) => !ok(b)).map(withNote) };
}

/** Futter in kg FM (ohne gezählte Ballen) mit Hinweis, für welche gewählten Gruppen die Ration es nicht zulässt @param {string[]} groupIds */
export function freeFeedsFor(groupIds) {
  const byGroup = Object.fromEntries(groupIds.map((id) => [id, rationOfGroup(id)]));
  return freeFeedOptions(currentStock(), state.master, baleStats()).map((o) => ({ ...o,
    notFor: groupsNotAllowing(byGroup, { id: o.batchId ?? '', feedId: o.feedId }, state.master).map((g) => state.master.feedGroup[g]?.name ?? g) }));
}

/** Zeilen für Futter in kg FM mit eingetragener Menge @param {any} d */
function freeFeedLinesOf(d) {
  return freeFeedOptions(currentStock(), state.master, baleStats()).filter((o) => (d.amounts?.[o.key] ?? 0) > 0)
    .map((o) => ({ batchId: o.batchId, feedId: o.feedId, name: o.name, dmFraction: o.dmFraction, fmKg: /** @type {number} */ (d.amounts[o.key]), components: o.components }));
}

export function newBaleDraft(/** @type {string[]|undefined} */ groupIds) {
  // Vorschlag: die Gruppen der letzten Vorlage nach Bedarf, sonst alle Gruppen „nach Bedarf“
  const last = feedingHistory(state.events).find((h) => !h.voided && h.payload.openEnded)?.payload;
  const active = new Set(activeEntities(state.master.feedGroup).map((g) => g.id));
  const fromLast = (last?.groups ?? []).map((/** @type {any} */ g) => g.groupId).filter((/** @type {string} */ g) => active.has(g));
  const ids = groupIds ?? (fromLast.length ? fromLast : onDemandGroups().map((g) => g.id));
  // Reste der letzten Vorlage: Vorgabe wie beim letzten Mal
  const date = todayLocal();
  const time = hhmm();
  const q = baleRestQuestion(state.events, ids, baleDraftAt({ date, time }));
  return { groupIds: ids, animals: {}, date, time, counts: {}, weights: {}, discards: {}, amounts: {}, rests: {},
    restDefault: { weighed: false, action: q?.lastAction === 'store' ? undefined : q?.lastAction, targetGroupId: q?.lastTargetGroupId } };
}

/** Reste-Entwurf einer Gruppe im Ballenformular (Vorgabe wie beim letzten Mal) @param {any} d @param {string} groupId */
export function baleRestDraft(d, groupId) {
  d.rests ??= {};
  return (d.rests[groupId] ??= { ...(d.restDefault ?? { weighed: false }) });
}

/**
 * „Leer seit ca.“ aus dem Entwurf: Uhrzeit (letzte davor am selben oder vorigen Tag) vor Schnellwahl in Stunden.
 * @param {{emptyTime?:string, emptyHours?:number}} r @param {string} atIso Zeitpunkt der neuen Fütterung
 * @returns {string|undefined}
 */
export function emptyAtOf(r, atIso) {
  const at = new Date(atIso);
  if (/^\d{2}:\d{2}$/.test(r.emptyTime ?? '')) {
    const [h, m] = /** @type {string} */ (r.emptyTime).split(':').map(Number);
    const t = new Date(at);
    t.setHours(h, m, 0, 0);
    if (t > at) t.setDate(t.getDate() - 1);
    return t.toISOString();
  }
  return r.emptyHours && r.emptyHours > 0 ? new Date(at.getTime() - r.emptyHours * 3600_000).toISOString() : undefined;
}

/**
 * Angaben zu den Resten je Gruppe aus dem Entwurf: entries (für payload.troughs), missing (Gruppen ohne Angabe), problems.
 * @param {any} d @param {NonNullable<ReturnType<typeof baleRestQuestion>>} q @param {string} atIso
 */
function baleRestEntries(d, q, atIso) {
  /** @type {any[]} */
  const entries = [];
  /** @type {string[]} */
  const missing = [];
  /** @type {string[]} */
  const problems = [];
  for (const g of q.groups) {
    const r = baleRestDraft(d, g.groupId);
    const named = { groupId: g.groupId, groupName: g.groupName };
    if (r.none === undefined) { missing.push(g.groupName); continue; }
    if (r.none === false && !negligibleRest(g, r.fmKg)) {
      const t = troughEntry(q, { ...named, fmKg: r.fmKg, weighed: !!r.weighed, action: r.action, targetGroupId: r.targetGroupId });
      problems.push(...validateTroughEntry(t, { storages: state.master.storage, groups: state.master.feedGroup, groupId: g.groupId }));
      if (t.action === 'transfer' && d.groupIds.includes(t.targetGroupId)) problems.push('Die Reste können nicht an eine der gewählten Gruppen gehen.');
      if (t.fmKg > 0) { entries.push(t); continue; }
    }
    const emptyAt = r.none === true ? emptyAtOf(r, atIso) : undefined;
    problems.push(...validateEmptyAt(emptyAt, { previousAt: q.previousAt, at: atIso }));
    entries.push(troughNoneEntry(q, { ...named, emptyAt }));
  }
  return { entries, missing, problems };
}

/** Zeitpunkt der Vorlage aus Datum und Uhrzeit der Eingabe; undefined, solange sie ungültig sind @param {any} d */
export function baleDraftAt(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') || !/^\d{2}:\d{2}$/.test(d.time ?? '')) return undefined;
  const t = new Date(`${d.date}T${d.time}:00`);
  return Number.isNaN(t.getTime()) ? undefined : t.toISOString();
}

/**
 * „Futter vorlegen“ aus einer Charge: gezählte Ballen alle zeigen, sonst die Position (bei Mischlager das Lager)
 * unter „Weiteres Futter“ hervorheben. @param {string} batchId
 */
export function baleViewForBatch(batchId) {
  const draft = /** @type {any} */ (newBaleDraft());
  const b = currentStock().batches[batchId];
  /** @type {string[]} */
  const problems = [];
  if (baleBatchInfos().some((x) => x.batchId === batchId)) draft.showAll = true;
  else if (b) {
    draft.focusKey = freeFeedOptions(currentStock(), state.master, baleStats())
      .find((o) => o.batchId === batchId || o.feedId === storageFeedId(b.storageId))?.key;
    if (!draft.focusKey) problems.push('Aus diesem Lager wird nacheinander entnommen: Vorlegen lässt sich nur die vorderste Charge.');
  }
  return { draft, problems };
}

/** Vorgelegte Chargen aus der Eingabe: Ballen, Gewicht (ggf. geändert) und Verwurf @param {any} d */
function baleLinesOf(d) {
  const stock = currentStock();
  const feedOf = (/** @type {string} */ id) => stock.batches[id]?.feedId ?? '';
  const kgOf = (/** @type {any} */ b) => d.weights[b.batchId] ?? b.kgPerBale;
  return baleBatchInfos().filter((b) => (d.counts[b.batchId] ?? 0) > 0).map((b) => {
    const feed = state.master.feed[feedOf(b.batchId)];
    return { batchId: b.batchId, feedId: feedOf(b.batchId), name: feed?.name ?? '', dmFraction: stock.batches[b.batchId]?.dmFraction ?? feed?.dmFraction ?? 0,
      count: d.counts[b.batchId], kgPerBale: kgOf(b), discardFmKg: d.discards[b.batchId] ?? 0 };
  });
}

/** Gewählte Gruppen mit Tierzahl @param {any} d */
function baleGroupsOf(d) {
  return d.groupIds.filter((/** @type {string} */ id) => state.master.feedGroup[id]).map((/** @type {string} */ id) => ({ groupId: id, groupName: state.master.feedGroup[id].name, animalCount: d.animals[id] ?? state.master.feedGroup[id].animalCount }));
}

/**
 * Live beim Vorlegen: wie lange reicht die geplante Vorlage? estimate, sonst hint, wenn nur die Angabe zu den Resten fehlt.
 * @param {any} d
 * @returns {{estimate?: NonNullable<ReturnType<typeof baleHoldPlan>>, hint?: string}}
 */
export function baleLivePlan(d) {
  const lines = [...baleLinesOf(d), ...freeFeedLinesOf(d)];
  const groups = baleGroupsOf(d);
  const at = baleDraftAt(d);
  if (!lines.length || !groups.length || validateBaleFeeding({ groups, lines }).length || !at) return {};
  const payload = buildBaleFeedingPayload({ groups, lines, completedAt: at, newId: uuidv7 });
  // Reste der letzten Vorlage: null = keine, undefined = noch nicht angegeben
  const q = baleRestQuestion(state.events, d.groupIds, baleDraftAt(d));
  /** @type {{dmKg:number, leaveDmKg:number, byGroup:Record<string, any>}|null|undefined} */
  let trough = null;
  if (q) {
    const { entries, missing } = baleRestEntries(d, q, at);
    const incomplete = q.groups.some((g) => { const r = baleRestDraft(d, g.groupId); return r.none === false && !negligibleRest(g, r.fmKg) && (!(r.fmKg > 0) || !r.action); });
    const leaveOf = (/** @type {any} */ t) => (t.action === 'leave' ? t.dmKg : 0);
    trough = missing.length || incomplete ? undefined
      : { dmKg: entries.reduce((s, t) => s + t.dmKg, 0), leaveDmKg: entries.reduce((s, t) => s + leaveOf(t), 0),
        byGroup: Object.fromEntries(entries.map((t) => [t.groupId, { dmKg: t.dmKg, leaveDmKg: leaveOf(t), emptyAt: t.emptyAt }])) };
  }
  const input = { groups, fedDmKg: payload.totals.actualDmKg, at, trough, previousFeedingId: q?.previousFeedingId };
  const nowIso = new Date().toISOString();
  const estimate = baleHoldPlan(state.events, input, nowIso);
  if (estimate) return { estimate };
  if (trough === undefined && baleHoldPlan(state.events, { ...input, trough: null }, nowIso)) return { hint: 'Sobald du die Reste der letzten Vorlage angegeben hast, erscheint hier eine Schätzung, wie lange das Futter reicht.' };
  return {};
}

export async function saveBaleFeeding() {
  const v = state.view;
  if (v?.kind !== 'bales') return;
  const d = v.draft;
  const infos = baleBatchInfos();
  const bales = baleLinesOf(d);
  const free = freeFeedLinesOf(d);
  const lines = [...bales, ...free];
  const groups = baleGroupsOf(d);
  const input = { groups, lines };
  const problems = validateBaleFeeding(input);
  // Reste der letzten Vorlage dieser Gruppen: Angabe nötig („Keine Reste“ oder Menge mit Entscheidung)
  const q = baleRestQuestion(state.events, d.groupIds, baleDraftAt(d));
  /** @type {any[]} */
  let troughs = [];
  const atIso = baleDraftAt(d);
  if (q && atIso) {
    const r = baleRestEntries(d, q, atIso);
    if (r.missing.length) problems.push(`Bitte angeben, ob von der letzten Vorlage Reste da sind (${r.missing.join(', ')}).`);
    problems.push(...r.problems);
    troughs = r.entries;
  }
  for (const b of infos) if ((d.counts[b.batchId] ?? 0) > b.remainingCount + 1e-9) problems.push(`${b.name}: Es sind nur noch ${String(b.remainingCount).replace('.', ',')} Ballen übrig.`);
  if (bales.some((l) => !(l.kgPerBale > 0))) problems.push('Bitte das Ballengewicht angeben.');
  for (const o of freeFeedOptions(currentStock(), state.master, baleStats())) {
    if ((d.amounts?.[o.key] ?? 0) > o.remainingFmKg + 0.5) problems.push(`${o.name}: ${o.kind === 'storage' ? 'Im Lager' : 'In der Charge'} sind nur ${formatKg(o.remainingFmKg)}.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') || !/^\d{2}:\d{2}$/.test(d.time ?? '')) problems.push('Bitte Datum und Uhrzeit angeben.');
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  try {
    const completedAt = new Date(`${d.date}T${d.time}:00`).toISOString();
    const at = now();
    const feedingId = uuidv7();
    const add = (/** @type {string} */ type, /** @type {any} */ payload, id = uuidv7()) => store.addEvent(makeEvent({ id, type, deviceId: state.deviceId, occurredAt: completedAt, recordedAt: at, payload }));
    // Geändertes Ballengewicht gilt für die Charge
    for (const l of bales) {
      const info = infos.find((b) => b.batchId === l.batchId);
      if (info && d.weights[l.batchId] !== undefined && Math.abs(d.weights[l.batchId] - info.kgPerBale) > 0.5) await add(EVENT_TYPES.batchBaleWeightSet, { batchId: l.batchId, kgPerBale: d.weights[l.batchId] });
    }
    const ration = /** @type {any} */ (d.groupIds.map((/** @type {string} */ id) => rationOfGroup(id)).find(isBaleRation));
    const payload = buildBaleFeedingPayload({ ...input, completedAt, newId: uuidv7, rationName: ration?.name, rationId: ration && !ration.virtual ? ration.id : undefined });
    if (troughs.length) payload.troughs = troughs;
    await add(EVENT_TYPES.feedingCompleted, payload, feedingId);
    for (const l of bales) if (l.discardFmKg > 0) await add(EVENT_TYPES.discardRecorded, { batchId: l.batchId, feedId: l.feedId, fmKg: l.discardFmKg, reason: 'Verwurf beim Vorlegen', feedingId });
    // Geänderte Tierzahl in die Stammdaten der Gruppe übernehmen (wie bei der Mischration)
    for (const g of groups) {
      const before = state.master.feedGroup[g.groupId];
      if (before && Number.isFinite(g.animalCount) && before.animalCount !== g.animalCount) await saveMasterData('feedGroup', before, { ...before, animalCount: g.animalCount });
    }
    await reloadEvents();
    const fed = bales.reduce((x, l) => x + l.count, 0);
    const kg = free.reduce((x, l) => x + l.fmKg, 0);
    const what = [fed > 0 ? `${String(fed).replace('.', ',')} Ballen` : '', kg > 0 ? formatKg(kg) : ''].filter(Boolean).join(' und ');
    update(() => { state.message = `${what} vorgelegt (${groups.map((g) => g.groupName).join(', ')}).`; goBack(); });
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err}`; });
  }
}

export async function saveBaleCount() {
  const v = state.view;
  if (v?.kind !== 'bale-count') return;
  try {
    for (const l of v.draft.lines) {
      if (!(l.fed > 0 || l.disc > 0)) continue;
      await recordEvent(EVENT_TYPES.balesCounted, { feedingId: v.draft.feedingId, batchId: l.batchId, fedCount: l.fed, discardedCount: l.disc, fmKg: l.fmKg });
    }
    update(() => { state.message = 'Ballen gezählt.'; goBack(); });
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err}`; });
  }
}
