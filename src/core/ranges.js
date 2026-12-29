// Reichweite je Futtermittel: für alle Futtermittel aus aktiven und künftigen Rationen, über alle Lagerorte.
// Grundlage ist der tatsächliche Verbrauch der letzten Tage; ohne Verbrauch (z. B. künftige Ration) der Plan
// aus der Ration (Tierzahl × Menge je Tier × Restfutter-Zuschlag, für 24 Stunden).

import { isBaleRation } from './balerations.js';
import { activeRation, activeEntities, projectMasterData } from './masterdata.js';
import { feedingTargets } from './ration.js';
import { groupFeedingFactor } from './unloading.js';
import { applyPasture } from './pasture.js';
import { rationOnDay, shiftDate, transitionState } from './transition.js';
import { emptyDate, useByGroup } from './stock.js';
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
 *   feeds?: Record<string, any>, bales?: ReturnType<typeof import('./bales.js').baleBatchStats>, events?: import('./events.js').OmrEvent[]}} input feeds: Futtermittel einschließlich Mischsilos (storageMixFeeds), Standard master.feed;
 *   events: für den Stand der Rationen der letzten Tage, ohne sie zählt nach einem Rationswechsel weiter der bisherige Verbrauch
 * @returns {{feedId:string, remainingFmKg:number, remainingDmKg:number, perDayFmKg:number, perDayDmKg:number, useDays?:number, basis:'actual'|'plan'|'none',
 *   daysLeft:number|null, emptyOn:string|null, noStock?:true, startsOn?:string, rationNames:string[], transition?:{fullFrom:string, afterPerDayFmKg:number}, rationChange?:{until:string}, bales?: {remainingCount:number, perDay:number, daysPerBale:number|null},
 *   consumption?: {basis:'levels'|'estimate', restPerDayFmKg:number, fedPerDayFmKg:number, from:string|null, to:string|null, lastActual:{restPerDayFmKg:number, from:string, to:string}|null, open:any}}[]}
 */
