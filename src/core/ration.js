// Rationen: Umrechnung der Eingaben auf kg TM pro Tier und Soll-Berechnung für eine Fütterung.

import { fmToDm, dmToFm, assertDmFraction } from './units.js';

/** @typedef {import('./types.js').Feed} Feed */
/** @typedef {import('./types.js').AmountSpec} AmountSpec */
/** @typedef {import('./types.js').Ration} Ration */
/** @typedef {import('./types.js').RationItem} RationItem */
/** @typedef {import('./types.js').CategoryRationItem} CategoryRationItem */

/**
 * @param {Record<string, Feed>} feedsById
 * @param {string} feedId
 * @returns {Feed}
 */
function getFeed(feedsById, feedId) {
  const feed = feedsById[feedId];
  if (!feed) throw new Error(`Unbekanntes Futtermittel: ${feedId}`);
  return feed;
}

/**
 * Mengenangabe (pro Tier oder pro Gruppe, FM oder TM) → kg TM pro Tier und Tag.
 * 'mix1000' wird hier nicht behandelt, weil es von der übrigen Mischung abhängt.
 * @param {AmountSpec} spec
 * @param {number} dmFraction TS-Gehalt zur Umrechnung von FM
 * @returns {number}
 */
export function amountToDmPerAnimal(spec, dmFraction) {
  if (!spec || typeof spec.value !== 'number' || !Number.isFinite(spec.value) || spec.value < 0) {
    throw new RangeError('Ungültige Menge');
  }
  let value = spec.value;
  if (spec.per === 'group') {
    const ref = spec.referenceAnimalCount;
    if (typeof ref !== 'number' || !(ref > 0)) {
      throw new RangeError('Mengenangabe pro Gruppe braucht eine Referenz-Tierzahl größer 0');
    }
    value = value / ref;
  } else if (spec.per !== 'animal') {
    throw new RangeError(`Bezug ${spec.per} kann hier nicht umgerechnet werden`);
  }
  if (spec.basis === 'fm') return fmToDm(value, dmFraction);
  if (spec.basis === 'dm') return value;
  throw new RangeError(`Unbekannte Basis: ${spec.basis}`);
}

/**
 * TS-Gehalt, mit dem eine Kategorie-Position zwischen FM und TM umgerechnet wird:
 * die Angabe der Position, sonst der Mittelwert der aktiven Futtermittel.
 * @param {CategoryRationItem} item
 * @param {Record<string, Feed>} feedsById
 */
export function categoryReferenceDm(item, feedsById) {
  if (item.referenceDmFraction !== undefined) {
    assertDmFraction(item.referenceDmFraction);
    return item.referenceDmFraction;
  }
  if (!item.feeds.length) throw new Error(`Kategorie-Position ${item.id} hat keine aktiven Futtermittel`);
  const sum = item.feeds.reduce((s, f) => s + getFeed(feedsById, f.feedId).dmFraction, 0);
  return sum / item.feeds.length;
}

/**
 * Ration → kg TM und kg FM pro Tier und Tag je Position.
 * Positionen "je 1000 kg FM Mischung" beziehen sich auf die FM der übrigen Positionen.
 * Bei Kategorie-Positionen ist die FM nur geschätzt (über den Referenz-TS-Gehalt).
 * @param {Ration} ration
 * @param {Record<string, Feed>} feedsById
 * @returns {{itemId:string, kind:string, feedId?:string, categoryId?:string, dmKg:number, fmKg:number, fmEstimated:boolean}[]}
 */
