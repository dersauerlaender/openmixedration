// Lager speichern: Chargen einlagern, Entnahme je Lager, Inventur, Umlagern, Preis, Verwurf, Lagerorte.
// Bestände rechnet der Kern aus den Ereignissen; hier werden nur Formulare gelesen und Ereignisse gespeichert.

import { thresholdsOf, activeEntities, levelPoints, validateLevel, EVENT_TYPES, makeEvent, needsWithdrawalChoice, suggestBatchPrice, batchPrices, batchProblems, validateDiscard, validateStorage, siloGeometryProblems, siloCheckEntered, siloInventoryNote, currentSiloGeometry, siloStatus, feedRanges, cleanSiloGeometry, newSiloDraft, switchSiloSection, siloDraftOf, sectionsForKind, isSiloKind, siloVolume, siloStock, withdrawalMode, siloMeasurements, siloDensity, validateSiloMeasurement } from '../core/index.js';
import { voidReasonDialog, confirmDialog } from './dialog.js';
import { formatKg, parseInput } from './format.js';
import { uuidv7 } from './ids.js';
import { commitMasterData, saveMasterData } from './masterdata-actions.js';
import { afterPop, currentStock, hhmm, goBack, goBackTimes, now, occurredOn, openView, recordEvent, reloadEvents, state, todayLocal, update, wizardDepth, masterAtOpen } from './runtime.js';
import * as store from './store.js';
import { baleStats } from './bale-actions.js';
import { inputNum } from './stock-view.js';
import { tr } from './i18n.js';

/** @param {string} [feedId] */
export function newBatchDraft(feedId) {
  const storages = activeEntities(state.master.storage);
  const suggested = feedId ? suggestBatchPrice(state.events, feedId) : undefined;
  return { feedId: feedId ?? '', storageId: storages.length === 1 ? storages[0].id : '', date: todayLocal(), ...suggestedPriceFields(suggested), priceProvisional: suggested !== undefined };
}

/**
 * Preis je t FM und je t TM hängen über den TS-Gehalt zusammen: Das zuletzt eingegebene Feld gilt, das andere
 * zeigt den berechneten Wert (nur im Feld, nicht im Entwurf). Rechnet der Kern (batchPrices).
 * @param {any} draft Entwurf der neuen Charge
 */
export function syncBatchPriceFields(draft) {
  const feed = state.master.feed[draft.feedId];
  const dmFraction = Number.isFinite(draft.dmPercent) ? draft.dmPercent / 100 : undefined;
  const prices = batchPrices({ pricePerT: draft.pricePerT, pricePerTDm: draft.pricePerTDm, dmFraction }, feed);
  const calc = prices.basis === 'dm' ? 'pricePerT' : prices.basis === 'fm' ? 'pricePerTDm' : undefined;
  for (const key of ['pricePerT', 'pricePerTDm']) {
    const el = /** @type {HTMLInputElement|null} */ (document.querySelector(`[data-bind="${key}"]`));
    if (!el) continue;
    if (key === calc) { el.value = inputNum(prices[key === 'pricePerT' ? 'fm' : 'dm']); el.classList.toggle('computed', el.value !== ''); }
    else if (el.classList.contains('computed')) { el.value = ''; el.classList.remove('computed'); } // war berechnet, jetzt ohne Quelle
    // das gerade getippte Feld bleibt unangetastet
  }
}

/** Vorgeschlagenen Preis in die Eingabefelder (FM oder TM) legen @param {ReturnType<typeof suggestBatchPrice>} s */
export function suggestedPriceFields(s) {
  return s?.basis === 'dm' ? { pricePerT: undefined, pricePerTDm: s.value } : { pricePerT: s?.value, pricePerTDm: undefined };
}

