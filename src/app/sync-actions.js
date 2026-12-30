// Abgleich und Sicherung: Stand senden (Sicherung als Datei teilen), Stand empfangen und zusammenführen,
// Gerätename und Stammdaten-Konflikte. Zusammengeführt wird im Kern.

import { tr } from './i18n.js';
import { assertUsable, createBackup, EVENT_TYPES, masterDataConflicts, mergeEvents, parseBackup, summarizeImport } from '../core/index.js';
import { deviceName } from './sync-view.js';
import { DATA_MODE } from './settings.js';
import { saveMasterData } from './masterdata-actions.js';
import { BACKUP_KEY, goBack, now, recordEvent, reloadEvents, render, state, update } from './runtime.js';
import * as store from './store.js';

export async function saveDeviceName() {
  const name = /** @type {HTMLInputElement|null} */ (document.getElementById('device-name'))?.value.trim() ?? '';
  if (!name) return update(() => { state.message = tr('Bitte einen Namen für dieses Gerät eingeben.'); });
  const before = state.master.device[state.deviceId];
  const changed = await saveMasterData('device', before, { ...(before ?? {}), id: state.deviceId, name });
  await reloadEvents();
  update(() => { state.message = changed ? tr('Gerätename „{name}“ gespeichert.', { name }) : tr('Keine Änderung.'); });
}

/** Zwei Fütterungen sind nicht doppelt erfasst: auf keinem Gerät mehr danach fragen @param {string[]} feedingIds */
export async function keepBothFeedings(feedingIds) {
  try {
    await recordEvent(EVENT_TYPES.duplicateConfirmed, { feedingIds });
    update(() => { state.message = tr('Beide Fütterungen bleiben.'); });
  } catch (err) {
    update(() => { state.message = tr('Konnte nicht gespeichert werden: {value}', { value: err }); });
  }
}

/**
 * Konflikt bestätigen; mit eventId den Wert dieser Änderung übernehmen.
 * @param {string} key @param {string} [chosenEventId]
 */
export async function resolveConflict(key, chosenEventId) {
  const c = masterDataConflicts(state.events).find((x) => x.key === key);
  if (!c) return;
  try {
    if (chosenEventId) {
      const chosen = c.changes.find((x) => x.eventId === chosenEventId);
      const before = /** @type {any} */ (state.master)[c.entity][c.entityId];
      const after = { ...before };
      if (chosen?.to === undefined) delete after[c.field];
      else after[c.field] = chosen.to;
      await saveMasterData(/** @type {any} */ (c.entity), before, after);
    }
    await recordEvent(EVENT_TYPES.conflictResolved, { eventIds: c.changes.map((x) => x.eventId) });
    const left = masterDataConflicts(state.events).length;
    state.message = left ? tr('Erledigt. Noch {value} offen.', { value: left }) : tr('Alle Konflikte erledigt.');
    if (!left) goBack();
    else render();
  } catch (err) {
    update(() => { state.message = tr('Konnte nicht gespeichert werden: {value}', { value: err }); });
  }
}

export async function saveBackup() {
  const createdAt = now();
  const backup = createBackup({ events: state.events, deviceId: state.deviceId, createdAt });
  const slug = (state.master.device[state.deviceId]?.name ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const name = `openmixedration-${DATA_MODE === 'demo' ? 'demo-' : ''}${slug || 'stand'}-${createdAt.slice(0, 10)}.omr.json`;
  const text = JSON.stringify(backup, null, 1);
  const file = new File([text], name, { type: 'application/json' });
  // Chrome am Handy teilt keine .json-Dateien (NotAllowedError), aber Textdateien. Der Inhalt ist derselbe,
  // beim Einlesen zählt nur der Inhalt.
  const shareFile = new File([text], name.replace(/\.omr\.json$/, '.omr.txt'), { type: 'text/plain' });
  const download = () => {
    const url = URL.createObjectURL(file);
    const link = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  let downloaded = false;
  try {
    if (navigator.canShare?.({ files: [shareFile] })) {
      await navigator.share({ files: [shareFile], title: tr('OpenMixedRation Sicherung') });
    } else {
      download();
      downloaded = true;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return; // Teilen abgebrochen
    // Teilen nicht erlaubt: stattdessen als Download speichern
    try { download(); downloaded = true; } catch (err2) {
      update(() => { state.message = tr('Sicherung fehlgeschlagen: {value}', { value: err2 }); });
      return;
    }
  }
  state.lastBackupAt = createdAt;
  try { localStorage.setItem(BACKUP_KEY, createdAt); } catch { /* egal */ }
  store.set(BACKUP_KEY, createdAt).catch(() => {});
  update(() => { state.message = downloaded ? (backup.eventCount === 1 ? tr('Sicherung mit 1 Eintrag unter Downloads gespeichert.') : tr('Sicherung mit {count} Einträgen unter Downloads gespeichert.', { count: backup.eventCount })) : (backup.eventCount === 1 ? tr('Sicherung mit 1 Eintrag gespeichert.') : tr('Sicherung mit {count} Einträgen gespeichert.', { count: backup.eventCount })); });
}

/** @param {File} file */
export async function loadBackup(file) {
  try {
    const { events } = parseBackup(await file.text());
    const conflictsBefore = new Set(masterDataConflicts(state.events).map((c) => c.key));
    const result = mergeEvents(state.events, events);
    assertUsable(result.events, result.added, now());
    // Alles oder nichts: Bricht das Speichern ab, bleibt der bisherige Stand
    if (result.added.length) await store.addEvents(result.added);
    await reloadEvents();
    const s = summarizeImport(result.added);
    const kinds = [
      s.byKind.feeding ? tr('{name} zu Fütterungen', { name: s.byKind.feeding }) : '', s.byKind.stock ? tr('{value} zum Lager', { value: s.byKind.stock }) : '',
      s.byKind.masterData ? tr('{value} Stammdaten', { value: s.byKind.masterData }) : '', s.byKind.other ? tr('{value} sonstige', { value: s.byKind.other }) : '',
    ].filter(Boolean);
    const from = Object.keys(s.byDevice).filter((d) => d !== state.deviceId).map((d) => deviceName(state.master, d));
    let text = s.total
      ? `${tr('Stand empfangen: {count} neu ({kinds})', { count: s.total, kinds: kinds.join(', ') })}${from.length ? ` ${tr('von {list}', { list: from.join(', ') })}` : ''}. ${tr('{count} schon vorhanden.', { count: result.duplicates })}`
      : tr('Stand empfangen: nichts Neues, {value} Einträge schon vorhanden.', { value: result.duplicates });
    if (result.conflicts.length) text += ` ${tr('{count} abweichende Einträge mit gleicher ID nicht übernommen.', { count: result.conflicts.length })}`;
    const newConflicts = masterDataConflicts(state.events).filter((c) => !conflictsBefore.has(c.key)).length;
    if (newConflicts) text += ` ${newConflicts === 1 ? tr('1 Konflikt bei Stammdaten, bitte prüfen.') : tr('{count} Konflikte bei Stammdaten, bitte prüfen.', { count: newConflicts })}`;
    update(() => { state.message = text; });
  } catch (err) {
    update(() => { state.message = err instanceof Error ? err.message : String(err); });
  }
}
