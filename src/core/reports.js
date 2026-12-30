// Auswertungen über einen Zeitraum: verfütterte Mengen in FM und TM, vorgelegte TM je Tier und Tag,
// Mischgenauigkeit und Verluste. Alles aus Ereignissen; die Fütterungen tragen ihren TS-Gehalt selbst.

import { feedingMixIndex } from './mixindex.js';
import { feedingConsumption, computeStock, voidedIds, localDate } from './stock.js';
import { feedingsWithWagon } from './wagon.js';
import { withEffectiveGroups } from './bales.js';
import { feedingIntake, troughEntries } from './trough.js';
import { DEFAULT_THRESHOLDS } from './thresholds.js';
import { effectiveFeedings } from './events.js';
import { dmForFeeding } from './dm.js';
import { feedingGroupShares } from './unloading.js';
import { supplementUse, supplementSummary, berlinDayStart } from './supplements.js';
import { feedCosts } from './costs.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

const EPS = 1e-9;

/**
 * Wird die Fütterung in TM bewertet? Mit einer freien Kategorie (`basis: 'dm'`) beruht das FM-Soll nur auf einem mittleren
 * TS-Gehalt, die FM-Abweichung sagt dann nichts über die Genauigkeit.
 * @param {{basis?:string}[]|undefined} items Positionen der Fütterung
 */
export const ratedInDm = (items) => (items ?? []).some((i) => i.basis === 'dm');

/**
 * Farbstufe einer Abweichung nach Betrag: unter 1 % sehr gut, bis 3 % gut, bis 5 % noch im Rahmen,
 * bis 7 % auffällig, darüber schlecht.
 * @param {number|null|undefined} deviation Anteil, z. B. 0.012
 * @param {{excellent:number, good:number, fair:number, poor:number}} [grades] Stufen (Einstellung), Standard 1/3/5/7 %
 * @returns {'excellent'|'good'|'fair'|'poor'|'bad'|'none'}
 */
export function deviationSeverity(deviation, grades = DEFAULT_THRESHOLDS.grades) {
  if (deviation === null || deviation === undefined || !Number.isFinite(deviation)) return 'none';
  const a = Math.abs(deviation);
  if (a < grades.excellent - EPS) return 'excellent';
  if (a <= grades.good + EPS) return 'good';
  if (a <= grades.fair + EPS) return 'fair';
  if (a <= grades.poor + EPS) return 'poor';
  return 'bad';
}

/**
 * Menge je Tier und Tag einer Fütterung: Menge ÷ (Tierzahl × Stunden ÷ 24). null ohne Tiere.
 * @param {number} kg @param {{animalCount:number, hours?:number}} setup
 */
export function perAnimalDay(kg, { animalCount, hours = 24 }) {
  const animalDays = animalCount * (hours / 24);
  return animalDays > 0 ? kg / animalDays : null;
}

/**
 * Vorgelegte kg TM je Tier und Tag der Hauptgruppe einer gespeicherten Fütterung. Ein übernommener Rest zählt mit
 * zur Mischung; bei mitgefütterten Gruppen zählt nur der Anteil der Hauptgruppe (nach Entladen, sonst nach Soll).
 * null ohne Mengen, ohne Tiere oder bei einer noch offenen Vorlage nach Bedarf.
 * @param {any} p Inhalt von feeding.completed
 */
export function mainGroupDmPerAnimalDay(p) {
  if (!p?.totals || p.hours === null) return null;
  const carriedDm = (p.carriedOver ?? []).reduce((/** @type {number} */ x, /** @type {any} */ c) => x + c.fmKg * (c.dmFraction ?? 0), 0);
  const shares = feedingGroupShares(p);
  const share = (shares.find((g) => g.groupId === p.groupId) ?? shares[0])?.share ?? 1;
  return perAnimalDay((p.totals.actualDmKg + carriedDm) * share, p);
}

/** Alle Tage von from bis to (YYYY-MM-DD, einschließlich) @param {string} from @param {string} to */
function daysBetween(from, to) {
  const out = [];
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
    if (out.length > 3700) break; // Schutz bei vertauschten oder unsinnigen Daten
  }
  return out;
}

