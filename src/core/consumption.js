// Verbrauch ohne Futteraufnahme (Heu, Einstreu, Lockfutter): Stände, Abschnitte zwischen zwei Ständen,
// Verbrauch je Tag. Rein: Zeit und Daten werden übergeben. Die Lagerrechnung (computeStock) bucht danach ab.

import { voidedIds } from './stock.js';
import { baleBatchStats } from './bales.js';

const EPS = 1e-6;
const DAY_MS = 86_400_000;
/** Fenster für den Verbrauch je Tag (Tage) */
export const CONSUMPTION_WINDOW_DAYS = 14;

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

/**
 * @typedef {Object} LevelPoint Stand eines Futtermittels in kg FM zu einem Zeitpunkt
 * @property {string} at ISO
 * @property {string} [eventId]
 * @property {'amount'|'open'|'fraction'|'inventory'} kind
 * @property {number} fmKg Bestand insgesamt (bei Ballen: geschlossene Ballen + Anteil des offenen)
 * @property {string} [batchId] bei „neu geöffnet“: die Charge des Ballens
 * @property {number} [kgPerBale]
 * @property {number} [openFraction] Anteil des offenen Ballens (1 = voll)
 */

/**
 * @typedef {Object} ConsumptionSegment Abschnitt zwischen zwei Ständen
 * @property {string} from
 * @property {string} to
 * @property {number} totalFmKg Gesamtverbrauch: Stand vorher + Zugänge − ganz vorgelegte Ballen − Verwurf − Stand nachher
 * @property {number} fedFmKg Fütterungsanteil (Mischwagen, Futter vorlegen in kg, Zufütterung)
 * @property {number} restFmKg Rest ohne Futteraufnahme, nie negativ
 * @property {'standHigher'} [warning] Fütterungen höher als laut Stand möglich
 */

/** @param {{at:string}} a @param {{at:string}} b */
const byAt = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);

/**
 * Prüft einen Stand vor dem Speichern. Leere Liste = in Ordnung.
 * @param {any} payload @param {import('./types.js').Feed|undefined} feed
 * @returns {string[]}
 */
export function validateLevel(payload, feed) {
  /** @type {string[]} */
  const problems = [];
  if (!feed) return ['Bitte ein Futtermittel wählen.'];
  if (!feed.consumption) return ['Das Futtermittel hat keinen „Verbrauch ohne Futteraufnahme“.'];
  const forms = ['fmKg', 'opened', 'openFraction'].filter((k) => payload?.[k] !== undefined);
  if (forms.length !== 1) return ['Bitte einen Stand angeben.'];
  if (forms[0] === 'fmKg') {
    if (feed.consumption.input !== 'amount') problems.push('Dieses Futtermittel wird in Ballen geführt, nicht in kg.');
    if (!(Number.isFinite(payload.fmKg) && payload.fmKg >= 0)) problems.push('Der Stand muss 0 oder größer sein.');
  } else {
    if (feed.consumption.input !== 'bales') problems.push('Dieses Futtermittel wird in kg geführt, nicht in Ballen.');
    if (forms[0] === 'opened') {
      if (payload.opened !== true) problems.push('Bitte „Neu geöffnet“ wählen.');
      if (!payload.batchId) problems.push('Bitte die Charge des geöffneten Ballens wählen.');
      if (!(Number.isFinite(payload.kgPerBale) && payload.kgPerBale > 0)) problems.push('Bitte das Ballengewicht angeben.');
    } else if (!(Number.isFinite(payload.openFraction) && payload.openFraction >= 0 && payload.openFraction <= 1)) {
      problems.push('Der Anteil des offenen Ballens muss zwischen 0 und 1 liegen.');
    }
  }
  return problems;
}

/** Ereignisse, die auch für frühere Zeitpunkte gelten, weil sie andere nachträglich ändern */
const MODIFIERS = new Set(['feeding.corrected', 'feeding.voided', 'entry.voided']);

/**
 * Stände eines Futtermittels in kg mit Zeitpunkt, zeitlich sortiert, ohne stornierte (Regel 2). Bei Ballen: geschlossene
 * Ballen × Ballengewicht + Anteil des offenen Ballens. „Neu geöffnet“ zählt einen Ballen der Charge als geöffnet.
 * Ein Anteil ohne vorher geöffneten Ballen wird übergangen.
 * @param {OmrEvent[]} events @param {string} feedId @param {{feeds?: Record<string, any>}} [options]
 * @returns {LevelPoint[]}
 */
export function levelPoints(events, feedId, options = {}) {
  const voided = voidedIds(events);
  const levels = events.filter((e) => e.type === 'feed.levelRecorded' && !voided.has(e.id) && e.payload.feedId === feedId)
    .sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : 1));
  /** @type {LevelPoint[]} */
  const out = [];
  /** @type {{kgPerBale:number, batchId:string}|null} */
  let open = null;
  for (const e of levels) {
    const p = e.payload;
    if (p.fmKg !== undefined) { out.push({ at: e.occurredAt, eventId: e.id, kind: 'amount', fmKg: p.fmKg }); continue; }
    const stats = baleBatchStats(events.filter((x) => x.occurredAt <= e.occurredAt || MODIFIERS.has(x.type)));
    const closed = Object.values(stats).filter((s) => s.feedId === feedId).reduce((sum, s) => sum + Math.max(0, s.remainingCount) * s.kgPerBale, 0);
    if (p.opened) {
      open = { kgPerBale: p.kgPerBale, batchId: p.batchId };
      out.push({ at: e.occurredAt, eventId: e.id, kind: 'open', fmKg: closed + p.kgPerBale, batchId: p.batchId, kgPerBale: p.kgPerBale, openFraction: 1 });
    } else if (open) {
      out.push({ at: e.occurredAt, eventId: e.id, kind: 'fraction', fmKg: closed + p.openFraction * open.kgPerBale, batchId: open.batchId, kgPerBale: open.kgPerBale, openFraction: p.openFraction });
      if (p.openFraction <= 0) open = null;
    }
  }
  return out;
}

