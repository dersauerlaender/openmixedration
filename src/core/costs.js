// Futterkosten: Abbuchungen der Lagerrechnung je Charge in TM × aktueller Preis der Charge je t TM (FM-Preis ÷ TS der
// Einlagerung); Mengen ohne TM (ohne Charge) mit dem Preis je t FM.
// Ohne Charge oder ohne Preis: Preis der zuletzt eingelagerten Charge desselben Futtermittels („geschätzt“),
// sonst „ohne Preis“. Fütterungen nach Gruppenanteilen, Zufütterung bei ihrer Gruppe, Verwurf als Verlust.

import { computeStock, localDate, batchPricePerTFm, batchPricePerTDm } from './stock.js';
import { effectiveFeedings } from './events.js';
import { withEffectiveGroups } from './bales.js';
import { feedingGroupShares } from './unloading.js';
import { fmToDm } from './units.js';
import { eatenPeriods, splitByDay } from './eating.js';

/**
 * @typedef {Object} FeedCosts
 * @property {number} totalEur Futterkosten (Fütterungen und Zufütterung, ohne Verwurf)
 * @property {number} feedingEur
 * @property {number} supplementEur
 * @property {number} lossEur Verwurf über Chargen
 * @property {number} consumptionEur Verbrauch ohne Futteraufnahme (Heu, Einstreu, Lockfutter), keiner Gruppe zugeordnet; nicht in
 *   totalEur und je Tier und Tag, mit Gruppenfilter 0
 * @property {Record<string, {eur:number, fmKg:number}>} consumptionByFeed dazu je Futtermittel
 * @property {boolean} provisional ein vorläufiger Preis ist enthalten
 * @property {Record<string, {eur:number, closedEur:number, pricedFmKg:number, unpricedFmKg:number}>} byGroup closedEur: nur Anteile mit bekannter Dauer;
 *   pricedFmKg/unpricedFmKg: Menge mit und ohne Preis
 * @property {Record<string, {eur:number, fmKg:number}>} byFeed
 * @property {Record<string, number>} estimated kg FM mit geschätztem Preis je Futtermittel
 * @property {Record<string, number>} unpriced kg FM ohne Preis je Futtermittel
 * @property {Record<string, FeedingCost>} byFeeding je Fütterung (Ereignis-ID), immer ganz, unabhängig vom Gruppenfilter
 * @property {Record<string, {totalEur:number, consumptionEur:number, lossEur:number, byGroup:Record<string, number>, split:Record<string, GroupSplit>}>} byDay dieselben Kosten je Tag (Europe/Berlin);
 *   split: je Gruppe getrennt nach Mischration (Fütterungen) und Zufütterung, mit vorgelegter TM
 */

/**
 * @typedef {Object} GroupSplit
 * @property {number} mixEur @property {number} supplementEur
 * @property {number} mixDmKg @property {number} supplementDmKg TM der Abbuchung (Charge), sonst FM × TS des Futtermittels
 * @property {Record<string, number>} mixDmByFeed TM Mischration je Futtermittel
 * @property {number} homeGrownEur Kosten selbst erzeugter Futtermittel (`homeGrown`), in mixEur und supplementEur enthalten
 */

/**
 * @typedef {Object} FeedingCost
 * @property {number} eur
 * @property {boolean} provisional
 * @property {number} estimatedFmKg
 * @property {number} unpricedFmKg
 * @property {Record<string, number>} byGroup € je Gruppe nach Anteil
 */

/**
 * Futterkosten im Zeitraum. `asOf` ist „jetzt“: Preise gelten in ihrem aktuellen Stand, auch für frühere Fütterungen.
 * @param {import('./events.js').OmrEvent[]} events
 * @param {{from:string, to:string, groupId?:string, feeds:Record<string, any>, storages:Record<string, any>, asOf:string, spread?:boolean, stock?:ReturnType<typeof computeStock>}} options
 *   from/to als Datum in Europe/Berlin; spread: Kosten der Fütterungen auf die Zeit verteilen, für die sie reichen (für den IOFC),
 *   sonst zählen sie ganz am Tag der Fütterung; `byFeeding` bleibt dann leer. stock: Lagerrechnung zu `asOf`, wenn sie schon da ist
 * @returns {FeedCosts}
 */
