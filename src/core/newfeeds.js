// Futter am Trog ersetzen und einzelne Futtermittel prüfen: Was ändert sich, welche Menge passt, und wie viel darf ein Futter höchstens kosten? Eigene Futtermittel und Einträge der Futterwerttabelle.

import { healthEffect, healthIndex } from './healthindex.js';
import { dailyCaps } from './mixrules.js';
import { effectiveNutrients } from './nutrients.js';
import { intakeGaps, isForage, rationHints, rationNutrition, valuesAtIntake } from './rationnutrients.js';
import { guideDistances, optimizeRation } from './rationplan.js';
import { shrinkSteps } from './rationmix.js';

/** @typedef {import('./feedtable.js').FeedTableEntry} FeedTableEntry */
/** @typedef {import('./rationplan.js').PlanPosition} PlanPosition */
/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */

/** Erst ein größerer Abstand zu einem schon verletzten Richtwert zählt als schlechter */
const WORSE = 0.02;

/**
 * Einträge, die als Handelsfutter in Frage kommen: Kraft- und Saftfutter mit Energie und Eiweiß. Ohne Grobfutter, Harnstoff, reine Fette, Glycerin und die Spielarten nach
 * Pansenstabilität (Annahmen, die der Händler belegen müsste).
 * @param {FeedTableEntry[]} entries
 */
export const tradeFeeds = (entries) => entries.filter((e) => {
  const v = e.values;
  return (v.passageRate ?? 0) >= 2.75 && v.me !== undefined && v.sidP !== undefined && Number(e.dmFraction) > 0 && (v.cp ?? 0) > 0 && (v.cp ?? 0) <= 1000 && (v.fat ?? 0) < 900 && !/(hoch|höher\w*|mittel|wenig\w*|niedriger\w*|sehr)\s*(pansen)?stabil/i.test(e.name);
});

/** Grobfutter der Tabelle, das man zukaufen kann: siliert oder trocken, kein Frischfutter @param {FeedTableEntry[]} entries */
export const roughFeeds = (entries) => entries.filter((e) => isForage(e.values) && e.conservation !== 'frisch' && e.values.me !== undefined && e.values.sidP !== undefined && Number(e.dmFraction) > 0);

/** Nährstoffe wie nach dem Zuordnen am Futtermittel @param {FeedTableEntry} e */
export const entryNutrients = (e) => effectiveNutrients({ source: 'table', table: '', entryId: e.id, name: e.name, values: e.values }, undefined);

/** Futter der Ration, wenn `dmKg` von einem Trogfutter durch ein neues ersetzt sind @param {PlanPosition[]} positions @param {string} replaces @param {number} dmKg @param {NutritionPart} added @returns {NutritionPart[]} */
export function partsWithNewFeed(positions, replaces, dmKg, added) {
  return [...positions.flatMap((p) => (p.place === 'mix' && p.id === replaces ? p.parts.map((q) => ({ ...q, dmKg: q.dmKg * (1 - dmKg / p.dmKg) })) : p.parts)), added];
}

/**
 * @typedef {{id:string, name:string, dmFraction:number, nutrients?:import('./rationnutrients.js').Effective, eurPerKg:number|null}} Candidate Futter, das hinein könnte; eurPerKg je kg TM
 * @typedef {{positions:PlanPosition[], pasture?:NutritionPart, cow:import('./rationnutrients.js').Cow, milkCt:number|null, daily?:readonly import('./mixrules.js').FoodLimit[], limits?:import('./amountlimits.js').FeedLimits, feeds:Record<string, any>}} SwapBase
 *   daily: übliche Tagesmengen; limits: eigene Höchstmengen der Gruppe
 * @typedef {{id:string, name:string, dmFraction:number, milkKg:number, maxEurPerKg:number|null, gainEur:number|null, worse:{key:string, kind:string}[], better:{key:string, kind:string}[], health?:number, unhealthy?:true, over?:string, overMaker?:boolean, uncorrected?:true}} NewFeedResult
 *   milkKg: Änderung je Tier und Tag; maxEurPerKg: Preis je kg FM, bei dem es so gut ist wie `reference`, kann negativ sein, null = nicht zu rechnen; gainEur: Vorteil je Tier und Tag gegenüber `reference`, nur mit Preis;
 *   health: Änderung des Gesundheitsindex in Punkten, ohne Angabe nicht vergleichbar; unhealthy: er sinkt weiter als erlaubt;
 *   over: Tagesmenge, die damit überschritten wäre; overMaker: es ist die Grenze laut Hersteller; uncorrected: Energie oder Eiweiß ohne Rücksicht auf die Höhe der Futteraufnahme gerechnet, weil Angaben fehlen
 */

