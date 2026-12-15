// Milch: Tierzahl je Tag aus der Stammdaten-Historie und Milchmenge je Tag und laktierender Gruppe.
// Alles wird aus Ereignissen berechnet (`milk.recorded`, `masterdata.changed`), nichts als Zahl gespeichert.

import { localDate, voidedIds } from './stock.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/** Quellen der Milchmenge, Milchwagen (bezahlte Milch) ist die bevorzugte */
export const MILK_SOURCES = /** @type {const} */ ([
  { key: 'tanker', label: 'Milchwagen' },
  { key: 'other', label: 'andere Quelle' },
]);

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** @param {string} date @param {number} n */
const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** @param {string} from @param {string} to */
const eachDay = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };

/** @param {any} a @param {any} b */
const byOrder = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * Tierzahl je Gruppe im Zeitverlauf aus den Stammdaten-Ereignissen: je Tag zählt die letzte Änderung des Tags.
 * @param {OmrEvent[]} events
 * @returns {Map<string, {day:string, key:string, value:number}[]>}
 */
export function animalTimelines(events) {
  const voided = voidedIds(events);
  /** @type {Map<string, {day:string, key:string, value:number}[]>} */
  const out = new Map();
  for (const e of events) {
    if (e.type !== 'masterdata.changed' || voided.has(e.id) || e.payload.entity !== 'feedGroup') continue;
    const c = (e.payload.changes ?? []).find((/** @type {any} */ x) => x.field === 'animalCount');
    if (!c || !Number.isFinite(c.to)) continue;
    const day = localDate(Date.parse(e.occurredAt));
    const list = out.get(e.payload.entityId) ?? [];
    list.push({ day, key: `${day}|${e.recordedAt}|${e.id}`, value: c.to });
    out.set(e.payload.entityId, list);
  }
  for (const list of out.values()) list.sort(byOrder);
  return out;
}

/**
 * Tierzahl einer Gruppe an einem Tag (Europe/Berlin): die letzte Änderung bis einschließlich dieses Tags.
 * Liegt der Tag vor der ersten bekannten Zahl, gilt die erste. Ohne Daten 0.
 * @param {OmrEvent[]} events @param {string} groupId @param {string} date YYYY-MM-DD
 * @param {ReturnType<typeof animalTimelines>} [timelines] schon berechnet, spart Arbeit bei vielen Tagen
 */
export function groupAnimalsOn(events, groupId, date, timelines = animalTimelines(events)) {
  const list = timelines.get(groupId);
  if (!list?.length) return 0;
  let value = list[0].value;
  for (const x of list) { if (x.day <= date) value = x.value; else break; }
  return value;
}

/**
 * Prüft einen Milch-Eintrag vor dem Speichern. Leere Liste = in Ordnung.
 * @param {{from?:string, to?:string, groupId?:string, totalKg?:number, perCowKg?:number, source?:string}} milk
 * @param {{groups: Record<string, {id:string, lactating?:boolean, archived?:boolean}>, today: string}} context
 * @returns {string[]}
 */
export function validateMilk(milk, { groups, today }) {
  const problems = [];
  if (!DAY.test(milk.from ?? '') || !DAY.test(milk.to ?? '')) problems.push('Bitte Anfang und Ende des Zeitraums eingeben.');
  else {
    if (/** @type {string} */ (milk.to) < /** @type {string} */ (milk.from)) problems.push('Das Ende darf nicht vor dem Anfang liegen.');
    if (/** @type {string} */ (milk.to) > today) problems.push('Der Zeitraum darf nicht in der Zukunft liegen.');
  }
  if (milk.groupId !== undefined && !groups[milk.groupId]?.lactating) problems.push('Bitte eine laktierende Gruppe wählen.');
  const total = milk.totalKg !== undefined, perCow = milk.perCowKg !== undefined;
  if (total === perCow) problems.push('Bitte die Menge entweder gesamt oder je Kuh und Tag angeben.');
  else if (!(Number.isFinite(total ? milk.totalKg : milk.perCowKg) && /** @type {number} */ (total ? milk.totalKg : milk.perCowKg) > 0)) problems.push('Die Milchmenge muss größer als 0 sein.');
  if (!MILK_SOURCES.some((s) => s.key === milk.source)) problems.push('Bitte die Quelle wählen.');
  return problems;
}

