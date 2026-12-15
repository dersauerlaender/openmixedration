// Rationen bearbeiten: neuer Entwurf, Kopie, Änderungen am Entwurf, Speichern und Archivieren.
// Geprüft wird im Kern (validateRation); gespeichert als Stammdaten-Änderung.

import { canFeedAlone, coGroupDmPerAnimal, copyRation, feedingTargets, rationCoGroups, rationSupplements, validateRation, validateRationExtras, isBaleRation, rationAllowsBatch } from '../core/index.js';
import { batchName } from './stock-view.js';
import { confirmDialog } from './dialog.js';
import { uuidv7 } from './ids.js';
import { commitMasterData } from './masterdata-actions.js';
import { allFeeds, currentStock, openView, rationOfGroup, state, todayLocal, update } from './runtime.js';
import { applyGroupDefaults } from './start-setup.js';

/** @param {string} groupId */
/** @param {string} groupId @param {'bales'} [mode] Art vorgeben (z. B. aus dem Ballenformular) */
export function newRationDraft(groupId, mode) {
  const current = rationOfGroup(groupId);
  /** @type {import('../core/types.js').Ration} */
  const draft = {
    id: uuidv7(), groupId, name: '', validFrom: todayLocal(),
    refusalAllowance: current?.refusalAllowance ?? 0, ...(current?.adjustAllowance ? { adjustAllowance: true } : {}), defaultIntervalHours: current?.defaultIntervalHours ?? 24,
    items: [], sequence: { free: false, timing: false, steps: [] },
    // Gruppe bekommt gerade Ballen frei: neue Ration gleicher Art vorschlagen
    ...(isBaleRation(current) ? { mode: 'bales', baleFeeds: structuredClone(/** @type {any} */ (current).baleFeeds ?? []) } : mode === 'bales' ? { mode: 'bales', baleFeeds: [] } : {}),
  };
  openView({ kind: 'ration', draft, problems: [] });
}

export function copyRationDraft() {
  const v = state.view;
  if (v?.kind !== 'ration' || !v.id) return;
  const source = state.master.ration[v.id];
  state.view = { kind: 'ration', draft: copyRation(source, { id: uuidv7(), name: `${source.name} (Kopie)`, validFrom: todayLocal() }), problems: [] };
  state.message = 'Kopie angelegt, noch nicht gespeichert. Bitte Name und „Gültig ab“ prüfen.';
  window.scrollTo(0, 0);
}

/** Entwurf strukturell ändern und neu zeichnen @param {(d: import('../core/types.js').Ration) => import('../core/types.js').Ration} fn */
export function editDraft(fn) {
  const v = state.view;
  if (v?.kind !== 'ration') return;
  update(() => { v.draft = fn(v.draft); });
}

