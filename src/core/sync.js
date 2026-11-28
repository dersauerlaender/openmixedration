// Abgleich mehrerer Geräte. Ereignisse werden einfach zusammengeführt (siehe backup.js, mergeEvents).
// Bei Stammdaten kann es Konflikte geben: Zwei Geräte ändern dasselbe Feld, ohne die Änderung des anderen zu
// kennen. Dann gilt die zuletzt erfasste (projectMasterData), der Konflikt wird aber gemeldet, bis ihn jemand
// bestätigt (Ereignis masterdata.conflictResolved).

import { stableStringify } from './backup.js';
import { projectMasterData } from './masterdata.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/**
 * @typedef {Object} FieldConflict
 * @property {string} key eindeutig je Konflikt (IDs der beteiligten Änderungen)
 * @property {string} entity
 * @property {string} entityId
 * @property {string} field
 * @property {any} from gemeinsamer Ausgangswert
 * @property {any} current Wert, der jetzt gilt
 * @property {{eventId:string, deviceId:string, recordedAt:string, to:any}[]} changes in Erfassungsreihenfolge
 */

/**
 * Offene Konflikte bei Stammdaten. Konflikt = mindestens zwei Änderungen desselben Felds von verschiedenen
 * Geräten mit demselben Ausgangswert (sie kannten sich also nicht) und verschiedenen neuen Werten.
 * @param {OmrEvent[]} events
 * @returns {FieldConflict[]}
 */
export function masterDataConflicts(events) {
  const resolved = new Set(events.filter((e) => e.type === 'masterdata.conflictResolved').flatMap((e) => e.payload.eventIds ?? []));
  /** @type {Map<string, {eventId:string, deviceId:string, recordedAt:string, entity:string, entityId:string, field:string, from:any, to:any}[]>} */
  const groups = new Map();
  const sorted = events.filter((e) => e.type === 'masterdata.changed')
    .sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : 1));
  for (const e of sorted) {
    const { entity, entityId, changes } = e.payload;
    for (const c of changes) {
      const key = `${entity}|${entityId}|${c.field}|${stableStringify(c.from ?? null)}`;
      groups.set(key, [...(groups.get(key) ?? []), { eventId: e.id, deviceId: e.deviceId, recordedAt: e.recordedAt, entity, entityId, field: c.field, from: c.from, to: c.to }]);
    }
  }
  const master = /** @type {any} */ (projectMasterData(events));
  /** @type {FieldConflict[]} */
  const conflicts = [];
  for (const list of groups.values()) {
    const devices = new Set(list.map((c) => c.deviceId));
    const values = new Set(list.map((c) => stableStringify(c.to ?? null)));
    if (devices.size < 2 || values.size < 2) continue;
    if (list.every((c) => resolved.has(c.eventId))) continue;
    const { entity, entityId, field, from } = list[0];
    conflicts.push({
      key: list.map((c) => c.eventId).join('|'), entity, entityId, field, from,
      current: master[entity]?.[entityId]?.[field],
      changes: list.map(({ eventId, deviceId, recordedAt, to }) => ({ eventId, deviceId, recordedAt, to })),
    });
  }
  return conflicts;
}

/**
 * Zusammenfassung neu übernommener Ereignisse für die Meldung nach dem Abgleich.
 * @param {OmrEvent[]} added
 */
export function summarizeImport(added) {
  const byKind = { feeding: 0, stock: 0, masterData: 0, other: 0 };
  /** @type {Record<string, number>} */
  const byDevice = {};
  for (const e of added) {
    const kind = e.type.startsWith('feeding.') ? 'feeding'
      : /^(batch\.|discard\.|inventory\.)/.test(e.type) ? 'stock'
        : e.type.startsWith('masterdata.') ? 'masterData' : 'other';
    byKind[kind] += 1;
    byDevice[e.deviceId] = (byDevice[e.deviceId] ?? 0) + 1;
  }
  return { total: added.length, byKind, byDevice };
}