export function feedCosts(events, { from, to, groupId, feeds, storages, asOf, spread = false, stock = computeStock(events, { feeds, storages, asOf }) }) {
  /** Zuletzt eingelagerte Charge mit Preis je Futtermittel @type {Record<string, any>} */
  const latest = {};
  for (const b of Object.values(stock.batches).sort((a, c) => (a.storedAt < c.storedAt ? -1 : a.storedAt > c.storedAt ? 1 : a.id < c.id ? -1 : 1))) {
    if (Number.isFinite(batchPricePerTFm(b, feeds[b.feedId]))) latest[b.feedId] = b;
  }
  // Anteile je Gruppe (auch aufgeteilte gemeinsame Vorlagen) und Fressstunden
  const feedingById = new Map(withEffectiveGroups(effectiveFeedings(events), events).map((f) => [f.event.id, f]));

  /** @type {FeedCosts} */
  const out = { totalEur: 0, feedingEur: 0, supplementEur: 0, lossEur: 0, consumptionEur: 0, consumptionByFeed: {}, provisional: false, byGroup: {}, byFeed: {}, estimated: {}, unpriced: {}, byFeeding: {}, byDay: {} };
  const dayOf = (/** @type {string} */ d) => (out.byDay[d] ??= { totalEur: 0, consumptionEur: 0, lossEur: 0, byGroup: {}, split: {} });
  const periods = spread ? eatenPeriods(events, asOf) : null;
  /** Tage im Zeitraum mit ihrem Anteil an den Kosten einer Gruppe @type {Map<string, {date:string, share:number}[]>} */
  const spreadCache = new Map();
  const daysOf = (/** @type {string} */ feedingId, /** @type {string} */ gid, /** @type {string} */ d) => {
    const key = `${feedingId}|${gid}`;
    let days = spreadCache.get(key);
    if (!days) {
      const p = periods?.get(feedingId)?.get(gid);
      days = (p ? splitByDay(p.fromMs, p.toMs) : [{ date: d, share: 1 }]).filter((x) => x.date >= from && x.date <= to);
      spreadCache.set(key, days);
    }
    return days;
  };
  for (const c of stock.costLog) {
    const d = localDate(Date.parse(c.at));
    const spreadThis = !!periods && c.kind !== 'supplement' && c.kind !== 'discard' && c.kind !== 'consumption';
    if (d > to || (d < from && !spreadThis)) continue;
    const b = c.batchId ? stock.batches[c.batchId] : undefined;
    // Ohne TS der Charge reicht ein Preis je t TM, wenn die TM der Fütterung bekannt ist
    const own = b && (Number.isFinite(batchPricePerTFm(b, feeds[b.feedId])) || (c.dmKg !== undefined && Number.isFinite(batchPricePerTDm(b, feeds[b.feedId]))));
    const priced = own ? b : latest[c.feedId];
    const estimated = !!priced && priced !== b;
    const perTDm = priced && c.dmKg !== undefined ? batchPricePerTDm(priced, feeds[priced.feedId]) : undefined;
    const eur = !priced ? 0 : perTDm !== undefined ? (/** @type {number} */ (c.dmKg) * perTDm) / 1000
      : (c.fmKg * /** @type {number} */ (batchPricePerTFm(priced, feeds[priced.feedId]))) / 1000;

    if (c.kind === 'discard') {
      out.lossEur += eur;
      dayOf(d).lossEur += eur;
      if (priced?.priceProvisional && eur > 0) out.provisional = true;
      continue;
    }
    // Verbrauch ohne Futteraufnahme: keiner Gruppe zugeordnet, nur ohne Gruppenfilter
    if (c.kind === 'consumption') {
      if (groupId) continue;
      out.consumptionEur += eur;
      dayOf(d).consumptionEur += eur;
      const cf = (out.consumptionByFeed[c.feedId] ??= { eur: 0, fmKg: 0 });
      cf.eur += eur;
      cf.fmKg += c.fmKg;
      if (priced?.priceProvisional && eur > 0) out.provisional = true;
      continue;
    }
    /** @type {{groupId:string, share:number, closed:boolean}[]} */
    let parts;
    if (c.kind === 'supplement') parts = [{ groupId: c.groupId ?? '?', share: 1, closed: true }];
    else {
      const f = feedingById.get(c.sourceId);
      if (!f) continue;
      parts = feedingGroupShares(f.payload).map((g) => ({ groupId: g.groupId, share: g.share, closed: g.hours !== null }));
      if (!spread) {
        const fc = (out.byFeeding[c.sourceId] ??= { eur: 0, provisional: false, estimatedFmKg: 0, unpricedFmKg: 0, byGroup: {} });
        fc.eur += eur;
        if (priced?.priceProvisional && eur > 0) fc.provisional = true;
        if (!priced) fc.unpricedFmKg += c.fmKg;
        else if (estimated) fc.estimatedFmKg += c.fmKg;
        for (const x of parts) fc.byGroup[x.groupId] = (fc.byGroup[x.groupId] ?? 0) + eur * x.share;
      }
    }
    if (groupId) parts = parts.filter((x) => x.groupId === groupId);
    const dfr = feeds[c.feedId]?.dmFraction;
    const dm = c.dmKg ?? (Number.isFinite(dfr) && dfr > 0 && dfr <= 1 ? fmToDm(c.fmKg, dfr) : 0);
    for (const x of parts) for (const { date, share } of spreadThis ? daysOf(c.sourceId, x.groupId, d) : [{ date: d, share: 1 }]) {
      const part = x.share * share;
      const e = eur * part;
      const kg = c.fmKg * part;
      const g = (out.byGroup[x.groupId] ??= { eur: 0, closedEur: 0, pricedFmKg: 0, unpricedFmKg: 0 });
      g.eur += e;
      if (priced) g.pricedFmKg += kg; else g.unpricedFmKg += kg;
      if (x.closed) g.closedEur += e;
      const fd = (out.byFeed[c.feedId] ??= { eur: 0, fmKg: 0 });
      fd.eur += e;
      fd.fmKg += kg;
      out.totalEur += e;
      const day = dayOf(date);
      day.totalEur += e;
      day.byGroup[x.groupId] = (day.byGroup[x.groupId] ?? 0) + e;
      const sp = (day.split[x.groupId] ??= { mixEur: 0, supplementEur: 0, mixDmKg: 0, supplementDmKg: 0, mixDmByFeed: {}, homeGrownEur: 0 });
      if (feeds[c.feedId]?.homeGrown) sp.homeGrownEur += e;
      if (c.kind === 'supplement') { sp.supplementEur += e; sp.supplementDmKg += dm * part; } else { sp.mixEur += e; sp.mixDmKg += dm * part; sp.mixDmByFeed[c.feedId] = (sp.mixDmByFeed[c.feedId] ?? 0) + dm * part; }
      if (c.kind === 'supplement') out.supplementEur += e; else out.feedingEur += e;
      if (!priced) out.unpriced[c.feedId] = (out.unpriced[c.feedId] ?? 0) + kg;
      else if (estimated) out.estimated[c.feedId] = (out.estimated[c.feedId] ?? 0) + kg;
      if (priced?.priceProvisional && e > 0) out.provisional = true;
    }
  }
  return out;
}

/**
 * Futterkosten einer einzelnen Fütterung (ganz, alle Gruppen).
 * @param {import('./events.js').OmrEvent[]} events @param {string} feedingId
 * @param {{feeds:Record<string, any>, storages:Record<string, any>, asOf:string, stock?:ReturnType<typeof computeStock>}} options stock wie bei `feedCosts`
 * @returns {FeedingCost|null} null, wenn die Fütterung nichts abgebucht hat oder nicht (mehr) gilt
 */
export function feedingCost(events, feedingId, { feeds, storages, asOf, stock }) {
  const f = effectiveFeedings(events).find((x) => x.event.id === feedingId);
  if (!f) return null;
  const d = localDate(Date.parse(f.occurredAt));
  return feedCosts(events, { from: d, to: d, feeds, storages, asOf, stock }).byFeeding[feedingId] ?? null;
}
