// Gesundheitsindex der gerechneten Ration für laktierende Kühe, 0 bis 100. Am Richtwert gibt es 70 Punkte, mit Abstand 100, darunter schnell weniger.
// Er beschreibt die Ration, nicht die Kühe: Partikellänge, Selektion, Futterhygiene und die Energiebilanz frischer Kühe kennt er nicht.
// Gewichte und Abstände sind Annahmen der App (`docs/konzept.md`), belegt sind die Richtwerte selbst.

import { mineralBasis, mineralNeed, rationGuideOf } from './rationnutrients.js';

/** @typedef {'rumen'|'forage'|'nitrogen'|'minerals'|'fat'} HealthKey */
/** @typedef {{key:string, value:number, min?:number, max?:number}} HealthValue Wert, der den Bereich drückt, mit seinem Richtwert */
/** @typedef {{key:HealthKey, points:number|null, worst?:HealthValue, open:string[]}} HealthArea points: null = nicht bewertbar; open: Mengenelemente ohne vollständige Werte */
/** @typedef {{score:number|null, complete:boolean, areas:HealthArea[], untested:string[]}} Health score: null, wenn Pansen und Struktur nicht bewertbar sind; untested: Grobfutter ohne Laborwerte */

/** Gewicht im Mittel @type {Readonly<Record<HealthKey, number>>} */
export const HEALTH_WEIGHTS = Object.freeze({ rumen: 0.4, forage: 0.15, nitrogen: 0.2, minerals: 0.15, fat: 0.1 });
/** Punkte genau am Richtwert */
export const POINTS_AT_LIMIT = 70;
/** Strukturindex der LfL: darunter wird ein Pansen-pH unter 6,15 erwartet */
export const STRUCTURE_MIN = 50;

/**
 * Strukturindex der LfL Bayern (Schwellengleichung aus dem Jahresbericht 2011, mit den Beispielen der Gruber Tabelle 2024 nachgerechnet)
 * @param {number} forageNdfKg aNDFom aus Grobfutter @param {number} carbohydratesKg im Pansen abbaubare Stärke und Zucker, beides in kg je Tier und Tag
 */
export function structureIndex(forageNdfKg, carbohydratesKg) {
  const sum = forageNdfKg + convertedKg(carbohydratesKg);
  return sum > 0 ? (100 * forageNdfKg) / sum : 0;
}

/** Umgeformte Kohlenhydrate der Schwellengleichung, kg @param {number} carbohydratesKg */
function convertedKg(carbohydratesKg) { return Math.max(0, (carbohydratesKg - 2.8) / 0.36); }

/** Punkte: 0 bei `zero`, 70 am Richtwert `limit`, 100 bei `full` @param {number} x @param {number} zero @param {number} limit @param {number} full */
function points(x, zero, limit, full) {
  const inside = (x - limit) / (full - limit);
  return inside >= 0 ? Math.min(100, POINTS_AT_LIMIT + 30 * inside) : Math.max(0, POINTS_AT_LIMIT * (1 - (x - limit) / (zero - limit)));
}
/** Volle Punkte 10 % besser als der Richtwert, 0 Punkte 20 % daneben */
const above = (/** @type {number} */ x, /** @type {number} */ min) => (min > 0 ? points(x, min * 0.8, min, min * 1.1) : 100);
/** Obergrenze 0 („wenig Stärke“ gibt es nicht) rechnet mit einem winzigen Wert, sonst würde durch 0 geteilt */
const upperLimit = (/** @type {number} */ max) => Math.max(0.1, max);
const below = (/** @type {number} */ x, /** @type {number} */ max) => points(x, upperLimit(max) * 1.2, upperLimit(max), upperLimit(max) * 0.9);

/** @typedef {{points:number, worst:HealthValue}} Rated */
const lowest = (/** @type {Rated[]} */ list) => list.reduce((a, b) => (b.points < a.points ? b : a));

/**
 * Vom Bereich zum Index, Schritt für Schritt: Gewichte der bewertbaren Bereiche (zusammen 1), Mittel und schlechtester Bereich, je zur Hälfte
 * @param {HealthArea[]} areas @returns {{rows:{key:HealthKey, points:number, weight:number}[], mean:number, worst:{key:HealthKey, points:number}, score:number}|null} null ohne Pansen und Struktur
 */
