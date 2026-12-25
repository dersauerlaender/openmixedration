// Abgleich über einen Vermittlungsserver: Jedes Gerät schickt neue Ereignisse als verschlüsselte Pakete und holt die Pakete
// der anderen. Der Server nummeriert die Pakete nur fortlaufend. Zusammengeführt wird wie beim Empfangen einer Datei: nichts
// wird überschrieben, nichts doppelt angelegt. Netz und Speicher werden übergeben, hier steht nur der Ablauf.

import { mergeEvents } from './backup.js';
import { validateEvent } from './events.js';
import { formatFarmCode, openPacket, parseFarmCode, sealPacket } from './relaycode.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */
/** @typedef {import('./relaycode.js').FarmKeys} FarmKeys */

/** Format der Pakete. Erhöhen, wenn ältere Apps den Inhalt nicht mehr richtig lesen können */
export const RELAY_VERSION = 1;
/** So viel Inhalt (JSON, vor dem Packen) kommt höchstens in ein Paket; ein einzelnes größeres Ereignis geht allein */
export const RELAY_PACKET_BYTES = 256_000;
/** Ab dieser Abweichung zur Serverzeit auf die Uhr hinweisen */
export const CLOCK_WARN_MS = 120_000;

/**
 * Was sich das Gerät merkt. logId = Bestand des Servers, cursor = Nummer des letzten geholten Pakets, seen = höchste
 * Nummer, die es dort gab (auch selbst gesendet), known = IDs der Ereignisse, die auf dem Server sind. Geht der Merker verloren, wird nur mehr übertragen, nie etwas verloren.
 * @typedef {{logId: string|null, cursor: number, seen: number, known: string[]}} RelayState
 */

/** @returns {RelayState} */
export const emptyRelayState = () => ({ logId: null, cursor: 0, seen: 0, known: [] });

/** Ereignisse, die noch nicht auf dem Server sind @param {OmrEvent[]} events @param {RelayState} relay */
export function pendingEvents(events, relay) {
  const known = new Set(relay.known);
  return events.filter((e) => !known.has(e.id));
}

/** Ereignisse auf Pakete verteilen, Reihenfolge bleibt @param {OmrEvent[]} events @param {number} [maxBytes] @returns {OmrEvent[][]} */
export function splitForPackets(events, maxBytes = RELAY_PACKET_BYTES) {
  const size = new TextEncoder();
  /** @type {OmrEvent[][]} */
  const chunks = [];
  let used = Infinity;
  for (const e of events) {
    const bytes = size.encode(JSON.stringify(e)).length + 1;
    if (used + bytes > maxBytes) { chunks.push([]); used = 0; }
    chunks[chunks.length - 1].push(e);
    used += bytes;
  }
  return chunks;
}

/**
 * Abweichung der Uhr dieses Geräts zur Serverzeit in ms (positiv = Gerät geht vor), gemessen an der Mitte der Anfrage.
 * null, wenn der Server keine brauchbare Zeit nennt.
 * @param {string|undefined} serverTime @param {string} sentAt @param {string} receivedAt
 */
export function clockDrift(serverTime, sentAt, receivedAt) {
  const drift = (Date.parse(sentAt) + Date.parse(receivedAt)) / 2 - Date.parse(serverTime ?? '');
  return Number.isFinite(drift) ? drift : null;
}

/**
 * @typedef {{seq: number, id: string, v: number, data: string}} RelayPacket
 * @typedef {{logId: string, lastSeq: number, packets: RelayPacket[], more?: boolean, serverTime?: string}} RelayPage
 * @typedef {Object} RelayPorts
 * @property {(after: number) => Promise<RelayPage>} fetchPage Pakete mit Nummer größer als `after`, aufsteigend
 * @property {(packet: {id: string, v: number, data: string}) => Promise<{logId: string, seq: number}>} sendPacket gleiche ID noch einmal = schon da, mit ihrer Nummer
 * @property {(events: OmrEvent[]) => Promise<void>} saveEvents muss fertig gespeichert haben, bevor es weitergeht
 * @property {(relay: RelayState) => Promise<void>} saveState
 * @property {() => string} newId @property {() => Uint8Array} newIv 12 zufällige Bytes @property {() => string} now
 */

