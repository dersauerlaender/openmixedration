// Fehlbeladung ausgleichen: Für einen Ladeschritt der Beladereihenfolge (nicht den letzten, fest, Futtermittel-
// Position) kann eingeschaltet werden, dass eine Fehlbeladung ausgeglichen werden darf. Weicht dieser Schritt ab,
// bietet die App an, die Futtermittel ab diesem Schritt im gleichen Verhältnis anzupassen: Es entsteht dieselbe
// Mischung mit mehr (oder weniger) Menge. Schon vorher fertig geladene Positionen bleiben, wie sie sind.
// Vor dem Entladen wird gefragt, ob das Mehr an die Hauptgruppe geht oder als Rest im Wagen bleibt.

import { evaluateLoading } from './loading.js';
import { toleranceBelow, toleranceAbove } from './thresholds.js';

/** @typedef {import('./types.js').Ration} Ration */
/** @typedef {ReturnType<typeof import('./ration.js').feedingTargets>} Targets */

/**
 * @typedef {Object} LoadAdjustment Angenommener Ausgleich (Teil der Beladung)
 * @property {string} stepId Ladeschritt, nach dem ausgeglichen wird
 * @property {string} at
 * @property {'main'|'rest'} [unloadMode] Mehr an die Hauptgruppe (Standard) oder als Rest im Wagen
 */

/**
 * Darf an diesem Schritt ausgeglichen werden (Einstellung möglich)? Ladeschritt einer Futtermittel-Position mit
 * fester Menge (ganz oder fest), nicht der letzte Ladeschritt.
 * @param {Ration} ration @param {string} stepId
 */
export function canCompensateAt(ration, stepId) {
  const loads = ration.sequence.steps.filter((s) => s.kind === 'load');
  const i = loads.findIndex((s) => s.id === stepId);
  if (i < 0 || i === loads.length - 1) return false;
  const step = /** @type {import('./types.js').LoadLoadStep} */ (loads[i]);
  const item = ration.items.find((x) => x.id === step.itemId);
  return item?.kind === 'feed' && step.quantity.type === 'fixed';
}

/** Rationspositionen, die ein Ausgleich an diesem Schritt anpasst: alle mit einem Ladeschritt ab hier @param {Ration} ration @param {string} stepId */
export function compensatedItemIds(ration, stepId) {
  const idx = ration.sequence.steps.findIndex((s) => s.id === stepId);
  return [...new Set(ration.sequence.steps.slice(idx).filter((s) => s.kind === 'load').map((s) => /** @type {any} */ (s).itemId))];
}

/**
 * Verhältnis Ist ÷ Soll des Ausgleich-Schritts (aus dem ursprünglichen Soll). null ohne Ist.
 * @param {import('./loading.js').LoadingSession} session @param {Ration} ration @param {Record<string, any>} feeds @param {Targets} base
 * @param {string} stepId
 */
export function compensationFactor(session, ration, feeds, base, stepId) {
  const e = evaluateLoading(session, ration, feeds, base);
  const s = /** @type {any} */ (e.steps.find((x) => x.stepId === stepId));
  const target = s?.target?.fmKg;
  if (!s || !(target > 0) || !(s.actualFmKg > 0)) return null;
  return s.actualFmKg / target;
}

/**
 * Soll mit Ausgleich: die betroffenen Positionen × Faktor, Summen neu.
 * @param {Targets} base @param {Ration} ration @param {string} stepId @param {number} factor
 */
export function scaleTargets(base, ration, stepId, factor) {
  const ids = new Set(compensatedItemIds(ration, stepId));
  const items = base.items.map((it) => (ids.has(it.itemId) ? { ...it, fmKg: it.fmKg * factor, dmKg: it.dmKg * factor } : it));
  const totalFmKg = items.reduce((s, it) => s + it.fmKg, 0);
  const totalDmKg = items.reduce((s, it) => s + it.dmKg, 0);
  return {
    ...base, items, totalFmKg, totalDmKg,
    adjustment: { stepId, factor, itemIds: [...ids], extraFmKg: totalFmKg - base.totalFmKg, extraDmKg: totalDmKg - base.totalDmKg },
  };
}