/** Hält Richtwerte, Höchstmengen und die Grenze beim Gesundheitsindex ein? @param {{worse:any[], over?:string, unhealthy?:boolean}} x */
export const feedFits = (x) => !x.worse.length && !x.over && !x.unhealthy;

/** Eintrag der Tabelle als Futter @param {FeedTableEntry} e @param {number|null} [eurPerKgFm] @returns {Candidate} */
export const tableCandidate = (e, eurPerKgFm = null) => ({ id: `@new:${e.id}`, name: e.name, dmFraction: Number(e.dmFraction), nutrients: entryNutrients(e), eurPerKg: eurPerKgFm === null ? null : eurPerKgFm / Number(e.dmFraction) });

const partOf = (/** @type {Candidate} */ c, /** @type {number} */ dmKg) => ({ key: c.id, name: c.name, dmKg, nutrients: c.nutrients });
const usable = (/** @type {Candidate} */ c) => { const v = c.nutrients && valuesAtIntake(c.nutrients, 1); return c.dmFraction > 0 && v?.me !== undefined && v.sidP !== undefined; };
const hintKey = (/** @type {{key:string, kind:string}} */ h) => `${h.key}:${h.kind}`;

/**
 * Tagesmengen, eigene Höchstmengen und Grenzen laut Hersteller als lineare Grenzen. Was die Ration heute schon überschreitet, darf so bleiben, aber nicht mehr werden.
 * @param {SwapBase} base @param {Candidate[]} candidates @param {number} intake
 * @returns {{name:string, type:'daily'|'limit'|'maker', max:number, amount:(parts:NutritionPart[]) => number}[]}
 */
function amountCaps({ positions, daily = [], limits = {}, feeds }, candidates, intake) {
  const all = { ...feeds, ...Object.fromEntries(candidates.map((c) => [c.id, { ...feeds[c.id], dmFraction: c.dmFraction }])) };
  const today = positions.flatMap((p) => p.parts);
  const caps = [...dailyCaps(daily, all, intake).map(({ limit, max, amount }) => ({ name: limit.name, type: /** @type {const} */ ('daily'), max, amount })),
    ...Object.entries(limits).flatMap(([id, l]) => (l.max === undefined ? [] : [{ name: feeds[id]?.name ?? '', type: /** @type {const} */ ('limit'), max: l.unit === 'percent' ? (l.max / 100) * intake : l.max,
      amount: (/** @type {NutritionPart[]} */ parts) => parts.reduce((s, p) => s + (p.key === id ? p.dmKg / (l.unit === 'fm' ? all[id]?.dmFraction || 0.88 : 1) : 0), 0) }])),
    ...makerCaps([...today, ...candidates.map((c) => partOf(c, 0))], intake)];
  return caps.map((c) => ({ ...c, max: Math.max(c.max, c.amount(today)) }));
}

/** Grenzen laut Hersteller in kg TM, je Futter die strengste @param {NutritionPart[]} parts @param {number} intake */
function makerCaps(parts, intake) {
  /** @type {Map<string, {name:string, max:number}>} */
  const caps = new Map();
  for (const { key, name, nutrients } of parts) {
    const { maxPercent, maxDmKg } = nutrients?.maker ?? {};
    const max = Math.min(maxPercent === undefined ? Infinity : (maxPercent / 100) * intake, maxDmKg ?? Infinity, caps.get(key)?.max ?? Infinity);
    if (max < Infinity) caps.set(key, { name, max });
  }
  return [...caps].map(([key, { name, max }]) => ({ name, type: /** @type {const} */ ('maker'), max, amount: (/** @type {NutritionPart[]} */ list) => list.reduce((s, p) => s + (p.key === key ? p.dmKg : 0), 0) }));
}

