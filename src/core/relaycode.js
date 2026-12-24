// Betriebscode und Verschlüsselung für den Abgleich über einen Vermittlungsserver. Der Server sieht nur
// verschlüsselte Pakete. Zufallswerte werden übergeben, gerechnet wird mit WebCrypto (Browser und Node).

/** Zeichen ohne I, L, O und U, damit beim Abschreiben nichts verwechselt wird (Crockford Base32) */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SECRET_BYTES = 16;
const SECRET_CHARS = 26;
/** Primzahl: jedes einzelne falsche und jedes mit dem Nachbarn vertauschte Zeichen fällt auf */
const CHECK_PRIME = 1021n;
const SALT = 'openmixedration-relay-1';
const IV_BYTES = 12;

const utf8 = new TextEncoder();

/** @param {Uint8Array} bytes */
export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

/** @param {string} text */
export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/**
 * Betriebscode zum Aufschreiben: 128 Bit Zufall und zwei Prüfzeichen, in Vierergruppen.
 * @param {Uint8Array} secret 16 zufällige Bytes
 */
export function formatFarmCode(secret) {
  if (secret?.length !== SECRET_BYTES) throw new Error('Der Betriebscode braucht 16 Bytes Zufall.');
  const value = secret.reduce((n, b) => (n << 8n) | BigInt(b), 0n);
  const digits = (/** @type {bigint} */ n, /** @type {number} */ count) => Array.from({ length: count }, (_, i) => ALPHABET[Number((n >> BigInt(5 * (count - 1 - i))) & 31n)]).join('');
  return /** @type {string[]} */ ((digits(value, SECRET_CHARS) + digits(value % CHECK_PRIME, 2)).match(/.{4}/g)).join('-');
}

/**
 * Eingetippten oder eingefügten Betriebscode lesen. Groß/klein, Leerzeichen und Striche sind egal, O gilt als 0, I und L als 1.
 * @param {string} text @returns {{secret: Uint8Array} | {error: string}}
 */
export function parseFarmCode(text) {
  const clean = String(text ?? '').toUpperCase().replace(/[\s\-–—]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!clean) return { error: 'Bitte den Betriebscode eingeben.' };
  const wrong = [...clean].find((c) => !ALPHABET.includes(c));
  if (wrong) return { error: `Das Zeichen „${wrong}“ kommt im Betriebscode nicht vor.` };
  const length = SECRET_CHARS + 2;
  if (clean.length !== length) return { error: `Der Betriebscode hat ${length} Zeichen, eingegeben sind ${clean.length}.` };
  const number = (/** @type {string} */ s) => [...s].reduce((n, c) => n * 32n + BigInt(ALPHABET.indexOf(c)), 0n);
  const value = number(clean.slice(0, SECRET_CHARS));
  if (value % CHECK_PRIME !== number(clean.slice(SECRET_CHARS)) || value >> 128n) return { error: 'Der Betriebscode stimmt nicht. Bitte auf Tippfehler prüfen.' };
  return { secret: Uint8Array.from({ length: SECRET_BYTES }, (_, i) => Number((value >> BigInt(8 * (SECRET_BYTES - 1 - i))) & 255n)) };
}

/**
 * Aus dem Betriebscode getrennt abgeleitet: Betriebs-ID (kennt der Server), Beitrittsschlüssel (weist beim Verbinden den
 * Betrieb nach) und Datenschlüssel (verlässt das Gerät nie). Aus dem einen lässt sich der andere nicht berechnen.
 * @typedef {{farmId: string, joinKey: string, dataKey: CryptoKey}} FarmKeys
 * @param {Uint8Array} secret @returns {Promise<FarmKeys>}
 */
export async function deriveFarmKeys(secret) {
  const base = await crypto.subtle.importKey('raw', /** @type {any} */ (secret), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const params = (/** @type {string} */ info) => ({ name: 'HKDF', hash: 'SHA-256', salt: utf8.encode(SALT), info: utf8.encode(info) });
  const hex = async (/** @type {string} */ info, /** @type {number} */ bits) => [...new Uint8Array(await crypto.subtle.deriveBits(params(info), base, bits))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return {
    farmId: await hex('farm-id', 128),
    joinKey: await hex('join-key', 256),
    dataKey: await crypto.subtle.deriveKey(params('data-key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  };
}

/**
 * Erwarteter Beweis des Servers (Aktion `hello`): Nur wer den Zugang dieses Geräts gespeichert hat, kann ihn berechnen.
 * @param {string} deviceKey @param {{farmId: string, deviceId: string, nonce: string}} hello @returns {Promise<string>} hex
 */
export async function helloProof(deviceKey, { farmId, deviceId, nonce }) {
  const hex = (/** @type {ArrayBuffer} */ b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const keyHash = hex(await crypto.subtle.digest('SHA-256', utf8.encode(deviceKey)));
  const key = await crypto.subtle.importKey('raw', utf8.encode(keyHash), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, utf8.encode(`omr-hello|${farmId}|${deviceId}|${nonce}`)));
}

/** @param {Uint8Array} bytes @param {CompressionStream|DecompressionStream} stream */
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([/** @type {any} */ (bytes)]).stream().pipeThrough(/** @type {any} */ (stream))).arrayBuffer());

/** Mitgesichert: ein Paket lässt sich nicht unter anderer ID, in einem anderen Betrieb oder als anderes Format unterschieben */
const packetHeader = (/** @type {FarmKeys} */ keys, /** @type {{id:string, v:number}} */ p) => utf8.encode(`omr-relay|${p.v}|${keys.farmId}|${p.id}`);

/**
 * Inhalt packen und verschlüsseln.
 * @param {FarmKeys} keys @param {{id: string, v: number}} packet @param {any} content
 * @param {Uint8Array} iv 12 zufällige Bytes, für jedes Paket neu
 * @returns {Promise<string>} Base64 aus iv und Geheimtext
 */
export async function sealPacket(keys, packet, content, iv) {
  if (iv?.length !== IV_BYTES) throw new Error('Zum Verschlüsseln fehlen 12 Bytes Zufall.');
  const zipped = await pipe(utf8.encode(JSON.stringify(content)), new CompressionStream('gzip'));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: /** @type {any} */ (iv), additionalData: packetHeader(keys, packet) }, keys.dataKey, /** @type {any} */ (zipped)));
  const all = new Uint8Array(IV_BYTES + sealed.length);
  all.set(iv);
  all.set(sealed, IV_BYTES);
  return toBase64(all);
}

/**
 * Paket entschlüsseln. Wirft bei falschem Schlüssel oder verändertem Paket.
 * @param {FarmKeys} keys @param {{id: string, v: number, data: string}} packet @returns {Promise<any>}
 */
export async function openPacket(keys, packet) {
  const all = fromBase64(packet.data);
  const zipped = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, IV_BYTES), additionalData: packetHeader(keys, packet) }, keys.dataKey, all.subarray(IV_BYTES));
  return JSON.parse(new TextDecoder().decode(await pipe(new Uint8Array(zipped), new DecompressionStream('gzip'))));
}
