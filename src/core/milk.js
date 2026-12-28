// Milch: Tierzahl je Tag aus der Stammdaten-Historie und Milchmenge je Tag und laktierender Gruppe.
// Alles wird aus Ereignissen berechnet (`milk.recorded`, `masterdata.changed`), nichts als Zahl gespeichert.

import { localDate, voidedIds } from './stock.js';
import { feedCosts } from './costs.js';
import { feedingPeriods, fedAllDay } from './eating.js';
import { ecmLookup } from './milkcontents.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/** Quellen der Milchmenge nach Vorrang: Milchwagen (bezahlte Milch), Roboter (geschätzte Ablieferung, nur aus dem Import), andere */
export const MILK_SOURCES = /** @type {const} */ ([
  { key: 'tanker', label: 'Milchwagen' },
  { key: 'robot', label: 'Roboter, geschätzt' },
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
 * Tierzahl je Gruppe im Zeitverlauf aus den Stammdaten-Ereignissen: je Tag zählt die letzte Änderung des Tags. Archiviert zählt eine Gruppe 0 Tiere.
 * @param {OmrEvent[]} events
 * @returns {Map<string, {day:string, key:string, value:number}[]>}
 */
export function animalTimelines(events) {
  const voided = voidedIds(events);
  /** @type {Map<string, {day:string, key:string, count?:number, archived?:boolean}[]>} */
  const changes = new Map();
  for (const e of events) {
    if (e.type !== 'masterdata.changed' || voided.has(e.id) || e.payload.entity !== 'feedGroup') continue;
    const change = (/** @type {string} */ field) => (e.payload.changes ?? []).find((/** @type {any} */ x) => x.field === field);
    const c = change('animalCount'), a = change('archived');
    const counted = !!c && Number.isFinite(c.to);
    if (!counted && !a) continue;
    const day = localDate(Date.parse(e.occurredAt));
    const list = changes.get(e.payload.entityId) ?? [];
    list.push({ day, key: `${day}|${e.recordedAt}|${e.id}`, ...(counted ? { count: c.to } : {}), ...(a ? { archived: !!a.to } : {}) });
    changes.set(e.payload.entityId, list);
  }
  /** @type {Map<string, {day:string, key:string, value:number}[]>} */
  const out = new Map();
  for (const [id, list] of changes) {
    /** @type {number|undefined} */
    let count;
    let archived = false;
    const values = [];
    for (const x of list.sort(byOrder)) {
      count = x.count ?? count;
      archived = x.archived ?? archived;
      if (count !== undefined) values.push({ day: x.day, key: x.key, value: archived ? 0 : count });
    }
    if (values.length) out.set(id, values);
  }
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
 * - Überschneidungen je Tag und Gruppe: Gruppen-Eintrag vor „alle“, dann Milchwagen vor Roboter vor anderer Quelle, dann der zuletzt erfasste.
 * - Tage nach dem letzten Tag mit Eintrag einer Gruppe bekommen bis `today` dessen Menge, markiert `carried` (in der IOFC-Rechnung „vorläufig“).
 *   Eine Gruppe ohne Tiere (leer oder archiviert) bekommt keine fortgeschriebene Milch.
 * - `estimated`: Menge stammt aus der Roboter-Tabelle.
 * @param {OmrEvent[]} events
 * @param {{from:string, to:string, today:string, groups: Record<string, {id:string, lactating?:boolean}>}} options Datumsangaben YYYY-MM-DD
 * @returns {Record<string, Record<string, {kg:number, carried:boolean, estimated?:boolean}>>}
 */
export function milkByDay(events, { from, to, today, groups }) {
  const voided = voidedIds(events);
  const entries = events.filter((e) => e.type === 'milk.recorded' && !voided.has(e.id) && DAY.test(e.payload.from) && DAY.test(e.payload.to) && e.payload.to >= e.payload.from);
  const lactating = Object.values(groups).filter((g) => g.lactating).map((g) => g.id);
  /** @type {Record<string, Record<string, {kg:number, carried:boolean, estimated?:boolean}>>} */
  const out = {};
  if (!entries.length || !lactating.length) return out;
  const timelines = animalTimelines(events);
  const animals = (/** @type {string} */ g, /** @type {string} */ d) => groupAnimalsOn(events, g, d, timelines);
  /** Rang: Gruppen-Eintrag vor „alle“, dann die Quelle (Milchwagen, Roboter, andere), dann zuletzt erfasst */
  const sourceRank = (/** @type {string} */ s) => (s === 'tanker' ? 0 : s === 'robot' ? 1 : 2);
  const rank = (/** @type {OmrEvent} */ e) => `${e.payload.groupId ? 0 : 1}|${sourceRank(e.payload.source)}`;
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
  /** @type {Set<string>} Tag|Gruppe mit Menge aus der Roboter-Tabelle */
  const fromRobot = new Set();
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
      if (!(g in ownKg) && allEntry?.payload.source === 'robot') fromRobot.add(`${d}|${g}`);
      lastDayOf[g] = d;
    }
  }
  for (const d of eachDay(from, to)) {
    for (const g of lactating) {
      const own = raw[d]?.[g];
      if (own !== undefined) { (out[d] ??= {})[g] = { kg: own, carried: false, ...(fromRobot.has(`${d}|${g}`) ? { estimated: true } : {}) }; continue; }
      const l = lastDayOf[g];
      if (l && d > l && d <= today && !(timelines.has(g) && animals(g, d) === 0)) (out[d] ??= {})[g] = { kg: raw[l][g], carried: true };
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

/**
 * @typedef {Object} DayIofc
 * @property {string} date
 * @property {boolean} counted Tag bis heute: nur dann Tiertage und Milch
 * @property {Record<string, {milkKg:number, ecmKg:number, noEcm:boolean, revenueEur:number, feedEur:number, mixEur:number, supplementEur:number, mixDmKg:number, supplementDmKg:number, mixDmByFeed:Record<string, number>, homeGrownEur:number, cowDays:number, hasMilk:boolean, carried:boolean, milkEstimated:boolean, priceProvisional:boolean, noPrice:boolean, complete:boolean}>} groups je laktierender Gruppe;
 *   complete = Tag vorbei und durchgehend gefüttert: nur solche Tage zählen für den IOFC;
 *   feedEur = mixEur (Mischration) + supplementEur (Zufütterung); ecmKg: Milch als ECM, noEcm: Milch ohne Fett- und Eiweißgehalt
 * @property {{revenueEur:number, feedEur:number, consumptionEur:number, lossEur:number}} herd feedEur: alle Gruppen, Verbrauch ohne Futteraufnahme und Verwurf
 */

/**
 * Gruppen eines Tags, die für den IOFC zählen: mit Milch und vollständigem Tag. Für „alle laktierenden“ und die Herde müssen
 * alle Gruppen mit Milch vollständig sein, sonst fehlt ein Teil der Kosten oder Erlöse: dann keine.
 * @param {DayIofc} day @param {string} [groupId] nur diese Gruppe
 */
export function iofcGroupsOfDay(day, groupId) {
  const list = Object.entries(day.groups).filter(([gid, g]) => (!groupId || gid === groupId) && g.hasMilk).map(([, g]) => g);
  return list.every((g) => g.complete) ? list : [];
}

/**
 * Milch, Milcherlös und Futterkosten je Tag und laktierender Gruppe (Grundlage für IOFC und freie Analyse).
 * @param {OmrEvent[]} events
 * @param {{from:string, to:string, feeds:Record<string, any>, storages:Record<string, any>, groups: Record<string, {id:string, lactating?:boolean}>, asOf:string, today:string, stock?:any}} options
 *   stock: Lagerrechnung zu `asOf`, wenn sie schon da ist
 * @returns {{days: DayIofc[], costs: ReturnType<typeof feedCosts>}}
 */
export function iofcByDay(events, { from, to, feeds, storages, groups, asOf, today, stock }) {
  // Fütterungen auf die Zeit verteilt, für die sie reichen (z. B. 48 h auf zwei Tage)
  const costs = feedCosts(events, { from, to, feeds, storages, asOf, spread: true, stock });
  const fedAll = fedAllDay(feedingPeriods(events, asOf));
  const milk = milkByDay(events, { from, to, today, groups });
  const timelines = animalTimelines(events);
  const prices = /** @type {Record<string, ReturnType<typeof milkPriceFor>>} */ ({});
  const priceOf = (/** @type {string} */ month) => (prices[month] ??= milkPriceFor(events, month));
  const lactating = Object.values(groups).filter((g) => g.lactating).map((g) => g.id);
  const ecmOf = Object.fromEntries(lactating.map((g) => [g, ecmLookup(events, g, groups[g], { from, to })]));
  /** @type {DayIofc[]} */
  const days = [];
  for (const d of from <= to ? eachDay(from, to) : []) {
    const counted = d <= today;
    const c = costs.byDay[d];
    /** @type {DayIofc['groups']} */
    const byGroup = {};
    let herdRevenue = 0;
    for (const g of lactating) {
      const sp = c?.split[g];
      const r = { milkKg: 0, ecmKg: 0, noEcm: false, revenueEur: 0, feedEur: c?.byGroup[g] ?? 0, mixEur: sp?.mixEur ?? 0, supplementEur: sp?.supplementEur ?? 0, mixDmKg: sp?.mixDmKg ?? 0, supplementDmKg: sp?.supplementDmKg ?? 0, mixDmByFeed: sp?.mixDmByFeed ?? {}, homeGrownEur: sp?.homeGrownEur ?? 0, cowDays: counted ? groupAnimalsOn(events, g, d, timelines) : 0, hasMilk: false, carried: false, milkEstimated: false, priceProvisional: false, noPrice: false, complete: d < today && fedAll(g, d) };
      const m = milk[d]?.[g];
      if (m) {
        r.milkKg = m.kg; r.hasMilk = m.kg > 0; r.carried = m.carried; r.milkEstimated = !!m.estimated;
        const factor = ecmOf[g](d);
        if (factor === undefined) r.noEcm = true; else r.ecmKg = m.kg * factor;
        const p = priceOf(d.slice(0, 7));
        if (p.ctPerKg === null) r.noPrice = true;
        else { r.revenueEur = (m.kg * p.ctPerKg) / 100; r.priceProvisional = p.provisional; }
      }
      herdRevenue += r.revenueEur;
      byGroup[g] = r;
    }
    days.push({ date: d, counted, groups: byGroup, herd: { revenueEur: herdRevenue, feedEur: (c?.totalEur ?? 0) + (c?.consumptionEur ?? 0) + (c?.lossEur ?? 0), consumptionEur: c?.consumptionEur ?? 0, lossEur: c?.lossEur ?? 0 } });
  }
  return { days, costs };
}

/**
 * @typedef {Object} GroupIofc
 * @property {number} milkKg @property {number|null} ecmKg Milch als ECM; null, wenn für einen Teil Fett und Eiweiß fehlen
 * @property {number} revenueEur Milcherlös (nur Milch mit Preis)
 * @property {number} feedEur Futterkosten der Gruppe (Fütterungen und Zufütterung)
 * @property {number} mixEur davon Mischration (Fütterungen) @property {number} supplementEur davon Zufütterung
 * @property {number} mixDmKg vorgelegte TM Mischration @property {number} supplementDmKg TM Zufütterung
 * @property {Record<string, number>} mixDmByFeed TM Mischration je Futtermittel
 * @property {number} homeGrownEur Kosten selbst erzeugter Futtermittel, in feedEur enthalten
 * @property {number|null} iofcEur Erlös − Futterkosten; null ohne Milch oder ohne Milchpreis
 * @property {number|null} iofcPurchasedEur IOFC Zukauf: Erlös − Kosten der zugekauften Futtermittel (nicht als selbst erzeugt markiert)
 * @property {number} cowDays Tiertage an Tagen mit Milch
 * @property {number|null} perCowDayEur IOFC je Kuh und Tag
 * @property {number} days vollständige Tage mit Milch (bis gestern); nur diese Tage zählen für Milch, Futter und Tiertage
 * @property {number} milkDays wie days
 * @property {number} periodDays Tage im Zeitraum (bis gestern)
 * @property {boolean} carried Milchmenge zum Teil fortgeschrieben (zählt als vorläufig)
 * @property {boolean} milkEstimated Milchmenge zum Teil aus der Roboter-Tabelle geschätzt
 * @property {boolean} priceProvisional Milchpreis zum Teil vorläufig (Preis eines früheren Monats)
 * @property {boolean} provisional vorläufig: Milchmenge fortgeschrieben oder Milchpreis eines früheren Monats
 * @property {boolean} noPrice Milch ohne Preis vorhanden
 */

/**
 * IOFC (Income over Feed Cost = Milcherlös − Futterkosten) je laktierender Gruppe und für die ganze Herde.
 * Herde: Milcherlös aller Gruppen − Futterkosten aller Gruppen einschließlich Jungvieh und Trockensteher, dazu Verbrauch ohne
 * Futteraufnahme und Verwurf. Es zählen nur Tage mit Milch (je Gruppe ihre, für alle laktierenden und die Herde die Tage,
 * an denen eine laktierende Gruppe Milch hat): Futterkosten und Tiertage an Tagen ohne Milch (z. B. vor der ersten
 * Milchmenge) verfälschen sonst den IOFC. Tage ohne Milchpreis zählen auch nicht mit, sobald andere einen haben. Je Kuh und Tag über die Tiertage (Tierzahl am Tag).
 * @param {OmrEvent[]} events
 * @param {{from:string, to:string, feeds:Record<string, any>, storages:Record<string, any>, groups: Record<string, {id:string, lactating?:boolean}>, asOf:string, today:string, stock?:any}} options
 *   from/to/today als Datum in Europe/Berlin, asOf = jetzt (Zeitstempel), stock wie bei `iofcByDay`
 */
export function iofc(events, options) {
  const { days, costs } = iofcByDay(events, options);
  const lactating = Object.values(options.groups).filter((g) => g.lactating).map((g) => g.id);
  /** @type {Record<string, GroupIofc>} */
  const byGroup = {};
  const empty = () => ({ milkKg: 0, ecmKg: /** @type {number|null} */ (0), revenueEur: 0, feedEur: 0, mixEur: 0, supplementEur: 0, mixDmKg: 0, supplementDmKg: 0, mixDmByFeed: /** @type {Record<string, number>} */ ({}), homeGrownEur: 0, iofcEur: /** @type {number|null} */ (null), iofcPurchasedEur: /** @type {number|null} */ (null), cowDays: 0, perCowDayEur: /** @type {number|null} */ (null), days: 0, milkDays: 0, periodDays: 0, carried: false, milkEstimated: false, priceProvisional: false, provisional: false, noPrice: false });
  /** Einen Gruppen-Tag mit Milch hinzuzählen @param {GroupIofc} r @param {DayIofc['groups'][string]} x */
  const add = (r, x) => {
    r.feedEur += x.feedEur; r.mixEur += x.mixEur; r.supplementEur += x.supplementEur; r.mixDmKg += x.mixDmKg; r.supplementDmKg += x.supplementDmKg; r.homeGrownEur += x.homeGrownEur;
    for (const [f, kg] of Object.entries(x.mixDmByFeed)) r.mixDmByFeed[f] = (r.mixDmByFeed[f] ?? 0) + kg;
    r.cowDays += x.cowDays; r.milkKg += x.milkKg; r.revenueEur += x.revenueEur;
    r.ecmKg = r.ecmKg === null || x.noEcm ? null : r.ecmKg + x.ecmKg;
    if (x.carried) r.carried = true;
    if (x.milkEstimated) r.milkEstimated = true;
    if (x.priceProvisional) r.priceProvisional = true;
    if (x.noPrice) r.noPrice = true;
  };
  const finish = (/** @type {GroupIofc} */ r) => {
    r.milkDays = r.days;
    r.provisional = r.carried || r.priceProvisional;
    if (r.revenueEur > 0) {
      r.iofcEur = r.revenueEur - r.feedEur;
      r.iofcPurchasedEur = r.iofcEur + r.homeGrownEur;
      r.perCowDayEur = r.cowDays > 0 ? r.iofcEur / r.cowDays : null;
    }
    return r;
  };
  // Der laufende Tag ist nie vollständig
  const counted = days.filter((d) => d.date < options.today);
  // Ohne Preis stünden an einem Tag nur Kosten. Gibt es gar keinen Preis, bleiben Milch und Futter ohne IOFC sichtbar
  const anyPrice = counted.some((day) => Object.values(day.groups).some((x) => x.hasMilk && x.complete && !x.noPrice));
  for (const g of lactating) {
    const r = empty();
    r.periodDays = counted.length;
    for (const day of counted) {
      const x = day.groups[g];
      if (!x.hasMilk || !x.complete) continue;
      if (x.noPrice && anyPrice) { r.noPrice = true; continue; }
      r.days += 1;
      add(r, x);
    }
    byGroup[g] = finish(r);
  }
  // Alle laktierenden zusammen und Herde: vollständige Tage, an denen eine laktierende Gruppe Milch hat; je Tag nur Gruppen mit Milch
  const lact = empty();
  lact.periodDays = counted.length;
  const herdDay = { feedEur: 0, consumptionEur: 0, lossEur: 0 };
  for (const day of counted) {
    const xs = iofcGroupsOfDay(day);
    if (!xs.length) continue;
    if (anyPrice && xs.some((x) => x.noPrice)) { lact.noPrice = true; continue; }
    lact.days += 1;
    for (const x of xs) add(lact, x);
    herdDay.feedEur += day.herd.feedEur; herdDay.consumptionEur += day.herd.consumptionEur; herdDay.lossEur += day.herd.lossEur;
  }
  finish(lact);
  const all = Object.values(byGroup);
  const herd = {
    milkKg: lact.milkKg, revenueEur: lact.revenueEur, feedEur: herdDay.feedEur, cowDays: lact.cowDays, days: lact.days, consumptionEur: herdDay.consumptionEur, lossEur: herdDay.lossEur,
    iofcEur: lact.revenueEur > 0 ? lact.revenueEur - herdDay.feedEur : null,
  };
  return {
    groups: byGroup, lactating: lactating.length ? lact : null, herd, days,
    provisional: all.some((r) => r.provisional) || costs.provisional,
    carried: all.some((r) => r.carried),
    priceProvisional: all.some((r) => r.priceProvisional),
    provisionalFeed: costs.provisional,
    estimated: Object.keys(costs.estimated).length > 0,
    homeGrownMarked: Object.values(options.feeds).some((f) => f.homeGrown),
    unpriced: Object.keys(costs.unpriced).length > 0,
    noPrice: all.some((r) => r.noPrice),
  };
}

/**
 * @typedef {Object} IofcRow
 * @property {'cows'|'milk'|'mixDm'|'mixDmFeed'|'supplementDm'|'revenue'|'mixCost'|'supplementCost'|'iofc'|'iofcPurchased'|'herdIofc'} key
 * @property {string} [feedId] bei mixDmFeed: TM Mischration dieses Futtermittels (nach Menge absteigend, direkt nach mixDm)
 * @property {number|null} perCow je Kuh und Tag
 * @property {number|null} perDay je Tag für die Gruppe (bzw. alle laktierenden)
 * @property {number|null} per100 je 100 kg Milch
 */

/**
 * Tabelle im Stil „Marge pro Kuh“: je Kuh und Tag (÷ Tiertage), je Tag (÷ Tage im Zeitraum), je 100 kg Milch.
 * Ohne Teiler null. Kühe: je Kuh 1, je Tag Ø Tierzahl. Mit `herd` eine Zeile IOFC Herde (Herden-IOFC ÷ Tiertage, Tage und
 * Milch der laktierenden Gruppen).
 * @param {GroupIofc} g
 * @param {ReturnType<typeof iofc>['herd']} [herd]
 * @param {{ecm?:boolean}} [options] ecm: Milch als ECM und Bezug je 100 kg ECM; nur mit `ecmKg`. Erlös und Kosten bleiben gleich
 * @returns {IofcRow[]}
 */
export function iofcTable(g, herd, { ecm = false } = {}) {
  const milkKg = ecm ? g.ecmKg ?? 0 : g.milkKg;
  const div = (/** @type {number|null} */ x, /** @type {number} */ d, f = 1) => (x === null || !(d > 0) ? null : (x / d) * f);
  const row = (/** @type {IofcRow['key']} */ key, /** @type {number|null} */ x, per100 = true) => /** @type {IofcRow} */ ({ key, perCow: div(x, g.cowDays), perDay: div(x, g.days), per100: per100 ? div(x, milkKg, 100) : null });
  const rows = [
    { key: /** @type {const} */ ('cows'), perCow: g.cowDays > 0 ? 1 : null, perDay: div(g.cowDays, g.days), per100: null },
    row('milk', milkKg, false),
    row('mixDm', g.mixDmKg),
    ...Object.entries(g.mixDmByFeed).filter(([, kg]) => kg > 0).sort(([, a], [, b]) => b - a).map(([feedId, kg]) => ({ ...row('mixDmFeed', kg), feedId })),
    row('supplementDm', g.supplementDmKg),
    row('revenue', g.revenueEur), row('mixCost', g.mixEur), row('supplementCost', g.supplementEur),
    row('iofc', g.iofcEur), row('iofcPurchased', g.iofcPurchasedEur),
  ];
  if (herd) rows.push({ key: 'herdIofc', perCow: div(herd.iofcEur, herd.cowDays), perDay: div(herd.iofcEur, herd.days), per100: div(herd.iofcEur, milkKg, 100) });
  return rows;
}

/**
 * Verlauf IOFC je Kuh und Tag: je Tag Erlös − Futterkosten der Gruppen mit Milch ÷ deren Tiertage. Ohne Milch, ohne Milchpreis,
 * an unvollständigen Tagen und ab heute null. Vorläufig, wenn die Milch fortgeschrieben ist oder der Milchpreis aus einem früheren Monat stammt.
 * @param {DayIofc[]} days aus `iofcByDay` bzw. `iofc().days`
 * @param {string} [groupId] nur diese Gruppe, sonst alle laktierenden zusammen
 * @returns {{date:string, perCowDayEur:number|null, provisional:boolean}[]}
 */
export function iofcSeries(days, groupId) {
  return days.map((day) => {
    const list = iofcGroupsOfDay(day, groupId);
    const cows = list.reduce((s, g) => s + g.cowDays, 0);
    const revenue = list.reduce((s, g) => s + g.revenueEur, 0);
    const ok = cows > 0 && revenue > 0;
    return {
      date: day.date,
      perCowDayEur: ok ? (revenue - list.reduce((s, g) => s + g.feedEur, 0)) / cows : null,
      provisional: ok && list.some((g) => g.carried || g.priceProvisional),
    };
  });
}
