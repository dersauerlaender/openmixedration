// Wetter für wetteroffene Silos: Stundenwerte offener Dienste (Open-Meteo, Bright Sky/DWD) einlesen, Summen seit der
// letzten Fütterung bilden und daraus Hinweise ableiten („6 mm Niederschlag seit der letzten Fütterung – TS prüfen“).
// Nur Erinnerung, keine automatische Änderung des TS-Gehalts. Abrufen übernimmt die Oberfläche.

import { dmHistory, weatherExposedFeeds } from './dm.js';
import { effectiveFeedings } from './events.js';
import { et0Interval } from './et0.js';

/**
 * @typedef {{at:string, precipitationMm:number, et0Mm:number|null, sunshineMin:number|null, tempC?:number, humidity?:number, rainMissing?:true}} WeatherHour
 *   tempC in °C, humidity in %; rainMissing: kein Regenwert, precipitationMm steht dann auf 0
 */

/** Schwellen für Hinweise: Regen in mm, Verdunstung (ET0) in mm, ersatzweise Sonnenscheindauer in Stunden */
export const DEFAULT_WEATHER_THRESHOLDS = Object.freeze({ rainMm: 2, et0Mm: 3, sunshineH: 6 });

const num = (/** @type {any} */ x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/** Temperatur und Feuchte nur, wenn vorhanden; dazu der Vermerk, dass der Regenwert fehlt @param {any} temp @param {any} humidity @param {any} rain */
const climate = (temp, humidity, rain) => ({ ...(num(temp) === null ? {} : { tempC: temp }), ...(num(humidity) === null ? {} : { humidity }), ...(num(rain) === null ? { rainMissing: /** @type {const} */ (true) } : {}) });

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
    ...climate(h.temperature_2m?.[i], h.relative_humidity_2m?.[i], h.precipitation?.[i]),
  }));
}

/** Antwort von Bright Sky (/weather, Werte des DWD; sunshine in min, keine Verdunstung) @param {any} json @returns {WeatherHour[]} */
export function parseBrightSky(json) {
  return (json?.weather ?? []).map((/** @type {any} */ w) => ({
    at: new Date(w.timestamp).toISOString(),
    precipitationMm: num(w.precipitation) ?? 0,
    et0Mm: null,
    sunshineMin: num(w.sunshine),
    ...climate(w.temperature, w.relative_humidity, w.precipitation),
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
 * Hinweise je Futtermittel in einem wetteroffenen Lager seit der letzten Fütterung. Mit Verdunstung (ET0) zählt der
 * Saldo Regen − ET0: Überschuss ab der Regenschwelle, Defizit ab der ET0-Schwelle. Ohne ET0 zählt der Regen, sonst die
 * Sonnenscheindauer. Nicht, wenn danach schon gemessen oder geschätzt wurde.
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
    const balance = w.precipitationMm - (w.et0Mm ?? 0);
    if (balance >= thresholds.rainMm) hints.push({ kind: 'rain', ...base });
    else if (w.et0Mm !== null ? -balance >= thresholds.et0Mm : (w.sunshineH ?? 0) >= thresholds.sunshineH) hints.push({ kind: 'dry', ...base });
  }
  return hints;
}

/**
 * Regen der eigenen Ecowitt-Station (device/history). Grundlage ist der laufende Jahreszähler: Jeder Messpunkt trägt den
 * Zuwachs seit dem vorigen. Der erste Punkt dient nur als Ausgangsstand. Fällt der Zähler (Jahreswechsel, Neustart),
 * zählt ab dort neu; springt er danach auf den alten Stand zurück, zählt nur der Zuwachs über diesen.
 * Klassischer Regenmesser zuerst; hat er nichts gezählt, gilt der Piezo-Sensor. Mit Standort kommt die Verdunstung dazu.
 * @param {any} json @param {WeatherSettings} [site] @returns {WeatherHour[]}
 */
export function parseEcowitt(json, site) {
  if (json?.code !== 0) throw new Error(`Ecowitt meldet: ${json?.msg || 'unbekannter Fehler'}${json?.code !== undefined ? ` (${json.code})` : ''}`);
  const read = (/** @type {any} */ yearly) => {
    const factor = /^in/i.test(yearly?.unit ?? '') ? 25.4 : 1;
    const points = Object.entries(yearly?.list ?? {})
      .map(([t, v]) => ({ t: Number(t), mm: v === '' || v === null ? NaN : Number(v) * factor }))
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.mm))
      .sort((a, b) => a.t - b.t);
    let high = points[0]?.mm ?? 0;
    return points.slice(1).map((p, i) => {
      const prev = points[i].mm;
      const gain = p.mm >= high ? p.mm - high : Math.max(0, p.mm - prev);
      high = Math.max(high, p.mm);
      return { at: new Date(p.t * 1000).toISOString(), precipitationMm: gain, et0Mm: null, sunshineMin: null };
    });
  };
  const gauge = read(json.data?.rainfall?.yearly);
  const piezo = read(json.data?.rainfall_piezo?.yearly);
  const total = (/** @type {WeatherHour[]} */ s) => s.reduce((m, h) => m + h.precipitationMm, 0);
  return withStationClimate(!gauge.length || (total(gauge) === 0 && total(piezo) > 0) ? piezo : gauge, json.data, site);
}