/** Ration jetzt und Bewertung einer geänderten @param {SwapBase} base */
function assess({ positions, pasture, cow }) {
  const grazing = pasture && pasture.dmKg > 0 ? [pasture] : [];
  const evaluate = (/** @type {NutritionPart[]} */ parts) => rationNutrition([...parts, ...grazing], { cow, lactating: true });
  const now = evaluate(positions.flatMap((p) => p.parts));
  const far = now?.milk ? guideDistances(now) : {};
  /** Richtwerte, die neu verletzt oder weiter verfehlt werden @param {NonNullable<typeof now>} r */
  const worse = (r) => { const near = guideDistances(r); return rationHints(r).filter((h) => near[hintKey(h)] > (far[hintKey(h)] ?? -WORSE) + WORSE); };
  const index = now && healthIndex(now);
  /** Wirkung auf den Gesundheitsindex @param {NonNullable<typeof now>} r */
  const health = (r) => (index ? healthEffect(healthIndex(r), index, cow.guide?.health.maxLoss) : undefined);
  return { grazing, evaluate, now, worse, health };
}

/**
 * Ersatz für einen Teil eines Trogfutters, jeder für sich.
 * @param {SwapBase & {replaces:string, dmKg:number, entries?:FeedTableEntry[], candidates?:Candidate[]}} input
 *   replaces: Futter am Trog, das weicht; dmKg: Menge in kg TM je Tier und Tag, höchstens so viel, wie davon in der Ration ist
 * @returns {{status:'ok', dmKg:number, reference:{id:string, name:string}|null, feeds:NewFeedResult[]}|{status:'nutrients', names:string[]}|{status:'none'}} passende zuerst, darin nach Höchstpreis (ohne Preis nach Milch).
 *   reference: null = Vergleich mit der Ration heute; hat das weichende Futter keinen Preis, der beste Ersatz mit Preis
 */
export function rankNewFeeds(input) {
  const { positions, replaces, dmKg, milkCt } = input;
  const old = positions.find((p) => p.place === 'mix' && p.id === replaces);
  if (!old || !(dmKg > 0)) return { status: 'none' };
  const amount = Math.min(dmKg, old.dmKg);
  const { evaluate, now, worse, health } = assess(input);
  if (!now) return { status: 'none' };
  if (!now.milk) return { status: 'nutrients', names: [...new Set(now.unknown.map((u) => u.name))] };
  const milkNow = now.milk.kg;
  const candidates = [...(input.candidates ?? []), ...(input.entries ?? []).map((e) => tableCandidate(e))].filter((c) => c.id !== replaces && usable(c));
  const caps = amountCaps(input, candidates, now.dmKg);
  const list = candidates.flatMap((c) => {
    const parts = partsWithNewFeed(positions, replaces, amount, partOf(c, amount));
    const r = evaluate(parts);
    if (!r?.milk) return [];
    const milkKg = r.milk.kg - milkNow;
    const over = caps.find((l) => l.amount([partOf(c, 1)]) > 0 && l.amount(parts) > l.max + 1e-9);
    const near = guideDistances(r);
    const gaps = c.nutrients ? intakeGaps(c.nutrients, r.fan) : {};
    const effect = health(r);
    return [{ c, milkKg, ...(effect ? { health: effect.change } : {}), ...(effect?.tooMuch ? { unhealthy: /** @type {const} */ (true) } : {}), ...(gaps.me || gaps.sidP ? { uncorrected: /** @type {const} */ (true) } : {}), worse: worse(r), better: rationHints(now).filter((h) => near[hintKey(h)] === undefined), ...(over ? { over: over.name, ...(over.type === 'maker' ? { overMaker: true } : {}) } : {}) }];
  });
  const value = milkCt === null ? null : milkCt / 100;
  /** Ertrag ohne das eingesparte Futter @param {typeof list[number]} x */
  const net = (x) => x.milkKg * Number(value) - amount * Number(x.c.eurPerKg);
  const fits = feedFits;
  // Ohne Preis für das weichende Futter zählt der Abstand zum besten Ersatz mit Preis
  const best = old.eurPerKg === null && value !== null ? list.filter((x) => fits(x) && x.c.eurPerKg !== null).sort((a, b) => net(b) - net(a))[0] : undefined;
  const zero = value === null ? null : old.eurPerKg !== null ? -amount * old.eurPerKg : best ? net(best) : null;
  /** @type {NewFeedResult[]} */
  const out = list.map(({ c, ...x }) => ({ id: c.id, name: c.name, dmFraction: c.dmFraction, ...x,
    maxEurPerKg: zero === null ? null : ((x.milkKg * Number(value) - zero) / amount) * c.dmFraction,
    gainEur: zero === null || c.eurPerKg === null ? null : net({ c, ...x }) - zero }));
  const rank = (/** @type {NewFeedResult} */ x) => (x.maxEurPerKg === null ? x.milkKg : x.maxEurPerKg / x.dmFraction);
  return { status: 'ok', dmKg: amount, reference: best ? { id: best.c.id, name: best.c.name } : null, feeds: out.sort((a, b) => Number(fits(b)) - Number(fits(a)) || rank(b) - rank(a)) };
}

