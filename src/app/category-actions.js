// Futtermittelkategorien speichern und archivieren (Stammdaten-Änderungen).

import { tr } from './i18n.js';
import { categorySuggestions, mainCategoryId, validateFeedCategory } from '../core/index.js';
import { uuidv7 } from './ids.js';
import { commitMasterData, saveMasterData } from './masterdata-actions.js';
import { state, update, masterAtOpen, reloadEvents, todayLocal } from './runtime.js';

export async function saveCategory() {
  const v = state.view;
  if (v?.kind !== 'category') return;
  const before = masterAtOpen(v, 'feedCategory', v.id);
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: (v.draft.name ?? '').trim(), parentId: v.draft.parentId || undefined };
  const problems = validateFeedCategory(after, state.master.feedCategory);
  if (problems.length) return update(() => { v.problems = problems; });
  await commitMasterData('feedCategory', before, after, { kind: 'categories' }, tr('„{name}“ gespeichert.', { name: after.name }));
}

/** @param {boolean} archived */
export async function archiveCategory(archived) {
  const v = state.view;
  if (v?.kind !== 'category' || !v.id) return;
  const before = state.master.feedCategory[v.id];
  await commitMasterData('feedCategory', before, { ...before, archived: archived || undefined }, { kind: 'categories' }, archived ? tr('„{name}“ archiviert.', { name: before.name }) : tr('„{name}“ wiederhergestellt.', { name: before.name }));
}

/** Vorschläge für Kategorien ohne Hauptkategorie übernehmen */
export async function applyCategorySuggestions() {
  try {
    for (const { category, action, feedType } of categorySuggestions(state.master, todayLocal())) {
      if (action === 'assign') await saveMasterData('feedCategory', category, { ...category, parentId: mainCategoryId(feedType ?? '') });
      if (action === 'drop') await saveMasterData('feedCategory', category, { ...category, archived: true });
    }
    await reloadEvents();
    update(() => { state.message = tr('Kategorien zugeordnet.'); });
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err }); });
  }
}
