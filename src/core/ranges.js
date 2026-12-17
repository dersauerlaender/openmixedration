// Reichweite je Futtermittel: für alle Futtermittel aus aktiven und künftigen Rationen, über alle Lagerorte.
// Grundlage ist der tatsächliche Verbrauch der letzten Tage; ohne Verbrauch (z. B. künftige Ration) der Plan
// aus der Ration (Tierzahl × Menge je Tier × Restfutter-Zuschlag, für 24 Stunden).

import { activeRation, activeEntities } from './masterdata.js';
import { feedingTargets } from './ration.js';
import { groupFeedingFactor } from './unloading.js';
import { localDate } from './stock.js';
import { plannedSupplementUse, rationSupplements, berlinDayStart } from './supplements.js';
import { balesByFeed } from './bales.js';

const DAY_MS = 86_400_000;

/**
 * Geplanter Tagesverbrauch in kg FM je Futtermittel aus einer Ration. Kategorie-Positionen mit nur einem
 * aktiven Futtermittel zählen dazu, sonst ist die Aufteilung frei und unbekannt.
 * @param {import('./types.js').Ration} ration
 * @param {Record<string, any>} feeds
 * @param {number} animalCount
 * @param {number} [refusalAllowance] Standard: der Zuschlag der Ration
 */
export function plannedDailyUse(ration, feeds, animalCount, refusalAllowance = ration.refusalAllowance) {
  /** @type {Record<string, number>} */
  const out = {};
  let t;
  try {
    t = feedingTargets(ration, feeds, { animalCount, refusalAllowance, hours: 24 });
  } catch {
    return out;
  }
  for (const it of t.items) {
    const item = ration.items.find((i) => i.id === it.itemId);
    const feedId = item?.kind === 'feed' ? item.feedId : item?.kind === 'category' && item.feeds.length === 1 ? item.feeds[0].feedId : undefined;
    // Restbeladung kommt aus einer anderen Mischung, nicht aus dem Lager
    if (feedId && !feedId.startsWith('@rest:')) out[feedId] = (out[feedId] ?? 0) + it.fmKg;
  }
  return out;
}

/** Alle Futtermittel einer Ration (auch aus Kategorie-Positionen) @param {import('./types.js').Ration} r */
const feedsOfRation = (r) => r.items.flatMap((i) => (i.kind === 'feed' ? [i.feedId] : i.kind === 'category' ? i.feeds.map((f) => f.feedId) : [])).filter((id) => !id.startsWith('@rest:'));

/**
 * Dazu Futtermittel ohne Ration, die in den letzten 7 Tagen verbraucht wurden (z. B. Ballen nach Bedarf). Für Ballen
 * zusätzlich die übrige Anzahl und der Verbrauch in Ballen je Tag (über das mittlere Ballengewicht).
 * @param {{stock: ReturnType<typeof import('./stock.js').computeStock>, master: import('./masterdata.js').MasterData, today: string, asOf: string,
 *   feeds?: Record<string, any>, bales?: ReturnType<typeof import('./bales.js').baleBatchStats>}} input feeds: Futtermittel einschließlich Mischsilos (storageMixFeeds), Standard master.feed
 * @returns {{feedId:string, remainingFmKg:number, remainingDmKg:number, perDayFmKg:number, perDayDmKg:number, useDays?:number, basis:'actual'|'plan'|'none',
 *   daysLeft:number|null, emptyOn:string|null, startsOn?:string, rationNames:string[], bales?: {remainingCount:number, perDay:number, daysPerBale:number|null},
 *   consumption?: {basis:'levels'|'estimate', restPerDayFmKg:number, fedPerDayFmKg:number, from:string|null, to:string|null, lastActual:{restPerDayFmKg:number, from:string, to:string}|null, open:any}}[]}
 */
