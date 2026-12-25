// Wetterdaten abrufen: bei der eigenen Ecowitt-Station mit Wiederholung, wenn der Dienst nicht antwortet oder
// ausgelastet ist, und mit genauer Fehlermeldung. Fehlermeldungen enthalten nie die Adresse (darin stehen Schlüssel).

import { ecowittBusy, ecowittCycle, ecowittRecentUrl, mergeEcowitt, parseEcowitt, parseWeather, weatherRequestUrl } from '../core/index.js';

const RETRY_WAITS_MS = [5000, 15000];
const PROBE_URL = 'https://api.ecowitt.net/api/v3/device/history';

const sleep = (/** @type {number} */ ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const RECENT_WAIT_MS = 1500;

/**
 * Werte für einen Zeitraum. Bei der eigenen Station folgen für längere Zeiträume die letzten Stunden in 5-Minuten-Werten;
 * scheitert diese zweite Abfrage, gelten die gröberen Werte.
 * @param {import('../core/weather.js').WeatherSettings} s @param {string} from @param {string} to
 * @param {{fetchFn?:typeof fetch, wait?:(ms:number)=>Promise<any>, online?:()=>boolean}} [env]
 */
export async function fetchWeatherRange(s, from, to, env = {}) {
  const url = weatherRequestUrl(s, from, to);
  if (s.provider !== 'ecowitt') return parseWeather(s.provider, await fetchWeather(s.provider, url, env));
  const main = await fetchWeather(s.provider, url, env);
  const direct = parseEcowitt(main, s); // meldet Fehler von Ecowitt, bevor weiter gefragt wird
  const recentUrl = ecowittRecentUrl(s, from, to);
  if (!recentUrl) return direct;
  let recent = null;
  try {
    await (env.wait ?? sleep)(RECENT_WAIT_MS);
    const res = await (env.fetchFn ?? fetch)(recentUrl);
    const json = res.ok ? await res.json() : null;
    if (json?.code === 0) recent = json;
  } catch { /* dann nur die gröberen Werte */ }
  return parseEcowitt(mergeEcowitt(main, recent, ecowittCycle(from, to).ms), s);
}

/**
 * Werte für ganze Tage in der Vergangenheit. Bei der eigenen Station in 30-Minuten-Werten, auf das Ende ihres Abschnitts verschoben (siehe mergeEcowitt).
 * @param {import('../core/weather.js').WeatherSettings} s @param {string} from @param {string} to Beginn und Ende in vollen Tagen, höchstens 6 @param {Parameters<typeof fetchWeather>[2]} [env]
 */
export async function fetchWeatherDays(s, from, to, env = {}) {
  const json = await fetchWeather(s.provider, weatherRequestUrl(s, from, to), env);
  if (s.provider !== 'ecowitt') return parseWeather(s.provider, json);
  if (json?.code !== 0) return parseEcowitt(json, s); // wirft mit der Meldung von Ecowitt
  return parseEcowitt(mergeEcowitt(json, null, ecowittCycle(from, to).ms), s);
}

/**
 * Eine Abfrage mit Wiederholung; liefert die Antwort des Dienstes.
 * @param {string|undefined} provider @param {string} url
 * @param {{fetchFn?:typeof fetch, wait?:(ms:number)=>Promise<any>, online?:()=>boolean}} [env]
 * @returns {Promise<any>}
 */
export async function fetchWeather(provider, url, env = {}) {
  const { fetchFn = (/** @type {any[]} */ ...a) => fetch(.../** @type {[any]} */ (a)), wait = sleep, online = () => navigator.onLine !== false } = env;
  const waits = provider === 'ecowitt' ? RETRY_WAITS_MS : [];
  for (let i = 0; ; i++) {
    const last = i >= waits.length;
    try {
      const res = await fetchFn(url);
      if (!res.ok) throw new Error(`Der Dienst antwortet mit Fehler ${res.status}.`);
      const json = await res.json();
      if (last || provider !== 'ecowitt' || !ecowittBusy(json)) return json;
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
      if (!online()) throw new Error('Keine Internetverbindung.');
      if (last) throw new Error(await connectionProblem(provider, fetchFn));
    }
    await wait(waits[i]);
  }
}

/** Erreichbar, aber Antwort gesperrt, oder gar nicht erreichbar? Die Probe geht ohne Schlüssel raus. @param {string|undefined} provider @param {any} fetchFn */
async function connectionProblem(provider, fetchFn) {
  if (provider !== 'ecowitt') return 'Keine Verbindung zum Wetterdienst (offline oder blockiert).';
  try {
    await fetchFn(PROBE_URL, { mode: 'no-cors', cache: 'no-store' });
    return 'Ecowitt ist erreichbar, gibt die Antwort aber nicht an die App frei (3 Versuche). Bitte in einigen Minuten noch einmal testen.';
  } catch {
    return 'Ecowitt ist von diesem Gerät aus nicht erreichbar (3 Versuche). Bitte Internet, Werbeblocker und VPN prüfen.';
  }
}