/** Charge aus dem Entwurf, wie sie gespeichert wird (mit Datum) @param {any} d */
function batchOfDraft(d) {
  const opt = (x) => (Number.isFinite(x) ? x : undefined);
  return {
    feedId: d.feedId, storageId: d.storageId, fmKg: d.fmKg, date: d.date,
    count: opt(d.count), balesWeighed: Number.isFinite(d.count) ? !!d.balesWeighed : undefined, dmFraction: Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : undefined,
    pricePerT: opt(d.pricePerT), pricePerTDm: opt(d.pricePerTDm), priceProvisional: Number.isFinite(d.pricePerT) || Number.isFinite(d.pricePerTDm) ? !!d.priceProvisional : undefined, note: d.note?.trim() || undefined,
  };
}

/** Meldungen zum Entwurf mit Abschnitt @param {any} d */
export const batchDraftProblems = (d) => batchProblems(batchOfDraft(d), { feeds: state.master.feed, storages: state.master.storage, today: todayLocal() });

/** Andere Futtermittel mit Bestand im gewählten Lager, nach deren Entnahme beim Einlagern gefragt wird @param {any} d */
export function batchMixesWith(d) {
  const stock = currentStock();
  if (!state.master.storage[d.storageId] || !needsWithdrawalChoice(stock, d.storageId, d.feedId)) return [];
  return [...new Set(Object.values(stock.batches).filter((b) => b.storageId === d.storageId && !b.empty && b.feedId !== d.feedId).map((b) => state.master.feed[b.feedId]?.name ?? '?'))];
}

export async function saveBatch() {
  const v = state.view;
  if (v?.kind !== 'batch-new') return;
  const batch = batchOfDraft(v.draft);
  const problems = batchDraftProblems(v.draft).map((p) => p.text);
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const { date, ...payload } = /** @type {any} */ (batch);
  // Kommt ein anderes Futtermittel in ein Lager mit Bestand: nachfragen, wie entnommen wird
  if (needsWithdrawalChoice(currentStock(), batch.storageId, batch.feedId)) {
    const st = state.master.storage[batch.storageId];
    return update(() => openView({ kind: 'withdrawal', storageId: batch.storageId, draft: { choice: withdrawalMode(st) }, pending: { payload, occurredAt: occurredOn(date) }, formViews: wizardDepth() }));
  }
  try {
    const st = /** @type {any} */ (state.master.storage[batch.storageId]);
    // Liegt schon etwas mit Maßen im Silo, wird es mit der neuen Charge länger oder höher: Maße anpassen?
    const hadDims = isSiloKind(st?.kind) && !!currentSiloGeometry({ events: state.events, stock: currentStock(), storage: st })?.geometry;
    await recordEvent(EVENT_TYPES.batchStored, payload, occurredOn(date));
    state.message = tr('{name} eingelagert.', { name: state.master.feed[batch.feedId].name });
    goBackTimes(wizardDepth());
    if (hadDims) afterPop(() => openSiloDims(batch.storageId, { prompt: true }));
  } catch (err) {
    update(() => { state.message = tr('Einlagern fehlgeschlagen: {error}', { error: String(err) }); });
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
    state.message = tr('{name} eingelagert.', { name: state.master.feed[v.pending.payload.feedId]?.name ?? '' });
    goBackTimes(1 + (v.formViews ?? 1));
    if (hadDims) afterPop(() => openSiloDims(v.storageId, { prompt: true }));
  } catch (err) {
    update(() => { state.message = tr('Einlagern fehlgeschlagen: {error}', { error: String(err) }); });
  }
}

/** @param {number} fmKg @param {number} [count] Ballen: gezählte Anzahl (leer melden: 0) */
export async function recordInventory(fmKg, count) {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  // Ballen-Charge leer melden: auch die Anzahl auf 0
  if (count === undefined && fmKg === 0 && baleStats()[v.id]) count = 0;
  await recordEvent(EVENT_TYPES.inventoryCounted, { batchId: v.id, fmKg, ...(count === undefined ? {} : { count }) });
  update(() => { v.mode = undefined; v.problems = []; state.message = fmKg === 0 ? tr('Charge als leer gemeldet.') : tr('Inventur gespeichert.'); });
}

