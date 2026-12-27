// Zwei Rationen anteilig mischen (Rationsübergang, Weide zwischen zwei Rationen) und Positionen in ihrer Menge ändern.

import { amountToDmPerAnimal, rationPerAnimal } from './ration.js';
import { groupFeedingFactor } from './unloading.js';

/** @typedef {import('./types.js').Feed} Feed */

export const same = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Menge × Faktor @param {any} spec @param {number} k */
const scaled = (spec, k) => ({ ...spec, value: spec.value * k });
/** @param {any} item @param {number} k */
const withLimits = (item, k) => item.feeds.map((/** @type {any} */ f) => ({ ...f, ...(f.min ? { min: scaled(f.min, k) } : {}), ...(f.max ? { max: scaled(f.max, k) } : {}) }));

/** Position mit fester Menge in kg TM je Tier und Tag @param {any} item @param {number} dmKg @param {number} limitFactor für Grenzen einer Kategorie-Position */
export function withDm(item, dmKg, limitFactor) {
  const spec = { value: dmKg, basis: 'dm', per: 'animal' };
  return item.kind === 'category' ? { ...item, target: spec, feeds: withLimits(item, limitFactor) } : { ...item, amount: spec };
}

/**
 * Feste Teilmengen und Bereiche (kg FM) kleiner gewordener Positionen mitverkleinern, sonst passen sie nicht mehr hinein. Größere bleiben, außer mit `cap` über 1.
 * @param {any[]} steps @param {Map<string, number>} ratio Menge neu ÷ alt je Position @param {number} [cap] größter Faktor @returns {any[]}
 */
export function shrinkSteps(steps, ratio, cap = 1) {
  return steps.map((s) => {
    const k = s.kind === 'load' ? Math.min(cap, ratio.get(s.itemId) ?? 1) : 1;
    if (k === 1) return s;
    const q = s.quantity;
    if (q.type === 'range') return { ...s, quantity: { ...q, minFmKg: q.minFmKg * k, maxFmKg: q.maxFmKg * k } };
    return q.type === 'fixed' && q.fmKg !== undefined ? { ...s, quantity: { ...q, fmKg: q.fmKg * k } } : s;
  });
}

/** Praktisch runden: große Mengen auf ganze kg, kleine auf 10 g, unter 1 auf 1 g @param {number} x */
const practical = (x) => { const f = x >= 100 ? 1 : x >= 10 ? 10 : x >= 1 ? 100 : 1000; return Math.round(x * f) / f; };

/**
 * Alle Mengen am Trog im gleichen Verhältnis ändern, gerundet: Die Mischung bleibt gleich. „Je 1000 kg Mischung“ folgt von selbst, Zufütterung und Weide bleiben.
 * @param {any} ration @param {number} k
 */
export function scaleItems(ration, k) {
  const spec = (/** @type {any} */ s) => (Number.isFinite(s?.value) ? { ...s, value: practical(s.value * k) } : s);
  const items = ration.items.map((/** @type {any} */ i) => (i.kind === 'category' ? { ...i, target: spec(i.target), feeds: i.feeds.map((/** @type {any} */ f) => ({ ...f, ...(f.min ? { min: spec(f.min) } : {}), ...(f.max ? { max: spec(f.max) } : {}) })) } : i.kind === 'feed' && i.amount.per !== 'mix1000' ? { ...i, amount: spec(i.amount) } : i));
  return { ...ration, items, sequence: { ...ration.sequence, steps: shrinkSteps(ration.sequence.steps, new Map(items.map((/** @type {any} */ i) => [i.id, k])), Infinity) } };
}

/** Kennung, an der gleiche Positionen in A und B erkannt werden @param {any} item @param {Record<string, Feed>} feeds @param {number} factor */
function itemKey(item, feeds, factor) {
  if (item.kind !== 'category') return `feed:${item.feedId}`;
  const dm = (/** @type {any} */ spec, /** @type {string} */ feedId) => (spec ? (amountToDmPerAnimal(spec, feeds[feedId].dmFraction) * factor).toPrecision(9) : '');
  return `category:${item.categoryId}:${item.feeds.map((/** @type {any} */ f) => `${f.feedId}|${dm(f.min, f.feedId)}|${dm(f.max, f.feedId)}`).sort().join(',')}`;
}

