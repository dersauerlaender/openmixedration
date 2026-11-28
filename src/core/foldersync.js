// Ordnerabgleich: Jedes Gerät schreibt seinen vollständigen Stand als eigene Datei in einen gemeinsamen Ordner
// (z. B. Netzlaufwerk, Nextcloud-, Syncthing- oder OneDrive-Ordner) und liest die Dateien der anderen Geräte.
// Zusammengeführt wird wie beim Empfangen einer Datei: nichts wird überschrieben, nichts doppelt angelegt.
// Hier nur die Planung; Lesen und Schreiben der Dateien macht die Oberfläche.

import { parseBackup, mergeEvents, createBackup } from './backup.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

const PREFIX = 'openmixedration-sync-';
const SUFFIX = '.omr.json';

/** Dateiname dieses Geräts im Ordner @param {string} deviceId */
export const syncFileName = (deviceId) => `${PREFIX}${deviceId}${SUFFIX}`;

/** Gehört die Datei zum Ordnerabgleich? @param {string} name */
export const isSyncFileName = (name) => name.startsWith(PREFIX) && name.endsWith(SUFFIX);

/**
 * Was beim Abgleich zu tun ist.
 * @param {{ownDeviceId: string, events: OmrEvent[], files: {name:string, text:string}[], now: string}} input
 * @returns {{toAdd: OmrEvent[], files: {name:string, deviceId?:string, added:number, error?:string}[], conflicts: number,
 *   write: {name:string, content:string}|null, eventCount: number}}
 */
export function planFolderSync({ ownDeviceId, events, files, now }) {
  let merged = events;
  /** @type {OmrEvent[]} */
  const toAdd = [];
  let conflicts = 0;
  const report = [];
  const ownName = syncFileName(ownDeviceId);
  let ownFileIds = /** @type {Set<string>|null} */ (null);
  for (const f of files) {
    if (!isSyncFileName(f.name)) continue;
    try {
      const parsed = parseBackup(f.text);
      if (f.name === ownName) { ownFileIds = new Set(parsed.events.map((e) => e.id)); }
      const r = mergeEvents(merged, parsed.events);
      merged = r.events;
      toAdd.push(...r.added);
      conflicts += r.conflicts.length;
      report.push({ name: f.name, deviceId: parsed.deviceId, added: r.added.length });
    } catch (err) {
      report.push({ name: f.name, added: 0, error: err instanceof Error ? err.message : String(err) });
    }
  }
  // Eigene Datei neu schreiben, wenn sie fehlt oder nicht alle Einträge enthält
  const ids = new Set(merged.map((e) => e.id));
  const upToDate = ownFileIds !== null && ownFileIds.size === ids.size && [...ids].every((id) => /** @type {Set<string>} */ (ownFileIds).has(id));
  const write = upToDate ? null : { name: ownName, content: JSON.stringify(createBackup({ events: merged, deviceId: ownDeviceId, createdAt: now })) };
  return { toAdd, files: report, conflicts, write, eventCount: merged.length };
}
