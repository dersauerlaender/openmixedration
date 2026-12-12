// Futterreste im Trog: Beim Start der nächsten Beladung einer Gruppe wird geschätzt oder gewogen, wie viel von der
// letzten Vorlage übrig ist, und entschieden: im Trog lassen (das Soll der neuen Fütterung wird anteilig gekürzt),
// entnehmen und verwerfen oder entnehmen ins Zwischenlager (dort wie ein Rest aus dem Wagen, als „Futterreste <Gruppe>“).
// Die Angabe gehört zur neuen Fütterung (payload.trough). Die TM-Aufnahme rechnet die Reste der vorigen Fütterung ab
// und im Trog gelassene der nächsten zu.

import { effectiveFeedings } from './events.js';
import { restComposition } from './wagon.js';
import { feedingGroupShares } from './unloading.js';
import { troughEntries, eatingHours } from './eating.js';

export { troughEntries };

const EPS = 1e-9;

/** Schnellwahl für Reste in Anteilen des Gefütterten */
export const REST_PERCENT_STEPS = Object.freeze([0.01, 0.02, 0.03, 0.05]);

/** Unter diesem Anteil des Gefütterten sind Reste nicht mehr essbar (Steine, Erde): zählen als keine Reste */
export const NEGLIGIBLE_REST_SHARE = 0.01;

/**
 * Sind die Reste so wenig, dass sie als keine Reste zählen? @param {{fedFmKg?:number}} q @param {number} fmKg
 */
export function negligibleRest(q, fmKg) {
  return (q.fedFmKg ?? 0) > EPS && fmKg < (q.fedFmKg ?? 0) * NEGLIGIBLE_REST_SHARE - EPS;
}

/** Gefütterte FM der Gruppe bei einer Fütterung (Anteil; Ballen: die ganze Vorlage) @param {any} p @param {string} [groupId] */
function fedFmOf(p, groupId) {
  const carried = (p.carriedOver ?? []).reduce((/** @type {number} */ s, /** @type {any} */ c) => s + c.fmKg, 0);
  const total = (p.totals?.actualFmKg ?? 0) + carried;
  if (!groupId || p.baleFeeding) return total;
  const sh = feedingGroupShares(p).find((g) => g.groupId === groupId);
  return total * (sh?.share ?? 1);
}

export const TROUGH_ACTIONS = /** @type {const} */ (['leave', 'discard', 'store', 'transfer']);

/** War die Gruppe an der Fütterung beteiligt (Haupt- oder mitgefütterte Gruppe)? @param {any} p @param {string} g */
const involves = (p, g) => p.groupId === g || (p.groups ?? []).some((/** @type {any} */ x) => x.groupId === g);

/**
 * Letzte Entscheidung zu Futterresten (mit Menge > 0), als Vorgabe für das nächste Mal.
 * @param {any[]} feedings effektive Fütterungen, zeitlich sortiert @param {(f:any) => any|undefined} pick Angabe aus einer Fütterung
 */
function lastChoice(feedings, pick) {
  for (const f of [...feedings].reverse()) {
    const t = pick(f);
    if (t?.fmKg > EPS) return { lastAction: t.action, ...(t.targetGroupId ? { lastTargetGroupId: t.targetGroupId } : {}) };
  }
  return {};
}

/**
 * Frage nach Futterresten für eine Gruppe: letzte Mischfütterung, an der die Gruppe beteiligt war (als Haupt- oder
 * mitgefütterte Gruppe, ohne Ballen), mit TS-Gehalt und Zusammensetzung der Mischung; null ohne vorige Fütterung.
 * @param {import('./events.js').OmrEvent[]} events @param {string} groupId
 */
export function troughQuestion(events, groupId) {
  const feedings = effectiveFeedings(events).filter((f) => !f.payload.baleFeeding);
  const of = (/** @type {any} */ f) => troughEntries(f.payload).find((t) => t.groupId === groupId);
  const last = [...feedings].reverse().find((f) => involves(f.payload, groupId));
  if (!last) return null;
  const comp = restComposition(last.payload);
  return {
    previousFeedingId: last.event.id,
    previousAt: last.payload.completedAt ?? last.occurredAt,
    dmFraction: comp.dmFraction,
    components: comp.components,
    // Schon bei der letzten Fütterung im Trog gelassen: zweimal hintereinander ist schlecht für die Futterhygiene
    leftLastTime: of(last)?.action === 'leave' && of(last).fmKg > EPS,
    fedFmKg: fedFmOf(last.payload, groupId),
    ...lastChoice(feedings, of),
  };
}