/**
 * Milchmenge je Tag und laktierender Gruppe.
 * - Mehrtägige Gesamtmengen werden gleichmäßig auf die Tage verteilt, „je Kuh“ × Tierzahl am Tag.
 * - „Alle laktierenden“ als Gesamtmenge enthält die Einzelgruppen-Einträge des Tags: deren Mengen werden abgezogen, der Rest
 *   wird nach Tierzahl auf die übrigen Gruppen verteilt (nie unter 0). „Je Kuh“ gilt für jede Gruppe ohne eigenen Eintrag.
 * - Überschneidungen je Tag und Gruppe: Gruppen-Eintrag vor „alle“, dann Milchwagen vor anderer Quelle, dann der zuletzt erfasste.
 * - Tage nach dem letzten Tag mit Eintrag einer Gruppe bekommen bis `today` dessen Menge, markiert `carried`.
 * @param {OmrEvent[]} events
 * @param {{from:string, to:string, today:string, groups: Record<string, {id:string, lactating?:boolean}>}} options Datumsangaben YYYY-MM-DD
 * @returns {Record<string, Record<string, {kg:number, carried:boolean}>>}
 */
export function milkByDay(events, { from, to, today, groups }) {
  const voided = voidedIds(events);
  const entries = events.filter((e) => e.type === 'milk.recorded' && !voided.has(e.id) && DAY.test(e.payload.from) && DAY.test(e.payload.to) && e.payload.to >= e.payload.from);
  const lactating = Object.values(groups).filter((g) => g.lactating).map((g) => g.id);
  /** @type {Record<string, Record<string, {kg:number, carried:boolean}>>} */
  const out = {};
  if (!entries.length || !lactating.length) return out;
  const timelines = animalTimelines(events);
  const animals = (/** @type {string} */ g, /** @type {string} */ d) => groupAnimalsOn(events, g, d, timelines);
  /** Rang: Gruppen-Eintrag vor „alle“, Milchwagen vor anderer Quelle, dann zuletzt erfasst */
  const rank = (/** @type {OmrEvent} */ e) => `${e.payload.groupId ? 0 : 1}|${e.payload.source === 'tanker' ? 0 : 1}`;
  const best = (/** @type {OmrEvent[]} */ list) => list.reduce((a, b) => {
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra < rb ? a : b;
    return `${a.recordedAt}|${a.id}` > `${b.recordedAt}|${b.id}` ? a : b;
  });
  const dayCount = (/** @type {OmrEvent} */ e) => eachDay(e.payload.from, e.payload.to).length;

  const first = entries.reduce((m, e) => (e.payload.from < m ? e.payload.from : m), entries[0].payload.from);
  const last = [from, to, today].reduce((m, d) => (d > m ? d : m), to);
  /** @type {Record<string, string>} letzter Tag mit Eintrag je Gruppe */
  const lastDayOf = {};
  /** @type {Record<string, Record<string, number>>} */
  const raw = {};
  for (const d of eachDay(first < from ? first : from, last)) {
    const covering = entries.filter((e) => e.payload.from <= d && d <= e.payload.to);
    if (!covering.length) continue;
    const own = Object.fromEntries(lactating.map((g) => [g, covering.filter((e) => e.payload.groupId === g)]));
    const open = lactating.filter((g) => !own[g].length);
    const all = covering.filter((e) => !e.payload.groupId);
    /** @type {Record<string, number>} */
    const ownKg = {};
    for (const g of lactating) {
      if (!own[g].length) continue;
      const e = best(own[g]);
      ownKg[g] = e.payload.perCowKg !== undefined ? e.payload.perCowKg * animals(g, d) : e.payload.totalKg / dayCount(e);
    }
    // „Alle laktierenden“ als Gesamtmenge: die Mengen der Einzelgruppen sind darin enthalten, der Rest geht an die übrigen
    const allEntry = all.length ? best(all) : null;
    const rest = allEntry && allEntry.payload.totalKg !== undefined
      ? Math.max(0, allEntry.payload.totalKg / dayCount(allEntry) - Object.values(ownKg).reduce((s, x) => s + x, 0))
      : 0;
    const openAnimals = open.reduce((s, x) => s + animals(x, d), 0);
    for (const g of lactating) {
      let kg = null;
      if (g in ownKg) kg = ownKg[g];
      else if (allEntry && open.includes(g)) {
        if (allEntry.payload.perCowKg !== undefined) kg = allEntry.payload.perCowKg * animals(g, d);
        else kg = openAnimals > 0 ? rest * animals(g, d) / openAnimals : rest / open.length;
      }
      if (kg === null) continue;
      (raw[d] ??= {})[g] = kg;
      lastDayOf[g] = d;
    }
  }
  for (const d of eachDay(from, to)) {
    for (const g of lactating) {
      const own = raw[d]?.[g];
      if (own !== undefined) { (out[d] ??= {})[g] = { kg: own, carried: false }; continue; }
      const l = lastDayOf[g];
      if (l && d > l && d <= today) (out[d] ??= {})[g] = { kg: raw[l][g], carried: true };
    }
  }
  return out;
}

