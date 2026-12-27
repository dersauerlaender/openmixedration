// Richtwerte für Trockensteher, je kg TM der Ration (DLG-Information 1/2025, Tab. 13; Kalzium-Obergrenze und DCAB nach Gruber Tabelle 2026, Kap. 4.6).

/** @typedef {'single'|'early'|'close'} DryPhase eine Ration über die ganze Zeit, früh (bis 3 Wochen vor der Kalbung) oder Vorbereitung (letzte 3 Wochen) */
/** @typedef {{min?:number, max?:number}} Range */
/** @typedef {'dm'|'me'|'sidP'|'rmd'|'cp'|'andfom'|'fibre'|'starch'|'sugar'|'fat'|'ca'|'p'|'mg'|'na'|'k'|'dcab'} DryKey */

export const DRY_PHASES = /** @type {const} */ (['single', 'early', 'close']);

/** @typedef {{intakePercent:number, all:Partial<Record<DryKey, Range>>} & Record<DryPhase, Partial<Record<DryKey, Range>>>} DryGuide intakePercent: Futteraufnahme mindestens, % des Gewichts; all: gilt in jeder Phase */

const ALL = { rmd: { max: 1 }, sugar: { max: 75 }, fat: { max: 40 }, p: { max: 4 }, na: { min: 1.2 }, mg: { min: 2 }, k: { max: 15 } };
/** @type {Record<DryPhase, Partial<Record<DryKey, Range>>>} */
const BY_PHASE = {
  early: { me: { min: 9, max: 9.8 }, sidP: { min: 89 }, cp: { min: 120 }, andfom: { min: 400 }, fibre: { min: 320 }, starch: { min: 120 }, ca: { min: 3.6 } },
  close: { me: { min: 9.7, max: 10.4 }, sidP: { min: 95 }, cp: { min: 130 }, andfom: { min: 360 }, fibre: { min: 270 }, starch: { min: 120, max: 220 }, ca: { min: 3.8 }, dcab: { max: 200 } },
  single: { me: { min: 9.2, max: 10.2 }, sidP: { min: 92 }, cp: { min: 130 }, andfom: { min: 380 }, fibre: { min: 290 }, starch: { min: 120, max: 220 }, ca: { min: 3.7 }, dcab: { max: 200 } },
};
/** Vorgaben @type {Readonly<DryGuide>} */
export const DRY_GUIDE = Object.freeze({ intakePercent: 1.8, all: ALL, ...BY_PHASE });

/** Höchster Kalziumgehalt: Je niedriger die DCAB, desto mehr Kalzium ist erlaubt. Ohne DCAB oder über 150 meq die 6 g der Gruber Tabelle. @param {number|undefined} dcab */
export const dryCalciumMax = (dcab) => (dcab === undefined || dcab > 150 ? 6 : dcab > 50 ? 7 : dcab >= 0 ? 9 : dcab >= -100 ? 12 : 14);

/**
 * Richtwerte der Phase für diese Ration
 * @param {{perKg:Record<string, any>, rmdMin?:number, guide?:{dry:DryGuide}}} r @param {DryPhase} phase @param {number} bodyMassKg
 * @returns {Partial<Record<DryKey, Range>>}
 */
export function dryGuide(r, phase, bodyMassKg) {
  const guide = r.guide?.dry ?? DRY_GUIDE;
  const own = guide[phase];
  // Kalzium ist erst kurz vor der Kalbung nach oben begrenzt (Milchfieber)
  const ca = phase === 'early' ? own.ca : { ...own.ca, max: dryCalciumMax(r.perKg.dcab) };
  return { ...guide.all, ...own, ca, dm: { min: (guide.intakePercent * bodyMassKg) / 100 }, rmd: { ...(r.rmdMin === undefined ? {} : { min: r.rmdMin }), ...guide.all.rmd } };
}

/**
 * Was außerhalb der Richtwerte liegt. Zu wenig von einem Mineralstoff nur, wenn jedes Futter einen Wert hat.
 * @param {{dmKg:number, perKg:Record<string, any>, rmdMin?:number, guide?:{dry:DryGuide}, missing:Record<string, string[]|undefined>}} r @param {DryPhase} phase @param {number} bodyMassKg
 * @returns {{key:DryKey, kind:'low'|'high'}[]}
 */
export function dryHints(r, phase, bodyMassKg) {
  const valueOf = (/** @type {string} */ key) => (key === 'dm' ? r.dmKg : r.perKg[key === 'fibre' ? 'fibreFeedNdf' : key === 'starch' ? 'rumenStarchSugar' : key]);
  /** @type {{key:DryKey, kind:'low'|'high'}[]} */
  const out = [];
  for (const [key, range] of /** @type {[DryKey, Range][]} */ (Object.entries(dryGuide(r, phase, bodyMassKg)))) {
    const x = valueOf(key);
    if (x === undefined) continue;
    if (range.min !== undefined && x < range.min - 1e-9 && !r.missing[key]) out.push({ key, kind: 'low' });
    if (range.max !== undefined && x > range.max + 1e-9) out.push({ key, kind: 'high' });
  }
  return out;
}
