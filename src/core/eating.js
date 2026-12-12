// Fressstunden (Stand 12.12.2026): wie lange eine Gruppe an einer Fütterung gefressen hat. Das sind die Stunden bis
// zur nächsten Fütterung der Gruppe (Vorlagen nach Bedarf) bzw. die Stunden der Fütterung, gekürzt, wenn bei der
// nächsten Fütterung „Trog leer seit“ angegeben wurde. Stunden ohne Futter zählen nicht als Fresszeit.

import { effectiveFeedings } from './events.js';
import { feedingGroupShares } from './unloading.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/**
 * Alle Angaben zu Futterresten einer Fütterung mit ihrer Gruppe: Hauptgruppe (payload.trough), mitgefütterte
 * Gruppen (payload.coTroughs). Ballen-Vorlagen: je Gruppe (payload.troughs, Stand 12.12.2026); ältere mit einer Angabe
 * für die ganze Vorlage (groupId „*“).
 * @param {any} p payload @returns {any[]}
 */
export function troughEntries(p) {
  if (p.baleFeeding) return p.troughs?.length ? p.troughs : p.trough ? [{ ...p.trough, groupId: '*' }] : [];
  return [...(p.trough ? [{ ...p.trough, groupId: p.groupId }] : []), ...(p.coTroughs ?? [])];
}

/**
 * Dauer der Vorlagen nach Bedarf: je Fütterung und Gruppe die Stunden bis zur nächsten Fütterung dieser Gruppe;
 * null, solange keine nächste da ist.
 * @param {OmrEvent[]} events
 * @returns {Map<string, Map<string, number|null>>}
 */
export function onDemandHours(events) {
  const feedings = effectiveFeedings(events).sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
  const groupsOf = (/** @type {any} */ p) => (p.groups?.length ? p.groups.map((/** @type {any} */ g) => g.groupId) : [p.groupId]);
  /** @type {Map<string, Map<string, number|null>>} */
  const out = new Map();
  for (const [i, f] of feedings.entries()) {
    if (!f.payload.openEnded) continue;
    /** @type {Map<string, number|null>} */
    const per = new Map();
    for (const g of groupsOf(f.payload)) {
      const next = feedings.slice(i + 1).find((x) => groupsOf(x.payload).includes(g));
      per.set(g, next ? (Date.parse(next.occurredAt) - Date.parse(f.occurredAt)) / 3600_000 : null);
    }
    out.set(f.event.id, per);
  }
  return out;
}

/**
 * Fressstunden je Fütterung und Gruppe: Dauer (bei Vorlagen nach Bedarf bis zur nächsten Fütterung der Gruppe, null
 * solange offen), höchstens bis „leer seit“ aus der Reste-Angabe der Folgefütterung dieser Gruppe.
 * @param {OmrEvent[]} events
 * @returns {Map<string, Map<string, number|null>>}
 */
export function eatingHours(events) {
  const feedings = effectiveFeedings(events);
  const onDemand = onDemandHours(events);
  /** „Leer seit“ je Fütterung und Gruppe („*“: ältere Ballen-Angabe für alle Gruppen) @type {Map<string, string>} */
  const empty = new Map();
  for (const f of feedings) {
    for (const t of troughEntries(f.payload)) if (t.emptyAt && t.previousFeedingId) empty.set(`${t.previousFeedingId}|${t.groupId}`, t.emptyAt);
  }
  /** @type {Map<string, Map<string, number|null>>} */
  const out = new Map();
  for (const f of feedings) {
    const od = onDemand.get(f.event.id);
    /** @type {Map<string, number|null>} */
    const per = new Map();
    for (const sh of feedingGroupShares(f.payload)) {
      const g = /** @type {string} */ (sh.groupId);
      const hours = od ? (od.get(g) ?? null) : sh.hours;
      const emptyAt = empty.get(`${f.event.id}|${g}`) ?? empty.get(`${f.event.id}|*`);
      const toEmpty = emptyAt ? (Date.parse(emptyAt) - Date.parse(f.occurredAt)) / 3600_000 : null;
      per.set(g, hours === null || hours === undefined ? null : toEmpty !== null && toEmpty >= 0 ? Math.min(hours, toEmpty) : hours);
    }
    out.set(f.event.id, per);
  }
  return out;
}