export function healthBreakdown(areas) {
  const known = /** @type {(HealthArea & {points:number})[]} */ (areas.filter((a) => a.points !== null));
  if (!known.some((a) => a.key === 'rumen')) return null;
  const total = known.reduce((s, a) => s + HEALTH_WEIGHTS[a.key], 0);
  const rows = known.map(({ key, points }) => ({ key, points, weight: HEALTH_WEIGHTS[key] / total }));
  const mean = known.reduce((s, a) => s + HEALTH_WEIGHTS[a.key] * a.points, 0) / total;
  // Der schlechteste Bereich zählt zur Hälfte, damit gute ihn nicht verdecken. Mengenelemente nicht: Ihre Werte sind unsicher und mit Mineralfutter leicht zu beheben
  const { key, points } = rows.filter((a) => a.key !== 'minerals').reduce((a, b) => (b.points < a.points ? b : a));
  return { rows, mean, worst: { key, points }, score: (points + mean) / 2 };
}
/** @param {HealthArea[]} areas @returns {number|null} */
const scoreOf = (areas) => healthBreakdown(areas)?.score ?? null;

/** Strukturindex mit seinen Zwischenschritten, kg je Tier und Tag @param {{dmKg:number, perKg:{forageNdf?:number, rumenStarchSugar?:number}}} r */
export function structureSteps(r) {
  if (r.perKg.forageNdf === undefined || r.perKg.rumenStarchSugar === undefined) return null;
  const forageNdfKg = (r.perKg.forageNdf * r.dmKg) / 1000, carbohydratesKg = (r.perKg.rumenStarchSugar * r.dmKg) / 1000;
  return { forageNdfKg, carbohydratesKg, convertedKg: convertedKg(carbohydratesKg), index: structureIndex(forageNdfKg, carbohydratesKg) };
}

/** @typedef {{area:HealthKey, key:string, zero:number, limit:number, full:number, percent?:boolean}} HealthStep Werte für 0, 70 und 100 Punkte; percent: in % des Bedarfs */
/**
 * Bei welchem Wert es 0, 70 und 100 Punkte gibt, mit den geltenden Richtwerten; zum Nachlesen, dieselben Stufen wie in `healthIndex`
 * @param {import('./rationnutrients.js').WithGuide & {rmdMin?:number}} r @returns {HealthStep[]}
 */
export function healthSteps(r) {
  const g = rationGuideOf(r);
  const min = (/** @type {number} */ x) => ({ zero: x * 0.8, limit: x, full: x * 1.1 });
  const max = (/** @type {number} */ x) => ({ zero: upperLimit(x) * 1.2, limit: upperLimit(x), full: upperLimit(x) * 0.9 });
  const rmdMax = Math.max(0.1, g.rmdMax), rmdMin = Math.min(-0.1, r.rmdMin ?? 0);
  return [
    { area: 'rumen', key: 'structure', zero: STRUCTURE_MIN - 15, limit: STRUCTURE_MIN, full: STRUCTURE_MIN + 15 },
    { area: 'rumen', key: 'fibre', ...min(g.fibreMin) }, { area: 'rumen', key: 'starch', ...max(g.starchSugarMax) },
    { area: 'rumen', key: 'fibreLow', ...min(g.fibreMinLowStarch) }, { area: 'rumen', key: 'starchLow', ...max(g.starchSugarLow) },
    { area: 'rumen', key: 'sugar', ...max(g.sugarMax) },
    ...(g.forageMin > 0 ? [/** @type {HealthStep} */ ({ area: 'forage', key: 'forage', zero: g.forageMin - 20, limit: g.forageMin, full: g.forageMin + 10 })] : []),
    { area: 'nitrogen', key: 'rmdHigh', zero: rmdMax + 1.4 * Math.max(1, rmdMax), limit: rmdMax, full: 0 },
    ...(r.rmdMin === undefined ? [] : [/** @type {HealthStep} */ ({ area: 'nitrogen', key: 'rmdLow', zero: rmdMin * 2.2, limit: rmdMin, full: rmdMin / 2 })]),
    { area: 'minerals', key: 'minerals', zero: 80, limit: 100, full: 110, percent: true },
    { area: 'fat', key: 'fat', ...max(g.fatMax) },
  ];
}