export function rationPerAnimal(ration, feedsById) {
  /** @type {Map<string, {itemId:string, kind:string, feedId?:string, categoryId?:string, dmKg:number, fmKg:number, fmEstimated:boolean}>} */
  const result = new Map();

  for (const item of ration.items) {
    if (item.kind === 'feed' && item.amount.per !== 'mix1000') {
      const feed = getFeed(feedsById, item.feedId);
      const dmKg = amountToDmPerAnimal(item.amount, feed.dmFraction);
      result.set(item.id, { itemId: item.id, kind: 'feed', feedId: item.feedId, dmKg, fmKg: dmToFm(dmKg, feed.dmFraction), fmEstimated: false });
    } else if (item.kind === 'category') {
      if (item.target.per === 'mix1000') throw new RangeError('Kategorie-Positionen können nicht je 1000 kg Mischung angegeben werden');
      const refDm = categoryReferenceDm(item, feedsById);
      const dmKg = amountToDmPerAnimal(item.target, refDm);
      result.set(item.id, { itemId: item.id, kind: 'category', categoryId: item.categoryId, dmKg, fmKg: dmToFm(dmKg, refDm), fmEstimated: true });
    } else if (item.kind === 'ration') {
      throw new Error('Ration als Baustein wird noch nicht berechnet');
    }
  }

  const baseFmKg = [...result.values()].reduce((s, r) => s + r.fmKg, 0);
  for (const item of ration.items) {
    if (item.kind === 'feed' && item.amount.per === 'mix1000') {
      const feed = getFeed(feedsById, item.feedId);
      const amount = (item.amount.value / 1000) * baseFmKg;
      const dmKg = item.amount.basis === 'fm' ? fmToDm(amount, feed.dmFraction) : amount;
      result.set(item.id, { itemId: item.id, kind: 'feed', feedId: item.feedId, dmKg, fmKg: dmToFm(dmKg, feed.dmFraction), fmEstimated: false });
    }
  }

  // Reihenfolge der Ration beibehalten
  return ration.items.map((item) => /** @type {any} */ (result.get(item.id)));
}

/**
 * Soll einer Fütterung: Tierzahl × Ration × (1 + Restfutter-Zuschlag) × Stunden bis zur nächsten Fütterung / 24.
 * Die Ration gilt pro Tier und Tag; 24 Stunden ist der Standard, andere Abstände werden linear angepasst
 * (z. B. Samstag 25 Stunden, Sonntag 23 Stunden).
 * @param {Ration} ration
 * @param {Record<string, Feed>} feedsById
 * @param {{animalCount:number, refusalAllowance?:number, hours?:number}} options
 */
export function feedingTargets(ration, feedsById, options) {
  const animalCount = options.animalCount;
  const refusalAllowance = options.refusalAllowance ?? ration.refusalAllowance ?? 0;
  const hours = options.hours ?? ration.defaultIntervalHours ?? 24;
  if (!(animalCount >= 0)) throw new RangeError('Tierzahl muss 0 oder größer sein');
  if (!(hours > 0) || !Number.isFinite(hours)) throw new RangeError('Stunden bis zur nächsten Fütterung müssen größer 0 sein');
  if (!(refusalAllowance > -1)) throw new RangeError('Ungültiger Restfutter-Zuschlag');

  const factor = (animalCount * (1 + refusalAllowance) * hours) / 24;
  const items = rationPerAnimal(ration, feedsById).map((r) => ({ ...r, dmKg: r.dmKg * factor, fmKg: r.fmKg * factor }));
  return {
    factor,
    hours,
    items,
    totalDmKg: items.reduce((s, r) => s + r.dmKg, 0),
    totalFmKg: items.reduce((s, r) => s + r.fmKg, 0),
  };
}

/**
 * Positionen in der Reihenfolge, in der sie geladen werden. Ein aufgeteiltes Futtermittel steht beim ersten Ladeschritt, Positionen ohne Ladeschritt am Ende.
 * @template {{itemId:string}} T
 * @param {{sequence?:{steps?:any[]}}} ration @param {T[]} rows @returns {T[]}
 */
export function inLoadOrder(ration, rows) {
  const ids = (ration.sequence?.steps ?? []).filter((s) => s.kind === 'load').map((s) => s.itemId);
  const at = (/** @type {T} */ r) => { const i = ids.indexOf(r.itemId); return i < 0 ? ids.length : i; };
  return [...rows].sort((a, b) => at(a) - at(b));
}