export function feedRanges({ stock, master, today, asOf, feeds = master.feed, bales }) {
  // Mischsilo-Positionen auf die Futtermittel im Silo verteilen
  /** @param {Record<string, number>} plan */
  const expand = (plan) => {
    /** @type {Record<string, number>} */
    const out = {};
    for (const [f, kg] of Object.entries(plan)) {
      const mix = feeds[f]?.components;
      if (mix?.length) for (const c of mix) out[c.feedId] = (out[c.feedId] ?? 0) + kg * c.share;
      else out[f] = (out[f] ?? 0) + kg;
    }
    return out;
  };
  /** @param {import('./types.js').Ration} r */
  const realFeeds = (r) => feedsOfRation(r).flatMap((f) => feeds[f]?.components?.map((c) => c.feedId) ?? [f]);
  // Geplanter Verbrauch: aus aktiven Rationen; für Futtermittel, die nur in künftigen Rationen stehen, aus der
  // am frühesten beginnenden (ab deren Start).
  /** @type {Record<string, number>} */ const activePlan = {};
  /** @type {Record<string, {startsOn:string, planned:number}>} */ const futurePlan = {};
  /** @type {Record<string, Set<string>>} */ const rationNames = {};
  const remember = (feedId, name) => (rationNames[feedId] ??= new Set()).add(name);
  for (const g of activeEntities(master.feedGroup)) {
    const active = activeRation(master.ration, g.id, today);
    if (active) {
      // Mitgefütterte Gruppen fressen ihre eigene Menge je Tier (Faktor) und ohne den Zuschlag der Hauptgruppe
      const main = active.groupId === g.id;
      let factor = 1;
      try { factor = groupFeedingFactor(active, feeds, g.id); } catch { /* ohne Menge: wie die Hauptgruppe */ }
      const plan = expand(plannedDailyUse(active, feeds, g.animalCount * factor, main ? active.refusalAllowance : 0));
      for (const f of new Set(realFeeds(active))) { remember(f, active.name); activePlan[f] = (activePlan[f] ?? 0) + (plan[f] ?? 0); }
      // Zufütterung (Station, von Hand) dieser Gruppe
      for (const [f, kg] of Object.entries(plannedSupplementUse(active, feeds, g.id, g.animalCount))) { remember(f, active.name); activePlan[f] = (activePlan[f] ?? 0) + kg; }
    }
    for (const r of Object.values(master.ration)) {
      if (r.archived || r.groupId !== g.id || r.validFrom <= today) continue;
      const plan = expand(plannedDailyUse(r, feeds, g.animalCount));
      for (const [f, kg] of Object.entries(plannedSupplementUse(r, feeds, r.groupId, g.animalCount))) plan[f] = (plan[f] ?? 0) + kg;
      for (const f of [...new Set([...realFeeds(r), ...rationSupplements(r).filter((x) => x.groupId === r.groupId).map((x) => x.feedId)])]) {
        remember(f, r.name);
        const cur = futurePlan[f];
        if (!cur || r.validFrom < cur.startsOn) futurePlan[f] = { startsOn: r.validFrom, planned: plan[f] ?? 0 };
        else if (r.validFrom === cur.startsOn) cur.planned += plan[f] ?? 0;
      }
    }
  }
  /** @type {Map<string, {planned:number, startsOn?:string, rationNames:Set<string>}>} */
  const info = new Map(Object.keys(rationNames).map((f) => [f, activePlan[f] > 0 || !(futurePlan[f]?.planned > 0)
    ? { planned: activePlan[f] ?? 0, startsOn: undefined, rationNames: rationNames[f] }
    : { planned: futurePlan[f].planned, startsOn: futurePlan[f].startsOn, rationNames: rationNames[f] }]));
  // Verbraucht, aber in keiner Ration (Ballen nach Bedarf, direkt gefüttert)
  for (const [feedId, f] of Object.entries(stock.feeds)) {
    if (!info.has(feedId) && f.usePerDayFmKg > 0 && !feedId.startsWith('@') && !master.feed[feedId]?.archived) info.set(feedId, { planned: 0, startsOn: undefined, rationNames: new Set() });
  }
  const baleInfo = bales ? balesByFeed(bales) : {};
  const asOfMs = Date.parse(asOf);
  // Ohne Lagerführung wird nichts abgebucht, eine Reichweite gibt es dann nicht
  const result = [...info.entries()].filter(([feedId]) => feeds[feedId]?.stockTracked !== false).map(([feedId, x]) => {
    const s = stock.feeds[feedId];
    const cons = stock.consumption?.[feedId];
    const remainingFmKg = s?.remainingFmKg ?? 0;
    const actual = s?.usePerDayFmKg ?? 0;
    const basis = actual > 0 ? 'actual' : x.planned > 0 ? 'plan' : 'none';
    const consumption = cons && cons.use.basis !== 'none' && actual > 0 ? { basis: cons.use.basis, restPerDayFmKg: cons.use.restPerDayFmKg ?? 0, fedPerDayFmKg: cons.use.fedPerDayFmKg, from: cons.use.from, to: cons.use.to, lastActual: cons.lastActual, open: cons.open } : undefined;
    const perDayFmKg = basis === 'actual' ? actual : x.planned;
    // Reichweite in TM: tatsächlicher Verbrauch in TM, Plan mit dem aktuellen TS (wie die Ration rechnet)
    const remainingDmKg = s?.remainingDmKg ?? 0;
    const perDayDmKg = basis === 'actual' ? s?.usePerDayDmKg ?? 0 : x.planned * (feeds[feedId]?.dmFraction ?? 0);
    const startsOn = basis === 'plan' ? x.startsOn : undefined;
    let daysLeft = null;
    let emptyOn = null;
    if (perDayFmKg > 0) {
      daysLeft = perDayDmKg > 0 ? remainingDmKg / perDayDmKg : remainingFmKg / perDayFmKg;
      const startMs = startsOn ? new Date(`${startsOn}T00:00:00`).getTime() : asOfMs;
      emptyOn = localDate(Math.max(startMs, asOfMs) + daysLeft * DAY_MS);
    }
    const b = baleInfo[feedId];
    const balesPerDay = b && b.kgPerBale > 0 ? perDayFmKg / b.kgPerBale : 0;
    const baleRange = b ? { remainingCount: b.remainingCount, perDay: balesPerDay, daysPerBale: balesPerDay > 0 ? 1 / balesPerDay : null } : undefined;
    return { feedId, remainingFmKg, remainingDmKg, perDayFmKg, perDayDmKg, ...(basis === 'actual' ? { useDays: s?.useDays, usage: s?.usage } : {}), basis: /** @type {any} */ (basis), daysLeft, emptyOn, startsOn, rationNames: [...x.rationNames], ...(baleRange ? { bales: baleRange } : {}), ...(consumption ? { consumption } : {}) };
  });
  return result.sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.feedId.localeCompare(b.feedId));
}

