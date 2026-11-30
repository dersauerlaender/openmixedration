// Futterreste im Trog: Beim Start der nächsten Beladung einer Gruppe wird geschätzt oder gewogen, wie viel von der
// letzten Vorlage übrig ist, und entschieden: im Trog lassen (das Soll der neuen Fütterung wird anteilig gekürzt),
// entnehmen und verwerfen oder entnehmen ins Zwischenlager (dort wie ein Rest aus dem Wagen, als „Futterreste <Gruppe>“).
// Die Angabe gehört zur neuen Fütterung (payload.trough). Die TM-Aufnahme rechnet die Reste der vorigen Fütterung ab
// und im Trog gelassene der nächsten zu.

import { effectiveFeedings } from './events.js';
import { restComposition } from './wagon.js';
import { feedingGroupShares } from './unloading.js';

const EPS = 1e-9;

export const TROUGH_ACTIONS = /** @type {const} */ (['leave', 'discard', 'store', 'transfer']);

/**
 * Letzte Entscheidung zu Futterresten bei diesen Gruppen (mit Menge > 0), als Vorgabe für das nächste Mal.
 * @param {any[]} feedings effektive Fütterungen, zeitlich sortiert @param {string[]} groupIds
 */
function lastChoice(feedings, groupIds) {
  const hit = [...feedings].reverse().find((f) => groupIds.includes(f.payload.groupId) && f.payload.trough?.fmKg > EPS);
  const t = hit?.payload.trough;
  return t ? { lastAction: t.action, ...(t.targetGroupId ? { lastTargetGroupId: t.targetGroupId } : {}) } : {};
}

/**
 * Frage nach Futterresten für eine Gruppe: letzte Mischfütterung dieser Gruppe als Hauptgruppe (ohne Ballen nach
 * Bedarf), mit TS-Gehalt und Zusammensetzung der Mischung; null ohne vorige Fütterung.
 * @param {import('./events.js').OmrEvent[]} events @param {string} groupId
 */
export function troughQuestion(events, groupId) {
  const feedings = effectiveFeedings(events);
  const last = [...feedings].reverse().find((f) => f.payload.groupId === groupId && !f.payload.baleFeeding);
  if (!last) return null;
  const comp = restComposition(last.payload);
  return {
    previousFeedingId: last.event.id,
    previousAt: last.payload.completedAt ?? last.occurredAt,
    dmFraction: comp.dmFraction,
    components: comp.components,
    // Schon bei der letzten Fütterung im Trog gelassen: zweimal hintereinander ist schlecht für die Futterhygiene
    leftLastTime: last.payload.trough?.action === 'leave' && last.payload.trough.fmKg > EPS,
    ...lastChoice(feedings, [groupId]),
  };
}

/**
 * Frage nach Resten der letzten Ballen-Vorlage für eine der Gruppen (Raufe, Futterplatz). Bei Ballen sind gelassene
 * Reste üblich: keine Warnung bei zweimal hintereinander.
 * @param {import('./events.js').OmrEvent[]} events @param {string[]} groupIds
 */
export function baleRestQuestion(events, groupIds) {
  const feedings = effectiveFeedings(events);
  const has = (/** @type {any} */ p) => groupIds.includes(p.groupId) || (p.groups ?? []).some((/** @type {any} */ g) => groupIds.includes(g.groupId));
  const last = [...feedings].reverse().find((f) => f.payload.baleFeeding && has(f.payload));
  if (!last) return null;
  const comp = restComposition(last.payload);
  return {
    previousFeedingId: last.event.id, previousAt: last.payload.completedAt ?? last.occurredAt,
    dmFraction: comp.dmFraction, components: comp.components, leftLastTime: false,
    ...lastChoice(feedings.filter((f) => f.payload.baleFeeding), groupIds),
  };
}

/**
 * Eintrag für payload.trough der neuen Fütterung.
 * @param {NonNullable<ReturnType<typeof troughQuestion>>} q
 * @param {{fmKg:number, weighed:boolean, action:'leave'|'discard'|'store'|'transfer', storageId?:string, targetGroupId?:string}} input
 */
export function troughEntry(q, input) {
  return {
    previousFeedingId: q.previousFeedingId, fmKg: input.fmKg, weighed: input.weighed, action: input.action,
    ...(input.action === 'store' ? { storageId: input.storageId } : {}),
    ...(input.action === 'transfer' ? { targetGroupId: input.targetGroupId } : {}),
    dmFraction: q.dmFraction, dmKg: input.fmKg * q.dmFraction, components: q.components,
  };
}

/**
 * Prüft die Angabe. Leere Liste = in Ordnung.
 * @param {any} t @param {{storages: Record<string, {kind?:string, archived?:boolean}>, groups?: Record<string, {archived?:boolean}>, groupId?:string}} context
 */
