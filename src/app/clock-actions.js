// Zeitumstellung: Einstellung für alle Geräte (Stammdaten setting/clockChange)

import { clockChangeOf, GENTLE_DAYS_MAX, GENTLE_DAYS_MIN, normalizeClockChange } from '../core/index.js';
import { saveMasterData } from './masterdata-actions.js';
import { goBack, masterAtOpen, openView, reloadEvents, state, update } from './runtime.js';

const draft = () => (state.view?.kind === 'clock-change' ? /** @type {any} */ (state.view).draft : null);

export const openClockChange = () => update(() => openView({ kind: 'clock-change', draft: clockChangeOf(state.master), problems: [] }));

/** @param {string|undefined} field @param {string|undefined} value */
export const setClockChange = (field, value) => update(() => {
  const d = draft();
  if (!d) return;
  if (field === 'gentle') d.gentle = value === '1';
  if (field === 'gentleWhen') d.gentleWhen = value;
});

/** @param {number} step */
export const stepClockDays = (step) => update(() => { const d = draft(); if (d) d.gentleDays = Math.min(GENTLE_DAYS_MAX, Math.max(GENTLE_DAYS_MIN, d.gentleDays + step)); });

export async function saveClockChange() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'clock-change') return;
  const before = masterAtOpen(v, 'setting', 'clockChange');
  await saveMasterData('setting', before, { ...(before ?? {}), id: 'clockChange', name: 'Zeitumstellung', ...normalizeClockChange(v.draft) });
  await reloadEvents();
  update(() => { state.message = 'Zeitumstellung gespeichert.'; goBack(); });
}
