// Abgleich mehrerer Geräte. Ereignisse werden einfach zusammengeführt (siehe backup.js, mergeEvents).
// Bei Stammdaten kann es Konflikte geben: Zwei Geräte ändern dasselbe Feld, ohne die Änderung des anderen zu
// kennen. Dann gilt die zuletzt erfasste (projectMasterData), der Konflikt wird aber gemeldet, bis ihn jemand
// bestätigt (Ereignis masterdata.conflictResolved).

import { stableStringify } from './backup.js';
import { effectiveFeedings } from './events.js';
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
 * Stornierte Änderungen zählen nicht, wie beim Stand der Stammdaten.
 * Eine Änderung, die an den zuletzt erfassten Wert anschließt, ist nacheinander gemacht (z. B. 29 → 28 → 29, dann 27 %).
 * @param {OmrEvent[]} events
 * @returns {FieldConflict[]}
 */
export function masterDataConflicts(events) {
  const resolved = new Set(events.filter((e) => e.type === 'masterdata.conflictResolved').flatMap((e) => e.payload.eventIds ?? []));
  /** @typedef {{eventId:string, deviceId:string, recordedAt:string, entity:string, entityId:string, field:string, from:any, to:any}} Change */
  /** Änderungen vom selben Ausgangswert aus, die sich nicht kannten @type {Change[][]} */
  const groups = [];
  /** Jüngste Gruppe je Feld und Ausgangswert @type {Map<string, Change[]>} */
  const open = new Map();
  /** Zuletzt erfasster Wert je Feld @type {Map<string, string>} */
  const latest = new Map();
  const voided = new Set(events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  const sorted = events.filter((e) => e.type === 'masterdata.changed' && !voided.has(e.id))
    .sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : 1));
  for (const e of sorted) {
    const { entity, entityId, changes } = e.payload;
    for (const c of changes) {
      const field = `${entity}|${entityId}|${c.field}`;
      const from = stableStringify(c.from ?? null);
      const key = `${field}|${from}`;
      // Schließt die Änderung an den zuletzt erfassten Wert an, kannte sie ihn: neue Gruppe
      let list = latest.get(field) === from ? undefined : open.get(key);
      if (!list) { list = []; groups.push(list); open.set(key, list); }
      list.push({ eventId: e.id, deviceId: e.deviceId, recordedAt: e.recordedAt, entity, entityId, field: c.field, from: c.from, to: c.to });
      latest.set(field, stableStringify(c.to ?? null));
    }
  }
  const master = /** @type {any} */ (projectMasterData(events));
  /** @type {FieldConflict[]} */
  const conflicts = [];
  for (const list of groups) {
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

/** Innerhalb dieser Zeit sieht eine zweite Fütterung von einem anderen Gerät nach doppelter Erfassung aus */
const DUPLICATE_MS = 2 * 3600_000;
/** Ältere Fütterungen fragt die App nicht mehr nach */
const DUPLICATE_DAYS = 14;

/**
 * Vielleicht doppelt erfasst: zwei Fütterungen derselben Hauptgruppe von verschiedenen Geräten innerhalb von 2 Stunden, beide mit dem
 * Mischwagen oder beide nach Bedarf. Sicher erkennen lässt sich das nicht, deshalb nur ein Hinweis. Stornierte und als richtig bestätigte
 * (Ereignis duplicate.confirmed) zählen nicht. Neueste zuerst.
 * @param {OmrEvent[]} events @param {string} now
 * @returns {{groupId:string, feedings:{id:string, deviceId:string, occurredAt:string, payload:any}[]}[]}
 */
export function duplicateFeedings(events, now) {
  const pair = (/** @type {string[]} */ ids) => [...ids].sort().join('|');
  const confirmed = new Set(events.filter((e) => e.type === 'duplicate.confirmed').map((e) => pair(e.payload.feedingIds ?? [])));
  const since = new Date(Date.parse(now) - DUPLICATE_DAYS * 86_400_000).toISOString();
  const recent = effectiveFeedings(events).filter((f) => f.occurredAt >= since)
    .map((f) => ({ id: f.id, deviceId: f.original.deviceId, occurredAt: f.occurredAt, payload: f.payload }));
  /** @type {ReturnType<typeof duplicateFeedings>} */
  const out = [];
  recent.forEach((b, i) => {
    for (const a of recent.slice(0, i)) {
      if (a.payload.groupId !== b.payload.groupId || a.deviceId === b.deviceId || !!a.payload.openEnded !== !!b.payload.openEnded) continue;
      if (Date.parse(b.occurredAt) - Date.parse(a.occurredAt) > DUPLICATE_MS || confirmed.has(pair([a.id, b.id]))) continue;
      out.push({ groupId: b.payload.groupId, feedings: [a, b] });
    }
  });
  return out.reverse();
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