/** Kleinere Mengen lohnen als eigener Bestandteil nicht, kg TM je Tier und Tag */
export const MIN_SWAP_DM = 0.2;

/** Optimierer mit festen und freien Futtern am Trog: `free` in kg TM, `keep` bleibt @param {SwapBase} base @param {Candidate[]} free @param {NutritionPart[]} keep @param {import('./rationplan.js').Row[]} rows @param {{relax?:boolean, maxLoss?:number, intake:number, parts?:Map<string, NutritionPart[]>}} o maxLoss: abweichende Grenze beim Gesundheitsindex */
function solve(base, free, keep, rows, { relax = false, maxLoss, intake, parts = new Map() }) {
  const { positions, pasture, cow, milkCt, feeds } = base;
  const vars = free.map((c) => /** @type {PlanPosition} */ ({ id: c.id, name: c.name, place: 'mix', dmKg: 1, eurPerKg: c.eurPerKg, parts: parts.get(c.id) ?? [partOf(c, 1)] }));
  const priced = milkCt !== null && vars.every((v) => v.eurPerKg !== null);
  const caps = amountCaps(base, free, intake);
  const capRows = caps.flatMap((l) => {
    const x = vars.map((v) => l.amount(v.parts));
    return x.some((v) => v > 0) ? [{ x, b: Math.max(0, l.max - l.amount(keep)), about: /** @type {const} */ ({ type: l.type, name: l.name, kind: 'high' }) }] : [];
  });
  const plan = optimizeRation({ positions, pasture, cow, milkCt, goal: priced ? 'iofc' : 'milk', step: 0, feeds, ...(maxLoss === undefined ? {} : { maxLoss }), swap: { vars, keep: [...keep, ...(pasture && pasture.dmKg > 0 ? [pasture] : [])], keepCostEur: 0, rows: () => [...rows, ...capRows], relax } });
  if (plan.status !== 'ok') return null;
  const amounts = free.map((c) => plan.amounts[`mix:${c.id}`]);
  return { amounts, parts: [...keep, ...vars.flatMap((v, i) => v.parts.map((q) => ({ ...q, dmKg: q.dmKg * amounts[i] })))], binding: plan.binding };
}

/**
 * Bester Ersatz aus mehreren Futtern zusammen, nur Futter mit Preis und innerhalb aller Richtwerte.
 * @param {SwapBase & {replaces:string, dmKg:number, candidates:Candidate[]}} input
 * @returns {{components:{id:string, name:string, dmKg:number}[], milkKg:number, netEur:number}|null} netEur: Milch minus Futter gegenüber heute, ohne das eingesparte Futter; vergleichbar mit einzelnen Futtern über denselben Bezug
 */
