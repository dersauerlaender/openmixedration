// Übliche Höchstmengen für Milchkühe: Vorgaben mit Quelle, in den Einstellungen änderbar. Alles Futter zählt zusammen, auch Bestandteile von Mischfutter.

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */
/**
 * @typedef {{maxPercent?:number, maxFmKg?:number, maxDmPercent?:number}} FoodLimitValues
 *   maxPercent: Anteil im Mischfutter, % der FM; maxFmKg: kg FM je Kuh und Tag; maxDmPercent: % der TM der ganzen Ration
 * @typedef {{id:string, name:string, re:RegExp, source:string} & FoodLimitValues} FoodLimit re: Name des Tabelleneintrags oder Bestandteils; source leer = keine Quelle gefunden, deshalb keine Vorgabe
 */

const LKV = 'LKV Sachsen 2021';
const LFL = 'LfL Bayern 2013';
const SHEET = 'LfL Bayern, Futtermittelblatt';
const GRUB = 'Gruber Tabelle 2026';
/**
 * Nennt eine Quelle Empfehlung und erprobte Höchstmenge, gilt die erprobte. Ausnahme nasses Futter ohne Struktur (Biertreber, Kartoffeln): obere Empfehlung.
 * @type {readonly FoodLimit[]}
 */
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
  { id: 'rapeseedCake', name: 'Rapskuchen', re: /^raps(press)?kuchen/i, maxFmKg: 2.5, maxDmPercent: 10, source: `${LFL}, ${GRUB}` },
  { id: 'beans', name: 'Ackerbohnen', re: /^ackerbohnen?$/i, maxFmKg: 4, maxDmPercent: 15, source: `${LFL}, ${GRUB}` },
  { id: 'peas', name: 'Erbsen', re: /^(futter)?erbsen?$/i, maxFmKg: 4, maxDmPercent: 15, source: `${LFL}, ${GRUB}` },
  { id: 'lupins', name: 'Lupinen', re: /^(süß)?lupinen?(,.*)?$/i, maxFmKg: 4, source: LFL },
  { id: 'soybeans', name: 'Sojabohnen', re: /^sojabohnen?$/i, maxFmKg: 3, source: LFL },
  { id: 'soyCake', name: 'Sojakuchen', re: /^soja(bohnen)?(press)?kuchen/i, maxFmKg: 3, source: LFL },
  { id: 'sunflowerMeal', name: 'Sonnenblumenextraktionsschrot', re: /^sonnenblumenextraktionsschrot/i, maxFmKg: 3, source: LFL },
  { id: 'sunflowerCake', name: 'Sonnenblumenkuchen', re: /^sonnenblumen(press)?kuchen/i, maxFmKg: 2.5, source: LFL },
  { id: 'linseedCake', name: 'Leinkuchen', re: /^lein(press)?kuchen/i, maxPercent: 25, source: 'LfL Bayern, Merkblatt 2023' },
  { id: 'hempCake', name: 'Hanfkuchen', re: /^hanf(press)?kuchen/i, maxFmKg: 2, source: SHEET },
  { id: 'ddgs', name: 'Trockenschlempe', re: /^getreide(trocken)?schlempe/i, maxFmKg: 4, source: LFL },
  { id: 'glutenFeed', name: 'Maiskleberfutter', re: /^maiskleberfutter/i, maxFmKg: 4, source: LFL },
  { id: 'maltSprouts', name: 'Malzkeime', re: /^malzkeime/i, maxPercent: 15, maxFmKg: 1, source: LFL },
  { id: 'brewersGrains', name: 'Biertreber', re: /^biertreber/i, maxFmKg: 12, maxDmPercent: 15, source: `${LFL}, ${GRUB}` },
  { id: 'pressedPulp', name: 'Pressschnitzel', re: /press-?schnitzel/i, maxDmPercent: 25, source: GRUB },
  { id: 'potatoPulp', name: 'Kartoffelpülpe', re: /^kartoffel(press)?pülpe/i, maxFmKg: 15, maxDmPercent: 10, source: `${SHEET}, ${GRUB}` },
  { id: 'potatoes', name: 'Kartoffeln', re: /^(futter)?kartoffeln?$/i, maxFmKg: 10, source: SHEET },
  { id: 'beets', name: 'Futter- und Zuckerrüben', re: /^(futterr+übe|zuckerrübe)n?$/i, maxDmPercent: 15, source: SHEET },
  { id: 'carrots', name: 'Möhren', re: /^(möhren?|karotten?)$/i, maxDmPercent: 15, source: SHEET },
  { id: 'molasses', name: 'Melasse', re: /^melasse($|[ ,])/i, maxDmPercent: 5, source: GRUB },
  { id: 'straw', name: 'Stroh', re: /^(stroh|(gersten|weizen|hafer|roggen|triticale)stroh)/i, maxDmPercent: 5, source: GRUB },
  // Ohne Quelle: keine Vorgabe, eigener Wert möglich
  { id: 'soyMeal', name: 'Sojaextraktionsschrot', re: /^soja(bohnen)?(extraktions?)?schrot/i, source: '' },
  { id: 'linseedMeal', name: 'Leinextraktionsschrot', re: /^leinextraktionsschrot/i, source: '' },
  { id: 'linseed', name: 'Leinsamen', re: /^lein(samen|saat)/i, source: '' },
  { id: 'rapeseed', name: 'Rapssaat', re: /^rapssaat/i, source: '' },
  { id: 'palmKernel', name: 'Palmkernkuchen', re: /^palmkern(press)?kuchen/i, source: '' },
  { id: 'coconut', name: 'Kokoskuchen', re: /^kokos(press)?kuchen/i, source: '' },
  { id: 'wheatGluten', name: 'Weizenkleberfutter', re: /^weizenkleberfutter/i, source: '' },
  { id: 'rawStillage', name: 'Press- und Dünnschlempe', re: /^(pressschlempe|getreide-dünnschlempe)/i, source: '' },
  { id: 'driedPulp', name: 'Trocken- und Melasseschnitzel', re: /^(trocken|melasse)schnitzel/i, source: '' },
  { id: 'soyHulls', name: 'Sojabohnenschalen', re: /^sojabohnenschalen/i, source: '' },
  { id: 'citrusPulp', name: 'Zitrustrester', re: /^zitrustrester/i, source: '' },
  { id: 'carrotPulp', name: 'Möhrentrester', re: /^möhrentrester/i, source: '' },
  { id: 'wetMaize', name: 'Feuchtmais und Maiskolben', re: /^(feuchtmais|maiskolben|ccm|lks)/i, source: '' },
  { id: 'tapioca', name: 'Tapioka', re: /^tapio[ck]a/i, source: '' },
]);

