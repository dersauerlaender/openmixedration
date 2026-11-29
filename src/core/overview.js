// Kompakte Übersichten für die Startseite

import { effectiveFeedings } from './events.js';

/**
 * Letzte gültige Fütterung einer Gruppe (als Haupt- oder mitgefütterte Gruppe) und der nächste Termin aus ihrer
 * Dauer. Ohne feste Dauer (Ballen nach Bedarf) kein Termin.
 * @param {import('./events.js').OmrEvent[]} events @param {string} groupId
 */
export function groupFeedingStatus(events, groupId) {
  const hit = effectiveFeedings(events)
    .filter((f) => f.payload.groupId === groupId || (f.payload.groups ?? []).some((/** @type {any} */ g) => g.groupId === groupId))
    .reduce((/** @type {any} */ m, f) => (!m || f.occurredAt > m.occurredAt ? f : m), null);
  if (!hit) return null;
  const hours = hit.payload.openEnded ? null : hit.payload.hours ?? null;
  return {
    feedingId: hit.id, at: hit.occurredAt, hours,
    dueAt: hours ? new Date(Date.parse(hit.occurredAt) + hours * 3600e3).toISOString() : null,
    rationName: hit.payload.rationName,
  };
}
