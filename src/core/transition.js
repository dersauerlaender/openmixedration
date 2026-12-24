// Rationsübergang: In den ersten N Tagen einer neuen Ration B wird anteilig aus der vorherigen Ration A und B gemischt.
// Tag k von N bekommt k ÷ (N + 1) neue Ration, ab Tag N + 1 gilt B voll (siehe Konzept, „Rationsübergang“).

import { isBaleRation } from './balerations.js';
import { activeRation } from './masterdata.js';
import { amountToDmPerAnimal, rationPerAnimal } from './ration.js';
import { groupFeedingFactor } from './unloading.js';

/** @typedef {import('./types.js').Ration} Ration */
/** @typedef {import('./types.js').Feed} Feed */

/** Längster Übergang in Tagen */
export const MAX_TRANSITION_DAYS = 60;

const DAY_MS = 86_400_000;
const dayNo = (/** @type {string} */ iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
/** @param {string} iso @param {number} n */
export const shiftDate = (iso, n) => new Date((dayNo(iso) + n) * DAY_MS).toISOString().slice(0, 10);
const same = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Vorherige Mischration A: die am Tag vor dem Start von B gültige Ration der Hauptgruppe von B. Keine, wenn es keine gab oder eine
 * der beiden „Ballen frei“ ist.
 * @param {Record<string, any>} rations @param {any} ration B
 * @returns {any|undefined}
 */
export function previousRation(rations, ration) {
  if (isBaleRation(ration) || !/^\d{4}-\d{2}-\d{2}$/.test(ration.validFrom ?? '')) return undefined;
  const others = Object.fromEntries(Object.entries(rations).filter(([id]) => id !== ration.id));
  const old = activeRation(others, ration.groupId, shiftDate(ration.validFrom, -1));
  return old && !isBaleRation(old) ? old : undefined;
}

/**
 * Stand des Übergangs an einem Tag, null außerhalb der Übergangstage oder ohne vorherige Ration.
 * `fullFrom`: erster Tag mit voller neuer Ration.
 * @param {Record<string, any>} rations @param {any} ration B @param {string} date YYYY-MM-DD
 * @returns {{day:number, days:number, share:number, fullFrom:string, from:any}|null}
 */
export function transitionState(rations, ration, date) {
  const days = ration?.transitionDays;
  if (!(Number.isInteger(days) && days > 0)) return null;
  const day = dayNo(date) - dayNo(ration.validFrom) + 1;
  if (!(day >= 1 && day <= days)) return null;
  const from = previousRation(rations, ration);
  return from ? { day, days, share: day / (days + 1), fullFrom: shiftDate(ration.validFrom, days), from } : null;
}

/** Menge × Faktor @param {any} spec @param {number} k */
const scaled = (spec, k) => ({ ...spec, value: spec.value * k });
/** @param {any} item @param {number} k */
const withLimits = (item, k) => item.feeds.map((/** @type {any} */ f) => ({ ...f, ...(f.min ? { min: scaled(f.min, k) } : {}), ...(f.max ? { max: scaled(f.max, k) } : {}) }));

/** Position mit fester Menge in kg TM je Tier und Tag @param {any} item @param {number} dmKg @param {number} limitFactor für Grenzen einer Kategorie-Position */
function withDm(item, dmKg, limitFactor) {
  const spec = { value: dmKg, basis: 'dm', per: 'animal' };
  return item.kind === 'category' ? { ...item, target: spec, feeds: withLimits(item, limitFactor) } : { ...item, amount: spec };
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

  // Feste Teilmengen und Bereiche (kg FM) einer kleineren Position mitverkleinern, sonst passen sie nicht mehr hinein
  let steps = to.sequence.steps.map((/** @type {any} */ s) => {
    const k = s.kind === 'load' ? Math.min(1, ratio.get(s.itemId) ?? 1) : 1;
    if (k === 1) return s;
    const q = s.quantity;
    if (q.type === 'range') return { ...s, quantity: { ...q, minFmKg: q.minFmKg * k, maxFmKg: q.maxFmKg * k } };
    return q.type === 'fixed' && q.fmKg !== undefined ? { ...s, quantity: { ...q, fmKg: q.fmKg * k } } : s;
  });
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

/**
 * Ration B, wie sie an einem Tag gefüttert wird: im Übergang gemischt, mit `transition` (Tag, Tage, Anteil, vorherige Ration). Lief
 * beim Start von B noch der Übergang von A, zählt für A die Mischung vom Tag davor. Lässt sich A nicht rechnen (z. B. Mischlager
 * inzwischen leer), gilt B voll und `transition.failed` ist gesetzt.
 * @param {Record<string, any>} rations @param {any} ration B @param {string} date @param {Record<string, Feed>} feeds
 * @returns {any}
 */
export function rationOnDay(rations, ration, date, feeds) {
  const t = transitionState(rations, ration, date);
  if (!t) return ration;
  const transition = { day: t.day, days: t.days, share: t.share, fromRationId: t.from.id, fromRationName: t.from.name };
  try {
    const from = rationOnDay(rations, t.from, shiftDate(ration.validFrom, -1), feeds);
    const mix = mixRations(from, ration, t.share, feeds);
    return mix.changed ? { ...mix.ration, transition } : ration;
  } catch {
    return { ...ration, transition: { ...transition, share: 1, failed: true } };
  }
}

/**
 * Die an einem Tag gefütterte Ration einer Gruppe, im Übergang gemischt.
 * @param {Record<string, any>} rations @param {string} groupId @param {string} date @param {Record<string, Feed>} feeds
 */
export function feedingRation(rations, groupId, date, feeds) {
  const ration = activeRation(rations, groupId, date);
  return ration ? rationOnDay(rations, ration, date, feeds) : undefined;
}

/**
 * Ration einer gespeicherten Fütterung, zum Korrigieren: im Übergang wieder mit dem gespeicherten Anteil gemischt. undefined, wenn sich
 * die Mischung nicht mehr herstellen lässt.
 * @param {Record<string, any>} rations @param {any} payload @param {Record<string, Feed>} feeds
 */
export function rationOfFeeding(rations, payload, feeds) {
  const ration = rations[payload.rationId];
  const t = payload.transition;
  if (!ration || !t || t.failed) return ration;
  const old = rations[t.fromRationId];
  if (!old) return undefined;
  try {
    const from = rationOnDay(rations, old, shiftDate(ration.validFrom, -1), feeds);
    return { ...mixRations(from, ration, t.share, feeds).ration, transition: t };
  } catch {
    return undefined;
  }
}

/**
 * Rationen, aus denen eine Gruppe an einem Tag gefüttert wird: die gültige, im Übergang auch die vorherige.
 * @param {Record<string, any>} rations @param {string} groupId @param {string} date @returns {any[]}
 */
export function rationsInUse(rations, groupId, date) {
  const ration = activeRation(rations, groupId, date);
  if (!ration) return [];
  const t = transitionState(rations, ration, date);
  return t ? [ration, t.from] : [ration];
}