export function bestCombination(input) {
  const { positions, replaces, milkCt } = input;
  const old = positions.find((p) => p.place === 'mix' && p.id === replaces);
  const { evaluate, now, worse, health } = assess(input);
  if (!old || !now?.milk || milkCt === null || !(input.dmKg > 0)) return null;
  const dmKg = Math.min(input.dmKg, old.dmKg);
  const keep = positions.flatMap((p) => (p === old ? p.parts.map((q) => ({ ...q, dmKg: q.dmKg * (1 - dmKg / old.dmKg) })) : p.parts));
  let free = input.candidates.filter((c) => c.id !== replaces && c.eurPerKg !== null && usable(c));
  while (free.length > 1) {
    const found = solve(input, free, keep, [{ x: free.map(() => 1), b: dmKg, eq: true }], { intake: now.dmKg });
    if (!found) return null;
    // Kleinstmengen weglassen und neu rechnen; nicht gebrauchte Futter fallen gleich mit heraus
    const small = Math.min(...found.amounts.filter((x) => x > 1e-6));
    if (small < Math.min(MIN_SWAP_DM, dmKg / 3)) { free = free.filter((_, i) => found.amounts[i] > small + 1e-9); continue; }
    const used = free.flatMap((c, i) => (found.amounts[i] > 1e-6 ? [{ c, dmKg: found.amounts[i] }] : []));
    const r = evaluate(found.parts);
    if (used.length < 2 || !r?.milk || worse(r).length || health(r)?.tooMuch) return null;
    const milkKg = r.milk.kg - now.milk.kg;
    return { components: used.map((u) => ({ id: u.c.id, name: u.c.name, dmKg: u.dmKg })).sort((a, b) => b.dmKg - a.dmKg), milkKg, netEur: (milkKg * milkCt) / 100 - used.reduce((s, u) => s + u.dmKg * Number(u.c.eurPerKg), 0) };
  }
  return null;
}

/** So nah am höchsten Höchstpreis gilt eine größere Menge noch als gleich gut */
const PRICE_NEAR = 0.95;

/**
 * @typedef {{dmKg:number, milkKg:number, maxEurPerKg:number|null, gainEur:number|null, health?:number, amounts:Record<string, number>}} CheckRow
 *   dmKg: Menge des neuen Futters; milkKg: gegenüber heute; maxEurPerKg: je kg FM; gainEur: mit Preis, gegenüber der besten Ration ohne das Futter; amounts: kg TM aller beweglichen Trogfutter und des neuen
 * @typedef {{status:'ok', rows:CheckRow[], best:number, baseGainEur:number|null, fixed:string[], stop:{type:'step'}|{type:'health'}|{type:'amount', name:string, maker?:boolean}|{type:'guide', hints:{key:string, kind:string}[]}|null}
 *   |{status:'nutrients', names:string[]}|{status:'unfit', stop:NonNullable<Extract<CheckResult, {status:'ok'}>['stop']>}|{status:'none'}} CheckResult
 *   best: Zeile mit der passenden Menge, −1 = lohnt sich zum Preis nicht; baseGainEur: was schon das Verschieben ohne neues Futter bringt; fixed: Futter ohne Preis, die deshalb gleich bleiben; stop: warum mehr nicht geht
 */

/**
 * Ein Futter prüfen: Für steigende Mengen verteilt der Optimierer das übrige Trogfutter neu. Der Höchstpreis vergleicht mit der besten Ration ohne das Futter bei gleichem Spielraum, damit er nicht mitbezahlt, was auch so ginge.
 * @param {SwapBase & {candidate:Candidate, step:number, most?:Record<string, number>}} input step: größte Änderung je Trogfutter, 0,2 = 20 %; most: höchstens dieses Vielfache der jetzigen Menge, z. B. wegen des Vorrats
 * @returns {CheckResult}
 */
