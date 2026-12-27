// Gefressenes Futter je Tag und die daraus geschätzte Milch, zum Vergleich mit der gemolkenen. Grundlage sind dieselben Buchungen wie beim IOFC
// (tatsächlich geladen, je Charge, auf die Fresszeit verteilt), abzüglich der erfassten Futterreste. Berechnet, nie gespeichert.

import { eatenPeriods, fedAllDay, feedingPeriods, splitByDay } from './eating.js';
import { withEffectiveGroups } from './bales.js';
import { effectiveFeedings } from './events.js';
import { animalTimelines, groupAnimalsOn } from './milk.js';
import { ecmLookup, meanContents, milkContentsLookup } from './milkcontents.js';
import { PASTURE_ID } from './nutrients.js';
import { cowOf, meanHerd, milkedPerCowByDay, perMilkedCow, rationNutrition } from './rationnutrients.js';
import { localDate, voidedIds } from './stock.js';
import { rationSupplements, supplementDmPerAnimal, supplementUse } from './supplements.js';
import { feedingIntake } from './trough.js';
import { fmToDm } from './units.js';
import { feedingGroupShares } from './unloading.js';
import { shiftDate } from './weatherdays.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {import('./rationnutrients.js').Effective} Effective */
/**
 * @typedef {{feedId:string, batchId:string|null, dmKg:number}} EatenPart
 * @typedef {Object} IntakeDay
 * @property {string} date
 * @property {EatenPart[]} parts gefressene TM der Gruppe je Futtermittel und Charge, mit Zufütterung
 * @property {number} pastureDmKg geschätzte Weideaufnahme der Gruppe
 * @property {number} animals Tierzahl der Gruppe an dem Tag
 * @property {boolean} supplementEstimated Zufütterung nach der Ration geschätzt, nicht gemessen
 * @property {boolean} complete Tag vorbei, durchgehend gefüttert und die Reste aller beteiligten Fütterungen stehen fest (die Gruppe hat danach wieder etwas bekommen)
 */

/**
 * Gefressenes Futter einer Gruppe je Tag. Futterreste zählen anteilig auf alle Futtermittel der Fütterung.
 * @param {OmrEvent[]} events @param {string} groupId
 * @param {{from:string, to:string, feeds:Record<string, any>, stock:ReturnType<typeof import('./stock.js').computeStock>, asOf:string, today:string}} options stock: Lagerrechnung zu `asOf`
 * @returns {Record<string, IntakeDay>}
 */