export async function saveStoredDate() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'batch') return;
  const date = /** @type {HTMLInputElement} */ (document.getElementById('stored-date'))?.value ?? '';
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(date)) return update(() => { v.problems = [tr('Bitte Datum und Uhrzeit wählen.')]; });
  const storedAt = new Date(date.length > 10 ? `${date}:00` : `${date}T00:00:00`).toISOString();
  if (storedAt > now()) return update(() => { v.problems = [tr('Das Datum liegt in der Zukunft.')]; });
  await recordEvent(EVENT_TYPES.batchCorrected, { batchId: v.id, storedAt });
  update(() => { v.mode = undefined; v.problems = []; state.message = tr('Einlagerungsdatum geändert.'); });
}

export async function saveMove() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'batch') return;
  const b = currentStock().batches[v.id];
  const kg = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('move-kg'))?.value ?? '');
  const problems = [];
  if (!v.moveTo) problems.push(tr('Bitte das Lager wählen, in das umgelagert wird.'));
  if (!(kg > 0)) problems.push(tr('Bitte eine Menge größer 0 eingeben.'));
  else if (b && kg > b.remainingFmKg + 0.5) problems.push(tr('In der Charge sind nur {kg}.', { kg: formatKg(b.remainingFmKg) }));
  if (problems.length) return update(() => { v.problems = problems; });
  await recordEvent(EVENT_TYPES.batchMoved, { batchId: v.id, toStorageId: v.moveTo, fmKg: Math.min(kg, b?.remainingFmKg ?? kg) });
  update(() => { v.mode = undefined; v.problems = []; state.message = tr('{kg} nach {name} umgelagert.', { kg: formatKg(kg), name: state.master.storage[v.moveTo]?.name ?? '' }); });
}

export async function saveInventory() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const countEl = /** @type {HTMLInputElement|null} */ (document.getElementById('inv-count'));
  if (countEl) {
    const count = parseInput(countEl.value);
    if (!(count >= 0) || !Number.isInteger(count)) return update(() => { v.problems = [tr('Bitte die gezählten Ballen als ganze Zahl eingeben.')]; });
    return recordInventory(count * (baleStats()[v.id]?.kgPerBale ?? 0), count);
  }
  const kg = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('inv-kg'))?.value ?? '');
  if (!(kg >= 0)) return update(() => { v.problems = [tr('Bitte den gezählten Bestand in kg eingeben.')]; });
  await recordInventory(kg);
}

export async function savePrice() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const price = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('price-eur'))?.value ?? '');
  if (!(price >= 0)) return update(() => { v.problems = [tr('Bitte einen Preis in €/t eingeben.')]; });
  const provisional = /** @type {HTMLInputElement} */ (document.getElementById('price-prov'))?.checked ?? false;
  const basis = v.priceBasis ?? (currentStock().batches[v.id]?.pricePerTDm !== undefined ? 'dm' : 'fm');
  await recordEvent(EVENT_TYPES.batchPriceChanged, { batchId: v.id, ...(basis === 'dm' ? { pricePerTDm: price } : { pricePerT: price }), provisional });
  update(() => { v.mode = undefined; state.message = tr('Preis gespeichert.'); });
}

export async function voidBatch() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const reason = await voidReasonDialog(tr('Einlagerung stornieren?'));
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId: v.id, reason: reason.trim() || undefined });
  state.message = tr('Einlagerung storniert.');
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
  state.message = tr('Verwurf von {kg} kg gebucht.', { kg: d.fmKg });
  state.okMessage = state.message;
  goBack();
}

