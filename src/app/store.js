// Speicher auf IndexedDB: Schlüssel-Wert-Paare (kv) und Ereignisse (events).
// Datenbankname mit Präfix "omr-", weil sich alle Apps unter derselben github.io-Adresse den Speicher teilen.
//
// Versionen (Migrationen nur hinzufügen, nie bestehende ändern):
//   1: Objektspeicher "kv"
//   2: Objektspeicher "events" (Schlüssel: id)
// Im Demo-Modus heißt die Datenbank "omr-demo" (siehe settings.js), mit demselben Aufbau.

import { DB_NAME } from './settings.js';

const DB_VERSION = 2;

/** @type {Promise<IDBDatabase>|undefined} */
let dbPromise;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev) => {
      const d = req.result;
      if (ev.oldVersion < 1) d.createObjectStore('kv');
      if (ev.oldVersion < 2) d.createObjectStore('events', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Die Datenbank ist in einem anderen Fenster geöffnet. Bitte andere Fenster der App schließen.'));
  });
  return dbPromise;
}

/**
 * @template T
 * @param {string} storeName
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T> | void} fn
 * @returns {Promise<T>}
 */
async function run(storeName, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(storeName, mode);
    const req = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(/** @type {T} */ (req ? req.result : undefined));
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Speichern abgebrochen'));
  });
}

/** @param {string} key */
export function get(key) {
  return run('kv', 'readonly', (s) => s.get(key));
}

/**
 * @param {string} key
 * @param {any} value undefined löscht den Schlüssel
 */
export function set(key, value) {
  return run('kv', 'readwrite', (s) => (value === undefined ? s.delete(key) : s.put(value, key)));
}

/**
 * Ereignis speichern. Gleiche ID wird nicht überschrieben (Ereignisse sind unveränderlich).
 * @param {import('../core/events.js').OmrEvent} event
 */
export async function addEvent(event) {
  let added = false;
  // Prüfen und Speichern in einer Transaktion: Ordner- und Serverabgleich können denselben Eintrag gleichzeitig bringen
  await run('events', 'readwrite', (s) => {
    const have = s.getKey(event.id);
    have.onsuccess = () => { if (have.result === undefined) { s.add(event); added = true; } };
  });
  return added;
}

/**
 * Viele Ereignisse auf einmal speichern (alles oder nichts); schon vorhandene IDs bleiben unverändert.
 * @param {import('../core/events.js').OmrEvent[]} events
 */
export async function addEvents(events) {
  await run('events', 'readwrite', (s) => {
    for (const e of events) {
      const have = s.getKey(e.id);
      have.onsuccess = () => { if (have.result === undefined) s.put(e); };
    }
  });
}

/** @returns {Promise<import('../core/events.js').OmrEvent[]>} */
export function allEvents() {
  return run('events', 'readonly', (s) => s.getAll());
}

/**
 * Diese Datenbank vollständig löschen. Echte Daten nur mit ausdrücklicher Bestätigung (Einstellungen → Alle Daten löschen).
 * @param {{allData?: boolean}} [options]
 */
export async function deleteThisDatabase(options = {}) {
  if (DB_NAME !== 'omr-demo' && !options.allData) throw new Error('Nur die Demo-Daten lassen sich zurücksetzen');
  const d = await dbPromise;
  d?.close();
  dbPromise = undefined;
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve(undefined);
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve(undefined);
  });
}
