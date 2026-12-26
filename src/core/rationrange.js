// Reichweite mit geänderter Ration: wie lange der Bestand reicht, wenn die Mengen ab sofort gelten.

import { activeEntities, activeRation, rationGroupIds } from './masterdata.js';
import { applyPasture } from './pasture.js';
import { plannedDailyUse } from './ranges.js';
import { localDate } from './stock.js';
import { berlinDayStart, plannedSupplementUse } from './supplements.js';
import { groupFeedingFactor } from './unloading.js';

/** @typedef {{feedId:string, fmKg:number, plannedFmKg:number}[]} Measured gemessene statt geplanter Zufütterung der Hauptgruppe */
/** @typedef {{perDayDmKg:number, daysLeft:number|null, emptyOn:string|null, missingFmKg:number}} Reach daysLeft null = wird nicht mehr verbraucht; missingFmKg: fehlt bis zum Vorratsziel */

const DAY_MS = 86_400_000;

/** Weicht der wirkliche Verbrauch höchstens so weit vom Plan ab, gilt er als Verbrauch nach Plan */
const NEAR_PLAN = 0.2;

/**
 * Geplanter Verbrauch einer Gruppe in kg TM je Tag und Futtermittel, Mischlager auf ihre Futtermittel verteilt
 * @param {any} ration gilt schon für den Tag @param {any} group @param {Record<string, any>} feeds @param {Measured} measured @returns {Record<string, number>}
 */
function groupUse(ration, group, feeds, measured) {
  const main = ration.groupId === group.id;
  let factor = 1;
  try { factor = groupFeedingFactor(ration, feeds, group.id); } catch { /* ohne Menge: wie die Hauptgruppe */ }
  /** @type {Record<string, number>} */
  const out = {};
  const add = (/** @type {string} */ id, /** @type {number} */ dmKg) => { out[id] = (out[id] ?? 0) + dmKg; };
  for (const [id, fmKg] of Object.entries(plannedDailyUse(ration, feeds, group.animalCount * factor, main ? ration.refusalAllowance : 0))) {
    const mix = feeds[id]?.components;
    if (mix?.length) for (const c of mix) add(c.feedId, fmKg * c.share * c.dmFraction);
    else add(id, fmKg * (feeds[id]?.dmFraction ?? 0));
  }
  for (const [id, fmKg] of Object.entries(plannedSupplementUse(ration, feeds, group.id, group.animalCount))) {
    const m = main ? measured.find((x) => x.feedId === id) : undefined;
    add(id, fmKg * (feeds[id]?.dmFraction ?? 0) * (m ? m.fmKg / m.plannedFmKg : 1));
  }
  return out;
}

/**
 * @typedef {{ranges:any[], stock:any, master:import('./masterdata.js').MasterData, feeds:Record<string, any>, today:string, asOf:string, active:{ration:any, measured:Measured}|null}} RangeBase
 *   ranges: aus `combineRanges`; active: heute gültige Ration der Hauptgruppe
 */

/** Vorratsziel: Der Bestand soll bis zum Beginn dieses Tages reichen. Bei austauschbaren Futtermitteln gilt das späteste, vergangene zählen nicht. @param {string[]} feedIds @param {Record<string, any>} feeds @param {string} today */
export function stockGoal(feedIds, feeds, today) {
  return feedIds.map((id) => feeds[id]?.lastUntil).filter((d) => typeof d === 'string' && d > today).sort().at(-1);
}

/** Bestand (kg TM), der bis zum Ziel übrig bleibt (positiv) oder fehlt (negativ) @param {number} remainingDmKg @param {number} perDayDmKg @param {string} until @param {string} asOf */
const restAt = (remainingDmKg, perDayDmKg, until, asOf) => remainingDmKg - perDayDmKg * ((berlinDayStart(until) - Date.parse(asOf)) / DAY_MS);

/** So wenig darf rechnerisch fehlen, ohne dass das Ziel als verfehlt gilt (Rundung der Mengen) */
const REST_TOLERANCE = 0.005;