/**
 * Prüft, ob die Mindest- und Höchstmengen einer Kategorie-Position zum Ziel passen:
 * Summe der Mindestmengen ≤ Ziel ≤ Summe der Höchstmengen.
 * Futtermittel ohne Höchstmenge zählen unbegrenzt. Verglichen wird in kg TM pro Tier.
 * @param {CategoryRationItem} item
 * @param {Record<string, Feed>} feedsById
 * @returns {{valid:boolean, errors:string[], targetDmKg:number, minDmKg:number, maxDmKg:number}}
 */
export function validateCategoryItem(item, feedsById) {
  /** @type {string[]} */
  const errors = [];
  if (!item.feeds.length) errors.push('Keine aktiven Futtermittel');
  const targetDmKg = amountToDmPerAnimal(item.target, categoryReferenceDm(item, feedsById));
  let minDmKg = 0;
  let maxDmKg = 0;
  for (const limit of item.feeds) {
    const feed = getFeed(feedsById, limit.feedId);
    const min = limit.min ? amountToDmPerAnimal(limit.min, feed.dmFraction) : 0;
    const max = limit.max ? amountToDmPerAnimal(limit.max, feed.dmFraction) : Infinity;
    if (min > max) errors.push(`${feed.name}: Mindestmenge größer als Höchstmenge`);
    minDmKg += min;
    maxDmKg += max;
  }
  const eps = 1e-9;
  if (minDmKg > targetDmKg + eps) errors.push('Summe der Mindestmengen liegt über dem Ziel');
  if (maxDmKg < targetDmKg - eps) errors.push('Summe der Höchstmengen liegt unter dem Ziel');
  return { valid: errors.length === 0, errors, targetDmKg, minDmKg, maxDmKg };
}

/** Rechenrest beim Hin- und Herrechnen abschneiden (840 bleibt 840), weit unter jeder Anzeige @param {number} x */
const clean = (x) => Number(x.toPrecision(12));

/** @param {any} item */
const specOf = (item) => (item.kind === 'category' ? item.target : item.amount);

/** TS-Gehalt einer Position zum Umrechnen, null ohne (gültiges) Futtermittel @param {any} item @param {Record<string, Feed>} feedsById */
function itemDm(item, feedsById) {
  try { return item.kind === 'category' ? categoryReferenceDm(item, feedsById) : getFeed(feedsById, item.feedId).dmFraction; } catch { return null; }
}

/**
 * Mengenangabe in einen anderen Bezug umrechnen, die Menge je Tier und Tag bleibt gleich. Ohne gültige Menge oder wenn der
 * TS-Gehalt bzw. die übrige Mischung fehlt, bleibt der Wert stehen.
 * @param {any} spec
 * @param {{basis:'fm'|'dm', per:'animal'|'group'|'mix1000'}} unit
 * @param {{dmFraction:number|null, animalCount?:number, baseFmKg:number}} ctx `animalCount`: neue Tierzahl bei „Gruppe“, `baseFmKg`: FM je Tier der übrigen Mischung
 */
export function convertAmount(spec, unit, { dmFraction, animalCount, baseFmKg }) {
  const { referenceAnimalCount: oldCount, ...rest } = spec;
  const count = unit.per === 'group' ? animalCount ?? oldCount : undefined;
  const out = { ...rest, basis: unit.basis, per: unit.per, ...(unit.per === 'group' ? { referenceAnimalCount: count } : {}) };
  // kg je Tier und Tag, die in einer Einheit des Bezugs stecken
  const share = (/** @type {string} */ per, /** @type {number|undefined} */ n) => (per === 'animal' ? 1 : per === 'group' ? 1 / /** @type {number} */ (n) : baseFmKg / 1000);
  const basis = spec.basis === unit.basis ? 1 : dmFraction === null ? NaN : unit.basis === 'dm' ? dmFraction : 1 / dmFraction;
  const value = (spec.value * share(spec.per, oldCount) * basis) / share(unit.per, count);
  if (Number.isFinite(value) && (value > 0 || spec.value === 0)) out.value = clean(value);
  return out;
}

