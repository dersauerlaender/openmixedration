// Lager speichern: Chargen einlagern, Entnahme je Lager, Inventur, Umlagern, Preis, Verwurf, Lagerorte.
// Bestände rechnet der Kern aus den Ereignissen; hier werden nur Formulare gelesen und Ereignisse gespeichert.

import { activeEntities, buildBaleFeedingPayload, EVENT_TYPES, makeEvent, needsWithdrawalChoice, suggestBatchPrice, validateBaleFeeding, validateBatch, validateDiscard, validateStorage, validateSiloGeometry, siloCheckFor, currentSiloGeometry, siloStatus, cleanSiloGeometry, newSiloDraft, switchSiloSection, siloDraftOf, sectionsForKind, isSiloKind, siloVolume, siloStock, withdrawalMode, siloMeasurements, siloDensity, validateSiloMeasurement } from '../core/index.js';
import { voidReasonDialog } from './dialog.js';
import { formatKg, parseInput } from './format.js';
import { uuidv7 } from './ids.js';
import { commitMasterData, saveMasterData } from './masterdata-actions.js';
import { afterPop, currentStock, goBack, goBackTimes, now, occurredOn, openView, recordEvent, reloadEvents, state, todayLocal, update } from './runtime.js';
import * as store from './store.js';
import { baleStats } from './bale-actions.js';

/** @param {string} [feedId] */
export function newBatchDraft(feedId) {
  const storages = activeEntities(state.master.storage);
  const pricePerT = feedId ? suggestBatchPrice(state.events, feedId) : undefined;
  return { feedId: feedId ?? '', storageId: storages.length === 1 ? storages[0].id : '', date: todayLocal(), pricePerT, priceProvisional: pricePerT !== undefined };
}

export async function saveBatch() {
  const v = state.view;
  if (v?.kind !== 'batch-new') return;
  const d = v.draft;
  const opt = (x) => (Number.isFinite(x) ? x : undefined);
  const batch = {
    feedId: d.feedId, storageId: d.storageId, fmKg: d.fmKg, date: d.date,
    count: opt(d.count), balesWeighed: Number.isFinite(d.count) ? !!d.balesWeighed : undefined, dmFraction: Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : undefined,
    pricePerT: opt(d.pricePerT), priceProvisional: Number.isFinite(d.pricePerT) ? !!d.priceProvisional : undefined, note: d.note?.trim() || undefined,
  };
  const problems = validateBatch(batch, { feeds: state.master.feed, storages: state.master.storage, today: todayLocal() });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const { date, ...payload } = /** @type {any} */ (batch);
  // Kommt ein anderes Futtermittel in ein Lager mit Bestand: nachfragen, wie entnommen wird
  if (needsWithdrawalChoice(currentStock(), batch.storageId, batch.feedId)) {
    const st = state.master.storage[batch.storageId];
    return update(() => openView({ kind: 'withdrawal', storageId: batch.storageId, draft: { choice: withdrawalMode(st) }, pending: { payload, occurredAt: occurredOn(date) } }));
  }
  try {
    const st = /** @type {any} */ (state.master.storage[batch.storageId]);
    // Liegt schon etwas mit Maßen im Silo, wird es mit der neuen Charge länger oder höher: Maße anpassen?
    const hadDims = isSiloKind(st?.kind) && !!currentSiloGeometry({ events: state.events, stock: currentStock(), storage: st })?.geometry;
    await recordEvent(EVENT_TYPES.batchStored, payload, occurredOn(date));
    state.message = `${state.master.feed[batch.feedId].name} eingelagert.`;
    goBack();
    if (hadDims) afterPop(() => openSiloDims(batch.storageId, { prompt: true }));
  } catch (err) {
    update(() => { state.message = `Einlagern fehlgeschlagen: ${err}`; });
  }
}

/** Entnahme des Lagers speichern, dann die vorgemerkte Charge einlagern */
export async function confirmWithdrawal() {
  const v = state.view;
  if (v?.kind !== 'withdrawal') return;
  try {
    const before = state.master.storage[v.storageId];
    const { mixed, ...rest } = /** @type {any} */ (before);
    // Teilgefülltes Silo mit Maßen: nach dem Einlagern nachfragen, ob die Maße angepasst werden sollen
    const hadDims = isSiloKind(before.kind) && !!currentSiloGeometry({ events: state.events, stock: currentStock(), storage: /** @type {any} */ (before) })?.geometry;
    await saveMasterData('storage', before, { ...rest, withdrawal: v.draft.choice });
    await recordEvent(EVENT_TYPES.batchStored, v.pending.payload, v.pending.occurredAt);
    state.message = `${state.master.feed[v.pending.payload.feedId]?.name ?? ''} eingelagert.`;
    goBackTimes(2);
    if (hadDims) afterPop(() => openSiloDims(v.storageId, { prompt: true }));
  } catch (err) {
    update(() => { state.message = `Einlagern fehlgeschlagen: ${err}`; });
  }
}