/**
 * Frage nach Resten der letzten Ballen-Vorlage für eine der Gruppen (Raufe, Futterplatz). Bei Ballen sind gelassene
 * Reste üblich: keine Warnung bei zweimal hintereinander.
 * @param {import('./events.js').OmrEvent[]} events @param {string[]} groupIds
 * @param {string} [before] Zeitpunkt der neuen Vorlage (beim Nachtragen): nur Fütterungen davor
 */
export function baleRestQuestion(events, groupIds, before) {
  const feedings = effectiveFeedings(events).filter((f) => !before || f.occurredAt < before);
  const has = (/** @type {any} */ p) => groupIds.includes(p.groupId) || (p.groups ?? []).some((/** @type {any} */ g) => groupIds.includes(g.groupId));
  const last = [...feedings].reverse().find((f) => f.payload.baleFeeding && has(f.payload));
  if (!last) return null;
  const comp = restComposition(last.payload);
  const fed = fedFmOf(last.payload);
  // Jede Gruppe hat ihren eigenen Trog: gefragt wird je Gruppe, die in der vorigen und der neuen Vorlage ist
  const shares = feedingGroupShares(last.payload);
  const both = shares.filter((sh) => groupIds.includes(/** @type {string} */ (sh.groupId)));
  return {
    previousFeedingId: last.event.id, previousAt: last.payload.completedAt ?? last.occurredAt,
    dmFraction: comp.dmFraction, components: comp.components, leftLastTime: false, fedFmKg: fed,
    groups: (both.length ? both : shares).map((sh) => ({ groupId: /** @type {string} */ (sh.groupId), groupName: sh.groupName, fedFmKg: fed * sh.share })),
    ...lastChoice(feedings.filter((f) => f.payload.baleFeeding && has(f.payload)), (f) => f.payload.trough ?? (f.payload.troughs ?? []).find((/** @type {any} */ t) => t.fmKg > EPS)),
  };
}

/**
 * Eintrag für payload.trough der neuen Fütterung; mit groupId ein Eintrag je Gruppe (Ballen: payload.troughs).
 * @param {NonNullable<ReturnType<typeof troughQuestion>>} q
 * @param {{fmKg:number, weighed:boolean, action:'leave'|'discard'|'store'|'transfer', storageId?:string, targetGroupId?:string, groupId?:string, groupName?:string}} input
 */
export function troughEntry(q, input) {
  return {
    ...(input.groupId ? { groupId: input.groupId, ...(input.groupName ? { groupName: input.groupName } : {}) } : {}),
    previousFeedingId: q.previousFeedingId, fmKg: input.fmKg, weighed: input.weighed, action: input.action,
    ...(input.action === 'store' ? { storageId: input.storageId } : {}),
    ...(input.action === 'transfer' ? { targetGroupId: input.targetGroupId } : {}),
    dmFraction: q.dmFraction, dmKg: input.fmKg * q.dmFraction, components: q.components,
  };
}

/**
 * Angabe „Keine Reste“ für payload.trough der neuen Fütterung: hält fest, dass nach Resten gefragt wurde (zählt bei
 * der Restfutter-Regelung als 0), ohne Menge und ohne Entscheidung. emptyAt: Trog leer seit ca. (optional).
 * @param {{previousFeedingId:string}} q @param {{groupId?:string, groupName?:string, emptyAt?:string}} [opts]
 */
export function troughNoneEntry(q, opts = {}) {
  return {
    ...(opts.groupId ? { groupId: opts.groupId, ...(opts.groupName ? { groupName: opts.groupName } : {}) } : {}),
    previousFeedingId: q.previousFeedingId, fmKg: 0, dmKg: 0, none: true, ...(opts.emptyAt ? { emptyAt: opts.emptyAt } : {}),
  };
}

/**
 * „Leer seit ca.“ muss nach der vorigen Fütterung und spätestens zur neuen liegen. Leere Liste = in Ordnung.
 * @param {string|undefined} emptyAt @param {{previousAt:string, at:string}} context
 */
