// Restfutter-Regelung: Der Restfutter-Zuschlag der Ration ist das Ziel. Ist in der Ration „Zuschlag nach Resten
// anpassen“ eingeschaltet, wird der Zuschlag beim Start einer Beladung aus den Resten der letzten Mischfütterungen
// der Gruppe berechnet; die Ration selbst ändert sich nicht. Alles wird aus den Ereignissen berechnet.

import { effectiveFeedings } from './events.js';
import { troughEntries, feedingIntake } from './trough.js';
import { eatingHours } from './eating.js';
import { feedingGroupShares } from './unloading.js';

const EPS = 1e-9;

/** War die Gruppe an der Fütterung beteiligt (Haupt- oder mitgefütterte Gruppe)? @param {any} p @param {string} g */
const involves = (p, g) => p.groupId === g || (p.groups ?? []).some((/** @type {any} */ x) => x.groupId === g && !x.reserve);

/**
 * Bei einer Fütterung verwendeter Zuschlag der Gruppe.
 * @param {any} p payload @param {string} groupId
 */
export function feedingAllowance(p, groupId) {
  const g = (p.groups ?? []).find((/** @type {any} */ x) => x.groupId === groupId && !x.reserve);
  if (g && typeof g.refusalAllowance === 'number') return g.refusalAllowance;
  return groupId === p.groupId ? (p.refusalAllowance ?? 0) : 0;
}

/**
 * Basis-Soll der Gruppe in kg TM: Soll ohne Restfutter-Zuschlag, ohne Kürzung durch im Trog gelassene Reste und ohne
 * Ausgleich einer Fehlbeladung. Aus der gespeicherten Fütterung zurückgerechnet; 0, wenn nicht bestimmbar.
 * @param {any} p payload @param {string} groupId
 */
export function feedingBaseDmKg(p, groupId) {
  const t = p.totals ?? {};
  if (!(t.targetFmKg > EPS) || !(t.targetDmKg > 0)) return 0;
  const dmPerFm = t.targetDmKg / t.targetFmKg;
  const groups = (p.groups ?? []).filter((/** @type {any} */ g) => !g.reserve);
  const adj = p.adjustment;
  let dm;
  if (groups.length) {
    const i = groups.findIndex((/** @type {any} */ g) => g.groupId === groupId);
    if (i < 0) return 0;
    // Das Mehr eines Ausgleichs gehört (Modus „main“) zur Hauptgruppe, sonst als Rest in den Wagen
    const extra = i === 0 && adj && adj.unloadMode !== 'rest' ? adj.extraFmKg ?? 0 : 0;
    dm = ((groups[i].targetFmKg ?? 0) - extra) * dmPerFm;
  } else {
    if (groupId !== p.groupId) return 0;
    dm = t.targetDmKg - (adj?.extraDmKg ?? 0);
  }
  // Im Trog gelassene Reste haben das Soll gekürzt
  const left = troughEntries(p).filter((e) => e.groupId === groupId && e.action === 'leave').reduce((s, e) => s + (e.dmKg ?? 0), 0);
  const base = (dm + left) / (1 + feedingAllowance(p, groupId));
  return base > EPS ? base : 0;
}

/**
 * Mischfütterungen der Gruppe mit erfasster Reste-Angabe (bei der Folgefütterung geschätzt, gewogen oder „Keine
 * Reste“), älteste zuerst, je mit Anteil gefressen = gefressen (TM-Aufnahme wie in der Auswertung) ÷ Basis-Soll;
 * war der Trog vor der nächsten Fütterung leer, hochgerechnet auf die geplanten Stunden (geplant ÷ Fressstunden).
 * Noch nicht gespeicherte Angaben (beim Start der neuen Beladung gerade erfasst) kommen über pending dazu.
 * @param {import('./events.js').OmrEvent[]} events @param {string} groupId
 * @param {{previousFeedingId?:string, dmKg?:number, emptyAt?:string}[]} [pending] Angaben dieser Gruppe zur letzten Fütterung
 * @returns {{feedingId:string, at:string, eatenShare:number}[]}
 */
