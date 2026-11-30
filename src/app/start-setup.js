// Startbildschirm: Vorgaben je Gruppe übernehmen und merken (Regeln in startDefaults im Kern).

import { activeEntities, feedingHistory, startDefaults } from '../core/index.js';
import { rationOfGroup, state } from './runtime.js';

/** Vorgaben aus Gruppe und Ration in die Starteinstellungen übernehmen (Regeln in startDefaults) @param {string} groupId */
export function applyGroupDefaults(groupId) {
  const s = state.setup;
  rememberGroupSetup();
  // Die Antwort zu Futterresten gilt nur für die Gruppe, für die sie gegeben wurde
  delete s.trough;
  delete s.coTroughs;
  const r = rationOfGroup(groupId);
  const coGroupIds = r ? activeEntities(state.master.feedGroup).filter((g) => g.id !== groupId && rationOfGroup(g.id)?.id === r.id).map((g) => g.id) : [];
  const d = startDefaults({ group: state.master.feedGroup[groupId], ration: r, last: lastFeedingOf(groupId), saved: state.setupByGroup[groupId], coGroupIds });
  Object.assign(s, { groupId, animalCount: d.animalCount, refusalAllowance: d.refusalAllowance, hours: d.hours, scaleMode: d.scaleMode ?? s.scaleMode, coGroups: d.coGroups });
}

/** Aktuelle Starteinstellungen für die gewählte Gruppe merken */
export function rememberGroupSetup() {
  const s = state.setup;
  if (!s.groupId) return;
  state.setupByGroup[s.groupId] = { animalCount: s.animalCount, refusalAllowance: s.refusalAllowance, hours: s.hours, scaleMode: s.scaleMode, coGroups: s.coGroups ?? [] };
}

/** Gültige Fassung der letzten nicht stornierten Fütterung einer Gruppe @param {string} groupId */
export function lastFeedingOf(groupId) {
  return feedingHistory(state.events).find((h) => !h.voided && h.payload.groupId === groupId)?.payload;
}