export function intakeByDay(events, groupId, { from, to, feeds, stock, asOf, today }) {
  if (from > to) return {};
  const periods = feedingPeriods(events, asOf);
  const fedAll = fedAllDay(periods);
  const eatenIn = eatenPeriods(events, asOf, periods);
  const intake = feedingIntake(events);
  /** Anteil der Gruppe an jeder Fütterung @type {Map<string, number>} */
  const shareOf = new Map();
  let lastFeeding = '';
  for (const f of withEffectiveGroups(effectiveFeedings(events), events)) {
    const share = feedingGroupShares(f.payload).find((g) => g.groupId === groupId)?.share;
    if (share === undefined) continue;
    shareOf.set(f.event.id, share);
    const day = localDate(Date.parse(f.occurredAt));
    if (day > lastFeeding) lastFeeding = day;
  }
  const timelines = animalTimelines(events);
  /** @type {Record<string, IntakeDay>} */
  const out = {};
  for (let d = from; d <= to; d = shiftDate(d, 1)) out[d] = { date: d, parts: [], pastureDmKg: 0, animals: groupAnimalsOn(events, groupId, d, timelines), supplementEstimated: false, complete: d < today && d < lastFeeding && fedAll(groupId, d) };
  const add = (/** @type {string} */ date, /** @type {string} */ feedId, /** @type {string|null} */ batchId, /** @type {number} */ dmKg) => {
    const day = out[date];
    if (!day || !(dmKg > 0)) return;
    const have = day.parts.find((p) => p.feedId === feedId && p.batchId === batchId);
    if (have) have.dmKg += dmKg; else day.parts.push({ feedId, batchId, dmKg });
  };
  const dmOf = (/** @type {{feedId:string, fmKg:number, dmKg?:number}} */ c) => {
    const ts = feeds[c.feedId]?.dmFraction;
    return c.dmKg ?? (Number.isFinite(ts) && ts > 0 && ts <= 1 ? fmToDm(c.fmKg, ts) : 0);
  };
  for (const c of stock.costLog) {
    if (c.kind === 'supplement') { if (c.groupId === groupId) add(localDate(Date.parse(c.at)), c.feedId, c.batchId, dmOf(c)); continue; }
    const share = c.kind === 'feeding' ? shareOf.get(c.sourceId) : undefined;
    if (!share) continue;
    const x = intake[c.sourceId]?.byGroup[groupId];
    const eaten = x && x.fedDmKg > 0 ? x.intakeDmKg / x.fedDmKg : 1;
    const p = eatenIn.get(c.sourceId)?.get(groupId);
    for (const s of p ? splitByDay(p.fromMs, p.toMs) : [{ date: localDate(Date.parse(c.at)), share: 1 }]) add(s.date, c.feedId, c.batchId, dmOf(c) * share * eaten * s.share);
  }
  const use = supplementUse(events, { asOf });
  for (const c of use.supplements) {
    const date = localDate(Date.parse(c.start));
    if (c.groupId !== groupId || !out[date]) continue;
    if (c.source === 'estimate') out[date].supplementEstimated = true;
    // Zufütterung ohne Lagerführung steht nicht in den Buchungen
    if (feeds[c.feedId]?.stockTracked === false) add(date, c.feedId, null, c.dmKg);
  }
  for (const c of use.pasture) { const day = out[localDate(Date.parse(c.start))]; if (day && c.groupId === groupId) day.pastureDmKg += c.dmKg; }
  return out;
}

/** Sieht der Tag nach einer vollen Futteraufnahme aus, die sich auf die Tiere verteilen lässt? @param {IntakeDay} x */
const usable = (x) => x.complete && x.animals > 0 && x.parts.length > 0;

/**
 * Gefressene TM je Tier und Tag im Mittel der letzten vollständigen Tage (höchstens 7, nicht älter als 14 Tage), mit Zufütterung und Weide.
 * @param {OmrEvent[]} events @param {string} groupId @param {Omit<Parameters<typeof intakeByDay>[2], 'from'|'to'>} options
 * @returns {{dmKg:number, days:number}|undefined}
 */
export function recentIntakePerAnimal(events, groupId, options) {
  const intake = intakeByDay(events, groupId, { ...options, from: shiftDate(options.today, -14), to: shiftDate(options.today, -1) });
  const list = Object.keys(intake).sort().reverse().map((d) => intake[d]).filter(usable).slice(0, 7);
  if (!list.length) return undefined;
  return { dmKg: list.reduce((s, x) => s + (x.parts.reduce((k, p) => k + p.dmKg, 0) + x.pastureDmKg) / x.animals, 0) / list.length, days: list.length };
}

/** Zufütterung eines Futtermittels für eine Gruppe laut Ration in kg TM je Tier und Tag @param {any} ration @param {string} groupId @param {string} feedId @param {Record<string, any>} feeds */
function plannedDm(ration, groupId, feedId, feeds) {
  let dm = 0;
  for (const s of rationSupplements(ration)) if (s.groupId === groupId && s.feedId === feedId) { try { dm += supplementDmPerAnimal(s, feeds); } catch { return NaN; } }
  return dm;
}

/**
 * @typedef {{feedId:string, fmKg:number, plannedFmKg:number, days:number}} MeasuredSupplement kg FM je Tier und Tag, gemessen und laut Ration
 */

