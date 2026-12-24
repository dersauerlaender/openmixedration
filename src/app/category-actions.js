// Futtermittelkategorien speichern und archivieren (Stammdaten-Änderungen).

import { validateFeedCategory } from '../core/index.js';
import { uuidv7 } from './ids.js';
import { commitMasterData } from './masterdata-actions.js';
import { state, update, masterAtOpen } from './runtime.js';

export async function saveCategory() {
  const v = state.view;
  if (v?.kind !== 'category') return;
  const before = masterAtOpen(v, 'feedCategory', v.id);
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: (v.draft.name ?? '').trim(), parentId: v.draft.parentId || undefined };
  const problems = validateFeedCategory(after, state.master.feedCategory);
  if (problems.length) return update(() => { v.problems = problems; });
  await commitMasterData('feedCategory', before, after, { kind: 'categories' }, `„${after.name}“ gespeichert.`);
}

/** @param {boolean} archived */
export async function archiveCategory(archived) {
  const v = state.view;
  if (v?.kind !== 'category' || !v.id) return;
  const before = state.master.feedCategory[v.id];
  await commitMasterData('feedCategory', before, { ...before, archived: archived || undefined }, { kind: 'categories' }, `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`);
}