/** @param {number} fmKg @param {number} [count] Ballen: gezählte Anzahl (leer melden: 0) */
export async function recordInventory(fmKg, count) {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  // Ballen-Charge leer melden: auch die Anzahl auf 0
  if (count === undefined && fmKg === 0 && baleStats()[v.id]) count = 0;
  await recordEvent(EVENT_TYPES.inventoryCounted, { batchId: v.id, fmKg, ...(count === undefined ? {} : { count }) });
  update(() => { v.mode = undefined; v.problems = []; state.message = fmKg === 0 ? 'Charge als leer gemeldet.' : 'Inventur gespeichert.'; });
}

export async function saveStoredDate() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'batch') return;
  const date = /** @type {HTMLInputElement} */ (document.getElementById('stored-date'))?.value ?? '';
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(date)) return update(() => { v.problems = ['Bitte Datum und Uhrzeit wählen.']; });
  const storedAt = new Date(date.length > 10 ? `${date}:00` : `${date}T00:00:00`).toISOString();
  if (storedAt > now()) return update(() => { v.problems = ['Das Datum liegt in der Zukunft.']; });
  await recordEvent(EVENT_TYPES.batchCorrected, { batchId: v.id, storedAt });
  update(() => { v.mode = undefined; v.problems = []; state.message = 'Einlagerungsdatum geändert.'; });
}

export async function saveMove() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'batch') return;
  const b = currentStock().batches[v.id];
  const kg = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('move-kg'))?.value ?? '');
  const problems = [];
  if (!v.moveTo) problems.push('Bitte das Lager wählen, in das umgelagert wird.');
  if (!(kg > 0)) problems.push('Bitte eine Menge größer 0 eingeben.');
  else if (b && kg > b.remainingFmKg + 0.5) problems.push(`In der Charge sind nur ${formatKg(b.remainingFmKg)}.`);
  if (problems.length) return update(() => { v.problems = problems; });
  await recordEvent(EVENT_TYPES.batchMoved, { batchId: v.id, toStorageId: v.moveTo, fmKg: Math.min(kg, b?.remainingFmKg ?? kg) });
  update(() => { v.mode = undefined; v.problems = []; state.message = `${formatKg(kg)} nach ${state.master.storage[v.moveTo]?.name ?? ''} umgelagert.`; });
}

export async function saveFeedDirect() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'batch') return;
  const b = currentStock().batches[v.id];
  if (!b) return;
  const kg = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('feed-kg'))?.value ?? '');
  const hours = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('feed-hours'))?.value ?? '');
  const g = state.master.feedGroup[v.feedGroup ?? ''];
  const feed = state.master.feed[b.feedId];
  const lines = [{ batchId: b.id, feedId: b.feedId, name: feed?.name ?? '', dmFraction: b.dmFraction ?? feed?.dmFraction ?? 0, fmKg: kg }];
  const input = { groupId: g?.id ?? '', animalCount: g?.animalCount ?? 0, hours, lines };
  const problems = validateBaleFeeding(input);
  if (kg > b.remainingFmKg + 0.5) problems.push(`In der Charge sind nur ${formatKg(b.remainingFmKg)}.`);
  if (problems.length) return update(() => { v.problems = problems; });
  const at = now();
  const payload = buildBaleFeedingPayload({ ...input, groupName: g?.name, completedAt: at, newId: uuidv7 });
  await store.addEvent(makeEvent({ id: uuidv7(), type: EVENT_TYPES.feedingCompleted, deviceId: state.deviceId, occurredAt: at, recordedAt: at, payload }));
  await reloadEvents();
  update(() => { v.mode = undefined; v.problems = []; state.message = `${formatKg(kg)} an ${g?.name ?? ''} verfüttert.`; });
}

