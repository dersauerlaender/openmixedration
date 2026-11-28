// Beladereihenfolge: Prüfung und Soll je Ladeschritt.

/** @typedef {import('./types.js').Ration} Ration */
/** @typedef {import('./types.js').LoadStep} LoadStep */

/**
 * Prüft eine Beladereihenfolge gegen ihre Ration.
 * - Jede Futtermittel- und Kategorie-Position hat mindestens einen Ladeschritt.
 * - Ladeschritte verweisen nur auf vorhandene Positionen.
 * - "Rest bis Gesamtziel" ist nur als letzter Schritt einer Position erlaubt, die mehrere Schritte hat.
 * - "fest ohne Menge" (ganze Position) nur, wenn die Position genau einen Schritt hat.
 * @param {Ration} ration
 * @returns {{valid:boolean, errors:string[]}}
 */
export function validateSequence(ration) {
  /** @type {string[]} */
  const errors = [];
  const itemIds = new Set(ration.items.map((i) => i.id));
  /** @type {Map<string, import('./types.js').LoadLoadStep[]>} */
  const stepsByItem = new Map();
  for (const step of ration.sequence.steps) {
    if (step.kind !== 'load') continue;
    if (!itemIds.has(step.itemId)) {
      errors.push(`Schritt ${step.id} verweist auf unbekannte Position ${step.itemId}`);
      continue;
    }
    const list = stepsByItem.get(step.itemId) ?? [];
    list.push(step);
    stepsByItem.set(step.itemId, list);
  }
  for (const item of ration.items) {
    if (item.kind === 'ration') continue;
    const steps = stepsByItem.get(item.id) ?? [];
    if (!steps.length) errors.push(`Position ${item.id} hat keinen Ladeschritt`);
    steps.forEach((step, i) => {
      const q = step.quantity;
      if (q.type === 'remainder' && (i !== steps.length - 1 || steps.length < 2)) {
        errors.push(`Schritt ${step.id}: "Rest" nur als letzter von mehreren Schritten einer Position`);
      }
      if (q.type === 'fixed' && q.fmKg === undefined && steps.length > 1) {
        errors.push(`Schritt ${step.id}: Position ist aufgeteilt, der Schritt braucht eine Menge`);
      }
      if (q.type === 'range' && !(q.minFmKg >= 0 && q.maxFmKg >= q.minFmKg)) {
        errors.push(`Schritt ${step.id}: ungültiger Bereich`);
      }
    });
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Soll je Ladeschritt in kg FM für eine Fütterung.
 * Ein "Rest"-Schritt rechnet mit dem Ist der vorherigen Schritte derselben Position;
 * fehlt dort ein Ist, gilt deren Plan (feste Menge oder Mitte des Bereichs).
 * @param {Ration} ration
 * @param {{items:{itemId:string, fmKg:number}[]}} targets Ergebnis von feedingTargets
 * @param {Record<string, number>} [actualFmByStep] bisher geladene kg FM je Schritt-ID
 * @returns {{stepId:string, itemId:string, type:'fixed'|'range'|'remainder', fmKg?:number, minFmKg?:number, maxFmKg?:number}[]}
 */
export function stepTargets(ration, targets, actualFmByStep = {}) {
  const itemFm = new Map(targets.items.map((t) => [t.itemId, t.fmKg]));
  /** @type {Map<string, number>} */
  const usedByItem = new Map();
  /** @type {ReturnType<typeof stepTargets>} */
  const result = [];

  for (const step of ration.sequence.steps) {
    if (step.kind !== 'load') continue;
    const total = itemFm.get(step.itemId);
    if (total === undefined) throw new Error(`Kein Soll für Position ${step.itemId}`);
    const used = usedByItem.get(step.itemId) ?? 0;
    const q = step.quantity;
    /** @type {number} */
    let planned;
    if (q.type === 'fixed') {
      planned = q.fmKg ?? total;
      result.push({ stepId: step.id, itemId: step.itemId, type: 'fixed', fmKg: planned });
    } else if (q.type === 'range') {
      planned = (q.minFmKg + q.maxFmKg) / 2;
      result.push({ stepId: step.id, itemId: step.itemId, type: 'range', minFmKg: q.minFmKg, maxFmKg: q.maxFmKg });
    } else {
      planned = Math.max(0, total - used);
      result.push({ stepId: step.id, itemId: step.itemId, type: 'remainder', fmKg: planned });
    }
    const actual = actualFmByStep[step.id];
    usedByItem.set(step.itemId, used + (actual ?? planned));
  }
  return result;
}