/**
 * Mischung aus A und B: Menge = (1 − Anteil) × A + Anteil × B in kg TM je Tier und Tag, eine fehlende Position zählt 0. Gleiche
 * Positionen mit gleicher Menge bleiben wie in B. Alles andere (Zuschlag, Stunden, Zufütterung, Weide) kommt aus B.
 * Ohne Unterschied zwischen A und B kommt B unverändert zurück.
 * @param {any} from A @param {any} to B @param {number} share Anteil B, 0–1 @param {Record<string, Feed>} feeds
 * @returns {{ration:any, changed:boolean}}
 */
export function mixRations(from, to, share, feeds) {
  // War die Gruppe in A nur mitgefüttert, zählt ihre eigene Menge je Tier
  const factor = groupFeedingFactor(from, feeds, to.groupId);
  const dmA = new Map(rationPerAnimal(from, feeds).map((r) => [r.itemId, r.dmKg * factor]));
  const dmB = new Map(rationPerAnimal(to, feeds).map((r) => [r.itemId, r.dmKg]));
  const openA = from.items.map((/** @type {any} */ item) => ({ item, key: itemKey(item, feeds, factor) }));
  /** @type {Map<string, string>} Position in A → Position in der Mischung */
  const mixedId = new Map();
  let changed = false;
  const parts = to.items.map((/** @type {any} */ item) => {
    const key = itemKey(item, feeds, 1);
    const i = openA.findIndex((/** @type {any} */ x) => x.key === key);
    const match = i < 0 ? undefined : openA.splice(i, 1)[0].item;
    if (match) mixedId.set(match.id, item.id);
    const a = match ? /** @type {number} */ (dmA.get(match.id)) : 0;
    const b = /** @type {number} */ (dmB.get(item.id));
    if (match ? !same(a, b) : b > 0) changed = true;
    return { item, a, b, match, dmKg: (1 - share) * a + share * b };
  });
  if (!changed && !openA.length) return { ration: to, changed: false };

  /** @type {Map<string, number>} Verhältnis Mischung ÷ B je geänderter Position */
  const ratio = new Map();
  const items = parts.map((/** @type {any} */ p) => {
    // „je 1000 kg Mischung“ bezieht sich auf die übrige Mischung, die sich ändert: hier als feste Menge
    if (p.match && same(p.a, p.b) && p.item.amount?.per !== 'mix1000') return p.item;
    if (p.b > 0) ratio.set(p.item.id, p.dmKg / p.b);
    return withDm(p.item, p.dmKg, p.match ? 1 : share);
  });
  // Nur in A: eigene Kennung, weil eine kopierte Ration dieselben Kennungen haben kann
  for (const { item } of openA) {
    const id = `from:${item.id}`;
    mixedId.set(item.id, id);
    items.push({ ...withDm(item, (1 - share) * /** @type {number} */ (dmA.get(item.id)), (1 - share) * factor), id });
  }

  let steps = shrinkSteps(to.sequence.steps, ratio);
  const onlyA = new Set(openA.map((/** @type {any} */ x) => x.item.id));
  const loadsA = from.sequence.steps.filter((/** @type {any} */ s) => s.kind === 'load').map((/** @type {any} */ s) => s.itemId);
  loadsA.forEach((/** @type {string} */ itemId, /** @type {number} */ i) => {
    if (!onlyA.has(itemId) || loadsA.indexOf(itemId) !== i) return;
    const before = i > 0 ? mixedId.get(loadsA[i - 1]) : undefined;
    const at = steps.findLastIndex((/** @type {any} */ s) => s.kind === 'load' && (before === undefined || s.itemId === before)) + 1;
    const id = /** @type {string} */ (mixedId.get(itemId));
    steps = [...steps.slice(0, at), { kind: 'load', id: `step:${id}`, itemId: id, quantity: { type: 'fixed' } }, ...steps.slice(at)];
  });
  return { ration: { ...to, items, sequence: { ...to.sequence, steps } }, changed: true };
}
