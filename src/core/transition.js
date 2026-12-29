// Rationsübergang: In den ersten N Tagen einer neuen Ration B wird anteilig aus der vorherigen Ration A und B gemischt.
// Tag k von N bekommt k ÷ (N + 1) neue Ration, ab Tag N + 1 gilt B voll (siehe Konzept, „Rationsübergang“).

import { isBaleRation } from './balerations.js';
import { activeRation } from './masterdata.js';
import { applyPasture, pastureOf } from './pasture.js';
import { mixRations } from './rationmix.js';

/** @typedef {import('./types.js').Ration} Ration */
/** @typedef {import('./types.js').Feed} Feed */

/** Längster Übergang in Tagen */
export const MAX_TRANSITION_DAYS = 60;

const DAY_MS = 86_400_000;
const dayNo = (/** @type {string} */ iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
/** @param {string} iso @param {number} n */
export const shiftDate = (iso, n) => new Date((dayNo(iso) + n) * DAY_MS).toISOString().slice(0, 10);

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

/**
 * Ration B, wie sie an einem Tag gefüttert wird: im Übergang gemischt, mit `transition` (Tag, Tage, Anteil, vorherige Ration). Lief
 * beim Start von B noch der Übergang von A, zählt für A die Mischung vom Tag davor. Lässt sich A nicht rechnen (z. B. Mischlager
 * inzwischen leer), gilt B voll und `transition.failed` ist gesetzt.
 * @param {Record<string, any>} rations @param {any} ration B @param {string} date @param {Record<string, Feed>} feeds
 * @returns {any}
 */
export function rationOnDay(rations, ration, date, feeds) {
  const t = transitionState(rations, ration, date);
  // Weide wirkt in beiden Rationen mit ihrer eigenen Angabe, danach wird gemischt
  const to = applyPasture(ration, feeds);
  if (!t) return to;
  const transition = { day: t.day, days: t.days, share: t.share, fromRationId: t.from.id, fromRationName: t.from.name };
  try {
    const from = rationOnDay(rations, t.from, shiftDate(ration.validFrom, -1), feeds);
    const mix = mixRations(from, to, t.share, feeds);
    return mix.changed ? { ...mix.ration, transition } : to;
  } catch {
    return { ...to, transition: { ...transition, share: 1, failed: true } };
  }
}

/**
 * Die an einem Tag gefütterte Ration einer Gruppe: nach Weide gekürzt, im Übergang gemischt.
 * @param {Record<string, any>} rations @param {string} groupId @param {string} date @param {Record<string, Feed>} feeds
 */
export function feedingRation(rations, groupId, date, feeds) {
  const ration = activeRation(rations, groupId, date);
  return ration ? rationOnDay(rations, ration, date, feeds) : undefined;
}

/**
 * Ration einer gespeicherten Fütterung, zum Korrigieren: mit Weide oder im Übergang so, wie sie gefüttert wurde (`payload.fed`). Fütterungen
 * im Übergang aus 0.111 bis 0.113 haben nur den Anteil und werden neu gemischt. undefined, wenn sich die Mischung nicht mehr herstellen lässt.
 * @param {Record<string, any>} rations @param {any} payload @param {Record<string, Feed>} feeds
 */
export function rationOfFeeding(rations, payload, feeds) {
  const ration = rations[payload.rationId];
  const t = payload.transition;
  if (ration && payload.fed) return { ...ration, ...payload.fed, ...(t ? { transition: t } : {}), ...(payload.pasture ? { pastureApplied: payload.pasture } : {}) };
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
 * Rationen, aus denen eine Gruppe an einem Tag gefüttert wird: die gültige, im Übergang auch die vorherige (und deren vorherige, wenn sie beim Start
 * selbst noch im Übergang war), bei „zwischen zwei
 * Rationen“ mit Weide auch die Ration bei voller Weide.
 * @param {Record<string, any>} rations @param {string} groupId @param {string} date @returns {any[]}
 */
export function rationsInUse(rations, groupId, date) {
  const ration = activeRation(rations, groupId, date);
  if (!ration) return [];
  /** @param {any} r @param {string} on @returns {any[]} */
  const mixedFrom = (r, on) => { const t = transitionState(rations, r, on); return t ? [r, ...mixedFrom(t.from, shiftDate(r.validFrom, -1))] : [r]; };
  const own = mixedFrom(ration, date);
  return own.flatMap((r) => (r.pastureEffect?.mode === 'between' && r.pastureEffect.full && pastureOf(r, r.groupId) > 0 ? [r, { ...r, items: r.pastureEffect.full.items }] : [r]));
}