/**
 * Austauschbare Futtermittel (gleiche Reichweiten-Gruppe `rangeGroup`, z. B. Ballen 4. und 5. Schnitt) zu einer
 * Zeile zusammenfassen. Bestand und tatsächlicher Verbrauch addieren sich; gibt es nur einen Plan, zählt der
 * größte, weil sich die Futtermittel ersetzen. Gruppen mit nur einem Futtermittel bleiben einzelne Zeilen.
 * @template {ReturnType<typeof feedRanges>[number]} R
 * @param {R[]} ranges @param {Record<string, any>} feeds @param {string} asOf
 * @returns {(R | (R & {name:string, members:R[]}))[]}
 */
export function combineRanges(ranges, feeds, asOf) {
  const groupOf = (/** @type {R} */ r) => String(feeds[r.feedId]?.rangeGroup ?? '').trim();
  /** @type {Map<string, R[]>} */
  const groups = new Map();
  for (const r of ranges) {
    const g = groupOf(r);
    if (g) (groups.get(g) ?? groups.set(g, []).get(g))?.push(r);
  }
  const asOfMs = Date.parse(asOf);
  const sum = (/** @type {number[]} */ xs) => xs.reduce((a, b) => a + b, 0);
  /** @type {any[]} */
  const out = [];
  const done = new Set();
  for (const r of ranges) {
    const g = groupOf(r);
    const members = g ? /** @type {R[]} */ (groups.get(g)) : [];
    if (members.length < 2) { out.push(r); continue; }
    if (done.has(g)) continue;
    done.add(g);
    const actual = members.filter((m) => m.basis === 'actual');
    const plans = members.filter((m) => m.basis === 'plan').sort((a, b) => b.perDayFmKg - a.perDayFmKg);
    const basis = actual.length ? 'actual' : plans.length ? 'plan' : 'none';
    const perDayFmKg = basis === 'actual' ? sum(actual.map((m) => m.perDayFmKg)) : basis === 'plan' ? plans[0].perDayFmKg : 0;
    const startsOn = basis === 'plan' ? plans[0].startsOn : undefined;
    const perDayDmKg = basis === 'actual' ? sum(actual.map((m) => m.perDayDmKg ?? 0)) : basis === 'plan' ? plans[0].perDayDmKg ?? 0 : 0;
    const remainingFmKg = sum(members.map((m) => m.remainingFmKg));
    const remainingDmKg = sum(members.map((m) => m.remainingDmKg));
    let daysLeft = null;
    let emptyOn = null;
    if (perDayFmKg > 0) {
      daysLeft = perDayDmKg > 0 ? remainingDmKg / perDayDmKg : remainingFmKg / perDayFmKg;
      const startMs = startsOn ? new Date(`${startsOn}T00:00:00`).getTime() : asOfMs;
      emptyOn = localDate(Math.max(startMs, asOfMs) + daysLeft * DAY_MS);
    }
    const withBales = members.filter((m) => m.bales);
    const balesPerDay = sum((basis === 'actual' ? actual : plans.slice(0, 1)).map((m) => m.bales?.perDay ?? 0));
    out.push({
      feedId: `@range:${g}`, name: g, members,
      remainingFmKg, remainingDmKg, perDayFmKg, perDayDmKg, basis, daysLeft, emptyOn, startsOn,
      ...(basis === 'actual' ? { useDays: Math.max(...actual.map((m) => m.useDays ?? 0)) } : {}),
      rationNames: [...new Set(members.flatMap((m) => m.rationNames))],
      ...(withBales.length ? { bales: { remainingCount: sum(withBales.map((m) => m.bales?.remainingCount ?? 0)), perDay: balesPerDay, daysPerBale: balesPerDay > 0 ? 1 / balesPerDay : null } } : {}),
    });
  }
  return out.sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.feedId.localeCompare(b.feedId));
}

