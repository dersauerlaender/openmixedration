// Eigene Mindest- und Höchstmengen je Futtermittel und Gruppe. Sie stehen an der Gruppe (`feedLimits`), weil Trockensteher andere Mengen vertragen als Milchkühe.

/** @typedef {import('./rationnutrients.js').NutritionPart} NutritionPart */
/** @typedef {'fm'|'dm'|'percent'} LimitUnit kg FM bzw. kg TM je Tier und Tag oder % der TM */
/** @typedef {{unit:LimitUnit, min?:number, max?:number}} AmountLimit */
/** @typedef {Record<string, AmountLimit>} FeedLimits je Futtermittel */

export const LIMIT_UNITS = /** @type {const} */ (['fm', 'dm', 'percent']);

/**
 * Menge jedes Futtermittels der Ration in allen drei Einheiten, je Tier und Tag.
 * @param {NutritionPart[]} parts @param {Record<string, any>} feeds
 * @returns {Record<string, {name:string, fm?:number, dm:number, percent:number}>} fm fehlt ohne TS-Gehalt
 */
export function feedAmounts(parts, feeds) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.dmKg), 0);
  /** @type {ReturnType<typeof feedAmounts>} */
  const out = {};
  for (const p of parts) {
    if (!(p.dmKg > 0)) continue;
    const ts = feeds[p.key]?.dmFraction;
    out[p.key] = { name: p.name, ...(ts > 0 ? { fm: p.dmKg / ts } : {}), dm: p.dmKg, percent: (p.dmKg / total) * 100 };
  }
  return out;
}

/**
 * Mengen der Ration gegen die eigenen Grenzen. Geprüft wird nur, was in der Ration steht: Ein Mindestwert heißt „wenn, dann mindestens“.
 * @param {ReturnType<typeof feedAmounts>} amounts @param {FeedLimits|undefined} limits
 * @returns {{feedId:string, name:string, unit:LimitUnit, value:number, min?:number, max?:number, kind?:'low'|'high'}[]}
 */
export function checkAmounts(amounts, limits) {
  return Object.entries(limits ?? {}).flatMap(([feedId, l]) => {
    const value = amounts[feedId]?.[l.unit];
    if (value === undefined) return [];
    const kind = l.min !== undefined && value < l.min - 1e-6 ? /** @type {const} */ ('low') : l.max !== undefined && value > l.max + 1e-6 ? /** @type {const} */ ('high') : undefined;
    return [{ feedId, name: amounts[feedId].name, unit: l.unit, value, ...(l.min === undefined ? {} : { min: l.min }), ...(l.max === undefined ? {} : { max: l.max }), ...(kind ? { kind } : {}) }];
  });
}

/** Zeilen des Formulars → Speicherform; Zeilen ohne Zahl entfallen, ohne Grenzen `undefined` @param {{feedId:string, unit:LimitUnit, min?:number, max?:number}[]} rows @returns {FeedLimits|undefined} */
export function cleanLimits(rows) {
  const list = rows.filter((r) => r.feedId && (isSet(r.min) || isSet(r.max))).map((r) => [r.feedId, { unit: r.unit, ...(isSet(r.min) ? { min: r.min } : {}), ...(isSet(r.max) ? { max: r.max } : {}) }]);
  return list.length ? Object.fromEntries(list) : undefined;
}

/** Leeres Feld kommt als NaN oder undefined @param {number|undefined} x */
const isSet = (x) => typeof x === 'number' && !Number.isNaN(x);

/** @param {FeedLimits|undefined} limits @param {Record<string, any>} feeds @returns {string[]} */
export function validateLimits(limits, feeds) {
  const problems = [];
  for (const [feedId, l] of Object.entries(limits ?? {})) {
    const name = feeds[feedId]?.name ?? 'Futtermittel';
    const list = [l.min, l.max].filter((x) => x !== undefined);
    if (list.some((x) => !Number.isFinite(x) || Number(x) < 0)) problems.push(`${name}: Grenzen dürfen nicht negativ sein.`);
    else if (l.max === 0) problems.push(`${name}: Die Höchstmenge muss größer als 0 sein.`);
    else if (l.unit === 'percent' && list.some((x) => Number(x) > 100)) problems.push(`${name}: Mehr als 100 % der TM geht nicht.`);
    else if (l.min !== undefined && l.max !== undefined && l.min > l.max) problems.push(`${name}: Die Mindestmenge ist größer als die Höchstmenge.`);
  }
  return problems;
}

/** Andere Einheit: Grenze über die Menge in der Ration umrechnen; geht das nicht, bleibt das Feld leer @param {{unit:LimitUnit, min?:number, max?:number}} row @param {LimitUnit} unit @param {{fm?:number, dm:number, percent:number}|undefined} amount */
export function changeLimitUnit(row, unit, amount) {
  const from = amount?.[row.unit], to = amount?.[unit];
  const convert = (/** @type {number|undefined} */ x) => (isSet(x) && from && to ? Math.round(((Number(x) * to) / from) * 10) / 10 : undefined);
  return { ...row, unit, min: convert(row.min), max: convert(row.max) };
}

/** Übliche Höchstmengen für Milchkühe, einzelne Angaben aus Beratungsunterlagen. Nur ein Anhalt, die Quellen weichen voneinander ab. @type {{re:RegExp, text:string}[]} */
const HINTS = [
  { re: /press-?schnitzel/i, text: 'bis 25 % der TM (Gruber Tabelle 2026)' },
  { re: /biertreber/i, text: 'bis 12 kg FM (LfL Bayern)' },
  { re: /raps(extraktions)?schrot/i, text: 'bis 4 kg FM (UFOP)' },
  { re: /ackerbohne|erbse/i, text: 'bis 4 kg FM (Landesanstalt Thüringen)' },
  { re: /weizen|gerste|roggen|triticale/i, text: 'Getreide zusammen bis etwa 4 kg (Agrarheute 2020)' },
];

/** Anhaltswert zum Namen des Futters; Silage, Stroh, Schlempe und Kleie aus Getreide sind etwas anderes @param {string} name */
export const limitHint = (name) => (/silage|gps|ganzpflanze|stroh|schlempe|kleie/i.test(name) && !/schnitzel|treber/i.test(name) ? undefined : HINTS.find((h) => h.re.test(name))?.text);
