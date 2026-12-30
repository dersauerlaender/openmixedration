// Zeitumstellung: Einstellung für alle Geräte (Stammdaten setting/clockChange)

import { tr } from './i18n.js';
import { clockChangeHint, clockChangeOf, GENTLE_DAYS_MAX, GENTLE_DAYS_MIN, normalizeClockChange } from '../core/index.js';
import { renderClockHint } from './clock-view.js';
import { saveMasterData } from './masterdata-actions.js';
import { goBack, masterAtOpen, openView, reloadEvents, state, todayLocal, update } from './runtime.js';
import { localKey } from './settings.js';

/** Umstellung, für die der Hinweis auf diesem Gerät erledigt ist */
const SEEN_KEY = localKey('clockHintSeen');

const draft = () => (state.view?.kind === 'clock-change' ? /** @type {any} */ (state.view).draft : null);

const markSeen = (/** @type {string|undefined} */ date) => { try { if (date) localStorage.setItem(SEEN_KEY, date); } catch { /* privater Modus: der Hinweis kommt wieder */ } };

/** Erinnerung für die Startseite; nur, wenn schon mit dem Mischwagen gefüttert wurde */
export function clockHintHtml() {
  const s = clockChangeOf(state.master);
  let seen;
  try { seen = localStorage.getItem(SEEN_KEY) ?? undefined; } catch { /* privater Modus */ }
  const hint = clockChangeHint(todayLocal(), s, seen);
  return hint && state.events.some((e) => e.type === 'feeding.completed' && !e.payload.openEnded) ? renderClockHint(hint, s) : '';
}

/** Hinweis wegtippen, gilt bis zur nächsten Umstellung @param {string|undefined} date */
export const dismissClockHint = (date) => update(() => markSeen(date));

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
  await saveMasterData('setting', before, { ...(before ?? {}), id: 'clockChange', name: tr('Zeitumstellung'), ...normalizeClockChange(v.draft) });
  await reloadEvents();
  // Nur erledigt, wenn gerade erinnert wird: Wer lange vorher einstellt, soll den Hinweis trotzdem noch bekommen
  markSeen(clockChangeHint(todayLocal(), clockChangeOf(state.master))?.change.date);
  update(() => { state.message = tr('Zeitumstellung gespeichert.'); goBack(); });
}
