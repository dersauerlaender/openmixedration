// Startwerte einer neuen Beladung auf dem Startbildschirm.

import { voidedIds } from './stock.js';

/**
 * Zeitpunkt der letzten Änderung der Tierzahl je Gruppe, aus den Stammdaten-Ereignissen (auch von anderen Geräten).
 * @param {import('./events.js').OmrEvent[]} events @returns {Record<string, string>} ISO-Zeit je Gruppe
 */
export function animalCountChanges(events) {
  const voided = voidedIds(events);
  /** @type {Record<string, string>} */
  const out = {};
  for (const e of events) {
    if (e.type !== 'masterdata.changed' || voided.has(e.id) || e.payload.entity !== 'feedGroup') continue;
    if (!(e.payload.changes ?? []).some((/** @type {any} */ c) => c.field === 'animalCount')) continue;
    if (!(out[e.payload.entityId] > e.occurredAt)) out[e.payload.entityId] = e.occurredAt;
  }
  return out;
}

/**
 * Tierzahl für die nächste Beladung: Es gilt die zuletzt geänderte Zahl. Eine auf dem Startbildschirm eingestellte Zahl
 * zählt nur, wenn die Tierzahl der Gruppe danach nicht geändert wurde (ohne Zeitpunkt gilt sie als älter).
 * @param {{animalCount:number}|undefined} group
 * @param {{animalCount?:number, animalCountAt?:string}|undefined} saved Startbildschirm; animalCountAt = Zeitpunkt der Eingabe
 * @param {string} [changedAt] letzte Änderung in den Stammdaten
 * @returns {number|undefined}
 */
export function currentAnimalCount(group, saved, changedAt) {
  if (!group) return saved?.animalCount;
  const newer = saved?.animalCountAt !== undefined && (changedAt === undefined || saved.animalCountAt > changedAt);
  return newer ? saved?.animalCount ?? group.animalCount : group.animalCount;
}

/**
 * Vorgaben für die gewählte Gruppe. Tierzahl: die zuletzt geänderte (currentAnimalCount). Restfutter, Waagenmodus und mitgefütterte Gruppen: zuerst die auf dem
 * Startbildschirm gemerkten Werte, sonst die der letzten Fütterung, sonst Gruppe und Ration. Die Stunden kommen immer
 * aus dem Standardabstand der Ration (sonst 24 h), damit ein kurzer oder langer Tag nicht in den nächsten übergeht.
 * @param {{
 *   group?: {animalCount:number},
 *   ration?: {refusalAllowance:number, adjustAllowance?:boolean, defaultIntervalHours?:number},
 *   last?: any,
 *   saved?: {animalCount?:number, animalCountAt?:string, refusalAllowance?:number, scaleMode?:'cumulative'|'perStep', coGroups?:string[]},
 *   coGroupIds: string[],
 *   adjusted?: number,
 *   animalCountChangedAt?: string,
 * }} input last: Inhalt der letzten gültigen Fütterung der Gruppe; coGroupIds: Gruppen, die heute mitgefüttert werden können;
 *   adjusted: Zuschlag der Restfutter-Regelung – gilt statt gemerktem und letztem Wert, wenn die Ration ihn nach Resten anpasst;
 *   animalCountChangedAt: letzte Änderung der Tierzahl in den Stammdaten
 */
export function startDefaults({ group, ration, last, saved, coGroupIds, adjusted, animalCountChangedAt }) {
  const lastCo = (last?.groups ?? []).filter((/** @type {any} */ g) => g.groupId !== last.groupId && !g.reserve).map((/** @type {any} */ g) => g.groupId);
  const wanted = saved?.coGroups ?? lastCo;
  return {
    animalCount: currentAnimalCount(group, saved, animalCountChangedAt) ?? last?.animalCount ?? 0,
    // Ohne Ration noch keiner: Sonst bliebe 0 % gemerkt und ginge später dem Zuschlag der ersten Ration vor
    refusalAllowance: !ration ? undefined : ration.adjustAllowance && adjusted !== undefined ? adjusted
      : saved?.refusalAllowance ?? last?.refusalAllowance ?? ration.refusalAllowance ?? 0,
    scaleMode: saved?.scaleMode ?? last?.scaleMode,
    hours: ration?.defaultIntervalHours ?? 24,
    coGroups: wanted.filter((id) => coGroupIds.includes(id)),
  };
}