export function validateEmptyAt(emptyAt, { previousAt, at }) {
  if (emptyAt === undefined) return [];
  const t = Date.parse(emptyAt);
  if (!Number.isFinite(t)) return ['Bitte eine gültige Uhrzeit für „leer seit“ angeben.'];
  if (!(t > Date.parse(previousAt)) || t > Date.parse(at)) return ['„Leer seit“ muss zwischen der letzten und der neuen Fütterung liegen.'];
  return [];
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
 * TM-Aufnahme je Fütterung und Gruppe: vorgelegt (Anteil der Gruppe) + im Trog gelassene Reste der vorigen − Reste,
 * die bei der nächsten Fütterung festgestellt wurden (entnommen oder gelassen) + Futterreste anderer Gruppen, die
 * diese Gruppe bekommen hat (zugerechnet ihrer zu dem Zeitpunkt laufenden Fütterung). Mitgefütterte Gruppen haben
 * eigene Angaben; bei Ballen-Vorlagen gelten die Reste für die Gruppen, die in der vorigen und der neuen Vorlage sind,
 * im Trog gelassene für die neue Vorlage, jeweils aufgeteilt nach Anteil.
 * Gemeinsame Ballen-Vorlagen mit Reste-Angaben je Gruppe (Stand 12.12.2026): Sobald alle Gruppen abgeschlossen sind,
 * wird das Gefressene der ganzen Vorlage nach Rate der Gruppe × Tierzahl × Fressstunden aufgeteilt (`allocateShared`);
 * vorgelegt je Gruppe = ihr Gefressenes + ihre Reste. share: Anteil der Gruppe an der Vorlage (aufgeteilt oder nach
 * Tierzahl bzw. Entladen).
 * Oben stehen die Werte der Hauptgruppe, unter byGroup die aller Gruppen.
 * @param {import('./events.js').OmrEvent[]} events
 * @returns {Record<string, {fedDmKg:number, troughInDmKg:number, refusedDmKg:number, transferInDmKg:number, intakeDmKg:number, share:number,
 *   byGroup: Record<string, {fedDmKg:number, troughInDmKg:number, refusedDmKg:number, transferInDmKg:number, intakeDmKg:number, share:number, allocated?:boolean}>}>}
 */
export function feedingIntake(events) {
  const feedings = effectiveFeedings(events);
  const key = (/** @type {string} */ feedingId, /** @type {string} */ groupId) => `${feedingId}|${groupId}`;
  /** Reste, die bei der Folgefütterung je Gruppe festgestellt wurden @type {Record<string, number>} */
  const refused = {};
  /** An eine andere Gruppe gegeben, je laufender Fütterung und Ziel-Gruppe @type {Record<string, number>} */
  const transferIn = {};
  /**
   * Auf welche Gruppen sich eine Angabe verteilt. Ballen: die Gruppen der vorigen Vorlage, die auch in der neuen sind
   * (sonst alle der vorigen), nach ihrem Anteil an der vorigen.
   * @param {any} p payload der neuen Fütterung @param {any} t @returns {[string, number][]}
   */
  const restParts = (p, t) => {
    if (!p.baleFeeding || t.groupId !== '*') return [[t.groupId, 1]];
    const prev = feedings.find((f) => f.event.id === t.previousFeedingId);
    if (!prev) return [];
    const shares = feedingGroupShares(prev.payload);
    const both = shares.filter((sh) => involves(p, /** @type {string} */ (sh.groupId)));
    const used = both.length ? both : shares;
    const sum = used.reduce((s, sh) => s + sh.share, 0);
    return sum > EPS ? used.map((sh) => [/** @type {string} */ (sh.groupId), sh.share / sum]) : [];
  };
  for (const f of feedings) {
    for (const t of troughEntries(f.payload)) {
      if (!(t.dmKg > 0)) continue;
      if (t.previousFeedingId) {
        for (const [g, part] of restParts(f.payload, t)) refused[key(t.previousFeedingId, g)] = (refused[key(t.previousFeedingId, g)] ?? 0) + t.dmKg * part;
      }
      if (t.action === 'transfer' && t.targetGroupId) {
        const target = [...feedings].reverse().find((g) => g.occurredAt <= f.occurredAt && g !== f && involves(g.payload, t.targetGroupId));
        if (target) transferIn[key(target.event.id, t.targetGroupId)] = (transferIn[key(target.event.id, t.targetGroupId)] ?? 0) + t.dmKg;
      }
    }
  }
  const hours = eatingHours(events);
  /** Gruppen, für die eine Fütterung eine eigene Reste-Angabe der Folgefütterung hat @type {Set<string>} */
  const answered = new Set();
  for (const f of feedings) for (const t of troughEntries(f.payload)) if (t.previousFeedingId && t.groupId !== '*') answered.add(key(t.previousFeedingId, t.groupId));
  /** Verbrauch je Gruppe aus abgeschlossenen Fütterungen, älteste zuerst @type {Record<string, {eatenDmKg:number, animalHours:number}[]>} */
  const history = {};
  /** @type {Record<string, any>} */
  const out = {};
  const chronological = [...feedings].sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0));
  for (const f of chronological) {
    const p = f.payload;
    const id = f.event.id;
    // Ein übernommener Rest zählt mit
    const carriedDm = (p.carriedOver ?? []).reduce((/** @type {number} */ x, /** @type {any} */ c) => x + c.fmKg * (c.dmFraction ?? 0), 0);
    const total = (p.totals?.actualDmKg ?? 0) + carriedDm;
    const shares = feedingGroupShares(p);
    const list = shares.length ? shares : [{ groupId: p.groupId, share: 1 }];
    const own = troughEntries(p);
    /** @type {Record<string, any>} */
    const byGroup = {};
    for (const sh of list) {
      const g = /** @type {string} */ (sh.groupId);
      const share = sh.share ?? 1;
      // Ältere Ballen-Vorlagen: Angabe der ganzen Vorlage nach Anteil; sonst die Angabe dieser Gruppe
      const left = own[0]?.groupId === '*' ? (own[0].action === 'leave' ? (own[0].dmKg ?? 0) * share : 0)
        : own.filter((t) => t.groupId === g && t.action === 'leave').reduce((s, t) => s + (t.dmKg ?? 0), 0);
      const refusedDmKg = refused[key(id, g)] ?? 0;
      const transferInDmKg = transferIn[key(id, g)] ?? 0;
      const fedDmKg = total * share;
      byGroup[g] = { fedDmKg, troughInDmKg: left, refusedDmKg, transferInDmKg, intakeDmKg: Math.max(0, fedDmKg + left + transferInDmKg - refusedDmKg), share };
    }
    const h = hours.get(id);
    if (p.baleFeeding && list.length > 1 && list.every((sh) => answered.has(key(id, /** @type {string} */ (sh.groupId))) && typeof h?.get(/** @type {string} */ (sh.groupId)) === 'number')) {
      allocateShared(byGroup, list.map((sh) => ({ groupId: /** @type {string} */ (sh.groupId), animalCount: sh.animalCount ?? 0, hours: /** @type {number} */ (h?.get(/** @type {string} */ (sh.groupId))) })), history, total);
    }
    // Verbrauch dieser Fütterung als Grundlage für spätere Aufteilungen
    for (const sh of list) {
      const g = /** @type {string} */ (sh.groupId);
      const hh = h?.get(g);
      if (typeof hh === 'number' && hh >= MIN_RATE_HOURS && (sh.animalCount ?? 0) > 0) (history[g] ??= []).push({ eatenDmKg: byGroup[g].intakeDmKg, animalHours: (sh.animalCount ?? 0) * hh });
    }
    const main = byGroup[p.groupId] ?? Object.values(byGroup)[0];
    out[id] = { ...main, byGroup };
  }
  return out;
}

