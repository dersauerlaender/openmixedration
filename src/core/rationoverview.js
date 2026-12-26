// Kennzahlen einer Ration beim Gestalten: je Tier und Tag TM, FM, Anteile, TS der Mischung und Futterkosten.

import { applyPasture } from './pasture.js';
import { rationPerAnimal } from './ration.js';
import { batchPricePerTDm } from './stock.js';
import { rationSupplements, supplementDmPerAnimal } from './supplements.js';

/**
 * Preis je t TM zum Planen: der Charge, von der als Nächstes abgebucht wird, sonst der zuletzt eingelagerten Charge mit Preis. Lager mit Entnahme
 * „zusammen“ (`components`) nach den TM-Anteilen ihrer Futtermittel. Ohne Preis fehlt das Futtermittel.
 * @param {any} stock Ergebnis von computeStock @param {Record<string, any>} feeds einschließlich der Lager als Mischung
 * @returns {Record<string, number>}
 */
export function planningPrices(stock, feeds) {
  /** @type {Record<string, number>} */
  const out = {};
  const latest = Object.values(stock.batches).sort((/** @type {any} */ a, /** @type {any} */ b) => (a.storedAt < b.storedAt ? -1 : a.storedAt > b.storedAt ? 1 : a.id < b.id ? -1 : 1));
  for (const b of /** @type {any[]} */ (latest)) { const p = batchPricePerTDm(b, feeds[b.feedId]); if (Number.isFinite(p)) out[b.feedId] = /** @type {number} */ (p); }
  for (const [feedId, ids] of Object.entries(stock.nextOrder ?? {})) {
    const next = stock.batches[/** @type {string[]} */ (ids)[0]];
    const p = next ? batchPricePerTDm(next, feeds[feedId]) : undefined;
    if (Number.isFinite(p)) out[feedId] = /** @type {number} */ (p);
  }
  // Geplanter Preis eines neuen Mischfutters, bis die erste Charge einen hat
  for (const f of Object.values(feeds)) if (out[f.id] === undefined && f.planPricePerTDm > 0) out[f.id] = f.planPricePerTDm;
  for (const f of Object.values(feeds)) {
    if (!f.components?.length) continue;
    const dm = f.components.reduce((/** @type {number} */ s, /** @type {any} */ c) => s + c.share * c.dmFraction, 0);
    if (dm > 0 && f.components.every((/** @type {any} */ c) => Number.isFinite(out[c.feedId]))) out[f.id] = f.components.reduce((/** @type {number} */ s, /** @type {any} */ c) => s + (c.share * c.dmFraction * out[c.feedId]) / dm, 0);
  }
  return out;
}

/**
 * @typedef {{key:string, feedId?:string, categoryId?:string, feedIds:string[], dmKg:number, fmKg:number, dmShare:number, eur:number|null}} OverviewRow
 *   feedIds: das Futtermittel oder die erlaubten einer Kategorie; key: gleiche Futtermittel bzw. Kategorien in zwei Rationen haben denselben; eur null = kein Preis
 */

/** Position mit Futtermittel und Menge @param {any} i @param {Record<string, any>} feeds */
const isReady = (i, feeds) => (i.kind === 'feed' ? !!feeds[i.feedId] && i.amount?.value > 0 : i.kind === 'category' && !!i.categoryId && i.feeds.length > 0 && i.target?.value > 0);

/**
 * Kennzahlen je Tier und Tag der Hauptgruppe, ohne Restfutter-Zuschlag, mit der Wirkung der Weide. Unvollständige Positionen zählen nicht mit
 * (`open`). Preis einer Kategorie: Mittel der erlaubten Futtermittel, wie beim TS-Gehalt; fehlt einer, hat sie keinen.
 * @param {any} ration @param {Record<string, any>} feeds @param {Record<string, number>} prices € je t TM (planningPrices)
 * @returns {{rows:OverviewRow[], supplements:OverviewRow[], dmKg:number, fmKg:number, dmFraction:number|null, eur:number, supplementDmKg:number, supplementEur:number, unpriced:number, open:number, pasture?:any}|null}
 *   null = noch nichts zu rechnen; unpriced = Zahl der Positionen ohne Preis
 */
export function rationOverview(ration, feeds, prices) {
  const ready = (ration.items ?? []).filter((/** @type {any} */ i) => isReady(i, feeds));
  if (!ready.length) return null;
  const r = applyPasture({ ...ration, items: ready }, feeds);
  const items = new Map(r.items.map((/** @type {any} */ i) => [i.id, i]));
  let perAnimal;
  try { perAnimal = rationPerAnimal(r, feeds); } catch { return null; }
  if (perAnimal.some((x) => !Number.isFinite(x.dmKg))) return null;
  const cost = (/** @type {string[]} */ feedIds, /** @type {number} */ dmKg) => {
    const p = feedIds.map((id) => prices[id]);
    return p.length && p.every((x) => Number.isFinite(x)) ? (dmKg * p.reduce((s, x) => s + x, 0)) / p.length / 1000 : null;
  };
  const dmKg = perAnimal.reduce((s, x) => s + x.dmKg, 0);
  const fmKg = perAnimal.reduce((s, x) => s + x.fmKg, 0);
  const rows = perAnimal.map((x) => {
    /** @type {string[]} */
    const feedIds = x.feedId ? [x.feedId] : /** @type {any} */ (items.get(x.itemId)).feeds.map((/** @type {any} */ f) => f.feedId);
    return { key: x.feedId ? `feed:${x.feedId}` : `category:${x.categoryId}`, feedId: x.feedId, categoryId: x.categoryId, feedIds, dmKg: x.dmKg, fmKg: x.fmKg, dmShare: dmKg > 0 ? x.dmKg / dmKg : 0, eur: cost(feedIds, x.dmKg) };
  });
  /** @type {OverviewRow[]} */
  const supplements = [];
  for (const s of rationSupplements(ration)) {
    if (s.groupId !== ration.groupId) continue;
    let dm = NaN;
    try { dm = supplementDmPerAnimal(s, feeds); } catch { /* noch unvollständig */ }
    if (dm > 0) supplements.push({ key: `feed:${s.feedId}`, feedId: s.feedId, feedIds: [s.feedId], dmKg: dm, fmKg: dm / feeds[s.feedId].dmFraction, dmShare: 0, eur: cost([s.feedId], dm) });
  }
  const sum = (/** @type {OverviewRow[]} */ list, /** @type {'dmKg'|'eur'} */ k) => list.reduce((s, x) => s + (x[k] ?? 0), 0);
  return {
    rows, supplements, dmKg, fmKg, dmFraction: fmKg > 0 ? dmKg / fmKg : null, eur: sum(rows, 'eur'),
    supplementDmKg: sum(supplements, 'dmKg'), supplementEur: sum(supplements, 'eur'),
    unpriced: [...rows, ...supplements].filter((x) => x.eur === null).length, open: ration.items.length - ready.length,
    ...(r.pastureApplied ? { pasture: r.pastureApplied } : {}),
  };
}
