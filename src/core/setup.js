// Startwerte einer neuen Beladung auf dem Startbildschirm.

/**
 * Vorgaben für die gewählte Gruppe. Tierzahl, Restfutter, Waagenmodus und mitgefütterte Gruppen: zuerst die auf dem
 * Startbildschirm gemerkten Werte, sonst die der letzten Fütterung, sonst Gruppe und Ration. Die Stunden kommen immer
 * aus dem Standardabstand der Ration (sonst 24 h), damit ein kurzer oder langer Tag nicht in den nächsten übergeht.
 * @param {{
 *   group?: {animalCount:number},
 *   ration?: {refusalAllowance:number, defaultIntervalHours?:number},
 *   last?: any,
 *   saved?: {animalCount?:number, refusalAllowance?:number, scaleMode?:'cumulative'|'perStep', coGroups?:string[]},
 *   coGroupIds: string[],
 * }} input last: Inhalt der letzten gültigen Fütterung der Gruppe; coGroupIds: Gruppen, die heute mitgefüttert werden können
 */
export function startDefaults({ group, ration, last, saved, coGroupIds }) {
  const lastCo = (last?.groups ?? []).filter((/** @type {any} */ g) => g.groupId !== last.groupId && !g.reserve).map((/** @type {any} */ g) => g.groupId);
  const wanted = saved?.coGroups ?? lastCo;
  return {
    animalCount: saved?.animalCount ?? last?.animalCount ?? group?.animalCount ?? 0,
    refusalAllowance: saved?.refusalAllowance ?? last?.refusalAllowance ?? ration?.refusalAllowance ?? 0,
    scaleMode: saved?.scaleMode ?? last?.scaleMode,
    hours: ration?.defaultIntervalHours ?? 24,
    coGroups: wanted.filter((id) => coGroupIds.includes(id)),
  };
}