export async function saveStorage() {
  const v = state.view;
  if (v?.kind !== 'storage') return;
  const before = masterAtOpen(v, 'storage', v.id);
  const d = v.draft;
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: (d.name ?? '').trim(), kind: d.kind ?? 'bunker',
    capacityFmKg: Number.isFinite(d.capacityFmKg) ? d.capacityFmKg : undefined, weatherExposed: d.weatherExposed || undefined,
    withdrawal: d.withdrawal ?? withdrawalMode(d), order: d.order === 'lifo' ? 'lifo' : undefined, mixed: undefined,
    chamberWidthM: d.kind === 'bunker' && d.chamberWidthM > 0 ? d.chamberWidthM : undefined, wallHeightM: d.kind === 'bunker' && d.wallHeightM > 0 ? d.wallHeightM : undefined,
    // alte Maße am Lagerort bleiben, bis es Maße als Ereignis gibt
    geometry: before?.geometry };
  const problems = validateStorage(after, state.master.storage);
  if (problems.length) return update(() => { v.problems = problems; });
  await commitMasterData('storage', before, after, { kind: 'storages' }, tr('„{name}“ gespeichert.', { name: after.name }));
}

/** Gespeicherte Messungen und Lagerdichte aus dem Verbrauch eines Silos @param {string} storageId */
export function siloInfo(storageId) {
  const st = /** @type {any} */ (state.master.storage[storageId]);
  const stock = currentStock();
  const status = siloStatus({ events: state.events, stock, storage: st, feeds: state.master.feed, limits: thresholdsOf(state.master).silo });
  return { st, stock, status, measurements: status?.measurements ?? [], density: status?.density ?? { sections: [], overall: null }, geometry: status?.geometry ?? null, batchIds: status?.batchIds ?? [] };
}

/** Silostatus aller Silos mit Maßen und Bestand (Kante, Vorschub, Profil), nach Lagerort */
export function siloStatuses() {
  const stock = currentStock();
  /** @type {Record<string, NonNullable<ReturnType<typeof siloStatus>>>} */
  const out = {};
  for (const st of activeEntities(state.master.storage)) {
    if (!isSiloKind(st.kind)) continue;
    const status = siloStatus({ events: state.events, stock, storage: /** @type {any} */ (st), feeds: state.master.feed, limits: thresholdsOf(state.master).silo });
    if (status) out[st.id] = status;
  }
  return out;
}

/** Restlängen-Prüfung für die Ansicht @param {any} v */
export function siloCheckOf(v) {
  const { st, stock, status } = siloInfo(v.id);
  const { remainingLengthM, date } = v.draft;
  if (!status || !Number.isFinite(remainingLengthM)) return null;
  const valid = !validateSiloMeasurement({ remainingLengthM, lengthM: status.geometry.lengthM, date, today: todayLocal() }).length;
  return siloCheckEntered({ status, stock, storage: { id: st.id }, feeds: state.master.feed, limits: thresholdsOf(state.master).silo, remainingLengthM, at: valid ? occurredOn(date) : null });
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
  update(() => { state.message = tr('Messung gespeichert: {value} m Restlänge.', { value: String(v.draft.remainingLengthM).replace('.', ',') }); });
}

/** Restmenge aus der Restlänge als Inventur der einzigen Charge im Silo übernehmen (speichert auch die Messung) */
export async function saveSiloInventory() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'silo-check') return;
  const c = siloCheckOf(v);
  if (!c || c.estimatedFmKg === null || c.batchIds.length !== 1) return update(() => { v.problems = [tr('Inventur geht nur mit einer Charge im Silo und berechneter Restmenge.')]; });
  if (!(await recordSiloMeasurement(v))) return;
  await recordEvent(EVENT_TYPES.inventoryCounted, { batchId: c.batchIds[0], fmKg: Math.round(c.estimatedFmKg), ...(c.estimatedDmKg !== null ? { dmKg: Math.round(c.estimatedDmKg) } : {}), note: siloInventoryNote(v.draft.remainingLengthM) }, occurredOn(v.draft.date));
  state.message = `Inventur gespeichert: ${Math.round(c.estimatedFmKg / 100) / 10} t laut Restlänge.`.replace('.', ',');
  goBack();
}

