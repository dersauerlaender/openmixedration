// Stammdaten speichern: Futtermittel, Gruppen, Archivieren, Storno von Einträgen. Jede Änderung ist ein Ereignis
// (Stammdaten-Änderung); gerechnet und geprüft wird im Kern.

import { feedTypeForCategory, loadingDmEstimate, masterDataChange, makeEvent, EVENT_TYPES, percentToFraction, validateCow, validateFeed, validateFeedGroup, withGroupTechnique, canVoidEntry, rationsUsingFeed } from '../core/index.js';
import { state, now, reloadEvents, update, goBackTimes, recordEvent, currentStock, masterAtOpen } from './runtime.js';
import { parseInput } from './format.js';
import { voidReasonDialog, confirmDialog } from './dialog.js';
import { tr } from './i18n.js';
import { uuidv7 } from './ids.js';
import * as store from './store.js';

/** @typedef {import('./runtime.js').View} View */

/**
 * Ein in der Beladung geänderter TS-Gehalt gilt auch für künftige Fütterungen: als Schätzung und Stammdaten-Änderung
 * speichern. Zurück auf den Ursprungswert ist keine Schätzung.
 * @param {string} feedId @param {number} dmFraction @param {any} [batch] Charge, von der geladen wird
 */
export function keepDmInMasterData(feedId, dmFraction, batch) {
  const before = state.master.feed[feedId];
  if (!before) return; // z. B. ältere Beladung mit Beispieldaten
  if (before.dmFraction === dmFraction) return;
  const at = now();
  const estimate = loadingDmEstimate(state.events, before, dmFraction, batch, at);
  (estimate ? store.addEvent(makeEvent({ id: uuidv7(), type: EVENT_TYPES.dmMeasured, deviceId: state.deviceId, occurredAt: estimate.validFrom, recordedAt: at, payload: estimate })) : Promise.resolve())
    .then(() => saveMasterData('feed', before, { ...before, dmFraction }))
    .then(reloadEvents)
    .catch((err) => update(() => { state.message = tr('TS-Gehalt konnte nicht dauerhaft gespeichert werden: {value}', { value: err }); }));
}

/**
 * Stammdaten-Änderung als Ereignis speichern. Gibt false zurück, wenn sich nichts geändert hat.
 * @param {import('../core/masterdata.js').MasterDataEntity} entity
 * @param {any} before
 * @param {any} after
 */
export async function saveMasterData(entity, before, after) {
  const payload = masterDataChange({ entity, before, after });
  if (!payload) return false;
  const at = now();
  await store.addEvent(makeEvent({ id: uuidv7(), type: EVENT_TYPES.masterDataChanged, deviceId: state.deviceId, occurredAt: at, recordedAt: at, payload }));
  return true;
}

/** Werte des offenen Formulars */
function formValues() {
  const form = /** @type {HTMLFormElement|null} */ (document.getElementById('md-form'));
  return form ? new FormData(form) : new FormData();
}

export async function saveFeed() {
  const v = state.view;
  if (v?.kind !== 'feed') return;
  const data = formValues();
  const before = masterAtOpen(v, 'feed', v.id);
  const percent = parseInput(String(data.get('dmPercent') ?? ''));
  let dmFraction = NaN;
  try { dmFraction = percentToFraction(percent); } catch { /* ungültig: meldet validateFeed */ }
  const intervalText = String(data.get('dmIntervalDays') ?? '').trim();
  const consumptionInput = String(data.get('consumptionInput') ?? '');
  const perDayText = String(data.get('consumptionPerDay') ?? '').trim();
  const consumption = consumptionInput ? { input: consumptionInput, ...(perDayText ? { perDayFmKg: parseInput(perDayText) } : {}) } : undefined;
  const categoryId = String(data.get('categoryId') ?? '') || undefined;
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: String(data.get('name') ?? '').trim(), dmFraction, stockTracked: data.get('stockTracked') === 'on', homeGrown: data.get('homeGrown') === 'on' ? true : undefined, categoryId, feedType: feedTypeForCategory(categoryId, before?.feedType, state.master.feedCategory),
    dmIntervalDays: intervalText ? parseInput(intervalText) : undefined, rangeGroup: String(data.get('rangeGroup') ?? '').trim() || undefined, consumption };
  const problems = validateFeed(after, state.master.feed);
  // Den eingegebenen Wert stehen lassen, damit man ihn korrigieren kann
  if (problems.length) return update(() => { state.view = { ...v, draft: { ...after, dmFraction: Number.isFinite(percent) ? percent / 100 : undefined }, problems }; });
  await commitMasterData('feed', before, after, { kind: 'feeds' }, tr('„{name}“ gespeichert.', { name: after.name }));
}

