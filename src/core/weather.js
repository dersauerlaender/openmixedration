// Wetter für wetteroffene Silos: Stundenwerte offener Dienste (Open-Meteo, Bright Sky/DWD) einlesen, Summen seit der
// letzten Fütterung bilden und daraus Hinweise ableiten („6 mm Niederschlag seit der letzten Fütterung – TS prüfen“).
// Nur Erinnerung, keine automatische Änderung des TS-Gehalts. Abrufen übernimmt die Oberfläche.

import { dmHistory, weatherExposedFeeds } from './dm.js';
import { effectiveFeedings } from './events.js';

/** @typedef {{at:string, precipitationMm:number, et0Mm:number|null, sunshineMin:number|null}} WeatherHour */

/** Schwellen für Hinweise: Regen in mm, Verdunstung (ET0) in mm, ersatzweise Sonnenscheindauer in Stunden */
export const DEFAULT_WEATHER_THRESHOLDS = Object.freeze({ rainMm: 2, et0Mm: 3, sunshineH: 6 });

const num = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/**
 * Antwort von Open-Meteo (hourly mit precipitation, et0_fao_evapotranspiration, sunshine_duration in s; timezone=UTC).
 * @param {any} json @returns {WeatherHour[]}
 */
export function parseOpenMeteo(json) {
  const h = json?.hourly ?? {};
  return (h.time ?? []).map((/** @type {string} */ t, /** @type {number} */ i) => ({
    at: new Date(`${t}:00Z`).toISOString(),
    precipitationMm: num(h.precipitation?.[i]) ?? 0,
    et0Mm: num(h.et0_fao_evapotranspiration?.[i]),
    sunshineMin: num(h.sunshine_duration?.[i]) === null ? null : /** @type {number} */ (h.sunshine_duration[i]) / 60,
  }));
}

/** Antwort von Bright Sky (/weather, Werte des DWD; sunshine in min, keine Verdunstung) @param {any} json @returns {WeatherHour[]} */
export function parseBrightSky(json) {
  return (json?.weather ?? []).map((/** @type {any} */ w) => ({
    at: new Date(w.timestamp).toISOString(),
    precipitationMm: num(w.precipitation) ?? 0,
    et0Mm: null,
    sunshineMin: num(w.sunshine),
  }));
}

/**
 * Summen über die Stunden, die nach „von“ enden und bis „bis“ begonnen haben (Stundenwerte gelten für die Stunde
 * bis zum Zeitstempel bzw. ab ihm, je nach Dienst; für Hinweise reicht die Stunde genau).
 * @param {WeatherHour[]} series @param {string} from @param {string} to
 */
export function weatherBetween(series, from, to) {
  const inRange = series.filter((h) => h.at > from && h.at <= to);
  const et0 = inRange.filter((h) => h.et0Mm !== null);
  const sun = inRange.filter((h) => h.sunshineMin !== null);
  return {
    hours: inRange.length,
    precipitationMm: inRange.reduce((s, h) => s + h.precipitationMm, 0),
    et0Mm: et0.length ? et0.reduce((s, h) => s + /** @type {number} */ (h.et0Mm), 0) : null,
    sunshineH: sun.length ? sun.reduce((s, h) => s + /** @type {number} */ (h.sunshineMin), 0) / 60 : null,
  };
}

/**
 * Hinweise je Futtermittel in einem wetteroffenen Lager seit der letzten Fütterung: Regen über der Schwelle, sonst
 * hohe Verdunstung (ET0, ersatzweise Sonnenscheindauer). Nicht, wenn danach schon gemessen oder geschätzt wurde.
 * @param {{series:WeatherHour[], since:string, until:string, exposed:{feedId:string, storageId:string, lastDmAt?:string}[], thresholds:{rainMm:number, et0Mm:number, sunshineH:number}}} input
 */
export function weatherHints({ series, since, until, exposed, thresholds }) {
  /** @type {{kind:'rain'|'dry', feedId:string, storageId:string, precipitationMm:number, et0Mm:number|null, sunshineH:number|null, since:string}[]} */
  const hints = [];
  for (const x of exposed) {
    const from = x.lastDmAt && x.lastDmAt > since ? x.lastDmAt : since;
    if (from !== since) continue; // nach der letzten Fütterung schon gemessen oder geschätzt
    const w = weatherBetween(series, from, until);
    if (!w.hours) continue;
    const base = { feedId: x.feedId, storageId: x.storageId, precipitationMm: w.precipitationMm, et0Mm: w.et0Mm, sunshineH: w.sunshineH, since };
    if (w.precipitationMm >= thresholds.rainMm) hints.push({ kind: 'rain', ...base });
    else if (w.et0Mm !== null ? w.et0Mm >= thresholds.et0Mm : (w.sunshineH ?? 0) >= thresholds.sunshineH) hints.push({ kind: 'dry', ...base });
  }
  return hints;
}

