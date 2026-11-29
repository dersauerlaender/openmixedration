// Rationen bearbeiten: neuer Entwurf, Kopie, Änderungen am Entwurf, Speichern und Archivieren.
// Geprüft wird im Kern (validateRation); gespeichert als Stammdaten-Änderung.

import { canFeedAlone, coGroupDmPerAnimal, copyRation, feedingTargets, rationCoGroups, rationSupplements, validateRation, validateRationExtras } from '../core/index.js';
import { uuidv7 } from './ids.js';
import { commitMasterData } from './masterdata-actions.js';
import { allFeeds, openView, rationOfGroup, state, todayLocal, update } from './runtime.js';
import { applyGroupDefaults } from './start-setup.js';

/** @param {string} groupId */
export function newRationDraft(groupId) {
  const current = rationOfGroup(groupId);
  /** @type {import('../core/types.js').Ration} */
  const draft = {
    id: uuidv7(), groupId, name: '', validFrom: todayLocal(),
    refusalAllowance: current?.refusalAllowance ?? 0, defaultIntervalHours: current?.defaultIntervalHours ?? 24,
    items: [], sequence: { free: false, timing: false, steps: [] },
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
  // Mitgefütterte Gruppen: Eingabe kg FM je Gruppe in kg TM je Tier umrechnen (TM bleibt bei TS-Änderungen gleich)
  const co = rationCoGroups(draft).filter((g) => g.groupId !== draft.groupId).map((/** @type {any} */ g) => {
    const out = { groupId: g.groupId, dmKgPerAnimal: g.dmKgPerAnimal, referenceAnimalCount: g.referenceAnimalCount, canFeedAlone: g.canFeedAlone };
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
  const before = state.master.ration[draft.id];
  await commitMasterData('ration', before, draft, { kind: 'rations' }, `„${draft.name}“ gespeichert.`);
  // Starteinstellungen an die (neue) gültige Ration der gewählten Gruppe anpassen
  if (state.setup.groupId === draft.groupId) update(() => applyGroupDefaults(draft.groupId));
}

/** @param {boolean} archived */
export async function archiveRation(archived) {
  const v = state.view;
  if (v?.kind !== 'ration' || !v.id) return;
  const before = state.master.ration[v.id];
  await commitMasterData('ration', before, { ...before, archived: archived || undefined }, { kind: 'rations' }, `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`);
}
