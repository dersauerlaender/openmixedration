// Vorratsziele öffnen und speichern. Gespeichert wird am Futtermittel (`lastUntil`), bei austauschbaren an jedem davon.

import { tr } from './i18n.js';
import { appointmentState, combineRanges, feedRanges, goalState, stockGoal } from '../core/index.js';
import { shiftDate } from '../core/transition.js';
import { baleStats } from './bale-actions.js';
import { saveMasterData } from './masterdata-actions.js';
import { recomputePlan } from './plan-actions.js';
import { allFeeds, goBack, openView, reloadEvents, state, stockNow, todayLocal, update } from './runtime.js';

/** Reichweiten wie im Lager, dazu Vorratsziel und Kalendertermin */
export function rangesWithGoals() {
  const { stock, asOf } = stockNow();
  const today = todayLocal();
  return combineRanges(feedRanges({ stock, master: state.master, feeds: allFeeds(), today, asOf, bales: baleStats(), events: state.events }), state.master.feed, asOf).map((r) => ({ ...r, goal: goalState(r, state.master.feed, today, asOf), appointment: appointmentState(r, state.master.feed, today) }));
}

export function openStockGoals() {
  const today = todayLocal();
  const ranges = rangesWithGoals().filter((r) => r.remainingFmKg > 0 || r.goal);
  const rows = ranges.map((/** @type {any} */ r) => {
    const feedIds = (r.members ?? [r]).map((/** @type {any} */ m) => m.feedId).filter((/** @type {string} */ id) => state.master.feed[id]);
    return { name: r.name ?? state.master.feed[r.feedId]?.name ?? '', feedIds, until: stockGoal(feedIds, state.master.feed, today) ?? '' };
  });
  update(() => openView({ kind: 'stock-goals', ranges, draft: { rows }, problems: [] }));
}

/** Angaben für die Seite @param {any} v */
export const stockGoalsInfo = (v) => ({ ranges: v.ranges, problems: v.problems, minDate: shiftDate(todayLocal(), 1) });

export async function saveStockGoals() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'stock-goals') return;
  const today = todayLocal();
  const problems = v.draft.rows.filter((/** @type {any} */ r) => r.until && r.until <= today).map((/** @type {any} */ r) => tr('{name}: Das Datum muss nach heute liegen.', { name: r.name }));
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  try {
    for (const r of v.draft.rows) for (const id of r.feedIds) {
      const before = /** @type {any} */ (state.master.feed[id]);
      if ((before.lastUntil ?? '') !== r.until) await saveMasterData('feed', before, { ...before, lastUntil: r.until || undefined });
    }
    await reloadEvents();
    state.message = tr('Vorratsziele gespeichert.');
    // Offener Vorschlag: mit den neuen Zielen rechnen
    recomputePlan();
    goBack();
  } catch (err) {
    update(() => { state.message = tr('Speichern fehlgeschlagen: {error}', { error: err instanceof Error ? err.message : String(err) }); });
  }
}
