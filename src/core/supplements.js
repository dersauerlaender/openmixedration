// Zufütterung und Weide: Teile der Ration außerhalb des Mischwagens.
// - Zufütterung (ration.supplements): Kraftfutter an einer Station (z. B. Melkroboter, auch mehrere Stationen)
//   oder von Hand, als mittlere Menge je Tier und Tag für eine Gruppe der Ration.
// - Weide (ration.pasture): Weidezeit, Aufwuchs in Stufen und geschätzte Aufnahme in kg TM je Tier und Tag.
// Der Verbrauch wird aus den Stammdaten im zeitlichen Verlauf geschätzt: ab dem Zeitpunkt, an dem eine Angabe
// gespeichert wurde, mit der jeweils gültigen Ration und Tierzahl. Ein eingetragener Ist-Verbrauch
// (supplement.consumed, z. B. aus der Robotersoftware) ersetzt die Schätzung dieses Futtermittels im Zeitraum.

import { amountToDmPerAnimal } from './ration.js';
import { MASTER_DATA_ENTITIES, activeRation, rationGroupIds } from './masterdata.js';
import { localDate, voidedIds } from './stock.js';

const DAY_MS = 86_400_000;
const EPS = 1e-9;

export const SUPPLEMENT_MODES = /** @type {const} */ (['station', 'manual']);
export const PASTURE_QUALITIES = /** @type {const} */ (['low', 'medium', 'high']);

/**
 * @typedef {Object} SupplementItem Zufütterung einer Gruppe
 * @property {string} id
 * @property {string} groupId Gruppe der Ration (Haupt- oder mitgefütterte Gruppe)
 * @property {string} feedId
 * @property {'station'|'manual'} mode Kraftfutterstation oder von Hand
 * @property {string} [stationName] z. B. „Melkroboter“, bei mehreren Stationen zur Unterscheidung
 * @property {string} [storageId] Lagerort, aus dem zuerst abgebucht wird
 * @property {import('./types.js').AmountSpec} amount pro Tier oder pro Gruppe und Tag, FM oder TM
 */

/**
 * @typedef {Object} PastureItem Weide einer Gruppe
 * @property {string} groupId
 * @property {number} hoursPerDay Weidezeit in Stunden je Tag
 * @property {'low'|'medium'|'high'} quality Aufwuchs: wenig, mittel, viel
 * @property {number} dmKgPerAnimal geschätzte Aufnahme in kg TM je Tier und Tag
 */

/** @param {any} ration @returns {SupplementItem[]} */
export const rationSupplements = (ration) => (Array.isArray(ration?.supplements) ? ration.supplements : []);
/** @param {any} ration @returns {PastureItem[]} */
export const rationPasture = (ration) => (Array.isArray(ration?.pasture) ? ration.pasture : []);

/**
 * kg TM je Tier und Tag einer Zufütterung.
 * @param {SupplementItem} item @param {Record<string, any>} feeds
 */
export function supplementDmPerAnimal(item, feeds) {
  const feed = feeds[item.feedId];
  if (!feed) throw new Error(`Unbekanntes Futtermittel: ${item.feedId}`);
  return amountToDmPerAnimal(item.amount, feed.dmFraction);
}

/**
 * Prüft Zufütterung und Weide einer Ration. Leere Liste = in Ordnung.
 * @param {any} ration @param {Record<string, any>} feeds @param {Record<string, any>} [storages]
 * @returns {string[]}
 */
export function validateRationExtras(ration, feeds, storages = {}) {
  const problems = [];
  const groups = new Set(rationGroupIds(ration));
  for (const s of rationSupplements(ration)) {
    if (!feeds[s.feedId]) { problems.push('Zufütterung: Bitte ein Futtermittel wählen.'); continue; }
    const name = feeds[s.feedId].name;
    if (!groups.has(s.groupId)) problems.push(`Zufütterung ${name}: Die Gruppe gehört nicht zu dieser Ration.`);
    if (!SUPPLEMENT_MODES.includes(/** @type {any} */ (s.mode))) problems.push(`Zufütterung ${name}: Bitte Station oder von Hand wählen.`);
    if (s.storageId && !storages[s.storageId]) problems.push(`Zufütterung ${name}: Der Lagerort ist unbekannt.`);
    let dm = NaN;
    try { dm = supplementDmPerAnimal(s, feeds); } catch { /* unten gemeldet */ }
    if (!(dm > 0)) problems.push(`Zufütterung ${name}: Die Menge muss größer als 0 sein.`);
  }
  const seen = new Set();
  for (const p of rationPasture(ration)) {
    if (!groups.has(p.groupId)) problems.push('Weide: Die Gruppe gehört nicht zu dieser Ration.');
    if (seen.has(p.groupId)) problems.push('Weide: Je Gruppe ist nur eine Weide-Angabe möglich.');
    seen.add(p.groupId);
    if (!(Number.isFinite(p.hoursPerDay) && p.hoursPerDay > 0 && p.hoursPerDay <= 24)) problems.push('Weide: Die Weidezeit muss über 0 und höchstens 24 Stunden sein.');
    if (!PASTURE_QUALITIES.includes(/** @type {any} */ (p.quality))) problems.push('Weide: Bitte den Aufwuchs wählen.');
    if (!(Number.isFinite(p.dmKgPerAnimal) && p.dmKgPerAnimal >= 0)) problems.push('Weide: Die geschätzte Aufnahme darf nicht negativ sein.');
  }
  return problems;
}

