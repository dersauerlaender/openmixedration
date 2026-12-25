// Wetter je Tag: aus den Werten eines Wetterdienstes oder der eigenen Station Tageswerte bilden und als Ereignis festhalten, damit Auswertung und
// Analyse sie später noch haben. Gespeichert werden nur Messgrößen und die Art der Quelle, nie Standort, Schlüssel oder Gerätekennung.

import { voidedIds, localDate } from './stock.js';
import { berlinDayStart } from './supplements.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {import('./weather.js').WeatherHour} WeatherHour */
/**
 * @typedef {{date:string, source:string, rainMm:number, et0Mm?:number, sunshineH?:number, tempMinC?:number, tempMeanC?:number, tempMaxC?:number,
 *   humidityMean?:number, thiMean?:number, thiMax?:number, thiHours?:number}} WeatherDay thiHours: Stunden mit THI ab HEAT_THI
 */

/** Ab diesem THI gilt Hitzestress bei Milchkühen als möglich (Zimbelman u. a. 2009) */
export const HEAT_THI = 68;

/** Temperatur-Feuchte-Index nach NRC 1971 @param {number} tempC @param {number} humidity relative Feuchte in % */
export const temperatureHumidityIndex = (tempC, humidity) => 1.8 * tempC + 32 - (0.55 - 0.0055 * humidity) * (1.8 * tempC - 26);

const HOUR = 3600e3;
const MAX_INTERVAL_MS = 4 * HOUR; // längere Abstände zwischen zwei Werten sind eine Lücke
const MIN_COVERAGE = 0.9; // Anteil des Tages, der mit Werten belegt sein muss
const SETTLE_MS = 3 * HOUR; // so lange nach Tagesende warten, bis der Dienst die letzten Stunden hat

/** Tag verschieben @param {string} date @param {number} n */
export const shiftDate = (date, n) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const round = (/** @type {number} */ x, /** @type {number} */ d) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Tageswerte (Europe/Berlin) der gefragten Tage. Ein Tag zählt nur, wenn mindestens 90 % seiner Zeit mit Regenwerten belegt sind; für jede andere
 * Größe gilt dasselbe, sonst fehlt sie. Jeder Wert steht für die Zeit seit dem vorigen Wert.
 * @param {WeatherHour[]} series @param {string[]} dates @param {string} source @returns {WeatherDay[]}
 */
