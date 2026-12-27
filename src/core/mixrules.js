// Übliche Höchstmengen für Milchkühe, als Vorgabe für die Mischfutter-Empfehlung und beim Prüfen einzelner Futtermittel. Die Tagesmengen gelten für alles Futter zusammen, auch für Bestandteile anderer Mischfutter.

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */
/**
 * @typedef {{id:string, name:string, re:RegExp, maxPercent?:number, maxFmKg?:number, source:string}} FoodLimit
 *   re: Name des Tabelleneintrags oder Bestandteils; maxPercent: Anteil im Mischfutter; maxFmKg: kg FM je Kuh und Tag
 */

const LKV = 'LKV Sachsen 2021';
const LFL = 'LfL Bayern 2013';
/** @type {readonly FoodLimit[]} */
export const FOOD_LIMITS = Object.freeze([
  { id: 'maize', name: 'Körnermais', re: /^(körner)?mais$/i, maxPercent: 50, maxFmKg: 5, source: LKV },
  { id: 'oats', name: 'Hafer', re: /^hafer$/i, maxPercent: 50, maxFmKg: 5, source: LKV },
  { id: 'barley', name: 'Gerste', re: /^(winter|sommer|futter)?gerste$/i, maxPercent: 40, maxFmKg: 4, source: LKV },
  { id: 'wheat', name: 'Weizen', re: /^(winter|sommer|futter)?weizen$/i, maxPercent: 40, maxFmKg: 4, source: LKV },
  { id: 'triticale', name: 'Triticale', re: /^triticale$/i, maxPercent: 40, maxFmKg: 4, source: LKV },
  { id: 'rye', name: 'Roggen', re: /^roggen$/i, maxPercent: 40, maxFmKg: 4, source: 'DLG 2006, LKV Sachsen 2021' },
  { id: 'grain', name: 'Getreide zusammen', re: /^((körner)?mais|hafer|(winter|sommer|futter)?(gerste|weizen)|triticale|roggen)$/i, maxFmKg: 6, source: LKV },
  { id: 'bran', name: 'Weizenkleie', re: /^weizenkleie/i, maxPercent: 20, source: 'LfL Bayern, Merkblatt' },
  { id: 'rapeseedMeal', name: 'Rapsextraktionsschrot, auch geschützt', re: /^raps(extraktions?)?schrot/i, maxFmKg: 4, source: 'UFOP 2012' },
  { id: 'rapeseedCake', name: 'Rapskuchen', re: /^raps(press)?kuchen/i, maxFmKg: 2.5, source: LFL },
  { id: 'beans', name: 'Ackerbohnen', re: /^ackerbohnen?$/i, maxFmKg: 4, source: LFL },
  { id: 'peas', name: 'Erbsen', re: /^(futter)?erbsen?$/i, maxFmKg: 4, source: LFL },
  { id: 'lupins', name: 'Lupinen', re: /^(süß)?lupinen?(,.*)?$/i, maxFmKg: 4, source: LFL },
  { id: 'ddgs', name: 'Trockenschlempe', re: /^getreide(trocken)?schlempe/i, maxFmKg: 4, source: LFL },
  { id: 'glutenFeed', name: 'Maiskleberfutter', re: /^maiskleberfutter/i, maxFmKg: 4, source: LFL },
  { id: 'sunflowerMeal', name: 'Sonnenblumenextraktionsschrot', re: /^sonnenblumenextraktionsschrot/i, maxFmKg: 3, source: LFL },
  { id: 'soyCake', name: 'Sojakuchen', re: /^soja(bohnen)?(press)?kuchen/i, maxFmKg: 3, source: LFL },
  { id: 'brewersGrains', name: 'Biertreber', re: /^biertreber/i, maxFmKg: 12, source: 'LfL Bayern 2011' },
  { id: 'maltSprouts', name: 'Malzkeime', re: /^malzkeime/i, maxPercent: 15, maxFmKg: 1, source: LFL },
]);

/** Höchstanteil im Mischfutter als Vorgabe, % @param {string} name Tabelleneintrag */
export const usualMaxPercent = (name) => FOOD_LIMITS.find((l) => l.maxPercent !== undefined && l.re.test(name))?.maxPercent;

/**
 * Menge eines Futters der Ration, die unter eine Grenze fällt, kg FM. Mischfutter mit bekannter Zusammensetzung zählt mit seinen Bestandteilen.
 * @param {FoodLimit} limit @param {NutritionPart[]} parts @param {Record<string, any>} feeds
 */
export function limitedFmKg(limit, parts, feeds) {
  return parts.reduce((sum, p) => {
    const fmKg = p.dmKg / (feeds[p.key]?.dmFraction || 0.88);
    const components = p.nutrients?.own?.analysis.components;
    if (components) return sum + components.reduce((s, c) => s + (limit.re.test(c.entry?.name ?? c.name) ? (fmKg * c.percent) / 100 : 0), 0);
    return sum + (limit.re.test(p.nutrients?.table?.name ?? p.name) ? fmKg : 0);
  }, 0);
}
