// Mitfüttern und Entladen: Mehrere Gruppen können dieselbe Ration bekommen und werden aus einer Beladung gefüttert.
// Jede Gruppe hat eigene Tierzahl und eigenes Restfutter; geladen wird die Summe. Beim Entladen wählt man die
// Gruppe und tippt den Waagenstand ein (wie beim Laden). Soll je Gruppe = ihr Anteil an der tatsächlich geladenen
// Menge. Was nicht entladen wird, bleibt im Wagen.

import { feedingTargets } from './ration.js';
import { classify } from './loading.js';

const EPS = 1e-9;

/**
 * Soll je Gruppe und gesamt für eine Beladung mit mehreren Gruppen.
 * @param {import('./types.js').Ration} ration
 * @param {Record<string, any>} feeds
 * @param {{groupId:string, animalCount:number, refusalAllowance:number}[]} groups erste = Hauptgruppe
 * @param {number} hours
 */
export function groupTargets(ration, feeds, groups, hours) {
  const per = groups.map((g) => ({ ...g, targets: feedingTargets(ration, feeds, { animalCount: g.animalCount, refusalAllowance: g.refusalAllowance, hours }) }));
  const first = per[0].targets;
  const items = first.items.map((it) => {
    const sum = (key) => per.reduce((s, g) => s + /** @type {any} */ (g.targets.items.find((x) => x.itemId === it.itemId))[key], 0);
    return { ...it, fmKg: sum('fmKg'), dmKg: sum('dmKg') };
  });
  const total = {
    ...first, items, factor: per.reduce((s, g) => s + g.targets.factor, 0),
    totalFmKg: per.reduce((s, g) => s + g.targets.totalFmKg, 0), totalDmKg: per.reduce((s, g) => s + g.targets.totalDmKg, 0),
  };
  return { total, groups: per.map((g) => ({ groupId: g.groupId, animalCount: g.animalCount, refusalAllowance: g.refusalAllowance, targetFmKg: g.targets.totalFmKg, targetDmKg: g.targets.totalDmKg })) };
}

/**
 * @typedef {Object} UnloadSession
 * @property {'cumulative'|'perStep'} scaleMode
 * @property {number} startReading Waagenstand nach dem Laden (einfache Waage)
 * @property {number} loadedFmKg
 * @property {{groupId:string, targetFmKg:number}[]} groups Soll laut Plan
 * @property {{id:string, groupId:string, value:number, at:string}[]} readings
 */

/** @param {Omit<UnloadSession, 'readings'>} input @returns {UnloadSession} */
export function startUnloading(input) {
  if (input.scaleMode !== 'cumulative' && input.scaleMode !== 'perStep') throw new RangeError('Unbekannter Waagenmodus');
  return { ...input, readings: [] };
}

/** @param {UnloadSession} s @param {{id:string, groupId:string, value:number, at:string}} r */
export function addUnloadReading(s, r) {
  if (!s.groups.some((g) => g.groupId === r.groupId)) throw new Error('Diese Gruppe ist bei dieser Fütterung nicht dabei');
  if (!(Number.isFinite(r.value) && r.value >= 0)) throw new RangeError('Ungültiger Wert');
  return { ...s, readings: [...s.readings, { id: r.id, groupId: r.groupId, value: r.value, at: r.at }] };
}

/** @param {UnloadSession} s */
export const undoLastUnload = (s) => ({ ...s, readings: s.readings.slice(0, -1) });

/** @param {UnloadSession} s @param {string} readingId @param {number} value */
export function correctUnloadReading(s, readingId, value) {
  if (!(Number.isFinite(value) && value >= 0)) throw new RangeError('Ungültiger Wert');
  return { ...s, readings: s.readings.map((r) => (r.id === readingId ? { ...r, value } : r)) };
}

/**
 * Entladene Menge je Eingabe. Einfache Waage: vorheriger Stand minus neuer Stand. Additionswaage: Stand seit dem
 * Nullstellen für diese Gruppe (Differenz zur vorherigen Eingabe derselben Gruppe).
 * @param {UnloadSession} s @returns {Map<string, number>}
 */
export function unloadAmounts(s) {
  const out = new Map();
  let prev = s.startReading;
  /** @type {Record<string, number>} */ const lastByGroup = {};
  for (const r of s.readings) {
    if (s.scaleMode === 'cumulative') { out.set(r.id, prev - r.value); prev = r.value; }
    else { out.set(r.id, r.value - (lastByGroup[r.groupId] ?? 0)); lastByGroup[r.groupId] = r.value; }
  }
  return out;
}

/**
 * Stand des Entladens je Gruppe mit Vorschlag (wie beim Laden).
 * @param {UnloadSession} s @param {number} [tolerance]
 */