export const FOOD_LIMIT_KEYS = /** @type {const} */ (['maxFmKg', 'maxDmPercent', 'maxPercent']);

/**
 * Höchstmengen mit den Änderungen aus den Einstellungen (Stammdaten `setting`/`foodLimits`). Gespeichert sind je Futter nur Abweichungen, null = keine Grenze; so kommen bessere Vorgaben später von selbst an.
 * @param {any} master @returns {(FoodLimit & {changed:boolean})[]}
 */
export function foodLimitsOf(master) {
  const saved = master?.setting?.foodLimits ?? {};
  return FOOD_LIMITS.map((l) => {
    const own = saved[l.id] ?? {};
    /** @type {any} */
    const out = { ...l, changed: false };
    for (const key of FOOD_LIMIT_KEYS) {
      if (own[key] === undefined) continue;
      if (own[key] === null) delete out[key]; else if (Number.isFinite(own[key])) out[key] = own[key];
      if (out[key] !== l[key]) out.changed = true;
    }
    return out;
  });
}

/** Werte des Formulars → Speicherform: nur Abweichungen von der Vorgabe, `undefined` = Vorgabe @param {Record<string, FoodLimitValues>} rows @returns {Record<string, Record<string, number|null>|undefined>} */
export function foodLimitChanges(rows) {
  return Object.fromEntries(FOOD_LIMITS.map((l) => {
    const diff = FOOD_LIMIT_KEYS.flatMap((key) => { const x = rows[l.id]?.[key]; const value = typeof x === 'number' && !Number.isNaN(x) ? x : undefined; return value === l[key] ? [] : [[key, value ?? null]]; });
    return [l.id, diff.length ? Object.fromEntries(diff) : undefined];
  }));
}

/** @param {Record<string, FoodLimitValues>} rows @returns {string[]} */
export function validateFoodLimits(rows) {
  return FOOD_LIMITS.flatMap((l) => FOOD_LIMIT_KEYS.flatMap((key) => {
    const x = rows[l.id]?.[key];
    if (x === undefined || Number.isNaN(x)) return [];
    const max = 100;
    return x >= 0 && x <= max ? [] : [`${l.name}: ${key === 'maxFmKg' ? 'Tagesmenge 0 bis 100 kg FM.' : 'Anteil 0 bis 100 %.'}`];
  }));
}

