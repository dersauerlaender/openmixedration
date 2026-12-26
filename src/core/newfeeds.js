// Neue Futtermittel aus der Futterwerttabelle: Was ändert sich, wenn ein Teil eines Futters am Trog ersetzt wird, und wie viel darf das neue höchstens kosten?

import { limitedFmKg } from './mixrules.js';
import { effectiveNutrients } from './nutrients.js';
import { rationHints, rationNutrition, valuesAtIntake } from './rationnutrients.js';
import { guideDistances } from './rationplan.js';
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

/** Nährstoffe wie nach dem Zuordnen am Futtermittel @param {FeedTableEntry} e */
export const entryNutrients = (e) => effectiveNutrients({ source: 'table', table: '', entryId: e.id, name: e.name, values: e.values }, undefined);

/** Futter der Ration, wenn `dmKg` von einem Trogfutter durch ein neues ersetzt sind @param {PlanPosition[]} positions @param {string} replaces @param {number} dmKg @param {NutritionPart} added @returns {NutritionPart[]} */
export function partsWithNewFeed(positions, replaces, dmKg, added) {
  return [...positions.flatMap((p) => (p.place === 'mix' && p.id === replaces ? p.parts.map((q) => ({ ...q, dmKg: q.dmKg * (1 - dmKg / p.dmKg) })) : p.parts)), added];
}

/**
 * @typedef {{id:string, name:string, dmFraction:number, milkKg:number, maxEurPerKg:number|null, worse:{key:string, kind:string}[], better:{key:string, kind:string}[], over?:string}} NewFeedResult
 *   milkKg: Änderung je Tier und Tag; maxEurPerKg: Preis je kg FM, bei dem der IOFC gleich bleibt, kann negativ sein, null = Preis fehlt; over: übliche Tagesmenge, die damit überschritten wäre
 */

/**
 * @param {{positions:PlanPosition[], replaces:string, dmKg:number, entries:FeedTableEntry[], pasture?:NutritionPart, cow:import('./rationnutrients.js').Cow, milkCt:number|null, daily?:readonly import('./mixrules.js').FoodLimit[], feeds:Record<string, any>}} input
 *   replaces: Futter am Trog, das weicht; dmKg: Menge in kg TM je Tier und Tag, höchstens so viel, wie davon in der Ration ist
 * @returns {{status:'ok', dmKg:number, feeds:NewFeedResult[]}|{status:'nutrients', names:string[]}|{status:'none'}} passende zuerst, darin nach Höchstpreis (ohne Preis nach Milch)
 */
export function rankNewFeeds({ positions, replaces, dmKg, entries, pasture, cow, milkCt, daily = [], feeds }) {
  const old = positions.find((p) => p.place === 'mix' && p.id === replaces);
  if (!old || !(dmKg > 0)) return { status: 'none' };
  const amount = Math.min(dmKg, old.dmKg);
  const grazing = pasture && pasture.dmKg > 0 ? [pasture] : [];
  const evaluate = (/** @type {NutritionPart[]} */ parts) => rationNutrition(parts, { cow, lactating: true });
  const now = evaluate([...positions.flatMap((p) => p.parts), ...grazing]);
  if (!now) return { status: 'none' };
  if (!now.milk) return { status: 'nutrients', names: [...new Set(now.unknown.map((u) => u.name))] };
  const milkNow = now.milk.kg;
  const far = guideDistances(now);
  const { eurPerKg } = old;
  const list = entries.flatMap((e) => {
    const nutrients = entryNutrients(e);
    const dmFraction = Number(e.dmFraction);
    if (!nutrients || !(dmFraction > 0) || valuesAtIntake(nutrients, 1).me === undefined) return [];
    const parts = [...partsWithNewFeed(positions, replaces, amount, { key: `@new:${e.id}`, name: e.name, dmKg: amount, nutrients }), ...grazing];
    const r = evaluate(parts);
    if (!r?.milk) return [];
    const milkKg = r.milk.kg - milkNow;
    const near = guideDistances(r);
    const key = (/** @type {{key:string, kind:string}} */ h) => `${h.key}:${h.kind}`;
    const over = daily.find((l) => l.maxFmKg !== undefined && l.re.test(e.name) && limitedFmKg(l, parts, { ...feeds, [`@new:${e.id}`]: { dmFraction } }) > l.maxFmKg + 1e-9);
    /** @type {NewFeedResult} */
    const out = { id: e.id, name: e.name, dmFraction, milkKg,
      // Gleicher IOFC: eingespartes Futter plus Wert der Milch, umgelegt auf die neue Menge
      maxEurPerKg: eurPerKg === null || milkCt === null ? null : (eurPerKg + (milkKg * milkCt) / 100 / amount) * dmFraction,
      worse: rationHints(r).filter((h) => near[key(h)] > (far[key(h)] ?? -WORSE) + WORSE), better: rationHints(now).filter((h) => near[key(h)] === undefined), ...(over ? { over: over.name } : {}) };
    return [out];
  });
  const fits = (/** @type {NewFeedResult} */ x) => Number(!x.worse.length && !x.over);
  const value = (/** @type {NewFeedResult} */ x) => (x.maxEurPerKg === null ? x.milkKg : x.maxEurPerKg / x.dmFraction);
  return { status: 'ok', dmKg: amount, feeds: list.sort((a, b) => fits(b) - fits(a) || value(b) - value(a)) };
}

/**
 * Neues Futter in die Ration eintragen: Das alte wird um dieselbe TM kleiner oder entfällt, das neue kommt als eigene Position direkt dahinter. Die Ladeschritte ergänzt `syncSequence`.
 * @param {any} ration @param {string} replaces @param {number} dmKg @param {number} oldDmKg Menge des alten Futters, kg TM je Tier @param {{id:string, dmFraction:number}} feed @param {string} itemId
 */
export function applyNewFeed(ration, replaces, dmKg, oldDmKg, feed, itemId) {
  const old = ration.items.filter((/** @type {any} */ i) => i.kind === 'feed' && i.feedId === replaces && i.amount.per !== 'mix1000');
  if (!old.length) return ration;
  const left = Math.max(0, 1 - dmKg / oldDmKg);
  const round = (/** @type {number} */ x) => { const f = x >= 100 ? 1 : x >= 10 ? 10 : 100; return Math.round(x * f) / f; };
  const ids = new Set(old.map((/** @type {any} */ i) => i.id));
  const added = { kind: 'feed', id: itemId, feedId: feed.id, amount: { value: round(dmKg / feed.dmFraction), basis: 'fm', per: 'animal' } };
  const items = ration.items.flatMap((/** @type {any} */ i) => {
    if (!ids.has(i.id)) return [i];
    const kept = left > 1e-6 ? [{ ...i, amount: { ...i.amount, value: round(i.amount.value * left) } }] : [];
    return i.id === old.at(-1).id ? [...kept, added] : kept;
  });
  return { ...ration, items, sequence: { ...ration.sequence, steps: shrinkSteps(ration.sequence.steps, new Map([...ids].map((id) => [id, left]))) } };
}