const MAX_ET0_INTERVAL_MS = 4 * 3600e3;

/** Temperatur und Feuchte je Messpunkt, dazu mit Standort die Verdunstung aus Temperatur, Feuchte, Strahlung, Wind und Luftdruck; fehlt etwas, bleibt sie leer. @param {WeatherHour[]} series @param {any} data @param {WeatherSettings} [site] */
function withStationClimate(series, data, site) {
  const latitude = num(site?.latitude), longitude = num(site?.longitude);
  const lists = [data?.outdoor?.temperature, data?.outdoor?.humidity, data?.solar_and_uvi?.solar, data?.wind?.wind_speed, data?.pressure?.absolute].map((x) => x?.list ?? {});
  /** @type {number|undefined} */ let clearness;
  return series.map((point, i) => {
    const toMs = Date.parse(point.at);
    const values = lists.map((l) => { const v = l[String(toMs / 1000)]; return v === undefined || v === null || v === '' ? NaN : Number(v); });
    const h = { ...point, ...climate(values[0], values[1], 0) };
    if (latitude === null || longitude === null || !values.every(Number.isFinite) || values[4] <= 0) return h;
    const gap = i ? toMs - Date.parse(series[i - 1].at) : series[1] ? Date.parse(series[1].at) - toMs : 0;
    const [tempC, humidity, solarWm2, windMs, pressureHpa] = values;
    const r = et0Interval({ fromMs: toMs - Math.min(gap, MAX_ET0_INTERVAL_MS), toMs, tempC, humidity, solarWm2, windMs, pressureHpa }, { latitude, longitude, ...(site?.windHeightM ? { windHeightM: site.windHeightM } : {}) }, clearness);
    clearness = r.clearness;
    return { ...h, et0Mm: r.et0Mm };
  });
}

/** Ecowitt ausgelastet (-1) oder zu viele Abrufe (45001): später noch einmal versuchen @param {any} json */
export const ecowittBusy = (json) => json?.code === -1 || json?.code === 45001;

/** Offene Dienste ohne Schlüssel (Open-Meteo, Bright Sky/DWD) und die eigene Station über die Ecowitt-Cloud */
export const WEATHER_PROVIDERS = /** @type {const} */ (['open-meteo', 'bright-sky', 'ecowitt']);

/** @typedef {{enabled?:boolean, provider?:string, latitude?:number, longitude?:number, applicationKey?:string, apiKey?:string, mac?:string, windHeightM?:number}} WeatherSettings */

/** MAC-Adresse vereinheitlichen (AA:BB:CC:DD:EE:FF); undefined, wenn sie nicht stimmt @param {string|undefined} text */
export function normalizeMac(text) {
  const hex = (text ?? '').replace(/[\s:.-]/g, '').toUpperCase();
  return /^[0-9A-F]{12}$/.test(hex) ? /** @type {string[]} */ (hex.match(/../g)).join(':') : undefined;
}

/** @param {WeatherSettings} s @returns {string[]} */
export function validateWeatherSettings(s) {
  if (!s.enabled) return [];
  const problems = [];
  if (!WEATHER_PROVIDERS.includes(/** @type {any} */ (s.provider))) problems.push('Bitte einen Wetterdienst wählen.');
  if (s.provider === 'ecowitt') {
    if (!s.applicationKey?.trim() || !s.apiKey?.trim()) problems.push('Bitte Application Key und API Key eintragen.');
    if (!normalizeMac(s.mac)) problems.push('Bitte die MAC-Adresse der Station eintragen, z. B. AA:BB:CC:DD:EE:FF.');
    if (s.windHeightM !== undefined && !(s.windHeightM >= 1 && s.windHeightM <= 30)) problems.push('Die Höhe des Windmessers liegt zwischen 1 und 30 m.');
    return problems;
  }
  const lat = s.latitude, lon = s.longitude;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) problems.push('Bitte den Standort als Breite und Länge angeben.');
  else if (Math.abs(lat) > 90 || Math.abs(lon) > 180) problems.push('Breite liegt zwischen −90 und 90, Länge zwischen −180 und 180.');
  return problems;
}

const ECOWITT_LEAD_MS = 3 * 3600e3; // Vorlauf für den Ausgangsstand des Zählers
const ECOWITT_TAIL_MS = 2 * 3600e3; // Nachlauf, falls Ecowitt die Zeiten versetzt liest; künftige Werte gibt es nicht

/** Ortszeit für Ecowitt: „2026-12-24 08:40:00“ @param {number} ms */
const berlinTime = (ms) => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Europe/Berlin' }).format(new Date(ms));

const ECOWITT_RECENT_MS = 3 * 3600e3;

