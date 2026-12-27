// Mischfutter-Empfehlung: Rezept aus erlaubten Bestandteilen, das die übrige Ration ergänzt. Die Futtermenge bleibt gleich, die Richtwerte gelten für die ganze Ration.
// Gerechnet wird mit demselben Kern wie die Vorschläge für die Mengen (`rationplan.js`), geprüft mit derselben Bewertung wie die Ration.

import { guideDistances, optimizeRation } from './rationplan.js';
import { healthEffect, healthIndex } from './healthindex.js';
import { dailyCaps } from './mixrules.js';
import { shrinkSteps } from './rationmix.js';
import { mineralBasis, rationHints, rationNutrition, valuesAtIntake } from './rationnutrients.js';

/** @typedef {import('./rationplan.js').PlanPosition} PlanPosition */
/** @typedef {import('./rationplan.js').Row} Row */
/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */
/** @typedef {ReturnType<typeof rationHints>} Hints */

/** Kleinere Anteile lohnen im Mischfutter nicht, außer bei Mineralischem; % */
export const MIN_COMPONENT_PERCENT = 3;

/**
 * @typedef {Object} MixCandidate Futtermittel, das im Mischfutter vorkommen darf
 * @property {string} id @property {string} name wie in der Tabelle @property {number} dmFraction
 * @property {import('./rationnutrients.js').Effective} [nutrients]
 * @property {number|null} eurPerKg je kg FM
 * @property {number} [minPercent] Mindestanteil am Mischfutter, % der FM; damit ist es immer enthalten @property {number} [maxPercent] Höchstanteil
 * @property {string} [feedId] dasselbe Futtermittel in der Ration, für die eigenen Grenzen der Gruppe
 *
 * @typedef {{id:string, name:string, surchargeEurPerKg?:number, components:MixCandidate[]}} MixWish surchargeEurPerKg: Mahlen, Mischen, Fracht je kg FM
 * @typedef {{id:string, name:string, dmKg:number, fmKg:number, eurPerKg:number|null, components:{id:string, name:string, percent:number}[]}} MixRecipe Menge je Tier und Tag, Preis je kg FM, Anteile in % der FM
 * @typedef {{milkKg:number, costEur:number|null, iofcEur:number|null, hints:Hints, distances:Record<string, number>, health:import('./healthindex.js').Health}} MixResult je Tier und Tag, für die ganze Ration; distances: Abstand zu den verletzten Richtwerten (`guideDistances`)
 * @typedef {{status:'ok'|'short', recipes:MixRecipe[], now:MixResult, before:MixResult, worse:Hints, unhealthy:boolean, binding:import('./rationplan.js').Binding[]}
 *   |{status:'nutrients', names:string[]}|{status:'price', names:string[]}|{status:'milkPrice'}|{status:'healthy'}|{status:'none'}} MixPlan
 *   unhealthy: Der Gesundheitsindex sinkt weiter als erlaubt, dann ist es auch `short`
 *   short: Mit dieser Auswahl gehen nicht alle Richtwerte auf. Das Rezept kommt ihnen so nahe wie möglich; `worse` nennt, was neu verletzt ist oder schlechter wird
 */

/** Futterkalk, Salz und Ähnliches @param {MixCandidate} c */
const isMineral = (c) => (c.nutrients?.values.ash ?? 0) >= 800;
/** Ab diesem Gehalt (g je kg TM) gilt ein Mineral als Quelle für ein Element */
const MAIN_ELEMENT = 50;
const MILK_ROOM = 1.1;
/** Ab diesem zusätzlichen Abstand gilt ein schon verletzter Richtwert als schlechter */
const WORSE = 0.02;
const hintKey = (/** @type {Hints[number]} */ h) => `${h.key}:${h.kind}`;

