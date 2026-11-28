// Umrechnung Frischmasse (FM) ↔ Trockenmasse (TM).
// Intern wird immer in kg TM gerechnet; FM ist nur Ein- und Ausgabe.

/**
 * Prüft einen TS-Gehalt als Anteil (0 < dmFraction ≤ 1).
 * @param {number} dmFraction
 */
export function assertDmFraction(dmFraction) {
  if (typeof dmFraction !== 'number' || !Number.isFinite(dmFraction) || dmFraction <= 0 || dmFraction > 1) {
    throw new RangeError(`Ungültiger TS-Gehalt: ${dmFraction} (erwartet Anteil zwischen 0 und 1)`);
  }
}

/**
 * kg FM → kg TM
 * @param {number} fmKg
 * @param {number} dmFraction TS-Gehalt als Anteil 0–1
 * @returns {number}
 */
export function fmToDm(fmKg, dmFraction) {
  assertDmFraction(dmFraction);
  return fmKg * dmFraction;
}

/**
 * kg TM → kg FM
 * @param {number} dmKg
 * @param {number} dmFraction TS-Gehalt als Anteil 0–1
 * @returns {number}
 */
export function dmToFm(dmKg, dmFraction) {
  assertDmFraction(dmFraction);
  return dmKg / dmFraction;
}

/**
 * TS-Gehalt in Prozent (Oberfläche) → Anteil (intern)
 * @param {number} percent
 */
export function percentToFraction(percent) {
  const f = percent / 100;
  assertDmFraction(f);
  return f;
}