/** Offene Dienste ohne Schlüssel: Open-Meteo (weltweit, mit Verdunstung) und Bright Sky (Messwerte des DWD) */
export const WEATHER_PROVIDERS = /** @type {const} */ (['open-meteo', 'bright-sky']);

/** @typedef {{enabled?:boolean, provider?:string, latitude?:number, longitude?:number}} WeatherSettings */

/** @param {WeatherSettings} s @returns {string[]} */
export function validateWeatherSettings(s) {
  if (!s.enabled) return [];
  const problems = [];
  if (!WEATHER_PROVIDERS.includes(/** @type {any} */ (s.provider))) problems.push('Bitte einen Wetterdienst wählen.');
  const lat = s.latitude, lon = s.longitude;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) problems.push('Bitte den Standort als Breite und Länge angeben.');
  else if (Math.abs(lat) > 90 || Math.abs(lon) > 180) problems.push('Breite liegt zwischen −90 und 90, Länge zwischen −180 und 180.');
  return problems;
}

/**
 * Abfrage-Adresse; übertragen werden nur Koordinaten und Zeitraum.
 * @param {WeatherSettings} s @param {string} from @param {string} to
 */
export function weatherRequestUrl(s, from, to) {
  if (s.provider === 'bright-sky') {
    const u = new URL('https://api.brightsky.dev/weather');
    u.search = new URLSearchParams({ lat: String(s.latitude), lon: String(s.longitude), date: from, last_date: to, tz: 'Etc/UTC' }).toString();
    return u.toString();
  }
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.search = new URLSearchParams({
    latitude: String(s.latitude), longitude: String(s.longitude),
    hourly: 'precipitation,et0_fao_evapotranspiration,sunshine_duration',
    start_date: from.slice(0, 10), end_date: to.slice(0, 10), timezone: 'UTC',
  }).toString();
  return u.toString();
}

/** Antwort je Dienst einlesen @param {string|undefined} provider @param {any} json */
export const parseWeather = (provider, json) => (provider === 'bright-sky' ? parseBrightSky(json) : parseOpenMeteo(json));

/**
 * Futtermittel in wetteroffenen Lagern mit dem Zeitpunkt der letzten TS-Angabe (Messung oder Schätzung).
 * @param {import('./events.js').OmrEvent[]} events @param {any} stock @param {any} master
 */
export function weatherExposure(events, stock, master) {
  return Object.entries(weatherExposedFeeds(stock, master)).flatMap(([feedId, storageIds]) => {
    const lastDmAt = dmHistory(events, feedId)[0]?.payload.validFrom;
    return storageIds.map((storageId) => ({ feedId, storageId, ...(lastDmAt ? { lastDmAt } : {}) }));
  });
}

const MAX_WINDOW_MS = 14 * 24 * 3600 * 1000;

/**
 * Zeitraum für die Hinweise: seit der letzten Fütterung bis jetzt, höchstens 14 Tage. Ohne Fütterung keiner.
 * @param {import('./events.js').OmrEvent[]} events @param {string} now
 */
export function weatherWindow(events, now) {
  const last = effectiveFeedings(events).reduce((m, f) => (f.occurredAt > m ? f.occurredAt : m), '');
  if (!last) return null;
  const floor = new Date(Date.parse(now) - MAX_WINDOW_MS).toISOString();
  return { since: last > floor ? last : floor, until: now };
}

/**
 * Prüfung der Verbindung: letzte vergangene Stunde, Summen der letzten 24 h und Warnungen bei fehlenden oder
 * unplausiblen Werten (für den Testknopf in den Einstellungen).
 * @param {WeatherHour[]} series @param {string} now
 */
export function weatherCheck(series, now) {
  const past = series.filter((h) => h.at <= now);
  const latest = past.reduce((/** @type {WeatherHour|null} */ m, h) => (!m || h.at > m.at ? h : m), null);
  const last24 = weatherBetween(series, new Date(Date.parse(now) - 24 * 3600e3).toISOString(), now);
  /** @type {string[]} */
  const warnings = [];
  if (!latest) warnings.push('Der Dienst liefert keine Stundenwerte für diesen Standort.');
  else {
    const ageH = (Date.parse(now) - Date.parse(latest.at)) / 3600e3;
    if (ageH > 3) warnings.push(`Die neuesten Werte sind ${Math.floor(ageH)} Stunden alt – Daten veraltet.`);
  }
  if (past.some((h) => h.precipitationMm < 0 || h.precipitationMm > 80)) warnings.push('Unplausibler Niederschlag (unter 0 oder über 80 mm in einer Stunde).');
  if (past.some((h) => (h.sunshineMin ?? 0) < 0 || (h.sunshineMin ?? 0) > 60 || (h.et0Mm ?? 0) < 0 || (h.et0Mm ?? 0) > 2)) warnings.push('Unplausible Sonnenscheindauer oder Verdunstung.');
  return { latest, last24, warnings };
}