/**
 * Pakete einer Antwort lesen. Beim ersten Paket in neuerem Format wird angehalten: Es darf nicht übergangen werden, sonst
 * fehlt es nach dem App-Update. Beschädigte oder fremde Pakete werden übergangen und gezählt.
 * @param {FarmKeys} keys @param {RelayPacket[]} packets @param {number} cursor
 */
async function readPackets(keys, packets, cursor) {
  /** @type {OmrEvent[]} */
  const events = [];
  let unreadable = 0;
  for (const p of packets) {
    if (!(Number.isInteger(p.seq) && p.seq > cursor)) throw new Error('Der Server liefert die Pakete in falscher Reihenfolge.');
    if (p.v > RELAY_VERSION) return { events, cursor, unreadable, newerFormat: true };
    try {
      const content = await openPacket(keys, p);
      const valid = content.events.filter((/** @type {any} */ e) => validateEvent(e) === null);
      if (valid.length < content.events.length) unreadable += 1;
      events.push(...valid);
    } catch {
      unreadable += 1;
    }
    cursor = p.seq;
  }
  return { events, cursor, unreadable, newerFormat: false };
}

/**
 * Einmal abgleichen: erst alles Neue holen und speichern, dann die eigenen neuen Ereignisse schicken. Ein Abbruch an
 * beliebiger Stelle (Netz weg, App beendet) wirft; der nächste Lauf macht dort weiter.
 * Ist der Bestand auf dem Server ein anderer (neu angelegt, zurückgesetzt), beginnt das Gerät von vorn und schickt alles, was
 * dort fehlt. Wird der Server aus einer Sicherung wiederhergestellt, muss er dafür eine neue Kennung (logId) bekommen.
 * @param {{keys: FarmKeys, relay: RelayState, events: OmrEvent[], ports: RelayPorts, maxBytes?: number}} input
 * @returns {Promise<{relay: RelayState, added: OmrEvent[], sent: number, conflicts: number, unreadable: number, newerFormat: boolean,
 *   serverReset: boolean, clockDriftMs: number|null}>}
 *   conflicts = gleiche ID mit anderem Inhalt, nicht übernommen
 */
export async function runRelaySync({ keys, relay, events, ports, maxBytes }) {
  const result = { added: /** @type {OmrEvent[]} */ ([]), sent: 0, conflicts: 0, unreadable: 0, newerFormat: false, serverReset: false, clockDriftMs: /** @type {number|null} */ (null) };
  let state = relay;
  let all = events;
  const remember = async (/** @type {RelayState} */ next) => { await ports.saveState(next); state = next; };

  // Wechselt der Bestand mitten im Lauf, einmal von vorn; danach erst beim nächsten Abgleich wieder
  for (let round = 0; round < 2; round++) {
    result.unreadable = 0;
    result.newerFormat = false;
    for (let more = true; more;) {
      const sentAt = ports.now();
      const page = await ports.fetchPage(state.cursor);
      result.clockDriftMs = clockDrift(page.serverTime, sentAt, ports.now());
      if (typeof page.logId !== 'string' || !page.logId || !Array.isArray(page.packets) || !Number.isInteger(page.lastSeq)) throw new Error('Der Server antwortet nicht wie erwartet.');
      if (state.logId && (page.logId !== state.logId || !(page.lastSeq >= state.seen))) {
        result.serverReset = true;
        await remember({ ...emptyRelayState(), logId: page.logId });
        continue;
      }
      const read = await readPackets(keys, page.packets, state.cursor);
      const merged = mergeEvents(all, read.events);
      // Erst speichern, dann merken: nach einem Abbruch dazwischen kommt das Paket noch einmal und ist dann doppelt, nicht verloren
      if (merged.added.length) await ports.saveEvents(merged.added);
      all = merged.events;
      result.added.push(...merged.added);
      result.conflicts += merged.conflicts.length;
      result.unreadable += read.unreadable;
      if (read.cursor > state.cursor || state.logId !== page.logId) {
        await remember({ logId: page.logId, cursor: read.cursor, seen: Math.max(state.seen, read.cursor), known: [...new Set([...state.known, ...read.events.map((e) => e.id)])] });
      }
      result.newerFormat = read.newerFormat;
      more = !!page.more && page.packets.length > 0 && !read.newerFormat;
    }

    let changed = false;
    for (const chunk of splitForPackets(pendingEvents(all, state), maxBytes)) {
      const packet = { id: ports.newId(), v: RELAY_VERSION };
      const answer = await ports.sendPacket({ ...packet, data: await sealPacket(keys, packet, { events: chunk }, ports.newIv()) });
      if (!answer?.logId || !Number.isInteger(answer.seq)) throw new Error('Der Server antwortet nicht wie erwartet.');
      if (answer.logId !== state.logId) { changed = true; break; }
      result.sent += chunk.length;
      await remember({ ...state, seen: Math.max(state.seen, answer.seq), known: [...state.known, ...chunk.map((e) => e.id)] });
    }
    if (!changed) break;
    result.serverReset = true;
    await remember(emptyRelayState());
  }
  return { relay: state, ...result };
}

