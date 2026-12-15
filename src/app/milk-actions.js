// Milch speichern: Eintrag für einen Zeitraum, Storno. Verteilung und Prüfung rechnet der Kern.

import { EVENT_TYPES, validateMilk } from '../core/index.js';
import { voidReasonDialog } from './dialog.js';
import { occurredOn, openView, recordEvent, state, todayLocal, update, goBack } from './runtime.js';

/** Gestern als Standard: die Milchwagen-Abrechnung kommt für den Vortag @returns {string} */
const yesterday = () => new Date(Date.parse(`${todayLocal()}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export function openMilk() {
  const d = yesterday();
  update(() => openView({ kind: 'milk', draft: { from: d, to: d, groupId: '', mode: 'total', source: 'tanker' }, problems: [] }));
}

export async function saveMilk() {
  const v = state.view;
  if (v?.kind !== 'milk') return;
  const d = v.draft;
  const amount = Number.isFinite(d.amount) ? d.amount : undefined;
  const milk = {
    from: d.from, to: d.to, groupId: d.groupId || undefined, source: d.source ?? 'tanker',
    ...((d.mode ?? 'total') === 'total' ? { totalKg: amount } : { perCowKg: amount }),
  };
  const problems = validateMilk(milk, { groups: state.master.feedGroup, today: todayLocal() });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  await recordEvent(EVENT_TYPES.milkRecorded, milk, occurredOn(milk.to));
  state.message = 'Milch eingetragen.';
  goBack();
}

/** @param {string} id */
export async function voidMilk(id) {
  const reason = await voidReasonDialog('Milch-Eintrag stornieren?');
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId: id, reason: reason.trim() || undefined });
  update(() => { state.message = 'Eintrag storniert.'; });
}