/**
 * Abschnitte zwischen zwei Ständen (Regel 4). Zugänge und Abgänge zählen im Abschnitt, in dem sie nach dem ersten und bis
 * einschließlich dem zweiten Stand liegen. Vor dem ersten Stand gibt es keinen Abschnitt.
 * @param {{at:string, fmKg:number}[]} points
 * @param {{inflows?: {at:string, fmKg:number}[], outflows?: {at:string, fmKg:number}[], feedings?: {at:string, fmKg:number}[]}} flows
 *   inflows = Einlagerungen, outflows = ganze Ballen und Verwurf, feedings = Fütterungsanteil in kg
 * @returns {ConsumptionSegment[]}
 */
export function consumptionSegments(points, { inflows = [], outflows = [], feedings = [] } = {}) {
  const sorted = [...points].sort(byAt);
  const within = (/** @type {{at:string, fmKg:number}[]} */ list, /** @type {string} */ from, /** @type {string} */ to) =>
    list.filter((x) => x.at > from && x.at <= to).reduce((s, x) => s + x.fmKg, 0);
  /** @type {ConsumptionSegment[]} */
  const out = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const a = sorted[i - 1];
    const b = sorted[i];
    const totalFmKg = a.fmKg + within(inflows, a.at, b.at) - within(outflows, a.at, b.at) - b.fmKg;
    const fedFmKg = within(feedings, a.at, b.at);
    const rest = totalFmKg - fedFmKg;
    out.push({ from: a.at, to: b.at, totalFmKg, fedFmKg, restFmKg: rest > 0 ? rest : 0, ...(rest < -EPS ? { warning: /** @type {const} */ ('standHigher') } : {}) });
  }
  return out;
}

/**
 * Verbrauch jetzt (Regeln 5 und 6): Rest je Tag aus den abgeschlossenen Abschnitten der letzten 14 Tage (mindestens der
 * letzte), sonst die Startschätzung; dazu die Fütterungen je Tag im selben Zeitraum.
 * @param {ConsumptionSegment[]} segments
 * @param {{asOf:string, perDayFmKg?:number, feedings?: {at:string, fmKg:number}[]}} input perDayFmKg = Startschätzung
 * @returns {{restPerDayFmKg:number|null, fedPerDayFmKg:number, basis:'levels'|'estimate'|'none', from:string|null, to:string|null}}
 */
export function currentUse(segments, { asOf, perDayFmKg, feedings = [] }) {
  const asOfMs = Date.parse(asOf);
  const windowStart = asOfMs - CONSUMPTION_WINDOW_DAYS * DAY_MS;
  const done = segments.filter((s) => s.to <= asOf && Date.parse(s.to) > Date.parse(s.from));
  let used = done.filter((s) => Date.parse(s.to) > windowStart);
  if (!used.length && done.length) used = [done[done.length - 1]];
  /** @type {number|null} */
  let restPerDayFmKg = null;
  /** @type {'levels'|'estimate'|'none'} */
  let basis = 'none';
  /** @type {string|null} */
  let from = null;
  /** @type {string|null} */
  let to = null;
  const days = used.reduce((s, x) => s + (Date.parse(x.to) - Date.parse(x.from)) / DAY_MS, 0);
  if (used.length && days > EPS) {
    restPerDayFmKg = used.reduce((s, x) => s + x.restFmKg, 0) / days;
    basis = 'levels';
    from = used[0].from;
    to = used[used.length - 1].to;
  } else if (perDayFmKg !== undefined && perDayFmKg > 0) {
    restPerDayFmKg = perDayFmKg;
    basis = 'estimate';
  }
  // Fütterungen je Tag im Fenster: ab dem Beginn der genutzten Abschnitte, sonst ab der ersten Fütterung im Fenster
  const inWindow = feedings.filter((f) => Date.parse(f.at) > windowStart && Date.parse(f.at) <= asOfMs);
  const startMs = used.length ? Math.max(windowStart, Date.parse(used[0].from)) : inWindow.length ? Math.min(...inWindow.map((f) => Date.parse(f.at))) : asOfMs;
  const fed = inWindow.filter((f) => Date.parse(f.at) > startMs - 1).reduce((s, f) => s + f.fmKg, 0);
  const fedPerDayFmKg = fed / Math.max(1, (asOfMs - startMs) / DAY_MS);
  return { restPerDayFmKg, fedPerDayFmKg, basis, from, to };
}

/**
 * Der zuletzt tatsächlich gemessene Rest je Tag (Regel 8, „zuletzt tatsächlich x kg/Tag“).
 * @param {ConsumptionSegment[]} segments
 * @returns {{restPerDayFmKg:number, from:string, to:string}|null}
 */
export function lastActualUse(segments) {
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const s = segments[i];
    const days = (Date.parse(s.to) - Date.parse(s.from)) / DAY_MS;
    if (days > EPS) return { restPerDayFmKg: s.restFmKg / days, from: s.from, to: s.to };
  }
  return null;
}