/**
 * Geplanter Tagesverbrauch der Zufütterung einer Ration für eine Gruppe in kg FM je Futtermittel.
 * @param {any} ration @param {Record<string, any>} feeds @param {string} groupId @param {number} animalCount
 * @returns {Record<string, number>}
 */
export function plannedSupplementUse(ration, feeds, groupId, animalCount) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const s of rationSupplements(ration)) {
    if (s.groupId !== groupId || !feeds[s.feedId]?.dmFraction) continue;
    let dm = 0;
    try { dm = supplementDmPerAnimal(s, feeds); } catch { continue; }
    out[s.feedId] = (out[s.feedId] ?? 0) + (dm * animalCount) / feeds[s.feedId].dmFraction;
  }
  return out;
}

// ---------- Zeit ----------

/** Einmal angelegt, weil das Anlegen teuer ist */
const WALL_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** Versatz von Europe/Berlin gegenüber UTC in ms zu einem Zeitpunkt @param {number} ms */
export function berlinOffset(ms) {
  const parts = Object.fromEntries(WALL_FORMAT.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return wall - Math.floor(ms / 1000) * 1000;
}

/** Schon gerechnete Tagesanfänge, weil das Formatieren teuer ist @type {Map<string, number>} */
const dayStartCache = new Map();

/** Beginn eines Tages (YYYY-MM-DD) in Europe/Berlin als ms @param {string} date */
export function berlinDayStart(date) {
  let t = dayStartCache.get(date);
  if (t === undefined) {
    const guess = Date.parse(`${date}T00:00:00Z`);
    t = guess - berlinOffset(guess);
    t = guess - berlinOffset(t);
    dayStartCache.set(date, t);
  }
  return t;
}

/** Folgetag @param {string} date */
const nextDate = (date) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

/** Anzahl Tage von from bis to einschließlich @param {string} from @param {string} to */
export const daysInclusive = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY_MS) + 1;

// ---------- Verlauf ----------

/** @param {any} a @param {any} b */
const byOccurred = (a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : 1);

/**
 * @typedef {Object} SupplementChunk Verbrauch einer Zufütterung in einem Zeitabschnitt
 * @property {string} start ISO
 * @property {string} at ISO, Ende des Abschnitts (Buchungszeitpunkt)
 * @property {string|null} groupId
 * @property {string} feedId
 * @property {string} [storageId]
 * @property {'station'|'manual'} [mode]
 * @property {string} [stationName]
 * @property {number} fmKg
 * @property {number} dmKg
 * @property {number} animalDays Tiere × Tage der Gruppe im Abschnitt (0 bei Ist-Werten)
 * @property {'estimate'|'actual'} source
 * @property {string} [readingId] Ereignis des Ist-Verbrauchs
 */

/**
 * @typedef {Object} PastureChunk
 * @property {string} start @property {string} at @property {string} groupId
 * @property {number} dmKg geschätzte Aufnahme @property {number} animalDays @property {number} hoursPerDay
 * @property {'low'|'medium'|'high'} quality
 */

/**
 * Verbrauch der Zufütterung und Weideaufnahme bis zum Stichtag, aus den Stammdaten im Verlauf und den Ist-Werten.
 * Abschnitte enden spätestens um Mitternacht (Europe/Berlin), bei einer Stammdaten-Änderung oder am Stichtag.
 * @param {any[]} events
 * @param {{asOf: string}} options
 * @returns {{supplements: SupplementChunk[], pasture: PastureChunk[]}}
 */
