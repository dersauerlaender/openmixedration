// Wetterdaten abrufen: bei der eigenen Ecowitt-Station mit Wiederholung, wenn der Dienst nicht antwortet oder
// ausgelastet ist, und mit genauer Fehlermeldung. Fehlermeldungen enthalten nie die Adresse (darin stehen Schlüssel).

import { ecowittBusy, parseWeather } from '../core/index.js';

const RETRY_WAITS_MS = [5000, 15000];
const PROBE_URL = 'https://api.ecowitt.net/api/v3/device/history';

const sleep = (/** @type {number} */ ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/**
 * @param {string|undefined} provider @param {string} url
 * @param {{fetchFn?:typeof fetch, wait?:(ms:number)=>Promise<any>, online?:()=>boolean}} [env]
 * @returns {Promise<import('../core/weather.js').WeatherHour[]>}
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
      if (last || provider !== 'ecowitt' || !ecowittBusy(json)) return parseWeather(provider, json);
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
