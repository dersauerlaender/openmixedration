// Kompakte Übersichten für die Startseite

import { effectiveFeedings } from './events.js';
import { feedingIntake, MIN_RATE_HOURS } from './trough.js';
import { eatingHours } from './eating.js';
import { feedingGroupShares } from './unloading.js';
import { dmToFm } from './units.js';

const EPS = 1e-9;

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

/** Aus den letzten so vielen abgeschlossenen Fütterungen einer Gruppe wird ihr Verbrauch für den Trog gemittelt */
export const TROUGH_BASIS_COUNT = 3;

/**
 * @typedef {{groupId:string, feedingId:string, fedAt:string, animals:number, availableDmKg:number, dmFraction:number|null,
 *   dmPerAnimalHour:number|null, basisCount:number, remainingDmKg:number|null, remainingFmKg:number|null, emptyAt:string|null, empty:boolean}} TroughLevel
 */

/**
 * Virtueller Trog je Gruppe (Stand 12.12.2026): Futter im Trog jetzt = Anteil der Gruppe an ihrer letzten Fütterung plus
 * im Trog gelassene und bekommene Reste, minus Rate × Tiere × Stunden seit der Fütterung, nicht unter 0. Rate =
 * gefressene TM je Tier und Stunde aus den letzten bis zu 3 früheren Fütterungen der Gruppe (über Fressstunden, je Gruppe
 * aufgeteilt). Ohne Rate: Stand und Leer-Zeitpunkt null. Sortiert nach dem Leer-Zeitpunkt, ohne ihn am Ende. Wird nicht gespeichert.
 * @param {import('./events.js').OmrEvent[]} events @param {string} nowIso @param {string[]} groupIds
 * @returns {TroughLevel[]}
 */
export function troughLevels(events, nowIso, groupIds) {
  const feedings = effectiveFeedings(events).filter((f) => f.occurredAt <= nowIso)
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0));
  const intake = feedingIntake(events);
  const hours = eatingHours(events);
  /** @type {TroughLevel[]} */
  const out = [];
  for (const g of groupIds) {
    const own = feedings.filter((f) => feedingGroupShares(f.payload).some((sh) => sh.groupId === g));
    const cur = own[own.length - 1];
    if (!cur) continue;
    const sh = /** @type {any} */ (feedingGroupShares(cur.payload).find((x) => x.groupId === g));
    const b = intake[cur.event.id]?.byGroup[g];
    const available = Math.max(0, (b?.fedDmKg ?? 0) + (b?.troughInDmKg ?? 0) + (b?.transferInDmKg ?? 0));
    let eaten = 0;
    let animalHours = 0;
    let basisCount = 0;
    for (const f of own.slice(0, -1).reverse()) {
      if (basisCount >= TROUGH_BASIS_COUNT) break;
      const h = hours.get(f.event.id)?.get(g);
      const n = feedingGroupShares(f.payload).find((x) => x.groupId === g)?.animalCount ?? 0;
      const e = intake[f.event.id]?.byGroup[g]?.intakeDmKg ?? 0;
      if (typeof h !== 'number' || !(h >= MIN_RATE_HOURS) || !(n > 0) || !(e > EPS)) continue;
      eaten += e;
      animalHours += n * h;
      basisCount += 1;
    }
    const animals = sh.animalCount ?? 0;
    const rate = animalHours > EPS ? eaten / animalHours : null;
    const t = cur.payload.totals ?? {};
    const dmFraction = t.actualFmKg > EPS && t.actualDmKg > EPS && t.actualDmKg <= t.actualFmKg ? t.actualDmKg / t.actualFmKg : null;
    const since = Math.max(0, (Date.parse(nowIso) - Date.parse(cur.occurredAt)) / 3600_000);
    const known = rate !== null && animals > 0;
    const remainingDmKg = known ? Math.max(0, available - /** @type {number} */ (rate) * animals * since) : null;
    const emptyAt = known ? new Date(Date.parse(cur.occurredAt) + (available / (/** @type {number} */ (rate) * animals)) * 3600_000).toISOString() : null;
    out.push({
      groupId: g, feedingId: cur.event.id, fedAt: cur.occurredAt, animals, availableDmKg: available, dmFraction, dmPerAnimalHour: known ? rate : null, basisCount,
      remainingDmKg, remainingFmKg: remainingDmKg !== null && dmFraction !== null ? dmToFm(remainingDmKg, dmFraction) : null, emptyAt, empty: remainingDmKg !== null && remainingDmKg <= EPS,
    });
  }
  // Zuerst leer steht oben, ohne Schätzung am Ende
  const order = (/** @type {TroughLevel} */ l) => l.emptyAt ?? '9999';
  return out.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}