export function dailyWeather(series, dates, source) {
  const sorted = [...series].sort((a, b) => (a.at < b.at ? -1 : 1));
  /** @type {Map<string, {ms:number, h:WeatherHour}[]>} */
  const byDay = new Map(dates.map((d) => [d, []]));
  sorted.forEach((h, i) => {
    const t = Date.parse(h.at);
    const gap = i ? t - Date.parse(sorted[i - 1].at) : sorted[1] ? Date.parse(sorted[1].at) - t : HOUR;
    if (gap > 0) byDay.get(localDate(t - 1))?.push({ ms: gap <= MAX_INTERVAL_MS ? gap : 0, h });
  });
  /** @type {WeatherDay[]} */
  const out = [];
  for (const [date, list] of byDay) {
    const length = berlinDayStart(shiftDate(date, 1)) - berlinDayStart(date);
    /** Werte einer Größe mit ihrer Dauer, null = der Tag ist damit nicht genug belegt @param {(h:WeatherHour) => number|null|undefined} pick */
    const values = (pick) => {
      const xs = list.map(({ ms, h }) => ({ ms, v: pick(h) })).filter((x) => typeof x.v === 'number' && Number.isFinite(x.v)).map((x) => ({ ms: x.ms, v: /** @type {number} */ (x.v) }));
      return xs.reduce((s, x) => s + x.ms, 0) >= length * MIN_COVERAGE ? xs : null;
    };
    const sum = (/** @type {{v:number}[]} */ xs) => xs.reduce((s, x) => s + x.v, 0);
    const mean = (/** @type {{ms:number, v:number}[]} */ xs) => xs.reduce((s, x) => s + x.v * x.ms, 0) / xs.reduce((s, x) => s + x.ms, 0);
    const rain = values((h) => (h.rainMissing ? null : h.precipitationMm));
    if (!rain) continue;
    const et0 = values((h) => h.et0Mm), sun = values((h) => h.sunshineMin), temp = values((h) => h.tempC), humidity = values((h) => h.humidity);
    const thi = values((h) => (typeof h.tempC === 'number' && typeof h.humidity === 'number' ? temperatureHumidityIndex(h.tempC, h.humidity) : null));
    out.push({
      date, source, rainMm: round(sum(rain), 1),
      ...(et0 ? { et0Mm: round(sum(et0), 2) } : {}),
      ...(sun ? { sunshineH: round(sum(sun) / 60, 1) } : {}),
      ...(temp ? { tempMinC: round(Math.min(...temp.map((x) => x.v)), 1), tempMeanC: round(mean(temp), 1), tempMaxC: round(Math.max(...temp.map((x) => x.v)), 1) } : {}),
      ...(humidity ? { humidityMean: round(mean(humidity), 0) } : {}),
      ...(thi ? { thiMean: round(mean(thi), 1), thiMax: round(Math.max(...thi.map((x) => x.v)), 1), thiHours: round(thi.reduce((s, x) => s + (x.v >= HEAT_THI ? x.ms : 0), 0) / HOUR, 1) } : {}),
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Zeitpunkt des Ereignisses zu einem Tag: sein letzter Augenblick @param {string} date */
export const weatherDayAt = (date) => new Date(berlinDayStart(shiftDate(date, 1)) - 1).toISOString();

/**
 * Gespeicherte Tageswerte je Datum. Haben mehrere Geräte denselben Tag erfasst, geht die eigene Station vor, sonst gilt der zuletzt erfasste.
 * @param {OmrEvent[]} events @returns {Map<string, WeatherDay>}
 */
export function weatherDays(events) {
  /** @type {Map<string, OmrEvent>} */
  const best = new Map();
  let voided;
  for (const e of events) {
    if (e.type !== 'weather.dayRecorded' || !/^\d{4}-\d{2}-\d{2}$/.test(e.payload.date) || !Number.isFinite(e.payload.rainMm)) continue;
    voided ??= voidedIds(events);
    if (voided.has(e.id)) continue;
    const have = best.get(e.payload.date);
    const rank = (/** @type {OmrEvent} */ x) => `${x.payload.source === 'ecowitt' ? 1 : 0}|${x.recordedAt}|${x.id}`;
    if (!have || rank(e) > rank(have)) best.set(e.payload.date, e);
  }
  return new Map([...best].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, e]) => [d, e.payload]));
}

/** So viele Tage zurück fragt die App je Dienst, und so viele auf einmal */
const REACH = /** @type {Record<string, {back:number, block:number}>} */ ({ 'open-meteo': { back: 89, block: 30 }, 'bright-sky': { back: 365, block: 30 }, ecowitt: { back: 365, block: 6 } });

/**
 * Tage, deren Wetter noch fehlt, neueste zuerst: ab der ersten Fütterung, TS-Messung oder Milchmenge bis zum letzten abgeschlossenen Tag, höchstens so
 * weit zurück, wie der Dienst reicht. Die eigene Station ersetzt Tage, die von einem Wetterdienst stammen.
 * @param {OmrEvent[]} events @param {{source:string, now:string, tried?:string[]}} o tried: schon vergeblich gefragte Tage
 */
export function missingWeatherDays(events, { source, now, tried = [] }) {
  const reach = REACH[source];
  let first = '';
  for (const e of events) if (['feeding.completed', 'dm.measured', 'milk.recorded'].includes(e.type) && (!first || e.occurredAt < first)) first = e.occurredAt;
  if (!reach || !first) return [];
  const last = shiftDate(localDate(Date.parse(now) - SETTLE_MS), -1);
  const floor = shiftDate(last, -reach.back + 1);
  const start = localDate(Date.parse(first));
  const from = start > floor ? start : floor;
  const have = weatherDays(events);
  const skip = new Set(tried);
  const out = [];
  for (let d = last; d >= from; d = shiftDate(d, -1)) {
    const x = have.get(d);
    if (!skip.has(d) && (!x || (source === 'ecowitt' && x.source !== 'ecowitt'))) out.push(d);
  }
  return out;
}

/**
 * Fehlende Tage zu Abfragen zusammenfassen, neueste zuerst.
 * @param {string[]} dates neueste zuerst @param {string} source @returns {{from:string, to:string, dates:string[]}[]} from/to als Zeitpunkte
 */
export function weatherBlocks(dates, source) {
  const size = REACH[source]?.block ?? 1;
  const out = [];
  for (let i = 0; i < dates.length;) {
    const limit = shiftDate(dates[i], -size + 1);
    const part = [];
    for (; i < dates.length && dates[i] >= limit; i++) part.push(dates[i]);
    out.push({ from: new Date(berlinDayStart(/** @type {string} */ (part.at(-1)))).toISOString(), to: new Date(berlinDayStart(shiftDate(part[0], 1))).toISOString(), dates: part });
  }
  return out;
}