/**
 * Rezept suchen. Mehrere Mischungen teilen sich die Futtermenge, jeder Bestandteil gehört zu einer von ihnen.
 * @param {{positions:PlanPosition[], replaces:string[], dmKg?:number, mixes:MixWish[], pasture?:NutritionPart, cow:import('./rationnutrients.js').Cow, milkCt:number|null,
 *   goal:import('./rationplan.js').PlanGoal, limits?:import('./amountlimits.js').FeedLimits, daily?:readonly import('./mixrules.js').FoodLimit[], feeds:Record<string, any>}} input
 *   daily: übliche Tagesmengen (`FOOD_LIMITS`), das Futter der übrigen Ration zählt mit
 *   replaces: Futtermittel am Trog, die wegfallen; dmKg: Menge aller Mischungen in kg TM je Tier und Tag, ohne Angabe so viel, wie wegfällt. Mehr oder weniger geht anteilig vom übrigen Trogfutter ab.
 * @returns {MixPlan}
 */
export function planMix(input) {
  const { positions, replaces, mixes, pasture, cow, milkCt, goal, limits = {}, daily = [], feeds } = input;
  const gone = (/** @type {PlanPosition} */ p) => p.place === 'mix' && replaces.includes(p.id);
  const freed = positions.reduce((s, p) => s + (gone(p) ? p.dmKg : 0), 0);
  const dmKg = input.dmKg ?? freed;
  const trough = positions.reduce((s, p) => s + (p.place === 'mix' && !gone(p) ? p.dmKg : 0), 0);
  const change = dmKg - freed;
  if (!(dmKg > 0) || !mixes.some((m) => m.components.length) || change > trough) return { status: 'none' };
  const factor = Math.abs(change) < 1e-9 ? 1 : (trough - change) / trough;
  const kept = positions.filter((p) => !gone(p)).map((p) => ({ p, f: p.place === 'mix' ? factor : 1 }));
  const pastureParts = pasture && pasture.dmKg > 0 ? [pasture] : [];
  const keep = [...kept.flatMap(({ p, f }) => p.parts.map((q) => ({ ...q, dmKg: q.dmKg * f }))), ...pastureParts];
  const wanted = mixes.flatMap((m) => m.components);
  const unknown = wanted.filter((c) => { const v = c.nutrients && valuesAtIntake(c.nutrients, 1); return !(c.dmFraction > 0) || v?.me === undefined || v.sidP === undefined; });
  if (unknown.length) return { status: 'nutrients', names: [...new Set(unknown.map((c) => c.name))] };

  const beforeParts = [...positions.flatMap((p) => p.parts), ...pastureParts];
  const sumCost = (/** @type {{p:PlanPosition, f:number}[]} */ list) => (list.some(({ p }) => p.eurPerKg === null) ? null : list.reduce((s, { p, f }) => s + p.dmKg * f * Number(p.eurPerKg), 0));
  const keepCost = sumCost(kept);

  // Kalk und Salz dürfen die Mischung nicht füllen: höchstens so viel, wie das übrige Futter offen lässt, mit etwas Luft für mehr Milch
  const milkNow = rationNutrition(beforeParts, { cow, lactating: true })?.milk?.kg ?? 0;
  const mineralCap = (/** @type {MixCandidate} */ c, /** @type {number} */ intake) => Math.max(0, ...Object.entries(mineralBasis(cow)).map(([key, [perDm, perMilk]]) => {
    const content = Number(/** @type {any} */ (c.nutrients?.values)?.[key] ?? 0);
    const have = keep.map((q) => /** @type {any} */ (q.nutrients?.values)?.[key]);
    // Fehlt ein Gehalt im übrigen Futter, wird der Richtwert nicht geprüft und nichts dafür eingeplant
    if (content < MAIN_ELEMENT || have.some((x) => x === undefined)) return 0;
    return (perDm * intake + perMilk * milkNow * MILK_ROOM - keep.reduce((s, q, i) => s + q.dmKg * have[i], 0)) / content;
  }));

  /** @typedef {{c:MixCandidate, min:number}[][]} Choice je Mischung die Bestandteile, die noch im Rennen sind, mit Mindestanteil in % */
  const solve = (/** @type {Choice} */ choice, relax = false) => {
    const list = choice.flatMap((mix, m) => mix.map((x) => ({ ...x, m })));
    const vars = list.map(({ c, m }) => /** @type {PlanPosition} */ ({ id: `${m}:${c.id}`, name: c.name, place: 'mix', dmKg: 1,
      eurPerKg: c.eurPerKg === null ? null : (c.eurPerKg + (mixes[m].surchargeEurPerKg ?? 0)) / c.dmFraction, parts: [{ key: c.feedId ?? c.id, name: c.name, dmKg: 1, nutrients: c.nutrients }] }));
    /** @param {number} intake @returns {Row[]} */
    const rows = (intake) => [
      { x: vars.map(() => 1), b: dmKg, eq: true },
      // Anteil an der FM der eigenen Mischung: xᵢ/TSᵢ ≤ Anteil · Σ xⱼ/TSⱼ
      ...list.flatMap((own, i) => {
        const line = (/** @type {number} */ share, /** @type {1|-1} */ sign) => list.map((o, j) => sign * ((i === j ? 1 : 0) - (o.m === own.m ? share / 100 : 0)) / o.c.dmFraction);
        const max = own.c.maxPercent ?? 100;
        return [...(isMineral(own.c) && !(own.min > 0) ? [{ x: list.map((_, j) => (i === j ? 1 : 0)), b: mineralCap(own.c, intake) }] : []), ...(max < 100 ? [{ x: line(max, 1), b: 0, about: /** @type {const} */ ({ type: 'share', name: own.c.name, kind: 'high' }) }] : []),
          ...(own.min > 0 ? [{ x: line(own.min, -1), b: 0, about: /** @type {const} */ ({ type: 'share', name: own.c.name, kind: 'low' }) }] : [])];
      }),
      // Eigene Höchstmengen der Gruppe zählen das Futter in der übrigen Ration mit
      ...Object.entries(limits).flatMap(([feedId, l]) => {
        if (l.max === undefined || !list.some(({ c }) => c.feedId === feedId)) return [];
        const max = l.unit === 'percent' ? (l.max / 100) * intake : l.unit === 'fm' ? l.max * (feeds[feedId]?.dmFraction ?? 0.88) : l.max;
        const have = keep.reduce((s, q) => s + (q.key === feedId ? q.dmKg : 0), 0);
        return [{ x: list.map(({ c }) => (c.feedId === feedId ? 1 : 0)), b: Math.max(0, max - have), about: /** @type {const} */ ({ type: 'limit', name: feeds[feedId]?.name ?? '', kind: 'high' }) }];
      }),
      ...dailyCaps(daily, feeds, intake).flatMap(({ limit, unit, max, amount }) => (!list.some(({ c }) => limit.re.test(c.name)) ? [] : [{ x: list.map(({ c }) => (limit.re.test(c.name) ? (unit === 'fm' ? 1 / c.dmFraction : 1) : 0)),
        b: Math.max(0, max - amount(keep)), about: /** @type {const} */ ({ type: 'daily', name: limit.name, kind: 'high' }) }])),
    ];
    const plan = optimizeRation({ positions, pasture, cow, milkCt, goal: !relax ? goal : milkCt !== null && vars.every((v) => v.eurPerKg !== null) ? 'iofc' : 'milk', step: 0, feeds, swap: { vars, keep, keepCostEur: keepCost ?? 0, rows, relax } });
    if (plan.status !== 'ok') return { plan };
    // Anteile in % der FM je Mischung
    const shares = choice.map((mix, m) => {
      const fm = mix.map(({ c }) => plan.amounts[`mix:${m}:${c.id}`] / c.dmFraction);
      const total = fm.reduce((s, x) => s + x, 0);
      return { dmKg: mix.reduce((s, { c }) => s + plan.amounts[`mix:${m}:${c.id}`], 0), percent: fm.map((x) => (total > 1e-9 ? (x / total) * 100 : 0)) };
    });
    return { plan, shares };
  };

  /** @type {Choice} */
  let choice = mixes.map((m) => m.components.map((c) => ({ c, min: c.minPercent ?? 0 })));
  let found = solve(choice);
  // Geht es innerhalb der Richtwerte nicht auf: so nah heran wie möglich
  const relax = found.plan.status === 'none';
  if (relax) found = solve(choice, true);
  // Krümel: den kleinsten weglassen und neu rechnen; geht es ohne ihn nicht auf, kommt er mit dem Mindestanteil hinein
  while (found.shares) {
    const shares = found.shares;
    const crumb = choice.flatMap((mix, m) => mix.map((x, i) => ({ m, i, x, percent: shares[m].percent[i] })))
      .filter(({ x, percent }) => !isMineral(x.c) && percent < MIN_COMPONENT_PERCENT - 1e-6 && x.min < Math.min(MIN_COMPONENT_PERCENT, percent + 1e-6))
      .sort((a, b) => a.percent - b.percent)[0];
    if (!crumb) break;
    const without = choice.map((mix, m) => mix.filter((_, i) => m !== crumb.m || i !== crumb.i));
    const next = solve(without, relax);
    if (next.shares) { choice = without; found = next; continue; }
    const raised = choice.map((mix, m) => mix.map((x, i) => (m === crumb.m && i === crumb.i ? { ...x, min: Math.min(MIN_COMPONENT_PERCENT, x.c.maxPercent ?? 100) } : x)));
    const forced = solve(raised, relax);
    if (!forced.shares) break;
    choice = raised; found = forced;
  }
  const { plan, shares } = found;
  if (plan.status !== 'ok' || !shares) return plan.status === 'ok' ? { status: 'none' } : plan;

  const evaluate = (/** @type {NutritionPart[]} */ parts, /** @type {number|null} */ costEur) => {
    const r = rationNutrition(parts, { cow, lactating: true });
    return r?.milk ? { milkKg: r.milk.kg, costEur, iofcEur: costEur === null || milkCt === null ? null : (r.milk.kg * milkCt) / 100 - costEur, hints: rationHints(r), distances: guideDistances(r), health: healthIndex(r) } : null;
  };
  const before = evaluate(beforeParts, sumCost(positions.map((p) => ({ p, f: 1 }))));
  const finish = (/** @type {number} */ digits) => {
    /** @type {NutritionPart[]} */
    const parts = [];
    let cost = keepCost;
    const recipes = mixes.flatMap((mix, m) => {
      if (!(shares[m].dmKg > 1e-6)) return [];
      const rows = choice[m].map(({ c, min }, i) => ({ c, min, max: c.maxPercent ?? 100, exact: shares[m].percent[i] })).filter((r) => r.exact > 0.005);
      const percent = roundShares(rows.map((r) => ({ ...r, digits: isMineral(r.c) ? 1 : digits, up: isMineral(r.c) })));
      // kg FM je kg TM der Mischung
      const dmPerFm = rows.reduce((s, r, i) => s + (percent[i] / 100) * r.c.dmFraction, 0);
      const fmKg = shares[m].dmKg / dmPerFm;
      rows.forEach((r, i) => parts.push({ key: r.c.feedId ?? r.c.id, name: r.c.name, dmKg: (fmKg * percent[i] * r.c.dmFraction) / 100, nutrients: r.c.nutrients }));
      const eurPerKg = rows.some((r) => r.c.eurPerKg === null) ? null : rows.reduce((s, r, i) => s + (percent[i] / 100) * Number(r.c.eurPerKg), 0) + (mix.surchargeEurPerKg ?? 0);
      cost = cost === null || eurPerKg === null ? null : cost + fmKg * eurPerKg;
      const components = rows.map((r, i) => ({ id: r.c.id, name: r.c.name, percent: percent[i] })).filter((x) => x.percent > 0).sort((a, b) => b.percent - a.percent);
      return [{ id: mix.id, name: mix.name, dmKg: shares[m].dmKg, fmKg, eurPerKg, components }];
    });
    const now = evaluate([...keep, ...parts], cost);
    return now && { recipes, now, unhealthy: !!before && !!healthEffect(now.health, before.health, cow.guide?.health.maxLoss)?.tooMuch, worse: now.hints.filter((h) => now.distances[hintKey(h)] > (before?.distances[hintKey(h)] ?? -WORSE) + WORSE) };
  };
  // Reißt erst das Runden eine Grenze, genauer runden
  const broken = (/** @type {NonNullable<ReturnType<typeof finish>>} */ x) => x.worse.length + Number(x.unhealthy);
  let result = finish(0);
  if (result && broken(result)) { const finer = finish(1); if (finer && broken(finer) < broken(result)) result = finer; }
  if (!before || !result) return { status: 'none' };
  return { status: broken(result) ? 'short' : 'ok', ...result, before, binding: plan.binding };
}