/** Höchstanteil im Mischfutter als Vorgabe, % @param {string} name Tabelleneintrag @param {readonly FoodLimit[]} [limits] */
export const usualMaxPercent = (name, limits = FOOD_LIMITS) => limits.find((l) => l.maxPercent !== undefined && l.re.test(name))?.maxPercent;

/**
 * Menge der Ration, die unter eine Grenze fällt, kg FM und kg TM. Mischfutter mit bekannter Zusammensetzung zählt mit seinen Bestandteilen.
 * @param {FoodLimit} limit @param {NutritionPart[]} parts @param {Record<string, any>} feeds
 */
export function limitedKg(limit, parts, feeds) {
  return parts.reduce((sum, p) => {
    const components = p.nutrients?.own?.analysis.components;
    const share = components ? components.reduce((s, c) => s + (limit.re.test(c.entry?.name ?? c.name) ? c.percent / 100 : 0), 0) : limit.re.test(p.nutrients?.table?.name ?? p.name) ? 1 : 0;
    return { fm: sum.fm + (share * p.dmKg) / (feeds[p.key]?.dmFraction || 0.88), dm: sum.dm + share * p.dmKg };
  }, { fm: 0, dm: 0 });
}
/** @param {FoodLimit} limit @param {NutritionPart[]} parts @param {Record<string, any>} feeds */
export const limitedFmKg = (limit, parts, feeds) => limitedKg(limit, parts, feeds).fm;

/**
 * Tagesmengen als Grenzen zum Rechnen: Menge und Höchstwert in derselben Einheit
 * @param {readonly FoodLimit[]} daily @param {Record<string, any>} feeds @param {number} intake kg TM der ganzen Ration
 * @returns {{limit:FoodLimit, unit:'fm'|'dm', max:number, amount:(parts:NutritionPart[]) => number}[]}
 */
export const dailyCaps = (daily, feeds, intake) => daily.flatMap((limit) => [
  ...(limit.maxFmKg === undefined ? [] : [{ limit, unit: /** @type {const} */ ('fm'), max: limit.maxFmKg, amount: (/** @type {NutritionPart[]} */ parts) => limitedKg(limit, parts, feeds).fm }]),
  ...(limit.maxDmPercent === undefined ? [] : [{ limit, unit: /** @type {const} */ ('dm'), max: (limit.maxDmPercent / 100) * intake, amount: (/** @type {NutritionPart[]} */ parts) => limitedKg(limit, parts, feeds).dm }]),
]);

/** Eigene Namen wie „Gerste gequetscht“ auf eine Grenze beziehen */
const NAMES = /** @type {[RegExp, string][]} */ ([[/press-?schnitzel/i, 'pressedPulp'], [/biertreber/i, 'brewersGrains'], [/raps(extraktions)?schrot/i, 'rapeseedMeal'], [/ackerbohne/i, 'beans'], [/erbse/i, 'peas'], [/weizen|gerste|roggen|triticale/i, 'grain']]);
const text = (/** @type {number} */ x) => String(x).replace('.', ',');
/** Übliche Höchstmenge zum Namen eines Futters, als Anhalt; Silage, Schlempe und Kleie aus Getreide sind etwas anderes @param {string} name @param {readonly FoodLimit[]} [limits] */
export function limitHint(name, limits = FOOD_LIMITS) {
  const byProduct = /silage|gps|ganzpflanze|stroh|schlempe|kleie|schale|pülpe/i.test(name) && !/press-?schnitzel|treber/i.test(name);
  const id = byProduct ? undefined : NAMES.find(([re]) => re.test(name))?.[1];
  const l = limits.find((x) => x.id === id) ?? limits.find((x) => x.re.test(name.trim()));
  if (!l) return undefined;
  const values = [...(l.maxFmKg === undefined ? [] : [`${text(l.maxFmKg)} kg FM`]), ...(l.maxDmPercent === undefined ? [] : [`${text(l.maxDmPercent)} % der TM`])];
  return values.length ? `${l.id === 'grain' ? 'Getreide zusammen ' : ''}bis ${values.join(' oder ')}` : undefined;
}
