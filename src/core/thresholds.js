// Einstellbare Grenzwerte für Beladen, Entladen und Bewertung. Für alle Geräte gleich: gespeichert als Stammdaten
// (Einstellung „thresholds“). Ohne Angabe gelten die Vorgaben.

/**
 * @typedef {{below:number, above:number}} Tolerance Anteil unter bzw. über dem Soll
 * @typedef {{load:Tolerance, unload:Tolerance, grades:{excellent:number, good:number, fair:number, poor:number}, scaleStepKg:number, fineScaleLimitKg:number, mixDm:{diff:number, feedLimit:number}, refusalControl:RefusalControl, silo:SiloLimits}} Thresholds
 * @typedef {{feedings:number, maxStep:number, suggestAbove:number, suggestAfter:number}} RefusalControl
 * @typedef {{minAdvanceM:number, minVolumeShare:number, minDensity:number, maxDensity:number}} SiloLimits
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
  // TS der Mischung: weicht die Messung um mehr als diff (Prozentpunkte als Anteil) vom berechneten Wert ab, sollen die
  // Futtermittel der Fütterung mit TS unter feedLimit gemessen werden (Kraftfutter, Heu, Stroh ändern sich kaum)
  mixDm: Object.freeze({ diff: 0.02, feedLimit: 0.6 }),
  // Restfutter-Regelung: Mittel über so viele Fütterungen, größte Änderung des Zuschlags je Fütterung (Anteil),
  // Vorschlag zur Rationsanpassung ab so viel Abweichung vom Ziel (Anteil) bei so vielen Fütterungen in Folge
  refusalControl: Object.freeze({ feedings: 3, maxStep: 0.02, suggestAbove: 0.05, suggestAfter: 3 }),
  // Lagerdichte aus dem Verbrauch: nur zwischen Messungen mit mindestens so viel Vorschub (m) oder Anteil am
  // Silovolumen; außerhalb minDensity–maxDensity (kg TM/m³) gilt sie, wird aber als ungewöhnlich markiert
  silo: Object.freeze({ minAdvanceM: 3, minVolumeShare: 0.1, minDensity: 120, maxDensity: 320 }),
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
    mixDm: { diff: num(t?.mixDm?.diff, d.mixDm.diff), feedLimit: num(t?.mixDm?.feedLimit, d.mixDm.feedLimit) },
    refusalControl: {
      feedings: num(t?.refusalControl?.feedings, d.refusalControl.feedings), maxStep: num(t?.refusalControl?.maxStep, d.refusalControl.maxStep),
      suggestAbove: num(t?.refusalControl?.suggestAbove, d.refusalControl.suggestAbove), suggestAfter: num(t?.refusalControl?.suggestAfter, d.refusalControl.suggestAfter),
    },
    silo: {
      minAdvanceM: num(t?.silo?.minAdvanceM, d.silo.minAdvanceM), minVolumeShare: num(t?.silo?.minVolumeShare, d.silo.minVolumeShare),
      minDensity: num(t?.silo?.minDensity, d.silo.minDensity), maxDensity: num(t?.silo?.maxDensity, d.silo.maxDensity),
    },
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
  if (!(t.mixDm.diff > 0 && t.mixDm.diff <= 0.2)) problems.push('TS der Mischung: Abweichung über 0 bis 20 Prozentpunkte.');
  if (!(t.mixDm.feedLimit > 0 && t.mixDm.feedLimit <= 1)) problems.push('TS der Mischung: Grenze für Futtermittel über 0 bis 100 %.');
  const rc = t.refusalControl;
  const whole = (/** @type {number} */ x) => Number.isInteger(x) && x >= 1 && x <= 20;
  if (!whole(rc.feedings)) problems.push('Restfutter-Regelung: Fütterungen für das Mittel 1 bis 20.');
  if (!(rc.maxStep > 0 && rc.maxStep <= 0.2)) problems.push('Restfutter-Regelung: größte Änderung je Fütterung über 0 bis 20 Prozentpunkte.');
  if (!(rc.suggestAbove > 0 && rc.suggestAbove <= 0.5)) problems.push('Restfutter-Regelung: Vorschlag ab über 0 bis 50 Prozentpunkten Abweichung.');
  if (!whole(rc.suggestAfter)) problems.push('Restfutter-Regelung: Vorschlag nach 1 bis 20 Fütterungen in Folge.');
  const si = t.silo;
  if (!(si.minAdvanceM >= 0 && si.minAdvanceM <= 50)) problems.push('Lagerdichte: Mindestvorschub 0 bis 50 m.');
  if (!(si.minVolumeShare >= 0 && si.minVolumeShare <= 1)) problems.push('Lagerdichte: Mindestanteil am Volumen 0 bis 100 %.');
  if (!(si.minDensity > 0 && si.minDensity < si.maxDensity && si.maxDensity <= 1000)) problems.push('Lagerdichte: üblicher Bereich muss aufsteigen (höchstens 1000 kg TM/m³).');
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
