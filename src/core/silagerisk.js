// Was von der Milch bleibt, wenn die Silage schlechter ist als angenommen. Gefüttert wird dieselbe Menge FM.

import { PASTURE_ID } from './nutrients.js';
import { rationHints, rationNutrition } from './rationnutrients.js';

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */

/** Darunter gilt ein Futter als feucht (Silage, Pressschnitzel, Biertreber) */
export const WET_FEED_DM = 0.6;
/** So viel weniger TS-Gehalt und Verdaulichkeit der organischen Masse (Prozentpunkte) rechnet die Vorsicht */
export const WORSE_DM = 0.02;
export const WORSE_OMD = 3;

/** Dasselbe Futter schlechter verdaulich: weniger Energie und weniger Eiweiß aus den Mikroben @param {NutritionPart['nutrients']} n @returns {NutritionPart['nutrients']} ohne Angabe zur Verdaulichkeit unverändert */
export function lessDigestible(n) {
  const v = n?.values;
  if (!n || v?.omd === undefined || v.ash === undefined || v.ge === undefined) return n;
  const organic = 1000 - v.ash;
  // Ableitung der Schätzformeln nach GfE 2023 nach der Verdaulichkeit, damit gemessene Werte maßgeblich bleiben
  const me = v.me === undefined ? {} : { me: v.me - (WORSE_OMD * v.ge) / 100 + (WORSE_OMD * 0.014 * organic) / 1000 };
  const sidP = v.sidP === undefined ? {} : { sidP: v.sidP - ((organic * WORSE_OMD) / 100) * 0.15 * 0.78 * 0.85 };
  return { ...n, values: { ...v, omd: v.omd - WORSE_OMD, ...me, ...sidP } };
}

/**
 * Geschätzte Milch bei schlechterer Silage, je Tier und Tag
 * @param {NutritionPart[]} parts @param {Record<string, any>} feeds Futtermittel mit TS-Gehalt @param {import('./rationnutrients.js').Cow} cow
 * @returns {{names:string[], unknown:string[], milkKg:number, cases:{key:'dm'|'quality'|'both', milkKg:number, hints:string[]}[]}|null} null ohne feuchtes Futter oder ohne Milchschätzung
 *   unknown: feuchtes Futter ohne Angabe zur Verdaulichkeit, dann fehlen die Fälle „quality“ und „both“; hints: zusätzlich außerhalb der Richtwerte, `Stoff:low` oder `Stoff:high`
 */
export function silageRisk(parts, feeds, cow) {
  const isWet = (/** @type {NutritionPart} */ p) => p.key !== PASTURE_ID && p.dmKg > 0 && feeds[p.key]?.dmFraction > WORSE_DM && feeds[p.key].dmFraction < WET_FEED_DM;
  const wet = parts.filter(isWet);
  const base = rationNutrition(parts, { cow, lactating: true });
  if (!wet.length || !base?.milk) return null;
  const known = new Set(rationHints(base).map((h) => `${h.key}:${h.kind}`));
  const unknown = wet.filter((p) => lessDigestible(p.nutrients) === p.nutrients).map((p) => p.name);
  /** @type {NonNullable<ReturnType<typeof silageRisk>>['cases']} */
  const cases = [];
  for (const key of /** @type {const} */ (['dm', 'quality', 'both'])) {
    if (key !== 'dm' && unknown.length) continue;
    const r = rationNutrition(parts.map((p) => (!isWet(p) ? p : {
      ...p, ...(key === 'quality' ? {} : { dmKg: (p.dmKg * (feeds[p.key].dmFraction - WORSE_DM)) / feeds[p.key].dmFraction }), ...(key === 'dm' ? {} : { nutrients: lessDigestible(p.nutrients) }) })), { cow, lactating: true });
    if (r?.milk) cases.push({ key, milkKg: r.milk.kg, hints: rationHints(r).map((h) => `${h.key}:${h.kind}`).filter((h) => !known.has(h)) });
  }
  return { names: wet.map((p) => p.name), unknown, milkKg: base.milk.kg, cases };
}