export function feedRanges({ stock, master, today, asOf, feeds = master.feed, bales, events }) {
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
    const raw = activeRation(master.ration, g.id, today);
    // Im Rationsübergang gilt die Mischung des Tages
    const active = raw && rationOnDay(master.ration, raw, today, feeds);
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
      const plan = expand(plannedDailyUse(applyPasture(r, feeds), feeds, g.animalCount));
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
  // Austauschbare Futtermittel (gleiche Reichweiten-Gruppe) zählen mit ihrem Bestand mit, auch wenn sie gerade nicht
  // verfüttert werden (z. B. 5. Schnitt, solange noch der 4. dran ist)
  const usedGroups = new Set([...info.keys()].map((f) => rangeGroupOf(master.feed[f])).filter(Boolean));
  for (const [feedId, f] of Object.entries(stock.feeds)) {
    if (!info.has(feedId) && f.remainingFmKg > 0.5 && !master.feed[feedId]?.archived && usedGroups.has(rangeGroupOf(master.feed[feedId]))) info.set(feedId, { planned: 0, startsOn: undefined, rationNames: new Set() });
  }
  const baleInfo = bales ? balesByFeed(bales) : {};
  const asOfMs = Date.parse(asOf);
  // Noch nie eingelagert (und ohne Stand): Der Bestand ist unbekannt, nicht leer. Dann gibt es keine Reichweite (noStock)
  const everStored = new Set(Object.values(stock.batches).map((b) => b.feedId));
  const ramps = transitionPlans({ master, today, feeds, expand });
  const changes = events ? rationChanges({ master, today, feeds, expand, events }) : {};
  // Ohne Lagerführung wird nichts abgebucht, eine Reichweite gibt es dann nicht
  const result = [...info.entries()].filter(([feedId]) => feeds[feedId]?.stockTracked !== false).flatMap(([feedId, x]) => {
    const s = stock.feeds[feedId];
    const cons = stock.consumption?.[feedId];
    const remainingFmKg = s?.remainingFmKg ?? 0;
    // Im Übergang sagt der bisherige Verbrauch wenig: Tag für Tag mit der geplanten Mischung, danach mit der neuen Ration
    const ramp = cons || rangeGroupOf(master.feed[feedId]) ? undefined : ramps[feedId];
    const noStock = !everStored.has(feedId) && !cons && !(remainingFmKg > 0);
    if (ramp) {
      const dmf = feeds[feedId]?.dmFraction ?? 0;
      const dmKg = s?.remainingDmKg ?? 0;
      const daysLeft = noStock ? null : rampDays(dmKg > 0 && dmf > 0 ? dmKg / dmf : remainingFmKg, ramp.perDay, (berlinDayStart(shiftDate(today, 1)) - asOfMs) / DAY_MS);
      const bale = baleInfo[feedId];
      const perDay = bale && bale.kgPerBale > 0 ? ramp.perDay[0] / bale.kgPerBale : 0;
      return { feedId, remainingFmKg, remainingDmKg: dmKg, perDayFmKg: ramp.perDay[0], perDayDmKg: ramp.perDay[0] * dmf, basis: /** @type {any} */ ('plan'), daysLeft,
        emptyOn: daysLeft === null ? null : emptyDate(asOfMs, daysLeft), ...(noStock ? { noStock: /** @type {true} */ (true) } : {}), startsOn: undefined, rationNames: [...x.rationNames],
        transition: { fullFrom: ramp.fullFrom, afterPerDayFmKg: /** @type {number} */ (ramp.perDay.at(-1)) },
        ...(bale ? { bales: { remainingCount: bale.remainingCount, perDay, daysPerBale: perDay > 0 ? 1 / perDay : null } } : {}) };
    }
    const actual = s?.usePerDayFmKg ?? 0;
    // Nach einem Rationswechsel steckt im bisherigen Verbrauch noch die alte Menge: Für die Gruppen mit geänderter Menge gilt der Plan
    const change = cons || rangeGroupOf(master.feed[feedId]) || !s?.usage ? undefined : changes[feedId];
    const changedUse = change && useAfterChange(s?.usage?.groups ?? [], change.planned, feeds[feedId]?.dmFraction ?? 0);
    // Steht nicht mehr in der Ration und wird auch sonst nicht gefressen
    if (changedUse && !(changedUse.fmKg > 1e-6)) return [];
    const basis = changedUse ? 'plan' : actual > 0 ? 'actual' : x.planned > 0 ? 'plan' : 'none';
    const consumption = cons && cons.use.basis !== 'none' && actual > 0 ? { basis: cons.use.basis, restPerDayFmKg: cons.use.restPerDayFmKg ?? 0, fedPerDayFmKg: cons.use.fedPerDayFmKg, from: cons.use.from, to: cons.use.to, lastActual: cons.lastActual, open: cons.open } : undefined;
    const perDayFmKg = changedUse ? changedUse.fmKg : basis === 'actual' ? actual : x.planned;
    // Reichweite in TM: tatsächlicher Verbrauch in TM, Plan mit dem aktuellen TS (wie die Ration rechnet)
    const remainingDmKg = s?.remainingDmKg ?? 0;
    const perDayDmKg = changedUse ? changedUse.dmKg : basis === 'actual' ? s?.usePerDayDmKg ?? 0 : x.planned * (feeds[feedId]?.dmFraction ?? 0);
    const startsOn = basis === 'plan' && !changedUse ? x.startsOn : undefined;
    let daysLeft = null;
    let emptyOn = null;
    if (perDayFmKg > 0 && !noStock) {
      daysLeft = perDayDmKg > 0 ? remainingDmKg / perDayDmKg : remainingFmKg / perDayFmKg;
      const startMs = startsOn ? new Date(`${startsOn}T00:00:00`).getTime() : asOfMs;
      emptyOn = emptyDate(Math.max(startMs, asOfMs), daysLeft);
    }
    const b = baleInfo[feedId];
    const balesPerDay = b && b.kgPerBale > 0 ? perDayFmKg / b.kgPerBale : 0;
    const baleRange = b ? { remainingCount: b.remainingCount, perDay: balesPerDay, daysPerBale: balesPerDay > 0 ? 1 / balesPerDay : null } : undefined;
    return { feedId, remainingFmKg, remainingDmKg, perDayFmKg, perDayDmKg, ...(basis === 'actual' ? { useDays: s?.useDays, usage: s?.usage } : change ? { usage: s?.usage, rationChange: { until: change.until } } : {}), basis: /** @type {any} */ (basis), daysLeft, emptyOn, ...(noStock ? { noStock: /** @type {true} */ (true) } : {}), startsOn, rationNames: [...x.rationNames], ...(baleRange ? { bales: baleRange } : {}), ...(consumption ? { consumption } : {}) };
  });
  return result.sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.feedId.localeCompare(b.feedId));
}