/** @param {NonNullable<ReturnType<typeof import('./rationnutrients.js').rationNutrition>>} r @returns {Health} */
export function healthIndex(r) {
  const g = rationGuideOf(r);
  const v = r.perKg;
  const untested = r.untested ?? [];
  /** @type {HealthArea[]} */
  const areas = [];
  const put = (/** @type {HealthKey} */ key, /** @type {Rated|null} */ x, /** @type {string[]} */ open = []) => areas.push({ key, points: x ? x.points : null, ...(x ? { worst: x.worst } : {}), open });

  put('rumen', rumen());
  // Eine Grenze von 0 heißt: nicht prüfen
  if (g.forageMin > 0) put('forage', v.forage === undefined ? null : { points: points(v.forage, g.forageMin - 20, g.forageMin, g.forageMin + 10), worst: { key: 'forage', value: v.forage, min: g.forageMin } });
  put('nitrogen', nitrogen());
  minerals();
  put('fat', v.fat === undefined ? null : { points: below(v.fat, g.fatMax), worst: { key: 'fat', value: v.fat, max: g.fatMax } });

  return { score: scoreOf(areas), complete: areas.every((a) => a.points !== null && !a.open.length), areas, untested };

  /** Strukturindex, Faserregel und Zucker @returns {Rated|null} */
  function rumen() {
    const { forageNdf, fibreFeedNdf: fibre, rumenStarchSugar: starch, sugar } = v;
    if (forageNdf === undefined || fibre === undefined || starch === undefined || sugar === undefined) return null;
    const index = structureIndex((forageNdf * r.dmKg) / 1000, (starch * r.dmKg) / 1000);
    // Zwei Fälle der Regel, der bessere zählt
    const rule = (/** @type {number} */ min, /** @type {number} */ max) => lowest([{ points: above(fibre, min), worst: { key: 'fibre', value: fibre, min } }, { points: below(starch, max), worst: { key: 'starch', value: starch, max } }]);
    const usual = rule(g.fibreMin, g.starchSugarMax), low = rule(g.fibreMinLowStarch, g.starchSugarLow);
    return lowest([{ points: points(index, STRUCTURE_MIN - 15, STRUCTURE_MIN, STRUCTURE_MIN + 15), worst: { key: 'structure', value: index, min: STRUCTURE_MIN } }, low.points > usual.points ? low : usual, { points: below(sugar, g.sugarMax), worst: { key: 'sugar', value: sugar, max: g.sugarMax } }]);
  }

  /** Volle Punkte von der halben Untergrenze bis 0 @returns {Rated|null} */
  function nitrogen() {
    if (v.rmd === undefined || (v.rmd < 0 && r.rmdMin === undefined)) return null;
    const max = Math.max(0.1, g.rmdMax), min = Math.min(-0.1, r.rmdMin ?? 0);
    const x = v.rmd >= 0 ? points(v.rmd, max + 1.4 * Math.max(1, max), max, 0) : points(v.rmd, min * 2.2, min, min / 2);
    return { points: x, worst: { key: 'rmd', value: v.rmd, ...(r.rmdMin === undefined ? {} : { min: r.rmdMin }), max: g.rmdMax } };
  }

  function minerals() {
    const need = mineralNeed(r);
    if (!need) { put('minerals', null); return; }
    const keys = /** @type {import('./rationnutrients.js').MineralKey[]} */ (Object.keys(need)).filter((k) => need[k] > 0);
    if (!keys.length) return;
    const open = keys.filter((k) => v[k] === undefined || r.missing[k]);
    const rated = keys.filter((k) => !open.includes(k)).map((k) => ({ points: above(Number(v[k]), need[k]), worst: { key: k, value: Number(v[k]), min: need[k] } }));
    put('minerals', rated.length ? lowest(rated) : null, open);
  }
}

/** Unterschied zweier Ergebnisse, nur wenn auf beiden Seiten dasselbe bewertet ist @param {Health|undefined} now @param {Health|undefined} before @returns {number|undefined} */
export function healthChange(now, before) {
  if (!now || !before || now.score === null || before.score === null) return undefined;
  const basis = (/** @type {Health} */ h) => h.areas.map((a) => `${a.key}:${a.points === null}:${a.open}`).join('|');
  return basis(now) === basis(before) ? now.score - before.score : undefined;
}

/** So viele Punkte darf ein Vorschlag den Index senken; 100 schaltet die Grenze aus. In den Einstellungen änderbar */
export const HEALTH_GUIDE = Object.freeze({ maxLoss: 3 });
/** Erst ein sichtbarer Unterschied zählt, angezeigt werden ganze Punkte */
const VISIBLE = 0.5;

/**
 * Wirkung eines Vorschlags auf den Index. Verglichen werden nur Bereiche, die auf beiden Seiten gleich bewertbar sind: Neuem Futter fehlen oft einzelne Mineralstoffwerte.
 * @param {Health} now @param {Health} before @param {number} [maxLoss]
 * @returns {{change:number, tooMuch:boolean}|undefined} undefined = nicht vergleichbar; tooMuch: sinkt weiter als erlaubt, unter 70 Punkten darf er gar nicht sinken
 */