/**
 * Soll der laufenden Beladung: mit angenommenem Ausgleich angepasst, sonst unverändert.
 * @param {import('./loading.js').LoadingSession & {adjust?: LoadAdjustment}} session @param {Ration} ration
 * @param {Record<string, any>} feeds @param {Targets} base
 * @returns {Targets & {adjustment?: {stepId:string, factor:number, itemIds:string[], extraFmKg:number, extraDmKg:number}}}
 */
export function loadingTargets(session, ration, feeds, base) {
  const adj = session.adjust;
  if (!adj) return base;
  const factor = compensationFactor(session, ration, feeds, base, adj.stepId);
  if (factor === null) return base;
  return scaleTargets(base, ration, adj.stepId, factor);
}

/**
 * Angebot zum Ausgleich: für den Schritt mit eingeschaltetem Ausgleich, sobald er außerhalb der Toleranz liegt
 * und noch kein Ausgleich angenommen ist. null sonst.
 * @param {import('./loading.js').LoadingSession & {adjust?: LoadAdjustment}} session @param {Ration} ration
 * @param {Record<string, any>} feeds @param {Targets} base @param {string} stepId Schritt, der gerade gezeigt wird
 * @returns {{stepId:string, factor:number, deviation:number, itemIds:string[], extraFmKg:number}|null}
 */
export function compensationOffer(session, ration, feeds, base, stepId) {
  if (session.adjust) return null;
  const step = /** @type {any} */ (ration.sequence.steps.find((s) => s.id === stepId));
  if (!step?.compensate || !canCompensateAt(ration, stepId)) return null;
  const factor = compensationFactor(session, ration, feeds, base, stepId);
  if (factor === null) return null;
  // Toleranz getrennt nach unter/über Soll (Zahl gilt für beide Seiten)
  const limit = factor >= 1 ? toleranceAbove(session.tolerance) : toleranceBelow(session.tolerance);
  if (Math.abs(factor - 1) <= limit + 1e-9) return null;
  // Nur so weit daneben, wie die Waage rundet: Soll erreicht, nichts auszugleichen
  if (/** @type {any} */ (evaluateLoading(session, ration, feeds, base).steps.find((s) => s.stepId === stepId))?.suggestion === 'nextOrCorrect') return null;
  // Nur solange danach noch nichts geladen ist
  const idx = ration.sequence.steps.findIndex((s) => s.id === stepId);
  const later = new Set(ration.sequence.steps.slice(idx + 1).map((s) => s.id));
  if (session.readings.some((r) => later.has(r.stepId))) return null;
  const scaled = scaleTargets(base, ration, stepId, factor);
  return { stepId, factor, deviation: factor - 1, itemIds: scaled.adjustment.itemIds, extraFmKg: scaled.adjustment.extraFmKg };
}

/** Gruppen-ID der Reserve für das Mehr, das als Rest im Wagen bleibt */
export const EXTRA_RESERVE_ID = '@extra';

/**
 * Entladeziele je Gruppe mit Ausgleich: „main“ gibt das Mehr (oder Weniger) der Hauptgruppe, „rest“ lässt die
 * Ziele und hängt das Mehr als Reserve an (bleibt im Wagen, wird nicht entladen). Ein Weniger geht immer zu
 * Lasten der Hauptgruppe.
 * @template {{groupId:string, targetFmKg:number, reserve?:boolean}} G
 * @param {G[]} groups Hauptgruppe zuerst @param {number} extraFmKg @param {'main'|'rest'|undefined} mode
 * @returns {G[]}
 */
export function compensatedGroupTargets(groups, extraFmKg, mode) {
  if (!extraFmKg) return groups;
  if (mode === 'rest' && extraFmKg > 0) return [...groups, /** @type {G} */ ({ groupId: EXTRA_RESERVE_ID, targetFmKg: extraFmKg, reserve: true })];
  return groups.map((g, i) => (i === 0 ? { ...g, targetFmKg: Math.max(0, g.targetFmKg + extraFmKg) } : g));
}
