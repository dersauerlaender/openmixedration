// Mischindex: Wie viel der Mischung stimmt im Verhältnis? Das am knappsten geladene Futtermittel im Verhältnis zum
// reichlichsten: 100 × kleinstes (Ist ÷ Plan) ÷ größtes (Ist ÷ Plan). Alles gleich viel zu viel ergibt 100, ein fehlendes
// Futtermittel 0. Immer mit den genauen Mengen; der mögliche Index rechnet mit Zielen auf dem Waagenschritt.

import { reachableTarget, FINE_SCALE_LIMIT_KG } from './loading.js';

const EPS = 1e-9;

/**
 * @typedef {{itemId:string, basis?:'fm'|'dm', targetFmKg:number, targetDmKg:number, actualFmKg:number, actualDmKg:number, deviation?:number|null}} MixItem Position einer Übersicht oder Fütterung
 * @typedef {{index:number, low:{itemId:string, deviation:number}, high:{itemId:string, deviation:number}}} MixIndex low/high: knappstes und reichlichstes Futtermittel, Abweichung vom Plan
 */

/**
 * Mischindex aus dem Verhältnis Ist ÷ Plan je Position; null mit weniger als zwei Positionen oder ganz ohne Menge.
 * @param {{itemId:string, ratio:number}[]} ratios @returns {MixIndex|null}
 */
function fromRatios(ratios) {
  if (ratios.length < 2) return null;
  const low = ratios.reduce((a, b) => (b.ratio < a.ratio ? b : a));
  const high = ratios.reduce((a, b) => (b.ratio > a.ratio ? b : a));
  if (!(high.ratio > EPS)) return null;
  const share = (x) => ({ itemId: x.itemId, deviation: x.ratio - 1 });
  return { index: 100 * Math.max(0, low.ratio) / high.ratio, low: share(low), high: share(high) };
}

/**
 * Positionen mit ihrem ursprünglichen Soll: Ein angenommener Ausgleich hat das Soll ab seinem Schritt mit dem Faktor
 * vervielfacht; für das Mischungsverhältnis zählt der Plan davor.
 * @param {MixItem[]} items @param {{factor:number, itemIds:string[]}} [adjustment] @returns {MixItem[]}
 */
function plannedItems(items, adjustment) {
  const ids = new Set(adjustment?.itemIds ?? []);
  const f = adjustment?.factor ?? 1;
  return items.map((i) => (ids.has(i.itemId) && f > EPS ? { ...i, targetFmKg: i.targetFmKg / f, targetDmKg: i.targetDmKg / f } : i));
}

/**
 * Erreichter Mischindex. Freie Kategorien zählen als ein Futtermittel in TM, feste Futtermittel in FM.
 * @param {MixItem[]} items @param {{factor:number, itemIds:string[]}} [adjustment] angenommener Ausgleich
 */
export function mixIndex(items, adjustment) {
  return fromRatios(plannedItems(items, adjustment)
    .filter((i) => i.deviation !== null && (i.basis === 'dm' ? i.targetDmKg : i.targetFmKg) > EPS)
    .map((i) => ({ itemId: i.itemId, ratio: i.basis === 'dm' ? i.actualDmKg / i.targetDmKg : i.actualFmKg / i.targetFmKg })));
}

/** Positionen der Ladeschritte in Beladereihenfolge @param {any} ration @returns {string[]} */
export const loadItemIds = (ration) => ration.sequence.steps.filter((/** @type {any} */ s) => s.kind === 'load').map((/** @type {any} */ s) => s.itemId);

/**
 * Höchstens möglicher Mischindex, wenn jedes Futtermittel genau bis zum angezeigten, auf den Waagenschritt gerundeten
 * Stand geladen wird. Feinwaage-Mengen gelten als genau.
 * @param {{itemId:string, fmKg:number}[]} targets Soll je Position
 * @param {string[]} loadItemIds Positionen der Ladeschritte in Beladereihenfolge
 * @param {{scaleMode:'cumulative'|'perStep', startReading?:number, scaleStepKg:number, fineScaleLimitKg?:number}} scale
 */
export function possibleMixIndex(targets, loadItemIds, scale) {
  const fineLimit = scale.fineScaleLimitKg ?? FINE_SCALE_LIMIT_KG;
  // Mehrere Schritte für ein Futtermittel: Der letzte entscheidet, wie genau die Menge wird
  const place = (/** @type {string} */ id) => loadItemIds.lastIndexOf(id);
  let reading = scale.startReading ?? 0;
  /** @type {{itemId:string, ratio:number}[]} */ const ratios = [];
  for (const t of targets.filter((x) => x.fmKg > EPS).sort((a, b) => place(a.itemId) - place(b.itemId))) {
    const kg = t.fmKg < fineLimit ? t.fmKg : reachableTarget(t.fmKg, 0, scale.scaleMode === 'cumulative' ? reading : 0, scale.scaleStepKg);
    ratios.push({ itemId: t.itemId, ratio: kg / t.fmKg });
    reading += kg;
  }
  return fromRatios(ratios);
}

/**
 * Mischindex einer gespeicherten Fütterung mit dem möglichen Index. `possible` fehlt, wenn die Stufe der Waage nicht
 * gespeichert ist (Fütterungen vor 0.201.0, nachgetragene).
 * @param {any} p Inhalt von feeding.completed @returns {(MixIndex & {possible?:number})|null}
 */
export function feedingMixIndex(p) {
  const loads = (p.steps ?? []).filter((/** @type {any} */ s) => s.kind === 'load');
  const from = p.adjustment ? loads.findIndex((/** @type {any} */ s) => s.stepId === p.adjustment.stepId) : -1;
  const adjustment = from >= 0 ? { factor: p.adjustment.factor, itemIds: loads.slice(from).map((/** @type {any} */ s) => s.itemId) } : undefined;
  const reached = mixIndex(p.items ?? [], adjustment);
  if (!reached || !(p.scaleStepKg > 0)) return reached;
  return withPossible(reached, possibleMixIndex(plannedItems(p.items, adjustment).map((i) => ({ itemId: i.itemId, fmKg: i.targetFmKg })), loads.map((/** @type {any} */ s) => s.itemId), p));
}

/** Zufällig genauer als die Anzeige getroffen: dann ist der erreichte Wert auch der mögliche @param {MixIndex} reached @param {MixIndex|null} possible */
export function withPossible(reached, possible) {
  return possible ? { ...reached, possible: Math.max(reached.index, possible.index) } : reached;
}