/**
 * Anteile runden, Summe 100. Der Rest geht an den größten Bestandteil, der noch Platz bis zu seiner Grenze hat.
 * @param {{exact:number, min:number, max:number, digits:number, up:boolean}[]} rows up: aufrunden, damit der Bedarf gedeckt bleibt
 * @returns {number[]}
 */
export function roundShares(rows) {
  const tidy = (/** @type {number} */ x) => Math.round(x * 10) / 10;
  const out = rows.map((r) => {
    const f = 10 ** r.digits;
    const x = (r.up ? Math.ceil(r.exact * f - 1e-6) : Math.round(r.exact * f)) / f;
    return Math.min(r.max, Math.max(r.min, x));
  });
  const order = rows.map((_, i) => i).sort((a, b) => Number(rows[a].up) - Number(rows[b].up) || rows[b].exact - rows[a].exact);
  let rest = 100 - out.reduce((s, x) => s + x, 0);
  for (const all of [true, false]) for (const i of order) {
    const room = rest > 0 ? rows[i].max - out[i] : rows[i].min - out[i];
    if (Math.abs(rest) < 1e-9 || (all && Math.abs(room) < Math.abs(rest))) continue;
    const step = rest > 0 ? Math.min(rest, room) : Math.max(rest, room);
    out[i] += step;
    rest -= step;
  }
  return out.map(tidy);
}