/** FM je Tier und Tag aller vollständigen Positionen außer „je 1000 kg Mischung“ @param {any[]} items @param {Record<string, Feed>} feedsById */
function mixBaseFm(items, feedsById) {
  return items.reduce((sum, i) => {
    const spec = specOf(i);
    const dm = itemDm(i, feedsById);
    if (!spec || spec.per === 'mix1000' || dm === null) return sum;
    try { return sum + dmToFm(amountToDmPerAnimal(spec, dm), dm); } catch { return sum; }
  }, 0);
}

/**
 * Bezug einer Position wechseln (FM/TM, je Tier, Gruppe oder 1000 kg Mischung). Die Ration bleibt gleich: Der Wert wird
 * umgerechnet, ebenso die Grenzen einer Kategorie-Position. Positionen „je 1000 kg Mischung“ folgen, wenn sich dadurch die übrige
 * Mischung ändert, auf die sie sich beziehen.
 * @template {Ration} T
 * @param {T} ration @param {number} index @param {{basis:'fm'|'dm', per:'animal'|'group'|'mix1000'}} unit
 * @param {Record<string, Feed>} feedsById @param {number|undefined} animalCount Tierzahl für „Gruppe“
 * @returns {T}
 */
export function changeItemUnit(ration, index, unit, feedsById, animalCount) {
  const item = /** @type {any} */ (ration.items[index]);
  if (!item || !specOf(item)) return ration;
  const before = mixBaseFm(ration.items, feedsById);
  // Übrige Mischung aus Sicht dieser Position
  const others = mixBaseFm(ration.items.filter((_, i) => i !== index), feedsById);
  const ctx = { dmFraction: itemDm(item, feedsById), animalCount, baseFmKg: others };
  const changed = item.kind === 'category'
    ? { ...item, target: convertAmount(item.target, unit, ctx), feeds: item.feeds.map((/** @type {any} */ f) => {
      const dmFraction = feedsById[f.feedId]?.dmFraction ?? null;
      return { ...f, ...(f.min ? { min: convertAmount(f.min, unit, { ...ctx, dmFraction }) } : {}), ...(f.max ? { max: convertAmount(f.max, unit, { ...ctx, dmFraction }) } : {}) };
    }) }
    : { ...item, amount: convertAmount(item.amount, unit, ctx) };
  const items = ration.items.map((x, i) => (i === index ? changed : x));
  const after = mixBaseFm(items, feedsById);
  if (before > 0 && after > 0 && before !== after) {
    items.forEach((x, i) => {
      const spec = specOf(x);
      if (i !== index && spec?.per === 'mix1000' && spec.value > 0) items[i] = /** @type {any} */ ({ ...x, amount: { ...spec, value: clean((spec.value * before) / after) } });
    });
  }
  return { ...ration, items };
}

/** Tierzahl, auf die sich die Gruppen-Mengen der Ration beziehen (erste Position), sonst `fallback` @param {Ration} ration @param {number|undefined} fallback */
export function entryAnimalCount(ration, fallback) {
  return ration.items.map(specOf).find((s) => s?.per === 'group' && s.referenceAnimalCount > 0)?.referenceAnimalCount ?? fallback;
}

/**
 * Gruppen-Mengen auf eine andere Tierzahl umrechnen; die Mengen je Tier und damit die Ration bleiben gleich.
 * @template {Ration} T
 * @param {T} ration @param {number} animalCount @returns {T}
 */
export function withEntryAnimals(ration, animalCount) {
  const scale = (/** @type {any} */ s) => (s?.per !== 'group' ? s : { ...s, referenceAnimalCount: animalCount, value: s.referenceAnimalCount > 0 && Number.isFinite(s.value) ? clean((s.value / s.referenceAnimalCount) * animalCount) : s.value });
  return { ...ration, items: ration.items.map((/** @type {any} */ i) => (i.kind === 'category'
    ? { ...i, target: scale(i.target), feeds: i.feeds.map((/** @type {any} */ f) => ({ ...f, ...(f.min ? { min: scale(f.min) } : {}), ...(f.max ? { max: scale(f.max) } : {}) })) }
    : i.amount ? { ...i, amount: scale(i.amount) } : i)) };
}
