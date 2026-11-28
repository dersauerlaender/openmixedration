// Rest im Wagen: Was nach dem Entladen im Mischwagen bleibt, wird nie als Zahl gespeichert, sondern aus den
// Fütterungen und den späteren Aktionen am Rest berechnet (später entladen, verwerfen, in die nächste Mischung
// übernehmen). Der Rest ist bei seiner Fütterung schon vom Lager abgebucht.

import { effectiveFeedings } from './events.js';
import { voidedIds } from './stock.js';

const EPS = 1e-9;
const MIN_REST_KG = 0.5;

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/**
 * Zusammensetzung der Mischung einer Fütterung (Anteile in FM) mit TS-Gehalten; Mischsilos und übernommene Reste
 * werden auf ihre Futtermittel aufgeteilt.
 * @param {any} p Inhalt von feeding.completed
 * @returns {{components: {feedId:string, name:string, share:number, dmFraction:number}[], dmFraction:number, fmKg:number}}
 */
export function restComposition(p) {
  /** @type {Map<string, {name:string, fmKg:number, dmKg:number}>} */
  const byFeed = new Map();
  const add = (/** @type {string} */ feedId, /** @type {string} */ name, /** @type {number} */ fm, /** @type {number} */ dm) => {
    const x = byFeed.get(feedId) ?? { name, fmKg: 0, dmKg: 0 };
    x.fmKg += fm; x.dmKg += dm;
    byFeed.set(feedId, x);
  };
  for (const step of p.steps ?? []) {
    if (step.kind !== 'load') continue;
    const item = (p.items ?? []).find((/** @type {any} */ i) => i.itemId === step.itemId);
    for (const r of step.readings ?? []) {
      const feedId = r.feedId ?? item?.feedId;
      if (!feedId || !(r.fmKg > 0)) continue;
      const snap = p.feeds?.[feedId];
      const dm = r.dmKg ?? r.fmKg * (snap?.dmFraction ?? 0);
      if (snap?.components?.length) for (const c of snap.components) add(c.feedId, c.name, r.fmKg * c.share, r.fmKg * c.share * c.dmFraction);
      else add(feedId, snap?.name ?? feedId, r.fmKg, dm);
    }
  }
  for (const c of p.carriedOver ?? []) {
    for (const k of c.components ?? []) add(k.feedId, k.name, c.fmKg * k.share, c.fmKg * k.share * k.dmFraction);
  }
  const fmKg = [...byFeed.values()].reduce((s, x) => s + x.fmKg, 0);
  const dmKg = [...byFeed.values()].reduce((s, x) => s + x.dmKg, 0);
  return {
    components: [...byFeed.entries()].map(([feedId, x]) => ({ feedId, name: x.name, share: fmKg > EPS ? x.fmKg / fmKg : 0, dmFraction: x.fmKg > EPS ? x.dmKg / x.fmKg : 0 })),
    dmFraction: fmKg > EPS ? dmKg / fmKg : 0,
    fmKg,
  };
}

/**
 * Was je Fütterung später mit ihrem Rest passiert ist.
 * @param {OmrEvent[]} events
 * @returns {Map<string, {unloads: any[], discardedFmKg: number, carriedAwayFmKg: number}>}
 */
export function wagonActions(events) {
  const voided = voidedIds(events);
  /** @type {Map<string, {unloads: any[], discardedFmKg: number, carriedAwayFmKg: number}>} */
  const out = new Map();
  const of = (/** @type {string} */ fid) => { let x = out.get(fid); if (!x) { x = { unloads: [], discardedFmKg: 0, carriedAwayFmKg: 0 }; out.set(fid, x); } return x; };
  for (const e of events) {
    if (voided.has(e.id)) continue;
    if (e.type === 'wagon.unloaded') of(e.payload.sourceFeedingId).unloads.push({ id: e.id, at: e.occurredAt, groupId: e.payload.groupId, groupName: e.payload.groupName, animalCount: e.payload.animalCount, fmKg: e.payload.fmKg, later: true });
    if (e.type === 'wagon.discarded') of(e.payload.sourceFeedingId).discardedFmKg += e.payload.fmKg;
  }
  for (const f of effectiveFeedings(events)) {
    for (const c of f.payload.carriedOver ?? []) of(c.sourceFeedingId).carriedAwayFmKg += c.fmKg;
  }
  return out;
}