/**
 * Geplanter Verbrauch je Tag (kg FM) der Futtermittel, deren Menge sich in laufenden Rationsübergängen ändert: ab heute je Tag, der
 * letzte Wert gilt danach dauerhaft. Ohne Futtermittel aus Kategorie-Positionen mit freiem Verhältnis, deren Menge nicht bekannt ist.
 * @param {{master: import('./masterdata.js').MasterData, today:string, feeds:Record<string, any>, expand:(plan:Record<string, number>) => Record<string, number>}} input
 * @returns {Record<string, {perDay:number[], fullFrom:string}>}
 */
function transitionPlans({ master, today, feeds, expand }) {
  const groups = activeEntities(master.feedGroup).flatMap((g) => { const ration = activeRation(master.ration, g.id, today); return ration ? [{ g, ration }] : []; });
  const end = groups.map(({ ration }) => transitionState(master.ration, ration, today)?.fullFrom ?? '').sort().at(-1);
  if (!end) return {};
  /** @type {Set<string>} */
  const unknown = new Set();
  /** @type {Record<string, number>[]} */
  const plans = [];
  for (let date = today; date <= end; date = shiftDate(date, 1)) {
    /** @type {Record<string, number>} */
    const plan = {};
    const add = (/** @type {Record<string, number>} */ use) => { for (const [f, kg] of Object.entries(use)) plan[f] = (plan[f] ?? 0) + kg; };
    for (const { g, ration } of groups) {
      const p = groupPlan(master.ration, ration, g, date, feeds, expand);
      p.unknown.forEach((f) => unknown.add(f));
      add(p.mix);
      add(p.supplement);
    }
    plans.push(plan);
  }
  /** @type {Record<string, {perDay:number[], fullFrom:string}>} */
  const out = {};
  for (const f of new Set(plans.flatMap((p) => Object.keys(p)))) {
    const perDay = plans.map((p) => p[f] ?? 0);
    if (!unknown.has(f) && perDay.some((kg) => Math.abs(kg - perDay[0]) > 1e-6)) out[f] = { perDay, fullFrom: end };
  }
  return out;
}

/**
 * Geplanter Verbrauch einer Gruppe an einem Tag in kg FM je Futtermittel; `unknown`: Futtermittel aus Kategorie-Positionen mit freiem Verhältnis
 * @param {Record<string, any>} rations @param {any} ration @param {any} g @param {string} date @param {Record<string, any>} feeds @param {(plan:Record<string, number>) => Record<string, number>} expand
 */
function groupPlan(rations, ration, g, date, feeds, expand) {
  const r = rationOnDay(rations, ration, date, feeds);
  /** @type {Set<string>} */
  const unknown = new Set();
  for (const i of r.items) if (i.kind === 'category' && i.feeds.length > 1) for (const f of i.feeds) for (const c of feeds[f.feedId]?.components ?? [{ feedId: f.feedId }]) unknown.add(c.feedId);
  let factor = 1;
  try { factor = groupFeedingFactor(r, feeds, g.id); } catch { /* ohne Menge: wie die Hauptgruppe */ }
  const mix = expand(plannedDailyUse(r, feeds, g.animalCount * factor, r.groupId === g.id ? r.refusalAllowance : 0));
  return { mix, supplement: plannedSupplementUse(r, feeds, g.id, g.animalCount), unknown, failed: r.items.length > 0 && !Object.keys(mix).length && !unknown.size };
}