/** @param {any} r Zeile der Reichweitenübersicht @param {Record<string, any>} feeds */
function currentUse(r, feeds) {
  const ts = feeds[(r.members?.[0] ?? r).feedId]?.dmFraction ?? 0;
  // Künftige Ration: heute wird davon noch nichts verbraucht. Im Übergang zählt die Menge danach.
  const base = r.startsOn ? 0 : r.transition ? r.transition.afterPerDayFmKg * ts : r.perDayDmKg > 0 ? r.perDayDmKg : r.perDayFmKg * ts;
  return { base, ts, remainingDmKg: r.remainingDmKg > 0 ? r.remainingDmKg : r.remainingFmKg * ts };
}

/**
 * Reicht der Bestand beim jetzigen Verbrauch bis zum Vorratsziel? @param {any} r Zeile aus `combineRanges` @param {Record<string, any>} feeds @param {string} today @param {string} asOf
 * @returns {{until:string, restFmKg:number, ok:boolean}|null} ohne Ziel null; restFmKg negativ = fehlt
 */
export function goalState(r, feeds, today, asOf) {
  const until = stockGoal((r.members ?? [r]).map((/** @type {any} */ m) => m.feedId), feeds, today);
  if (!until) return null;
  const { base, ts, remainingDmKg } = currentUse(r, feeds);
  const perDay = r.startsOn ? (r.perDayDmKg > 0 ? r.perDayDmKg : r.perDayFmKg * ts) : base;
  const from = r.startsOn && berlinDayStart(r.startsOn) > Date.parse(asOf) ? new Date(berlinDayStart(r.startsOn)).toISOString() : asOf;
  const rest = until <= (r.startsOn ?? '') ? remainingDmKg : restAt(remainingDmKg, perDay, until, from);
  return { until, restFmKg: ts > 0 ? rest / ts : rest, ok: rest >= -REST_TOLERANCE * remainingDmKg && remainingDmKg > 0 };
}

/**
 * Verbrauch je Futtermittel mit anderen Rationen. Ausgangspunkt ist der jetzige Verbrauch; geändert wird nur der Teil, den die heute gültige Ration verbraucht.
 * Gruppen, die eine der Rationen nicht mitfüttert, fressen wie heute.
 * @param {RangeBase} input @param {{ration:any, measured:Measured}[]} rations
 * @returns {{feedId:string, name:string, noStock:boolean, feedIds:string[], ts:number, remainingDmKg:number, other:number, factor:number, uses:number[]}[]}
 *   Verbrauch je Tag in kg TM = other + factor × uses[i]
 */
function useModel({ ranges, stock, master, feeds, today, active }, rations) {
  const groups = activeEntities(master.feedGroup);
  /** Heutiger Verbrauch nach Plan je Gruppe, am Ende eines laufenden Übergangs @type {Map<string, Record<string, number>>} */
  const current = new Map(groups.map((g) => {
    const r = activeRation(master.ration, g.id, today);
    return [g.id, r ? groupUse(applyPasture(r, feeds), g, feeds, active && r.id === active.ration.id ? active.measured : []) : {}];
  }));
  const ids = new Set(rations.flatMap((x) => rationGroupIds(x.ration)));
  const touched = groups.filter((g) => ids.has(g.id));
  const sum = (/** @type {Record<string, number>[]} */ uses) => (/** @type {string[]} */ feedIds) => uses.reduce((s, u) => s + feedIds.reduce((t, f) => t + (u[f] ?? 0), 0), 0);
  const uses = rations.map((x) => {
    const r = applyPasture(x.ration, feeds);
    return touched.map((g) => (rationGroupIds(r).includes(g.id) ? groupUse(r, g, feeds, x.measured) : current.get(g.id) ?? {}));
  });
  const plannedAll = sum([...current.values()]);
  const plannedHere = sum(touched.map((g) => current.get(g.id) ?? {}));
  const known = new Set(ranges.flatMap((r) => (r.members ?? [r]).map((/** @type {any} */ m) => m.feedId)));
  const others = [...new Set(uses.flat().flatMap((u) => Object.keys(u)))].filter((id) => !known.has(id) && feeds[id]?.stockTracked !== false)
    // Noch in keiner heutigen Ration: ohne Eintrag im Lager ist der Bestand unbekannt
    .map((feedId) => ({ feedId, noStock: !stock.feeds[feedId], remainingFmKg: stock.feeds[feedId]?.remainingFmKg ?? 0, remainingDmKg: stock.feeds[feedId]?.remainingDmKg ?? 0, perDayFmKg: 0, perDayDmKg: 0 }));
  return [...ranges, ...others].map((/** @type {any} */ r) => {
    const feedIds = (r.members ?? [r]).map((/** @type {any} */ m) => m.feedId);
    const { base, ts, remainingDmKg } = currentUse(r, feeds);
    const planned = plannedHere(feedIds), all = plannedAll(feedIds);
    // Verbrauch dieser Gruppen: Läuft es ungefähr nach Plan, anteilig, sonst höchstens der Plan; der Rest bleibt, wie er ist
    const own = all > 0 && Math.abs(base - all) <= NEAR_PLAN * all ? (base * planned) / all : Math.min(base, planned);
    return { feedId: r.feedId, name: r.name ?? feeds[r.feedId]?.name ?? '', noStock: !!r.noStock, feedIds, ts, remainingDmKg, other: base - own, factor: planned > 0 ? own / planned : 1, uses: uses.map((u) => sum(u)(feedIds)) };
  });
}

