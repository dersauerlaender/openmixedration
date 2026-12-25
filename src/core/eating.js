// Fressstunden (Stand 12.12.2026): wie lange eine Gruppe an einer Fütterung gefressen hat. Das sind die Stunden bis
// zur nächsten Fütterung der Gruppe (Vorlagen nach Bedarf) bzw. die Stunden der Fütterung, gekürzt, wenn bei der
// nächsten Fütterung „Trog leer seit“ angegeben wurde. Stunden ohne Futter zählen nicht als Fresszeit.

import { effectiveFeedings } from './events.js';
import { feedingGroupShares } from './unloading.js';
import { localDate } from './stock.js';
import { berlinDayStart } from './supplements.js';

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

/** Kommt die nächste Fütterung höchstens so viel später als geplant, reicht die vorige bis dahin (verspätet gefüttert) */
export const LATE_FEEDING_HOURS = 12;

/**
 * Wie lange das Futter einer Fütterung je Gruppe reicht, um Futterkosten auf Tage zu verteilen (Stand 23.12.2026):
 * die gespeicherte Dauer („Fütterung für“), bis zu 12 h länger, wenn die nächste Fütterung der Gruppe später kommt.
 * Vorlagen nach Bedarf reichen bis zur nächsten Fütterung der Gruppe; die laufende bis `asOf`, ihr Ende ist offen.
 * @param {OmrEvent[]} events @param {string} asOf
 * @returns {Map<string, Map<string, {fromMs:number, toMs:number, open:boolean}>>} je Fütterung (Ereignis-ID) und Gruppe
 */
export function feedingPeriods(events, asOf) {
  const feedings = effectiveFeedings(events).sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
  const onDemand = onDemandHours(events);
  /** Nächste Fütterung je Gruppe, von hinten nach vorn gefüllt @type {Map<string, number>} */
  const nextOf = new Map();
  /** @type {Map<string, Map<string, {fromMs:number, toMs:number, open:boolean}>>} */
  const out = new Map();
  for (const f of [...feedings].reverse()) {
    const fromMs = Date.parse(f.occurredAt);
    const od = onDemand.get(f.event.id);
    /** @type {Map<string, {fromMs:number, toMs:number, open:boolean}>} */
    const per = new Map();
    const shares = feedingGroupShares(f.payload);
    for (const sh of shares) {
      const g = /** @type {string} */ (sh.groupId);
      const next = nextOf.get(g);
      const hours = od ? od.get(g) ?? null : sh.hours;
      if (hours === null || hours === undefined) { per.set(g, { fromMs, toMs: Math.max(fromMs, Date.parse(asOf)), open: true }); continue; }
      const planned = fromMs + hours * 3600_000;
      const late = next !== undefined && next > planned && next - planned <= LATE_FEEDING_HOURS * 3600_000;
      per.set(g, { fromMs, toMs: late ? next : planned, open: false });
    }
    for (const sh of shares) nextOf.set(/** @type {string} */ (sh.groupId), fromMs);
    out.set(f.event.id, per);
  }
  return out;
}

const HOUR = 3600_000;
/** Höchstens so lange nach dem Füttern beginnt das Fressen, wenn noch altes Futter liegt */
const MAX_WAIT_HOURS = 24;

/**
 * Wann jede Gruppe das Futter einer Fütterung frisst, um Futter und Kosten auf Tage zu verteilen (Stand 25.12.2026). Wie `feedingPeriods`, aber nacheinander:
 * Kommt neues Futter, bevor das alte aufgebraucht ist (36 h auf Vorrat), wird zuerst das alte gefressen. Kommt es schon vor der Hälfte der Zeit, liegt es
 * zusätzlich vor (z. B. Ballen neben der Mischung). Sind bei der nächsten Fütterung Reste angegeben, ist das alte bis dahin gefressen.
 * @param {OmrEvent[]} events @param {string} asOf @param {ReturnType<typeof feedingPeriods>} [periods] wenn schon berechnet
 * @returns {Map<string, Map<string, {fromMs:number, toMs:number}>>} je Fütterung (Ereignis-ID) und Gruppe
 */