export async function saveRation() {
  const v = state.view;
  if (v?.kind !== 'ration') return;
  /** @type {any} */
  const draft = { ...v.draft, name: (v.draft.name ?? '').trim() };
  // Übernommene Ballen-Ration (aus „Ballen nach Bedarf“): wird jetzt eine eigene Ration
  const fromDerived = !!draft.virtual;
  if (fromDerived) { draft.id = uuidv7(); delete draft.virtual; }
  draft.excludedBatchIds = draft.excludedBatchIds?.length ? draft.excludedBatchIds : undefined;
  if (isBaleRation(draft)) {
    // Ballen frei: keine Positionen, keine Beladung, kein Restfutter-Zuschlag
    Object.assign(draft, { items: [], sequence: { free: false, timing: false, steps: [] }, refusalAllowance: 0, adjustAllowance: undefined, coGroups: undefined, supplements: undefined, pasture: undefined, defaultIntervalHours: undefined });
    draft.baleFeeds = (draft.baleFeeds ?? []).filter((/** @type {any} */ x) => x.feedId || x.categoryId);
    const problems = validateRation(draft, allFeeds(), state.master.feedGroup, state.master.feedCategory);
    if (problems.length) { update(() => { v.problems = problems; }); window.scrollTo(0, 0); return; }
    await commitMasterData('ration', fromDerived ? undefined : state.master.ration[draft.id], draft, { kind: 'rations' }, `„${draft.name}“ gespeichert.`);
    if (state.setup.groupId === draft.groupId) update(() => applyGroupDefaults(draft.groupId));
    return;
  }
  draft.mode = undefined;
  draft.baleFeeds = undefined;
  // Mitgefütterte Gruppen: Eingabe kg FM je Gruppe in kg TM je Tier umrechnen (TM bleibt bei TS-Änderungen gleich)
  const co = rationCoGroups(draft).filter((g) => g.groupId !== draft.groupId).map((/** @type {any} */ g) => {
    const out = { groupId: g.groupId, dmKgPerAnimal: g.dmKgPerAnimal, referenceAnimalCount: g.referenceAnimalCount, canFeedAlone: g.canFeedAlone,
      ...(g.refusalAllowance ? { refusalAllowance: g.refusalAllowance } : {}), ...(g.adjustAllowance ? { adjustAllowance: true } : {}) };
    if (g.inputFmKg !== undefined) {
      try { out.dmKgPerAnimal = g.inputFmKg > 0 ? coGroupDmPerAnimal(draft, allFeeds(), { fmKg: g.inputFmKg, animalCount: g.referenceAnimalCount }) : 0; } catch { out.dmKgPerAnimal = 0; }
    } else if (out.dmKgPerAnimal === undefined) {
      // ältere Fassung ohne Menge: gleiche Menge je Tier wie die Hauptgruppe
      try { out.dmKgPerAnimal = feedingTargets(draft, allFeeds(), { animalCount: 1, refusalAllowance: 0, hours: 24 }).totalDmKg; } catch { out.dmKgPerAnimal = 0; }
    }
    return out;
  });
  draft.coGroups = co.length ? co : undefined;
  delete draft.groupIds;
  // Zufütterung und Weide: leere Angaben weglassen
  const sup = rationSupplements(draft).map((/** @type {any} */ x) => ({ ...x, stationName: x.mode === 'station' ? x.stationName?.trim() || undefined : undefined, storageId: x.storageId || undefined }));
  draft.supplements = sup.length ? sup : undefined;
  draft.pasture = draft.pasture?.length ? draft.pasture : undefined;
  const problems = [...validateRation(draft, allFeeds(), state.master.feedGroup), ...validateRationExtras(draft, allFeeds(), state.master.storage)];
  if (problems.length) {
    update(() => { v.problems = problems; });
    window.scrollTo(0, 0);
    return;
  }
  const before = fromDerived ? undefined : state.master.ration[draft.id];
  await commitMasterData('ration', before, draft, { kind: 'rations' }, `„${draft.name}“ gespeichert.`);
  // Starteinstellungen an die (neue) gültige Ration der gewählten Gruppe anpassen
  if (state.setup.groupId === draft.groupId) update(() => applyGroupDefaults(draft.groupId));
}

/** @param {boolean} archived */
export async function archiveRation(archived) {
  const v = state.view;
  if (v?.kind !== 'ration' || !v.id) return;
  const before = state.master.ration[v.id];
  if (archived && !(await confirmDialog(`„${before.name}“ archivieren? Sie erscheint nicht mehr zur Auswahl, alte Fütterungen bleiben erhalten. Unter Archiv lässt sie sich wiederherstellen.`, { ok: 'Archivieren', danger: true }))) return;
  await commitMasterData('ration', before, { ...before, archived: archived || undefined }, { kind: 'rations' }, `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`);
}

/**
 * Chargen, die sich für den Entwurf ausschließen lassen: mit Bestand, von Futtermitteln der Ration (Ballen-Ration:
 * Ballen der erlaubten Futtermittel bzw. Kategorien); schon ausgeschlossene bleiben in der Liste.
 * @param {any} draft
 */
export function exclusionCandidates(draft) {
  const stock = currentStock();
  const ex = new Set(draft.excludedBatchIds ?? []);
  const feedIds = new Set(/** @type {any[]} */ (draft.items ?? []).flatMap((i) => (i.kind === 'feed' ? [i.feedId] : i.kind === 'category' ? i.feeds.map((/** @type {any} */ f) => f.feedId) : [])));
  const fits = (/** @type {any} */ b) => (isBaleRation(draft)
    ? state.master.storage[b.storageId]?.kind === 'bales' && rationAllowsBatch({ ...draft, excludedBatchIds: [] }, b, state.master)
    : feedIds.has(b.feedId));
  return Object.values(stock.batches)
    .filter((b) => ex.has(b.id) || (!b.empty && fits(b)))
    .sort((a, b) => (a.storedAt < b.storedAt ? -1 : 1))
    .map((b) => ({ id: b.id, name: batchName(b, state.master), detail: `${state.master.storage[b.storageId]?.name ?? ''}${b.empty ? ' · leer' : ''}` }));
}