export function healthEffect(now, before, maxLoss = HEALTH_GUIDE.maxLoss) {
  const shared = (/** @type {Health} */ h, /** @type {Health} */ other) => h.areas.filter((x) => { const y = other.areas.find((o) => o.key === x.key); return x.points !== null && y && y.points !== null && `${x.open}` === `${y.open}`; });
  const from = scoreOf(shared(before, now)), to = scoreOf(shared(now, before));
  if (from === null || to === null) return undefined;
  return { change: to - from, tooMuch: maxLoss < 100 && from - to > allowedLoss(from, maxLoss) + VISIBLE };
}

/** Wie viele Punkte ein Vorschlag kosten darf @param {number} score Index heute @param {number} maxLoss */
export const allowedLoss = (score, maxLoss) => (score < POINTS_AT_LIMIT ? 0 : maxLoss);

/** Gerade „Punkte = c0 + c1 × Wert + perMilk × kg Milch“; ein Bereich hat höchstens so viele Punkte wie jede seiner Geraden @typedef {{key:string, c0:number, c1:number, perMilk?:number}} HealthLine */

/** Innen und außen je eine Gerade durch den Richtwert, wie bei `points` @param {string} key @param {number} zero @param {number} limit @param {number} full @returns {HealthLine[]} */
const linesOf = (key, zero, limit, full) => [30 / (full - limit), POINTS_AT_LIMIT / (limit - zero)].map((c1) => ({ key, c0: POINTS_AT_LIMIT - c1 * limit, c1 }));

/**
 * Der Index als Geraden für den Optimierer, mit denselben Grenzen wie `healthIndex`. Zwei Vereinfachungen, die der Optimierer hinterher mit `healthIndex` prüft: Punkte gehen unter 0 weiter,
 * und der Bedarf an Mengenelementen teilt durch den bei `milkKg` statt durch den der neuen Ration.
 * @param {NonNullable<ReturnType<typeof import('./rationnutrients.js').rationNutrition>>} r Ration heute @param {{intake:number, milkKg:number, lowFibre:boolean}} at lowFibre: welcher Fall der Faserregel gilt
 * @returns {{key:HealthKey, weight:number, lines:HealthLine[]}[]|null} nur heute bewertbare Bereiche, Gewichte zusammen 1; null ohne Pansen. `structure` ist der Strukturindex, sonst Werte je kg TM
 */
export function healthLines(r, { intake, milkKg, lowFibre }) {
  const known = healthIndex(r).areas.filter((x) => x.points !== null);
  if (!known.some((x) => x.key === 'rumen')) return null;
  const g = rationGuideOf(r);
  const min = (/** @type {string} */ key, /** @type {number} */ x) => (x > 0 ? linesOf(key, x * 0.8, x, x * 1.1) : []);
  const max = (/** @type {string} */ key, /** @type {number} */ x) => linesOf(key, upperLimit(x) * 1.2, upperLimit(x), upperLimit(x) * 0.9);
  const rmdMax = Math.max(0.1, g.rmdMax), rmdMin = Math.min(-0.1, r.rmdMin ?? 0);
  /** @type {Record<HealthKey, (open:string[]) => HealthLine[]>} */
  const lines = {
    rumen: () => [...linesOf('structure', STRUCTURE_MIN - 15, STRUCTURE_MIN, STRUCTURE_MIN + 15), ...min('fibre', lowFibre ? g.fibreMinLowStarch : g.fibreMin), ...max('starch', lowFibre ? g.starchSugarLow : g.starchSugarMax), ...max('sugar', g.sugarMax)],
    forage: () => linesOf('forage', g.forageMin - 20, g.forageMin, g.forageMin + 10),
    // Ohne bekannte Untergrenze ist ein Wert unter 0 nicht bewertbar, also auch keine Verschlechterung
    nitrogen: () => [...linesOf('rmd', rmdMax + 1.4 * Math.max(1, rmdMax), rmdMax, 0), ...(r.rmdMin === undefined ? [] : linesOf('rmd', rmdMin * 2.2, rmdMin, rmdMin / 2))],
    minerals: (open) => Object.entries(mineralBasis(r)).flatMap(([key, [perDm, perMilk]]) => {
      const need = perDm + (perMilk * milkKg) / intake;
      if (!(need > 0) || open.includes(key)) return [];
      // Mehr Milch hebt den Bedarf
      return min(key, need).map((l) => ({ ...l, c0: l.c0 + l.c1 * (need - perDm), perMilk: (-l.c1 * perMilk) / intake }));
    }),
    fat: () => max('fat', g.fatMax),
  };
  const total = known.reduce((s, x) => s + HEALTH_WEIGHTS[x.key], 0);
  return known.map((x) => ({ key: x.key, weight: HEALTH_WEIGHTS[x.key] / total, lines: lines[x.key](x.open) }));
}
