// Ordnerabgleich: gemeinsamer Ordner (z. B. Netzlaufwerk am Stall-PC, Nextcloud, Syncthing), automatisch beim Start,
// kurz nach jeder Änderung und alle zwei Minuten, solange die App offen ist. Der Ordner-Zugriff wird in IndexedDB
// gemerkt. Zusammenführen übernimmt der Kern.

import { tr } from './i18n.js';
import { masterDataConflicts } from '../core/index.js';
import { folderPermission, folderSyncSupported, pickFolder, syncWithFolder } from './folder-sync.js';
import { DATA_MODE, localKey } from './settings.js';
import { confirmDialog } from './dialog.js';
import { BACKUP_KEY, now, reloadEvents, render, renderQuietly, state, storedEvents, update } from './runtime.js';
import * as store from './store.js';

export const FOLDER_KEY = localKey('syncFolder');

export const FOLDER_STATUS_KEY = localKey('syncFolderStatus');

/** @type {{handle:any, permission:'granted'|'prompt'|'denied'|null, running:boolean, lastAt?:string, lastText?:string, error?:string}} */
export const folder = { handle: null, permission: null, running: false };

export let folderTimer = /** @type {any} */ (null);

export let folderAgain = false;

export function scheduleFolderSync(delay = 3000) {
  if (!folder.handle || folder.permission !== 'granted') return;
  clearTimeout(folderTimer);
  folderTimer = setTimeout(() => runFolderSync(false), delay);
}

/** @param {boolean} manual */
export async function runFolderSync(manual) {
  if (!folder.handle) return;
  if (folder.running) { folderAgain = true; return; }
  folder.running = true;
  try {
    folder.permission = await folderPermission(folder.handle, manual);
    if (folder.permission !== 'granted') { if (manual) state.message = tr('Ohne Zugriff auf den Ordner kein Abgleich.'); return; }
    const conflictsBefore = masterDataConflicts(state.events).length;
    const run = await syncWithFolder(folder.handle, { deviceId: state.deviceId, events: storedEvents(), now: now() });
    for (const e of run.plan.toAdd) await store.addEvent(e);
    if (run.plan.toAdd.length) await reloadEvents(); // stößt auch den Abgleich über den Server an
    // Eigene Datei erst nach dem Speichern schreiben, damit sie nie mehr enthält als dieses Gerät sicher hat
    await run.write();
    const at = now();
    folder.lastAt = at;
    folder.error = undefined;
    const errors = run.plan.files.filter((f) => f.error);
    const fromOthers = run.plan.files.filter((f) => f.deviceId && f.deviceId !== state.deviceId).length;
    const newConflicts = masterDataConflicts(state.events).length - conflictsBefore;
    folder.lastText = `${run.plan.toAdd.length ? tr('{count} neu übernommen', { count: run.plan.toAdd.length }) : tr('nichts Neues')} · ${fromOthers === 1 ? tr('1 anderes Gerät im Ordner') : tr('{count} andere Geräte im Ordner', { count: fromOthers })}`
      + `${errors.length ? ` · ${errors.length === 1 ? tr('1 Datei übersprungen:') : tr('{count} Dateien übersprungen:', { count: errors.length })} ${errors.map((f) => f.error).join(' ')}` : ''}`
      + `${run.plan.conflicts ? ` · ${tr('{value} abweichende Einträge nicht übernommen', { value: run.plan.conflicts })}` : ''}`
      + `${newConflicts > 0 ? ` · ${newConflicts === 1 ? tr('1 Konflikt bei Stammdaten, bitte prüfen') : tr('{count} Konflikte bei Stammdaten, bitte prüfen', { count: newConflicts })}` : ''}`;
    // Die Datei im Ordner ist zugleich eine vollständige Sicherung
    state.lastBackupAt = at;
    try { localStorage.setItem(BACKUP_KEY, at); } catch { /* egal */ }
    store.set(BACKUP_KEY, at).catch(() => {});
    store.set(FOLDER_STATUS_KEY, { lastAt: folder.lastAt, lastText: folder.lastText }).catch(() => {});
    if (manual) state.message = tr('Ordnerabgleich: {value}.', { value: folder.lastText });
  } catch (err) {
    folder.error = err instanceof Error ? err.message : String(err);
    if (manual) state.message = tr('Ordnerabgleich fehlgeschlagen: {value}', { value: folder.error });
  } finally {
    folder.running = false;
    if (manual) render(); else renderQuietly();
    if (folderAgain) { folderAgain = false; scheduleFolderSync(1000); }
  }
}

export async function chooseSyncFolder() {
  try {
    const handle = await pickFolder();
    folder.handle = handle;
    folder.permission = await folderPermission(handle, true);
    // Merken für den nächsten Start (falls der Browser das nicht kann, gilt der Ordner nur bis zum Schließen)
    await store.set(FOLDER_KEY, handle).catch(() => {});
    await runFolderSync(true);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    update(() => { state.message = tr('Ordner konnte nicht gewählt werden: {value}', { value: err }); });
  }
}

export async function disconnectSyncFolder() {
  if (!(await confirmDialog(tr('Ordnerabgleich beenden? Die Dateien im Ordner bleiben liegen, die Daten auf diesem Gerät auch.'), { ok: tr('Beenden') }))) return;
  folder.handle = null; folder.permission = null; folder.lastAt = undefined; folder.lastText = undefined;
  await store.set(FOLDER_KEY, undefined);
  await store.set(FOLDER_STATUS_KEY, undefined);
  update(() => { state.message = tr('Ordnerabgleich beendet.'); });
}

export async function initFolderSync() {
  // Demo-Daten nie in einen gemeinsamen Ordner schreiben
  if (!folderSyncSupported() || DATA_MODE === 'demo') return;
  try {
    folder.handle = (await store.get(FOLDER_KEY)) ?? null;
    Object.assign(folder, (await store.get(FOLDER_STATUS_KEY)) ?? {});
    if (!folder.handle) return;
    folder.permission = await folderPermission(folder.handle, false);
    if (folder.permission === 'granted') await runFolderSync(false);
    else renderQuietly();
  } catch (err) {
    folder.error = String(err);
  }
  // Chrome am Handy merkt sich die Ordner-Erlaubnis nicht über ein Neuladen hinaus. Erfragen darf die App sie nur
  // nach einem Tipp: deshalb beim ersten Tipp irgendwo in der App still nachfragen (nicht während einer Beladung
  // und nicht bei Aktionen, die den Tipp selbst brauchen, z. B. Teilen).
  const askOnTap = (/** @type {Event} */ ev) => {
    if (folder.permission !== 'prompt' || !folder.handle || state.active) return;
    const action = /** @type {HTMLElement} */ (ev.target)?.closest?.('[data-action]')?.getAttribute('data-action') ?? '';
    if (/^(backup-|folder-|install)/.test(action)) return;
    document.removeEventListener('click', askOnTap, true);
    folderPermission(folder.handle, true).then((p) => {
      folder.permission = p;
      if (p === 'granted') runFolderSync(false); else render();
    }).catch(() => {});
  };
  document.addEventListener('click', askOnTap, true);
  setInterval(() => { if (document.visibilityState === 'visible') scheduleFolderSync(0); }, 120_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleFolderSync(500); });
}

/** Stand für die Einstellungen */
export function folderInfo() {
  return { supported: folderSyncSupported(), demo: DATA_MODE === 'demo', connected: !!folder.handle, name: folder.handle?.name, permission: folder.permission, running: folder.running,
    lastAt: folder.lastAt, lastText: folder.lastText, error: folder.error };
}