/**
 * Nicht stornierte Milch-Einträge, zuletzt erfasste zuerst.
 * @param {OmrEvent[]} events
 * @returns {OmrEvent[]}
 */
export function milkEntries(events) {
  const voided = voidedIds(events);
  return events.filter((e) => e.type === 'milk.recorded' && !voided.has(e.id)).sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : a.recordedAt > b.recordedAt ? -1 : a.id < b.id ? 1 : -1));
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Prüft einen Milchpreis vor dem Speichern. Leere Liste = in Ordnung.
 * @param {{month?:string, ctPerKg?:number}} price
 * @param {{today:string}} context today als YYYY-MM-DD
 * @returns {string[]}
 */
export function validateMilkPrice(price, { today }) {
  const problems = [];
  if (!MONTH.test(price.month ?? '')) problems.push('Bitte einen Monat wählen.');
  else if (/** @type {string} */ (price.month) > today.slice(0, 7)) problems.push('Der Monat darf nicht in der Zukunft liegen.');
  if (!(Number.isFinite(price.ctPerKg) && /** @type {number} */ (price.ctPerKg) > 0)) problems.push('Der Milchpreis muss größer als 0 sein.');
  return problems;
}

/**
 * Milchpreise je Monat: je Monat gilt der zuletzt erfasste Eintrag (er ersetzt frühere), neueste Monate zuerst.
 * @param {OmrEvent[]} events
 * @returns {{month:string, ctPerKg:number, eventId:string}[]}
 */
export function milkPrices(events) {
  const voided = voidedIds(events);
  /** @type {Map<string, OmrEvent>} */
  const latest = new Map();
  for (const e of events) {
    if (e.type !== 'milk.priceSet' || voided.has(e.id) || !MONTH.test(e.payload.month) || !(e.payload.ctPerKg > 0)) continue;
    const old = latest.get(e.payload.month);
    if (!old || `${e.recordedAt}|${e.id}` > `${old.recordedAt}|${old.id}`) latest.set(e.payload.month, e);
  }
  return [...latest.values()].map((e) => ({ month: e.payload.month, ctPerKg: e.payload.ctPerKg, eventId: e.id })).sort((a, b) => (a.month < b.month ? 1 : -1));
}

/**
 * Milchpreis eines Monats in ct/kg (Gesamtpreis mit allen Zuschlägen). Ohne Preis für den Monat gilt der des letzten
 * früheren Monats mit Preis, markiert `provisional`; ohne jeden früheren Preis `null`.
 * @param {OmrEvent[]} events @param {string} month YYYY-MM
 * @returns {{ctPerKg:number|null, provisional:boolean, fromMonth:string|null}}
 */
export function milkPriceFor(events, month) {
  const known = milkPrices(events).find((p) => p.month <= month);
  if (!known) return { ctPerKg: null, provisional: false, fromMonth: null };
  return { ctPerKg: known.ctPerKg, provisional: known.month !== month, fromMonth: known.month };
}
