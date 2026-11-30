// Rest im Wagen: Was nach dem Entladen im Mischwagen bleibt, wird nie als Zahl gespeichert, sondern aus den
// Fütterungen und den späteren Aktionen am Rest berechnet (später entladen, verwerfen, in die nächste Mischung
// übernehmen). Der Rest ist bei seiner Fütterung schon vom Lager abgebucht.

import { troughEntries } from './trough.js';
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

export const REST_PREFIX = '@rest:';
export const REFUSAL_PREFIX = '@refusal:';
/** Futtermittel „Futterreste“ einer Gruppe (aus dem Trog entnommen) @param {string} groupId */
export const refusalFeedId = (groupId) => `${REFUSAL_PREFIX}${groupId}`;
/** @param {string} feedId */
export const refusalGroupOf = (feedId) => (feedId.startsWith(REFUSAL_PREFIX) ? feedId.slice(REFUSAL_PREFIX.length) : undefined);
/** Futtermittel „Restbeladung“ einer Herkunftsgruppe @param {string} groupId */
export const restFeedId = (groupId) => `${REST_PREFIX}${groupId}`;
/** @param {string} feedId */
export const restGroupOf = (feedId) => (feedId.startsWith(REST_PREFIX) ? feedId.slice(REST_PREFIX.length) : undefined);

/**
 * @typedef {Object} RestLot Ein Rest an einem Ort: im Wagen oder in einem Zwischenlager
 * @property {string} sourceFeedingId
 * @property {'wagon'|'storage'} location
 * @property {'mix'|'refusal'} [kind] Teilmischung aus dem Wagen (Standard) oder Futterreste aus dem Trog
 * @property {string} [storageId]
 * @property {number} fmKg
 * @property {string} occurredAt Zeitpunkt der Herkunftsfütterung
 * @property {string} [rationId]
 * @property {string} [rationName]
 * @property {string} [groupId] Hauptgruppe der Herkunftsfütterung
 * @property {string} [groupName]
 * @property {number} hours
 * @property {{feedId:string, name:string, share:number, dmFraction:number}[]} components
 * @property {number} dmFraction
 */

/**
 * Alle Reste in zeitlicher Reihenfolge durchrechnen: Entstehen beim Entladen, später entladen, verwerfen,
 * ins Zwischenlager, in die nächste Mischung übernehmen oder als Restbeladung verbrauchen.
 * @param {OmrEvent[]} events
 */