/** @param {boolean} archived */
export async function archiveStorage(archived) {
  const v = state.view;
  if (v?.kind !== 'storage' || !v.id) return;
  const before = state.master.storage[v.id];
  if (archived && !(await confirmDialog(tr('„{name}“ archivieren? Er erscheint nicht mehr zur Auswahl, alte Einlagerungen bleiben erhalten.', { name: before.name }), { ok: tr('Archivieren'), danger: true }))) return;
  await commitMasterData('storage', before, { ...before, archived: archived || undefined }, { kind: 'storages' }, archived ? tr('„{name}“ archiviert.', { name: before.name }) : tr('„{name}“ wiederhergestellt.', { name: before.name }));
}

/** Entwurf für die Silomaße: gültige Maße des Silostocks oder ein neuer Entwurf passend zur Lagerart @param {string} storageId */
function siloDimsDraft(storageId) {
  const st = /** @type {any} */ (state.master.storage[storageId]);
  const current = currentSiloGeometry({ events: state.events, stock: currentStock(), storage: st });
  return { date: todayLocal(), geometry: current?.geometry ? siloDraftOf(current.geometry) : newSiloDraft(sectionsForKind(st.kind)[0], st) };
}

/** Silomaße des Lagerorts öffnen @param {string} storageId @param {{prompt?:boolean}} [opts] */
export function openSiloDims(storageId, { prompt = false } = {}) {
  update(() => openView(siloDimsView(storageId, prompt)));
}

/** Ansicht der Silomaße; `isNew`: noch keine Maße für das, was jetzt im Silo liegt @param {string} storageId @param {boolean} [prompt] @returns {any} */
export function siloDimsView(storageId, prompt = false) {
  const st = /** @type {any} */ (state.master.storage[storageId]);
  const isNew = !currentSiloGeometry({ events: state.events, stock: currentStock(), storage: st })?.geometry;
  return { kind: 'silo-dims', id: storageId, draft: siloDimsDraft(storageId), prompt, isNew, problems: [] };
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
  return siloGeometryProblems(g).length ? null : siloVolume(g);
}

/** Meldungen zum Entwurf der Silomaße mit Abschnitt @param {any} v @returns {{section:string, text:string}[]} */
export function siloDimsProblems(v) {
  /** @type {{section:string, text:string}[]} */
  const problems = siloGeometryProblems(cleanSiloGeometry(v.draft.geometry));
  if (!siloStock(currentStock(), v.id)) problems.push({ section: 'cut', text: tr('Im Lagerort liegt nichts. Die Maße lassen sich eintragen, sobald etwas eingelagert ist.') });
  if (!v.draft.date || v.draft.date > todayLocal()) problems.push({ section: 'cut', text: tr('Das Datum darf nicht in der Zukunft liegen.') });
  return problems;
}

/** Silomaße als Ereignis speichern, gültig ab dem Datum */
export async function saveSiloDims() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'silo-dims') return;
  const geometry = cleanSiloGeometry(v.draft.geometry);
  const problems = siloDimsProblems(v).map((p) => p.text);
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  await recordEvent(EVENT_TYPES.siloDimensioned, { storageId: v.id, geometry }, occurredOn(v.draft.date));
  state.message = tr('Silomaße gespeichert.');
  goBackTimes(wizardDepth());
}

// ---------- Verbrauch ohne Futteraufnahme: Stände ----------

/** Futtermittel mit Verbrauch ohne Futteraufnahme samt Bestand, Verbrauch je Tag und Ballenstand, für die Lager-Karte */
export function consumptionItems() {
  const stock = currentStock();
  const bales = baleStats();
  const ranges = new Map(feedRanges({ stock, master: state.master, feeds: state.master.feed, today: todayLocal(), asOf: now(), bales }).map((r) => [r.feedId, r]));
  return activeEntities(state.master.feed).filter((f) => f.consumption && f.stockTracked !== false).map((f) => {
    const cons = stock.consumption?.[f.id];
    const r = ranges.get(f.id);
    const mine = Object.values(bales).filter((b) => b.feedId === f.id);
    return {
      feedId: f.id, name: f.name, input: f.consumption?.input ?? 'amount', perDayFmKg: f.consumption?.perDayFmKg,
      remainingFmKg: stock.feeds[f.id]?.remainingFmKg ?? 0, closedBales: mine.reduce((sum, b) => sum + Math.max(0, b.remainingCount), 0),
      open: cons?.open ?? null, hasLevel: !!cons, use: r?.consumption ?? null, perDayTotalFmKg: r?.perDayFmKg ?? 0, basis: r?.basis ?? 'none',
      daysLeft: r?.daysLeft ?? null, emptyOn: r?.emptyOn ?? null, lastActual: cons?.lastActual ?? null,
    };
  });
}