/** So lange zählt nach einem Rationswechsel der Plan: Tage, die der Verbrauch je Tag zurückschaut */
const LOOK_BACK_DAYS = 7;
/** Kleinere Änderungen der Menge machen für die Reichweite nichts aus */
const CHANGE_SHARE = 0.02;

/**
 * Futtermittel, deren Menge sich für eine Gruppe in den letzten 7 Tagen geändert hat: neue oder geänderte Ration oder Übergang. Verglichen wird der heutige
 * Plan mit dem jedes dieser Tage, nach dem Stand der Rationen zu Tagesbeginn. Gerechnet wird mit der heutigen Tierzahl. Gab es vorher keine Ration oder gilt jetzt „Ballen frei“, zählt der Verbrauch.
 * @param {{master: import('./masterdata.js').MasterData, today:string, feeds:Record<string, any>, expand:(plan:Record<string, number>) => Record<string, number>, events:import('./events.js').OmrEvent[]}} input
 * @returns {Record<string, {until:string, planned:Record<string, number>}>} planned: kg FM je Tag je Gruppe (Kennung wie `useByGroup`); until: ab dann zählt wieder der Verbrauch
 */
function rationChanges({ master, today, feeds, expand, events }) {
  const dates = Array.from({ length: LOOK_BACK_DAYS }, (_, i) => shiftDate(today, i - LOOK_BACK_DAYS));
  const since = berlinDayStart(dates[0]);
  const isRation = (/** @type {any} */ e) => e.type === 'masterdata.changed' && e.payload.entity === 'ration';
  const edited = events.some((e) => (isRation(e) || e.type === 'entry.voided') && Date.parse(e.recordedAt) >= since);
  /** @type {any[]|undefined} */
  let history;
  const rationsOn = (/** @type {string} */ date) => {
    if (!edited) return master.ration;
    history ??= events.filter((e) => isRation(e) || e.type === 'entry.voided');
    return projectMasterData(history.filter((e) => e.type === 'entry.voided' || Date.parse(e.recordedAt) < berlinDayStart(date))).ration;
  };
  const past = dates.map((date) => ({ date, rations: rationsOn(date) }));
  /** @type {ReturnType<typeof rationChanges>} */
  const out = {};
  for (const g of activeEntities(master.feedGroup)) {
    const ration = activeRation(master.ration, g.id, today);
    if (!ration || isBaleRation(ration)) continue;
    // Üblicher Fall ohne Rechnung: dieselbe Ration, nichts bearbeitet, kein Übergang
    if (!edited && past.every((p) => activeRation(p.rations, g.id, p.date) === ration && !transitionState(p.rations, ration, p.date))) continue;
    const now = groupPlan(master.ration, ration, g, today, feeds, expand);
    if (now.failed) continue;
    for (const { date, rations } of past) {
      const old = activeRation(rations, g.id, date);
      if (!old) continue;
      const before = groupPlan(rations, old, g, date, feeds, expand);
      if (before.failed && !isBaleRation(old)) continue;
      for (const kind of /** @type {const} */ (['mix', 'supplement'])) {
        for (const f of new Set([...Object.keys(now[kind]), ...Object.keys(before[kind])])) {
          const a = now[kind][f] ?? 0, b = before[kind][f] ?? 0;
          if (now.unknown.has(f) || before.unknown.has(f) || Math.abs(a - b) <= CHANGE_SHARE * Math.max(a, b)) continue;
          const x = (out[f] ??= { until: '', planned: {} });
          x.planned[kind === 'mix' ? g.id : `@supplement:${g.id}`] = a;
          const until = shiftDate(date, LOOK_BACK_DAYS + 1);
          if (until > x.until) x.until = until;
        }
      }
    }
  }
  return out;
}

/**
 * Verbrauch je Tag nach einem Rationswechsel: geplante Menge der Gruppen, bei denen sie sich geändert hat, dazu der Verbrauch der übrigen
 * @param {{groupId:string, days:number, totalFmKg:number, totalDmKg:number}[]} groups @param {Record<string, number>} planned @param {number} dmFraction
 */
