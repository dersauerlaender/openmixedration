// Verbindung zum Vermittlungsserver (server/relay.php). Übertragen werden nur verschlüsselte Pakete und der Zugang dieses Geräts.

const TIMEOUT_MS = 20_000;

/** Fehler mit Kennung des Servers, oder 'unreachable', wenn er nicht antwortet */
export class RelayRequestError extends Error {
  /** @param {string} kind @param {string} message */
  constructor(kind, message) { super(message); this.kind = kind; }
}

const TEXTS = {
  badInvite: 'Der Einladungscode stimmt nicht.',
  unknownFarm: 'Zu diesem Betriebscode gibt es auf dem Server keinen Betrieb.',
  notConnected: 'Der Server kennt dieses Gerät nicht mehr.',
  tooManyDevices: 'Für diesen Betrieb sind schon zu viele Geräte verbunden.',
  full: 'Der Server nimmt keine weiteren Betriebe auf.',
  farmFull: 'Der Speicherplatz auf dem Server ist voll.',
  tooMany: 'Für heute sind auf dem Server zu viele Einträge angekommen. Morgen geht es weiter.',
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
      ? 'Der Server ist nicht erreichbar. Läuft er, ist dieses Gerät im selben WLAN und darf die App auf das lokale Netz zugreifen?'
      : 'Der Server ist nicht erreichbar.');
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data && typeof data === 'object') return data;
  const kind = typeof data?.error === 'string' ? data.error : 'server';
  throw new RelayRequestError(kind, TEXTS[/** @type {keyof typeof TEXTS} */ (kind)] ?? 'Unter dieser Adresse antwortet kein passender Server oder er hat gerade ein Problem.');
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
