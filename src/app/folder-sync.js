// Ordnerabgleich im Browser: Zugriff auf einen Ordner über die File System Access API (Chrome und Edge am PC).
// Der Ordner-Zugriff wird in IndexedDB gemerkt; nach einem Neustart muss der Browser je nach Einstellung einmal
// nachfragen. Was zusammengeführt wird, plant der Kern (planFolderSync).

import { planFolderSync, isSyncFileName } from '../core/index.js';

/** Kann dieser Browser Ordner lesen und schreiben? */
export const folderSyncSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/** Ordner auswählen (nur nach einem Tipp des Nutzers) @returns {Promise<FileSystemDirectoryHandle>} */
export async function pickFolder() {
  return /** @type {any} */ (window).showDirectoryPicker({ id: 'omr-sync', mode: 'readwrite' });
}

/**
 * Zugriff prüfen und bei Bedarf erfragen (erfragen nur nach einem Tipp des Nutzers).
 * @param {any} handle @param {boolean} ask
 * @returns {Promise<'granted'|'prompt'|'denied'>}
 */
export async function folderPermission(handle, ask) {
  const opts = { mode: 'readwrite' };
  let p = await handle.queryPermission?.(opts) ?? 'granted';
  if (p === 'prompt' && ask) p = await handle.requestPermission(opts);
  return p;
}

/**
 * Einmal abgleichen: Sync-Dateien lesen, planen, eigene Datei schreiben.
 * @param {any} handle @param {{deviceId:string, events:any[], now:string}} input
 */
export async function syncWithFolder(handle, input) {
  /** @type {{name:string, text:string}[]} */
  const files = [];
  for await (const [name, entry] of handle.entries()) {
    if (entry.kind !== 'file' || !isSyncFileName(name)) continue;
    files.push({ name, text: await (await entry.getFile()).text() });
  }
  const plan = planFolderSync({ ownDeviceId: input.deviceId, events: input.events, files, now: input.now });
  return {
    plan,
    /** Eigene Datei schreiben (nach dem Speichern der neuen Einträge) */
    async write() {
      if (!plan.write) return false;
      const fh = await handle.getFileHandle(plan.write.name, { create: true });
      const w = await fh.createWritable();
      await w.write(plan.write.content);
      await w.close();
      return true;
    },
  };
}