export function supplementUse(events, { asOf }) {
  const asOfMs = Date.parse(asOf);
  const voided = voidedIds(events);
  const master = events.filter((e) => e.type === 'masterdata.changed' && !voided.has(e.id) && e.occurredAt <= asOf).sort(byOccurred);
  /** @type {any} */
  const data = Object.fromEntries(MASTER_DATA_ENTITIES.map((x) => [x, {}]));
  let i = 0;
  const applyUntil = (/** @type {number} */ ms) => {
    while (i < master.length && Date.parse(master[i].occurredAt) <= ms) {
      const { entity, entityId, changes } = master[i].payload;
      i += 1;
      if (!data[entity]) continue;
      const obj = { ...(data[entity][entityId] ?? { id: entityId }) };
      for (const c of changes) { if (c.to === undefined) delete obj[c.field]; else obj[c.field] = structuredClone(c.to); }
      data[entity][entityId] = obj;
    }
  };
  const hasExtras = () => Object.values(data.ration).some((r) => !r.archived && (rationSupplements(r).length || rationPasture(r).length));

  /** @type {SupplementChunk[]} */ const supplements = [];
  /** @type {PastureChunk[]} */ const pasture = [];
  // Beginn: erste Stammdaten-Änderung, nach der eine Ration Zufütterung oder Weide hat
  let startMs = NaN;
  while (i < master.length) {
    applyUntil(Date.parse(master[i].occurredAt));
    if (hasExtras()) { startMs = Date.parse(master[i - 1].occurredAt); break; }
  }
  if (Number.isFinite(startMs)) {
    let a = startMs;
    let guard = 0;
    while (a < asOfMs && guard++ < 200_000) {
      applyUntil(a);
      const date = localDate(a);
      const nextChange = i < master.length ? Date.parse(master[i].occurredAt) : Infinity;
      const b = Math.min(berlinDayStart(nextDate(date)), nextChange, asOfMs);
      if (b <= a) { a = b + 1; continue; }
      const days = (b - a) / DAY_MS;
      const start = new Date(a).toISOString();
      const at = new Date(b).toISOString();
      for (const g of Object.values(data.feedGroup)) {
        if (g.archived) continue;
        const r = activeRation(data.ration, g.id, date);
        if (!r) continue;
        const animalDays = (g.animalCount ?? 0) * days;
        if (!(animalDays > 0)) continue;
        for (const s of rationSupplements(r)) {
          if (s.groupId !== g.id) continue;
          const feed = data.feed[s.feedId];
          if (!feed?.dmFraction) continue;
          let dmPer = 0;
          try { dmPer = supplementDmPerAnimal(s, data.feed); } catch { continue; }
          if (!(dmPer > 0)) continue;
          const dmKg = dmPer * animalDays;
          supplements.push({ start, at, groupId: g.id, feedId: s.feedId, storageId: s.storageId, mode: s.mode, stationName: s.stationName, fmKg: dmKg / feed.dmFraction, dmKg, animalDays, source: 'estimate' });
        }
        for (const p of rationPasture(r)) {
          if (p.groupId !== g.id || !(p.dmKgPerAnimal >= 0)) continue;
          pasture.push({ start, at, groupId: g.id, dmKg: p.dmKgPerAnimal * animalDays, animalDays, hoursPerDay: p.hoursPerDay, quality: p.quality });
        }
      }
      a = b;
    }
  }

  // Ist-Werte ersetzen die Schätzung ihres Futtermittels im Zeitraum und werden gleichmäßig auf die Tage verteilt
  applyUntil(asOfMs);
  const readings = events.filter((e) => e.type === 'supplement.consumed' && !voided.has(e.id) && e.occurredAt <= asOf).sort(byOccurred);
  let result = supplements;
  for (const e of readings) {
    const p = e.payload;
    const fromMs = berlinDayStart(p.from);
    const toMs = berlinDayStart(nextDate(p.to));
    const inside = (/** @type {SupplementChunk} */ c) => c.feedId === p.feedId && c.source === 'estimate' && Date.parse(c.start) >= fromMs && Date.parse(c.at) <= toMs;
    const replaced = result.filter(inside);
    result = result.filter((c) => !inside(c));
    // Aufteilung auf die Gruppen nach der ersetzten Schätzung
    /** @type {Map<string|null, number>} */
    const share = new Map();
    const total = replaced.reduce((s, c) => s + c.fmKg, 0);
    for (const c of replaced) share.set(c.groupId, (share.get(c.groupId) ?? 0) + c.fmKg / total);
    if (!(total > EPS)) share.set(null, 1);
    const storages = new Set(replaced.map((c) => c.storageId).filter(Boolean));
    const storageId = p.storageId ?? (storages.size === 1 ? [...storages][0] : undefined);
    const dmFraction = data.feed[p.feedId]?.dmFraction ?? 0;
    const n = daysInclusive(p.from, p.to);
    let d = p.from;
    for (let k = 0; k < n; k += 1, d = nextDate(d)) {
      const s = berlinDayStart(d);
      if (s >= asOfMs) break;
      const at = Math.min(berlinDayStart(nextDate(d)), asOfMs);
      for (const [groupId, f] of share) {
        const fmKg = (p.fmKg / n) * f;
        result.push({ start: new Date(s).toISOString(), at: new Date(at).toISOString(), groupId, feedId: p.feedId, storageId, fmKg, dmKg: fmKg * dmFraction, animalDays: 0, source: 'actual', readingId: e.id });
      }
    }
  }
  result.sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));
  return { supplements: result, pasture };
}