export async function saveInventory() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const countEl = /** @type {HTMLInputElement|null} */ (document.getElementById('inv-count'));
  if (countEl) {
    const count = parseInput(countEl.value);
    if (!(count >= 0) || !Number.isInteger(count)) return update(() => { v.problems = ['Bitte die gezählten Ballen als ganze Zahl eingeben.']; });
    return recordInventory(count * (baleStats()[v.id]?.kgPerBale ?? 0), count);
  }
  const kg = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('inv-kg'))?.value ?? '');
  if (!(kg >= 0)) return update(() => { v.problems = ['Bitte den gezählten Bestand in kg eingeben.']; });
  await recordInventory(kg);
}

export async function savePrice() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const price = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('price-eur'))?.value ?? '');
  if (!(price >= 0)) return update(() => { v.problems = ['Bitte einen Preis in €/t eingeben.']; });
  const provisional = /** @type {HTMLInputElement} */ (document.getElementById('price-prov'))?.checked ?? false;
  await recordEvent(EVENT_TYPES.batchPriceChanged, { batchId: v.id, pricePerT: price, provisional });
  update(() => { v.mode = undefined; state.message = 'Preis gespeichert.'; });
}

export async function voidBatch() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const reason = await voidReasonDialog('Einlagerung stornieren?');
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId: v.id, reason: reason.trim() || undefined });
  state.message = 'Einlagerung storniert.';
  goBack();
}

export async function saveDiscard() {
  const v = state.view;
  if (v?.kind !== 'discard') return;
  const d = v.draft;
  const stock = currentStock();
  const discard = { batchId: d.batchId, fmKg: d.fmKg, reason: d.reason ?? '' };
  const problems = validateDiscard(discard, stock);
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const b = stock.batches[d.batchId];
  await recordEvent(EVENT_TYPES.discardRecorded, { ...discard, feedId: b.feedId, storageId: b.storageId, note: d.note?.trim() || undefined, feedingId: state.active?.feedingId });
  state.message = `Verwurf von ${d.fmKg} kg gebucht.`;
  goBack();
}

export async function saveStorage() {
  const v = state.view;
  if (v?.kind !== 'storage') return;
  const before = v.id ? state.master.storage[v.id] : undefined;
  const d = v.draft;
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: (d.name ?? '').trim(), kind: d.kind ?? 'bunker',
    capacityFmKg: Number.isFinite(d.capacityFmKg) ? d.capacityFmKg : undefined, weatherExposed: d.weatherExposed || undefined,
    withdrawal: d.withdrawal ?? withdrawalMode(d), order: d.order === 'lifo' ? 'lifo' : undefined, mixed: undefined,
    chamberWidthM: d.kind === 'bunker' && d.chamberWidthM > 0 ? d.chamberWidthM : undefined, wallHeightM: d.kind === 'bunker' && d.wallHeightM > 0 ? d.wallHeightM : undefined,
    // alte Maße am Lagerort bleiben, bis es Maße als Ereignis gibt
    geometry: before?.geometry };
  const problems = validateStorage(after, state.master.storage);
  if (problems.length) return update(() => { v.problems = problems; });
  await commitMasterData('storage', before, after, { kind: 'storages' }, `„${after.name}“ gespeichert.`);
}

/** Gespeicherte Messungen und Lagerdichte aus dem Verbrauch eines Silos @param {string} storageId */
export function siloInfo(storageId) {
  const st = /** @type {any} */ (state.master.storage[storageId]);
  const stock = currentStock();
  const status = siloStatus({ events: state.events, stock, storage: st, feeds: state.master.feed });
  return { st, stock, status, measurements: status?.measurements ?? [], density: status?.density ?? { sections: [], overall: null }, geometry: status?.geometry ?? null, batchIds: status?.batchIds ?? [] };
}

/** Silostatus aller Silos mit Maßen und Bestand (Kante, Vorschub, Profil), nach Lagerort */
export function siloStatuses() {
  const stock = currentStock();
  /** @type {Record<string, NonNullable<ReturnType<typeof siloStatus>>>} */
  const out = {};
  for (const st of activeEntities(state.master.storage)) {
    if (!isSiloKind(st.kind)) continue;
    const status = siloStatus({ events: state.events, stock, storage: /** @type {any} */ (st), feeds: state.master.feed });
    if (status) out[st.id] = status;
  }
  return out;
}

/** Restlängen-Prüfung für die Ansicht @param {any} v */
export function siloCheckOf(v) {
  const { st, stock, density, geometry, batchIds } = siloInfo(v.id);
  return geometry && Number.isFinite(v.draft.remainingLengthM)
    ? siloCheckFor({ stock, storage: { id: st.id, geometry }, feeds: state.master.feed, remainingLengthM: v.draft.remainingLengthM, measuredDensityKgDmPerM3: density.overall?.densityKgDmPerM3, batchIds })
    : null;
}