/**
 * Tatsächlich gefressene Zufütterung (Roboter, Ist-Verbrauch) je Tier und Tag: Mittel der letzten bis zu 7 Tage mit Ist-Wert, höchstens 14 Tage alt. Der Roboter teilt nach Milch zu,
 * die Menge in der Ration bleibt dabei stehen. Es zählen nur Tage nach der letzten Änderung der Menge in der Ration: Eine neue Planung wird nicht von alten Messwerten überstimmt.
 * @param {OmrEvent[]} events @param {any} ration jetzt gültige Ration @param {string} groupId
 * @param {{today:string, asOf:string, feeds:Record<string, any>}} options
 * @returns {MeasuredSupplement[]}
 */
export function measuredSupplements(events, ration, groupId, { today, asOf, feeds }) {
  const feedIds = new Set(rationSupplements(ration).filter((s) => s.groupId === groupId && feeds[s.feedId]?.dmFraction).map((s) => s.feedId));
  if (!feedIds.size) return [];
  const voided = voidedIds(events);
  const history = events.filter((e) => e.type === 'masterdata.changed' && e.payload.entity === 'ration' && e.payload.entityId === ration.id && !voided.has(e.id))
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0));
  const timelines = animalTimelines(events);
  const actual = supplementUse(events, { asOf }).supplements.filter((c) => c.source === 'actual' && c.groupId === groupId);
  const from = shiftDate(today, -14);
  /** @type {MeasuredSupplement[]} */
  const out = [];
  for (const feedId of feedIds) {
    let before = 0;
    let changedOn = '';
    for (const e of history) for (const c of e.payload.changes) {
      if (c.field !== 'supplements') continue;
      const dm = plannedDm({ supplements: c.to }, groupId, feedId, feeds);
      if (Math.abs(dm - before) > 1e-6) changedOn = localDate(Date.parse(e.occurredAt));
      before = dm;
    }
    /** @type {Record<string, number>} */
    const byDay = {};
    for (const c of actual) {
      const date = localDate(Date.parse(c.start));
      const animals = groupAnimalsOn(events, groupId, date, timelines);
      if (c.feedId === feedId && date >= from && date < today && date > changedOn && date >= (ration.validFrom ?? '') && animals > 0) byDay[date] = (byDay[date] ?? 0) + c.fmKg / animals;
    }
    const days = Object.keys(byDay).sort().slice(-7);
    const planned = plannedDm(ration, groupId, feedId, feeds);
    if (days.length && planned > 0) out.push({ feedId, fmKg: days.reduce((s, d) => s + byDay[d], 0) / days.length, plannedFmKg: planned / feeds[feedId].dmFraction, days: days.length });
  }
  return out;
}

/**
 * Rationsübersicht mit der gemessenen statt der geplanten Zufütterung. Weicht der Entwurf bei einem Futtermittel von der gültigen Ration ab, gilt die Eingabe.
 * @template {{supplements:{feedId?:string, dmKg:number, fmKg?:number, eur?:number|null}[], supplementDmKg?:number, supplementEur?:number}} T
 * @param {T} overview des Entwurfs @param {any} draft @param {any} active jetzt gültige Ration @param {MeasuredSupplement[]} measured @param {Record<string, any>} feeds
 * @returns {{overview:T, used:MeasuredSupplement[]}}
 */
export function withMeasuredSupplements(overview, draft, active, measured, feeds) {
  const of = (/** @type {any} */ r, /** @type {string} */ feedId) => plannedDm(r, draft.groupId, feedId, feeds);
  const used = measured.filter((m) => of(draft, m.feedId) > 0 && Math.abs(of(draft, m.feedId) - of(active, m.feedId)) < 1e-6);
  if (!used.length) return { overview, used };
  const factor = new Map(used.map((m) => [m.feedId, m.fmKg / m.plannedFmKg]));
  const supplements = overview.supplements.map((s) => { const f = factor.get(s.feedId ?? '') ?? 1; return { ...s, dmKg: s.dmKg * f, ...(typeof s.fmKg === 'number' ? { fmKg: s.fmKg * f } : {}), ...(typeof s.eur === 'number' ? { eur: s.eur * f } : {}) }; });
  const sum = (/** @type {'dmKg'|'eur'} */ k) => supplements.reduce((t, s) => t + (s[k] ?? 0), 0);
  return { overview: { ...overview, supplements, ...('supplementDmKg' in overview ? { supplementDmKg: sum('dmKg'), supplementEur: sum('eur') } : {}) }, used };
}

