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