function restLedger(events) {
  const voided = voidedIds(events);
  /** @type {{at:string, f?: any, e?: OmrEvent}[]} */
  const timeline = [
    ...effectiveFeedings(events).map((f) => ({ at: f.occurredAt, f })),
    ...events.filter((e) => e.type.startsWith('wagon.') && !voided.has(e.id)).map((e) => ({ at: e.occurredAt, e })),
  ].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : x.f && !y.f ? -1 : !x.f && y.f ? 1 : 0));
  /** @type {Map<string, RestLot>} */
  const lots = new Map();
  /** @type {Map<string, {unloads: any[], discardedFmKg: number, carriedAwayFmKg: number, consumedFmKg: number}>} */
  const sources = new Map();
  const src = (/** @type {string} */ id) => { let x = sources.get(id); if (!x) { x = { unloads: [], discardedFmKg: 0, carriedAwayFmKg: 0, consumedFmKg: 0 }; sources.set(id, x); } return x; };
  const keyOf = (/** @type {string} */ sourceId, /** @type {string|undefined} */ storageId) => `${sourceId}|${storageId ?? 'wagon'}`;
  /** Menge aus einem Posten nehmen; gibt die genommene Menge zurück */
  const take = (/** @type {string} */ key, /** @type {number} */ kg) => {
    const lot = lots.get(key);
    if (!lot) return 0;
    const t = Math.min(kg, lot.fmKg);
    lot.fmKg -= t;
    if (lot.fmKg <= MIN_REST_KG / 10) lots.delete(key);
    return t;
  };
  for (const x of timeline) {
    if (x.f) {
      const p = x.f.payload;
      for (const c of p.carriedOver ?? []) src(c.sourceFeedingId).carriedAwayFmKg += take(keyOf(c.sourceFeedingId), c.fmKg);
      // Futterreste aus dem Trog (je Gruppe), entnommen ins Zwischenlager: ein eigener Posten je Gruppe
      for (const t of troughEntries(p)) {
        if (t.action !== 'store' || !t.storageId || !(t.fmKg > MIN_REST_KG)) continue;
        const main = t.groupId === p.groupId || t.groupId === '*';
        const groupId = main ? p.groupId : t.groupId;
        const sourceId = main ? `${x.f.event.id}#trough` : `${x.f.event.id}#trough:${groupId}`;
        const groupName = main ? p.groupName : t.groupName ?? (p.groups ?? []).find((/** @type {any} */ g) => g.groupId === groupId)?.groupName;
        lots.set(keyOf(sourceId, t.storageId), {
          sourceFeedingId: sourceId, kind: 'refusal', location: 'storage', storageId: t.storageId, fmKg: t.fmKg, occurredAt: x.f.occurredAt,
          groupId, groupName, hours: 24, components: t.components ?? [], dmFraction: t.dmFraction ?? 0,
        });
      }
      for (const [feedId, kg] of Object.entries(feedingConsumptionByFeed(p))) {
        const refusal = refusalGroupOf(feedId);
        const groupId = restGroupOf(feedId) ?? refusal;
        if (!groupId || !(kg > EPS)) continue;
        const wanted = refusal ? 'refusal' : 'mix';
        const chosen = p.batches?.[feedId];
        const rank = (/** @type {RestLot} */ l) => (chosen ? ((l.storageId ?? 'wagon') === chosen ? 0 : 1) : l.location === 'wagon' ? 0 : 1);
        const candidates = [...lots.entries()].filter(([, l]) => l.groupId === groupId && (l.kind ?? 'mix') === wanted)
          .sort(([, a], [, b]) => rank(a) - rank(b) || (a.occurredAt < b.occurredAt ? -1 : 1));
        let open = kg;
        for (const [key, l] of candidates) {
          if (open <= EPS) break;
          const t = take(key, open);
          src(l.sourceFeedingId).consumedFmKg += t;
          open -= t;
        }
      }
      if ((p.wagonRemainderFmKg ?? 0) > MIN_REST_KG) {
        const comp = restComposition(p);
        lots.set(keyOf(x.f.event.id), {
          sourceFeedingId: x.f.event.id, location: 'wagon', fmKg: p.wagonRemainderFmKg, occurredAt: x.f.occurredAt, rationId: p.rationId, rationName: p.rationName,
          groupId: p.groupId, groupName: p.groupName, hours: p.hours ?? 24, components: comp.components, dmFraction: comp.dmFraction,
        });
      }
    } else if (x.e) {
      const e = x.e;
      const q = e.payload;
      if (e.type === 'wagon.unloaded') {
        take(keyOf(q.sourceFeedingId, q.storageId), q.fmKg);
        src(q.sourceFeedingId).unloads.push({ id: e.id, at: e.occurredAt, groupId: q.groupId, groupName: q.groupName, animalCount: q.animalCount, fmKg: q.fmKg, later: true });
      } else if (e.type === 'wagon.discarded') {
        src(q.sourceFeedingId).discardedFmKg += take(keyOf(q.sourceFeedingId, q.storageId), q.fmKg);
      } else if (e.type === 'wagon.stored') {
        const from = lots.get(keyOf(q.sourceFeedingId));
        const moved = take(keyOf(q.sourceFeedingId), q.fmKg);
        if (from && moved > EPS) {
          const k = keyOf(q.sourceFeedingId, q.storageId);
          const there = lots.get(k);
          if (there) there.fmKg += moved;
          else lots.set(k, { ...from, location: 'storage', storageId: q.storageId, fmKg: moved });
        }
      }
    }
  }
  return { lots: [...lots.values()].filter((l) => l.fmKg > MIN_REST_KG), sources };
}

/** kg FM je Futtermittel einer Fütterung (aus den Eingaben der Ladeschritte) @param {any} p */
function feedingConsumptionByFeed(p) {
  /** @type {Record<string, string>} */
  const feedOfItem = Object.fromEntries((p.items ?? []).filter((/** @type {any} */ i) => i.feedId).map((/** @type {any} */ i) => [i.itemId, i.feedId]));
  /** @type {Record<string, number>} */
  const out = {};
  for (const step of p.steps ?? []) {
    if (step.kind !== 'load') continue;
    for (const r of step.readings ?? []) {
      const feedId = r.feedId ?? feedOfItem[step.itemId];
      if (feedId) out[feedId] = (out[feedId] ?? 0) + (r.fmKg ?? 0);
    }
  }
  return out;
}