/** Restlänge als Messung speichern (Grundlage der Lagerdichte aus dem Verbrauch) @returns {Promise<boolean>} */
async function recordSiloMeasurement(/** @type {any} */ v) {
  const { geometry } = siloInfo(v.id);
  v.problems = validateSiloMeasurement({ remainingLengthM: v.draft.remainingLengthM, lengthM: geometry?.lengthM ?? 0, date: v.draft.date, today: todayLocal() });
  if (v.problems.length) { update(() => {}); return false; }
  await recordEvent(EVENT_TYPES.siloMeasured, { storageId: v.id, remainingLengthM: v.draft.remainingLengthM }, occurredOn(v.draft.date));
  return true;
}

export async function saveSiloMeasurement() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'silo-check' || !(await recordSiloMeasurement(v))) return;
  update(() => { state.message = `Messung gespeichert: ${String(v.draft.remainingLengthM).replace('.', ',')} m Restlänge.`; });
}

/** Restmenge aus der Restlänge als Inventur der einzigen Charge im Silo übernehmen (speichert auch die Messung) */
export async function saveSiloInventory() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'silo-check') return;
  const c = siloCheckOf(v);
  if (!c || c.estimatedFmKg === null || c.batchIds.length !== 1) return update(() => { v.problems = ['Inventur geht nur mit einer Charge im Silo und berechneter Restmenge.']; });
  if (!(await recordSiloMeasurement(v))) return;
  await recordEvent(EVENT_TYPES.inventoryCounted, { batchId: c.batchIds[0], fmKg: Math.round(c.estimatedFmKg), note: `aus Restlänge ${String(v.draft.remainingLengthM).replace('.', ',')} m` }, occurredOn(v.draft.date));
  state.message = `Inventur gespeichert: ${Math.round(c.estimatedFmKg / 100) / 10} t laut Restlänge.`.replace('.', ',');
  goBack();
}

/** @param {boolean} archived */
export async function archiveStorage(archived) {
  const v = state.view;
  if (v?.kind !== 'storage' || !v.id) return;
  const before = state.master.storage[v.id];
  await commitMasterData('storage', before, { ...before, archived: archived || undefined }, { kind: 'storages' }, `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`);
}

/** Entwurf für die Silomaße: gültige Maße des Silostocks oder ein neuer Entwurf passend zur Lagerart @param {string} storageId */
function siloDimsDraft(storageId) {
  const st = /** @type {any} */ (state.master.storage[storageId]);
  const current = currentSiloGeometry({ events: state.events, stock: currentStock(), storage: st });
  return { date: todayLocal(), geometry: current?.geometry ? siloDraftOf(current.geometry) : newSiloDraft(sectionsForKind(st.kind)[0], st) };
}

/** Silomaße des Lagerorts öffnen @param {string} storageId @param {{prompt?:boolean}} [opts] */
export function openSiloDims(storageId, { prompt = false } = {}) {
  update(() => openView({ kind: 'silo-dims', id: storageId, draft: siloDimsDraft(storageId), prompt, problems: [] }));
}

/** Querschnitt wechseln @param {string} section */
export function setSiloSection(section) {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'silo-dims') return;
  update(() => { v.draft.geometry = switchSiloSection(v.draft.geometry, /** @type {any} */ (section), /** @type {any} */ (state.master.storage[v.id])); });
}

/** Volumen der eingegebenen Maße zur Kontrolle @param {any} v */
export function siloDimsVolume(v) {
  const g = cleanSiloGeometry(v.draft.geometry);
  return validateSiloGeometry(g).length ? null : siloVolume(g);
}

/** Silomaße als Ereignis speichern, gültig ab dem Datum */
export async function saveSiloDims() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'silo-dims') return;
  const geometry = cleanSiloGeometry(v.draft.geometry);
  const problems = validateSiloGeometry(geometry);
  if (!siloStock(currentStock(), v.id)) problems.push('Im Lagerort liegt nichts. Die Maße lassen sich eintragen, sobald etwas eingelagert ist.');
  if (!v.draft.date || v.draft.date > todayLocal()) problems.push('Das Datum darf nicht in der Zukunft liegen.');
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  await recordEvent(EVENT_TYPES.siloDimensioned, { storageId: v.id, geometry }, occurredOn(v.draft.date));
  state.message = 'Silomaße gespeichert.';
  goBack();
}