export function checkFeed(input) {
  const { positions, candidate, step, milkCt, most = {} } = input;
  const { evaluate, now, worse, health } = assess(input);
  if (!now) return { status: 'none' };
  if (!now.milk) return { status: 'nutrients', names: [...new Set(now.unknown.map((u) => u.name))] };
  if (!usable(candidate)) return { status: 'nutrients', names: [candidate.name] };
  const milkNow = now.milk.kg;
  const loose = positions.filter((p) => p.place === 'mix' && !p.fixed && p.dmKg >= now.dmKg * 0.01 && p.id !== candidate.id);
  const withPrice = loose.filter((p) => p.eurPerKg !== null);
  // Höchstpreis nur, wenn sich Futter mit Preis verschieben lässt; sonst zählt die Milch
  const pricing = milkCt !== null && withPrice.length > 0;
  const moving = pricing ? withPrice : loose;
  if (!moving.length) return { status: 'none' };
  const sum = moving.reduce((s, p) => s + p.dmKg, 0);
  const keep = positions.filter((p) => !moving.includes(p)).flatMap((p) => p.parts);
  const unit = new Map(moving.map((p) => [p.id, p.parts.map((q) => ({ ...q, dmKg: q.dmKg / p.dmKg }))]));
  const free = moving.map((p) => /** @type {Candidate} */ ({ id: p.id, name: p.name, dmFraction: input.feeds[p.id]?.dmFraction ?? 0.88, eurPerKg: pricing ? p.eurPerKg : null }));
  const at = (/** @type {number} */ dmKg, relax = false, /** @type {number|undefined} */ maxLoss = undefined) => {
    const all = dmKg > 0 ? [...free, { ...candidate, eurPerKg: pricing ? 0 : null }] : free;
    const only = (/** @type {number} */ i, /** @type {1|-1} */ sign) => all.map((_, j) => (i === j ? sign : 0));
    const rows = [{ x: all.map(() => 1), b: sum, eq: true }, ...moving.flatMap((p, i) => [{ x: only(i, 1), b: p.dmKg * Math.min(1 + step, most[p.id] ?? Infinity) }, { x: only(i, -1), b: -p.dmKg * (1 - step) }]), ...(dmKg > 0 ? [{ x: only(free.length, 1), b: dmKg, eq: true }] : [])];
    const found = solve(input, all, keep, rows, { relax, maxLoss, intake: now.dmKg, parts: unit });
    const r = found && evaluate(found.parts);
    if (!found || !r?.milk) return null;
    const cost = pricing ? moving.reduce((s, p, i) => s + found.amounts[i] * Number(p.eurPerKg), 0) : 0;
    return { milkKg: r.milk.kg, net: (r.milk.kg * (milkCt ?? 0)) / 100 - cost, worse: worse(r), health: health(r), amounts: Object.fromEntries(all.map((c, i) => [c.id, found.amounts[i]])) };
  };
  const base = at(0);
  if (!base) return { status: 'none' };
  const room = sum * step;
  const caps = amountCaps(input, [candidate], now.dmKg);
  const pace = room >= 2 ? 0.5 : 0.25;
  /** @type {CheckRow[]} */
  const rows = [];
  /** @type {Extract<CheckResult, {status:'ok'}>['stop']} */
  let stop = null;
  for (let k = 1; !stop; k += 1) {
    const dmKg = k * pace;
    if (dmKg > room + 1e-9) { stop = { type: 'step' }; break; }
    const over = caps.find((l) => { const own = l.amount([partOf(candidate, dmKg)]); return own > 0 && own + l.amount(keep) > l.max + 1e-9; });
    if (over) { stop = { type: 'amount', name: over.name, ...(over.type === 'maker' ? { maker: true } : {}) }; break; }
    const r = at(dmKg);
    // Ginge es ohne die Grenze beim Gesundheitsindex?
    if (!r) { const free = at(dmKg, false, 100); if (free && !free.worse.length) { stop = { type: 'health' }; break; } }
    if (!r || r.worse.length) { stop = { type: 'guide', hints: (r ?? at(dmKg, true))?.worse ?? [] }; break; }
    const perKg = pricing ? (r.net - base.net) / dmKg : null;
    rows.push({ dmKg, milkKg: r.milkKg - milkNow, maxEurPerKg: perKg === null ? null : perKg * candidate.dmFraction, gainEur: perKg === null || candidate.eurPerKg === null ? null : dmKg * (perKg - candidate.eurPerKg), ...(r.health ? { health: r.health.change } : {}), amounts: r.amounts });
  }
  if (!rows.length) return { status: 'unfit', stop: /** @type {NonNullable<typeof stop>} */ (stop) };
  const top = (/** @type {(r:CheckRow) => number} */ of) => rows.reduce((b, r, i) => (of(r) > of(rows[b]) + 1e-9 ? i : b), 0);
  let best;
  if (!pricing) best = top((r) => r.milkKg);
  else if (candidate.eurPerKg !== null) { best = top((r) => Number(r.gainEur)); if (Number(rows[best].gainEur) < 0.005) best = -1; } else {
    const highest = Number(rows[top((r) => Number(r.maxEurPerKg))].maxEurPerKg);
    best = highest <= 0 ? 0 : rows.findLastIndex((r) => Number(r.maxEurPerKg) >= highest * PRICE_NEAR);
  }
  const costNow = moving.reduce((s, p) => s + p.dmKg * Number(p.eurPerKg), 0);
  return { status: 'ok', rows, best, baseGainEur: pricing ? base.net - ((milkNow * Number(milkCt)) / 100 - costNow) : null, fixed: pricing ? loose.filter((p) => p.eurPerKg === null).map((p) => p.name) : [], stop };
}