/**
 * Reichweite der Futtermittel, deren Verbrauch sich zwischen zwei Rationen einer Gruppe unterscheidet, dazu alle mit Vorratsziel, die in einer davon stehen.
 * @param {RangeBase & {now:{ration:any, measured:Measured}, before:{ration:any, measured:Measured}}} input
 * @returns {{feedId:string, name:string, remainingDmKg:number, before:Reach, now:Reach, until?:string}[]} kürzeste neue Reichweite zuerst
 */
export function rangeChanges(input) {
  const { feeds, today, asOf, now, before } = input;
  return useModel(input, [now, before]).filter((r) => !r.noStock).flatMap((r) => {
    const until = stockGoal(r.feedIds, feeds, today);
    /** @param {number} use @returns {Reach} */
    const reach = (use) => {
      const perDayDmKg = r.other + r.factor * use;
      const daysLeft = perDayDmKg > 1e-6 ? r.remainingDmKg / perDayDmKg : null;
      const rest = until ? restAt(r.remainingDmKg, perDayDmKg, until, asOf) : 0;
      return { perDayDmKg, daysLeft, emptyOn: daysLeft === null || daysLeft > 36_500 ? null : localDate(Date.parse(asOf) + daysLeft * DAY_MS), missingFmKg: rest < -REST_TOLERANCE * r.remainingDmKg && r.ts > 0 ? -rest / r.ts : 0 };
    };
    const [a, b] = r.uses.map(reach);
    if (Math.abs(a.perDayDmKg - b.perDayDmKg) <= 0.005 * Math.max(a.perDayDmKg, b.perDayDmKg) && !(until && r.uses.some((u) => u > 0))) return [];
    return [{ feedId: r.feedId, name: r.name, remainingDmKg: r.remainingDmKg, before: b, now: a, ...(until ? { until } : {}) }];
  }).sort((x, y) => (x.now.daysLeft ?? Infinity) - (y.now.daysLeft ?? Infinity) || x.name.localeCompare(y.name));
}

/**
 * Höchstmengen aus den Vorratszielen: Auf welchen Anteil der Menge in dieser Ration muss ein Futter sinken, damit der Bestand reicht?
 * @param {RangeBase} input @param {{ration:any, measured:Measured}} now
 * @returns {{name:string, feedIds:string[], maxShare:number}[]} maxShare über 1 = so viel mehr ist möglich
 */
export function stockCaps(input, now) {
  return useModel(input, [now]).flatMap((r) => {
    const until = stockGoal(r.feedIds, input.feeds, input.today);
    if (!until || !(r.uses[0] > 0) || !(r.factor > 0)) return [];
    const perDay = r.remainingDmKg / ((berlinDayStart(until) - Date.parse(input.asOf)) / DAY_MS);
    return [{ name: r.name, feedIds: r.feedIds, maxShare: Math.max(0, perDay - r.other) / (r.factor * r.uses[0]) }];
  });
}