/**
 * Bestand in FM beim TS des Verbrauchs: Rest-TM × FM je Tag ÷ TM je Tag. So rechnen Simulation und „Reichen bis“ in FM
 * mit derselben Reichweite wie in TM; ohne TM der Bestand in FM.
 * @param {{remainingFmKg:number, remainingDmKg?:number, perDayFmKg:number, perDayDmKg?:number}} r
 */
const usableFmKg = (r) => ((r.perDayDmKg ?? 0) > 1e-9 && r.perDayFmKg > 1e-9 && r.remainingDmKg !== undefined
  ? (r.remainingDmKg * r.perDayFmKg) / /** @type {number} */ (r.perDayDmKg) : r.remainingFmKg);

/** Ab wann verbraucht wird: jetzt, bei einer künftigen Ration ab ihrem Start @param {{startsOn?:string}} r @param {string} asOf */
const useStartMs = (r, asOf) => Math.max(Date.parse(asOf), r.startsOn ? berlinDayStart(r.startsOn) : -Infinity);

/**
 * Reichweitensimulation: Wie lange reicht der Bestand, wenn der Verbrauch je Tag um percent % und zusätzlich um
 * kgPerDay kg geändert wird?
 * @param {{remainingFmKg:number, remainingDmKg?:number, perDayFmKg:number, perDayDmKg?:number, startsOn?:string}} r
 * @param {{percent?:number, kgPerDay?:number}} change @param {string} asOf
 */
export function simulateRange(r, change, asOf) {
  const perDayFmKg = Math.max(0, r.perDayFmKg * (1 + (change.percent ?? 0) / 100) + (change.kgPerDay ?? 0));
  const changeKg = perDayFmKg - r.perDayFmKg;
  const daysLeft = perDayFmKg > 1e-9 ? usableFmKg(r) / perDayFmKg : null;
  return {
    perDayFmKg, changeKg, changePercent: r.perDayFmKg > 1e-9 ? (changeKg / r.perDayFmKg) * 100 : null, daysLeft,
    emptyOn: daysLeft === null ? null : localDate(useStartMs(r, asOf) + daysLeft * DAY_MS),
  };
}

/**
 * Welcher Verbrauch je Tag ist nötig (oder möglich), damit der Bestand bis zum Beginn des Tages `date` reicht?
 * restAtCurrentFmKg: Bestand an diesem Tag bei unverändertem Verbrauch (positiv = übrig, negativ = fehlt).
 * null, wenn der Tag nicht nach dem Verbrauchsbeginn liegt.
 * @param {{remainingFmKg:number, remainingDmKg?:number, perDayFmKg:number, perDayDmKg?:number, startsOn?:string}} r @param {string} date YYYY-MM-DD @param {string} asOf
 */
export function requiredUse(r, date, asOf) {
  const days = (berlinDayStart(date) - useStartMs(r, asOf)) / DAY_MS;
  if (!(days > 1e-9)) return null;
  const remainingFmKg = usableFmKg(r);
  const perDayFmKg = remainingFmKg / days;
  const changeKg = perDayFmKg - r.perDayFmKg;
  return { days, perDayFmKg, changeKg, changePercent: r.perDayFmKg > 1e-9 ? (changeKg / r.perDayFmKg) * 100 : null, restAtCurrentFmKg: remainingFmKg - r.perDayFmKg * days };
}