/**
 * Neues Mischfutter in die Ration eintragen: Es kommt mit gleicher TM an die Stelle der ersten ersetzten Position, die übrigen entfallen samt ihren Ladeschritten.
 * @param {any} ration @param {string[]} replaces @param {{id:string, dmFraction:number}} feed @param {Record<string, any>} feeds @param {{id:string, dmKg:number}[]} amounts Menge der ersetzten Futtermittel, kg TM je Tier
 */
export function applyMix(ration, replaces, feed, feeds, amounts) {
  const old = ration.items.filter((/** @type {any} */ i) => i.kind === 'feed' && i.amount.per !== 'mix1000' && replaces.includes(i.feedId));
  if (!old.length) return ration;
  const [first, ...rest] = old;
  const total = amounts.reduce((s, a) => s + (replaces.includes(a.id) ? a.dmKg : 0), 0);
  const same = old.filter((/** @type {any} */ i) => i.feedId === first.feedId);
  const own = Number(amounts.find((a) => a.id === first.feedId)?.dmKg);
  // Steht das erste Futter mehrmals da, zählt für die erste Position nur ihr Teil
  const firstDm = same.length === 1 ? own : (own * first.amount.value) / same.reduce((/** @type {number} */ s, /** @type {any} */ i) => s + i.amount.value, 0);
  const factor = (total / firstDm) * (first.amount.basis === 'fm' ? feeds[first.feedId].dmFraction / feed.dmFraction : 1);
  const value = first.amount.value * factor;
  const digits = value >= 100 ? 1 : value >= 10 ? 10 : 100;
  const gone = new Set(rest.map((/** @type {any} */ i) => i.id));
  const items = ration.items.filter((/** @type {any} */ i) => !gone.has(i.id)).map((/** @type {any} */ i) => (i.id === first.id ? { ...i, feedId: feed.id, amount: { ...i.amount, value: Math.round(value * digits) / digits } } : i));
  const steps = shrinkSteps(ration.sequence.steps.filter((/** @type {any} */ s) => s.kind !== 'load' || !gone.has(s.itemId)), new Map([[first.id, factor]]), Infinity);
  return { ...ration, items, sequence: { ...ration.sequence, steps } };
}
