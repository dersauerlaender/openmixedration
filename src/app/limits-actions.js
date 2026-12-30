// Mindest- und Höchstmengen je Futtermittel einer Gruppe: öffnen, ändern, speichern. Gespeichert wird an der Gruppe.

import { tr } from './i18n.js';
import { activeEntities, changeLimitUnit, cleanLimits, feedAmounts, PASTURE_ID, validateLimits } from '../core/index.js';
import { foodLimits } from './food-limits-actions.js';
import { saveMasterData } from './masterdata-actions.js';
import { nutrientsOf } from './nutrient-actions.js';
import { goBack, openView, reloadEvents, state, update } from './runtime.js';

/** @param {string} groupId @param {import('../core/rationnutrients.js').NutritionPart[]} parts Futter der offenen (oder gültigen) Ration */
export function openFeedLimits(groupId, parts) {
  const group = /** @type {any} */ (state.master.feedGroup[groupId]);
  if (!group) return;
  const amounts = feedAmounts(parts, state.master.feed);
  const saved = group.feedLimits ?? {};
  const ids = [...new Set([...Object.keys(amounts), ...Object.keys(saved)])].filter((id) => id !== PASTURE_ID && state.master.feed[id]);
  update(() => openView({ kind: 'feed-limits', groupId, amounts, draft: { rows: ids.map((feedId) => ({ feedId, unit: state.master.feed[feedId].dmFraction > 0 ? 'fm' : 'dm', min: undefined, max: undefined, ...saved[feedId] })) }, problems: [] }));
}

/** Angaben für die Seite @param {any} v */
export function limitsInfo(v) {
  const group = /** @type {any} */ (state.master.feedGroup[v.groupId]);
  const used = new Set(v.draft.rows.map((/** @type {any} */ r) => r.feedId));
  return { groupName: group.name, lactating: !!group.lactating, foodLimits: foodLimits(), feeds: state.master.feed, amounts: v.amounts, problems: v.problems,
    makerMax: Object.fromEntries(v.draft.rows.map((/** @type {any} */ r) => [r.feedId, nutrientsOf(r.feedId)?.maker])),
    addable: activeEntities(state.master.feed).filter((f) => !used.has(f.id)).sort((a, b) => a.name.localeCompare(b.name, 'de')) };
}

/** @param {number} index @param {string} unit */
export const setLimitUnit = (index, unit) => update(() => {
  const v = /** @type {any} */ (state.view);
  const row = v?.kind === 'feed-limits' ? v.draft.rows[index] : undefined;
  if (row) v.draft.rows[index] = changeLimitUnit(row, /** @type {any} */ (unit), v.amounts[row.feedId]);
});

/** @param {string} feedId */
export const addLimitFeed = (feedId) => update(() => {
  const v = /** @type {any} */ (state.view);
  if (v?.kind === 'feed-limits' && state.master.feed[feedId]) v.draft.rows.push({ feedId, unit: 'fm', min: undefined, max: undefined });
});

export async function saveFeedLimits() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'feed-limits') return;
  const feedLimits = cleanLimits(v.draft.rows);
  const problems = validateLimits(feedLimits, state.master.feed);
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const before = /** @type {any} */ (state.master.feedGroup[v.groupId]);
  try {
    await saveMasterData('feedGroup', before, { ...before, feedLimits });
    await reloadEvents();
    state.message = tr('Grenzen für „{name}“ gespeichert.', { name: before.name });
    goBack();
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err }); });
  }
}
