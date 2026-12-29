// Sicherungsdatei: alle Ereignisse und Stammdaten in einem versionierten Format.
// Einlesen führt Ereignisse zusammen und überschreibt nie etwas, das schon da ist.

import { hasDamagedAmount, validateEvent } from './events.js';
import { projectMasterData } from './masterdata.js';
import { computeStock } from './stock.js';

/** @typedef {import('./events.js').OmrEvent} OmrEvent */

export const BACKUP_FORMAT = 'openmixedration-backup';
export const BACKUP_VERSION = 1;

/**
 * @param {{events: OmrEvent[], deviceId: string, createdAt: string, masterData?: any}} input
 */
export function createBackup(input) {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_VERSION,
    createdAt: input.createdAt,
    deviceId: input.deviceId,
    eventCount: input.events.length,
    events: input.events,
    masterData: input.masterData ?? null,
  };
}

/**
 * Liest eine Sicherungsdatei. Wirft verständliche Fehler, statt etwas falsch zu lesen.
 * @param {string} text
 * @returns {{events: OmrEvent[], createdAt: string, deviceId: string, masterData: any}}
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Die Datei ist keine gültige Sicherung (kein JSON).');
  }
  if (!data || data.format !== BACKUP_FORMAT) throw new Error('Die Datei ist keine Sicherung von OpenMixedRation.');
  if (typeof data.formatVersion !== 'number') throw new Error('Die Sicherung hat keine Formatversion.');
  if (data.formatVersion > BACKUP_VERSION) {
    throw new Error(`Diese Sicherung stammt aus einer neueren App-Version (Format ${data.formatVersion}). Bitte zuerst die App aktualisieren.`);
  }
  if (!Array.isArray(data.events)) throw new Error('Die Sicherung enthält keine Ereignisliste.');
  for (const e of data.events) {
    const problem = validateEvent(e);
    if (problem) throw new Error(`Die Sicherung ist beschädigt: ${problem}`);
  }
  return { events: data.events, createdAt: data.createdAt, deviceId: data.deviceId, masterData: data.masterData ?? null };
}

/**
 * Führt Ereignisse zusammen. Gleiche ID mit gleichem Inhalt = Duplikat; gleiche ID mit anderem Inhalt = Konflikt,
 * dann bleibt das vorhandene Ereignis unverändert.
 * @param {OmrEvent[]} existing
 * @param {OmrEvent[]} incoming
 */
export function mergeEvents(existing, incoming) {
  const byId = new Map(existing.map((e) => [e.id, e]));
  /** @type {OmrEvent[]} */
  const added = [];
  let duplicates = 0;
  /** @type {string[]} */
  const conflicts = [];
  for (const e of incoming) {
    const have = byId.get(e.id);
    if (!have) {
      byId.set(e.id, e);
      added.push(e);
    } else if (stableStringify(have) === stableStringify(e)) {
      duplicates += 1;
    } else {
      conflicts.push(e.id);
    }
  }
  const events = [...byId.values()].sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : a.id < b.id ? -1 : 1));
  return { events, added, duplicates, conflicts };
}

/**
 * Probe vor dem Speichern: Lassen sich Stammdaten und Lager mit den neuen Ereignissen noch berechnen? Ereignisse sind unveränderlich, ein beschädigter Inhalt bliebe
 * sonst dauerhaft im Bestand. Geprüft wird das Ergebnis statt jedes Feldes, damit ältere und neuere Ereignisse gültig bleiben. Wirft einen verständlichen Fehler.
 * @param {OmrEvent[]} events Bestand samt neuen Ereignissen @param {OmrEvent[]} added die neuen @param {string} asOf
 */
export function assertUsable(events, added, asOf) {
  if (!added.length) return;
  const ids = new Set(added.map((e) => e.id));
  let ok = false;
  try {
    const master = projectMasterData(events);
    const stock = computeStock(events, { feeds: master.feed, storages: master.storage, asOf });
    const numbers = [...Object.values(stock.batches).filter((b) => ids.has(b.id)).flatMap((b) => [b.remainingFmKg, b.remainingDmKg]), ...stock.costLog.filter((c) => ids.has(c.sourceId)).map((c) => c.fmKg)];
    ok = numbers.every(Number.isFinite) && !added.some(hasDamagedAmount);
  } catch { /* nicht auswertbar */ }
  if (!ok) throw new Error('Die Sicherung ist beschädigt: Einträge darin lassen sich nicht auswerten. Es wurde nichts übernommen.');
}

/** JSON mit sortierten Schlüsseln, damit gleiche Inhalte gleich aussehen @param {any} value */
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Alter der letzten Sicherung in ganzen Tagen und ob erinnert werden soll.
 * @param {{lastBackupAt?: string, now: string, eventCount: number, reminderDays?: number}} input
 */
export function backupStatus(input) {
  const days = input.lastBackupAt ? Math.floor((Date.parse(input.now) - Date.parse(input.lastBackupAt)) / 86_400_000) : null;
  const limit = input.reminderDays ?? 7;
  const remind = input.eventCount > 0 && (days === null || days >= limit);
  return { days, remind };
}