/** Adressen im eigenen Netz: Nur dort ist eine Verbindung ohne https erlaubt @param {string} host */
const isPrivateHost = (host) => host === 'localhost' || host.endsWith('.local') || /^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host) && /^[\d.]+$/.test(host);

/**
 * Eingetippte Serveradresse prüfen und vervollständigen. Ohne Angabe gilt https, im eigenen Netz http.
 * @param {string} text @returns {{url: string, secure: boolean} | {error: string}}
 */
export function relayAddress(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { error: 'Bitte die Adresse des Servers eingeben.' };
  const parse = (/** @type {string} */ s) => { try { return new URL(s); } catch { return null; } };
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  const probe = parse(hasScheme ? raw : `http://${raw}`);
  const wrong = { error: 'Die Adresse des Servers stimmt nicht, z. B. https://beispiel.de/relay.php oder 192.168.1.20:8787.' };
  if (!probe || !['http:', 'https:'].includes(probe.protocol) || probe.username || probe.password || probe.search || probe.hash || /\s/.test(raw)) return wrong;
  const local = isPrivateHost(probe.hostname);
  if (!local && !probe.hostname.includes('.')) return wrong;
  if (hasScheme && probe.protocol === 'http:' && !local) return { error: 'Außerhalb des eigenen Netzes geht nur eine Adresse mit https.' };
  const url = hasScheme || local ? probe : parse(`https://${raw}`);
  return url ? { url: url.href, secure: url.protocol === 'https:' } : wrong;
}

/** Nach so langer Zeit ohne gelungenen Abgleich erinnern, wenn etwas offen ist */
const STALE_MS = 86_400_000;

/**
 * Worauf die Startseite beim Abgleich hinweisen soll, das Wichtigste zuerst. null = nichts.
 * @param {{now: string, connectedAt: string, lastOkAt?: string, pending: number, needsPermission?: boolean, farmRenewed?: boolean, unknownFarm?: boolean, newerFormat?: boolean, clockDriftMs?: number|null}} s
 * @returns {'permission'|'farmRenewed'|'unknownFarm'|'newerFormat'|'clock'|'stale'|null}
 */
export function relayNotice(s) {
  if (s.needsPermission) return 'permission';
  if (s.farmRenewed) return 'farmRenewed';
  if (s.unknownFarm) return 'unknownFarm';
  if (s.newerFormat) return 'newerFormat';
  if (Math.abs(s.clockDriftMs ?? 0) >= CLOCK_WARN_MS) return 'clock';
  if (s.pending > 0 && Date.parse(s.now) - Date.parse(s.lastOkAt ?? s.connectedAt) >= STALE_MS) return 'stale';
  return null;
}

/**
 * Wo ein Server im eigenen Netz nach einem Adresswechsel zu finden sein könnte. Zuerst der Name und die zuletzt genannten Adressen
 * des Rechners, dann alle Adressen im selben Bereich, die nächsten zur letzten zuerst (höchstens zwei Bereiche).
 * Leer bei https oder einer Adresse außerhalb des eigenen Netzes: Dort ändert sich nichts.
 * @param {string} url @param {{name?: any, ips?: any}} [hints] Angaben des Servers @returns {{direct: string[], range: string[]}}
 */