/**
 * @typedef {Object} IntakeMilk
 * @property {{date:string, dmKg?:number, kg?:number, milked?:number, ecm?:number, cows?:number}[]} days (ecm: kg ECM je kg Milch, fehlt ohne Fett und Eiweiß; cows: gemolkene Kühe) gefressene TM je Tier der Gruppe, je Kuh geschätzte Milch (nur vollständige Tage), gemolkene Milch
 * @property {NonNullable<ReturnType<typeof rationNutrition>>|null} nutrition Mittel der gezählten Tage je Kuh; null ohne vollständigen Tag
 * @property {import('./rationnutrients.js').Herd} [herd] Tiere der Gruppe und gemolkene Kühe im Mittel; die geschätzte Milch gilt dann je gemolkener Kuh
 * @property {number} [milked] gemolkene Milch je Kuh, Mittel derselben Tage
 * @property {number} [milkedEcm] dieselbe Milch als ECM
 * @property {boolean} delivered `milked` ist die Ablieferung ohne separierte Milch
 * @property {number} countedDays vollständige Tage mit Milch, ohne solche alle vollständigen Tage
 * @property {number} periodDays vergangene Tage im Zeitraum
 * @property {import('./rationnutrients.js').Cow} cow Gewicht, Fett und Eiweiß im Mittel der gezählten Tage
 * @property {boolean} supplementEstimated @property {number} pastureDmKg je Kuh und Tag
 */

/**
 * Milch, die das gefressene Futter hergibt, je Tag und im Mittel, daneben die gemolkene. Verglichen werden dieselben Tage. Fett und Eiweiß gelten je Tag
 * laut Milch-Eintrag, ohne Eintrag in der Nähe die Werte der Gruppe.
 * @param {OmrEvent[]} events @param {string} groupId laktierende Gruppe
 * @param {Parameters<typeof intakeByDay>[2] & {groups:Record<string, any>, nutrientsOf:(feedId:string, batchId?:string) => Effective|undefined,
 *   pastureOn?:(date:string) => {id:string, nutrients:Effective|undefined}|undefined}} options pastureOn: Nährstoffe der Weide an einem Tag
 * @returns {IntakeMilk}
 */