function useAfterChange(groups, planned, dmFraction) {
  const plannedFm = Object.values(planned).reduce((s, x) => s + x, 0);
  const others = groups.filter((g) => planned[g.groupId] === undefined);
  const dmKg = plannedFm * dmFraction + others.reduce((s, g) => s + g.totalDmKg / g.days, 0);
  return { dmKg, fmKg: dmKg > 0 && dmFraction > 0 ? dmKg / dmFraction : plannedFm + others.reduce((s, g) => s + g.totalFmKg / g.days, 0) };
}

/**
 * Wie viele Tage ein Bestand reicht, wenn sich der Verbrauch je Tag ändert. null, wenn er nicht aufgebraucht wird.
 * @param {number} stockFmKg @param {number[]} perDay ab heute, der letzte Wert gilt weiter @param {number} firstDay Rest des heutigen Tages (0–1)
 */
export function rampDays(stockFmKg, perDay, firstDay) {
  let left = stockFmKg;
  let days = 0;
  for (let i = 0; i < perDay.length - 1; i++) {
    const length = i === 0 ? firstDay : 1;
    if (perDay[i] > 1e-9 && left <= perDay[i] * length) return days + left / perDay[i];
    left -= perDay[i] * length;
    days += length;
  }
  const last = /** @type {number} */ (perDay.at(-1));
  return last > 1e-9 ? days + left / last : null;
}

/** Name der Reichweiten-Gruppe, leer ohne @param {any} feed */
const rangeGroupOf = (feed) => String(feed?.rangeGroup ?? '').trim();

/**
 * Verbrauch je Tag austauschbarer Futtermittel, je Tiergruppe über alle diese Futtermittel gemeinsam: Wechselt eine Gruppe
 * vom 4. auf den 5. Schnitt, läuft ihr Verbrauch weiter, statt sich zu verdoppeln (`useByGroup`). null, wenn Entnahmen fehlen (z. B. Verbrauch aus Ständen).
 * @param {any[]} members Futtermittel mit tatsächlichem Verbrauch @param {Record<string, any>} feeds @param {number} asOfMs
 */
function pooledUse(members, feeds, asOfMs) {
  if (!members.length || members.some((m) => !m.usage)) return null;
  const list = members.flatMap((m) => {
    const dmf = feeds[m.feedId]?.dmFraction;
    const perBale = kgPerBale(m);
    return [...m.usage.entries, ...(m.usage.earlier ?? [])].map((w) => {
      // FM zur Anzeige mit dem aktuellen TS, wie bei den einzelnen Futtermitteln
      const fmKg = w.dmKg > 0 && dmf > 0 ? w.dmKg / dmf : w.fmKg;
      return { ...w, fmKg, bales: perBale ? fmKg / perBale : 0 };
    });
  });
  return useByGroup(list, asOfMs, members[0].usage.rangeDays).map((g) => ({ ...g, perDayFmKg: g.totalFmKg / g.days, perDayDmKg: g.totalDmKg / g.days, balesPerDay: g.totalBales / g.days }));
}

/** Ballengewicht aus dem Verbrauch in Ballen, sonst aus dem Bestand; ohne Ballen null @param {any} r */
const kgPerBale = (r) => (r.bales?.perDay > 0 ? r.perDayFmKg / r.bales.perDay : r.bales?.remainingCount > 0 ? r.remainingFmKg / r.bales.remainingCount : null);

/**
 * Austauschbare Futtermittel (gleiche Reichweiten-Gruppe `rangeGroup`, z. B. Ballen 4. und 5. Schnitt) zu einer
 * Zeile zusammenfassen. Der Bestand addiert sich, der tatsächliche Verbrauch wird je Tiergruppe über alle gemeinsam gerechnet
 * (`groupUse`); die einzelnen Zeilen zeigen dann, wie lange das Futtermittel allein für alle reicht (`alone`). Gibt es nur einen Plan, zählt der
 * größte, weil sich die Futtermittel ersetzen. Gruppen mit nur einem Futtermittel bleiben einzelne Zeilen.
 * @template {ReturnType<typeof feedRanges>[number]} R
 * @param {R[]} ranges @param {Record<string, any>} feeds @param {string} asOf
 * @returns {(R | (R & {name:string, members:R[]}))[]}
 */