const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/**
 * Auswertung eines Zeitraums.
 * @param {OmrEvent[]} events
 * @param {{from:string, to:string, groupId?:string, feeds?:Record<string, any>, grades?:{excellent:number, good:number, fair:number, poor:number}, asOf?:string, storages?:Record<string, any>, stock?:ReturnType<typeof computeStock>}} options from/to als Datum in Europe/Berlin;
 *   mit `asOf` (jetzt) zusätzlich die Futterkosten; stock: Lagerrechnung zu `asOf`, wenn sie schon da ist
 */
export function feedingReport(events, { from, to, groupId, feeds = {}, grades, asOf, storages = {}, stock: stockNow }) {
  const voided = voidedIds(events);
  const inPeriod = (e) => { const d = localDate(Date.parse(e.occurredAt)); return d >= from && d <= to; };
  // Gültige Fassung je Fütterung (Korrekturen eingerechnet, Stornos ausgeschlossen)
  // Mit Gruppenfilter zählt jede Fütterung, an der die Gruppe beteiligt war, mit ihrem Anteil
  // Später entladene oder verworfene Reste und in andere Mischungen übernommene Reste eingerechnet
  // Vorlagen nach Bedarf: Dauer bis zur nächsten Vorlage; noch offene zählen in der Menge, nicht je Tier und Tag
  const feedings = withEffectiveGroups(feedingsWithWagon(events), events).filter((f) => inPeriod(f) && (!groupId || feedingGroupShares(f.payload).some((g) => g.groupId === groupId)));
  // Rückwirkend gültige TS-Messungen
  const measurements = events.filter((e) => e.type === 'dm.measured' && !voided.has(e.id));
  let dmAdjusted = false;

  /** @type {Record<string, {name:string, fmKg:number, dmKg:number, dmShare:number, dmPerAnimalDay:number|null}>} */
  const byFeed = {};
  /** @type {Record<string, {name:string, feedingCount:number, fmKg:number, dmKg:number, animalDays:number, fmPerAnimalDay:number|null, dmPerAnimalDay:number|null}>} */
  const byGroup = {};
  /** @type {Record<string, {fmKg:number, dmKg:number, animalDays:number}>} */
  const byDay = Object.fromEntries(daysBetween(from, to).map((d) => [d, { fmKg: 0, dmKg: 0, animalDays: 0, closedDmKg: 0 }]));
  let totalAnimalDays = 0;
  /** @type {Record<string, number>} */ const closedDmByFeed = {};
  const totals = { fmKg: 0, dmKg: 0 };
  /** @type {number[]} */ const devFm = [];
  /** @type {number[]} */ const devDm = [];
  /** @type {Record<string, number[]>} */ const devByFeed = {};
  /** @type {number[]} */ const mixIndexes = [];
  const severityCounts = { excellent: 0, good: 0, fair: 0, poor: 0, bad: 0, none: 0 };
  // Futterreste im Trog: Aufnahme = Vorlage + im Trog gelassene der vorigen − Reste bei der nächsten (nur Hauptgruppe)
  const intakeOf = feedingIntake(events);
  const intake = { refusedDmKg: 0, troughInDmKg: 0, transferredDmKg: 0 };

  for (const e of feedings) {
    const p = e.payload;
    const day = localDate(Date.parse(e.occurredAt));
    // Anteile der Gruppen (Entladen bzw. aufgeteilte gemeinsame Vorlage) und Fressstunden (withEffectiveGroups);
    // mit Gruppenfilter nur der Anteil dieser Gruppe
    const shares = feedingGroupShares(p);
    // Basis: geladene Menge plus übernommener Rest. Ohne Filter zählt, was nicht verworfen oder weitergegeben wurde.
    const carried = (p.carriedOver ?? []).reduce((/** @type {number} */ s, /** @type {any} */ c) => s + c.fmKg, 0);
    const basis = (p.totals?.actualFmKg ?? 0) + carried;
    const factor = groupId
      ? /** @type {any} */ (shares.find((g) => g.groupId === groupId)).share
      : basis > EPS ? Math.max(0, basis - (e.awayFmKg ?? 0)) / basis : 1;
    let fmKg = 0;
    let dmKg = 0;
    let basisFm = 0;
    let basisDm = 0;
    /** @type {Record<string, number>} TM je Futtermittel dieser Fütterung */
    const feedingDm = {};
    // Mischsilo-Positionen auf die Futtermittel im Silo aufteilen
    /** @type {[string, number, {name?:string, dmFraction?:number}|undefined][]} */
    const parts = [];
    for (const [feedId, fm] of Object.entries(feedingConsumption(p))) {
      const mix = p.feeds?.[feedId]?.components;
      if (mix?.length) for (const c of mix) parts.push([c.feedId, fm * c.share, c]);
      else parts.push([feedId, fm, p.feeds?.[feedId]]);
    }
    for (const c of p.carriedOver ?? []) for (const k of c.components ?? []) parts.push([k.feedId, c.fmKg * k.share, k]);
    for (const [feedId, fm, snap] of parts) {
      const ts = dmForFeeding(measurements, feedId, e.occurredAt, snap?.dmFraction);
      if (ts.adjusted) dmAdjusted = true;
      const dm = fm * (ts.dmFraction ?? 0) * factor;
      const fmPart = fm * factor;
      basisFm += fm;
      basisDm += fm * (ts.dmFraction ?? 0);
      const f = (byFeed[feedId] ??= { name: snap?.name ?? feedId, fmKg: 0, dmKg: 0, dmShare: 0, dmPerAnimalDay: null });
      f.fmKg += fmPart;
      f.dmKg += dm;
      feedingDm[feedId] = (feedingDm[feedId] ?? 0) + dm;
      fmKg += fmPart;
      dmKg += dm;
    }
    totals.fmKg += fmKg;
    totals.dmKg += dmKg;
    // Tiertage der beteiligten (bzw. der gefilterten) Gruppen; Menge je Gruppe nach ihrem Anteil
    const involved = groupId ? shares.filter((g) => g.groupId === groupId) : shares;
    const animalDays = involved.reduce((s, g) => s + (g.hours === null ? 0 : g.animalCount * (g.hours / 24)), 0);
    // Anteil, für den die Dauer feststeht (nur der zählt je Tier und Tag)
    const shareSum = involved.reduce((s, g) => s + g.share, 0);
    const closed = shareSum > EPS ? involved.filter((g) => g.hours !== null).reduce((s, g) => s + g.share, 0) / shareSum : 1;
    totalAnimalDays += animalDays;
    for (const [feedId, f] of Object.entries(feedingDm)) (closedDmByFeed[feedId] = (closedDmByFeed[feedId] ?? 0) + f * closed);
    if (byDay[day]) { byDay[day].fmKg += fmKg; byDay[day].dmKg += dmKg; byDay[day].animalDays += animalDays; byDay[day].closedDmKg += dmKg * closed; }
    // Ohne Filter: Anteil dieser Gruppe an der Fütterung; mit Filter ist fmKg/dmKg schon der Anteil
    for (const sh of involved) {
      const g = (byGroup[sh.groupId] ??= /** @type {any} */ ({ name: sh.groupName, feedingCount: 0, fmKg: 0, dmKg: 0, animalDays: 0, fmPerAnimalDay: null, dmPerAnimalDay: null, closedFmKg: 0, closedDmKg: 0 }));
      g.feedingCount += 1;
      g.fmKg += basisFm * sh.share;
      g.dmKg += basisDm * sh.share;
      if (sh.hours !== null) { g.animalDays += sh.animalCount * (sh.hours / 24); g.closedFmKg += basisFm * sh.share; g.closedDmKg += basisDm * sh.share; }
      const t = intakeOf[e.event.id]?.byGroup[/** @type {string} */ (sh.groupId)];
      if (t && (t.refusedDmKg > EPS || t.troughInDmKg > EPS || t.transferInDmKg > EPS)) {
        const x = /** @type {any} */ (g);
        // Offene Vorlage: ihre Menge zählt noch nicht je Tier und Tag, also auch ihre Korrektur nicht
        x.troughAdjDmKg = (x.troughAdjDmKg ?? 0) + (sh.hours !== null ? t.troughInDmKg + t.transferInDmKg - t.refusedDmKg : 0);
        intake.refusedDmKg += t.refusedDmKg;
        intake.troughInDmKg += t.troughInDmKg;
      }
    }

    const t = p.totals ?? {};
    const mix = feedingMixIndex(p);
    if (mix) mixIndexes.push(mix.index);
    // Mit freier Kategorie zählt die Abweichung in TM, sonst in FM
    const inDm = ratedInDm(p.items);
    if (!inDm && Number.isFinite(t.deviationFm)) devFm.push(Math.abs(t.deviationFm));
    if (Number.isFinite(t.deviationDm)) devDm.push(Math.abs(t.deviationDm));
    severityCounts[deviationSeverity(inDm ? t.deviationDm : t.deviationFm, grades)] += 1;
    for (const item of p.items ?? []) {
      if (item.feedId && Number.isFinite(item.deviation)) (devByFeed[item.feedId] ??= []).push(Math.abs(item.deviation));
    }
  }
  for (const [feedId, f] of Object.entries(byFeed)) {
    f.dmShare = totals.dmKg > EPS ? f.dmKg / totals.dmKg : 0;
    f.dmPerAnimalDay = totalAnimalDays > EPS ? (closedDmByFeed[feedId] ?? 0) / totalAnimalDays : null;
  }
  for (const g of Object.values(byGroup)) {
    const x = /** @type {any} */ (g);
    g.fmPerAnimalDay = g.animalDays > EPS ? x.closedFmKg / g.animalDays : null;
    g.dmPerAnimalDay = g.animalDays > EPS ? x.closedDmKg / g.animalDays : null;
    // Gefressen statt vorgelegt, sobald Futterreste erfasst sind
    x.intakeDmPerAnimalDay = x.troughAdjDmKg !== undefined && g.animalDays > EPS ? Math.max(0, x.closedDmKg + x.troughAdjDmKg) / g.animalDays : null;
    delete x.closedFmKg; delete x.closedDmKg; delete x.troughAdjDmKg;
  }

  // Verluste: Verwurf und Inventurdifferenzen im Zeitraum (ohne Gruppenbezug)
  const losses = { discardFmKg: 0, inventoryDiffFmKg: 0, /** @type {Record<string, number>} */ byReason: {}, /** @type {Record<string, {discardFmKg:number, inventoryDiffFmKg:number}>} */ byFeed: {} };
  const lossOf = (feedId) => (losses.byFeed[feedId] ??= { discardFmKg: 0, inventoryDiffFmKg: 0 });
  for (const e of events) {
    if (e.type !== 'discard.recorded' || voided.has(e.id) || !inPeriod(e)) continue;
    losses.discardFmKg += e.payload.fmKg;
    lossOf(e.payload.feedId).discardFmKg += e.payload.fmKg;
    const reason = e.payload.reason || 'ohne Grund';
    losses.byReason[reason] = (losses.byReason[reason] ?? 0) + e.payload.fmKg;
  }
  // Verworfene Futterreste aus dem Trog; an andere Gruppen gegebene zählen dort als gefressen
  for (const f of effectiveFeedings(events)) {
    if (!inPeriod(f)) continue;
    for (const t of troughEntries(f.payload)) {
      if (t.action === 'transfer' && t.dmKg > 0) intake.transferredDmKg += t.dmKg;
      if (t.action !== 'discard' || !(t.fmKg > 0)) continue;
      losses.discardFmKg += t.fmKg;
      losses.byReason['Futterreste verworfen'] = (losses.byReason['Futterreste verworfen'] ?? 0) + t.fmKg;
    }
  }
  // Verworfener Rest im Wagen
  for (const e of events) {
    if (e.type !== 'wagon.discarded' || voided.has(e.id) || !inPeriod(e)) continue;
    losses.discardFmKg += e.payload.fmKg;
    const reason = e.payload.reason || 'Rest im Wagen';
    losses.byReason[reason] = (losses.byReason[reason] ?? 0) + e.payload.fmKg;
  }
  const end = new Date(`${to}T23:59:59.999+01:00`).toISOString();
  // Ohne Inventur im Zeitraum gibt es keine Differenz: die Lagerrechnung sparen
  const counted = events.some((e) => e.type === 'inventory.counted' && inPeriod(e));
  for (const entry of counted ? computeStock(events, { feeds, storages: {}, asOf: end }).inventoryLog : []) {
    const d = localDate(Date.parse(entry.at));
    if (d < from || d > to) continue;
    losses.inventoryDiffFmKg += entry.diffFmKg;
    lossOf(entry.feedId).inventoryDiffFmKg += entry.diffFmKg;
  }

  // Zufütterung (Station, von Hand) und geschätzte Weideaufnahme, je Tier und Tag über die Tiertage der Fütterungen
  const dayAfter = new Date(`${to}T12:00:00Z`); dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
  const periodEnd = new Date(berlinDayStart(dayAfter.toISOString().slice(0, 10))).toISOString();
  const sum = supplementSummary(supplementUse(events, { asOf: periodEnd }), { from, to, groupId });
  const perAnimal = (/** @type {number} */ kg) => (totalAnimalDays > EPS ? kg / totalAnimalDays : null);
  const extras = {
    feeds: sum.feeds.map((f) => ({ ...f, name: feeds[f.feedId]?.name ?? f.feedId, dmPerAnimalDay: perAnimal(f.dmKg) })),
    supplementDmKg: sum.supplementDmKg, supplementDmPerAnimalDay: perAnimal(sum.supplementDmKg),
    pastureDmKg: sum.pastureDmKg, pastureDmPerAnimalDay: sum.pastureAnimalDays > EPS ? sum.pastureDmKg / sum.pastureAnimalDays : null,
    troughDmPerAnimalDay: perAnimal(totals.dmKg),
    totalDmPerAnimalDay: perAnimal(totals.dmKg + sum.supplementDmKg + sum.pastureDmKg),
  };

  // Futterkosten (nur mit Stichtag „jetzt“, damit spätere Preisänderungen gelten); je Tier und Tag über die Tiertage
  const costs = asOf ? (() => {
    const c = feedCosts(events, { from, to, groupId, feeds, storages, asOf, stock: stockNow });
    const closed = Object.values(c.byGroup).reduce((x, g) => x + g.closedEur, 0);
    return {
      ...c,
      perAnimalDayEur: totalAnimalDays > EPS ? closed / totalAnimalDays : null,
      byGroup: Object.fromEntries(Object.entries(c.byGroup).map(([gid, g]) => [gid, { ...g, name: byGroup[gid]?.name ?? gid,
        perAnimalDayEur: (byGroup[gid]?.animalDays ?? 0) > EPS ? g.closedEur / byGroup[gid].animalDays : null }])),
    };
  })() : undefined;

  return {
    from, to, groupId,
    ...(costs ? { costs } : {}),
    feedingCount: feedings.length,
    extras,
    dmAdjusted,
    totals,
    byFeed,
    byGroup,
    intake,
    days: Object.entries(byDay).map(([date, { closedDmKg, ...v }]) => ({ date, ...v, dmPerAnimalDay: v.animalDays > EPS ? closedDmKg / v.animalDays : null })),
    animalDays: totalAnimalDays,
    accuracy: {
      meanMixIndex: mean(mixIndexes),
      meanAbsDeviationFm: mean(devFm),
      meanAbsDeviationDm: mean(devDm),
      maxAbsDeviationFm: devFm.length ? Math.max(...devFm) : null,
      byFeed: Object.fromEntries(Object.entries(devByFeed).map(([feedId, xs]) => [feedId, { meanAbsDeviation: /** @type {number} */ (mean(xs)), count: xs.length }])),
      severityCounts,
    },
    losses,
  };
}

/**
 * Zeitraum zur Schnellwahl.
 * @param {'7d'|'14d'|'30d'|'month'|'lastMonth'|'year'} key
 * @param {string} today YYYY-MM-DD
 * @returns {{from:string, to:string}}
 */
export function periodPreset(key, today) {
  const d = new Date(`${today}T12:00:00Z`);
  const iso = (x) => x.toISOString().slice(0, 10);
  const shift = (days) => { const x = new Date(d); x.setUTCDate(x.getUTCDate() + days); return iso(x); };
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  if (key === '7d') return { from: shift(-6), to: today };
  if (key === '14d') return { from: shift(-13), to: today };
  if (key === '30d') return { from: shift(-29), to: today };
  if (key === 'month') return { from: iso(new Date(Date.UTC(y, m, 1, 12))), to: today };
  if (key === 'lastMonth') return { from: iso(new Date(Date.UTC(y, m - 1, 1, 12))), to: iso(new Date(Date.UTC(y, m, 0, 12))) };
  if (key === 'year') return { from: `${y}-01-01`, to: today };
  throw new Error(`Unbekannter Zeitraum: ${key}`);
}