export async function saveGroup() {
  const v = state.view;
  if (v?.kind !== 'group') return;
  const data = formValues();
  const before = masterAtOpen(v, 'feedGroup', v.id);
  /** Leeres Feld = keine Angabe @param {string} name */
  const optional = (name) => { const text = String(data.get(name) ?? '').trim(); return text ? parseInput(text) : undefined; };
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: String(data.get('name') ?? '').trim(), animalCount: parseInput(String(data.get('animalCount') ?? '')), lactating: data.get('lactating') === 'on' ? true : undefined,
    // Bei laktierenden ist die Auswahl ausgeblendet und zählt nicht
    dryPhase: data.get('lactating') === 'on' ? undefined : /** @type {any} */ (String(data.get('dryPhase') ?? '') || undefined),
    bodyMassKg: optional('bodyMassKg'), milkFatPercent: optional('milkFatPercent'), milkProteinPercent: optional('milkProteinPercent') };
  const problems = [...validateFeedGroup(after, state.master.feedGroup), ...validateCow(after)];
  // Station und Weidegang stehen in den Angaben des Betriebs, nicht an der Gruppe
  const technique = { station: data.get('station') === 'on', pasture: data.get('pasture') === 'on' };
  if (problems.length) return update(() => { state.view = /** @type {any} */ ({ ...v, draft: after, technique, problems }); });
  const setup = masterAtOpen(v, 'setting', 'farmSetup');
  const nextSetup = withGroupTechnique(setup, { ...state.master, feedGroup: { ...state.master.feedGroup, [after.id]: after } }, after.id, technique);
  if (nextSetup !== setup) await saveMasterData('setting', setup, nextSetup);
  await commitMasterData('feedGroup', before, after, { kind: 'groups' }, tr('„{name}“ gespeichert.', { name: after.name }));
}

/** Archivieren oder wiederherstellen aus dem Archiv @param {import('../core/masterdata.js').MasterDataEntity} entity @param {string} id @param {boolean} archived */
export async function setArchived(entity, id, archived) {
  const before = state.master[entity]?.[id];
  if (!before) return;
  try {
    await saveMasterData(entity, before, { ...before, archived: archived || undefined });
    await reloadEvents();
    update(() => { state.message = archived ? tr('„{name}“ archiviert.', { name: before.name }) : tr('„{name}“ wiederhergestellt.', { name: before.name }); });
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err }); });
  }
}

/** Eintrag aus dem Protokoll stornieren */
export async function voidEntry() {
  const v = state.view;
  if (v?.kind !== 'entry') return;
  const event = state.events.find((e) => e.id === v.id);
  if (!event || !canVoidEntry(event, state.events)) return;
  const reason = await voidReasonDialog(tr('Diesen Eintrag stornieren?'));
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId: event.id, reason: reason.trim() || undefined });
  update(() => { state.message = tr('Eintrag storniert.'); });
}

/** Futtermittel oder Gruppe im Formular archivieren oder wiederherstellen @param {'feed'|'feedGroup'} entity @param {boolean} archived */
export async function archive(entity, archived) {
  const v = state.view;
  if (!v || !('id' in v) || !v.id) return;
  const before = state.master[entity][v.id];
  if (entity === 'feed' && archived && rationsUsingFeed(state.master.ration, v.id, state.master.feedGroup).length) return;
  if (entity === 'feed' && archived && Object.values(currentStock().batches).some((b) => b.feedId === v.id && b.remainingFmKg > 0.5)) return;
  if (archived && !(await confirmDialog(tr('„{name}“ archivieren? Es erscheint nicht mehr zur Auswahl, alte Fütterungen und Auswertungen bleiben erhalten. Unter Archiv lässt es sich wiederherstellen.', { name: before.name }), { ok: tr('Archivieren'), danger: true }))) return;
  const after = { ...before, archived: archived || undefined };
  await commitMasterData(entity, before, after, { kind: entity === 'feed' ? 'feeds' : 'groups' }, archived ? tr('„{name}“ archiviert.', { name: before.name }) : tr('„{name}“ wiederhergestellt.', { name: before.name }));
}

/** Nach „＋ Neu …“ aus einem Auswahlfeld: das neue Objekt dort auswählen @type {{field:string, id:string}|null} */
let pendingSelect = null;

/** Merken, dass ein neues Objekt für dieses Auswahlfeld angelegt wird @param {string} field */
export function startPendingSelect(field) {
  pendingSelect = { field, id: '' };
}

/** Gemerkte Auswahl abholen und vergessen */
export function takePendingSelect() {
  const sel = pendingSelect;
  pendingSelect = null;
  return sel;
}

/**
 * @param {import('../core/masterdata.js').MasterDataEntity} entity
 * @param {any} before @param {any} after @param {View} nextView (nur Dokumentation: zurück geht es über den Ansichtsstapel) @param {string} okText
 * @param {number} [depth] so viele Ansichten schließen (Eingabehilfe: alle Schritte)
 */
export async function commitMasterData(entity, before, after, nextView, okText, depth = 1) {
  try {
    const changed = await saveMasterData(entity, before, after);
    if (pendingSelect && !before) pendingSelect.id = after.id;
    await reloadEvents();
    state.message = changed ? okText : tr('Keine Änderung.');
    goBackTimes(depth);
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err }); });
  }
}