export function combineRanges(ranges, feeds, asOf) {
  const groupOf = (/** @type {R} */ r) => rangeGroupOf(feeds[r.feedId]);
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
    const groupUse = pooledUse(actual, feeds, asOfMs);
    const perDayFmKg = groupUse ? sum(groupUse.map((g) => g.perDayFmKg)) : basis === 'actual' ? sum(actual.map((m) => m.perDayFmKg)) : basis === 'plan' ? plans[0].perDayFmKg : 0;
    const startsOn = basis === 'plan' ? plans[0].startsOn : undefined;
    const perDayDmKg = groupUse ? sum(groupUse.map((g) => g.perDayDmKg)) : basis === 'actual' ? sum(actual.map((m) => m.perDayDmKg ?? 0)) : basis === 'plan' ? plans[0].perDayDmKg ?? 0 : 0;
    const remainingFmKg = sum(members.map((m) => m.remainingFmKg));
    const remainingDmKg = sum(members.map((m) => m.remainingDmKg));
    let daysLeft = null;
    let emptyOn = null;
    if (perDayFmKg > 0 && !members.every((m) => m.noStock)) {
      daysLeft = perDayDmKg > 0 ? remainingDmKg / perDayDmKg : remainingFmKg / perDayFmKg;
      const startMs = startsOn ? new Date(`${startsOn}T00:00:00`).getTime() : asOfMs;
      emptyOn = emptyDate(Math.max(startMs, asOfMs), daysLeft);
    }
    const noStock = members.every((m) => m.noStock);
    const withBales = members.filter((m) => m.bales);
    const balesPerDay = groupUse ? sum(groupUse.map((g) => g.balesPerDay)) : sum((basis === 'actual' ? actual : plans.slice(0, 1)).map((m) => m.bales?.perDay ?? 0));
    out.push({
      feedId: `@range:${g}`, name: g, members: groupUse && perDayDmKg > 0 ? members.map((m) => aloneRange(m, perDayDmKg, feeds, asOfMs)) : members,
      ...(groupUse ? { groupUse } : {}),
      remainingFmKg, remainingDmKg, perDayFmKg, perDayDmKg, basis, daysLeft, emptyOn, ...(noStock ? { noStock: true } : {}), startsOn,
      ...(basis === 'actual' ? { useDays: Math.max(...actual.map((m) => m.useDays ?? 0)) } : {}),
      rationNames: [...new Set(members.flatMap((m) => m.rationNames))],
      ...(withBales.length ? { bales: { remainingCount: sum(withBales.map((m) => m.bales?.remainingCount ?? 0)), perDay: balesPerDay, daysPerBale: balesPerDay > 0 ? 1 / balesPerDay : null } } : {}),
    });
  }
  return out.sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.feedId.localeCompare(b.feedId));
}

/**
 * Ein austauschbares Futtermittel allein für den ganzen Verbrauch der Zusammenfassung
 * @template {ReturnType<typeof feedRanges>[number]} R
 * @param {R} m @param {number} perDayDmKg @param {Record<string, any>} feeds @param {number} asOfMs
 * @returns {R & {alone:true}}
 */
function aloneRange(m, perDayDmKg, feeds, asOfMs) {
  if (m.noStock) return { ...m, alone: true };
  const daysLeft = m.remainingDmKg / perDayDmKg;
  const dmf = feeds[m.feedId]?.dmFraction;
  const perDayFmKg = dmf > 0 ? perDayDmKg / dmf : m.remainingDmKg > 0 ? (perDayDmKg * m.remainingFmKg) / m.remainingDmKg : m.perDayFmKg;
  const perBale = kgPerBale(m);
  const perDay = perBale ? perDayFmKg / perBale : 0;
  return { ...m, alone: true, basis: 'actual', perDayFmKg, perDayDmKg, daysLeft, emptyOn: emptyDate(asOfMs, daysLeft),
    ...(m.bales ? { bales: { ...m.bales, perDay, daysPerBale: perDay > 0 ? 1 / perDay : null } } : {}) };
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
    emptyOn: daysLeft === null ? null : emptyDate(useStartMs(r, asOf), daysLeft),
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
