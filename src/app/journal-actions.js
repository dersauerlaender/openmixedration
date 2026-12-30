// Protokoll im Verlauf: Filter anwenden, Liste zeichnen und die Suche live aktualisieren.

import { filterJournal, journalEntries, periodPreset } from '../core/index.js';
import { renderJournal, renderJournalList } from './journal-view.js';
import { presets } from './report-view.js';
import { deviceName } from './sync-view.js';
import { state, todayLocal } from './runtime.js';

/** Gefilterte Einträge des Protokolls */
export function journalFiltered() {
  const j = state.journal;
  if (j.preset && j.preset !== 'all' && (!j.from || !j.to)) Object.assign(j, periodPreset(/** @type {any} */ (j.preset), todayLocal()));
  return filterJournal(journalEntries(state.events), { categories: /** @type {any} */ (j.categories), from: j.from || undefined, to: j.to || undefined, deviceId: j.deviceId || undefined });
}

export function journalListHtml() {
  return renderJournalList(journalFiltered(), { master: state.master, byId: new Map(state.events.map((e) => [e.id, e])), ownDeviceId: state.deviceId, q: state.journal.q, limit: state.journal.limit });
}

export function renderJournalTab() {
  const ids = [...new Set(state.events.map((e) => e.deviceId))];
  const devices = ids.map((id) => ({ id, name: deviceName(state.master, id, state.deviceId) }));
  return renderJournal(state.journal, { devices, presets: presets(), list: journalListHtml(), count: journalFiltered().length });
}