export function evaluateUnloading(s, tolerance = 0.05) {
  const amounts = unloadAmounts(s);
  const planned = s.groups.reduce((x, g) => x + g.targetFmKg, 0);
  const scale = planned > EPS ? s.loadedFmKg / planned : 1;
  const unloadedFmKg = [...amounts.values()].reduce((x, v) => x + v, 0);
  const currentScale = s.scaleMode === 'cumulative' ? (s.readings.at(-1)?.value ?? s.startReading) : 0;
  const groups = s.groups.map((g) => {
    const ids = s.readings.filter((r) => r.groupId === g.groupId).map((r) => r.id);
    const unloaded = ids.reduce((x, rid) => x + (amounts.get(rid) ?? 0), 0);
    const targetFmKg = g.targetFmKg * scale;
    const open = targetFmKg - unloaded;
    const lastReading = [...s.readings].reverse().find((r) => r.groupId === g.groupId);
    return {
      groupId: g.groupId, targetFmKg, unloadedFmKg: unloaded, remainingTargetFmKg: Math.max(0, open), readingIds: ids,
      // Einfache Waage: Stand, bei dem das Soll der Gruppe erreicht ist; Additionswaage: Anzeige seit dem Nullstellen
      unloadUntil: s.scaleMode === 'cumulative' ? currentScale - open : (lastReading?.value ?? 0) + open,
      suggestion: ids.length ? classify(unloaded, { min: targetFmKg, max: targetFmKg }, tolerance) : undefined,
      deviation: targetFmKg > EPS ? unloaded / targetFmKg - 1 : null,
    };
  });
  return { groups, unloadedFmKg, wagonFmKg: s.loadedFmKg - unloadedFmKg, currentScale };
}

/**
 * Anteile der Gruppen an einer gespeicherten Fütterung (für Auswertungen). Ohne Entladen geht alles an die Gruppe.
 * @param {any} p Inhalt von feeding.completed
 * @returns {{groupId:string, groupName:string, animalCount:number, hours:number, share:number, fmKg:number}[]}
 */
export function feedingGroupShares(p) {
  const total = p.totals?.actualFmKg ?? 0;
  const planned = (p.groups ?? []).reduce((/** @type {number} */ x, /** @type {any} */ g) => x + (g.targetFmKg ?? 0), 0);
  if (!p.unloads?.length && (p.groups?.length ?? 0) > 1 && planned > EPS) {
    // Mitgefüttert, aber kein Entladen erfasst: nach dem Soll der Gruppen verteilen
    return p.groups.map((/** @type {any} */ g) => ({ groupId: g.groupId, groupName: g.groupName ?? g.groupId, animalCount: g.animalCount ?? 0, hours: p.hours ?? 24, share: g.targetFmKg / planned, fmKg: (total * g.targetFmKg) / planned }));
  }
  if (!p.unloads?.length || !(total > EPS)) {
    return [{ groupId: p.groupId ?? '?', groupName: p.groupName ?? p.rationName ?? '?', animalCount: p.animalCount ?? 0, hours: p.hours ?? 24, share: 1, fmKg: total }];
  }
  const info = Object.fromEntries((p.groups ?? []).map((g) => [g.groupId, g]));
  /** @type {Map<string, number>} */
  const byGroup = new Map();
  for (const u of p.unloads) byGroup.set(u.groupId, (byGroup.get(u.groupId) ?? 0) + u.fmKg);
  const order = [...(p.groups ?? []).map((g) => g.groupId), ...byGroup.keys()].filter((g, i, a) => a.indexOf(g) === i && byGroup.has(g));
  return order.map((groupId) => ({
    groupId, groupName: info[groupId]?.groupName ?? groupId, animalCount: info[groupId]?.animalCount ?? 0, hours: p.hours ?? 24,
    share: /** @type {number} */ (byGroup.get(groupId)) / total, fmKg: /** @type {number} */ (byGroup.get(groupId)),
  }));
}

/**
 * Bei einer Korrektur Gruppen und Entladungen des Originals übernehmen; der Rest im Wagen folgt aus der neuen Menge.
 * @param {any} original gültiger Inhalt der Fütterung vor der Korrektur
 * @param {any} replacement neu berechneter Inhalt
 */
export function carryOverGroups(original, replacement) {
  const out = { ...replacement };
  if (original.groups?.length) out.groups = original.groups;
  if (original.unloads?.length) {
    out.unloads = original.unloads;
    out.wagonRemainderFmKg = (replacement.totals?.actualFmKg ?? 0) - original.unloads.reduce((/** @type {number} */ s, /** @type {any} */ u) => s + u.fmKg, 0);
  }
  return out;
}