export function milkFromIntake(events, groupId, options) {
  const { from, today, groups, feeds, nutrientsOf, pastureOn } = options;
  // Der laufende Tag ist nie vollständig
  const yesterday = shiftDate(today, -1);
  const to = options.to < yesterday ? options.to : yesterday;
  const intake = intakeByDay(events, groupId, { ...options, to });
  const { byDay: milkedOn, delivered, herdOn } = milkedPerCowByDay(events, groupId, { from, to, today, groups });
  /** @type {Map<string, Effective|undefined>} */
  const cache = new Map();
  /** Gefressenes je Kuh und Tag im Mittel mehrerer Tage @param {IntakeDay[]} list */
  const partsOf = (list) => {
    /** @type {Map<string, import('./rationnutrients.js').NutritionPart>} */
    const parts = new Map();
    const put = (/** @type {string} */ key, /** @type {string} */ name, /** @type {number} */ dmKg, /** @type {() => Effective|undefined} */ of) => {
      const have = parts.get(key);
      if (have) { have.dmKg += dmKg; return; }
      if (!cache.has(key)) cache.set(key, of());
      parts.set(key, { key, name, dmKg, nutrients: cache.get(key) });
    };
    for (const d of list) {
      for (const p of d.parts) put(`${p.feedId}|${p.batchId ?? ''}`, feeds[p.feedId]?.name ?? 'Unbekanntes Futter', p.dmKg / d.animals / list.length, () => nutrientsOf(p.feedId, p.batchId ?? undefined));
      if (d.pastureDmKg > 0) { const w = pastureOn?.(d.date); put(`${PASTURE_ID}|${w?.id ?? ''}`, 'Weide', d.pastureDmKg / d.animals / list.length, () => w?.nutrients); }
    }
    return [...parts.values()];
  };
  const ecmOn = ecmLookup(events, groupId, groups[groupId], { from, to });
  const contentsOn = milkContentsLookup(events, groupId, { from, to });
  /** Tag ohne Robotereintrag: Verhältnis im Mittel der übrigen Tage */
  const usual = meanHerd(Object.keys(intake).map((d) => herdOn[d]));
  const days = Object.entries(intake).map(([date, x]) => {
    const n = usable(x) ? rationNutrition(partsOf([x]), { cow: cowOf(groups[groupId], contentsOn(date)), lactating: true }) : null;
    return { date, ...(n ? { dmKg: n.dmKg } : {}), ...(n?.milk ? { kg: perMilkedCow(n.milk, herdOn[date] ?? usual).kg } : {}), ...(milkedOn[date] !== undefined ? { milked: milkedOn[date] } : {}),
      ...(ecmOn(date) === undefined ? {} : { ecm: ecmOn(date) }), cows: (herdOn[date] ?? usual)?.cows ?? x.animals };
  });
  const full = Object.keys(intake).filter((d) => usable(intake[d]));
  const both = full.filter((d) => milkedOn[d] !== undefined);
  const counted = both.length ? both : full;
  const list = counted.map((d) => intake[d]);
  const cows = counted.map((d) => cowOf(groups[groupId], contentsOn(d)));
  const cow = cowOf(groups[groupId], cows.some((c) => c.recorded) ? meanContents(cows) : undefined);
  const nutrition = rationNutrition(partsOf(list), { cow, lactating: true });
  const herd = meanHerd(counted.map((d) => herdOn[d])) ?? usual;
  if (nutrition?.milk) nutrition.milk = perMilkedCow(nutrition.milk, herd);
  if (nutrition) {
    // Mehrere Chargen eines Futtermittels ohne Werte nur einmal nennen
    /** @type {Map<string, {key:string, name:string, dmKg:number}>} */
    const unknown = new Map();
    for (const u of nutrition.unknown) { const key = u.key.split('|')[0]; const have = unknown.get(key); if (have) have.dmKg += u.dmKg; else unknown.set(key, { ...u, key }); }
    nutrition.unknown = [...unknown.values()];
    /** @type {Map<string, import('./rationnutrients.js').Uncorrected>} */
    const uncorrected = new Map();
    for (const u of nutrition.uncorrected) {
      const key = u.key.split('|')[0], have = uncorrected.get(key);
      uncorrected.set(key, have ? { ...have, dmKg: have.dmKg + u.dmKg, values: [...new Set([...have.values, ...u.values])], missing: [...new Set([...have.missing, ...u.missing])] } : { ...u, key });
    }
    nutrition.uncorrected = [...uncorrected.values()];
  }
  // Mittel der Tageswerte: An Tagen mit viel Milch zählt deren Fettgehalt mehr
  const milkedEcm = both.length && both.every((d) => ecmOn(d) !== undefined) ? both.reduce((s, d) => s + milkedOn[d] * /** @type {number} */ (ecmOn(d)), 0) / both.length : undefined;
  return {
    days, nutrition, cow, ...(milkedEcm === undefined ? {} : { milkedEcm }), delivered, ...(herd ? { herd } : {}), countedDays: counted.length, periodDays: Object.keys(intake).length,
    ...(both.length ? { milked: both.reduce((s, d) => s + milkedOn[d], 0) / both.length } : {}),
    supplementEstimated: list.some((d) => d.supplementEstimated), pastureDmKg: list.length ? list.reduce((s, d) => s + d.pastureDmKg / d.animals, 0) / list.length : 0,
  };
}