export function residueRecords(events, groupId, pending = []) {
  const feedings = effectiveFeedings(events).filter((f) => !f.payload.baleFeeding);
  /** Fütterungen, zu deren Resten diese Gruppe eine Angabe hat */
  const answered = new Set();
  for (const f of feedings) {
    for (const e of troughEntries(f.payload)) if (e.groupId === groupId && e.previousFeedingId) answered.add(e.previousFeedingId);
  }
  /** Reste aus noch nicht gespeicherten Angaben, je Fütterung @type {Record<string, number>} */
  const pendingDm = {};
  /** „Leer seit“ aus noch nicht gespeicherten Angaben @type {Record<string, string>} */
  const pendingEmpty = {};
  for (const e of pending) {
    if (!e?.previousFeedingId) continue;
    answered.add(e.previousFeedingId);
    if (e.emptyAt) pendingEmpty[e.previousFeedingId] = e.emptyAt;
    pendingDm[e.previousFeedingId] = (pendingDm[e.previousFeedingId] ?? 0) + Math.max(0, e.dmKg ?? 0);
  }
  const intake = feedingIntake(events);
  const eatHours = eatingHours(events);
  /** @type {{feedingId:string, at:string, eatenShare:number}[]} */
  const out = [];
  for (const f of feedings) {
    if (!answered.has(f.event.id) || !involves(f.payload, groupId)) continue;
    const base = feedingBaseDmKg(f.payload, groupId);
    const intakeDm = intake[f.event.id]?.byGroup[groupId]?.intakeDmKg;
    if (!(base > 0) || intakeDm === undefined) continue;
    const eaten = Math.max(0, intakeDm - (pendingDm[f.event.id] ?? 0));
    // Trog vorher leer: auf die geplanten Stunden hochrechnen (z. B. 24 h, nach 20 h leer → × 1,2)
    const planned = feedingGroupShares(f.payload).find((sh) => sh.groupId === groupId)?.hours;
    const pe = pendingEmpty[f.event.id];
    const eh = pe && typeof planned === 'number' ? Math.min(planned, (Date.parse(pe) - Date.parse(f.occurredAt)) / 3600_000) : eatHours.get(f.event.id)?.get(groupId);
    const stretch = typeof planned === 'number' && typeof eh === 'number' && eh > EPS && eh < planned ? planned / eh : 1;
    out.push({ feedingId: f.event.id, at: f.occurredAt, eatenShare: (eaten / base) * stretch });
  }
  return out;
}

/** Auf ganze Prozentpunkte runden @param {number} x */
const wholePoints = (x) => Math.round(x * 100 + EPS) / 100;

/** Zuletzt verwendeter Zuschlag der Gruppe (letzte Mischfütterung, an der sie beteiligt war), sonst undefined
 * @param {import('./events.js').OmrEvent[]} events @param {string} groupId */
export function lastFeedingAllowance(events, groupId) {
  const last = [...effectiveFeedings(events)].reverse().find((f) => !f.payload.baleFeeding && involves(f.payload, groupId));
  return last ? feedingAllowance(last.payload, groupId) : undefined;
}

/**
 * Gewichtetes Mittel des Anteils gefressen: Die letzte Fütterung zählt am meisten, jede ältere halb so viel wie die
 * danach (bei 3 Fütterungen 4 : 2 : 1), damit die Regelung schnell auf geänderte Reste reagiert.
 * @param {{eatenShare:number}[]} records älteste zuerst, mindestens eine
 */
export function weightedEatenShare(records) {
  let sum = 0;
  let weights = 0;
  records.forEach((r, i) => {
    const w = 0.5 ** (records.length - 1 - i);
    sum += w * r.eatenShare;
    weights += w;
  });
  return sum / weights;
}

/**
 * Zuschlag für die nächste Beladung der Gruppe. Gewichtetes Mittel des Anteils gefressen der letzten N Fütterungen
 * mit Reste-Angabe (weightedEatenShare); neuer Zuschlag = Mittel × (1 + Ziel) − 1, höchstens um den Schritt anders als der Zuschlag der
 * letzten Fütterung der Gruppe, auf ganze Prozentpunkte gerundet. Ohne Fütterung mit Reste-Angabe gilt das Ziel. Eine Änderung von Hand beim Start
 * (offset) verschiebt das Ziel für diese Fütterung: Sie kommt zum angepassten Zuschlag dazu, die Regelung bleibt an.
 * @param {import('./events.js').OmrEvent[]} events
 * @param {{groupId:string, target:number, settings:{feedings:number, maxStep:number}, pending?:{previousFeedingId?:string, dmKg?:number}[], offset?:number}} input
 *   pending: gerade erfasste, noch nicht gespeicherte Angaben zu Resten dieser Gruppe
 * @returns {{allowance:number, target:number, adjusted:boolean, feedings:number}} target: Ziel inklusive Verschiebung
 */