export function eatenPeriods(events, asOf, periods = feedingPeriods(events, asOf)) {
  const onDemand = onDemandHours(events);
  /** Fütterungen je Gruppe, älteste zuerst @type {Map<string, {id:string, payload:any, hours:number}[]>} */
  const byGroup = new Map();
  for (const f of effectiveFeedings(events).sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1))) {
    for (const sh of feedingGroupShares(f.payload)) {
      const g = /** @type {string} */ (sh.groupId);
      const list = byGroup.get(g) ?? [];
      list.push({ id: f.event.id, payload: f.payload, hours: onDemand.get(f.event.id)?.get(g) ?? sh.hours ?? 0 });
      byGroup.set(g, list);
    }
  }
  /** @type {Map<string, Map<string, {fromMs:number, toMs:number}>>} */
  const out = new Map([...periods.keys()].map((id) => [id, new Map()]));
  for (const [g, list] of byGroup) {
    let busyUntil = -Infinity;
    /** Ab dann gilt neues Futter als Nachschub, vorher als Zusatz */
    let halfTime = -Infinity;
    list.forEach((f, i) => {
      const p = periods.get(f.id)?.get(g);
      if (!p) return;
      const fromMs = p.fromMs < halfTime ? p.fromMs : Math.min(Math.max(p.fromMs, busyUntil), p.fromMs + MAX_WAIT_HOURS * HOUR);
      let toMs = Math.max(p.toMs, fromMs + f.hours * HOUR);
      const next = list[i + 1];
      const nextMs = next ? periods.get(next.id)?.get(g)?.fromMs : undefined;
      if (nextMs !== undefined && troughEntries(next.payload).some((t) => t.previousFeedingId === f.id && (t.groupId === g || t.groupId === '*'))) toMs = Math.max(fromMs, Math.min(toMs, nextMs));
      out.get(f.id)?.set(g, { fromMs, toMs });
      busyUntil = Math.max(busyUntil, toMs);
      halfTime = p.fromMs + (f.hours * HOUR) / 2;
    });
  }
  return out;
}

/** Folgetag @param {string} date */
const dayAfter = (date) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Zeitraum nach Stunden auf Kalendertage (Europe/Berlin) verteilen; die Anteile ergeben zusammen 1.
 * @param {number} fromMs @param {number} toMs @returns {{date:string, share:number}[]}
 */
export function splitByDay(fromMs, toMs) {
  let date = localDate(fromMs);
  if (!(toMs > fromMs)) return [{ date, share: 1 }];
  const out = [];
  for (let t = fromMs; t < toMs;) {
    const next = dayAfter(date);
    const end = Math.min(toMs, berlinDayStart(next));
    out.push({ date, share: (end - t) / (toMs - fromMs) });
    t = end;
    date = next;
  }
  return out;
}

/**
 * Ist der Tag für die Gruppe von 0 bis 24 Uhr mit Futter abgedeckt? Laufende Vorlagen nach Bedarf zählen nicht.
 * @param {ReturnType<typeof feedingPeriods>} periods @returns {(groupId:string, date:string) => boolean}
 */
export function fedAllDay(periods) {
  /** @type {Map<string, {fromMs:number, toMs:number}[]>} */
  const byGroup = new Map();
  for (const per of periods.values()) for (const [g, x] of per) {
    if (x.open) continue;
    const list = byGroup.get(g);
    if (list) list.push(x); else byGroup.set(g, [x]);
  }
  for (const list of byGroup.values()) list.sort((a, b) => a.fromMs - b.fromMs);
  return (groupId, date) => {
    let t = berlinDayStart(date);
    const end = berlinDayStart(dayAfter(date));
    for (const x of byGroup.get(groupId) ?? []) {
      if (x.fromMs > t + 60_000) break; // Lücke
      t = Math.max(t, x.toMs);
      if (t >= end - 60_000) return true;
    }
    return false;
  };
}