/**
 * Inhalt des Wagens: offene Reste der Fütterungen, älteste zuerst.
 * @param {OmrEvent[]} events
 */
export function wagonContents(events) {
  const actions = wagonActions(events);
  return effectiveFeedings(events)
    .filter((f) => (f.payload.wagonRemainderFmKg ?? 0) > MIN_REST_KG)
    .map((f) => {
      const a = actions.get(f.event.id);
      const used = (a?.unloads.reduce((s, u) => s + u.fmKg, 0) ?? 0) + (a?.discardedFmKg ?? 0) + (a?.carriedAwayFmKg ?? 0);
      const comp = restComposition(f.payload);
      return {
        sourceFeedingId: f.event.id, occurredAt: f.occurredAt, rationId: f.payload.rationId, rationName: f.payload.rationName,
        groupName: f.payload.groupName, hours: f.payload.hours ?? 24, fmKg: f.payload.wagonRemainderFmKg - used,
        components: comp.components, dmFraction: comp.dmFraction,
      };
    })
    .filter((w) => w.fmKg > MIN_REST_KG)
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
}

/**
 * Eintrag für eine Fütterung, die den Rest in die neue Mischung übernimmt.
 * @param {ReturnType<typeof wagonContents>[number]} w @param {number} [fmKg] Standard: der ganze Rest
 */
export function carriedOverEntry(w, fmKg = w.fmKg) {
  return { sourceFeedingId: w.sourceFeedingId, rationName: w.rationName, fmKg, dmFraction: w.dmFraction, components: w.components };
}

/**
 * Prüft Entladen oder Verwerfen eines Rests. groupId nur beim Entladen.
 * @param {ReturnType<typeof wagonContents>[number]} w @param {{fmKg:number, groupId?:string}} action
 */
export function validateWagonAction(w, action) {
  /** @type {string[]} */ const problems = [];
  if (!(Number.isFinite(action.fmKg) && action.fmKg > 0)) problems.push('Bitte eine Menge größer 0 eingeben.');
  else if (action.fmKg > w.fmKg + MIN_REST_KG) problems.push(`Im Wagen sind nicht mehr als ${Math.round(w.fmKg * 10) / 10} kg.`);
  if ('groupId' in action && !action.groupId) problems.push('Bitte eine Gruppe wählen.');
  return problems;
}

/**
 * Fütterungen für Auswertungen: später entladene Reste als Entladungen der Gruppe, dazu was weggegangen ist
 * (verworfen oder in eine andere Mischung übernommen), damit nichts doppelt zählt.
 * @param {OmrEvent[]} events
 */
export function feedingsWithWagon(events) {
  const actions = wagonActions(events);
  return effectiveFeedings(events).map((f) => {
    const a = actions.get(f.event.id);
    if (!a) return { ...f, awayFmKg: 0 };
    const p = { ...f.payload };
    if (a.unloads.length) {
      p.unloads = [...(p.unloads ?? []), ...a.unloads];
      const known = new Set((p.groups ?? []).map((/** @type {any} */ g) => g.groupId));
      // Ohne Entladen beim Laden: was bisher die ganze Fütterung war, ist der Anteil der Hauptgruppe
      if (!f.payload.unloads?.length) {
        const own = (p.totals?.actualFmKg ?? 0) + (p.carriedOver ?? []).reduce((/** @type {number} */ s, /** @type {any} */ c) => s + c.fmKg, 0) - (p.wagonRemainderFmKg ?? 0);
        p.unloads = [{ id: 'own', groupId: p.groupId, fmKg: own }, ...a.unloads];
        if (!known.size) { p.groups = [{ groupId: p.groupId, groupName: p.groupName, animalCount: p.animalCount }]; known.add(p.groupId); }
      }
      p.groups = [...(p.groups ?? []), ...a.unloads.filter((u) => !known.has(u.groupId)).filter((u, i, arr) => arr.findIndex((x) => x.groupId === u.groupId) === i)
        .map((u) => ({ groupId: u.groupId, groupName: u.groupName, animalCount: u.animalCount }))];
    }
    return { ...f, payload: p, awayFmKg: a.discardedFmKg + a.carriedAwayFmKg };
  });
}