export function adjustedAllowance(events, { groupId, target, settings, pending, offset = 0 }) {
  const records = residueRecords(events, groupId, pending).slice(-Math.max(1, Math.floor(settings.feedings)));
  if (!records.length) return { allowance: Math.max(-0.5, target + offset), target: target + offset, adjusted: false, feedings: 0 };
  let allowance = weightedEatenShare(records) * (1 + target) - 1;
  const prev = lastFeedingAllowance(events, groupId);
  if (prev !== undefined) allowance = Math.min(prev + settings.maxStep, Math.max(prev - settings.maxStep, allowance));
  // Auf ganze Punkte gerundet (Beladung und Anzeige gleich); Untergrenze wie bei der Eingabe auf dem Startbildschirm
  allowance = Math.max(-0.5, wholePoints(allowance + offset));
  return { allowance, target: target + offset, adjusted: true, feedings: records.length };
}

/**
 * Große Änderung von Hand: Verschiebung des Ziels um mehr als den größten Schritt der Regelung. Dann weist die App
 * darauf hin, für einmalig mehr bzw. weniger die Fütterungszeit und für dauerhaft die Ration anzupassen.
 * @param {number|undefined} offset Änderung von Hand @param {{maxStep:number}} settings
 */
export function largeManualChange(offset, settings) {
  return Math.abs(offset ?? 0) > settings.maxStep + EPS;
}

/**
 * Zuschlag einer mitgefütterten Gruppe beim Start. Ziel ist der Zuschlag der Gruppe in der Ration (Vorgabe 0).
 * Mit „Zuschlag nach Resten anpassen“ in der Ration wie bei der Hauptgruppe (Änderung von Hand verschiebt das Ziel),
 * sonst wird er mitgeschleift: von Hand geändert, sonst der der letzten Fütterung der Gruppe, sonst das Ziel.
 * @param {import('./events.js').OmrEvent[]} events
 * @param {{groupId:string, coGroup?:{refusalAllowance?:number, adjustAllowance?:boolean}, saved?:{refusalAllowance?:number, refusalOffset?:number},
 *   settings:{feedings:number, maxStep:number}, pending?:{previousFeedingId?:string, dmKg?:number}[]}} input
 * @returns {{allowance:number, target:number, adjusted:boolean, feedings:number}} feedings: Zahl der Fütterungen, auf denen die Anpassung beruht
 */
export function coGroupAllowance(events, { groupId, coGroup, saved, settings, pending }) {
  const target = coGroup?.refusalAllowance ?? 0;
  if (coGroup?.adjustAllowance) {
    const a = adjustedAllowance(events, { groupId, target, settings, pending, offset: saved?.refusalOffset ?? 0 });
    return { allowance: a.allowance, target: a.target, adjusted: true, feedings: a.feedings };
  }
  return { allowance: saved?.refusalAllowance ?? lastFeedingAllowance(events, groupId) ?? target, target, adjusted: false, feedings: 0 };
}

/**
 * Vorschlag, den Zuschlag der Ration anzupassen: Wich der verwendete Zuschlag bei den letzten M Mischfütterungen der
 * Gruppe in Folge um mehr als X Prozentpunkte in dieselbe Richtung vom Ziel ab, wird der zuletzt verwendete Zuschlag
 * vorgeschlagen. Sonst null.
 * @param {import('./events.js').OmrEvent[]} events
 * @param {{groupId:string, target:number, settings:{suggestAbove:number, suggestAfter:number}}} input
 * @returns {{allowance:number, deviation:number}|null}
 */
export function allowanceSuggestion(events, { groupId, target, settings }) {
  const m = Math.max(1, Math.floor(settings.suggestAfter));
  const recent = effectiveFeedings(events).filter((f) => !f.payload.baleFeeding && involves(f.payload, groupId)).slice(-m);
  if (recent.length < m) return null;
  const devs = recent.map((f) => feedingAllowance(f.payload, groupId) - target);
  const sameSide = devs.every((d) => d > settings.suggestAbove + EPS) || devs.every((d) => d < -settings.suggestAbove - EPS);
  if (!sameSide) return null;
  const allowance = target + devs[devs.length - 1];
  return { allowance, deviation: devs[devs.length - 1] };
}
