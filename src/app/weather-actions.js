// Wetter-Hinweise: Einstellungen dieses Geräts, Abruf beim offenen Dienst, Zwischenspeicher in localStorage.
// Abgerufen wird nur, wenn der Nutzer es eingeschaltet hat; übertragen werden nur Koordinaten und Zeitraum, bei der
// eigenen Ecowitt-Station deren Schlüssel und MAC-Adresse. Die Schlüssel bleiben auf diesem Gerät (localStorage), sie
// gehören nicht in Sicherung, Abgleich oder Fehlermeldungen.

import { weatherCheck, weatherWindow, weatherHints, weatherExposure, validateWeatherSettings, normalizeMac, DEFAULT_WEATHER_THRESHOLDS } from '../core/index.js';
import { fetchWeatherRange } from './weather-fetch.js';
import { localKey } from './settings.js';
import { state, now, currentStock, render, goBack, update } from './runtime.js';

const SETTINGS_KEY = localKey('weather');
const DATA_KEY = localKey('weather-data');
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
    .finally(() => { loading = false; if (!state.view && state.tab === 'feed' && !state.active) render(); });
}

/** Hinweise für den Startbildschirm; stößt bei Bedarf den Abruf an */
export function currentWeatherHints() {
  const s = weatherSettings();
  if (!s.enabled) return [];
  refresh();
  const c = cached();
  const win = weatherWindow(state.events, now());
  if (!c || !win || c.key !== settingsKey(s)) return [];
  return weatherHints({ series: c.series, since: win.since, until: win.until, exposed: weatherExposure(state.events, currentStock(), state.master), thresholds: DEFAULT_WEATHER_THRESHOLDS });
}

/** Stand für die Einstellungen */
export function weatherStatus() {
  const c = cached();
  return { settings: weatherSettings(), fetchedAt: c?.fetchedAt, error: c?.error };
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
  state.message = s.enabled ? 'Wetter-Hinweise eingeschaltet.' : 'Wetter-Hinweise ausgeschaltet.';
  goBack();
}

/** Standort des Geräts übernehmen (fragt den Browser um Erlaubnis) */
export function locateForWeather() {
  if (!navigator.geolocation) return update(() => { state.message = 'Dieses Gerät kann den Standort nicht bestimmen.'; });
  navigator.geolocation.getCurrentPosition(
    (pos) => update(() => {
      const d = /** @type {any} */ (state.view)?.draft;
      if (!d) return;
      d.latitude = Math.round(pos.coords.latitude * 1000) / 1000;
      d.longitude = Math.round(pos.coords.longitude * 1000) / 1000;
    }),
    () => update(() => { state.message = 'Standort nicht verfügbar. Bitte Breite und Länge eintragen.'; }),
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
