// Nährstoff-Richtwerte: öffnen, zurücksetzen, speichern (Stammdaten, Einstellung „nutrientGuide“, nur Abweichungen von der Vorgabe).

import { DEFAULT_GUIDE, GUIDE_FIELDS, guideChanges, guideValues, nutrientGuideOf, validateGuide } from '../core/index.js';
import { confirmDialog } from './dialog.js';
import { saveMasterData } from './masterdata-actions.js';
import { goBack, masterAtOpen, openView, reloadEvents, state, update } from './runtime.js';

/** Richtwerte mit den Änderungen des Betriebs */
export const nutrientGuide = () => nutrientGuideOf(state.master);

export const openNutrientGuide = () => update(() => openView({ kind: 'nutrient-guide', draft: { values: guideValues(nutrientGuide()) }, problems: [] }));

/** @param {string} [group] ohne: alle */
export async function resetNutrientGuide(group) {
  if (!group && !(await confirmDialog('Alle Richtwerte auf die Vorgaben zurücksetzen? Gilt erst nach „Speichern“.', { ok: 'Zurücksetzen' }))) return;
  update(() => {
    const v = /** @type {any} */ (state.view);
    if (v?.kind !== 'nutrient-guide') return;
    const defaults = guideValues(DEFAULT_GUIDE);
    for (const f of GUIDE_FIELDS) if (!group || f.group === group) v.draft.values[f.key] = defaults[f.key];
  });
}

export async function saveNutrientGuide() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'nutrient-guide') return;
  const problems = validateGuide(v.draft.values);
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const before = masterAtOpen(v, 'setting', 'nutrientGuide');
  try {
    await saveMasterData('setting', before, { ...(before ?? {}), id: 'nutrientGuide', name: 'Nährstoff-Richtwerte', ...guideChanges(v.draft.values) });
    await reloadEvents();
    state.message = 'Richtwerte gespeichert.';
    goBack();
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err instanceof Error ? err.message : err}`; });
  }
}
