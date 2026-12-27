// Zwei Rationen vergleichen: Milch, Futterkosten, IOFC, Mengen, Nährstoffe und Richtwerte, je Tier und Tag.

import { dryHints } from './dryguide.js';
import { healthChange, healthIndex } from './healthindex.js';
import { rationHints, rationNutrition } from './rationnutrients.js';

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */
/**
 * @typedef {Object} RationResult
 * @property {number} dmKg mit Zufütterung und Weide
 * @property {number|null} eur Futterkosten der Futtermittel mit Preis, null = keines hat einen
 * @property {Record<string, {name:string, dmKg:number}>} unpriced Futter ohne Preis, nicht in `eur` und `iofcEur`
 * @property {number} [milkKg] geschätzte Milch je Tier der Gruppe
 * @property {number} [ecmKg]
 * @property {number|null} iofcEur geschätzte Milch × Milchpreis − Futterkosten
 * @property {Record<string, {name:string, dmKg:number}>} feeds
 * @property {Record<string, number>} perKg Nährstoffe je kg TM
 * @property {import('./rationnutrients.js').Uncorrected[]} uncorrected Futter, bei dem die Höhe der Futteraufnahme nicht eingerechnet ist
 * @property {import('./healthindex.js').Health} [health] Gesundheitsindex, nur bei Laktierenden
 * @property {string[]} hints außerhalb der Richtwerte, `Stoff:low` oder `Stoff:high`
 */

/**
 * Ergebnis einer Ration für den Vergleich
 * @param {{parts:NutritionPart[], costs:{key:string, name:string, dmKg:number, eur:number|null}[], cow:import('./rationnutrients.js').Cow, lactating:boolean, dryPhase?:import('./dryguide.js').DryPhase, milkCt:number|null}} input
 *   costs: Positionen mit Preis (Mischung und Zufütterung); milkCt: Milchpreis in ct/kg
 * @returns {RationResult|null}
 */
export function rationResult({ parts, costs, cow, lactating, dryPhase, milkCt }) {
  const r = rationNutrition(parts, { cow, lactating });
  if (!r) return null;
  const priced = costs.filter((c) => c.eur !== null);
  const eur = priced.length ? priced.reduce((s, c) => s + Number(c.eur), 0) : null;
  /** @type {RationResult['unpriced']} */
  const unpriced = {};
  for (const c of costs) if (c.eur === null) unpriced[c.key] = { name: c.name, dmKg: (unpriced[c.key]?.dmKg ?? 0) + c.dmKg };
  const hints = lactating ? rationHints(r) : dryPhase ? dryHints(r, dryPhase, cow.bodyMassKg) : [];
  return {
    dmKg: r.dmKg, eur, unpriced, ...(r.milk ? { milkKg: r.milk.kg, ecmKg: r.milk.ecmKg } : {}),
    iofcEur: r.milk && eur !== null && milkCt !== null ? (r.milk.kg * milkCt) / 100 - eur : null,
    feeds: Object.fromEntries(parts.filter((p) => p.dmKg > 0).map((p) => [p.key, { name: p.name, dmKg: p.dmKg }])),
    perKg: /** @type {Record<string, number>} */ (r.perKg), uncorrected: r.uncorrected, ...(lactating ? { health: healthIndex(r) } : {}), hints: hints.map((h) => `${h.key}:${h.kind}`),
  };
}

/**
 * Unterschied zweier Ergebnisse. Fehlt ein Wert auf einer Seite, gibt es dafür keinen Unterschied. Bei den Kosten darf ein Preis fehlen, wenn die Menge dieses
 * Futters auf beiden Seiten gleich ist: Dann ändert es am Unterschied nichts.
 * @param {RationResult} now @param {RationResult} before
 * @returns {{same:boolean, dmKg:number, milkKg?:number, ecmKg?:number, eur?:number, iofcEur?:number, health?:number,
 *   feeds:{key:string, name:string, now:number, before:number}[], perKg:{key:string, now:number, before:number}[], worse:string[], better:string[]}}
 *   health: Punkte des Gesundheitsindex; feeds: größte Menge zuerst; worse: neu außerhalb der Richtwerte, better: jetzt wieder darin
 */
export function compareRations(now, before) {
  const diff = (/** @type {number|null|undefined} */ a, /** @type {number|null|undefined} */ b) => (a === null || a === undefined || b === null || b === undefined ? undefined : a - b);
  const feeds = [...new Set([...Object.keys(now.feeds), ...Object.keys(before.feeds)])].map((key) => ({ key, name: (now.feeds[key] ?? before.feeds[key]).name, now: now.feeds[key]?.dmKg ?? 0, before: before.feeds[key]?.dmKg ?? 0 }))
    .sort((a, b) => Math.max(b.now, b.before) - Math.max(a.now, a.before));
  const known = (/** @type {string} */ hint, /** @type {RationResult} */ r) => { const key = hint.split(':')[0]; return key === 'dm' || r.perKg[HINT_VALUE[key] ?? key] !== undefined; };
  /** @type {ReturnType<typeof compareRations>} */
  const out = {
    same: feeds.every((f) => Math.abs(f.now - f.before) < 1e-6), dmKg: now.dmKg - before.dmKg, feeds,
    perKg: Object.keys(now.perKg).filter((k) => before.perKg[k] !== undefined).map((key) => ({ key, now: now.perKg[key], before: before.perKg[key] })),
    // „Wieder im Richtwert“ nur, wenn der Wert auf beiden Seiten bekannt ist, nicht weil er jetzt fehlt
    worse: now.hints.filter((h) => !before.hints.includes(h) && known(h, before)), better: before.hints.filter((h) => !now.hints.includes(h) && known(h, now)),
  };
  const samePrices = [...new Set([...Object.keys(now.unpriced), ...Object.keys(before.unpriced)])].every((k) => Math.abs((now.unpriced[k]?.dmKg ?? 0) - (before.unpriced[k]?.dmKg ?? 0)) < 1e-6);
  for (const key of /** @type {('milkKg'|'ecmKg'|'eur'|'iofcEur')[]} */ (samePrices ? ['milkKg', 'ecmKg', 'eur', 'iofcEur'] : ['milkKg', 'ecmKg'])) { const d = diff(now[key], before[key]); if (d !== undefined) out[key] = d; }
  const health = healthChange(now.health, before.health);
  if (health !== undefined) out.health = health;
  return out;
}

/** Richtwert → Feld in `perKg`, wo sie verschieden heißen @type {Record<string, string>} */
const HINT_VALUE = { fibre: 'fibreFeedNdf', starch: 'rumenStarchSugar' };