/**
 * Prüft einen Ist-Verbrauch vor dem Speichern. Leere Liste = in Ordnung.
 * @param {{feedId:string, from:string, to:string, fmKg:number}} reading
 * @param {{feeds: Record<string, any>, today: string, events: any[]}} context
 * @returns {string[]}
 */
export function validateSupplementReading(reading, { feeds, today, events }) {
  const problems = [];
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!feeds[reading.feedId]) problems.push('Bitte ein Futtermittel auswählen.');
  if (!date.test(reading.from ?? '') || !date.test(reading.to ?? '')) problems.push('Bitte Anfang und Ende des Zeitraums eingeben.');
  else {
    if (reading.from > reading.to) problems.push('Der Anfang muss vor dem Ende liegen.');
    if (reading.to > today) problems.push('Das Ende darf nicht in der Zukunft liegen.');
    const voided = voidedIds(events);
    const overlap = events.find((e) => e.type === 'supplement.consumed' && !voided.has(e.id) && e.payload.feedId === reading.feedId && e.payload.from <= reading.to && e.payload.to >= reading.from);
    if (overlap) problems.push(`Für diesen Zeitraum ist schon ein Verbrauch eingetragen (${overlap.payload.from} bis ${overlap.payload.to}). Bitte den alten Eintrag zuerst stornieren.`);
  }
  if (!(Number.isFinite(reading.fmKg) && reading.fmKg > 0)) problems.push('Die Menge muss größer als 0 sein.');
  return problems;
}

/**
 * Zusammenfassung für einen Zeitraum (Datum in Europe/Berlin, einschließlich), optional für eine Gruppe.
 * Je Futtermittel FM und TM, ob geschätzt oder gemessen, und die geschätzte Weideaufnahme.
 * @param {{supplements: SupplementChunk[], pasture: PastureChunk[]}} use Ergebnis von supplementUse
 * @param {{from:string, to:string, groupId?:string}} options
 */
export function supplementSummary(use, { from, to, groupId }) {
  const inPeriod = (/** @type {{start:string}} */ c) => { const d = localDate(Date.parse(c.start)); return d >= from && d <= to; };
  const mine = (/** @type {{groupId:string|null}} */ c) => !groupId || c.groupId === groupId;
  const sup = use.supplements.filter((c) => inPeriod(c) && mine(c));
  /** @type {Map<string, {feedId:string, fmKg:number, dmKg:number, estimated:boolean, measured:boolean, modes:Set<string>, stations:Set<string>}>} */
  const byFeed = new Map();
  for (const c of sup) {
    const x = byFeed.get(c.feedId) ?? { feedId: c.feedId, fmKg: 0, dmKg: 0, estimated: false, measured: false, modes: new Set(), stations: new Set() };
    x.fmKg += c.fmKg; x.dmKg += c.dmKg;
    if (c.source === 'actual') x.measured = true; else x.estimated = true;
    if (c.mode) x.modes.add(c.mode);
    if (c.stationName) x.stations.add(c.stationName);
    byFeed.set(c.feedId, x);
  }
  const past = use.pasture.filter((c) => inPeriod(c) && mine(c));
  return {
    feeds: [...byFeed.values()].map((x) => ({ feedId: x.feedId, fmKg: x.fmKg, dmKg: x.dmKg, source: x.measured && x.estimated ? 'mixed' : x.measured ? 'actual' : 'estimate', modes: [...x.modes], stations: [...x.stations] })),
    supplementDmKg: sup.reduce((s, c) => s + c.dmKg, 0),
    pastureDmKg: past.reduce((s, c) => s + c.dmKg, 0),
    pastureAnimalDays: past.reduce((s, c) => s + c.animalDays, 0),
  };
}
