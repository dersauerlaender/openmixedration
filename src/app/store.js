// Kleiner Schlüssel-Wert-Speicher auf IndexedDB.
// Datenbankname mit Präfix "omr-", weil sich alle Apps unter derselben github.io-Adresse den Speicher teilen.

const DB_NAME = 'omr-main';
const STORE = 'kv';

/** @type {Promise<IDBDatabase>|undefined} */
let dbPromise;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/**
 * @param {string} key
 * @returns {Promise<any>}
 */
export async function get(key) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * @param {string} key
 * @param {any} value undefined löscht den Schlüssel
 */
export async function set(key, value) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    if (value === undefined) store.delete(key);
    else store.put(value, key);
    tx.oncomplete = () => resolve(undefined);
    tx.onerror = () => reject(tx.error);
  });
}