/** @param {string} feedId @param {'open'|'fraction'|'amount'} mode */
export function newLevelDraft(feedId, mode) {
  // Ohne Vorgabe: Ballen → neu geöffnet, sonst Stand in kg
  mode ??= /** @type {any} */ (state.master.feed[feedId])?.consumption?.input === 'bales' ? 'open' : 'amount';
  const stats = Object.values(baleStats()).filter((b) => b.feedId === feedId && b.remainingCount > 0).sort((a, b) => a.batchId.localeCompare(b.batchId));
  const stock = currentStock();
  const byAge = stats.sort((a, b) => ((stock.batches[a.batchId]?.storedAt ?? '') < (stock.batches[b.batchId]?.storedAt ?? '') ? -1 : 1));
  const first = byAge[0];
  return { feedId, mode, date: todayLocal(), time: hhmm(), batchId: first?.batchId ?? '', kgPerBale: first ? Math.round(first.kgPerBale) : undefined };
}

/** Stand speichern: Neu geöffnet, Anteil des offenen Ballens oder Menge in kg (0 = leer) */
export async function saveLevel() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'level') return;
  const d = v.draft;
  const feed = state.master.feed[d.feedId];
  /** @type {any} */
  const payload = { feedId: d.feedId };
  if (d.mode === 'open') Object.assign(payload, { opened: true, batchId: d.batchId, kgPerBale: d.kgPerBale });
  else if (d.mode === 'fraction') payload.openFraction = d.fraction;
  else payload.fmKg = d.fmKg;
  const problems = validateLevel(payload, feed);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') || !/^\d{2}:\d{2}$/.test(d.time ?? '')) problems.push(tr('Bitte Datum und Uhrzeit angeben.'));
  const at = problems.length ? '' : new Date(`${d.date}T${d.time}:00`).toISOString();
  if (at && at > now()) problems.push(tr('Der Zeitpunkt liegt in der Zukunft.'));
  if (d.mode === 'open' && d.batchId && (baleStats()[d.batchId]?.remainingCount ?? 0) < 1) problems.push(tr('Von dieser Charge sind keine geschlossenen Ballen mehr da.'));
  if (d.mode === 'fraction') {
    const last = levelPoints(state.events, d.feedId).at(-1);
    if (!last || last.kind === 'amount' || !(last.openFraction > 0)) problems.push(tr('Es ist kein Ballen offen. Bitte zuerst „Neu geöffnet“ eintragen.'));
  }
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  await recordEvent(EVENT_TYPES.feedLevelRecorded, payload, at);
  state.message = tr('Stand gespeichert: {name}.', { name: feed.name });
  goBack();
}

/** Zuletzt tatsächlichen Rest je Tag als Startschätzung am Futtermittel übernehmen @param {string} feedId */
export async function adoptEstimate(feedId) {
  const feed = /** @type {any} */ (state.master.feed[feedId]);
  const last = currentStock().consumption?.[feedId]?.lastActual;
  if (!feed?.consumption || !last) return;
  const perDayFmKg = Math.round(last.restPerDayFmKg * 10) / 10;
  await saveMasterData('feed', feed, { ...feed, consumption: { ...feed.consumption, perDayFmKg } });
  update(() => { state.message = tr('Startschätzung für {name}: {value} kg FM je Tag.', { name: feed.name, value: perDayFmKg }); });
}
