// Gesundheitsindex der gerechneten Ration für laktierende Kühe, 0 bis 100. Am Richtwert gibt es 70 Punkte, mit Abstand 100, darunter schnell weniger.
// Er beschreibt die Ration, nicht die Kühe: Partikellänge, Selektion, Futterhygiene und die Energiebilanz frischer Kühe kennt er nicht.
// Gewichte und Abstände sind Annahmen der App (`docs/konzept.md`), belegt sind die Richtwerte selbst.

import { mineralNeed, rationGuideOf } from './rationnutrients.js';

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
  const converted = Math.max(0, (carbohydratesKg - 2.8) / 0.36);
  const sum = forageNdfKg + converted;
  return sum > 0 ? (100 * forageNdfKg) / sum : 0;
}

/** Punkte: 0 bei `zero`, 70 am Richtwert `limit`, 100 bei `full` @param {number} x @param {number} zero @param {number} limit @param {number} full */
function points(x, zero, limit, full) {
  const inside = (x - limit) / (full - limit);
  return inside >= 0 ? Math.min(100, POINTS_AT_LIMIT + 30 * inside) : Math.max(0, POINTS_AT_LIMIT * (1 - (x - limit) / (zero - limit)));
}
/** Volle Punkte 10 % besser als der Richtwert, 0 Punkte 20 % daneben */
const above = (/** @type {number} */ x, /** @type {number} */ min) => (min > 0 ? points(x, min * 0.8, min, min * 1.1) : 100);
const below = (/** @type {number} */ x, /** @type {number} */ max) => points(x, max * 1.2, max, max * 0.9);

/** @typedef {{points:number, worst:HealthValue}} Rated */
const lowest = (/** @type {Rated[]} */ list) => list.reduce((a, b) => (b.points < a.points ? b : a));

/** @param {HealthArea[]} areas @returns {number|null} */
function scoreOf(areas) {
  const known = /** @type {(HealthArea & {points:number})[]} */ (areas.filter((a) => a.points !== null));
  if (!known.some((a) => a.key === 'rumen')) return null;
  const weight = known.reduce((s, a) => s + HEALTH_WEIGHTS[a.key], 0);
  const mean = known.reduce((s, a) => s + HEALTH_WEIGHTS[a.key] * a.points, 0) / weight;
  // Der schlechteste Bereich zählt zur Hälfte, damit gute ihn nicht verdecken. Mengenelemente nicht: Ihre Werte sind unsicher und mit Mineralfutter leicht zu beheben
  const worst = Math.min(...known.filter((a) => a.key !== 'minerals').map((a) => a.points));
  return (worst + mean) / 2;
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
  const allowed = from < POINTS_AT_LIMIT ? 0 : maxLoss;
  return { change: to - from, tooMuch: maxLoss < 100 && from - to > allowed + VISIBLE };
}