/**
 * Neue Mengen am Trog eintragen: Vorhandene Positionen ändern sich im Verhältnis, Futter mit 0 entfällt, neues kommt als eigene Position dazu. Die Ladeschritte ergänzt `syncSequence`.
 * @param {any} ration @param {Record<string, number>} now kg TM je Tier @param {Record<string, number>} next nur geänderte und neue Futtermittel @param {Record<string, any>} feeds auch die neuen @param {() => string} newId @param {string} [after] neue Positionen hinter diesem Futtermittel, sonst am Ende
 */
export function applyTroughAmounts(ration, now, next, feeds, newId, after) {
  const round = (/** @type {number} */ x) => { const f = x >= 100 ? 1 : x >= 10 ? 10 : 100; return Math.round(x * f) / f; };
  const mine = (/** @type {any} */ i) => i.kind === 'feed' && i.amount.per !== 'mix1000' && next[i.feedId] !== undefined && now[i.feedId] > 0;
  const present = new Set(ration.items.filter(mine).map((/** @type {any} */ i) => i.feedId));
  const added = Object.entries(next).filter(([id, dmKg]) => !present.has(id) && dmKg > 1e-6).map(([id, dmKg]) => ({ kind: 'feed', id: newId(), feedId: id, amount: { value: round(dmKg / feeds[id].dmFraction), basis: 'fm', per: 'animal' } }));
  const place = ration.items.findLastIndex((/** @type {any} */ i) => i.kind === 'feed' && i.feedId === after);
  /** @type {Map<string, number>} */
  const ratio = new Map();
  const items = ration.items.flatMap((/** @type {any} */ i, /** @type {number} */ index) => {
    const extra = index === place ? added : [];
    if (!mine(i)) return [i, ...extra];
    const f = Math.max(0, next[i.feedId] / now[i.feedId]);
    ratio.set(i.id, f);
    return f > 1e-6 ? [Math.abs(f - 1) < 1e-4 ? i : { ...i, amount: { ...i.amount, value: round(i.amount.value * f) } }, ...extra] : extra;
  });
  return { ...ration, items: place < 0 ? [...items, ...added] : items, sequence: { ...ration.sequence, steps: shrinkSteps(ration.sequence.steps, ratio, Infinity) } };
}

/** Ein Futter teilweise oder ganz durch ein anderes ersetzen @param {any} ration @param {string} replaces @param {number} dmKg @param {number} oldDmKg Menge des alten Futters, kg TM je Tier @param {{id:string, dmFraction:number}} feed @param {string} itemId */
export const applyNewFeed = (ration, replaces, dmKg, oldDmKg, feed, itemId) => (ration.items.some((/** @type {any} */ i) => i.kind === 'feed' && i.feedId === replaces && i.amount.per !== 'mix1000')
  ? applyTroughAmounts(ration, { [replaces]: oldDmKg }, { [replaces]: Math.max(0, oldDmKg - dmKg), [feed.id]: dmKg }, { [feed.id]: feed }, () => itemId, replaces) : ration);