export function relaySearchList(url, hints) {
  const last = new URL(url);
  if (last.protocol !== 'http:' || !isPrivateHost(last.hostname)) return { direct: [], range: [] };
  const at = (/** @type {string} */ host) => { const u = new URL(url); u.hostname = host; return u.href; };
  const isIp = (/** @type {any} */ x) => typeof x === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(x) && isPrivateHost(x) && x.split('.').every((n) => Number(n) <= 255);
  const ips = (Array.isArray(hints?.ips) ? hints.ips : []).filter(isIp);
  const name = typeof hints?.name === 'string' && /^[a-z0-9-]{1,63}$/i.test(hints.name) ? [`${hints.name.toLowerCase()}.local`] : [];
  const direct = [...new Set([last.hostname, ...name, ...ips].map(at))];
  const known = [last.hostname, ...ips].filter(isIp);
  const range = [];
  const nets = new Map(known.map((ip) => [ip.slice(0, ip.lastIndexOf('.')), Number(ip.slice(ip.lastIndexOf('.') + 1))]).reverse());
  for (const net of [...new Set(known.map((ip) => ip.slice(0, ip.lastIndexOf('.'))))].slice(0, 2)) {
    const from = nets.get(net) ?? 1;
    const hosts = Array.from({ length: 254 }, (_, i) => i + 1).sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || a - b);
    range.push(...hosts.map((h) => at(`${net}.${h}`)));
  }
  return { direct, range: range.filter((u) => !direct.includes(u)) };
}

/** Frühestens nach einer Stunde von selbst wieder suchen */
const SEARCH_EVERY_MS = 3_600_000;

/** Soll die App den Server von selbst suchen? Erst wenn er zweimal nicht geantwortet hat, nicht beim Beladen und nicht über Mobilfunk
 * @param {{now: string, failures: number, lastSearchAt?: string, loading: boolean, cellular: boolean}} s */
export const relaySearchDue = (s) => s.failures >= 2 && !s.loading && !s.cellular && !(Date.parse(s.now) - Date.parse(s.lastSearchAt ?? '') < SEARCH_EVERY_MS);

const JOIN_PREFIX = 'OMR1';

/**
 * Link zum Einrichten des ersten Geräts (QR-Code und Knopf am Server). Die Angaben stehen hinter #, der Webserver bekommt sie nicht.
 * Die Startseite des Servers (server/start-page.php) baut denselben Link.
 * @param {string} appUrl @param {string} url @param {string} invite
 */
export const relaySetupLink = (appUrl, url, invite) => `${appUrl}#relay=setup&url=${encodeURIComponent(url)}&invite=${encodeURIComponent(invite)}`;

/**
 * Inhalt des QR-Codes zum Verbinden weiterer Geräte. Bewusst kein Link: Der Betriebscode käme sonst in den Verlauf des Browsers.
 * @param {string} url @param {string} farmCode
 */
export const relayJoinText = (url, farmCode) => `${JOIN_PREFIX}|${url}|${farmCode.replace(/-/g, '')}`;

/**
 * Gescannten oder geöffneten Inhalt lesen. null, wenn er nicht zum Abgleich gehört.
 * @param {string} text @returns {{mode: 'create'|'join', url: string, invite?: string, code?: string} | null}
 */
export function parseRelayText(text) {
  const raw = String(text ?? '').trim();
  const join = raw.split('|');
  if (join[0] === JOIN_PREFIX && join.length === 3) {
    const address = relayAddress(join[1]);
    const code = parseFarmCode(join[2]);
    return 'error' in address || 'error' in code ? null : { mode: 'join', url: address.url, code: formatFarmCode(code.secret) };
  }
  const params = new URLSearchParams(raw.slice(raw.indexOf('#') + 1));
  if (!raw.includes('#') || params.get('relay') !== 'setup') return null;
  const address = relayAddress(params.get('url') ?? '');
  const invite = params.get('invite') ?? '';
  return 'error' in address || !/^[\w-]{16,100}$/.test(invite) ? null : { mode: 'create', url: address.url, invite };
}

/** Adresse für andere Geräte: Ist der Server auf demselben PC als localhost eingetragen, seine Adresse im Netz. null, wenn unbekannt
 * @param {string} url @param {{name?: any, ips?: any}} [hints] */
export function sharedRelayUrl(url, hints) {
  if (!/^(localhost|127\.)/.test(new URL(url).hostname)) return url;
  const others = relaySearchList(url, hints).direct.filter((u) => !/^(localhost|127\.)/.test(new URL(u).hostname));
  return others.find((u) => !new URL(u).hostname.endsWith('.local')) ?? others[0] ?? null;
}
