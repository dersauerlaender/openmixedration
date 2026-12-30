// Wetter-Hinweise: Einstellungen dieses Geräts, Abruf beim offenen Dienst, Zwischenspeicher in localStorage.
// Abgerufen wird nur, wenn der Nutzer es eingeschaltet hat; übertragen werden nur Koordinaten und Zeitraum, bei der
// eigenen Ecowitt-Station deren Schlüssel und MAC-Adresse. Die Schlüssel bleiben auf diesem Gerät (localStorage), sie
// gehören nicht in Sicherung, Abgleich oder Fehlermeldungen. Abgeschlossene Tage werden als Ereignis gespeichert (nur Messgrößen, ohne Standort).

import { tr } from './i18n.js';
import { dailyWeather, makeEvent, missingWeatherDays, weatherBlocks, weatherDayAt, weatherDays, EVENT_TYPES, weatherCheck, weatherWindow, weatherHints, weatherExposure, validateWeatherSettings, normalizeMac, DEFAULT_WEATHER_THRESHOLDS } from '../core/index.js';
import { fetchWeatherDays, fetchWeatherRange } from './weather-fetch.js';
import { uuidv7 } from './ids.js';
import * as store from './store.js';
import { localKey } from './settings.js';
import { state, now, currentStock, derived, render, goBack, reloadEvents, update } from './runtime.js';

const SETTINGS_KEY = localKey('weather');
const DATA_KEY = localKey('weather-data');
const TRIED_KEY = localKey('weather-days-tried');
const MAX_AGE_MS = 60 * 60 * 1000;
const STATION_MAX_AGE_MS = 15 * 60 * 1000;


/** @returns {import('../core/weather.js').WeatherSettings} */
export function weatherSettings() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') ?? {}; } catch { return {}; }
}

/** @returns {{fetchedAt:string, key:string, from:string, series:import('../core/weather.js').WeatherHour[], error?:string}|null} */
function cached() {
  try { return JSON.parse(localStorage.getItem(DATA_KEY) ?? 'null'); } catch { return null; }
}

const settingsKey = (/** @type {any} */ s) => (s.provider === 'ecowitt' ? `ecowitt|${s.mac}` : `${s.provider}|${s.latitude}|${s.longitude}`);

let loading = false;

