// Einstellbare Grenzwerte für Beladen, Entladen und Bewertung. Für alle Geräte gleich: gespeichert als Stammdaten
// (Einstellung „thresholds“). Ohne Angabe gelten die Vorgaben.

/**
 * @typedef {{below:number, above:number}} Tolerance Anteil unter bzw. über dem Soll
 * @typedef {{load:Tolerance, unload:Tolerance, grades:{excellent:number, good:number, fair:number, poor:number}, scaleStepKg:number, fineScaleLimitKg:number}} Thresholds
 */

/** @type {Readonly<Thresholds>} */
export const DEFAULT_THRESHOLDS = Object.freeze({
  // Beladen: ab so viel unter Soll „Fast am Ziel“, bis so viel über Soll „Ziel erreicht“, darüber Warnung
  load: Object.freeze({ below: 0.05, above: 0.05 }),
  // Entladen: dasselbe je Gruppe
  unload: Object.freeze({ below: 0.05, above: 0.05 }),
  // Bewertung der Abweichung (Ampel): sehr gut unter, gut bis, mittel bis, schlecht bis, darüber sehr schlecht
  grades: Object.freeze({ excellent: 0.01, good: 0.03, fair: 0.05, poor: 0.07 }),
  // Anzeigeschritt der Waage; ein Rest unter dem halben Schritt gilt als erreicht
  scaleStepKg: 5,
  // Schritte mit kleinerem Soll werden genau (Feinwaage, z. B. Mineralfutter) statt im Waagenschritt geführt
  fineScaleLimitKg: 10,
});

const num = (/** @type {any} */ x, /** @type {number} */ d) => (typeof x === 'number' && Number.isFinite(x) ? x : d);

/** Fehlende Angaben aus den Vorgaben @param {any} t @returns {Thresholds} */
export function normalizeThresholds(t) {
  const d = DEFAULT_THRESHOLDS;
  const tol = (/** @type {any} */ x, /** @type {Tolerance} */ def) => ({ below: num(x?.below, def.below), above: num(x?.above, def.above) });
  return {
    load: tol(t?.load, d.load), unload: tol(t?.unload, d.unload),
    grades: { excellent: num(t?.grades?.excellent, d.grades.excellent), good: num(t?.grades?.good, d.grades.good), fair: num(t?.grades?.fair, d.grades.fair), poor: num(t?.grades?.poor, d.grades.poor) },
    scaleStepKg: num(t?.scaleStepKg, d.scaleStepKg), fineScaleLimitKg: num(t?.fineScaleLimitKg, d.fineScaleLimitKg),
  };
}

/** @param {Thresholds} t @returns {string[]} */
export function validateThresholds(t) {
  const problems = [];
  const okTol = (/** @type {Tolerance} */ x) => x.below >= 0 && x.below <= 0.3 && x.above >= 0 && x.above <= 0.3;
  if (!okTol(t.load)) problems.push('Toleranz beim Beladen: 0 bis 30 %.');
  if (!okTol(t.unload)) problems.push('Toleranz beim Entladen: 0 bis 30 %.');
  const g = t.grades;
  if (!(g.excellent >= 0 && g.excellent <= g.good && g.good <= g.fair && g.fair <= g.poor && g.poor <= 0.5)) problems.push('Bewertungsstufen müssen aufsteigen (sehr gut ≤ gut ≤ mittel ≤ schlecht, höchstens 50 %).');
  if (!(t.scaleStepKg > 0 && t.scaleStepKg <= 100)) problems.push('Waagenschritt: größer 0 und höchstens 100 kg.');
  if (!(t.fineScaleLimitKg >= 0 && t.fineScaleLimitKg <= 200)) problems.push('Feinwaage: 0 bis 200 kg.');
  return problems;
}

/** Grenzwerte aus den Stammdaten @param {any} master */
export function thresholdsOf(master) {
  return normalizeThresholds(master?.setting?.thresholds);
}

/** Untere bzw. obere Toleranz aus Zahl (beide gleich) oder Angabe @param {number|Tolerance} t */
export const toleranceBelow = (t) => (typeof t === 'number' ? t : t.below);
/** @param {number|Tolerance} t */
export const toleranceAbove = (t) => (typeof t === 'number' ? t : t.above);