/** Alle Reste (Wagen und Zwischenlager), älteste zuerst @param {OmrEvent[]} events @returns {RestLot[]} */
export function restLots(events) {
  return restLedger(events).lots.sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : 1));
}

/** Was je Fütterung später mit ihrem Rest passiert ist @param {OmrEvent[]} events */
export function wagonActions(events) {
  return restLedger(events).sources;
}

/** Inhalt des Wagens: offene Reste, älteste zuerst @param {OmrEvent[]} events */
export function wagonContents(events) {
  return restLots(events).filter((l) => l.location === 'wagon');
}

/**
 * Futtermittel „Restbeladung“ je Herkunftsgruppe für Rationen und Beladung: mit Zusammensetzung und TS-Gehalt des
 * ältesten verfügbaren Rests (Wagen vor Zwischenlager), sonst der letzten Fütterung dieser Gruppe.
 * Nicht im Lagerbestand geführt: der Rest ist schon bei seiner Fütterung abgebucht.
 * @param {OmrEvent[]} events @param {{feedGroup: Record<string, {id:string, name:string, archived?:boolean}>, ration?: Record<string, any>}} master
 */
export function restFeeds(events, master) {
  const lots = restLots(events);
  const groups = new Set([...lots.map((l) => l.groupId), ...Object.values(master.ration ?? {}).filter((r) => !r.archived).map((r) => r.groupId)].filter(Boolean));
  const feedings = effectiveFeedings(events);
  /** @type {Record<string, any>} */
  const out = {};
  const usesRest = (/** @type {any} */ f) => (f.payload.steps ?? []).some((/** @type {any} */ s) => (s.readings ?? []).some((/** @type {any} */ r) => r.feedId && (restGroupOf(r.feedId) || refusalGroupOf(r.feedId))));
  for (const groupId of /** @type {Set<string>} */ (groups)) {
    const groupName = master.feedGroup[groupId]?.name ?? groupId;
    const last = [...feedings].reverse().find((f) => f.payload.groupId === groupId && !f.payload.baleFeeding && !usesRest(f));
    const lastComp = last ? restComposition(last.payload) : undefined;
    for (const kind of /** @type {const} */ (['mix', 'refusal'])) {
      const own = lots.filter((l) => l.groupId === groupId && (l.kind ?? 'mix') === kind)
        .sort((a, b) => (a.location === 'wagon' ? 0 : 1) - (b.location === 'wagon' ? 0 : 1) || (a.occurredAt < b.occurredAt ? -1 : 1));
      const comp = own[0] ? { components: own[0].components, dmFraction: own[0].dmFraction } : lastComp;
      if (!comp || !(comp.dmFraction > 0)) continue;
      // Teilmischung aus dem Wagen trägt den Namen ihrer Ration, Futterreste aus dem Trog heißen „Futterreste <Gruppe>“
      const id = kind === 'mix' ? restFeedId(groupId) : refusalFeedId(groupId);
      const name = kind === 'mix' ? own[0]?.rationName ?? last?.payload.rationName ?? `Rest ${groupName}` : `Futterreste ${groupName}`;
      out[id] = {
        id, name, dmFraction: comp.dmFraction, components: comp.components,
        stockTracked: false, restGroupId: groupId, restKind: kind, availableFmKg: own.reduce((s, l) => s + l.fmKg, 0),
      };
    }
  }
  return out;
}

/**
 * Eintrag für eine Fütterung, die den Rest in die neue Mischung übernimmt.
 * @param {RestLot} w @param {number} [fmKg] Standard: der ganze Rest
 */
export function carriedOverEntry(w, fmKg = w.fmKg) {
  return { sourceFeedingId: w.sourceFeedingId, rationName: w.rationName, fmKg, dmFraction: w.dmFraction, components: w.components };
}

/**
 * Prüft Entladen, Verwerfen oder Einlagern eines Rests. groupId nur beim Entladen.
 * @param {RestLot} w @param {{fmKg:number, groupId?:string}} action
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
    return { ...f, payload: p, awayFmKg: a.discardedFmKg + a.carriedAwayFmKg + a.consumedFmKg };
  });
}
