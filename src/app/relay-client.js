// Verbindung zum Vermittlungsserver (server/relay.php). Übertragen werden nur verschlüsselte Pakete und der Zugang dieses Geräts.

import { tr } from './i18n.js';
import { helloProof } from '../core/index.js';

const TIMEOUT_MS = 20_000;

/** Fehler mit Kennung des Servers, oder 'unreachable', wenn er nicht antwortet */
export class RelayRequestError extends Error {
  /** @param {string} kind @param {string} message */
  constructor(kind, message) { super(message); this.kind = kind; }
}

const TEXTS = {
  get badInvite() { return tr('Der Einladungscode stimmt nicht.'); },
  get unknownFarm() { return tr('Zu diesem Betriebscode gibt es auf dem Server keinen Betrieb.'); },
  get notConnected() { return tr('Der Server kennt dieses Gerät nicht mehr.'); },
  get farmRenewed() { return tr('Dieser Betriebscode gilt nicht mehr. Bitte dieses Gerät mit dem neuen verbinden.'); },
  get notCurrent() { return tr('Gerade sind neue Einträge angekommen. Bitte noch einmal versuchen.'); },
  get tooManyDevices() { return tr('Für diesen Betrieb sind schon zu viele Geräte verbunden.'); },
  get full() { return tr('Der Server nimmt keine weiteren Betriebe auf.'); },
  get farmFull() { return tr('Der Speicherplatz auf dem Server ist voll.'); },
  get tooMany() { return tr('Für heute sind auf dem Server zu viele Einträge angekommen. Morgen geht es weiter.'); },
};

/**
 * @param {string} url @param {any} body @returns {Promise<any>}
 */
export async function relayCall(url, body) {
  let res;
  try {
    // text/plain: einfache Anfrage, spart die Vorabfrage des Browsers. Keine Cookies, keine Weiterleitung an andere Server
    res = await fetch(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain' }, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new RelayRequestError('unreachable', url.startsWith('http:')
      ? tr('Der Server ist nicht erreichbar. Läuft er, ist dieses Gerät im selben WLAN und darf die App auf das lokale Netz zugreifen?')
      : tr('Der Server ist nicht erreichbar.'));
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data && typeof data === 'object') return data;
  const kind = typeof data?.error === 'string' ? data.error : 'server';
  throw new RelayRequestError(kind, TEXTS[/** @type {keyof typeof TEXTS} */ (kind)] ?? tr('Unter dieser Adresse antwortet kein passender Server oder er hat gerade ein Problem.'));
}

/**
 * Darf die App schon auf das eigene Netz zugreifen? Fragen darf der Browser nur nach einem Tipp des Nutzers.
 * Browser ohne diese Erlaubnis: 'granted', dann entscheidet der Versuch.
 * @param {string} url @returns {Promise<'granted'|'prompt'|'denied'>}
 */
export async function localNetworkPermission(url) {
  const isLoopback = (/** @type {string} */ host) => ['localhost', '127.0.0.1'].includes(host);
  // App selbst von diesem Rechner geladen (Entwicklung): keine Erlaubnis nötig
  if (!url.startsWith('http:') || isLoopback(location.hostname)) return 'granted';
  // Server auf demselben PC hat eine eigene Erlaubnis; ältere Fassungen kennen nur die gemeinsame
  for (const name of [isLoopback(new URL(url).hostname) ? 'loopback-network' : 'local-network', 'local-network-access']) {
    try { return /** @type {any} */ ((await navigator.permissions.query(/** @type {any} */ ({ name }))).state); } catch { /* Name unbekannt */ }
  }
  return 'granted';
}

const PROBE_PARALLEL = 24;

/**
 * Ist unter dieser Adresse der Server dieses Betriebs? Erst eine leere Anfrage, dann der Beweis. Den Zugang des Geräts bekommt die
 * Gegenstelle dabei nicht. @param {string} url @param {{farmId: string, deviceId: string, deviceKey: string}} access @param {number} timeout @param {AbortSignal} stop
 * @returns {Promise<'found'|'outdated'|'no'>} outdated = Server ohne diese Funktion
 */
async function probe(url, access, timeout, stop) {
  const ask = async (/** @type {any} */ body) => {
    const res = await fetch(url, { ...(body ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain' } } : {}), credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.any([stop, AbortSignal.timeout(timeout)]) });
    return res.json();
  };
  try {
    const info = await ask(null);
    if (info?.service !== 'openmixedration-relay') return 'no';
    if (!(info.api >= 2)) return 'outdated';
    const hello = { farmId: access.farmId, deviceId: access.deviceId, nonce: [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('') };
    const { proof } = await ask({ action: 'hello', ...hello });
    return proof === await helloProof(access.deviceKey, hello) ? 'found' : 'no';
  } catch { return 'no'; }
}

/**
 * Server im eigenen Netz suchen. @param {{direct: string[], range: string[]}} list @param {{farmId: string, deviceId: string, deviceKey: string}} access
 * @returns {Promise<{url?: string, outdated: boolean}>}
 */
export async function findRelay(list, access) {
  const stop = new AbortController();
  /** @type {string|undefined} */
  let url;
  let outdated = false;
  const through = async (/** @type {string[]} */ urls, /** @type {number} */ timeout) => {
    let next = 0;
    await Promise.all(Array.from({ length: PROBE_PARALLEL }, async () => {
      while (next < urls.length && !url) {
        const candidate = urls[next++];
        const r = await probe(candidate, access, timeout, stop.signal);
        if (r === 'outdated') outdated = true;
        if (r === 'found' && !url) { url = candidate; stop.abort(); }
      }
    }));
  };
  await through(list.direct, 5000);
  if (!url) await through(list.range, 1500);
  return { url, outdated };
}
