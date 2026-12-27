// Startbildschirm: Vorgaben je Gruppe übernehmen und merken (Regeln in startDefaults im Kern).

import { activeEntities, adjustedAllowance, animalCountChanges, coGroupAllowance, currentAnimalCount, feedingHistory, rationCoGroups, startDefaults, thresholdsOf } from '../core/index.js';
import { rationOfGroup, state } from './runtime.js';

/** Letzte Änderung der Tierzahl je Gruppe, neu berechnet nur wenn sich die Ereignisse ändern */
let changesCache = { events: /** @type {any} */ (null), at: /** @type {Record<string, string>} */ ({}) };
/** @param {string} groupId */
function animalCountChangedAt(groupId) {
  if (changesCache.events !== state.events) changesCache = { events: state.events, at: animalCountChanges(state.events) };
  return changesCache.at[groupId];
}

/** Tierzahl einer Gruppe für die nächste Beladung: die zuletzt geänderte (Regel in currentAnimalCount im Kern)
 * @param {string} groupId @param {{animalCount?:number, animalCountAt?:string}} [saved] */
export function animalCountFor(groupId, saved = state.setupByGroup[groupId]) {
  return currentAnimalCount(state.master.feedGroup[groupId], saved, animalCountChangedAt(groupId)) ?? 0;
}

/** Vorgaben aus Gruppe und Ration in die Starteinstellungen übernehmen (Regeln in startDefaults) @param {string} groupId */
export function applyGroupDefaults(groupId) {
  const s = state.setup;
  rememberGroupSetup();
  // Die Antwort zu Futterresten gilt nur für die Gruppe, für die sie gegeben wurde
  delete s.trough;
  delete s.coTroughs;
  const r = rationOfGroup(groupId);
  const coGroupIds = r ? activeEntities(state.master.feedGroup).filter((g) => g.id !== groupId && rationOfGroup(g.id)?.id === r.id).map((g) => g.id) : [];
  // Restfutter-Regelung: Vorschau aus den gespeicherten Resten; beim Start kommen die gerade erfassten dazu
  const adjusted = r?.adjustAllowance ? allowanceFor(groupId, r.refusalAllowance) : undefined;
  const d = startDefaults({ group: state.master.feedGroup[groupId], ration: r, last: lastFeedingOf(groupId), saved: state.setupByGroup[groupId], coGroupIds, adjusted, animalCountChangedAt: animalCountChangedAt(groupId) });
  delete s.refusalOffset;
  delete s.hoursExact;
  Object.assign(s, { groupId, animalCount: d.animalCount, animalCountAt: state.setupByGroup[groupId]?.animalCountAt, refusalAllowance: d.refusalAllowance, hours: d.hours, scaleMode: d.scaleMode ?? s.scaleMode, coGroups: d.coGroups });
}

/**
 * Zuschlag der Restfutter-Regelung für die Gruppe (Regeln in adjustedAllowance im Kern).
 * @param {string} groupId @param {number} target Zuschlag der Ration @param {any[]} [pending] gerade erfasste Angaben zu Resten
 * @param {number} [offset] Änderung von Hand (verschiebt das Ziel)
 */
export function allowanceFor(groupId, target, pending, offset) {
  return allowanceDetails(groupId, target, pending, offset).allowance;
}

/** Wie allowanceFor, mit Ziel (inkl. Verschiebung), Anpassung an/aus und Zahl der Fütterungen dahinter
 * @param {string} groupId @param {number} target @param {any[]} [pending] @param {number} [offset] */
export function allowanceDetails(groupId, target, pending, offset) {
  return adjustedAllowance(state.events, { groupId, target, settings: thresholdsOf(state.master).refusalControl, pending, offset });
}

/**
 * Zuschlag einer mitgefütterten Gruppe (Regeln in coGroupAllowance im Kern): eigenes Ziel aus der Ration, mitgeschleift
 * oder nach Resten angepasst. @param {any} ration @param {string} groupId
 */
export function coGroupAllowanceFor(ration, groupId) {
  const coGroup = ration ? rationCoGroups(ration).find((g) => g.groupId === groupId) : undefined;
  const pending = state.setup.coTroughs?.[groupId];
  return coGroupAllowance(state.events, { groupId, coGroup, saved: state.setupByGroup[groupId], settings: thresholdsOf(state.master).refusalControl, pending: pending ? [pending] : [] });
}

/** Nach einer Fütterung: von Hand gesetzte Zuschläge mitgefütterter Gruppen vergessen; nächstes Mal gilt der gefütterte
 * @param {string[]} groupIds */
export function forgetCoGroupAllowances(groupIds) {
  for (const id of groupIds) {
    const saved = state.setupByGroup[id];
    if (!saved) continue;
    delete saved.refusalAllowance;
    delete saved.refusalOffset;
  }
}

/** Aktuelle Starteinstellungen für die gewählte Gruppe merken */
export function rememberGroupSetup() {
  const s = state.setup;
  if (!s.groupId) return;
  state.setupByGroup[s.groupId] = { animalCount: s.animalCount, animalCountAt: s.animalCountAt, refusalAllowance: s.refusalAllowance, hours: s.hours, scaleMode: s.scaleMode, coGroups: s.coGroups ?? [] };
}

/** Gültige Fassung der letzten nicht stornierten Fütterung einer Gruppe @param {string} groupId */
export function lastFeedingOf(groupId) {
  return feedingHistory(state.events).find((h) => !h.voided && h.payload.groupId === groupId)?.payload;
}

/** Anzeige der Waage für alle Gruppen dieses Geräts @param {'cumulative'|'perStep'} mode */
export function setScaleMode(mode) {
  state.setup.scaleMode = mode;
  for (const s of Object.values(state.setupByGroup)) s.scaleMode = mode;
}