export function validateTroughEntry(t, { storages, groups = {}, groupId }) {
  const problems = [];
  if (!(Number.isFinite(t.fmKg) && t.fmKg >= 0)) problems.push('Bitte die Menge der Futterreste in kg eingeben (0 für keine).');
  if (!TROUGH_ACTIONS.includes(t.action)) problems.push('Bitte wählen, was mit den Futterresten passiert.');
  if (t.action === 'store' && !(storages[t.storageId]?.kind === 'temporary' && !storages[t.storageId]?.archived)) problems.push('Bitte ein Zwischenlager wählen.');
  if (t.action === 'transfer') {
    if (!groups[t.targetGroupId] || groups[t.targetGroupId].archived) problems.push('Bitte die Gruppe wählen, die die Futterreste bekommt.');
    else if (t.targetGroupId === groupId) problems.push('Bitte eine andere Gruppe wählen als die, von der die Reste stammen.');
  }
  return problems;
}

/**
 * Ziele einer Gruppe um die im Trog gelassenen Reste kürzen: alle Futtermittel anteilig in TM, nie unter 0.
 * @template {{items: any[], totalDmKg:number, totalFmKg:number}} T
 * @param {T} targets @param {number} troughDmKg
 * @returns {T}
 */
export function reduceTargets(targets, troughDmKg) {
  if (!(troughDmKg > EPS) || !(targets.totalDmKg > EPS)) return targets;
  const k = Math.max(0, (targets.totalDmKg - troughDmKg) / targets.totalDmKg);
  const items = targets.items.map((it) => ({ ...it, fmKg: it.fmKg * k, dmKg: it.dmKg * k }));
  return { ...targets, items, totalDmKg: targets.totalDmKg * k, totalFmKg: targets.totalFmKg * k, troughFactor: k };
}

/**
 * TM-Aufnahme je Fütterung der Hauptgruppe: vorgelegt + im Trog gelassene Reste der vorigen − Reste, die bei der
 * nächsten Fütterung festgestellt wurden (entnommen oder gelassen) + Futterreste anderer Gruppen, die diese Gruppe
 * bekommen hat (zugerechnet ihrer zu dem Zeitpunkt laufenden Fütterung). Bei Ballen-Vorlagen mehrerer Gruppen zählt
 * der Anteil der Hauptgruppe.
 * @param {import('./events.js').OmrEvent[]} events
 * @returns {Record<string, {fedDmKg:number, troughInDmKg:number, refusedDmKg:number, transferInDmKg:number, intakeDmKg:number}>}
 */
export function feedingIntake(events) {
  const feedings = effectiveFeedings(events);
  /** @type {Record<string, number>} */
  const refused = {};
  for (const f of feedings) {
    const t = f.payload.trough;
    if (t?.previousFeedingId && t.dmKg > 0) refused[t.previousFeedingId] = (refused[t.previousFeedingId] ?? 0) + t.dmKg;
  }
  // An eine andere Gruppe gegeben: der Fütterung dieser Gruppe zurechnen, die zu dem Zeitpunkt läuft
  /** @type {Record<string, number>} */
  const transferIn = {};
  const ofGroup = (/** @type {any} */ p, /** @type {string} */ g) => p.groupId === g || (p.groups ?? []).some((/** @type {any} */ x) => x.groupId === g);
  for (const f of feedings) {
    const t = f.payload.trough;
    if (t?.action !== 'transfer' || !(t.dmKg > 0) || !t.targetGroupId) continue;
    const target = [...feedings].reverse().find((g) => g.occurredAt <= f.occurredAt && g !== f && ofGroup(g.payload, t.targetGroupId));
    if (target) transferIn[target.event.id] = (transferIn[target.event.id] ?? 0) + t.dmKg;
  }
  /** @type {Record<string, any>} */
  const out = {};
  for (const f of feedings) {
    const p = f.payload;
    // Nur der Anteil der Hauptgruppe (mitgefütterte Gruppen haben ihren eigenen Trog); ein übernommener Rest zählt mit
    const carriedDm = (p.carriedOver ?? []).reduce((/** @type {number} */ x, /** @type {any} */ c) => x + c.fmKg * (c.dmFraction ?? 0), 0);
    const shares = feedingGroupShares(p);
    const share = (shares.find((g) => g.groupId === p.groupId) ?? shares[0])?.share ?? 1;
    const fedDmKg = ((p.totals?.actualDmKg ?? 0) + carriedDm) * share;
    // Ballen: die Reste gehören zur ganzen Vorlage, also auch nur der Anteil der Hauptgruppe
    const restShare = p.baleFeeding ? share : 1;
    const troughInDmKg = (p.trough?.action === 'leave' ? p.trough.dmKg ?? 0 : 0) * restShare;
    const refusedDmKg = (refused[f.event.id] ?? 0) * restShare;
    const transferInDmKg = transferIn[f.event.id] ?? 0;
    out[f.event.id] = { fedDmKg, troughInDmKg, refusedDmKg, transferInDmKg, intakeDmKg: Math.max(0, fedDmKg + troughInDmKg + transferInDmKg - refusedDmKg) };
  }
  return out;
}
