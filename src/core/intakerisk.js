// Mehr oder weniger Futteraufnahme als geplant: Was heißt das für die Milch, und welche Mengen passen dazu?
// Es ändert sich, was am Trog gefressen wird, in gleicher Mischung. Zufütterung und Weide bleiben.

import { rationHints, rationNutrition } from './rationnutrients.js';
import { scaleItems } from './rationmix.js';

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */

/** Gerechnete Abweichungen in kg TM je Tier und Tag */
export const INTAKE_STEPS = [-2, -1, 1, 2];

/**
 * Geschätzte Milch bei anderer Futteraufnahme, je Tier und Tag
 * @param {NutritionPart[]} mix Futter am Trog @param {NutritionPart[]} rest Zufütterung und Weide @param {import('./rationnutrients.js').Cow} cow
 * @returns {{dmKg:number, milkKg:number, cases:{deltaKg:number, milkKg:number, hints:string[]}[]}|null} null ohne Futter am Trog oder ohne Milchschätzung; hints: zusätzlich außerhalb der Richtwerte, `Stoff:low` oder `Stoff:high`
 */
export function intakeRisk(mix, rest, cow) {
  const mixDmKg = mix.reduce((s, p) => s + p.dmKg, 0);
  const at = (/** @type {number} */ deltaKg) => rationNutrition([...mix.map((p) => ({ ...p, dmKg: p.dmKg * intakeFactor(mixDmKg, deltaKg) })), ...rest], { cow, lactating: true });
  if (!(mixDmKg > 0)) return null;
  const base = at(0);
  if (!base?.milk) return null;
  const known = new Set(rationHints(base).map((h) => `${h.key}:${h.kind}`));
  const cases = INTAKE_STEPS.flatMap((deltaKg) => {
    const r = mixDmKg + deltaKg > 0 ? at(deltaKg) : null;
    return r?.milk ? [{ deltaKg, milkKg: r.milk.kg, hints: rationHints(r).map((h) => `${h.key}:${h.kind}`).filter((h) => !known.has(h)) }] : [];
  });
  return { dmKg: base.dmKg, milkKg: base.milk.kg, cases };
}

/** Faktor für die Mengen am Trog, wenn je Tier `deltaKg` TM mehr oder weniger gefressen werden @param {number} mixDmKg TM am Trog je Tier und Tag @param {number} deltaKg */
export const intakeFactor = (mixDmKg, deltaKg) => (mixDmKg > 0 && mixDmKg + deltaKg > 0 ? (mixDmKg + deltaKg) / mixDmKg : 1);

/** Ration mit gleicher Mischung für eine andere Futteraufnahme @param {any} ration @param {number} mixDmKg @param {number} deltaKg */
export const withIntake = (ration, mixDmKg, deltaKg) => { const k = intakeFactor(mixDmKg, deltaKg); return k === 1 ? ration : scaleItems(ration, k); };