/** Auflösung nach Länge des Zeitraums @param {string} from @param {string} to @returns {{type:'5min'|'30min'|'4hour', ms:number}} */
export function ecowittCycle(from, to) {
  const days = (Date.parse(to) + ECOWITT_TAIL_MS - Date.parse(from) + ECOWITT_LEAD_MS) / (24 * 3600e3);
  return days <= 1 ? { type: '5min', ms: 5 * 60e3 } : days <= 7 ? { type: '30min', ms: 30 * 60e3 } : { type: '4hour', ms: 4 * 3600e3 };
}

/** Zweite Abfrage: die letzten Stunden in 5-Minuten-Werten, wenn die erste gröber ist @param {WeatherSettings} s @param {string} from @param {string} to */
export function ecowittRecentUrl(s, from, to) {
  if (ecowittCycle(from, to).type === '5min') return null;
  return ecowittUrl(s, Date.parse(to) - ECOWITT_RECENT_MS, to, '5min');
}

/**
 * Grobe und feine Werte zu einer Antwort verbinden. Ecowitt beschriftet grobe Abschnitte mit ihrer Anfangszeit, der
 * Zählerstand gilt aber für das Ende (mit Stationsdaten vom 24.12.2026 geprüft); die Zeiten werden deshalb verschoben.
 * Ab dem ersten feinen Wert gelten nur noch die feinen.
 * @param {any} coarse @param {any} fine Antwort oder null @param {number} cycleMs
 */
export function mergeEcowitt(coarse, fine, cycleMs) {
  const combine = (/** @type {any} */ c, /** @type {any} */ f) => {
    const fineList = f?.list ?? {};
    const firstFine = Math.min(...Object.keys(fineList).map(Number));
    const shifted = Object.entries(c?.list ?? {}).map(([t, v]) => /** @type {const} */ ([Number(t) + cycleMs / 1000, v])).filter(([t]) => t < firstFine);
    return { unit: c?.unit ?? f?.unit, list: { ...Object.fromEntries(shifted), ...fineList } };
  };
  const data = Object.fromEntries(Object.entries(coarse?.data ?? {}).map(([group, channels]) => [group,
    Object.fromEntries(Object.entries(channels ?? {}).map(([name, c]) => [name, combine(c, fine?.data?.[group]?.[name])]))]));
  return { ...coarse, data };
}

/** @param {WeatherSettings} s @param {number} start @param {string} to @param {string} cycle */
function ecowittUrl(s, start, to, cycle) {
  const end = Date.parse(to) + ECOWITT_TAIL_MS;
  const u = new URL('https://api.ecowitt.net/api/v3/device/history');
  u.search = new URLSearchParams({
    application_key: (s.applicationKey ?? '').trim(), api_key: (s.apiKey ?? '').trim(), mac: normalizeMac(s.mac) ?? '',
    start_date: berlinTime(start), end_date: berlinTime(end),
    call_back: 'rainfall,rainfall_piezo,outdoor,solar_and_uvi,wind,pressure', cycle_type: cycle,
    rainfall_unitid: '12', temp_unitid: '1', pressure_unitid: '3', wind_speed_unitid: '6', solar_irradiance_unitid: '16', // mm, °C, hPa, m/s, W/m²
  }).toString();
  return u.toString();
}

/**
 * Abfrage-Adresse; übertragen werden nur Koordinaten und Zeitraum, bei Ecowitt Schlüssel, MAC-Adresse und Zeitraum.
 * @param {WeatherSettings} s @param {string} from @param {string} to
 */
export function weatherRequestUrl(s, from, to) {
  if (s.provider === 'ecowitt') return ecowittUrl(s, Date.parse(from) - ECOWITT_LEAD_MS, to, ecowittCycle(from, to).type);
  if (s.provider === 'bright-sky') {
    const u = new URL('https://api.brightsky.dev/weather');
    u.search = new URLSearchParams({ lat: String(s.latitude), lon: String(s.longitude), date: from, last_date: to, tz: 'Etc/UTC' }).toString();
    return u.toString();
  }
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.search = new URLSearchParams({
    latitude: String(s.latitude), longitude: String(s.longitude),
    hourly: 'precipitation,et0_fao_evapotranspiration,sunshine_duration,temperature_2m,relative_humidity_2m',
    start_date: from.slice(0, 10), end_date: to.slice(0, 10), timezone: 'UTC',
  }).toString();
  return u.toString();
}

/** Antwort je Dienst einlesen @param {string|undefined} provider @param {any} json */
export const parseWeather = (provider, json) => (provider === 'ecowitt' ? parseEcowitt(json) : provider === 'bright-sky' ? parseBrightSky(json) : parseOpenMeteo(json));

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
 * Zeitraum für die Hinweise: seit der letzten Fütterung mit dem Mischwagen bis jetzt, höchstens 14 Tage. Ballen
 * („Futter vorlegen“) zählen nicht. Ohne Fütterung keiner.
 * @param {import('./events.js').OmrEvent[]} events @param {string} now
 */
export function weatherWindow(events, now) {
  const last = effectiveFeedings(events).filter((f) => !f.payload.baleFeeding).reduce((m, f) => (f.occurredAt > m ? f.occurredAt : m), '');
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