/** Kürzere Fütterungen sind keine Grundlage für die Rate einer Gruppe */
export const MIN_RATE_HOURS = 1;

/** Aus den letzten so vielen abgeschlossenen Fütterungen einer Gruppe wird ihre Rate gemittelt */
export const RATE_BASIS_COUNT = 3;

/**
 * Gefressenes einer gemeinsamen Vorlage auf die Gruppen aufteilen: Gewicht = Rate × Tierzahl × Fressstunden (fehlt
 * eine Rate: Tierzahl × Fressstunden für alle). Ändert byGroup an Ort und Stelle; ergäbe sich für eine Gruppe eine
 * negative Vorlage, bleibt die Aufteilung nach Anteil.
 * @param {Record<string, any>} byGroup @param {{groupId:string, animalCount:number, hours:number}[]} groups
 * @param {Record<string, {eatenDmKg:number, animalHours:number}[]>} history @param {number} total vorgelegte TM der Vorlage
 */
function allocateShared(byGroup, groups, history, total) {
  const rateOf = (/** @type {string} */ g) => {
    const xs = (history[g] ?? []).slice(-RATE_BASIS_COUNT);
    const ah = xs.reduce((s, x) => s + x.animalHours, 0);
    return ah > EPS ? xs.reduce((s, x) => s + x.eatenDmKg, 0) / ah : null;
  };
  const rates = groups.map((x) => rateOf(x.groupId));
  const withRates = rates.every((r) => r !== null && r > EPS);
  const weights = groups.map((x, i) => (withRates ? /** @type {number} */ (rates[i]) : 1) * x.animalCount * x.hours);
  const sumW = weights.reduce((s, w) => s + w, 0);
  if (!(sumW > EPS) || !(total > EPS)) return;
  const eaten = groups.reduce((s, x) => s + byGroup[x.groupId].fedDmKg + byGroup[x.groupId].troughInDmKg + byGroup[x.groupId].transferInDmKg - byGroup[x.groupId].refusedDmKg, 0);
  const next = groups.map((x, i) => {
    const b = byGroup[x.groupId];
    const e = Math.max(0, eaten) * (weights[i] / sumW);
    return { g: x.groupId, eaten: e, fed: e + b.refusedDmKg - b.troughInDmKg - b.transferInDmKg };
  });
  if (next.some((x) => x.fed < -EPS)) return;
  for (const x of next) Object.assign(byGroup[x.g], { fedDmKg: x.fed, intakeDmKg: x.eaten, share: x.fed / total, allocated: true });
}