/** Wetterdaten bei Bedarf im Hintergrund holen (höchstens stündlich, eigene Station alle 15 Minuten) und danach neu zeichnen */
function refresh() {
  const s = weatherSettings();
  if (!s.enabled || validateWeatherSettings(s).length || loading) return;
  const win = weatherWindow(state.events, now());
  if (!win) return;
  const c = cached();
  const fresh = c && c.key === settingsKey(s) && c.from <= win.since && Date.now() - Date.parse(c.fetchedAt) < (s.provider === 'ecowitt' ? STATION_MAX_AGE_MS : MAX_AGE_MS);
  if (fresh || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  loading = true;
  fetchWeatherRange(s, win.since, win.until)
    .then((series) => {
      localStorage.setItem(DATA_KEY, JSON.stringify({ fetchedAt: now(), key: settingsKey(s), from: win.since, series }));
    })
    .catch((err) => {
      try { localStorage.setItem(DATA_KEY, JSON.stringify({ ...(c ?? { series: [], from: win.since, key: settingsKey(s) }), fetchedAt: now(), error: err instanceof Error ? err.message : String(err) })); } catch { /* egal */ }
    })
    .finally(() => { loading = false; collectDays(); if (!state.view && state.tab === 'feed' && !state.active) render(); });
}

const DAYS_RETRY_MS = 60 * 60 * 1000;
const DAYS_PAUSE_MS = 1500;
const DAYS_BLOCKS = 10; // je Durchgang, den Rest beim nächsten

let collecting = false;
let nextCollect = 0;
/** Letzter Fehler beim Holen der Tageswerte, für die Einstellungen */
let daysError = '';

/** Tage, die der Dienst nicht vollständig hat; gilt nur für diese Quelle @param {any} s @returns {string[]} */
function triedDays(s) {
  try { const t = JSON.parse(localStorage.getItem(TRIED_KEY) ?? 'null'); return t?.key === settingsKey(s) ? t.dates : []; } catch { return []; }
}

/** Fehlende Tageswerte im Hintergrund holen und als Ereignisse speichern, neueste zuerst; nicht während einer Fütterung, höchstens stündlich */
async function collectDays() {
  const s = weatherSettings();
  if (!s.enabled || validateWeatherSettings(s).length || loading || collecting || state.active || Date.now() < nextCollect) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const source = /** @type {string} */ (s.provider);
  const blocks = weatherBlocks(missingWeatherDays(state.events, { source, now: now(), tried: triedDays(s) }), source);
  nextCollect = Date.now() + DAYS_RETRY_MS;
  if (!blocks.length) return;
  collecting = true;
  let saved = false;
  try {
    for (const [i, b] of blocks.slice(0, DAYS_BLOCKS).entries()) {
      if (i) await new Promise((resolve) => { setTimeout(resolve, DAYS_PAUSE_MS); });
      const days = dailyWeather(await fetchWeatherDays(s, b.from, b.to), b.dates, source);
      // Dienst inzwischen gewechselt oder ausgeschaltet: verwerfen
      if (!weatherSettings().enabled || settingsKey(weatherSettings()) !== settingsKey(s)) return;
      const at = now();
      if (days.length) {
        await store.addEvents(days.map((d) => makeEvent({ id: uuidv7(), type: EVENT_TYPES.weatherDayRecorded, deviceId: state.deviceId, occurredAt: weatherDayAt(d.date), recordedAt: at, payload: d })));
        saved = true;
      }
      // Unvollständige Tage nicht immer wieder fragen; die letzten zwei könnten noch nachkommen
      const open = b.dates.filter((d) => !days.some((x) => x.date === d) && Date.parse(at) - Date.parse(weatherDayAt(d)) > 2 * 24 * 3600e3);
      if (open.length) localStorage.setItem(TRIED_KEY, JSON.stringify({ key: settingsKey(s), dates: [...triedDays(s), ...open] }));
    }
    daysError = '';
    if (blocks.length > DAYS_BLOCKS) { nextCollect = 0; setTimeout(collectDays, 60 * 1000); }
  } catch (err) {
    daysError = err instanceof Error ? err.message : String(err);
  } finally {
    collecting = false;
    if (saved) { await reloadEvents(); if (!state.view && !state.active) render(); }
  }
}

/** Hinweise für den Startbildschirm; stößt bei Bedarf den Abruf an */
export function currentWeatherHints() {
  const s = weatherSettings();
  if (!s.enabled) return [];
  refresh();
  collectDays();
  const c = cached();
  const win = weatherWindow(state.events, now());
  if (!c || !win || c.key !== settingsKey(s)) return [];
  return weatherHints({ series: c.series, since: win.since, until: win.until, exposed: weatherExposure(state.events, currentStock(), state.master), thresholds: DEFAULT_WEATHER_THRESHOLDS });
}

/** Stand für die Einstellungen */
export function weatherStatus() {
  const c = cached();
  const days = [...derived('weatherDays', '', () => weatherDays(state.events)).keys()];
  return { settings: weatherSettings(), fetchedAt: c?.fetchedAt, error: c?.error || daysError, days: days.length, lastDay: days.at(-1) };
}

/** Angaben zur eigenen Station aus dem Entwurf @param {any} d */
const stationFields = (d) => Object.fromEntries(Object.entries({ applicationKey: d.applicationKey?.trim(), apiKey: d.apiKey?.trim(), mac: normalizeMac(d.mac) ?? d.mac?.trim() }).filter(([, x]) => x));
const windHeight = (/** @type {any} */ d) => (Number.isFinite(d.windHeightM) ? { windHeightM: d.windHeightM } : {});

/** Entwurf der Einstellungsseite speichern */
export function saveWeatherSettings() {
  const v = /** @type {any} */ (state.view);
  const d = v.draft;
  const s = { enabled: !!d.enabled, provider: d.provider ?? 'open-meteo', ...(Number.isFinite(d.latitude) ? { latitude: d.latitude } : {}), ...(Number.isFinite(d.longitude) ? { longitude: d.longitude } : {}), ...stationFields(d), ...windHeight(d) };
  v.problems = validateWeatherSettings(s);
  if (v.problems.length) return;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  localStorage.removeItem(DATA_KEY);
  nextCollect = 0;
  state.message = s.enabled ? tr('Wetter eingeschaltet.') : tr('Wetter ausgeschaltet.');
  goBack();
}

/** Standort des Geräts übernehmen (fragt den Browser um Erlaubnis) */
export function locateForWeather() {
  if (!navigator.geolocation) return update(() => { state.message = tr('Dieses Gerät kann den Standort nicht bestimmen.'); });
  navigator.geolocation.getCurrentPosition(
    (pos) => update(() => {
      const d = /** @type {any} */ (state.view)?.draft;
      if (!d) return;
      d.latitude = Math.round(pos.coords.latitude * 1000) / 1000;
      d.longitude = Math.round(pos.coords.longitude * 1000) / 1000;
    }),
    () => update(() => { state.message = tr('Standort nicht verfügbar. Bitte Breite und Länge eintragen.'); }),
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600000 },
  );
}

/** Testknopf: mit den eingegebenen (noch nicht gespeicherten) Angaben die letzten 24 h abrufen und prüfen */
export function testWeather() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'weather') return;
  const d = v.draft;
  const s = { enabled: true, provider: d.provider ?? 'open-meteo', latitude: d.latitude, longitude: d.longitude, ...stationFields(d), ...windHeight(d) };
  const problems = validateWeatherSettings(s);
  if (problems.length) return update(() => { v.draft.test = { error: problems.join(' ') }; });
  const to = now();
  update(() => { v.draft.test = { loading: true }; });
  fetchWeatherRange(s, new Date(Date.parse(to) - 26 * 3600e3).toISOString(), to)
    .then((series) => {
      const check = weatherCheck(series, now());
      update(() => { v.draft.test = { check, station: s.provider === 'ecowitt' }; });
    })
    .catch((err) => update(() => { v.draft.test = { error: err instanceof Error ? err.message : String(err) }; }));
}
