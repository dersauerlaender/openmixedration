// Übliche Höchstmengen je Futter: öffnen, zurücksetzen, speichern (Stammdaten, Einstellung „foodLimits“, nur Abweichungen von der Vorgabe).

import { FOOD_LIMIT_KEYS, FOOD_LIMITS, foodLimitChanges, foodLimitsOf, validateFoodLimits } from '../core/index.js';
import { confirmDialog } from './dialog.js';
import { saveMasterData } from './masterdata-actions.js';
import { goBack, masterAtOpen, openView, reloadEvents, state, update } from './runtime.js';

/** Höchstmengen mit den Änderungen des Betriebs */
export const foodLimits = () => foodLimitsOf(state.master);

const valuesOf = (/** @type {any} */ l) => Object.fromEntries(FOOD_LIMIT_KEYS.filter((k) => l[k] !== undefined).map((k) => [k, l[k]]));
const rowsOf = (/** @type {readonly any[]} */ list) => Object.fromEntries(list.map((l) => [l.id, valuesOf(l)]));

export const openFoodLimits = () => update(() => openView({ kind: 'food-limits', draft: { rows: rowsOf(foodLimits()) }, problems: [] }));

/** @param {string} [id] ohne: alle */
export async function resetFoodLimits(id) {
  if (!id && !(await confirmDialog('Alle Höchstmengen auf die Vorgaben zurücksetzen? Gilt erst nach „Speichern“.', { ok: 'Zurücksetzen' }))) return;
  update(() => {
    const v = /** @type {any} */ (state.view);
    if (v?.kind !== 'food-limits') return;
    const rows = rowsOf(FOOD_LIMITS);
    v.draft.rows = id ? { ...v.draft.rows, [id]: rows[id] } : rows;
  });
}

export async function saveFoodLimits() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'food-limits') return;
  const problems = validateFoodLimits(v.draft.rows);
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const before = masterAtOpen(v, 'setting', 'foodLimits');
  try {
    await saveMasterData('setting', before, { ...(before ?? {}), id: 'foodLimits', name: 'Höchstmengen je Futter', ...foodLimitChanges(v.draft.rows) });
    await reloadEvents();
    state.message = 'Höchstmengen gespeichert.';
    goBack();
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err instanceof Error ? err.message : err}`; });
  }
}
