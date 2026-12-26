// Reichweite mit geänderter Ration: wie lange der Bestand reicht, wenn die Mengen ab sofort gelten.

import { activeEntities, activeRation, rationGroupIds } from './masterdata.js';
import { applyPasture } from './pasture.js';
import { plannedDailyUse } from './ranges.js';
import { localDate } from './stock.js';
import { plannedSupplementUse } from './supplements.js';
import { groupFeedingFactor } from './unloading.js';

/** @typedef {{feedId:string, fmKg:number, plannedFmKg:number}[]} Measured gemessene statt geplanter Zufütterung der Hauptgruppe */
/** @typedef {{perDayDmKg:number, daysLeft:number|null, emptyOn:string|null}} Reach daysLeft null = wird nicht mehr verbraucht */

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
 * Reichweite der Futtermittel, deren Verbrauch sich zwischen zwei Rationen einer Gruppe unterscheidet. Ausgangspunkt ist der jetzige Verbrauch; geändert wird
 * nur der Teil, den die heute gültige Ration verbraucht. Gruppen, die eine der Rationen nicht mitfüttert, fressen wie heute.
 * @param {{ranges:any[], stock:any, master:import('./masterdata.js').MasterData, feeds:Record<string, any>, today:string, asOf:string,
 *   now:{ration:any, measured:Measured}, before:{ration:any, measured:Measured}, active:{ration:any, measured:Measured}|null}} input
 *   ranges: aus `combineRanges`; active: heute gültige Ration der Hauptgruppe
 * @returns {{feedId:string, name:string, remainingDmKg:number, before:Reach, now:Reach}[]} kürzeste neue Reichweite zuerst
 */
export function rangeChanges({ ranges, stock, master, feeds, today, asOf, now, before, active }) {
  const groups = activeEntities(master.feedGroup);
  /** Heutiger Verbrauch nach Plan je Gruppe, am Ende eines laufenden Übergangs @type {Map<string, Record<string, number>>} */
  const current = new Map(groups.map((g) => {
    const r = activeRation(master.ration, g.id, today);
    return [g.id, r ? groupUse(applyPasture(r, feeds), g, feeds, active && r.id === active.ration.id ? active.measured : []) : {}];
  }));
  const ids = new Set([now.ration, before.ration].flatMap((r) => rationGroupIds(r)));
  const touched = groups.filter((g) => ids.has(g.id));
  const sum = (/** @type {Record<string, number>[]} */ uses) => (/** @type {string[]} */ feedIds) => uses.reduce((s, u) => s + feedIds.reduce((t, f) => t + (u[f] ?? 0), 0), 0);
  const usedBy = (/** @type {{ration:any, measured:Measured}} */ x) => {
    const r = applyPasture(x.ration, feeds);
    return sum(touched.map((g) => (rationGroupIds(r).includes(g.id) ? groupUse(r, g, feeds, x.measured) : current.get(g.id) ?? {})));
  };
  const plannedAll = sum([...current.values()]);
  const plannedHere = sum(touched.map((g) => current.get(g.id) ?? {}));
  const withNow = usedBy(now), withBefore = usedBy(before);
  const known = new Set(ranges.flatMap((r) => (r.members ?? [r]).map((/** @type {any} */ m) => m.feedId)));
  const others = [...new Set(touched.flatMap((g) => [now.ration, before.ration].filter((r) => rationGroupIds(r).includes(g.id)).flatMap((r) => Object.keys(groupUse(applyPasture(r, feeds), g, feeds, [])))))]
    .filter((id) => !known.has(id) && feeds[id]?.stockTracked !== false)
    .map((feedId) => ({ feedId, remainingFmKg: stock.feeds[feedId]?.remainingFmKg ?? 0, remainingDmKg: stock.feeds[feedId]?.remainingDmKg ?? 0, perDayFmKg: 0, perDayDmKg: 0 }));
  const asOfMs = Date.parse(asOf);
  return [...ranges, ...others].flatMap((/** @type {any} */ r) => {
    const feedIds = (r.members ?? [r]).map((/** @type {any} */ m) => m.feedId);
    const ts = feeds[feedIds[0]]?.dmFraction ?? 0;
    const remainingDmKg = r.remainingDmKg > 0 ? r.remainingDmKg : r.remainingFmKg * ts;
    // Künftige Ration: heute wird davon noch nichts verbraucht. Im Übergang zählt die Menge danach.
    const base = r.startsOn ? 0 : r.transition ? r.transition.afterPerDayFmKg * ts : r.perDayDmKg > 0 ? r.perDayDmKg : r.perDayFmKg * ts;
    const planned = plannedHere(feedIds), all = plannedAll(feedIds);
    // Verbrauch dieser Gruppen: Läuft es ungefähr nach Plan, anteilig, sonst höchstens der Plan; der Rest bleibt, wie er ist
    const own = all > 0 && Math.abs(base - all) <= NEAR_PLAN * all ? (base * planned) / all : Math.min(base, planned);
    /** @param {number} use @returns {Reach} */
    const reach = (use) => {
      const perDayDmKg = base - own + (planned > 0 ? (own * use) / planned : use);
      const daysLeft = perDayDmKg > 1e-6 ? remainingDmKg / perDayDmKg : null;
      return { perDayDmKg, daysLeft, emptyOn: daysLeft === null || daysLeft > 36_500 ? null : localDate(asOfMs + daysLeft * 86_400_000) };
    };
    const a = reach(withNow(feedIds)), b = reach(withBefore(feedIds));
    if (Math.abs(a.perDayDmKg - b.perDayDmKg) <= 0.005 * Math.max(a.perDayDmKg, b.perDayDmKg)) return [];
    return [{ feedId: r.feedId, name: r.name ?? feeds[r.feedId]?.name ?? '', remainingDmKg, before: b, now: a }];
  }).sort((x, y) => (x.now.daysLeft ?? Infinity) - (y.now.daysLeft ?? Infinity) || x.name.localeCompare(y.name));
}
