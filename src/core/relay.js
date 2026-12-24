// Abgleich über einen Vermittlungsserver: Jedes Gerät schickt neue Ereignisse als verschlüsselte Pakete und holt die Pakete
// der anderen. Der Server nummeriert die Pakete nur fortlaufend. Zusammengeführt wird wie beim Empfangen einer Datei: nichts
// wird überschrieben, nichts doppelt angelegt. Netz und Speicher werden übergeben, hier steht nur der Ablauf.

import { mergeEvents } from './backup.js';
import { validateEvent } from './events.js';
import { openPacket, sealPacket } from './relaycode.js';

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
