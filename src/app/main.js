// Einstieg der Oberfläche: Start einer Beladung und Erfassung je Schaufel.
// Rechnet nichts selbst, sondern ruft den Rechenkern auf. Der Zustand einer laufenden Beladung liegt in
// localStorage und IndexedDB und übersteht Neuladen und Neustart.
//
// Aufbau des Ladebildschirms: oben Schritt, Ziel und Balken; unten fest verankert das Dock mit Waagenanzeige,
// zwei festen Knöpfen und dem Ziffernblock. Vorschläge erscheinen als Überlagerung genau über dem Ziffernblock,
// damit nichts springt.

import {
  feedingTargets,
  startLoading,
  addReading,
  scaleBase,
  correctReading,
  undoLastReading,
  completeStep,
  reopenStep,
  startTimer,
  stopTimer,
  reassignToNextStep,
  evaluateLoading,
  readingAmounts,
  summarizeLoading,
  makeEvent,
  buildFeedingCompletedPayload,
  feedingHistory,
  EVENT_TYPES,
  createBackup,
  parseBackup,
  mergeEvents,
  backupStatus,
  projectMasterData,
  activeRation,
  activeEntities,
  masterDataChange,
  validateFeed,
  validateFeedGroup,
  rationsUsingFeed,
  percentToFraction,
  changeDmFraction,
  sessionFeeds,
  feedsInOpenSteps,
  validateRation,
  syncSequence,
  splitStep,
  moveStep,
  removeStep,
  copyRation,
  rationStatus,
  computeStock,
  suggestBatchPrice,
  validateBatch,
  validateDiscard,
  validateStorage,
  validateFeedCategory,
  feedsInCategory,
  chooseBatch,
  openBatches,
  fifoBatch,
  feedingReport,
  periodPreset,
  buildManualFeedingPayload,
  validateManualFeeding,
  stepTargets,
  masterDataConflicts,
  summarizeImport,
  feedRanges,
  perAnimalDay,
  startDefaults,
  mainGroupDmPerAnimalDay,
  dmFromWeights,
  validateDmMeasurement,
  dmHistory,
  dmReminders,
  storageMixFeeds,
  needsWithdrawalChoice,
  withdrawalMode,
  journalEntries,
  filterJournal,
  groupTargets,
  startUnloading,
  addUnloadReading,
  undoLastUnload,
  unloadedShare,
  correctUnloadReading,
  completeUnloadGroup,
  isLastOpenUnloadGroup,
  emptyWagonReading,
  reopenUnloadGroup,
  currentUnloadGroupId,
  orderGroups,
  moveInOrder,
  rationCoGroups,
  canFeedAlone,
  coGroupDmPerAnimal,
  evaluateUnloading,
  unloadAmounts,
  carryOverGroups,
  withOnDemandHours,
  canVoidEntry,
  restConsumers,
  baleBatchStats,
  buildBaleFeedingPayload,
  validateBaleFeeding,
  defaultBaleHours,
  baleBatchesOfFeeding,
  reserveTarget,
  wagonContents,
  restLots,
  restFeeds,
  restFeedId,
  restGroupOf,
  carriedOverEntry,
  validateWagonAction,
  validateRationExtras,
  completeBaleFields,
  loadingTargets,
  compensationOffer,
  compensatedGroupTargets,
  validateSupplementReading,
  supplementUse,
  supplementSummary,
  rationSupplements,
} from '../core/index.js';
import { renderSupplementReadingForm } from './supplement-view.js';
import { renderUnload, renderUnloadSummary, renderCoGroups, renderReserves } from './unload-view.js';
import { bar, toggleBarLabel } from './bar.js';
import { renderBaleFeedingForm, renderBaleCountForm } from './bale-view.js';
import { folderSyncSupported, pickFolder, folderPermission, syncWithFolder } from './folder-sync.js';
import { renderWagonCard, renderWagonStartQuestion, renderWagonForm, renderStoredRests } from './wagon-view.js';
import { renderJournal, renderJournalList, renderEntry } from './journal-view.js';
import { PRESETS } from './report-view.js';
import { renderDmForm, dmResultText, renderDmHistory } from './dm-view.js';
import { renderManualForm, manualSummary, stepTargetText } from './manual-view.js';
import { renderSyncCard, renderConflicts, deviceName } from './sync-view.js';
import { renderWithdrawalQuestion, batchName, renderStockBlock, renderStockTab, renderBatchForm, renderBatchDetail, renderDiscardForm, renderStorageList, renderStorageForm } from './stock-view.js';
import { renderRationList, renderRationForm, renderRationPreview, AMOUNT_UNITS } from './ration-view.js';
import { renderHistory, renderFeedingDetail } from './home.js';
import { TABS, renderNav, renderFab, renderSettings, renderWipe, renderUpdateBar, initInstall, promptInstall, checkForUpdate, applyUpdate } from './shell.js';
import { renderArchive, renderCategoryList, renderCategoryForm, renderMasterMenu, renderEmptyStart, renderFeedList, renderFeedForm, renderGroupList, renderGroupForm } from './masterdata-view.js';
import { demoFeeds, demoRation, buildDemoEvents } from './demo-data.js';
import { DATA_MODE, localKey, themePref, setThemePref, applyTheme, setDataMode } from './settings.js';
import { confirmDialog, voidReasonDialog } from './dialog.js';
import { formatKg, formatPercent, formatTarget, formatReading, parseInput, formatDate, formatStock, devBadge } from './format.js';
import { renderReport } from './report-view.js';
import { uuidv7 } from './ids.js';
import * as store from './store.js';
import { keepScreenOn } from './wakelock.js';

// Schlüssel in localStorage sind im Demo-Modus getrennt (omr-demo-…), siehe settings.js
const ACTIVE_KEY = localKey('activeLoading');
const SETUP_KEY = localKey('lastSetup');
const DEVICE_KEY = 'omr-deviceId';
const BACKUP_KEY = localKey('lastBackupAt');
const SETUP_BY_GROUP_KEY = localKey('setupByGroup');
const SCALE_STEP = 5;
const QUICK_HOURS = [24, 36, 48];

const app = /** @type {HTMLElement} */ (document.getElementById('app'));

// Ration und Futtermittel, mit denen gerade gearbeitet wird: während einer Beladung der beim Start gesicherte
// Stand (Stammdaten-Änderungen wirken erst bei der nächsten Fütterung), sonst die gültige Ration der Gruppe.
/** @type {import('../core/types.js').Ration} */
let ration;
/** @type {Record<string, import('../core/types.js').Feed>} */
let feeds = {};

/**
 * @typedef {Object} Setup
 * @property {number} animalCount
 * @property {number} refusalAllowance
 * @property {number} hours Stunden bis zur nächsten Fütterung
 * @property {'cumulative'|'perStep'} scaleMode
 * @property {number} startReading
 * @property {string} [groupId]
 * @property {string[]} [coGroups] eingeschaltete mitgefütterte Gruppen
 * @property {string[]} [reserves] Gruppen, für die ein Rest mitgeladen wird (Restbeladung)
 */

/**
 * @typedef {Object} Active
 * @property {Setup} setup
 * @property {string} startedAt
 * @property {string} feedingId ID des späteren Ereignisses; macht das Speichern wiederholbar ohne Duplikat
 * @property {import('../core/types.js').Ration} [ration] Stand der Ration beim Start
 * @property {Record<string, import('../core/types.js').Feed>} [feeds] Stand der Futtermittel beim Start
 * @property {string} [groupName]
 * @property {{groupId:string, groupName:string, animalCount:number, refusalAllowance:number}[]} [groups] Hauptgruppe und mitgefütterte Gruppen
 * @property {'load'|'unload'|'unloadDone'} [phase]
 * @property {import('../core/unloading.js').UnloadSession} [unload]
 * @property {ReturnType<typeof carriedOverEntry>[]} [carriedOver] aus dem Wagen übernommener Rest
 * @property {boolean} [unloadDeclined] Frage „Jetzt entladen?“ mit Nein beantwortet
 * @property {import('../core/loading.js').LoadingSession} session
 * @property {{input:string, dismissedCompensation?:string, viewStepId?:string, editingReadingId?:string, editingDmFeedId?:string, selectedFeedId?:string, dismissedReadingId?:string, viewUnloadId?:string, editingUnloadId?:string, dismissedUnloadId?:string}} ui
 */

/**
 * @typedef {null
 *   | {kind:'feeding', id:string, showOriginal?:boolean}
 *   | {kind:'manual', draft:any, problems:string[]}
 *   | {kind:'feeds', showArchived?:boolean}
 *   | {kind:'feed', id?:string, draft:any, problems:string[]}
 *   | {kind:'groups'}
 *   | {kind:'group', id?:string, draft:any, problems:string[]}
 *   | {kind:'rations'}
 *   | {kind:'ration', id?:string, draft:import('../core/types.js').Ration, problems:string[]}
 *   | {kind:'settings'}
 *   | {kind:'conflicts'}
 *   | {kind:'dm', draft:any, problems:string[]}
 *   | {kind:'supplement-reading', draft:any, problems:string[]}
 *   | {kind:'withdrawal', draft:{choice:string}, storageId:string, pending:{payload:any, occurredAt:string}}
 *   | {kind:'categories'}
 *   | {kind:'category', id?:string, draft:any, problems:string[]}
 *   | {kind:'storages'}
 *   | {kind:'storage', id?:string, draft:any, problems:string[]}
 *   | {kind:'batch-new', draft:any, problems:string[]}
 *   | {kind:'batch', id:string, mode?:'inventory'|'price', problems:string[]}
 *   | {kind:'discard', draft:any, problems:string[]}
 *   | {kind:'wagon-start'}
 *   | {kind:'archive'}
 *   | {kind:'entry', id:string}
 *   | {kind:'wipe', draft:{confirm:string}, problems:string[]}
 *   | {kind:'bales', draft:any, problems:string[]}
 *   | {kind:'bale-count', draft:any, problems:string[]}
 *   | {kind:'wagon', draft:{mode:'unload'|'discard'|'store', sourceFeedingId:string, fromStorageId?:string, fmKg?:number, groupId?:string, storageId?:string, reason?:string}, problems:string[]}} View
 */

/**
 * @type {{active: Active|null, setup: Setup, message: string, events: import('../core/events.js').OmrEvent[],
 *   master: import('../core/masterdata.js').MasterData, deviceId: string, lastBackupAt?: string, view: View}}
 */
const state = {
  /** @type {import('./shell.js').TabKey} */
  tab: 'feed',
  fabOpen: false,
  showEmptyBatches: false,
  /** Starteinstellungen je Gruppe, auch ohne gestartete Fütterung gemerkt @type {Record<string, {animalCount:number, refusalAllowance:number, hours:number, scaleMode:string}>} */
  setupByGroup: {},
  /** @type {'list'|'report'|'journal'} */
  historyMode: 'list',
  /** @type {{categories:string[], preset?:string, from:string, to:string, deviceId:string, q:string, limit:number}} */
  journal: { categories: [], preset: '30d', from: '', to: '', deviceId: '', q: '', limit: 150 },
  /** @type {{preset?:string, from:string, to:string, groupId:string, selectedDay?:string}} */
  report: { preset: '30d', from: '', to: '', groupId: '' },
  /** @type {null | {version:string, assets:string[], newer:boolean}} */
  update: null,
  updateText: '',
  active: null,
  master: projectMasterData([]),
  setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24, scaleMode: 'cumulative', startReading: 0 },
  message: '',
  events: [],
  deviceId: '',
  lastBackupAt: undefined,
  view: null,
};

/** @param {unknown} text */
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const now = () => new Date().toISOString();
const clockText = (date) =>
  new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(date);

/** Heutiges Datum in Europe/Berlin als YYYY-MM-DD */
const todayLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

/** Ereignisse neu laden und Stammdaten daraus berechnen */
async function reloadEvents() {
  state.events = await store.allEvents();
  state.master = projectMasterData(state.events);
  scheduleFolderSync();
}

// ---------- Ordnerabgleich ----------
// Gemeinsamer Ordner (z. B. Netzlaufwerk am Stall-PC, Nextcloud, Syncthing): automatisch beim Start, kurz nach jeder
// Änderung und alle zwei Minuten, solange die App offen ist. Der Ordner-Zugriff wird in IndexedDB gemerkt.
const FOLDER_KEY = localKey('syncFolder');
const FOLDER_STATUS_KEY = localKey('syncFolderStatus');
/** @type {{handle:any, permission:'granted'|'prompt'|'denied'|null, running:boolean, lastAt?:string, lastText?:string, error?:string}} */
const folder = { handle: null, permission: null, running: false };
let folderTimer = /** @type {any} */ (null);
let folderAgain = false;

function scheduleFolderSync(delay = 3000) {
  if (!folder.handle || folder.permission !== 'granted') return;
  clearTimeout(folderTimer);
  folderTimer = setTimeout(() => runFolderSync(false), delay);
}

/** @param {boolean} manual */
async function runFolderSync(manual) {
  if (!folder.handle) return;
  if (folder.running) { folderAgain = true; return; }
  folder.running = true;
  try {
    folder.permission = await folderPermission(folder.handle, manual);
    if (folder.permission !== 'granted') { if (manual) state.message = 'Ohne Zugriff auf den Ordner kein Abgleich.'; return; }
    const conflictsBefore = masterDataConflicts(state.events).length;
    const run = await syncWithFolder(folder.handle, { deviceId: state.deviceId, events: state.events, now: now() });
    for (const e of run.plan.toAdd) await store.addEvent(e);
    if (run.plan.toAdd.length) { state.events = await store.allEvents(); state.master = projectMasterData(state.events); }
    // Eigene Datei erst nach dem Speichern schreiben, damit sie nie mehr enthält als dieses Gerät sicher hat
    await run.write();
    const at = now();
    folder.lastAt = at;
    folder.error = undefined;
    const errors = run.plan.files.filter((f) => f.error);
    const fromOthers = run.plan.files.filter((f) => f.deviceId && f.deviceId !== state.deviceId).length;
    const newConflicts = masterDataConflicts(state.events).length - conflictsBefore;
    folder.lastText = `${run.plan.toAdd.length ? `${run.plan.toAdd.length} neu übernommen` : 'nichts Neues'} · ${fromOthers} ${fromOthers === 1 ? 'anderes Gerät' : 'andere Geräte'} im Ordner`
      + `${errors.length ? ` · ${errors.length} ${errors.length === 1 ? 'Datei' : 'Dateien'} übersprungen: ${errors.map((f) => f.error).join(' ')}` : ''}`
      + `${run.plan.conflicts ? ` · ${run.plan.conflicts} abweichende Einträge nicht übernommen` : ''}`
      + `${newConflicts > 0 ? ` · ${newConflicts} ${newConflicts === 1 ? 'Konflikt' : 'Konflikte'} bei Stammdaten, bitte prüfen` : ''}`;
    // Die Datei im Ordner ist zugleich eine vollständige Sicherung
    state.lastBackupAt = at;
    try { localStorage.setItem(BACKUP_KEY, at); } catch { /* egal */ }
    store.set(BACKUP_KEY, at).catch(() => {});
    store.set(FOLDER_STATUS_KEY, { lastAt: folder.lastAt, lastText: folder.lastText }).catch(() => {});
    if (manual) state.message = `Ordnerabgleich: ${folder.lastText}.`;
  } catch (err) {
    folder.error = err instanceof Error ? err.message : String(err);
    if (manual) state.message = `Ordnerabgleich fehlgeschlagen: ${folder.error}`;
  } finally {
    folder.running = false;
    render();
    if (folderAgain) { folderAgain = false; scheduleFolderSync(1000); }
  }
}

async function chooseSyncFolder() {
  try {
    const handle = await pickFolder();
    folder.handle = handle;
    folder.permission = await folderPermission(handle, true);
    // Merken für den nächsten Start (falls der Browser das nicht kann, gilt der Ordner nur bis zum Schließen)
    await store.set(FOLDER_KEY, handle).catch(() => {});
    await runFolderSync(true);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    update(() => { state.message = `Ordner konnte nicht gewählt werden: ${err}`; });
  }
}

async function disconnectSyncFolder() {
  if (!(await confirmDialog('Ordnerabgleich beenden? Die Dateien im Ordner bleiben liegen, die Daten auf diesem Gerät auch.', { ok: 'Beenden' }))) return;
  folder.handle = null; folder.permission = null; folder.lastAt = undefined; folder.lastText = undefined;
  await store.set(FOLDER_KEY, undefined);
  await store.set(FOLDER_STATUS_KEY, undefined);
  update(() => { state.message = 'Ordnerabgleich beendet.'; });
}

async function initFolderSync() {
  // Demo-Daten nie in einen gemeinsamen Ordner schreiben
  if (!folderSyncSupported() || DATA_MODE === 'demo') return;
  try {
    folder.handle = (await store.get(FOLDER_KEY)) ?? null;
    Object.assign(folder, (await store.get(FOLDER_STATUS_KEY)) ?? {});
    if (!folder.handle) return;
    folder.permission = await folderPermission(folder.handle, false);
    if (folder.permission === 'granted') await runFolderSync(false);
    else render();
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
function folderInfo() {
  return { supported: folderSyncSupported(), demo: DATA_MODE === 'demo', connected: !!folder.handle, name: folder.handle?.name, permission: folder.permission, running: folder.running,
    lastAt: folder.lastAt, lastText: folder.lastText, error: folder.error };
}

/** @param {string} groupId */
const rationOfGroup = (groupId) => activeRation(state.master.ration, groupId, todayLocal());

/** Vorgaben aus Gruppe und Ration in die Starteinstellungen übernehmen (Regeln in startDefaults) @param {string} groupId */
function applyGroupDefaults(groupId) {
  const s = state.setup;
  rememberGroupSetup();
  const r = rationOfGroup(groupId);
  const coGroupIds = r ? activeEntities(state.master.feedGroup).filter((g) => g.id !== groupId && rationOfGroup(g.id)?.id === r.id).map((g) => g.id) : [];
  const d = startDefaults({ group: state.master.feedGroup[groupId], ration: r, last: lastFeedingOf(groupId), saved: state.setupByGroup[groupId], coGroupIds });
  Object.assign(s, { groupId, animalCount: d.animalCount, refusalAllowance: d.refusalAllowance, hours: d.hours, scaleMode: d.scaleMode ?? s.scaleMode, coGroups: d.coGroups });
}

/** Aktuelle Starteinstellungen für die gewählte Gruppe merken */
function rememberGroupSetup() {
  const s = state.setup;
  if (!s.groupId) return;
  state.setupByGroup[s.groupId] = { animalCount: s.animalCount, refusalAllowance: s.refusalAllowance, hours: s.hours, scaleMode: s.scaleMode, coGroups: s.coGroups ?? [] };
}

/** Gültige Fassung der letzten nicht stornierten Fütterung einer Gruppe @param {string} groupId */
function lastFeedingOf(groupId) {
  return feedingHistory(state.events).find((h) => !h.voided && h.payload.groupId === groupId)?.payload;
}

/** Arbeitsstand (ration, feeds) festlegen; vor jedem Zeichnen und jeder Aktion */
function syncContext() {
  const a = state.active;
  if (a) {
    // Ältere laufende Beladungen ohne gesicherten Stand liefen mit den Beispieldaten
    ration = a.ration ?? demoRation;
    feeds = sessionFeeds(a.session, a.feeds ?? demoFeeds);
    return;
  }
  feeds = allFeeds();
  // Gruppen „Ballen nach Bedarf“ haben keine Beladung
  const groups = activeEntities(state.master.feedGroup).filter((g) => /** @type {any} */ (g).feedingMode !== 'onDemand');
  const sel = state.setup.groupId ? rationOfGroup(state.setup.groupId) : undefined;
  if (!groups.some((g) => g.id === state.setup.groupId) || (sel && !canFeedAlone(sel, /** @type {string} */ (state.setup.groupId)))) {
    // Bevorzugt die Hauptgruppe einer Ration, nicht eine mitgefütterte Gruppe
    const alone = (/** @type {any} */ g) => { const r = rationOfGroup(g.id); return !!r && canFeedAlone(r, g.id); };
    const first = groups.find((g) => alone(g) && rationOfGroup(g.id)?.groupId === g.id) ?? groups.find(alone) ?? groups.find((g) => !rationOfGroup(g.id));
    if (first) applyGroupDefaults(first.id);
    else state.setup.groupId = undefined;
  }
  ration = /** @type {any} */ (state.setup.groupId ? rationOfGroup(state.setup.groupId) : undefined);
}

/** @param {string} itemId @param {string} [feedId] */
function itemLabel(itemId, feedId) {
  const item = ration.items.find((i) => i.id === itemId);
  if (!item) return itemId;
  if (item.kind === 'feed') return feeds[item.feedId].name;
  if (feedId) return feeds[feedId]?.name ?? feedId;
  return `${state.master.feedCategory[item.categoryId]?.name ?? 'Kategorie'} (frei)`;
}

/**
 * Soll der Beladung; mit mitgefütterten Gruppen die Summe aller Gruppen.
 * @param {Setup} setup @param {{groupId:string, animalCount:number, refusalAllowance:number}[]} [groups]
 */
function targetsFor(setup, groups) {
  if (groups?.length) return groupTargets(ration, feeds, groups, setup.hours).total;
  return feedingTargets(ration, feeds, { animalCount: setup.animalCount, refusalAllowance: setup.refusalAllowance, hours: setup.hours });
}

/**
 * Neue Beladung beginnen. Ein übernommener Rest liegt schon im Wagen: Bei der einfachen Waage beginnt die Beladung
 * bei seinem Gewicht.
 * @param {ReturnType<typeof carriedOverEntry>[]} carriedOver
 */
function startNewLoading(carriedOver, asRestLoad = false) {
  const s = state.setup;
  if (!ration) throw new Error('Keine gültige Ration');
  window.scrollTo(0, 0);
  const groups = setupGroups();
  const carried = carriedOver.reduce((x, c) => x + c.fmKg, 0);
  const startReading = s.scaleMode === 'cumulative' && carried > 0 ? Math.round(carried * 10) / 10 : s.startReading;
  state.active = { setup: { ...s, startReading }, groups, phase: 'load', ration: structuredClone(ration), feeds: structuredClone(feeds), groupName: state.master.feedGroup[s.groupId ?? '']?.name, startedAt: now(), feedingId: uuidv7(),
    session: startLoading({ scaleMode: s.scaleMode, startReading, scaleStep: SCALE_STEP }), ui: { input: '' }, ...(carriedOver.length ? { carriedOver } : {}) };
  // Rest im Wagen als Restbeladung: liegt schon im Wagen, also gleich als Waagenstand im passenden Schritt eintragen
  if (asRestLoad) {
    const a = state.active;
    for (const w of wagonContents(state.events)) {
      const item = ration.items.find((i) => i.kind === 'feed' && i.feedId === restFeedId(w.groupId ?? ''));
      const step = item && ration.sequence.steps.find((st) => st.kind === 'load' && st.itemId === item.id);
      if (!step) continue;
      const base = scaleBase(a.session, step.id);
      a.session = addReading(a.session, ration, { id: uuidv7(), value: Math.round((base + w.fmKg) * 10) / 10, at: now(), stepId: step.id, kind: 'scale' });
    }
  }
  keepScreenOn(true);
  updateAnimalCounts(groups);
}

/** Alle Reste verwerfen, dann die Beladung beginnen */
async function discardAllAndStart() {
  try {
    for (const w of wagonContents(state.events)) await recordEvent(EVENT_TYPES.wagonDiscarded, { sourceFeedingId: w.sourceFeedingId, fmKg: w.fmKg, reason: 'Rest im Wagen' });
    update(() => { startNewLoading([]); goBack(); });
  } catch (err) {
    update(() => { state.message = `Verwerfen fehlgeschlagen: ${err}`; });
  }
}

/** Zwischenlager anlegen (aus dem Formular „Rest ins Zwischenlager“) */
async function createTemporaryStorage() {
  try {
    const id = uuidv7();
    await saveMasterData('storage', undefined, { id, name: 'Zwischenlager', kind: 'temporary' });
    await reloadEvents();
    update(() => { const v = state.view; if (v?.kind === 'wagon') v.draft.storageId = id; });
  } catch (err) {
    update(() => { state.message = `Zwischenlager konnte nicht angelegt werden: ${err}`; });
  }
}

/** Ballen werden in Lagern der Art „Ballenlager“ gezählt (Stückzahl anderswo, z. B. Säcke, bleibt nur Stückzahl) @param {string} storageId */
const isBaleStorage = (storageId) => state.master.storage[storageId]?.kind === 'bales';

/** Ballen-Statistik nur für Ballenlager */
function baleStats() {
  return Object.fromEntries(Object.entries(baleBatchStats(state.events)).filter(([, s]) => isBaleStorage(s.storageId)));
}

/** Offene Ballen-Chargen mit Anzahl und Gewicht */
function baleBatchInfos() {
  const stats = baleBatchStats(state.events);
  const stock = currentStock();
  return Object.values(stats).filter((s) => isBaleStorage(s.storageId) && s.remainingCount > 0 && stock.batches[s.batchId] && !stock.batches[s.batchId].empty)
    .map((s) => ({ ...s, name: batchName(stock.batches[s.batchId], state.master), storageName: state.master.storage[s.storageId]?.name ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Tierzahl und Stunden-Vorschlag für eine Gruppe @param {string} groupId */
function baleGroupDefaults(groupId) {
  return { groupId, animalCount: state.master.feedGroup[groupId]?.animalCount, hours: defaultBaleHours(state.events, groupId, now()) };
}

/** Startseite: Gruppen „Ballen nach Bedarf“ mit letzter Vorlage und wie lange sie schon läuft */
function renderOnDemandCard() {
  const groups = onDemandGroups();
  if (!groups.length) return '';
  const history = feedingHistory(state.events).filter((h) => !h.voided);
  // Gruppen mit derselben letzten Vorlage zusammenfassen: eine Zeile je Vorlage
  /** @type {Map<string, {last:any, names:string[]}>} */
  const byLast = new Map();
  for (const g of groups) {
    const last = history.find((h) => (h.payload.groups ?? [{ groupId: h.payload.groupId }]).some((/** @type {any} */ x) => x.groupId === g.id));
    const key = last?.event.id ?? '';
    const x = byLast.get(key) ?? { last, names: [] };
    x.names.push(g.name);
    byLast.set(key, x);
  }
  const fmt = (/** @type {string} */ iso) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(iso));
  const lines = [...byLast.values()].map(({ last, names }) => {
    const when = last ? `${fmt(last.event.occurredAt)} · seit ${Math.round((Date.now() - Date.parse(last.event.occurredAt)) / 3600_000)} h` : 'noch keine Vorlage';
    return `<span class="od-line"><strong>${esc(names.join(', '))}</strong> <span class="muted">${esc(when)}</span></span>`;
  }).join('');
  return `<section class="card od-card">
    <div class="od-head"><h2>Ballen nach Bedarf</h2><button class="primary" data-action="start-bales">Vorlegen</button></div>
    <div class="od-lines small">${lines}</div>
  </section>`;
}

/** Gruppen, die nach Bedarf mit Ballen gefüttert werden */
const onDemandGroups = () => activeEntities(state.master.feedGroup).filter((g) => /** @type {any} */ (g).feedingMode === 'onDemand');

function newBaleDraft(/** @type {string[]|undefined} */ groupIds) {
  // Vorschlag: die Gruppen der letzten Vorlage nach Bedarf, sonst alle Gruppen „nach Bedarf“
  const last = feedingHistory(state.events).find((h) => !h.voided && h.payload.openEnded)?.payload;
  const active = new Set(activeEntities(state.master.feedGroup).map((g) => g.id));
  const fromLast = (last?.groups ?? []).map((/** @type {any} */ g) => g.groupId).filter((/** @type {string} */ g) => active.has(g));
  const ids = groupIds ?? (fromLast.length ? fromLast : onDemandGroups().map((g) => g.id));
  return { groupIds: ids, animals: {}, date: todayLocal(), time: hhmm(), counts: {}, weights: {}, discards: {} };
}

async function saveBaleFeeding() {
  const v = state.view;
  if (v?.kind !== 'bales') return;
  const d = v.draft;
  const infos = baleBatchInfos();
  const stock = currentStock();
  const feedOf = (/** @type {string} */ id) => stock.batches[id]?.feedId ?? '';
  const kgOf = (/** @type {any} */ b) => d.weights[b.batchId] ?? b.kgPerBale;
  const lines = infos.filter((b) => (d.counts[b.batchId] ?? 0) > 0).map((b) => {
    const feed = state.master.feed[feedOf(b.batchId)];
    return { batchId: b.batchId, feedId: feedOf(b.batchId), name: feed?.name ?? '', dmFraction: stock.batches[b.batchId]?.dmFraction ?? feed?.dmFraction ?? 0,
      count: d.counts[b.batchId], kgPerBale: kgOf(b), discardFmKg: d.discards[b.batchId] ?? 0 };
  });
  const groups = d.groupIds.filter((/** @type {string} */ id) => state.master.feedGroup[id]).map((/** @type {string} */ id) => ({ groupId: id, groupName: state.master.feedGroup[id].name, animalCount: d.animals[id] ?? state.master.feedGroup[id].animalCount }));
  const input = { groups, lines };
  const problems = validateBaleFeeding(input);
  for (const b of infos) if ((d.counts[b.batchId] ?? 0) > b.remainingCount + 1e-9) problems.push(`${b.name}: Es sind nur noch ${String(b.remainingCount).replace('.', ',')} Ballen übrig.`);
  if (lines.some((l) => !(l.kgPerBale > 0))) problems.push('Bitte das Ballengewicht angeben.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') || !/^\d{2}:\d{2}$/.test(d.time ?? '')) problems.push('Bitte Datum und Uhrzeit angeben.');
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  try {
    const completedAt = new Date(`${d.date}T${d.time}:00`).toISOString();
    const at = now();
    const feedingId = uuidv7();
    const add = (/** @type {string} */ type, /** @type {any} */ payload, id = uuidv7()) => store.addEvent(makeEvent({ id, type, deviceId: state.deviceId, occurredAt: completedAt, recordedAt: at, payload }));
    // Geändertes Ballengewicht gilt für die Charge
    for (const l of lines) {
      const info = infos.find((b) => b.batchId === l.batchId);
      if (info && d.weights[l.batchId] !== undefined && Math.abs(d.weights[l.batchId] - info.kgPerBale) > 0.5) await add(EVENT_TYPES.batchBaleWeightSet, { batchId: l.batchId, kgPerBale: d.weights[l.batchId] });
    }
    const payload = buildBaleFeedingPayload({ ...input, completedAt, newId: uuidv7 });
    await add(EVENT_TYPES.feedingCompleted, payload, feedingId);
    for (const l of lines) if (l.discardFmKg > 0) await add(EVENT_TYPES.discardRecorded, { batchId: l.batchId, feedId: l.feedId, fmKg: l.discardFmKg, reason: 'Verwurf beim Vorlegen', feedingId });
    await reloadEvents();
    const fed = lines.reduce((x, l) => x + l.count, 0);
    update(() => { state.message = `${String(fed).replace('.', ',')} Ballen vorgelegt (${groups.map((g) => g.groupName).join(', ')}).`; goBack(); });
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err}`; });
  }
}

async function saveBaleCount() {
  const v = state.view;
  if (v?.kind !== 'bale-count') return;
  try {
    for (const l of v.draft.lines) {
      if (!(l.fed > 0 || l.disc > 0)) continue;
      await recordEvent(EVENT_TYPES.balesCounted, { feedingId: v.draft.feedingId, batchId: l.batchId, fedCount: l.fed, discardedCount: l.disc, fmKg: l.fmKg });
    }
    update(() => { state.message = 'Ballen gezählt.'; goBack(); });
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err}`; });
  }
}

/** Lager vom Typ Zwischenlager */
const temporaryStorages = () => activeEntities(state.master.storage).filter((st) => st.kind === 'temporary');

/** Rest entladen oder verwerfen speichern */
async function saveWagonAction() {
  const v = state.view;
  if (v?.kind !== 'wagon') return;
  const d = v.draft;
  const rest = restLots(state.events).find((w) => w.sourceFeedingId === d.sourceFeedingId && (w.storageId ?? '') === (d.fromStorageId ?? ''));
  if (!rest) return update(() => { v.problems = ['Dieser Rest ist nicht mehr da.']; });
  const fmKg = Number(d.fmKg);
  const problems = validateWagonAction(rest, d.mode === 'unload' ? { fmKg, groupId: d.groupId ?? '' } : { fmKg });
  if (d.mode === 'store' && !d.storageId) problems.push('Bitte ein Zwischenlager wählen.');
  if (problems.length) return update(() => { v.problems = problems; });
  // „Alles“ eingegeben (gerundet angezeigt): genau den Rest buchen
  const amount = Math.abs(fmKg - rest.fmKg) < 0.5 ? rest.fmKg : fmKg;
  try {
    const from = d.fromStorageId ? { storageId: d.fromStorageId } : {};
    if (d.mode === 'unload') {
      const g = state.master.feedGroup[d.groupId ?? ''];
      await recordEvent(EVENT_TYPES.wagonUnloaded, { sourceFeedingId: rest.sourceFeedingId, ...from, groupId: d.groupId, groupName: g?.name, animalCount: g?.animalCount ?? 0, fmKg: amount });
    } else if (d.mode === 'store') {
      await recordEvent(EVENT_TYPES.wagonStored, { sourceFeedingId: rest.sourceFeedingId, storageId: d.storageId, fmKg: amount });
    } else {
      await recordEvent(EVENT_TYPES.wagonDiscarded, { sourceFeedingId: rest.sourceFeedingId, ...from, fmKg: amount, reason: d.reason?.trim() || undefined });
    }
    const text = d.mode === 'unload' ? `${formatKg(amount)} Rest bei ${state.master.feedGroup[d.groupId ?? '']?.name ?? ''} entladen.`
      : d.mode === 'store' ? `${formatKg(amount)} Rest ins ${state.master.storage[d.storageId ?? '']?.name ?? 'Zwischenlager'} gebracht.` : `${formatKg(amount)} Rest verworfen.`;
    update(() => { state.message = text; goBack(); });
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err}`; });
  }
}

/** Entladereihenfolge auf dem Startbildschirm: eingeklappt eine Zeile, aufgeklappt mit Pfeilen @param {{groupId:string, groupName:string}[]} sg */
function unloadOrderHtml(sg) {
  const ordered = inUnloadOrder(sg).filter((g) => !g.reserve);
  const open = /** @type {any} */ (state).unloadOrderOpen;
  const summary = ordered.map((g) => esc(g.groupName)).join(' → ');
  if (!open) return `<button class="link unload-order" data-action="toggle-unload-order">Entladen: ${summary} <span aria-hidden="true">▾</span></button>`;
  const rows = ordered.map((g, i) => `<li><span>${i + 1}. ${esc(g.groupName)}</span>
      <span class="order-btns"><button data-action="unload-move" data-group="${esc(g.groupId)}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="${esc(g.groupName)} früher">↑</button>
      <button data-action="unload-move" data-group="${esc(g.groupId)}" data-dir="1" ${i === ordered.length - 1 ? 'disabled' : ''} aria-label="${esc(g.groupName)} später">↓</button></span></li>`).join('');
  return `<div class="field unload-order"><button class="link" data-action="toggle-unload-order">Entladereihenfolge <span aria-hidden="true">▴</span></button>
    <ol class="order-list">${rows}</ol><p class="muted small">Gilt als Standard für ${esc(sg[0].groupName)}. Beim Entladen kann man jederzeit eine andere Gruppe antippen.</p></div>`;
}

/** Neue Entladereihenfolge bei der Hauptgruppe speichern @param {string} groupId @param {-1|1} dir */
function moveUnloadGroup(groupId, dir) {
  const sg = setupGroups().filter((g) => !(/** @type {any} */ (g).reserve));
  const order = moveInOrder(inUnloadOrder(sg).map((g) => g.groupId), groupId, dir);
  const main = state.master.feedGroup[sg[0].groupId];
  if (!main) return;
  // Bisher gespeicherte, gerade nicht gewählte Gruppen hinten behalten
  const keep = (main.unloadOrder ?? []).filter((/** @type {string} */ g) => !order.includes(g));
  saveMasterData('feedGroup', main, { ...main, unloadOrder: [...order, ...keep] })
    .then(reloadEvents).then(() => render())
    .catch((err) => update(() => { state.message = `Reihenfolge konnte nicht gespeichert werden: ${err}`; }));
}

/** Gruppen für die Auswahl auf dem Startbildschirm: ohne Gruppen, die nur mitgefüttert werden */
function startGroups() {
  return activeEntities(state.master.feedGroup).filter((g) => /** @type {any} */ (g).feedingMode !== 'onDemand')
    .filter((g) => { const r = rationOfGroup(g.id); return !r || canFeedAlone(r, g.id) || g.id === state.setup.groupId; });
}

/** Gruppen, die dieselbe (heute gültige) Ration wie die gewählte Gruppe bekommen */
function coGroupCandidates() {
  if (!ration) return [];
  return activeEntities(state.master.feedGroup).filter((g) => g.id !== state.setup.groupId && rationOfGroup(g.id)?.id === ration.id);
}

/** Einstellungen einer mitgefütterten Gruppe (gemerkt oder aus Gruppe und Ration) @param {string} groupId */
function coGroupValues(groupId) {
  const saved = state.setupByGroup[groupId];
  return {
    animalCount: saved?.animalCount ?? state.master.feedGroup[groupId]?.animalCount ?? 0,
    // Die Menge einer mitgefütterten Gruppe ist schon die vorgelegte Menge: ohne Zuschlag, außer man stellt einen ein
    refusalAllowance: saved?.refusalAllowance ?? 0,
  };
}

/** Hauptgruppe und eingeschaltete mitgefütterte Gruppen für die nächste Beladung */
function setupGroups() {
  const s = state.setup;
  const main = { groupId: s.groupId ?? '', groupName: state.master.feedGroup[s.groupId ?? '']?.name ?? '', animalCount: s.animalCount, refusalAllowance: s.refusalAllowance };
  const ids = coGroupCandidates().map((g) => g.id).filter((id) => (s.coGroups ?? []).includes(id));
  const reserves = reserveCandidates().filter((r) => (s.reserves ?? []).includes(r.groupId))
    .map((r) => ({ groupId: r.groupId, groupName: r.groupName, reserveDmKg: r.dmKg, reserve: true }));
  return [main, ...ids.map((id) => ({ groupId: id, groupName: state.master.feedGroup[id]?.name ?? '', ...coGroupValues(id) })), ...reserves];
}

/**
 * Gruppen, die den Rest dieser Mischung als Restbeladung bekommen (z. B. Trockensteher), mit ihrer geplanten Menge
 * für die nächste Fütterung (Tierzahl aus den Stammdaten).
 */
function reserveCandidates() {
  const main = state.setup.groupId;
  if (!main) return [];
  const all = allFeeds();
  return restConsumers(state.master.ration, state.master.feedGroup, main, todayLocal()).map((c) => {
    const g = state.master.feedGroup[c.groupId];
    let t = { fmKg: 0, dmKg: 0 };
    try { t = reserveTarget(state.master.ration[c.rationId], all, c.itemId, { animalCount: g?.animalCount ?? 0 }); } catch { /* ohne TS-Gehalt keine Menge */ }
    return { groupId: c.groupId, groupName: g?.name ?? '', fmKg: t.fmKg, dmKg: t.dmKg };
  }).filter((r) => r.dmKg > 0);
}

/**
 * Anteil der Hauptgruppe am Soll der Beladung (1 ohne mitgefütterte Gruppen).
 * @param {{groupId:string, animalCount:number, refusalAllowance:number}[] | undefined} groups @param {number} hours
 */
function mainGroupShare(groups, hours) {
  if (!groups || groups.length < 2 || !ration) return 1;
  const gt = groupTargets(ration, feeds, groups, hours);
  return gt.total.totalFmKg > 0 ? gt.groups[0].targetFmKg / gt.total.totalFmKg : 1;
}

/** Geänderte Tierzahlen beim Start in die Stammdaten der Gruppen übernehmen @param {{groupId:string, animalCount:number}[]} groups */
function updateAnimalCounts(groups) {
  const changes = groups.filter((g) => { const m = state.master.feedGroup[g.groupId]; return m && !(/** @type {any} */ (g).reserve) && Number.isFinite(g.animalCount) && m.animalCount !== g.animalCount; });
  if (!changes.length) return;
  (async () => {
    for (const g of changes) { const before = state.master.feedGroup[g.groupId]; await saveMasterData('feedGroup', before, { ...before, animalCount: g.animalCount }); }
    await reloadEvents();
  })().catch((err) => update(() => { state.message = `Tierzahl konnte nicht in den Stammdaten gespeichert werden: ${err}`; }));
}

/**
 * Waagenstand nach dem Laden (einfache Waage): letzter Waagenstand plus danach direkt zugegebene Mengen.
 * @param {Active} a
 */
function scaleAfterLoading(a) {
  const amounts = readingAmounts(a.session);
  let scale = a.session.startReading ?? 0;
  for (const r of a.session.readings) {
    if (r.kind === 'direct') scale += amounts.get(r.id) ?? 0;
    else scale = r.value;
  }
  return scale;
}

/** Entladereihenfolge der Hauptgruppe (Stammdaten) auf diese Gruppen anwenden @param {{groupId:string}[]} groups */
function inUnloadOrder(groups) {
  const order = orderGroups(groups.map((g) => g.groupId), state.master.feedGroup[groups[0]?.groupId ?? '']?.unloadOrder);
  return order.map((id) => /** @type {any} */ (groups.find((g) => g.groupId === id)));
}

/** Entladen beginnen (oder fortsetzen, wenn schon begonnen) @param {Active} a */
function beginUnloading(a) {
  if (!a.unload) {
    const lt = loadTargets(a);
    const sum = summarizeLoading(evaluate(a).e, lt);
    const groups = a.groups?.length ? a.groups : [{ groupId: a.setup.groupId ?? '', groupName: a.groupName ?? '', animalCount: a.setup.animalCount, refusalAllowance: a.setup.refusalAllowance }];
    const gt0 = groupTargets(ration, feeds, groups, a.setup.hours);
    // Ausgleich einer Fehlbeladung: das Mehr an die Hauptgruppe oder als Rest im Wagen
    const gt = { ...gt0, groups: compensatedGroupTargets(gt0.groups, /** @type {any} */ (lt).adjustment?.extraFmKg ?? 0, /** @type {any} */ (a.session).adjust?.unloadMode) };
    const carried = (a.carriedOver ?? []).reduce((x, c) => x + c.fmKg, 0);
    a.unload = startUnloading({ scaleMode: a.setup.scaleMode, startReading: a.setup.scaleMode === 'cumulative' ? scaleAfterLoading(a) : 0, loadedFmKg: sum.total.actualFmKg + carried,
      groups: [...inUnloadOrder(gt.groups.filter((g) => !g.reserve)), ...gt.groups.filter((g) => g.reserve)].map((g) => ({ groupId: g.groupId, targetFmKg: g.targetFmKg, ...(g.reserve ? { reserve: true } : {}) })) });
    a.groups = groups;
  }
  a.phase = 'unload';
  a.ui = { input: '' };
  window.scrollTo(0, 0);
}

/** Entladen anzeigen: Chips je Gruppe wie die Ladeschritte, danach Σ */
function renderUnloadPhase() {
  const a = /** @type {Active} */ (state.active);
  const u = /** @type {import('../core/unloading.js').UnloadSession} */ (a.unload);
  const evAll = evaluateUnloading(u, 0.05, SCALE_STEP);
  // Reserven (Rest für andere Gruppen) werden nicht entladen: keine Chips, nur der Hinweis
  const ev = { ...evAll, groups: evAll.groups.filter((g) => !g.reserve) };
  const reserves = evAll.groups.filter((g) => g.reserve);
  const info = Object.fromEntries((a.groups ?? []).map((g) => [g.groupId, { groupName: g.groupName || state.master.feedGroup[g.groupId]?.name || '?', animalCount: g.animalCount }]));
  const names = { ...Object.fromEntries(Object.entries(info).map(([k, v]) => [k, v.groupName])), '@extra': 'den Rest (Ausgleich)' };
  const current = currentUnloadGroupId(u);
  const shownId = a.ui.viewUnloadId ?? current;
  const summary = a.phase === 'unloadDone' || shownId === 'Σ' || !shownId;
  const chips = ev.groups.map((g, i) => `<button class="chip ${!summary && g.groupId === shownId ? 'current' : ''} ${g.done ? 'done' : ''}" data-action="view-unload" data-group="${esc(g.groupId)}" aria-label="${esc(names[g.groupId] ?? '')}">${g.done ? '✓' : i + 1}</button>`).join('');
  const nav = `<nav class="chips"><button class="chip" data-action="back-to-load" aria-label="Zurück zur Beladung">←</button>${chips}
    <button class="chip ${summary ? 'current' : ''}" data-action="view-unload" data-group="Σ" aria-label="Übersicht Entladen">Σ</button></nav>`;
  const msg = state.message ? `<p class="message">${esc(state.message)}</p>` : '';
  if (summary) {
    document.body.classList.remove('with-dock');
    const sum = summarizeLoading(evaluate(a).e, loadTargets(a));
    const dmFraction = sum.total.actualFmKg > 0 ? sum.total.actualDmKg / sum.total.actualFmKg : 0;
    const share = u.readings.length ? unloadedShare(evAll, a.groups?.[0]?.groupId ?? '') ?? undefined : undefined;
    const loadSummary = renderSummary(evaluate(a).e, loadTargets(a), { buttons: false, share }).replace('<h2>Übersicht</h2>', '<h2>Beladen</h2>');
    return nav + msg + loadSummary + renderUnloadSummary(ev, { groups: info, dmFraction, hours: a.setup.hours, open: !!current, reserves: reserves.map((g) => ({ name: names[g.groupId] ?? '', fmKg: g.targetFmKg })) });
  }
  document.body.classList.add('with-dock');
  const { body, dock } = renderUnload(ev, { names, shownId, input: a.ui.input, editingId: a.ui.editingUnloadId, dismissedId: a.ui.dismissedUnloadId,
    scaleMode: u.scaleMode, readings: u.readings, amounts: unloadAmounts(u), bar, reserves: reserves.map((g) => ({ name: names[g.groupId] ?? '', fmKg: g.targetFmKg })), lastOpen: !!shownId && isLastOpenUnloadGroup(u, shownId) });
  return nav + msg + body + dock;
}

// ---------- Speichern ----------
// Doppelt gesichert: sofort und synchron in localStorage, damit auch die letzte Eingabe erhalten bleibt, wenn die
// App direkt danach beendet wird, und zusätzlich in IndexedDB. Beim Start gilt der Stand mit der höheren Revision.
let revision = 0;

function persist() {
  revision += 1;
  const record = { rev: revision, active: state.active };
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify(record));
    localStorage.setItem(SETUP_KEY, JSON.stringify(state.setup));
    rememberGroupSetup();
    localStorage.setItem(SETUP_BY_GROUP_KEY, JSON.stringify(state.setupByGroup));
  } catch {
    // z. B. privater Modus: dann nur IndexedDB
  }
  Promise.all([store.set(ACTIVE_KEY, record), store.set(SETUP_KEY, state.setup)]).catch((err) => {
    state.message = `Speichern fehlgeschlagen: ${err}`;
    render();
  });
}

/** @param {string} key */
function readLocalString(key) {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

/** @param {string} key */
function readLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

/** Zustand ändern, speichern, neu zeichnen */
function update(fn) {
  try {
    fn();
  } catch (err) {
    state.message = err instanceof Error ? err.message : String(err);
  }
  render();
  persist();
}

// ---------- Start ----------

function renderSetup() {
  const s = state.setup;
  const groups = startGroups();
  if (!groups.length) return renderEmptyStart();
  const groupPicker = groups.length > 1
    ? `<div class="segmented groups">${groups.map((g) => `<button data-action="select-group" data-id="${esc(g.id)}" class="${g.id === s.groupId ? 'on' : ''}">${esc(g.name)}</button>`).join('')}</div>`
    : `<p class="muted">${esc(groups[0].name)}</p>`;
  if (!ration) {
    return `<section class="card"><h2>Neue Beladung</h2>${groupPicker}
      <p class="message">Für diese Gruppe gibt es heute keine gültige Ration.</p>
      <button class="primary big" data-action="new-ration" data-group="${esc(s.groupId ?? '')}">Ration anlegen</button></section>`;
  }
  const sg = setupGroups();
  const t = targetsFor(s, sg);
  const perGroup = sg.length > 1 ? groupTargets(ration, feeds, sg, s.hours) : undefined;
  const coHtml = renderCoGroups(coGroupCandidates(), s.coGroups ?? [], Object.fromEntries(coGroupCandidates().map((g) => [g.id, coGroupValues(g.id)])),
    Object.fromEntries((perGroup?.groups ?? []).map((g) => [g.groupId, g.targetFmKg])))
    + renderReserves(reserveCandidates(), s.reserves ?? []);
  const next = new Date(Date.now() + s.hours * 3600_000);
  const last = lastFeedingOf(s.groupId ?? '');
  // Ist der letzten Fütterung je Position (gleiche Position oder gleiches Futtermittel)
  const lastActual = (it) => {
    const x = last?.items?.find((i) => i.itemId === it.itemId) ?? (it.feedId ? last?.items?.find((i) => i.feedId === it.feedId) : undefined);
    return x ? `<br><span class="hint">zuletzt ${formatTarget(x.actualFmKg, SCALE_STEP)}</span>` : '';
  };
  // TM je Tier der Hauptgruppe (bei Mitfüttern: Anteil der Hauptgruppe am Soll)
  const mainShare = perGroup ? perGroup.groups[0].targetFmKg / perGroup.total.totalFmKg : 1;
  const perAnimal = (kg) => { const x = perAnimalDay(kg * mainShare, s); return x === null ? '–' : `${formatKg(x).replace(' kg', '')} kg`; };
  const rows = t.items
    .map((it) => `<tr><td>${esc(itemLabel(it.itemId))}</td><td class="num">${formatTarget(it.fmKg, SCALE_STEP)}${lastActual(it)}</td><td class="num">${perAnimal(it.dmKg)}</td></tr>`)
    .join('');
  const lastDm = last ? mainGroupDmPerAnimalDay(last) : null;
  return `
    <section class="card">
      <h2>Neue Beladung</h2>
      ${groupPicker}
      <p class="muted">Ration: ${esc(ration.name)}</p>
      <button class="primary big start-top" data-action="start">Beladung starten</button>
      ${stepper('Tierzahl', String(s.animalCount), 'animals', last ? `zuletzt ${last.animalCount}` : '')}
      ${stepper('Restfutter', formatPercent(s.refusalAllowance), 'refusal', last ? `zuletzt ${formatPercent(last.refusalAllowance)}` : '')}
      ${coHtml}
      ${sg.filter((g) => !(/** @type {any} */ (g).reserve)).length > 1 ? unloadOrderHtml(sg) : ''}
      <div class="field">
        <span class="label">Fütterung für</span>
        <div class="segmented hours">
          ${QUICK_HOURS.map((h) => `<button data-action="hours" data-value="${h}" class="${s.hours === h ? 'on' : ''}">${h} h</button>`).join('')}
          <label class="hours-free ${QUICK_HOURS.includes(s.hours) ? '' : 'on'}">
            <input data-input="hours" type="text" inputmode="decimal" value="${QUICK_HOURS.includes(s.hours) ? '' : esc(String(s.hours).replace('.', ','))}" placeholder="frei" aria-label="Stunden frei eingeben"> h
          </label>
        </div>
        <p class="muted">Nächste Fütterung: <strong>${esc(clockText(next))} Uhr</strong>${last ? ` <span class="hint">· zuletzt ${esc(String(last.hours).replace('.', ','))} h</span>` : ''}</p>
      </div>
      <div class="field">
        <span class="label">Waage</span>
        <div class="segmented">
          <button data-action="mode" data-value="cumulative" class="${s.scaleMode === 'cumulative' ? 'on' : ''}">Zeigt Gesamtgewicht</button>
          <button data-action="mode" data-value="perStep" class="${s.scaleMode === 'perStep' ? 'on' : ''}">Startet je Futtermittel bei 0</button>
        </div>
      </div>
      <table class="targets">
        <thead><tr><th>Zielgewichte</th><th class="num">FM</th><th class="num">TM/Tier</th></tr></thead>
        <tbody>${rows}
          <tr class="total"><td>Gesamt</td><td class="num">${formatTarget(t.totalFmKg, SCALE_STEP)}${last?.totals ? `<br><span class="hint">zuletzt ${formatTarget(last.totals.actualFmKg, SCALE_STEP)}</span>` : ''}</td>
            <td class="num">${perAnimal(t.totalDmKg)}${lastDm !== null ? `<br><span class="hint">zuletzt ${formatKg(lastDm)}</span>` : ''}</td></tr>
        </tbody>
      </table>
      <p class="muted small">TM je Tier und Tag${perGroup ? ` für ${esc(sg[0].groupName)}` : ''}, wie vorgelegt (mit Restfutter-Zuschlag).${perGroup ? ` FM gesamt für alle Gruppen: ${perGroup.groups.map((g) => `${esc(state.master.feedGroup[g.groupId]?.name ?? '')} ${formatTarget(g.targetFmKg, SCALE_STEP)}`).join(', ')}.` : ''}</p>
    </section>
    `;
}

/** @param {string} label @param {string} value @param {string} key */
function stepper(label, value, key, hint = '') {
  return `
    <div class="field stepper">
      <span class="label">${label}${hint ? `<br><span class="hint">${esc(hint)}</span>` : ''}</span>
      <button data-action="${key}-dec" aria-label="${label} verringern">−</button>
      <output>${esc(value)}</output>
      <button data-action="${key}-inc" aria-label="${label} erhöhen">+</button>
    </div>`;
}

// ---------- Beladung ----------

/** Soll der laufenden Beladung, mit angenommenem Ausgleich einer Fehlbeladung @param {Active} a */
function loadTargets(a) {
  return loadingTargets(a.session, ration, feeds, targetsFor(a.setup, a.groups));
}

/** Angebot, eine Fehlbeladung auszugleichen (erster Schritt mit Angebot) @param {Active} a */
function currentCompensationOffer(a) {
  const base = targetsFor(a.setup, a.groups);
  return ration.sequence.steps.map((st) => compensationOffer(a.session, ration, feeds, base, st.id)).find((o) => o && o.stepId !== a.ui.dismissedCompensation) ?? null;
}

/** Hinweis zum Ausgleich: Angebot oder angenommener Ausgleich @param {Active} a @param {any} targets */
function compensationBox(a, targets) {
  const name = (/** @type {string} */ stepId) => itemLabel(/** @type {any} */ (ration.sequence.steps.find((x) => x.id === stepId)).itemId);
  const adj = targets.adjustment;
  if (adj) {
    return `<div class="message small compensation"><span>Ausgleich nach ${esc(name(adj.stepId))}: folgende Futtermittel ${formatPercent(adj.factor - 1, true)} (${adj.extraFmKg >= 0 ? '+' : ''}${formatKg(adj.extraFmKg)} gesamt).</span>
      <button class="link small" data-action="undo-compensation">Zurücknehmen</button></div>`;
  }
  const offer = currentCompensationOffer(a);
  if (!offer) return '';
  const more = offer.deviation > 0;
  return `<div class="message compensation">
      <p><strong>${esc(name(offer.stepId))}: ${formatPercent(Math.abs(offer.deviation))} zu ${more ? 'viel' : 'wenig'} geladen.</strong>
      Folgende Futtermittel um ${formatPercent(Math.abs(offer.deviation))} ${more ? 'erhöhen' : 'verringern'}? Dann entsteht dieselbe Mischung mit ${more ? '+' : ''}${formatKg(offer.extraFmKg)} insgesamt.</p>
      <div class="row"><button class="primary" data-action="accept-compensation" data-step="${esc(offer.stepId)}">Ausgleichen</button>
      <button class="secondary" data-action="dismiss-compensation" data-step="${esc(offer.stepId)}">Nein</button></div></div>`;
}

/** @param {Active} a */
function evaluate(a) {
  const targets = loadTargets(a);
  const e = evaluateLoading(a.session, ration, feeds, targets);
  const summary = a.ui.viewStepId === 'Σ' || (a.ui.viewStepId === undefined && e.currentStepId === undefined);
  const shownId = summary ? undefined : a.ui.viewStepId ?? e.currentStepId;
  const shown = shownId === undefined ? undefined : /** @type {any} */ (e.steps.find((s) => s.stepId === shownId));
  return { targets, e, summary, shown };
}

let lastShownStep = '';

function renderLoading() {
  const a = /** @type {Active} */ (state.active);
  if (a.phase === 'unload' || a.phase === 'unloadDone') return renderUnloadPhase();
  const { targets, e, summary, shown } = evaluate(a);
  document.body.classList.toggle('with-dock', !!shown);
  // Neuer Schritt: oben anfangen, damit Chips und Ziel nicht unter der Kopfleiste liegen
  const shownKey = shown?.stepId ?? 'Σ';
  if (shownKey !== lastShownStep) { lastShownStep = shownKey; window.scrollTo(0, 0); }

  const chips = e.steps
    .map((s, i) => {
      const cls = [s.stepId === shown?.stepId ? 'current' : '', s.done ? 'done' : ''].join(' ');
      return `<button class="chip ${cls}" data-action="view-step" data-step="${s.stepId}" aria-label="Schritt ${i + 1}">${s.done ? '✓' : i + 1}</button>`;
    })
    .join('');
  const summaryChip = `<button class="chip ${summary ? 'current' : ''}" data-action="view-step" data-step="Σ" aria-label="Übersicht">Σ</button>`;

  let body = '';
  let dock = '';
  if (!shown) body = e.currentStepId === undefined && !a.unloadDeclined ? renderUnloadQuestion(e, targets) : renderSummary(e, targets);
  else if (shown.kind === 'instruction') ({ body, dock } = renderInstruction(shown));
  else if (shown.kind === 'timer') ({ body, dock } = renderTimer(shown));
  else ({ body, dock } = renderLoadStep(e, shown, a));

  return `
    <nav class="chips">${chips}${summaryChip}</nav>
    ${state.message ? `<p class="message">${esc(state.message)}</p>` : ''}
    ${body}
    ${dock}`;
}

/** Name des nächsten Schritts nach dem gezeigten */
function nextStepText(e, stepId) {
  const i = e.steps.findIndex((s) => s.stepId === stepId);
  const next = e.steps[i + 1];
  if (!next) return 'Danach: Übersicht';
  return `Danach: ${next.kind === 'load' ? itemLabel(next.itemId) : next.kind === 'instruction' ? 'Anweisung' : next.label}`;
}


/**
 * @param {any} e Auswertung
 * @param {any} s Schritt
 * @param {Active} a
 */
function renderLoadStep(e, s, a) {
  const item = ration.items.find((i) => i.id === s.itemId);
  const isCategory = item?.kind === 'category';
  const lastFeed = [...a.session.readings].reverse().find((r) => r.stepId === s.stepId)?.feedId;
  const selectedFeedId = isCategory ? a.ui.selectedFeedId ?? lastFeed ?? item.feeds[0].feedId : undefined;
  const cumulative = a.setup.scaleMode === 'cumulative';
  const fine = s.fineScale;
  const index = e.steps.findIndex((x) => x.stepId === s.stepId) + 1;

  // Ziel
  let goalLabel = cumulative ? 'Laden bis' : 'Waage bis';
  let goal;
  let barHtml;
  if (fine) {
    goalLabel = 'Feinwaage';
    goal = formatKg(s.target.fmKg ?? 0);
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.fmKg ?? 0, rest: s.remaining.fmKg, unit: 'FM', fine: true });
  } else if (isCategory) {
    goal = formatReading(s.loadUntil.byFeed[/** @type {string} */ (selectedFeedId)], SCALE_STEP);
    barHtml = bar({ ist: s.actualDmKg, soll: s.category.targetDmKg, rest: s.category.remainingDmKg, unit: 'TM' });
  } else if (s.target.type === 'range') {
    goalLabel += ' höchstens';
    goal = formatReading(s.loadUntil.maxFmKg, SCALE_STEP);
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.maxFmKg, rest: s.remaining.toMinFmKg > 0 ? s.remaining.toMinFmKg : s.remaining.toMaxFmKg, min: s.target.minFmKg, max: s.target.maxFmKg, unit: 'FM' });
  } else {
    goal = formatReading(s.loadUntil.fmKg, SCALE_STEP);
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.fmKg ?? 0, rest: s.remaining.fmKg, unit: 'FM' });
  }

  const feedPicker = isCategory
    ? `<div class="segmented feeds">${item.feeds
        .map((f) => `<button data-action="select-feed" data-feed="${f.feedId}" class="${f.feedId === selectedFeedId ? 'on' : ''}">${esc(feeds[f.feedId].name)}<small>${formatTarget(s.category.remainingFmByFeed[f.feedId], SCALE_STEP)}</small></button>`)
        .join('')}</div>`
    : '';

  // Schaufeln: die letzte groß, ältere klein und scrollbar
  const byId = Object.fromEntries(a.session.readings.map((r) => [r.id, r]));
  const deltas = readingAmounts(a.session);
  const line = (rid, i) => {
    const r = byId[rid];
    const amount = deltas.get(rid) ?? 0;
    const feedNote = isCategory ? ` · ${esc(feeds[r.feedId].name)}` : '';
    const main = r.kind === 'direct' ? `Feinwaage ${formatKg(r.value)}` : `${i + 1}. Schaufel ${amount >= 0 ? '+' : ''}${formatKg(amount)}`;
    const sub = r.kind === 'direct' ? 'direkt eingegeben' : `Waage ${formatKg(r.value)}`;
    const editing = a.ui.editingReadingId === rid;
    return `<button class="reading ${editing ? 'editing' : ''}" data-action="edit-reading" data-reading="${rid}">
      <span class="r-main">${main}${feedNote}</span><span class="r-sub">${sub}</span><span class="edit">${editing ? 'wird korrigiert' : 'ändern'}</span></button>`;
  };
  const ids = s.readingIds;
  const lastHtml = ids.length ? `<div class="last">${line(ids.at(-1), ids.length - 1)}</div>` : '<div class="last empty muted">Noch keine Schaufel</div>';
  const olderHtml = ids.length > 1
    ? `<div class="older">${ids.slice(0, -1).map((rid, i) => line(rid, i)).reverse().join('')}</div>`
    : '';

  // TS-Gehalt des (gewählten) Futtermittels, änderbar solange es offene Schritte hat
  const dmFeedId = isCategory ? selectedFeedId : item?.kind === 'feed' ? item.feedId : undefined;
  const dmEditable = !!dmFeedId && feedsInOpenSteps(a.session, ration).includes(dmFeedId);
  const dmButton = dmFeedId
    ? dmEditable
      ? `<button class="ts-btn ${a.ui.editingDmFeedId ? 'on' : ''}" data-action="edit-dm" data-feed="${esc(dmFeedId)}">TS ${formatPercent(feeds[dmFeedId].dmFraction)}</button>`
      : `<span class="ts-btn static">TS ${formatPercent(feeds[dmFeedId].dmFraction)}</span>`
    : '';

  const warning = e.warnings.find((w) => ids.includes(w.readingId)) ? '<p class="message">Die Waage zeigt weniger als vorher. Bitte die Eingabe prüfen.</p>' : '';

  const body = `
    <section class="step">
      <div class="step-head">
        <span class="step-no">Schritt ${index}/${e.steps.length}${s.done ? ' · abgeschlossen' : ''}</span>
        <span class="step-next">${esc(nextStepText(e, s.stepId))}</span>
      </div>
      <div class="feed-row">
        <h2 class="feed">${esc(itemLabel(s.itemId, selectedFeedId))}</h2>
        ${dmButton}
      </div>
      ${dmFeedId && !s.done ? batchLine(dmFeedId, a) : ''}
      ${feedPicker}
      <div class="goal"><span class="label">${goalLabel}</span><span class="goal-value">${goal}</span></div>
      ${barHtml}
      ${warning}
      ${compensationBox(a, loadTargets(a))}
      ${categoryNotes(s)}
      ${lastHtml}
      ${olderHtml}
    </section>`;

  // Dock
  const input = a.ui.input;
  const base = s.scaleBase;
  const editingDm = !!a.ui.editingDmFeedId;
  const displayLabel = editingDm ? 'Neuer TS-Gehalt' : a.ui.editingReadingId ? 'Korrektur' : fine ? 'Menge Feinwaage' : 'Waage';
  const displayValue = input
    ? `<span class="display-value">${esc(input)}</span>`
    : `<span class="display-value placeholder">${fine ? '0' : esc(formatKg(base).replace(' kg', ''))}</span>`;
  const lastId = ids.at(-1);
  const overlayOpen = !s.done && lastId && lastId !== a.ui.dismissedReadingId && !a.ui.editingReadingId && !editingDm
    && ['completeOrTopUp', 'nextOrCorrect', 'overload'].includes(s.suggestion);

  const dock = s.done
    ? `<div class="dock"><div class="dock-actions"><button class="primary big" data-action="reopen-step">Schritt wieder öffnen</button>
        <button class="secondary big" data-action="view-step" data-step="__current">Zum aktuellen Schritt</button></div></div>`
    : `<div class="dock">
      <div class="display ${editingDm ? 'editing-dm' : ''}"><span class="label">${displayLabel}</span>${displayValue}<span class="unit">${editingDm ? '%' : 'kg'}</span></div>
      <div class="dock-body">
        <div class="dockrow">
          <button class="secondary" data-action="undo" ${ids.length ? '' : 'disabled'}>↶ Letzte löschen</button>
          <button class="secondary" data-action="complete-step">Schritt abschließen</button>
        </div>
        <div class="keypad">
          ${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0'].map((k) => `<button data-action="key" data-key="${k}">${k}</button>`).join('')}
          <button data-action="key" data-key="⌫" aria-label="Zeichen löschen">⌫</button>
          <button class="ok" data-action="ok" ${input ? '' : 'disabled'}>OK</button>
        </div>
        ${overlayOpen ? overlay(s, e) : ''}
      </div>
    </div>`;
  return { body, dock };
}

/**
 * Charge, von der dieses Futtermittel abgebucht wird. Mit mehreren Chargen als Auswahl, Standard FIFO.
 * @param {string} feedId @param {Active} a
 */
function batchLine(feedId, a) {
  const restGroup = restGroupOf(feedId);
  if (restGroup) return restLine(feedId, restGroup, a);
  if (feeds[feedId]?.stockTracked === false) return '';
  // Mischsilo: Zusammensetzung zeigen (Abbuchung nach diesen Anteilen)
  const mix = /** @type {any} */ (feeds[feedId])?.components;
  if (mix?.length) return `<p class="batch-line muted small">📦 ${esc(mix.map((c) => `${formatPercent(c.share)} ${c.name}`).join(' + '))}</p>`;
  const stock = currentStock();
  const open = openBatches(stock, feedId);
  if (!open.length) return '';
  const label = (b) => `${state.master.storage[b.storageId]?.name ?? '?'} · ${formatDate(b.storedAt)}`;
  if (open.length === 1) return `<p class="batch-line muted small">📦 ${esc(label(open[0]))}</p>`;
  const chosen = a.session.batchChoice?.[feedId] ?? '';
  return `<label class="batch-line"><span aria-hidden="true">📦</span>
    <select data-batch-feed="${esc(feedId)}" aria-label="Charge">
      <option value="">automatisch: ${esc(label(open[0]))}</option>
      ${open.map((b) => `<option value="${esc(b.id)}" ${b.id === chosen ? 'selected' : ''}>${esc(label(b))} (${formatStock(b.remainingFmKg)})</option>`).join('')}
    </select></label>`;
}

/**
 * Restbeladung: wo der Rest liegt (Wagen, Zwischenlager); bei mehreren Orten wählbar, Standard Wagen zuerst.
 * @param {string} feedId @param {string} groupId @param {Active} a
 */
function restLine(feedId, groupId, a) {
  const lots = restLots(state.events).filter((l) => l.groupId === groupId);
  if (!lots.length) return '<p class="batch-line muted small">📦 Kein Rest vorhanden</p>';
  /** @type {Map<string, number>} */
  const byPlace = new Map();
  for (const l of lots) byPlace.set(l.storageId ?? 'wagon', (byPlace.get(l.storageId ?? 'wagon') ?? 0) + l.fmKg);
  const label = (/** @type {string} */ k) => (k === 'wagon' ? 'im Wagen' : state.master.storage[k]?.name ?? 'Zwischenlager');
  if (byPlace.size === 1) { const [k, kg] = [...byPlace.entries()][0]; return `<p class="batch-line muted small">📦 ${esc(label(k))}: ${formatKg(kg)}</p>`; }
  const chosen = a.session.batchChoice?.[feedId] ?? '';
  return `<label class="batch-line"><span aria-hidden="true">📦</span>
    <select data-batch-feed="${esc(feedId)}" aria-label="Herkunft des Rests">
      <option value="">automatisch: zuerst im Wagen</option>
      ${[...byPlace.entries()].map(([k, kg]) => `<option value="${esc(k)}" ${k === chosen ? 'selected' : ''}>${esc(label(k))} (${formatKg(kg)})</option>`).join('')}
    </select></label>`;
}

/** @param {any} s */
function categoryNotes(s) {
  if (!s.category?.notes.length) return '';
  const text = { maxExceeded: 'Höchstmenge überschritten', maxReached: 'Höchstmenge erreicht', minMissing: 'Mindestmenge fehlt noch' };
  return `<ul class="notes">${s.category.notes.map((n) => `<li>${esc(feeds[n.feedId].name)}: ${text[n.code]} (${formatKg(n.limitDmKg)} TM)</li>`).join('')}</ul>`;
}

/** Vorschau auf den nächsten Schritt in der Vorschlagsbox: Name und Ziel, damit man ohne Weitertippen weiß, was kommt */
/** @param {any} e @param {any} s */
function nextPreview(e, s) {
  const i = e.steps.findIndex((x) => x.stepId === s.stepId);
  const n = e.steps[i + 1];
  if (!n) return '<p class="next-preview">Danach: Übersicht</p>';
  if (n.kind !== 'load') return `<p class="next-preview">Danach: <strong>${esc(n.kind === 'instruction' ? n.text : n.label)}</strong></p>`;
  const cumulative = state.active?.setup.scaleMode === 'cumulative';
  const goal = n.fineScale ? `Feinwaage ${formatKg(n.target.fmKg ?? 0)}`
    : n.loadUntil?.fmKg !== undefined ? `${cumulative ? 'Laden bis' : 'Waage bis'} ${formatReading(n.loadUntil.fmKg, SCALE_STEP)}`
      : n.loadUntil?.maxFmKg !== undefined ? `${cumulative ? 'Laden bis' : 'Waage bis'} höchstens ${formatReading(n.loadUntil.maxFmKg, SCALE_STEP)}` : '';
  return `<p class="next-preview">Danach: <strong>${esc(itemLabel(n.itemId))}</strong>${goal ? `<br>${goal}` : ''}</p>`;
}

/** Vorschlag als Überlagerung genau über dem Ziffernblock @param {any} s @param {any} e Auswertung der Beladung */
function overlay(s, e) {
  const dev = s.deviation !== null ? ` (${formatPercent(s.deviation, true)})` : '';
  let title = '';
  let buttons = '';
  if (s.suggestion === 'completeOrTopUp') {
    title = `Fast am Ziel${dev}`;
    buttons = `${nextPreview(e, s)}<button class="primary" data-action="complete-step">Schritt abschließen</button>
      <button class="secondary" data-action="dismiss">Nachladen</button>`;
  } else if (s.suggestion === 'nextOrCorrect') {
    title = `Ziel erreicht${dev}`;
    buttons = `${nextPreview(e, s)}<button class="primary" data-action="complete-step">Weiter</button>
      <button class="secondary" data-action="edit-last">Eingabe korrigieren</button>`;
  } else {
    title = `Mehr als 5 % über Soll${dev}`;
    const offer = state.active ? currentCompensationOffer(state.active) : null;
    const comp = offer?.stepId === s.stepId ? `<button class="primary" data-action="accept-compensation-next" data-step="${esc(s.stepId)}">Ausgleichen und weiter</button>` : '';
    buttons = `${comp}${s.canReassign ? `<button class="${comp ? 'secondary' : 'primary'}" data-action="reassign">Letzte Schaufel zum nächsten Schritt</button>` : ''}
      <button class="secondary" data-action="edit-last">Eingabe korrigieren</button>
      <button class="secondary" data-action="complete-step">Übernehmen und weiter</button>`;
  }
  return `<div class="overlay ${s.suggestion}"><p>${title}</p>${buttons}</div>`;
}

/** @param {any} s */
function renderInstruction(s) {
  return {
    body: `<section class="step"><span class="step-no">Anweisung</span><h2 class="instruction">${esc(s.text)}</h2>
      ${s.done ? '<p class="muted">Bestätigt.</p>' : ''}</section>`,
    dock: s.done ? '' : `<div class="dock"><div class="dock-actions"><button class="primary huge" data-action="confirm-instruction">Erledigt</button></div></div>`,
  };
}

/** @param {any} s */
function renderTimer(s) {
  const st = /** @type {Active} */ (state.active).session.steps[s.stepId] ?? {};
  const running = st.startedAt && !st.stoppedAt;
  const elapsed = st.startedAt ? ((st.stoppedAt ? Date.parse(st.stoppedAt) : Date.now()) - Date.parse(st.startedAt)) / 1000 : 0;
  const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const timingText = { ok: 'Zeit eingehalten.', tooShort: 'Kürzer als die Mindestzeit.', tooLong: 'Länger als die Höchstzeit.' };
  const body = `
    <section class="step">
      <h2 class="feed">${esc(s.label)}</h2>
      ${s.targetSeconds ? `<p class="muted">Ziel ${mmss(s.targetSeconds)} min</p>` : ''}
      <div class="goal"><span class="label">Zeit</span><span class="goal-value">${mmss(elapsed)}</span></div>
      ${s.done ? `<p class="muted">${timingText[s.timing] ?? ''}</p>` : ''}
    </section>`;
  const action = !st.startedAt ? '<button class="primary huge" data-action="timer-start">Start</button>'
    : running ? '<button class="primary huge" data-action="timer-stop">Fertig</button>' : '';
  return { body, dock: action ? `<div class="dock"><div class="dock-actions">${action}</div></div>` : '' };
}

/** @param {any} e @param {any} targets */
/**
 * Beladung fertig: zuerst fragen, ob jetzt entladen wird. Nein → Übersicht der Beladung wie bisher.
 * @param {any} e @param {any} targets
 */
function renderUnloadQuestion(e, targets) {
  const sum = summarizeLoading(e, targets);
  const a = /** @type {Active} */ (state.active);
  const groups = (a.groups ?? []).filter((g) => !(/** @type {any} */ (g).reserve));
  const multi = groups.length > 1;
  return `
    <section class="card">
      <h2>Beladung abgeschlossen</h2>
      <p>Im Wagen: <strong>${formatKg(sum.total.actualFmKg + (a.carriedOver ?? []).reduce((x, c) => x + c.fmKg, 0))}</strong> ${devBadge(sum.total.deviationFm)}</p>
      ${(/** @type {any} */ (targets).adjustment?.extraFmKg ?? 0) > 0.5 ? `<p>Ausgeglichen: <strong>+${formatKg(/** @type {any} */ (targets).adjustment.extraFmKg)}</strong> mehr als geplant. Wohin damit?</p>
        <div class="segmented"><button data-action="compensation-mode" data-value="main" class="${/** @type {any} */ (a.session).adjust?.unloadMode !== 'rest' ? 'on' : ''}">an ${esc(groups[0]?.groupName ?? a.groupName ?? 'Hauptgruppe')}</button>
        <button data-action="compensation-mode" data-value="rest" class="${/** @type {any} */ (a.session).adjust?.unloadMode === 'rest' ? 'on' : ''}">als Rest im Wagen</button></div>` : ''}
      <p class="muted">Jetzt entladen?${multi ? ` Gruppen: ${groups.map((g) => esc(g.groupName)).join(', ')}.` : ''} Danach kommt die Übersicht von Beladen und Entladen.</p>
      <button class="primary big" data-action="start-unload">Entladen</button>
      <button class="secondary big" data-action="decline-unload">Nicht entladen, zur Übersicht</button>
    </section>`;
}

/**
 * @param {any} e @param {any} targets
 * @param {{buttons?: boolean}} [opts] buttons: false für die gemeinsame Übersicht nach dem Entladen
 */
function renderSummary(e, targets, opts = {}) {
  const sum = summarizeLoading(e, targets);
  const signedKg = (kg) => `${kg > 0.005 ? '+' : ''}${formatKg(kg)}`;
  const pct = (x) => (x === null ? '–' : formatPercent(x, true));
  const rows = sum.items
    .map((i) => `<tr><td>${esc(itemLabel(i.itemId))}<br><span class="muted small">Soll ${i.basis === 'dm' ? `${formatKg(i.targetDmKg)} TM` : formatKg(i.targetFmKg)}</span></td>
        <td class="num">${formatKg(i.actualFmKg)}</td>
        <td class="num">${i.basis === 'dm' ? `${signedKg(i.deviationDmKg)} TM` : signedKg(i.deviationFmKg)}<br>${devBadge(i.deviation)}</td></tr>`)
    .join('');
  const t = sum.total;
  const open = e.currentStepId !== undefined;
  const act = state.active;
  // Nach dem Entladen zählt der tatsächlich entladene Anteil der Hauptgruppe, sonst der Anteil am Soll
  const share = opts.share ?? mainGroupShare(act?.groups, (act?.setup ?? state.setup).hours);
  const multi = (act?.groups?.length ?? 0) > 1;
  const shareNote = !multi ? '' : opts.share !== undefined ? ` · ${esc(act?.groups?.[0]?.groupName ?? '')}, wie entladen` : ` · ${esc(act?.groups?.[0]?.groupName ?? '')}, wenn nach Soll entladen`;
  return `
    <section class="card">
      <h2>Übersicht</h2>
      <table class="summary">
        <thead><tr><th>Futtermittel</th><th class="num">Ist FM</th><th class="num">Abweichung</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${act?.carriedOver?.length ? `<p class="muted small">Dazu ${act.carriedOver.map((c) => `${formatKg(c.fmKg)} Rest aus dem Wagen (${esc(c.rationName ?? 'Mischung')})`).join(', ')}, nicht in den Zahlen oben.</p>` : ''}
      <div class="hero"><span class="label">TM je Tier und Tag</span><strong>${formatKg(perAnimalDay(t.actualDmKg * share, state.active?.setup ?? state.setup) ?? 0)}</strong>
        <span class="muted small">Soll ${formatKg(perAnimalDay(t.targetDmKg * share, state.active?.setup ?? state.setup) ?? 0)}${shareNote}</span></div>
      <div class="totals">
        <div class="totals-row"><span class="label">Gesamt FM</span><span class="num">${formatKg(t.actualFmKg)}</span><strong>${devBadge(t.deviationFm)}</strong>
          <span class="sub">Soll ${formatKg(t.targetFmKg)} · ${signedKg(t.deviationFmKg)}</span></div>
        <div class="totals-row"><span class="label">Gesamt TM</span><span class="num">${formatKg(t.actualDmKg)}</span><strong>${devBadge(t.deviationDm)}</strong>
          <span class="sub">Soll ${formatKg(t.targetDmKg)} · ${signedKg(t.deviationDmKg)}</span></div>
      </div>
      ${opts.buttons !== false && open ? '<p class="message">Es sind noch Schritte offen.</p>' : ''}
    </section>
    ${opts.buttons === false ? '' : `<div class="action-bar">${open
      ? '<button class="primary big" data-action="view-step" data-step="__current">Zum offenen Schritt</button>'
      : '<button class="primary big" data-action="finish">Fütterung speichern</button><button class="secondary big" data-action="start-unload">Doch entladen</button>'}</div>`}`;
}

// ---------- Aktionen ----------

/** @param {HTMLElement} el */
function handle(el) {
  const action = el.dataset.action;
  const s = state.setup;
  state.message = '';
  syncContext();

  switch (action) {
    case 'tab': return update(() => switchTab(/** @type {any} */ (el.dataset.tab)));
    case 'fab-toggle': return update(() => { state.fabOpen = !state.fabOpen; });
    case 'fab-close': return update(() => { state.fabOpen = false; });
    case 'open-settings': return update(() => openView({ kind: 'settings' }));
    case 'install': return promptInstall().then((text) => update(() => { state.message = text; }));
    case 'check-update': return runUpdateCheck(true);
    case 'apply-update':
      if (state.active) return update(() => { state.message = 'Das Update geht erst, wenn keine Fütterung läuft.'; });
      return applyUpdate(state.update?.assets ?? []).catch((err) => {
        document.getElementById('update-overlay')?.remove();
        update(() => { state.message = `Update fehlgeschlagen: ${err instanceof Error ? err.message : err}`; });
      });
    case 'back': return goBack();
    case 'journal-cat': return update(() => {
      const k = el.dataset.value ?? '';
      const c = state.journal.categories;
      state.journal.categories = !k ? [] : c.includes(k) ? c.filter((x) => x !== k) : [...c, k];
      state.journal.limit = 150;
    });
    case 'journal-preset': return update(() => {
      const k = el.dataset.value ?? '';
      Object.assign(state.journal, { preset: k, limit: 150 }, k === 'all' ? { from: '', to: '' } : periodPreset(/** @type {any} */ (k), todayLocal()));
    });
    case 'journal-more': return update(() => { state.journal.limit += 300; });
    case 'confirm-withdrawal': return confirmWithdrawal();
    case 'new-dm': return update(() => openView({ kind: 'dm', draft: newDmDraft(el.dataset.feed), problems: [] }));
    case 'dm-method': return update(() => { const v = state.view; if (v?.kind === 'dm') v.draft.method = el.dataset.value; });
    case 'save-dm': return saveDm();
    case 'save-device-name': return saveDeviceName();
    case 'conflict-confirm': return resolveConflict(el.dataset.key ?? '');
    case 'conflict-choose': return resolveConflict(el.dataset.key ?? '', el.dataset.event);
    case 'new-category': return update(() => openView({ kind: 'category', draft: {}, problems: [] }));
    case 'edit-category': return update(() => { const c = state.master.feedCategory[el.dataset.id ?? '']; openView({ kind: 'category', id: c.id, draft: { ...c }, problems: [] }); });
    case 'save-category': return saveCategory();
    case 'archive-category': return archiveCategory(Number(el.dataset.value) === 1);
    case 'new-bales': return update(() => openView({ kind: 'bales', draft: newBaleDraft(), problems: [] }));
    case 'bale-animals-inc': case 'bale-animals-dec': return update(() => {
      const v = state.view;
      if (v?.kind !== 'bales') return;
      const g = el.dataset.group ?? '';
      const n = v.draft.animals[g] ?? state.master.feedGroup[g]?.animalCount ?? 0;
      v.draft.animals[g] = Math.max(0, n + (action === 'bale-animals-inc' ? 1 : -1));
    });
    case 'start-bales': return update(() => openView({ kind: 'bales', draft: newBaleDraft(), problems: [] }));
    case 'bale-inc': case 'bale-dec': return update(() => {
      const v = state.view;
      const id = el.dataset.batch ?? '';
      const d = action === 'bale-inc' ? 1 : -1;
      // Ballen in halben Schritten
      if (v?.kind === 'bales') v.draft.counts[id] = Math.max(0, (v.draft.counts[id] ?? 0) + d / 2);
      if (v?.kind === 'bale-count') { const l = v.draft.lines.find((/** @type {any} */ x) => x.batchId === id); if (l) { const k = el.dataset.kind === 'disc' ? 'disc' : 'fed'; l[k] = Math.max(0, l[k] + d); } }
    });
    case 'bale-save': return saveBaleFeeding();
    case 'bale-count-save': return saveBaleCount();
    case 'new-manual': return update(() => openView({ kind: 'manual', draft: newManualDraft(), problems: [] }));
    case 'correct-feeding': return update(() => { const d = correctionDraft(el.dataset.id ?? ''); if (d) openView({ kind: 'manual', draft: d, problems: [] }); });
    case 'save-manual': return saveManual();
    case 'toggle-original': return update(() => { const v = state.view; if (v?.kind === 'feeding') v.showOriginal = !v.showOriginal; });
    case 'theme': return update(() => setThemePref(/** @type {any} */ (el.dataset.value)));
    case 'data-mode': {
      const mode = /** @type {'real'|'demo'} */ (el.dataset.value);
      if (mode === DATA_MODE) return;
      if (state.active) return update(() => { state.message = 'Bitte zuerst die laufende Beladung beenden oder abbrechen.'; });
      setDataMode(mode);
      location.replace(location.pathname);
      return;
    }
    case 'wipe-open': return update(() => openView({ kind: 'wipe', draft: { confirm: '' }, problems: [] }));
    case 'wipe-confirm': return wipeAllData();
    case 'demo-reset':
      return confirmDialog('Demo-Daten zurücksetzen? Alle Änderungen im Demo-Modus gehen verloren. Echte Daten bleiben unberührt.', { ok: 'Zurücksetzen', danger: true })
        .then((ok) => (ok ? resetDemo() : undefined));
    case 'history-mode': return update(() => { state.historyMode = /** @type {any} */ (el.dataset.value); });
    case 'report-preset': return update(() => { Object.assign(state.report, { preset: el.dataset.value, selectedDay: undefined }, periodPreset(/** @type {any} */ (el.dataset.value), todayLocal())); });
    case 'report-day': return update(() => { state.report.selectedDay = state.report.selectedDay === el.dataset.value ? undefined : el.dataset.value; });
    case 'toggle-empty': return update(() => { state.showEmptyBatches = !state.showEmptyBatches; });
    case 'new-storage': return update(() => openView({ kind: 'storage', draft: { kind: 'bunker' }, problems: [] }));
    case 'edit-storage': return update(() => { const st = state.master.storage[el.dataset.id ?? '']; openView({ kind: 'storage', id: st.id, draft: { ...st }, problems: [] }); });
    case 'save-storage': return saveStorage();
    case 'archive-storage': return archiveStorage(Number(el.dataset.value) === 1);
    case 'new-batch': return update(() => openView({ kind: 'batch-new', draft: newBatchDraft(el.dataset.feed), problems: [] }));
    case 'save-batch': return saveBatch();
    case 'batch-weighed': return update(() => { const v = state.view; if (v?.kind === 'batch-new') v.draft.balesWeighed = el.dataset.value === '1'; });
    case 'open-batch': return update(() => openView({ kind: 'batch', id: el.dataset.id ?? '', problems: [] }));
    case 'batch-mode': return update(() => { const v = state.view; if (v?.kind === 'batch') { v.mode = /** @type {any} */ (el.dataset.mode); v.problems = []; } });
    case 'save-inventory': return saveInventory();
    case 'move-to': return update(() => { const v = state.view; if (v?.kind === 'batch') /** @type {any} */ (v).moveTo = el.dataset.id; });
    case 'feed-direct-group': return update(() => { const v = state.view; if (v?.kind === 'batch') /** @type {any} */ (v).feedGroup = el.dataset.id; });
    case 'save-move': return saveMove();
    case 'save-stored-date': return saveStoredDate();
    case 'save-feed-direct': return saveFeedDirect();
    case 'batch-empty': return confirmDialog('Charge als leer melden? Der Bestand wird auf 0 gesetzt, die Differenz als Inventurdifferenz geführt.', { ok: 'Als leer melden' })
      .then((ok) => (ok ? recordInventory(0) : undefined));
    case 'save-price': return savePrice();
    case 'void-batch': return voidBatch();
    case 'new-discard': return update(() => openView({ kind: 'discard', draft: { batchId: el.dataset.batch ?? currentLoadingBatch() ?? '', reason: '' }, problems: [] }));
    case 'discard-kg': return update(() => { const v = state.view; if (v?.kind === 'discard') v.draft.fmKg = Number(el.dataset.value); });
    case 'discard-reason': return update(() => { const v = state.view; if (v?.kind === 'discard') v.draft.reason = el.dataset.value; });
    case 'save-discard': return saveDiscard();
    case 'open-view': return update(() => openView(/** @type {any} */ ({ kind: el.dataset.view })));
    case 'journal-entry': return update(() => openView({ kind: 'entry', id: el.dataset.id ?? '' }));
    case 'void-entry': return voidEntry();
    case 'restore-entity': case 'archive-entity': return setArchived(/** @type {any} */ (el.dataset.entity), el.dataset.id ?? '', action === 'archive-entity');
    case 'show-archived': return update(() => { state.view = { kind: 'feeds', showArchived: true }; });
    case 'new-feed': return update(() => openView({ kind: 'feed', draft: { stockTracked: true }, problems: [] }));
    case 'edit-feed': return update(() => { const f = state.master.feed[el.dataset.id ?? '']; openView({ kind: 'feed', id: f.id, draft: { ...f }, problems: [] }); });
    case 'save-feed': return saveFeed();
    case 'archive-feed': return archive('feed', Number(el.dataset.value) === 1);
    case 'new-group': return update(() => openView({ kind: 'group', draft: {}, problems: [] }));
    case 'edit-group': return update(() => { const g = state.master.feedGroup[el.dataset.id ?? '']; openView({ kind: 'group', id: g.id, draft: { ...g }, problems: [] }); });
    case 'save-group': return saveGroup();
    case 'archive-group': return archive('feedGroup', Number(el.dataset.value) === 1);
    case 'seed-demo': return seedDemo();
    case 'folder-choose': return chooseSyncFolder();
    case 'folder-sync': return runFolderSync(true);
    case 'folder-disconnect': return disconnectSyncFolder();
    case 'toggle-bar-label': toggleBarLabel(); return render();
    case 'wagon-unload': case 'wagon-discard': case 'wagon-store': {
      const from = el.dataset.storage || undefined;
      const rest = restLots(state.events).find((w) => w.sourceFeedingId === el.dataset.source && w.storageId === from);
      if (!rest) return;
      const mode = action === 'wagon-unload' ? 'unload' : action === 'wagon-store' ? 'store' : 'discard';
      return update(() => openView({ kind: 'wagon', draft: { mode, sourceFeedingId: rest.sourceFeedingId, fromStorageId: from, fmKg: Math.round(rest.fmKg * 10) / 10, storageId: temporaryStorages()[0]?.id }, problems: [] }));
    }
    case 'wagon-storage': return update(() => { const v = state.view; if (v?.kind === 'wagon') v.draft.storageId = el.dataset.id; });
    case 'create-temporary-storage': return createTemporaryStorage();
    case 'wagon-group': return update(() => { const v = state.view; if (v?.kind === 'wagon') v.draft.groupId = el.dataset.id; });
    case 'wagon-save': return saveWagonAction();
    case 'toggle-unload-order': return update(() => { /** @type {any} */ (state).unloadOrderOpen = !(/** @type {any} */ (state).unloadOrderOpen); });
    case 'unload-move': return moveUnloadGroup(el.dataset.group ?? '', /** @type {-1|1} */ (Number(el.dataset.dir)));
    case 'new-ration': return update(() => newRationDraft(el.dataset.group ?? ''));
    case 'edit-ration': return update(() => openView({ kind: 'ration', id: el.dataset.id, draft: structuredClone(state.master.ration[el.dataset.id ?? '']), problems: [] }));
    case 'save-ration': return saveRation();
    case 'copy-ration': return update(() => copyRationDraft());
    case 'archive-ration': return archiveRation(Number(el.dataset.value) === 1);
    case 'ration-add-item': return editDraft((d) => {
      const prev = /** @type {any} */ (d.items.filter((i) => i.kind === 'feed').at(-1))?.amount;
      const group = state.master.feedGroup[d.groupId];
      const amount = prev ? { basis: prev.basis, per: prev.per } : { basis: 'fm', per: 'group' };
      d.items.push(/** @type {any} */ ({ kind: 'feed', id: uuidv7(), feedId: '', amount: { ...amount, value: NaN, ...(amount.per === 'group' ? { referenceAnimalCount: group?.animalCount } : {}) } }));
      return syncSequence(d, uuidv7);
    });
    case 'ration-add-category': return editDraft((d) => {
      const group = state.master.feedGroup[d.groupId];
      d.items.push(/** @type {any} */ ({ kind: 'category', id: uuidv7(), categoryId: '', target: { value: NaN, basis: 'dm', per: 'group', referenceAnimalCount: group?.animalCount }, feeds: [] }));
      return syncSequence(d, uuidv7);
    });
    case 'ration-remove-item': return editDraft((d) => { d.items.splice(Number(el.dataset.index), 1); return syncSequence(d, uuidv7); });
    case 'ration-add-supplement': return editDraft((d) => {
      const x = /** @type {any} */ (d);
      const prev = rationSupplements(x).at(-1);
      x.supplements = [...rationSupplements(x), { id: uuidv7(), groupId: d.groupId, feedId: '', mode: prev?.mode ?? 'station', stationName: prev?.stationName ?? '', storageId: '', amount: { value: NaN, basis: prev?.amount?.basis ?? 'fm', per: 'animal' } }];
      return d;
    });
    case 'ration-remove-supplement': return editDraft((d) => { const x = /** @type {any} */ (d); x.supplements = rationSupplements(x).filter((_, i) => i !== Number(el.dataset.index)); return d; });
    case 'ration-add-pasture': return editDraft((d) => { const x = /** @type {any} */ (d); x.pasture = [...(x.pasture ?? []), { groupId: el.dataset.group ?? d.groupId, hoursPerDay: NaN, quality: 'medium', dmKgPerAnimal: NaN }]; return d; });
    case 'ration-remove-pasture': return editDraft((d) => { const x = /** @type {any} */ (d); x.pasture = (x.pasture ?? []).filter((/** @type {any} */ _, /** @type {number} */ i) => i !== Number(el.dataset.index)); return d; });
    case 'new-supplement-reading': return update(() => openView({ kind: 'supplement-reading', draft: newSupplementReadingDraft(el.dataset.feed), problems: [] }));
    case 'save-supplement-reading': return saveSupplementReading();
    case 'ration-move-step': return editDraft((d) => moveStep(d, d.sequence.steps[Number(el.dataset.index)].id, Number(el.dataset.delta)));
    case 'ration-remove-step': return editDraft((d) => removeStep(d, d.sequence.steps[Number(el.dataset.index)].id));
    case 'ration-split-step': return editDraft((d) => splitStep(d, d.sequence.steps[Number(el.dataset.index)].id, uuidv7()));
    case 'ration-add-step': return editDraft((d) => {
      d.sequence.steps.push(el.dataset.kind === 'timer' ? { kind: 'timer', id: uuidv7(), label: '', targetSeconds: undefined } : { kind: 'instruction', id: uuidv7(), text: '' });
      return d;
    });
    case 'select-group': return update(() => { applyGroupDefaults(el.dataset.id ?? ''); });
    case 'open-feeding': return update(() => openView({ kind: 'feeding', id: /** @type {string} */ (el.dataset.id) }));
    case 'close-view': return goBack();
    case 'void-feeding': return voidFeeding(/** @type {string} */ (el.dataset.id));
    case 'backup-save': return saveBackup();
    case 'backup-load': return document.getElementById('backup-file')?.click();
    case 'animals-dec': return update(() => { s.animalCount = Math.max(0, s.animalCount - 1); });
    case 'animals-inc': return update(() => { s.animalCount += 1; });
    case 'refusal-dec': return update(() => { s.refusalAllowance = Math.max(-0.5, Math.round((s.refusalAllowance - 0.01) * 100) / 100); });
    case 'refusal-inc': return update(() => { s.refusalAllowance = Math.round((s.refusalAllowance + 0.01) * 100) / 100; });
    case 'hours': return update(() => { s.hours = Number(el.dataset.value); });
    case 'co-animals-dec': case 'co-animals-inc': case 'co-refusal-dec': case 'co-refusal-inc': return update(() => {
      const g = el.dataset.group ?? '';
      const v = coGroupValues(g);
      if (action === 'co-animals-dec') v.animalCount = Math.max(0, v.animalCount - 1);
      if (action === 'co-animals-inc') v.animalCount += 1;
      if (action === 'co-refusal-dec') v.refusalAllowance = Math.max(-0.5, Math.round((v.refusalAllowance - 0.01) * 100) / 100);
      if (action === 'co-refusal-inc') v.refusalAllowance = Math.round((v.refusalAllowance + 0.01) * 100) / 100;
      state.setupByGroup[g] = { ...(state.setupByGroup[g] ?? { hours: s.hours, scaleMode: s.scaleMode }), ...v };
    });
    case 'mode': return update(() => { s.scaleMode = /** @type {any} */ (el.dataset.value); });
    case 'start':
      // Noch ein Rest im Wagen: erst fragen, was damit passiert
      if (wagonContents(state.events).length && state.view?.kind !== 'wagon-start') return update(() => openView({ kind: 'wagon-start' }));
      return update(() => { startNewLoading([]); if (state.view) goBack(); });
    case 'wagon-start-restload':
      return update(() => { startNewLoading([], true); goBack(); });
    case 'wagon-start-carry':
      return update(() => { startNewLoading(wagonContents(state.events).map((w) => carriedOverEntry(w))); goBack(); });
    case 'wagon-start-discard':
      return discardAllAndStart();
  }

  const a = state.active;
  if (!a) return;
  const { e, shown } = evaluate(a);
  const lastId = shown?.readingIds?.at(-1);

  if (a.phase === 'unload' || a.phase === 'unloadDone') {
    const u = /** @type {import('../core/unloading.js').UnloadSession} */ (a.unload);
    const shownId = a.ui.viewUnloadId && a.ui.viewUnloadId !== 'Σ' ? a.ui.viewUnloadId : currentUnloadGroupId(u);
    const lastOfShown = [...u.readings].reverse().find((r) => r.groupId === shownId)?.id;
    const toCurrent = () => { a.ui = { input: '' }; window.scrollTo(0, 0); };
    switch (action) {
      case 'ok':
        return update(() => {
          const value = parseInput(a.ui.input);
          if (!Number.isFinite(value)) throw new Error('Bitte eine Zahl eingeben');
          if (a.ui.editingUnloadId) { a.unload = correctUnloadReading(u, a.ui.editingUnloadId, value); a.ui.editingUnloadId = undefined; a.ui.dismissedUnloadId = undefined; }
          else {
            if (!shownId) throw new Error('Keine Gruppe offen');
            a.unload = addUnloadReading(u, { id: uuidv7(), groupId: shownId, value, at: now() });
          }
          a.ui.input = '';
        });
      case 'view-unload':
        return update(() => {
          const g = el.dataset.group;
          a.phase = 'unload';
          a.ui = { input: '', viewUnloadId: g === '__current' || g === currentUnloadGroupId(u) ? undefined : g };
          window.scrollTo(0, 0);
        });
      case 'edit-unload':
      case 'edit-last-unload':
        return update(() => {
          const rid = action === 'edit-last-unload' ? lastOfShown : el.dataset.reading;
          const r = u.readings.find((x) => x.id === rid);
          if (!r || a.ui.editingUnloadId === r.id) { a.ui.editingUnloadId = undefined; a.ui.input = ''; return; }
          a.ui.editingUnloadId = r.id;
          a.ui.input = String(r.value).replace('.', ',');
        });
      case 'empty-wagon':
        // Letzte Gruppe: alles, was noch im Wagen ist, entladen und die Gruppe abschließen
        return update(() => {
          if (!shownId) return;
          const at = now();
          a.unload = completeUnloadGroup(addUnloadReading(u, { id: uuidv7(), groupId: shownId, value: emptyWagonReading(u, shownId), at }), shownId, at);
          toCurrent();
        });
      case 'dismiss-unload': return update(() => { a.ui.dismissedUnloadId = lastOfShown; });
      case 'undo-unload':
        return update(() => {
          a.unload = undoLastUnload(u, shownId);
          a.ui.editingUnloadId = undefined; a.ui.input = '';
        });
      case 'complete-unload-group': return update(() => { if (shownId) a.unload = completeUnloadGroup(u, shownId, now()); toCurrent(); });
      case 'reopen-unload-group': return update(() => { if (shownId) a.unload = reopenUnloadGroup(u, shownId); a.ui = { input: '', dismissedUnloadId: lastOfShown }; });
      case 'resume-unload': return update(() => { a.phase = 'unload'; toCurrent(); });
      case 'back-to-load': return update(() => { a.phase = 'load'; a.ui = { input: '' }; window.scrollTo(0, 0); });
      case 'finish': return finishFeeding();
      case 'cancel': break;
      case 'key': break;
      default: return;
    }
  }

  switch (action) {
    case 'start-unload': return update(() => { a.unloadDeclined = false; beginUnloading(a); });
    case 'accept-compensation': return update(() => { /** @type {any} */ (a.session).adjust = { stepId: el.dataset.step, at: now() }; });
    case 'accept-compensation-next': return update(() => {
      /** @type {any} */ (a.session).adjust = { stepId: el.dataset.step, at: now() };
      a.session = completeStep(a.session, ration, /** @type {string} */ (el.dataset.step), now());
      a.ui = { input: '' };
    });
    case 'dismiss-compensation': return update(() => { a.ui.dismissedCompensation = el.dataset.step; });
    case 'undo-compensation': return update(() => { delete (/** @type {any} */ (a.session).adjust); a.ui.dismissedCompensation = undefined; });
    case 'compensation-mode': return update(() => { const adj = /** @type {any} */ (a.session).adjust; if (adj) adj.unloadMode = el.dataset.value; });
    case 'decline-unload': return update(() => { a.unloadDeclined = true; window.scrollTo(0, 0); });
    case 'key':
      return update(() => {
        const k = el.dataset.key ?? '';
        if (k === '⌫') a.ui.input = a.ui.input.slice(0, -1);
        else if (k === ',') { if (!a.ui.input.includes(',')) a.ui.input = (a.ui.input || '0') + ','; }
        else if (a.ui.input.length < 8) a.ui.input = a.ui.input === '0' ? k : a.ui.input + k;
      });
    case 'ok':
      return update(() => {
        const value = parseInput(a.ui.input);
        if (!Number.isFinite(value)) throw new Error('Bitte eine Zahl eingeben');
        if (a.ui.editingDmFeedId) {
          const feedId = a.ui.editingDmFeedId;
          const dmFraction = percentToFraction(value);
          a.session = changeDmFraction(a.session, ration, feedId, dmFraction, now());
          a.ui.editingDmFeedId = undefined;
          keepDmInMasterData(feedId, dmFraction);
        } else if (a.ui.editingReadingId) {
          a.session = correctReading(a.session, a.ui.editingReadingId, value);
          a.ui.editingReadingId = undefined;
          a.ui.dismissedReadingId = undefined;
        } else {
          if (!shown || shown.kind !== 'load') throw new Error('Kein Ladeschritt ausgewählt');
          const item = ration.items.find((i) => i.id === shown.itemId);
          const feedId = item?.kind === 'category' ? a.ui.selectedFeedId : undefined;
          a.session = addReading(a.session, ration, {
            id: uuidv7(), value, at: now(), stepId: shown.stepId, kind: shown.fineScale ? 'direct' : 'scale', ...(feedId ? { feedId } : {}),
          });
        }
        a.ui.input = '';
      });
    case 'view-step':
      return update(() => {
        const target = el.dataset.step;
        a.ui.viewStepId = target === '__current' || target === e.currentStepId ? undefined : target;
        window.scrollTo(0, 0);
        a.ui.editingReadingId = undefined;
        a.ui.editingDmFeedId = undefined;
        a.ui.input = '';
      });
    case 'select-feed': return update(() => { a.ui.selectedFeedId = el.dataset.feed; a.ui.editingDmFeedId = undefined; if (!a.ui.editingReadingId) a.ui.input = ''; });
    case 'dismiss': return update(() => { a.ui.dismissedReadingId = lastId; });
    case 'complete-step':
      return update(() => {
        if (shown) a.session = completeStep(a.session, ration, shown.stepId, now());
        a.ui = { input: '' };
      });
    case 'reopen-step':
      return update(() => {
        if (shown) a.session = reopenStep(a.session, shown.stepId);
        a.ui = { input: '', dismissedReadingId: lastId };
      });
    case 'reassign':
      return update(() => {
        if (lastId) a.session = reassignToNextStep(a.session, ration, lastId, now());
        a.ui = { input: '' };
      });
    case 'edit-last':
    case 'edit-reading':
      return update(() => {
        const rid = action === 'edit-last' ? lastId : el.dataset.reading;
        const r = a.session.readings.find((x) => x.id === rid);
        if (!r) return;
        if (a.ui.editingReadingId === r.id) { a.ui.editingReadingId = undefined; a.ui.input = ''; return; }
        a.ui.editingReadingId = r.id;
        a.ui.editingDmFeedId = undefined;
        a.ui.input = String(r.value).replace('.', ',');
      });
    case 'edit-dm':
      return update(() => {
        if (a.ui.editingDmFeedId) { a.ui.editingDmFeedId = undefined; a.ui.input = ''; return; }
        const feedId = el.dataset.feed ?? '';
        a.ui.editingReadingId = undefined;
        a.ui.editingDmFeedId = feedId;
        a.ui.input = String(Math.round(feeds[feedId].dmFraction * 1000) / 10).replace('.', ',');
      });
    case 'undo': return update(() => { a.session = undoLastReading(a.session); a.ui.editingReadingId = undefined; a.ui.input = ''; });
    case 'confirm-instruction': return update(() => { if (shown) a.session = completeStep(a.session, ration, shown.stepId, now()); a.ui = { input: '' }; });
    case 'timer-start': return update(() => { if (shown) a.session = startTimer(a.session, ration, shown.stepId, now()); });
    case 'timer-stop': return update(() => { if (shown) a.session = stopTimer(a.session, ration, shown.stepId, now()); a.ui = { input: '' }; });
    case 'cancel':
      return confirmDialog('Beladung abbrechen? Die Eingaben dieser Beladung gehen verloren.', { ok: 'Beladung abbrechen', cancel: 'Weiter beladen', danger: true })
        .then((ok) => { if (ok) update(() => { state.active = null; keepScreenOn(false); }); });
    case 'finish':
      return finishFeeding();
  }
}

// ---------- Nachtragen und Korrigieren ----------

const hhmm = () => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date());

function newManualDraft() {
  const groupId = state.setup.groupId ?? activeEntities(state.master.feedGroup)[0]?.id ?? '';
  const r = rationOfGroup(groupId);
  return {
    groupId, date: todayLocal(), time: hhmm(), animalCount: state.master.feedGroup[groupId]?.animalCount ?? state.setup.animalCount,
    refusalPercent: (r?.refusalAllowance ?? state.setup.refusalAllowance) * 100, hours: r?.defaultIntervalHours ?? 24, amounts: {},
  };
}

/** Entwurf für eine Korrektur aus der gültigen Fassung einer Fütterung @param {string} feedingId */
function correctionDraft(feedingId) {
  const entry = feedingHistory(state.events).find((h) => h.event.id === feedingId);
  if (!entry) return undefined;
  const p = entry.payload;
  const local = new Date(entry.occurredAt);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(local);
  const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(local);
  /** @type {Record<string, number>} */
  const amounts = {};
  for (const s of p.steps) {
    if (s.kind !== 'load') continue;
    // Kategorie-Schritte: je Futtermittel aufsummieren
    if (s.readings?.some((r) => r.feedId && r.feedId !== p.items.find((i) => i.itemId === s.itemId)?.feedId)) {
      const byFeed = {};
      for (const r of s.readings) byFeed[r.feedId] = (byFeed[r.feedId] ?? 0) + r.fmKg;
      amounts[s.stepId] = byFeed;
    } else amounts[s.stepId] = s.actualFmKg;
  }
  return {
    correctionOf: feedingId, rationId: p.rationId, groupId: p.groupId, groupName: p.groupName, feedsSnapshot: p.feeds,
    date, time, animalCount: p.animalCount, refusalPercent: p.refusalAllowance * 100, hours: p.hours, amounts, reason: '',
  };
}

/** Ration, Futtermittel, Einstellungen und Zeitpunkt eines Entwurfs @param {any} d */
function manualContext(d) {
  const ration = d.correctionOf ? state.master.ration[d.rationId] : rationOfDate(d.groupId, d.date);
  // Bei Korrekturen gilt der TS-Gehalt der ursprünglichen Fütterung
  // Bei Mischsilos zusätzlich deren gespeicherte Anteile, auch wenn das Silo inzwischen leer ist
  const base = allFeeds();
  const feeds = d.feedsSnapshot
    ? {
        ...base,
        ...Object.fromEntries(Object.entries(d.feedsSnapshot).map(([id, snap]) => [id, { ...(base[id] ?? { id, name: snap.name }), dmFraction: snap.dmFraction, ...(snap.components ? { components: snap.components } : {}) }])),
      }
    : base;
  const setup = { animalCount: d.animalCount, refusalAllowance: Number.isFinite(d.refusalPercent) ? d.refusalPercent / 100 : NaN, hours: d.hours };
  let completedAt = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') && /^\d{2}:\d{2}$/.test(d.time ?? '')) completedAt = new Date(`${d.date}T${d.time}:00`).toISOString();
  return { ration, feeds, setup, completedAt };
}

/**
 * Gruppen einer nachgetragenen oder korrigierten Fütterung. Korrektur mit mitgefütterten Gruppen: deren Werte bleiben,
 * die Hauptgruppe übernimmt Tierzahl und Restfutter aus dem Formular.
 * @param {any} d @param {{animalCount:number, refusalAllowance:number}} setup
 */
function manualGroups(d, setup) {
  const main = { groupId: d.groupId, groupName: d.groupName ?? state.master.feedGroup[d.groupId]?.name ?? '', animalCount: setup.animalCount, refusalAllowance: setup.refusalAllowance };
  const orig = d.correctionOf ? feedingHistory(state.events).find((h) => h.event.id === d.correctionOf)?.payload : undefined;
  if (!orig?.groups || orig.groups.length < 2) return [main];
  return [main, ...orig.groups.slice(1).map((/** @type {any} */ g) => ({ groupId: g.groupId, groupName: g.groupName, animalCount: g.animalCount, refusalAllowance: g.refusalAllowance }))];
}

/** @param {string} groupId @param {string} date */
const rationOfDate = (groupId, date) => activeRation(state.master.ration, groupId, date);

/** Kategorie-Schritte erfassen je Futtermittel: dort ist die Menge ein Objekt {feedId: kg} @param {any} d @param {any} ration */
function ensureCategoryAmounts(d, ration) {
  for (const s of ration?.sequence.steps ?? []) {
    const item = ration.items.find((i) => i.id === s.itemId);
    if (s.kind === 'load' && item?.kind === 'category' && (typeof d.amounts[s.id] !== 'object' || d.amounts[s.id] === null)) d.amounts[s.id] = {};
  }
}

/** Nur eingetragene Mengen; leere Felder fallen weg @param {Record<string, any>} amounts */
function cleanAmounts(amounts) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const [stepId, x] of Object.entries(amounts)) {
    if (typeof x === 'number' && Number.isFinite(x)) out[stepId] = x;
    else if (x && typeof x === 'object') {
      const inner = Object.fromEntries(Object.entries(x).filter(([, kg]) => Number.isFinite(kg)));
      if (Object.keys(inner).length) out[stepId] = inner;
    }
  }
  return out;
}

/** Soll je Schritt und Summe zum Entwurf (rechnet der Kern) @param {any} d */
function manualPreview(d) {
  const { ration, feeds, setup } = manualContext(d);
  /** @type {Record<string, any>} */
  const byStep = {};
  if (!ration) return { stepTargets: byStep, summary: '' };
  try {
    const targets = groupTargets(ration, feeds, manualGroups(d, setup), setup.hours).total;
    const actual = cleanAmounts(d.amounts);
    // Für das Soll der Rest-Schritte zählt die Summe je Schritt
    const byStepTotal = Object.fromEntries(Object.entries(actual).map(([k, x]) => [k, typeof x === 'number' ? x : Object.values(x).reduce((a, b) => a + b, 0)]));
    for (const t of stepTargets(ration, targets, byStepTotal)) byStep[t.stepId] = t;
    // Kategorie-Positionen werden in TM bewertet: Soll in TM zeigen
    for (const s of ration.sequence.steps) {
      const item = s.kind === 'load' ? ration.items.find((i) => i.id === s.itemId) : undefined;
      if (item?.kind === 'category') byStep[s.id] = { type: 'category', dmKg: targets.items.find((x) => x.itemId === item.id)?.dmKg ?? 0 };
    }
    let n = 0;
    const p = buildManualFeedingPayload({ ration, feedsById: feeds, setup, amounts: actual, completedAt: new Date().toISOString(), newId: () => `vorschau-${++n}` });
    return { stepTargets: byStep, summary: manualSummary(targets, p.totals) };
  } catch {
    return { stepTargets: byStep, summary: 'Soll erscheint, sobald Tierzahl, Restfutter und Stunden stimmen.' };
  }
}

/** Soll-Texte und Summe aktualisieren, ohne neu zu zeichnen (Tastatur bleibt offen) @param {any} d */
function refreshManual(d) {
  const preview = manualPreview(d);
  for (const [stepId, t] of Object.entries(preview.stepTargets)) {
    const el = document.getElementById(`t-${stepId}`);
    if (el) el.textContent = stepTargetText(t);
  }
  const sum = document.getElementById('manual-summary');
  if (sum) sum.innerHTML = preview.summary;
}

async function saveManual() {
  const v = state.view;
  if (v?.kind !== 'manual') return;
  const d = v.draft;
  const { ration, feeds, setup, completedAt } = manualContext(d);
  if (!ration) return;
  // Leere Felder zählen als „nicht eingetragen“ (0 kg)
  const amounts = cleanAmounts(d.amounts);
  const problems = validateManualFeeding({ ration, amounts, completedAt, now: now(), setup, correction: !!d.correctionOf, reason: d.reason ?? '' });
  if (!Number.isFinite(setup.refusalAllowance) || setup.refusalAllowance < 0) problems.push('Bitte den Restfutter-Zuschlag in % angeben.');
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  try {
    const groupName = d.groupName ?? state.master.feedGroup[d.groupId]?.name;
    let payload = buildManualFeedingPayload({ ration, feedsById: feeds, groupName, groupId: d.groupId, groups: manualGroups(d, setup), setup, amounts, completedAt, newId: uuidv7 });
    if (d.correctionOf) {
      const orig = feedingHistory(state.events).find((h) => h.event.id === d.correctionOf);
      if (orig) payload = carryOverGroups(orig.payload, payload);
      await recordEvent(EVENT_TYPES.feedingCorrected, { feedingId: d.correctionOf, reason: d.reason.trim(), replacement: payload }, completedAt);
      state.message = 'Korrektur gespeichert. Das Original bleibt sichtbar.';
    } else {
      await recordEvent(EVENT_TYPES.feedingCompleted, payload, completedAt);
      state.message = 'Fütterung nachgetragen.';
    }
    goBack();
  } catch (err) {
    update(() => { v.problems = [err instanceof Error ? err.message : String(err)]; });
  }
}

// ---------- Lager ----------

/** Charge des aktuellen Ladeschritts (gewählt oder FIFO), als Vorschlag für einen Verwurf während der Beladung */
function currentLoadingBatch() {
  const a = state.active;
  if (!a) return undefined;
  const { shown } = evaluate(a);
  const item = shown ? ration.items.find((i) => i.id === shown.itemId) : undefined;
  const feedId = item?.kind === 'feed' ? item.feedId : item?.kind === 'category' ? a.ui.selectedFeedId ?? item.feeds[0]?.feedId : undefined;
  if (!feedId) return undefined;
  return a.session.batchChoice?.[feedId] ?? fifoBatch(currentStock(), feedId)?.id;
}

/** Bestand zwischenspeichern, solange sich die Ereignisse nicht ändern (Beladung zeichnet bei jeder Eingabe neu) */
let stockCache = { events: /** @type {any} */ (null), minute: '', stock: /** @type {any} */ (null) };

/** Futtermittel einschließlich der Silos als Mischung (für Rationen) */
function allFeeds() {
  if (restCache.events !== state.events || restCache.master !== state.master) restCache = { events: state.events, master: state.master, feeds: restFeeds(state.events, state.master) };
  return { ...state.master.feed, ...storageMixFeeds(currentStock(), state.master), ...restCache.feeds };
}
/** Restbeladung je Herkunftsgruppe, neu berechnet nur wenn sich Ereignisse oder Stammdaten ändern */
let restCache = /** @type {{events: any, master: any, feeds: Record<string, any>}} */ ({ events: null, master: null, feeds: {} });

/** Stammdaten für den Rations-Editor: Futtermittel einschließlich Silos */
const masterForRations = () => ({ ...state.master, feed: allFeeds() });

/** Bestand jetzt (aus allen Ereignissen) */
function currentStock() {
  const t = now();
  if (stockCache.events !== state.events || stockCache.minute !== t.slice(0, 16)) {
    stockCache = { events: state.events, minute: t.slice(0, 16), stock: computeStock(state.events, { feeds: state.master.feed, storages: state.master.storage, asOf: t }) };
  }
  return stockCache.stock;
}

/** Ereignis speichern und neu laden @param {string} type @param {any} payload @param {string} [occurredAt] */
async function recordEvent(type, payload, occurredAt) {
  const at = now();
  await store.addEvent(makeEvent({ id: uuidv7(), type, deviceId: state.deviceId, occurredAt: occurredAt ?? at, recordedAt: at, payload: JSON.parse(JSON.stringify(payload)) }));
  await reloadEvents();
}

/** Zeitpunkt zu einem Datum: heute = jetzt, sonst 12 Uhr @param {string} date */
const occurredOn = (date) => (date === todayLocal() ? now() : new Date(`${date}T12:00:00`).toISOString());

/** @param {string} [feedId] */
function newBatchDraft(feedId) {
  const storages = activeEntities(state.master.storage);
  const pricePerT = feedId ? suggestBatchPrice(state.events, feedId) : undefined;
  return { feedId: feedId ?? '', storageId: storages.length === 1 ? storages[0].id : '', date: todayLocal(), pricePerT, priceProvisional: pricePerT !== undefined };
}

async function saveBatch() {
  const v = state.view;
  if (v?.kind !== 'batch-new') return;
  const d = v.draft;
  const opt = (x) => (Number.isFinite(x) ? x : undefined);
  const batch = {
    feedId: d.feedId, storageId: d.storageId, fmKg: d.fmKg, date: d.date,
    count: opt(d.count), balesWeighed: Number.isFinite(d.count) ? !!d.balesWeighed : undefined, dmFraction: Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : undefined,
    pricePerT: opt(d.pricePerT), priceProvisional: Number.isFinite(d.pricePerT) ? !!d.priceProvisional : undefined, note: d.note?.trim() || undefined,
  };
  const problems = validateBatch(batch, { feeds: state.master.feed, storages: state.master.storage, today: todayLocal() });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const { date, ...payload } = /** @type {any} */ (batch);
  // Kommt ein anderes Futtermittel in ein Lager mit Bestand: nachfragen, wie entnommen wird
  if (needsWithdrawalChoice(currentStock(), batch.storageId, batch.feedId)) {
    const st = state.master.storage[batch.storageId];
    return update(() => openView({ kind: 'withdrawal', storageId: batch.storageId, draft: { choice: withdrawalMode(st) }, pending: { payload, occurredAt: occurredOn(date) } }));
  }
  try {
    await recordEvent(EVENT_TYPES.batchStored, payload, occurredOn(date));
    state.message = `${state.master.feed[batch.feedId].name} eingelagert.`;
    goBack();
  } catch (err) {
    update(() => { state.message = `Einlagern fehlgeschlagen: ${err}`; });
  }
}

/** Entnahme des Lagers speichern, dann die vorgemerkte Charge einlagern */
async function confirmWithdrawal() {
  const v = state.view;
  if (v?.kind !== 'withdrawal') return;
  try {
    const before = state.master.storage[v.storageId];
    const { mixed, ...rest } = /** @type {any} */ (before);
    await saveMasterData('storage', before, { ...rest, withdrawal: v.draft.choice });
    await recordEvent(EVENT_TYPES.batchStored, v.pending.payload, v.pending.occurredAt);
    state.message = `${state.master.feed[v.pending.payload.feedId]?.name ?? ''} eingelagert.`;
    goBackTimes(2);
  } catch (err) {
    update(() => { state.message = `Einlagern fehlgeschlagen: ${err}`; });
  }
}

/** @param {number} fmKg */
async function recordInventory(fmKg) {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  await recordEvent(EVENT_TYPES.inventoryCounted, { batchId: v.id, fmKg });
  update(() => { v.mode = undefined; state.message = fmKg === 0 ? 'Charge als leer gemeldet.' : 'Inventur gespeichert.'; });
}

async function saveStoredDate() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'batch') return;
  const date = /** @type {HTMLInputElement} */ (document.getElementById('stored-date'))?.value ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return update(() => { v.problems = ['Bitte ein Datum wählen.']; });
  const storedAt = new Date(`${date}T00:00:00`).toISOString();
  if (storedAt > now()) return update(() => { v.problems = ['Das Datum liegt in der Zukunft.']; });
  await recordEvent(EVENT_TYPES.batchCorrected, { batchId: v.id, storedAt });
  update(() => { v.mode = undefined; v.problems = []; state.message = 'Einlagerungsdatum geändert.'; });
}

async function saveMove() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'batch') return;
  const b = currentStock().batches[v.id];
  const kg = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('move-kg'))?.value ?? '');
  const problems = [];
  if (!v.moveTo) problems.push('Bitte das Lager wählen, in das umgelagert wird.');
  if (!(kg > 0)) problems.push('Bitte eine Menge größer 0 eingeben.');
  else if (b && kg > b.remainingFmKg + 0.5) problems.push(`In der Charge sind nur ${formatKg(b.remainingFmKg)}.`);
  if (problems.length) return update(() => { v.problems = problems; });
  await recordEvent(EVENT_TYPES.batchMoved, { batchId: v.id, toStorageId: v.moveTo, fmKg: Math.min(kg, b?.remainingFmKg ?? kg) });
  update(() => { v.mode = undefined; v.problems = []; state.message = `${formatKg(kg)} nach ${state.master.storage[v.moveTo]?.name ?? ''} umgelagert.`; });
}

async function saveFeedDirect() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'batch') return;
  const b = currentStock().batches[v.id];
  if (!b) return;
  const kg = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('feed-kg'))?.value ?? '');
  const hours = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('feed-hours'))?.value ?? '');
  const g = state.master.feedGroup[v.feedGroup ?? ''];
  const feed = state.master.feed[b.feedId];
  const lines = [{ batchId: b.id, feedId: b.feedId, name: feed?.name ?? '', dmFraction: b.dmFraction ?? feed?.dmFraction ?? 0, fmKg: kg }];
  const input = { groupId: g?.id ?? '', animalCount: g?.animalCount ?? 0, hours, lines };
  const problems = validateBaleFeeding(input);
  if (kg > b.remainingFmKg + 0.5) problems.push(`In der Charge sind nur ${formatKg(b.remainingFmKg)}.`);
  if (problems.length) return update(() => { v.problems = problems; });
  const at = now();
  const payload = buildBaleFeedingPayload({ ...input, groupName: g?.name, completedAt: at, newId: uuidv7 });
  await store.addEvent(makeEvent({ id: uuidv7(), type: EVENT_TYPES.feedingCompleted, deviceId: state.deviceId, occurredAt: at, recordedAt: at, payload }));
  await reloadEvents();
  update(() => { v.mode = undefined; v.problems = []; state.message = `${formatKg(kg)} an ${g?.name ?? ''} verfüttert.`; });
}

async function saveInventory() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const kg = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('inv-kg'))?.value ?? '');
  if (!(kg >= 0)) return update(() => { v.problems = ['Bitte den gezählten Bestand in kg eingeben.']; });
  await recordInventory(kg);
}

async function savePrice() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const price = parseInput(/** @type {HTMLInputElement} */ (document.getElementById('price-eur'))?.value ?? '');
  if (!(price >= 0)) return update(() => { v.problems = ['Bitte einen Preis in €/t eingeben.']; });
  const provisional = /** @type {HTMLInputElement} */ (document.getElementById('price-prov'))?.checked ?? false;
  await recordEvent(EVENT_TYPES.batchPriceChanged, { batchId: v.id, pricePerT: price, provisional });
  update(() => { v.mode = undefined; state.message = 'Preis gespeichert.'; });
}

async function voidBatch() {
  const v = state.view;
  if (v?.kind !== 'batch') return;
  const reason = await voidReasonDialog('Einlagerung stornieren?');
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId: v.id, reason: reason.trim() || undefined });
  state.message = 'Einlagerung storniert.';
  goBack();
}

async function saveDiscard() {
  const v = state.view;
  if (v?.kind !== 'discard') return;
  const d = v.draft;
  const stock = currentStock();
  const discard = { batchId: d.batchId, fmKg: d.fmKg, reason: d.reason ?? '' };
  const problems = validateDiscard(discard, stock);
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const b = stock.batches[d.batchId];
  await recordEvent(EVENT_TYPES.discardRecorded, { ...discard, feedId: b.feedId, storageId: b.storageId, note: d.note?.trim() || undefined, feedingId: state.active?.feedingId });
  state.message = `Verwurf von ${d.fmKg} kg gebucht.`;
  goBack();
}

async function saveStorage() {
  const v = state.view;
  if (v?.kind !== 'storage') return;
  const before = v.id ? state.master.storage[v.id] : undefined;
  const d = v.draft;
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: (d.name ?? '').trim(), kind: d.kind ?? 'bunker',
    capacityFmKg: Number.isFinite(d.capacityFmKg) ? d.capacityFmKg : undefined, weatherExposed: d.weatherExposed || undefined,
    withdrawal: d.withdrawal ?? withdrawalMode(d), order: d.order === 'lifo' ? 'lifo' : undefined, mixed: undefined };
  const problems = validateStorage(after, state.master.storage);
  if (problems.length) return update(() => { v.problems = problems; });
  await commitMasterData('storage', before, after, { kind: 'storages' }, `„${after.name}“ gespeichert.`);
}

/** @param {boolean} archived */
async function archiveStorage(archived) {
  const v = state.view;
  if (v?.kind !== 'storage' || !v.id) return;
  const before = state.master.storage[v.id];
  await commitMasterData('storage', before, { ...before, archived: archived || undefined }, { kind: 'storages' }, `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`);
}

// ---------- TS-Messung ----------

/** Futtermittel aus den heute gültigen Rationen (für die Auswahl zuerst) */
function feedsInActiveRations() {
  const ids = [];
  for (const g of activeEntities(state.master.feedGroup)) {
    for (const i of rationOfGroup(g.id)?.items ?? []) {
      for (const f of i.kind === 'feed' ? [i.feedId] : i.kind === 'category' ? i.feeds.map((x) => x.feedId) : []) if (!ids.includes(f)) ids.push(f);
    }
  }
  return ids;
}

/** Futtermittel mit Zufütterung in nicht archivierten Rationen */
function supplementFeedIds() {
  return [...new Set(activeEntities(state.master.ration).flatMap((r) => rationSupplements(r).map((x) => x.feedId)))].filter((id) => state.master.feed[id]);
}

/** Letzter Ist-Verbrauch eines Futtermittels @param {string} feedId */
function lastSupplementReading(feedId) {
  const voided = new Set(state.events.filter((e) => e.type === 'entry.voided').map((e) => e.payload.eventId));
  return state.events.filter((e) => e.type === EVENT_TYPES.supplementConsumed && !voided.has(e.id) && e.payload.feedId === feedId)
    .sort((a, b) => (a.payload.to < b.payload.to ? 1 : -1))[0]?.payload;
}

/** @param {string} [feedId] */
function newSupplementReadingDraft(feedId) {
  const ids = supplementFeedIds();
  const id = feedId ?? (ids.length === 1 ? ids[0] : '');
  const last = id ? lastSupplementReading(id) : undefined;
  const shift = (/** @type {string} */ d, /** @type {number} */ n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const to = shift(todayLocal(), -1);
  const from = last && last.to < to ? shift(last.to, 1) : shift(to, -6);
  return { feedId: id, from, to };
}

/** Geschätzter Verbrauch eines Futtermittels in einem Zeitraum (ohne Ist-Werte) @param {any} d */
function supplementEstimate(d) {
  if (!d.feedId || !/^\d{4}-\d{2}-\d{2}$/.test(d.from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(d.to ?? '') || d.from > d.to) return undefined;
  const events = state.events.filter((e) => e.type !== EVENT_TYPES.supplementConsumed);
  const sum = supplementSummary(supplementUse(events, { asOf: now() }), { from: d.from, to: d.to });
  return sum.feeds.find((f) => f.feedId === d.feedId)?.fmKg ?? 0;
}

async function saveSupplementReading() {
  const v = state.view;
  if (v?.kind !== 'supplement-reading') return;
  const d = v.draft;
  const reading = { feedId: d.feedId, from: d.from, to: d.to, fmKg: d.fmKg, note: d.note?.trim() || undefined };
  const problems = validateSupplementReading(reading, { feeds: state.master.feed, today: todayLocal(), events: state.events });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  try {
    await recordEvent(EVENT_TYPES.supplementConsumed, reading);
    state.message = `Verbrauch gespeichert: ${state.master.feed[d.feedId]?.name ?? ''} ${formatStock(d.fmKg)}.`;
    goBack();
  } catch (err) {
    update(() => { v.problems = [String(err)]; });
  }
}

/** @param {string} [feedId] */
function newDmDraft(feedId) {
  return { feedId: feedId ?? '', method: 'microwave', date: todayLocal(), time: hhmm(), retroactive: false };
}

/** TS-Gehalt aus dem Entwurf (rechnet der Kern), null wenn unvollständig @param {any} d */
function draftDm(d) {
  if (d.method === 'lab') return Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : null;
  if (!Number.isFinite(d.wetG) || !Number.isFinite(d.dryG)) return null;
  return dmFromWeights({ wetG: d.wetG, dryG: d.dryG, tareG: Number.isFinite(d.tareG) ? d.tareG : 0 });
}

async function saveDm() {
  const v = state.view;
  if (v?.kind !== 'dm') return;
  const d = v.draft;
  const validFrom = /^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') && /^\d{2}:\d{2}$/.test(d.time ?? '') ? new Date(`${d.date}T${d.time}:00`).toISOString() : '';
  const lab = d.method === 'lab';
  const m = {
    feedId: d.feedId, method: d.method, validFrom, retroactive: d.retroactive || undefined, note: d.note?.trim() || undefined,
    ...(lab ? { dmFraction: Number.isFinite(d.dmPercent) ? d.dmPercent / 100 : NaN }
      : { wetG: d.wetG, dryG: d.dryG, tareG: Number.isFinite(d.tareG) ? d.tareG : undefined }),
  };
  const problems = validateDmMeasurement(m, { feeds: state.master.feed, now: now() });
  if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
  const dmFraction = /** @type {number} */ (draftDm(d));
  try {
    await recordEvent(EVENT_TYPES.dmMeasured, { ...m, dmFraction }, validFrom);
    // Neueste Messung wird zum aktuellen TS-Gehalt des Futtermittels
    const newest = dmHistory(state.events, d.feedId)[0];
    const feed = state.master.feed[d.feedId];
    if (newest?.payload.validFrom === validFrom && feed.dmFraction !== dmFraction) {
      await saveMasterData('feed', feed, { ...feed, dmFraction });
      await reloadEvents();
    }
    state.message = `TS-Messung gespeichert: ${feed.name} ${formatPercent(dmFraction)}.`;
    goBack();
  } catch (err) {
    update(() => { v.problems = [String(err)]; });
  }
}

// ---------- Abgleich ----------

async function saveDeviceName() {
  const name = /** @type {HTMLInputElement|null} */ (document.getElementById('device-name'))?.value.trim() ?? '';
  if (!name) return update(() => { state.message = 'Bitte einen Namen für dieses Gerät eingeben.'; });
  const before = state.master.device[state.deviceId];
  const changed = await saveMasterData('device', before, { ...(before ?? {}), id: state.deviceId, name });
  await reloadEvents();
  update(() => { state.message = changed ? `Gerätename „${name}“ gespeichert.` : 'Keine Änderung.'; });
}

/**
 * Konflikt bestätigen; mit eventId den Wert dieser Änderung übernehmen.
 * @param {string} key @param {string} [chosenEventId]
 */
async function resolveConflict(key, chosenEventId) {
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
    state.message = left ? `Erledigt. Noch ${left} offen.` : 'Alle Konflikte erledigt.';
    if (!left) goBack();
    else render();
  } catch (err) {
    update(() => { state.message = `Konnte nicht gespeichert werden: ${err}`; });
  }
}

/** Dateien aus dem Teilen-Menü (Android) einlesen, die der Service Worker im Posteingang abgelegt hat */
async function processShareInbox() {
  if (!('caches' in window) || !new URLSearchParams(location.search).has('share')) return;
  history.replaceState(null, '', location.pathname);
  const inbox = await caches.open('omr-share-inbox');
  for (const req of await inbox.keys()) {
    const res = await inbox.match(req);
    if (res) {
      const name = decodeURIComponent(res.headers.get('X-Filename') ?? 'geteilt.omr.json');
      await loadBackup(new File([await res.blob()], name));
    }
    await inbox.delete(req);
  }
}

// ---------- Kategorien ----------

async function saveCategory() {
  const v = state.view;
  if (v?.kind !== 'category') return;
  const before = v.id ? state.master.feedCategory[v.id] : undefined;
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: (v.draft.name ?? '').trim(), parentId: v.draft.parentId || undefined };
  const problems = validateFeedCategory(after, state.master.feedCategory);
  if (problems.length) return update(() => { v.problems = problems; });
  await commitMasterData('feedCategory', before, after, { kind: 'categories' }, `„${after.name}“ gespeichert.`);
}

/** @param {boolean} archived */
async function archiveCategory(archived) {
  const v = state.view;
  if (v?.kind !== 'category' || !v.id) return;
  const before = state.master.feedCategory[v.id];
  await commitMasterData('feedCategory', before, { ...before, archived: archived || undefined }, { kind: 'categories' }, `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`);
}

// ---------- Rationen ----------

/** @param {string} groupId */
function newRationDraft(groupId) {
  const current = rationOfGroup(groupId);
  /** @type {import('../core/types.js').Ration} */
  const draft = {
    id: uuidv7(), groupId, name: '', validFrom: todayLocal(),
    refusalAllowance: current?.refusalAllowance ?? 0, defaultIntervalHours: current?.defaultIntervalHours ?? 24,
    items: [], sequence: { free: false, timing: false, steps: [] },
  };
  openView({ kind: 'ration', draft, problems: [] });
}

function copyRationDraft() {
  const v = state.view;
  if (v?.kind !== 'ration' || !v.id) return;
  const source = state.master.ration[v.id];
  state.view = { kind: 'ration', draft: copyRation(source, { id: uuidv7(), name: `${source.name} (Kopie)`, validFrom: todayLocal() }), problems: [] };
  state.message = 'Kopie angelegt, noch nicht gespeichert. Bitte Name und „Gültig ab“ prüfen.';
  window.scrollTo(0, 0);
}

/** Entwurf strukturell ändern und neu zeichnen @param {(d: import('../core/types.js').Ration) => import('../core/types.js').Ration} fn */
function editDraft(fn) {
  const v = state.view;
  if (v?.kind !== 'ration') return;
  update(() => { v.draft = fn(v.draft); });
}

async function saveRation() {
  const v = state.view;
  if (v?.kind !== 'ration') return;
  /** @type {any} */
  const draft = { ...v.draft, name: (v.draft.name ?? '').trim() };
  // Mitgefütterte Gruppen: Eingabe kg FM je Gruppe in kg TM je Tier umrechnen (TM bleibt bei TS-Änderungen gleich)
  const co = rationCoGroups(draft).filter((g) => g.groupId !== draft.groupId).map((/** @type {any} */ g) => {
    const out = { groupId: g.groupId, dmKgPerAnimal: g.dmKgPerAnimal, referenceAnimalCount: g.referenceAnimalCount, canFeedAlone: g.canFeedAlone };
    if (g.inputFmKg !== undefined) {
      try { out.dmKgPerAnimal = g.inputFmKg > 0 ? coGroupDmPerAnimal(draft, allFeeds(), { fmKg: g.inputFmKg, animalCount: g.referenceAnimalCount }) : 0; } catch { out.dmKgPerAnimal = 0; }
    } else if (out.dmKgPerAnimal === undefined) {
      // ältere Fassung ohne Menge: gleiche Menge je Tier wie die Hauptgruppe
      try { out.dmKgPerAnimal = feedingTargets(draft, allFeeds(), { animalCount: 1, refusalAllowance: 0, hours: 24 }).totalDmKg; } catch { out.dmKgPerAnimal = 0; }
    }
    return out;
  });
  draft.coGroups = co.length ? co : undefined;
  delete draft.groupIds;
  // Zufütterung und Weide: leere Angaben weglassen
  const sup = rationSupplements(draft).map((/** @type {any} */ x) => ({ ...x, stationName: x.mode === 'station' ? x.stationName?.trim() || undefined : undefined, storageId: x.storageId || undefined }));
  draft.supplements = sup.length ? sup : undefined;
  draft.pasture = draft.pasture?.length ? draft.pasture : undefined;
  const problems = [...validateRation(draft, allFeeds(), state.master.feedGroup), ...validateRationExtras(draft, allFeeds(), state.master.storage)];
  if (problems.length) {
    update(() => { v.problems = problems; });
    window.scrollTo(0, 0);
    return;
  }
  const before = state.master.ration[draft.id];
  await commitMasterData('ration', before, draft, { kind: 'rations' }, `„${draft.name}“ gespeichert.`);
  // Starteinstellungen an die (neue) gültige Ration der gewählten Gruppe anpassen
  if (state.setup.groupId === draft.groupId) update(() => applyGroupDefaults(draft.groupId));
}

/** @param {boolean} archived */
async function archiveRation(archived) {
  const v = state.view;
  if (v?.kind !== 'ration' || !v.id) return;
  const before = state.master.ration[v.id];
  await commitMasterData('ration', before, { ...before, archived: archived || undefined }, { kind: 'rations' }, `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`);
}

/** Wert eines Eingabefelds lesen @param {HTMLInputElement|HTMLSelectElement} el */
function boundValue(el) {
  const type = el.dataset.type;
  if (!type) return el.value;
  if (type === 'check') return /** @type {HTMLInputElement} */ (el).checked;
  const n = parseInput(el.value);
  if (type === 'percent') return n / 100;
  if (type === 'minutes') return Number.isFinite(n) ? Math.round(n * 60) : undefined;
  return n;
}

/** @param {any} obj @param {string} path @param {any} value */
function setPath(obj, path, value) {
  const keys = path.split('.');
  let target = obj;
  for (const k of keys.slice(0, -1)) target = target[k];
  target[keys.at(-1) ?? ''] = value;
}

// Eingaben im Rations-Editor direkt in den Entwurf schreiben, ohne neu zu zeichnen (Tastatur bleibt offen)
// Protokoll: Zeitraum und Gerät neu zeichnen, Suche nur die Liste (Tastatur bleibt offen)
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const key = el.dataset.journal;
  if (!key || key === 'q') return;
  update(() => {
    const j = state.journal;
    if (key === 'deviceId') j.deviceId = el.value;
    else { j[/** @type {'from'|'to'} */ (key)] = el.value; j.preset = undefined; }
    if (j.from && j.to && j.from > j.to) [j.from, j.to] = [j.to, j.from];
  });
});
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  if (el.dataset.journal !== 'q') return;
  state.journal.q = el.value;
  const list = document.getElementById('journal-list');
  if (list) list.innerHTML = journalListHtml();
});

/** Gefilterte Einträge des Protokolls */
function journalFiltered() {
  const j = state.journal;
  if (j.preset && j.preset !== 'all' && (!j.from || !j.to)) Object.assign(j, periodPreset(/** @type {any} */ (j.preset), todayLocal()));
  return filterJournal(journalEntries(state.events), { categories: /** @type {any} */ (j.categories), from: j.from || undefined, to: j.to || undefined, deviceId: j.deviceId || undefined });
}

function journalListHtml() {
  return renderJournalList(journalFiltered(), { master: state.master, byId: new Map(state.events.map((e) => [e.id, e])), ownDeviceId: state.deviceId, q: state.journal.q, limit: state.journal.limit });
}

function renderJournalTab() {
  const ids = [...new Set(state.events.map((e) => e.deviceId))];
  const devices = ids.map((id) => ({ id, name: deviceName(state.master, id, state.deviceId) }));
  return renderJournal(state.journal, { devices, presets: PRESETS, list: journalListHtml(), count: journalFiltered().length });
}

// Zeitraum und Gruppe der Auswertung
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const key = el.dataset.report;
  if (!key) return;
  update(() => {
    const rp = state.report;
    if (key === 'groupId') rp.groupId = el.value;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) { rp[/** @type {'from'|'to'} */ (key)] = el.value; rp.preset = undefined; }
    if (rp.from > rp.to) [rp.from, rp.to] = [rp.to, rp.from];
    rp.selectedDay = undefined;
  });
});

// Weitere Gruppen einer Ration
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const id = el.dataset.rationGroup;
  if (id === undefined) return;
  editDraft((d) => {
    const co = rationCoGroups(d).filter((g) => g.groupId !== id && g.groupId !== d.groupId);
    if (el.checked) co.push({ groupId: id, referenceAnimalCount: state.master.feedGroup[id]?.animalCount, canFeedAlone: false });
    const out = /** @type {any} */ ({ ...d, coGroups: co.length ? co : undefined });
    delete out.groupIds;
    return out;
  });
});
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const id = el.dataset.cgAlone;
  if (id === undefined) return;
  editDraft((d) => /** @type {any} */ ({ ...d, coGroups: rationCoGroups(d).map((g) => (g.groupId === id ? { ...g, canFeedAlone: el.checked } : g)) }));
});
// Menge einer mitgefütterten Gruppe: ohne Neuzeichnen übernehmen, nur den Hinweis aktualisieren
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const key = el.dataset.cg;
  const v = state.view;
  if (!key || v?.kind !== 'ration') return;
  const [id, field] = key.split(':');
  const value = parseInput(el.value);
  const d = /** @type {any} */ (v.draft);
  d.coGroups = rationCoGroups(d).map((g) => (g.groupId === id ? { ...g, [field]: Number.isFinite(value) ? value : undefined } : g));
  delete d.groupIds;
  const g = d.coGroups.find((/** @type {any} */ x) => x.groupId === id);
  const animals = g.referenceAnimalCount;
  const hint = document.getElementById(`cg-hint-${id}`);
  if (hint && g.inputFmKg !== undefined && animals > 0) hint.textContent = `≈ ${formatKg(g.inputFmKg / animals)} FM je Tier und Tag`;
});

// Auswahlfeld „＋ Neu …“: Futtermittel oder Lagerort anlegen, danach zurück und gleich ausgewählt
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  if (el.value !== '__new' || !el.dataset.new) return;
  ev.stopImmediatePropagation();
  const v = state.view;
  const field = el.dataset.bind ?? '';
  el.value = v && 'draft' in v ? (/** @type {any} */ (v).draft[field] ?? '') : '';
  pendingSelect = { field, id: '' };
  update(() => openView(el.dataset.new === 'feed' ? { kind: 'feed', draft: { stockTracked: true }, problems: [] } : { kind: 'storage', draft: { kind: 'bunker' }, problems: [] }));
}, true);

// Ballen vorlegen: Gruppen an/aus, Gewicht und Verwurf je Charge
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = state.view;
  if (v?.kind !== 'bales') return;
  if (el.dataset.baleGroup !== undefined) {
    update(() => {
      const set = new Set(v.draft.groupIds);
      if (el.checked) set.add(el.dataset.baleGroup); else set.delete(el.dataset.baleGroup);
      v.draft.groupIds = [...set];
    });
  }
  const w = el.dataset.baleWeight;
  const dsc = el.dataset.baleDiscard;
  if (w !== undefined || dsc !== undefined) {
    const x = parseInput(el.value);
    const m = w !== undefined ? v.draft.weights : v.draft.discards;
    m[/** @type {string} */ (w ?? dsc)] = Number.isFinite(x) ? x : undefined;
    // Neu zeichnen erst nach dem Wechsel des Feldes, sonst stört es den Fokuswechsel
    setTimeout(() => render(), 0);
  }
});

// Reserve (Rest für eine andere Gruppe) am Start ein- und ausschalten
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const id = el.dataset.reserve;
  if (id === undefined) return;
  update(() => {
    const set = new Set(state.setup.reserves ?? []);
    if (el.checked) set.add(id); else set.delete(id);
    state.setup.reserves = [...set];
  });
});

// Mitgefütterte Gruppen am Start ein- und ausschalten
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const id = el.dataset.cogroup;
  if (id === undefined) return;
  update(() => {
    const set = new Set(state.setup.coGroups ?? []);
    if (el.checked) set.add(id); else set.delete(id);
    state.setup.coGroups = [...set];
  });
});

// Chargenwahl am Ladeschritt
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  const a = state.active;
  if (!a || el.dataset.batchFeed === undefined) return;
  update(() => { a.session = chooseBatch(a.session, ration, /** @type {string} */ (el.dataset.batchFeed), el.value); });
});

// Vorschau und Summen schon beim Tippen aktualisieren (kurz verzögert), nicht erst beim Verlassen des Felds:
// Sonst ändert sich die Höhe genau in dem Moment, in dem man auf „Speichern“ tippt, und der Tipp geht ins Leere.
/** @type {ReturnType<typeof setTimeout>|undefined} */
let liveTimer;
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (!v?.draft || !el.dataset.bind) return;
  setPath(v.draft, el.dataset.bind, boundValue(el));
  // Ballen einlagern: Anzahl, Menge und Gewicht je Ballen ergänzen sich gegenseitig (rechnet der Kern)
  if (v.kind === 'batch-new' && ['count', 'fmKg', 'kgPerBale'].includes(el.dataset.bind)) {
    v.draft.baleEdited = [...(v.draft.baleEdited ?? []).filter((/** @type {string} */ f) => f !== el.dataset.bind), el.dataset.bind];
    const done = completeBaleFields(v.draft, v.draft.baleEdited);
    if (done) {
      v.draft[done.field] = done.value;
      const target = /** @type {HTMLInputElement|null} */ (document.querySelector(`[data-bind="${done.field}"]`));
      if (target) target.value = String(Math.round(done.value * 10) / 10).replace('.', ',');
    }
  }
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    if (state.view !== v) return;
    if (v.kind === 'manual') refreshManual(v.draft);
    if (v.kind === 'dm') {
      const box = document.getElementById('dm-result');
      if (box) box.innerHTML = dmResultText(draftDm(v.draft), state.master.feed[v.draft.feedId]?.dmFraction);
    }
    if (v.kind === 'ration') {
      const preview = document.getElementById('ration-preview');
      if (preview) preview.innerHTML = renderRationPreview(v.draft, masterForRations());
    }
  }, 150);
});

app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (!v?.draft) return;
  if (el.dataset.bind) {
    setPath(v.draft, el.dataset.bind, boundValue(el));
    // Neue Charge: beim Wechsel des Futtermittels den Preis der letzten Charge vorschlagen
    if (v.kind === 'batch-new' && el.dataset.bind === 'feedId' && !Number.isFinite(v.draft.pricePerT)) {
      v.draft.pricePerT = suggestBatchPrice(state.events, v.draft.feedId);
      v.draft.priceProvisional = v.draft.pricePerT !== undefined;
    }
    if (el.dataset.catSelect !== undefined) {
      const item = /** @type {any} */ (v.draft.items[Number(el.dataset.catSelect)]);
      item.feeds = feedsInCategory(item.categoryId, state.master.feed, state.master.feedCategory).map((f) => ({ feedId: f.id }));
    }
    if (el.dataset.rerender !== undefined) return update(() => {});
    if (v.kind === 'manual') return refreshManual(v.draft);
    if (v.kind !== 'ration') return;
    const preview = document.getElementById('ration-preview');
    if (preview) preview.innerHTML = renderRationPreview(v.draft, masterForRations());
    return;
  }
  if (el.dataset.unit !== undefined) {
    const item = /** @type {any} */ (v.draft.items[Number(el.dataset.unit)]);
    const unit = AMOUNT_UNITS.find((u) => u.key === el.value);
    if (!item || !unit) return;
    const key = item.kind === 'category' ? 'target' : 'amount';
    const spec = { ...item[key], basis: unit.basis, per: unit.per };
    if (unit.per === 'group') spec.referenceAnimalCount ??= state.master.feedGroup[v.draft.groupId]?.animalCount;
    else delete spec.referenceAnimalCount;
    item[key] = spec;
    // Grenzen einer Kategorie-Position folgen dem Bezug des Ziels
    if (item.kind === 'category') for (const f of item.feeds) for (const k of ['min', 'max']) if (f[k]) f[k] = { ...spec, value: f[k].value };
    return update(() => {});
  }
  if (el.dataset.catFeed !== undefined) {
    const [index, feedId] = el.dataset.catFeed.split(':');
    const item = /** @type {any} */ (v.draft.items[Number(index)]);
    if (/** @type {HTMLInputElement} */ (el).checked) { if (!item.feeds.some((f) => f.feedId === feedId)) item.feeds.push({ feedId }); }
    else item.feeds = item.feeds.filter((f) => f.feedId !== feedId);
    return update(() => {});
  }
  if (el.dataset.limit !== undefined) {
    const [index, feedId, kind] = el.dataset.limit.split(':');
    const item = /** @type {any} */ (v.draft.items[Number(index)]);
    const entry = item.feeds.find((f) => f.feedId === feedId);
    if (!entry) return;
    const value = parseInput(el.value);
    if (Number.isFinite(value) && value > 0) entry[kind] = { ...item.target, value };
    else delete entry[kind];
    const preview = document.getElementById('ration-preview');
    if (preview) preview.innerHTML = renderRationPreview(v.draft, masterForRations());
    return;
  }
  if (el.dataset.qty !== undefined) {
    const step = /** @type {any} */ (v.draft.sequence.steps[Number(el.dataset.qty)]);
    const old = step.quantity;
    step.quantity = el.value === 'range' ? { type: 'range', minFmKg: old.minFmKg ?? NaN, maxFmKg: old.maxFmKg ?? NaN }
      : el.value === 'fixed' ? { type: 'fixed', fmKg: old.fmKg ?? NaN } : { type: 'remainder' };
    return update(() => {});
  }
});

// ---------- Stammdaten ----------

/**
 * Ein in der Beladung geänderter TS-Gehalt gilt auch für künftige Fütterungen: als Stammdaten-Änderung speichern.
 * @param {string} feedId @param {number} dmFraction
 */
function keepDmInMasterData(feedId, dmFraction) {
  const before = state.master.feed[feedId];
  if (!before) return; // z. B. ältere Beladung mit Beispieldaten
  saveMasterData('feed', before, { ...before, dmFraction })
    .then(reloadEvents)
    .catch((err) => update(() => { state.message = `TS-Gehalt konnte nicht dauerhaft gespeichert werden: ${err}`; }));
}

/**
 * Stammdaten-Änderung als Ereignis speichern. Gibt false zurück, wenn sich nichts geändert hat.
 * @param {import('../core/masterdata.js').MasterDataEntity} entity
 * @param {any} before
 * @param {any} after
 */
async function saveMasterData(entity, before, after) {
  const payload = masterDataChange({ entity, before, after });
  if (!payload) return false;
  const at = now();
  await store.addEvent(makeEvent({ id: uuidv7(), type: EVENT_TYPES.masterDataChanged, deviceId: state.deviceId, occurredAt: at, recordedAt: at, payload }));
  return true;
}

/** Werte des offenen Formulars */
function formValues() {
  const form = /** @type {HTMLFormElement|null} */ (document.getElementById('md-form'));
  return form ? new FormData(form) : new FormData();
}

async function saveFeed() {
  const v = state.view;
  if (v?.kind !== 'feed') return;
  const data = formValues();
  const before = v.id ? state.master.feed[v.id] : undefined;
  const percent = parseInput(String(data.get('dmPercent') ?? ''));
  let dmFraction = NaN;
  try { dmFraction = percentToFraction(percent); } catch { /* ungültig: meldet validateFeed */ }
  const intervalText = String(data.get('dmIntervalDays') ?? '').trim();
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: String(data.get('name') ?? '').trim(), dmFraction, stockTracked: data.get('stockTracked') === 'on', categoryId: String(data.get('categoryId') ?? '') || undefined,
    dmIntervalDays: intervalText ? parseInput(intervalText) : undefined };
  const problems = validateFeed(after, state.master.feed);
  // Den eingegebenen Wert stehen lassen, damit man ihn korrigieren kann
  if (problems.length) return update(() => { state.view = { ...v, draft: { ...after, dmFraction: Number.isFinite(percent) ? percent / 100 : undefined }, problems }; });
  await commitMasterData('feed', before, after, { kind: 'feeds' }, `„${after.name}“ gespeichert.`);
}

async function saveGroup() {
  const v = state.view;
  if (v?.kind !== 'group') return;
  const data = formValues();
  const before = v.id ? state.master.feedGroup[v.id] : undefined;
  const after = { ...(before ?? {}), id: v.id ?? uuidv7(), name: String(data.get('name') ?? '').trim(), animalCount: parseInput(String(data.get('animalCount') ?? '')),
    feedingMode: data.get('feedingMode') === 'onDemand' ? 'onDemand' : undefined };
  const problems = validateFeedGroup(after, state.master.feedGroup);
  if (problems.length) return update(() => { state.view = { ...v, draft: after, problems }; });
  await commitMasterData('feedGroup', before, after, { kind: 'groups' }, `„${after.name}“ gespeichert.`);
  if (state.setup.groupId === after.id) update(() => { state.setup.animalCount = after.animalCount; });
}

/** @param {'feed'|'feedGroup'} entity @param {boolean} archived */
/** Archivieren oder wiederherstellen aus dem Archiv @param {import('../core/masterdata.js').MasterDataEntity} entity @param {string} id @param {boolean} archived */
async function setArchived(entity, id, archived) {
  const before = state.master[entity]?.[id];
  if (!before) return;
  try {
    await saveMasterData(entity, before, { ...before, archived: archived || undefined });
    await reloadEvents();
    update(() => { state.message = `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`; });
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err}`; });
  }
}

/** Eintrag aus dem Protokoll stornieren */
async function voidEntry() {
  const v = state.view;
  if (v?.kind !== 'entry') return;
  const event = state.events.find((e) => e.id === v.id);
  if (!event || !canVoidEntry(event, state.events)) return;
  const reason = await voidReasonDialog('Diesen Eintrag stornieren?');
  if (reason === null) return;
  await recordEvent(EVENT_TYPES.entryVoided, { eventId: event.id, reason: reason.trim() || undefined });
  update(() => { state.message = 'Eintrag storniert.'; });
}

async function archive(entity, archived) {
  const v = state.view;
  if (!v || !('id' in v) || !v.id) return;
  const before = state.master[entity][v.id];
  if (entity === 'feed' && archived && rationsUsingFeed(state.master.ration, v.id, state.master.feedGroup).length) return;
  if (entity === 'feed' && archived && Object.values(currentStock().batches).some((b) => b.feedId === v.id && b.remainingFmKg > 0.5)) return;
  const after = { ...before, archived: archived || undefined };
  await commitMasterData(entity, before, after, { kind: entity === 'feed' ? 'feeds' : 'groups' }, `„${before.name}“ ${archived ? 'archiviert' : 'wiederhergestellt'}.`);
}

/**
 * @param {import('../core/masterdata.js').MasterDataEntity} entity
 * @param {any} before @param {any} after @param {View} nextView (nur Dokumentation: zurück geht es über den Ansichtsstapel) @param {string} okText
 */
/** Nach „＋ Neu …“ aus einem Auswahlfeld: das neue Objekt dort auswählen @type {{field:string, id:string}|null} */
let pendingSelect = null;

async function commitMasterData(entity, before, after, nextView, okText) {
  try {
    const changed = await saveMasterData(entity, before, after);
    if (pendingSelect && !before) pendingSelect.id = after.id;
    await reloadEvents();
    state.message = changed ? okText : 'Keine Änderung.';
    goBack();
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err instanceof Error ? err.message : err}`; });
  }
}

/** Beispieldaten als normale Stammdaten anlegen (neue IDs, damit sie sich nicht mit echten Daten überschneiden) */
async function seedDemo() {
  try {
    /** @type {Record<string, string>} */
    const feedIds = {};
    for (const f of Object.values(demoFeeds)) {
      feedIds[f.id] = uuidv7();
      await saveMasterData('feed', undefined, { ...f, id: feedIds[f.id], stockTracked: true });
    }
    const groupId = uuidv7();
    await saveMasterData('feedGroup', undefined, { id: groupId, name: 'Laktierende', animalCount: 60 });
    const r = structuredClone(demoRation);
    r.items = r.items.map((i) => (i.kind === 'feed' ? { ...i, feedId: feedIds[i.feedId] } : i));
    await saveMasterData('ration', undefined, { ...r, id: uuidv7(), groupId, name: 'Laktierende (Beispiel)' });
    await reloadEvents();
    update(() => { applyGroupDefaults(groupId); state.message = 'Beispieldaten übernommen. Die TS-Gehalte sind teils angenommen und lassen sich unter Futtermittel anpassen.'; });
  } catch (err) {
    update(() => { state.message = `Beispieldaten konnten nicht angelegt werden: ${err}`; });
  }
}

// ---------- Speichern, Storno, Sicherung ----------

async function finishFeeding() {
  const a = state.active;
  if (!a) return;
  try {
    const completedAt = now();
    a.feedingId ??= uuidv7();
    const payload = buildFeedingCompletedPayload({ ration, feedsById: feeds, groupName: a.groupName, setup: a.setup, session: a.session, startedAt: a.startedAt, completedAt,
      ...(a.groups && a.groups.length > 1 ? { groups: a.groups } : {}),
      ...(a.phase !== 'load' && a.unload?.readings.length ? { unloading: a.unload, groups: a.groups } : {}),
      ...(a.carriedOver?.length ? { carriedOver: a.carriedOver } : {}) });
    const event = makeEvent({ id: a.feedingId, type: EVENT_TYPES.feedingCompleted, deviceId: state.deviceId, occurredAt: completedAt, recordedAt: completedAt, payload });
    // Erst sicher speichern, dann die laufende Beladung beenden. Wird die App dazwischen beendet,
    // bleibt die Beladung offen und das erneute Speichern legt wegen der festen ID kein Duplikat an.
    await store.addEvent(event);
    await reloadEvents();
    update(() => {
      state.active = null; state.message = 'Fütterung gespeichert.'; keepScreenOn(false);
      // Nächste Beladung: Stunden wieder aus dem Standardabstand der Ration
      if (state.setup.groupId) applyGroupDefaults(state.setup.groupId);
      // Ballen in der Mischung: nachfragen, wie viele ganze Ballen es waren
      const lines = baleBatchesOfFeeding(payload, baleStats(), currentStock());
      if (lines.length) {
        const discards = state.events.filter((e) => e.type === EVENT_TYPES.discardRecorded && e.payload.feedingId === event.id);
        openView({ kind: 'bale-count', draft: { feedingId: event.id, lines: lines.map((l) => ({ ...l, fed: 0, disc: 0,
          discardedKg: discards.filter((d) => d.payload.batchId === l.batchId).reduce((x, d) => x + d.payload.fmKg, 0) })) }, problems: [] });
      }
    });
  } catch (err) {
    update(() => { state.message = `Speichern fehlgeschlagen: ${err instanceof Error ? err.message : err}`; });
  }
}

/** @param {string} feedingId */
async function voidFeeding(feedingId) {
  const reason = await voidReasonDialog('Fütterung stornieren?');
  if (reason === null) return;
  try {
    const at = now();
    await store.addEvent(makeEvent({ id: uuidv7(), type: EVENT_TYPES.feedingVoided, deviceId: state.deviceId, occurredAt: at, recordedAt: at, payload: { feedingId, reason: reason.trim() || undefined } }));
    await reloadEvents();
    update(() => { state.message = 'Fütterung storniert. Sie bleibt in der Historie sichtbar.'; });
  } catch (err) {
    update(() => { state.message = `Stornieren fehlgeschlagen: ${err}`; });
  }
}

async function saveBackup() {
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
      await navigator.share({ files: [shareFile], title: 'OpenMixedRation Sicherung' });
    } else {
      download();
      downloaded = true;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return; // Teilen abgebrochen
    // Teilen nicht erlaubt: stattdessen als Download speichern
    try { download(); downloaded = true; } catch (err2) {
      update(() => { state.message = `Sicherung fehlgeschlagen: ${err2}`; });
      return;
    }
  }
  state.lastBackupAt = createdAt;
  try { localStorage.setItem(BACKUP_KEY, createdAt); } catch { /* egal */ }
  store.set(BACKUP_KEY, createdAt).catch(() => {});
  update(() => { state.message = `Sicherung mit ${backup.eventCount} ${backup.eventCount === 1 ? 'Eintrag' : 'Einträgen'} ${downloaded ? 'unter Downloads gespeichert' : 'gespeichert'}.`; });
}

/** @param {File} file */
async function loadBackup(file) {
  try {
    const { events } = parseBackup(await file.text());
    const conflictsBefore = new Set(masterDataConflicts(state.events).map((c) => c.key));
    const result = mergeEvents(state.events, events);
    for (const e of result.added) await store.addEvent(e);
    await reloadEvents();
    const s = summarizeImport(result.added);
    const kinds = [
      s.byKind.feeding ? `${s.byKind.feeding} zu Fütterungen` : '', s.byKind.stock ? `${s.byKind.stock} zum Lager` : '',
      s.byKind.masterData ? `${s.byKind.masterData} Stammdaten` : '', s.byKind.other ? `${s.byKind.other} sonstige` : '',
    ].filter(Boolean);
    const from = Object.keys(s.byDevice).filter((d) => d !== state.deviceId).map((d) => deviceName(state.master, d));
    let text = s.total
      ? `Stand empfangen: ${s.total} neu (${kinds.join(', ')})${from.length ? ` von ${from.join(', ')}` : ''}. ${result.duplicates} schon vorhanden.`
      : `Stand empfangen: nichts Neues, ${result.duplicates} Einträge schon vorhanden.`;
    if (result.conflicts.length) text += ` ${result.conflicts.length} abweichende Einträge mit gleicher ID nicht übernommen.`;
    const newConflicts = masterDataConflicts(state.events).filter((c) => !conflictsBefore.has(c.key)).length;
    if (newConflicts) text += ` ${newConflicts} ${newConflicts === 1 ? 'Konflikt' : 'Konflikte'} bei Stammdaten, bitte prüfen.`;
    update(() => { state.message = text; });
  } catch (err) {
    update(() => { state.message = err instanceof Error ? err.message : String(err); });
  }
}

document.getElementById('backup-file')?.addEventListener('change', (ev) => {
  const input = /** @type {HTMLInputElement} */ (ev.target);
  if (input.id !== 'backup-file' || !input.files?.[0]) return;
  loadBackup(input.files[0]);
  input.value = '';
});

/** Titel der aktuellen Ansicht für die obere Leiste */
const VIEW_TITLES = { archive: 'Archiv', entry: 'Eintrag', wipe: 'Alle Daten löschen', bales: 'Ballen', 'bale-count': 'Ballen', 'wagon-start': 'Rest im Wagen', wagon: 'Rest im Wagen', withdrawal: 'Entnahme', dm: 'TS-Messung', conflicts: 'Konflikte', categories: 'Kategorien', category: 'Kategorie', manual: 'Nachtragen', storages: 'Lagerorte', storage: 'Lagerort', 'batch-new': 'Einlagern', batch: 'Charge', discard: 'Verwurf', feeding: 'Fütterung', feeds: 'Futtermittel', feed: 'Futtermittel', groups: 'Gruppen', group: 'Gruppe', rations: 'Rationen', ration: 'Ration', settings: 'Einstellungen' };

function messageHtml() {
  if (!state.message) return '';
  const ok = /^(Fütterung gespeichert|Fütterung storniert|Sicherung|Beispieldaten übernommen|Installiert|Du hast die neueste|Verwurf von|Charge als leer|Inventur gespeichert|Preis gespeichert|Einlagerung storniert|Korrektur gespeichert|Fütterung nachgetragen|Stand empfangen|Gerätename|Alle Konflikte erledigt|TS-Messung gespeichert|Ordnerabgleich: |Ballen gezählt|Ordnerabgleich beendet)|(gespeichert|archiviert|wiederhergestellt|eingelagert)\.$/.test(state.message);
  return `<p class="message ${ok ? 'ok' : ''}">${esc(state.message)}</p>`;
}

function renderView() {
  const v = state.view;
  // Vorlagen nach Bedarf mit ihrer Dauer bis zur nächsten Vorlage
  const history = withOnDemandHours(feedingHistory(state.events), state.events);
  if (v?.kind === 'feeding') {
    const entry = history.find((h) => h.event.id === v.id);
    return entry ? renderFeedingDetail(entry, { showOriginal: v.showOriginal, canCorrect: !!state.master.ration[entry.payload.rationId], device: deviceName(state.master, entry.event.deviceId, state.deviceId) }) : '<p class="muted">Nicht gefunden.</p>';
  }
  if (v?.kind === 'manual') {
    const ctx = manualContext(v.draft);
    ensureCategoryAmounts(v.draft, ctx.ration);
    const preview = manualPreview(v.draft);
    return renderManualForm(v.draft, { master: state.master, ration: ctx.ration, feeds: ctx.feeds, problems: v.problems, stepTargets: preview.stepTargets, summary: preview.summary });
  }
  if (v?.kind === 'feeds') return renderFeedList(state.master, !!v.showArchived);
  if (v?.kind === 'feed') {
    const usedIn = v.id ? rationsUsingFeed(state.master.ration, v.id, state.master.feedGroup).map((r) => r.name) : [];
    const withStock = v.id ? Object.values(currentStock().batches).filter((b) => b.feedId === v.id && b.remainingFmKg > 0.5) : [];
    return renderFeedForm(v.draft, { isNew: !v.id, problems: v.problems, usedIn, stockBlock: renderStockBlock(withStock, state.master, 'Das Futtermittel'), categories: state.master.feedCategory, dmHistory: v.id ? renderDmHistory(dmHistory(state.events, v.id), v.id) : undefined });
  }
  if (v?.kind === 'archive') return renderArchive(state.master);
  if (v?.kind === 'entry') {
    const event = state.events.find((e) => e.id === v.id);
    if (!event) return '<p class="muted">Nicht gefunden.</p>';
    const category = journalEntries(state.events).find((x) => x.event.id === v.id)?.category ?? '';
    const voidedBy = state.events.find((e) => e.type === EVENT_TYPES.entryVoided && e.payload.eventId === v.id);
    return renderEntry(event, { master: state.master, byId: new Map(state.events.map((e) => [e.id, e])), ownDeviceId: state.deviceId, category, canVoid: canVoidEntry(event, state.events), voidedBy });
  }
  if (v?.kind === 'wipe') return renderWipe(v.draft, { eventCount: state.events.length, backup: backupInfo(), problems: v.problems, folder: !!folder.handle });
  if (v?.kind === 'bales') {
    // Gruppen nach Bedarf zuerst, dann die übrigen
    const groups = [...onDemandGroups(), ...activeEntities(state.master.feedGroup).filter((g) => /** @type {any} */ (g).feedingMode !== 'onDemand')]
      .map((g) => ({ id: g.id, name: g.name, animalCount: g.animalCount, onDemand: /** @type {any} */ (g).feedingMode === 'onDemand' }));
    return renderBaleFeedingForm(v.draft, { groups, batches: baleBatchInfos(), problems: v.problems });
  }
  if (v?.kind === 'bale-count') {
    const stats = baleStats();
    const stock = currentStock();
    const batches = Object.fromEntries(v.draft.lines.map((/** @type {any} */ l) => { const s = stats[l.batchId]; return [l.batchId, { ...s, name: stock.batches[l.batchId] ? batchName(stock.batches[l.batchId], state.master) : '', storageName: '' }]; }));
    return renderBaleCountForm(v.draft, { batches, problems: v.problems });
  }
  if (v?.kind === 'wagon-start') {
    const rests = wagonContents(state.events);
    const restLoad = !!ration && rests.some((w) => ration.items.some((i) => i.kind === 'feed' && i.feedId === restFeedId(w.groupId ?? '')));
    return rests.length ? renderWagonStartQuestion(rests, { restLoad, rationName: ration?.name ?? '', storages: temporaryStorages().length })
      : '<section class="card"><h2>Der Wagen ist leer</h2><button class="primary big" data-action="start">Beladung starten</button></section>';
  }
  if (v?.kind === 'wagon') {
    return renderWagonForm(v.draft, { rest: restLots(state.events).find((w) => w.sourceFeedingId === v.draft.sourceFeedingId && w.storageId === v.draft.fromStorageId), groups: activeEntities(state.master.feedGroup),
      storages: temporaryStorages(), storageName: v.draft.fromStorageId ? state.master.storage[v.draft.fromStorageId]?.name : undefined, problems: v.problems });
  }
  if (v?.kind === 'withdrawal') {
    const st = state.master.storage[v.storageId];
    const stock = currentStock();
    const existing = [...new Set(Object.values(stock.batches).filter((b) => b.storageId === v.storageId && !b.empty).map((b) => state.master.feed[b.feedId]?.name ?? '?'))];
    return renderWithdrawalQuestion({ storageName: st?.name ?? '', newFeed: state.master.feed[v.pending.payload.feedId]?.name ?? '', existing, current: v.draft.choice });
  }
  if (v?.kind === 'supplement-reading') {
    return renderSupplementReadingForm(v.draft, { master: state.master, problems: v.problems, feedIds: supplementFeedIds(), estimateFmKg: supplementEstimate(v.draft), last: v.draft.feedId ? lastSupplementReading(v.draft.feedId) : undefined });
  }
  if (v?.kind === 'dm') {
    const current = state.master.feed[v.draft.feedId]?.dmFraction;
    return renderDmForm(v.draft, { master: state.master, problems: v.problems, result: dmResultText(draftDm(v.draft), current), current, feedOrder: feedsInActiveRations() });
  }
  if (v?.kind === 'categories') return renderCategoryList(state.master);
  if (v?.kind === 'category') {
    return renderCategoryForm(v.draft, { isNew: !v.id, problems: v.problems, master: state.master });
  }
  if (v?.kind === 'groups') {
    const names = Object.fromEntries(activeEntities(state.master.feedGroup).map((g) => [g.id, rationOfGroup(g.id)?.name ?? '']));
    return renderGroupList(state.master, names);
  }
  if (v?.kind === 'group') return renderGroupForm(v.draft, { isNew: !v.id, problems: v.problems });
  if (v?.kind === 'rations') return renderRationList(state.master, todayLocal());
  if (v?.kind === 'ration') {
    const saved = v.id ? state.master.ration[v.id] : undefined;
    const status = saved ? { active: 'Gilt heute.', future: 'Gilt ab dem Startdatum.', past: 'Abgelöst durch eine neuere Ration.', archived: 'Archiviert.' }[rationStatus(state.master.ration, saved, todayLocal())] : undefined;
    return renderRationForm(v.draft, { isNew: !v.id, problems: v.problems, master: masterForRations(), status });
  }
  if (v?.kind === 'storages') return renderStorageList(state.master, currentStock());
  if (v?.kind === 'storage') {
    const hasStock = !!v.id && (currentStock().storages[v.id]?.remainingFmKg ?? 0) > 0.5;
    const stockBlock = hasStock ? renderStockBlock(Object.values(currentStock().batches).filter((b) => b.storageId === v.id && b.remainingFmKg > 0.5), state.master, 'Der Lagerort') : '';
    return renderStorageForm(v.draft, { isNew: !v.id, problems: v.problems, hasStock, stockBlock });
  }
  if (v?.kind === 'batch-new' && pendingSelect) {
    if (pendingSelect.id) v.draft[pendingSelect.field] = pendingSelect.id;
    pendingSelect = null;
  }
  if (v?.kind === 'batch-new') return renderBatchForm(v.draft, { master: state.master, problems: v.problems, suggestedPrice: v.draft.feedId ? suggestBatchPrice(state.events, v.draft.feedId) : undefined });
  if (v?.kind === 'batch') {
    const b = currentStock().batches[v.id];
    return b ? renderBatchDetail(b, state.master, { ...v, bales: baleStats()[b.id], storages: activeEntities(state.master.storage).filter((st) => st.kind !== 'temporary'), groups: activeEntities(state.master.feedGroup) }) : '<p class="muted">Die Charge gibt es nicht mehr (storniert).</p>';
  }
  if (v?.kind === 'discard') return renderDiscardForm(v.draft, { stock: currentStock(), master: state.master, problems: v.problems });
  if (v?.kind === 'settings') {
    const syncCard = renderSyncCard({ master: state.master, deviceId: state.deviceId, backup: backupInfo(), eventCount: state.events.length, conflicts: masterDataConflicts(state.events).length, storageText, folder: folderInfo() });
    refreshSizes();
    const sizeText = sizeInfo
      ? `App-Dateien ${sizeInfo.appBytes === null ? '–' : formatBytes(sizeInfo.appBytes)} · Daten ${formatBytes(sizeInfo.dataBytes)} (${state.events.length} Einträge)${sizeInfo.originBytes ? ` · belegt insgesamt ${formatBytes(sizeInfo.originBytes)} für alle Apps unter dieser Adresse` : ''}`
      : 'Wird berechnet …';
    return renderSettings({ sizeText, backup: backupInfo(), eventCount: state.events.length, update: state.update, updateText: state.updateText, storageText, theme: themePref(), dataMode: DATA_MODE, syncCard, loading: !!state.active });
  }
  if (v?.kind === 'conflicts') return renderConflicts(masterDataConflicts(state.events), state.master, state.deviceId);
  return '';
}

const backupInfo = () => backupStatus({ lastBackupAt: state.lastBackupAt, now: now(), eventCount: state.events.length });

function renderTab() {
  // Vorlagen nach Bedarf mit ihrer Dauer bis zur nächsten Vorlage
  const history = withOnDemandHours(feedingHistory(state.events), state.events);
  const updateBar = state.update?.newer ? renderUpdateBar(state.update, !!state.active) : '';
  if (state.tab === 'history') {
    const tabs = `<div class="tabs" role="tablist">
      <button role="tab" data-action="history-mode" data-value="list" class="${state.historyMode === 'list' ? 'on' : ''}" aria-selected="${state.historyMode === 'list'}">Fütterungen</button>
      <button role="tab" data-action="history-mode" data-value="report" class="${state.historyMode === 'report' ? 'on' : ''}" aria-selected="${state.historyMode === 'report'}">Auswertung</button>
      <button role="tab" data-action="history-mode" data-value="journal" class="${state.historyMode === 'journal' ? 'on' : ''}" aria-selected="${state.historyMode === 'journal'}">Protokoll</button></div>`;
    if (state.historyMode === 'list') return updateBar + tabs + renderHistory(history, { title: 'Fütterungen' });
    if (state.historyMode === 'journal') return updateBar + tabs + renderJournalTab();
    const rp = state.report;
    if (!rp.from || !rp.to) Object.assign(rp, periodPreset(/** @type {any} */ (rp.preset ?? '30d'), todayLocal()));
    const report = feedingReport(state.events, { from: rp.from, to: rp.to, groupId: rp.groupId || undefined, feeds: state.master.feed });
    const feedNames = Object.fromEntries(Object.values(state.master.feed).map((f) => [f.id, f.name]));
    return updateBar + tabs + renderReport(report, { preset: rp.preset, groups: activeEntities(state.master.feedGroup), selectedDay: rp.selectedDay, feedNames });
  }
  if (state.tab === 'stock') {
    const stock = currentStock();
    const ranges = feedRanges({ stock, master: state.master, feeds: allFeeds(), today: todayLocal(), asOf: now(), bales: baleStats() });
    return updateBar + renderStoredRests(restLots(state.events).filter((l) => l.location === 'storage'), state.master) + renderStockTab(stock, state.master, state.showEmptyBatches, ranges, baleStats(), new Set(supplementFeedIds()));
  }
  if (state.tab === 'master') {
    const empty = !activeEntities(state.master.feedGroup).length && !activeEntities(state.master.feed).length;
    return updateBar + (empty ? renderEmptyStart() : '') + renderMasterMenu(state.master);
  }
  const status = backupInfo();
  const reminder = status.remind
    ? `<div class="message reminder"><span>${status.days === null ? 'Es gibt noch keine Datensicherung.' : `Die letzte Sicherung ist ${status.days} Tage alt.`}</span>
        <button class="secondary" data-action="backup-save">Jetzt sichern</button></div>`
    : '';
  const conflicts = masterDataConflicts(state.events).length;
  const conflictBar = conflicts
    ? `<div class="message reminder"><span>Nach dem Abgleich: ${conflicts} ${conflicts === 1 ? 'Konflikt' : 'Konflikte'} bei Stammdaten.</span><button class="secondary" data-action="open-view" data-view="conflicts">Prüfen</button></div>`
    : '';
  const dmDue = dmReminders({ events: state.events, master: state.master, today: todayLocal() });
  const dmBar = dmDue.length
    ? `<div class="message reminder"><span>TS messen: ${dmDue.map((d) => `${esc(state.master.feed[d.feedId]?.name ?? '')} (${d.days === null ? 'noch nie' : `vor ${d.days} Tagen`})`).join(', ')}</span>
        <button class="secondary" data-action="new-dm" data-feed="${esc(dmDue[0].feedId)}">Messen</button></div>`
    : '';
  const folderBar = folder.handle && folder.permission && folder.permission !== 'granted'
    ? `<div class="message reminder"><span>Ordnerabgleich mit „${esc(folder.handle.name ?? '')}“ braucht nach dem Neustart einmal die Erlaubnis.</span>
        <button class="primary" data-action="folder-sync">Zugriff erlauben</button></div>`
    : '';
  return updateBar + folderBar + conflictBar + reminder + dmBar + renderWagonCard(wagonContents(state.events)) + renderOnDemandCard() + renderSetup() + renderHistory(history, { limit: 3 });
}

/** Aktionen des ＋-Knopfs je Bereich @returns {import('./shell.js').FabAction[]} */
function fabActions() {
  const hasStorage = activeEntities(state.master.storage).length > 0;
  const stockActions = hasStorage
    ? [{ icon: '📦', label: 'Charge einlagern', action: 'new-batch' }, { icon: '🗑', label: 'Verwurf erfassen', action: 'new-discard' }]
    : [];
  const manual = activeEntities(state.master.feedGroup).length ? [{ icon: '✍️', label: 'Fütterung nachtragen', action: 'new-manual' }] : [];
  const bales = activeEntities(state.master.feedGroup).length && Object.values(baleStats()).some((s) => s.remainingCount > 0) ? [{ icon: '🟫', label: 'Ballen verbuchen', action: 'new-bales' }] : [];
  const supplement = supplementFeedIds().length ? [{ icon: '🤖', label: 'Verbrauch Zufütterung', action: 'new-supplement-reading' }] : [];
  if (state.tab === 'stock') return [...bales, ...supplement, ...stockActions, { icon: '🏚', label: 'Lagerort anlegen', action: 'new-storage' }];
  const dm = activeEntities(state.master.feed).length ? [{ icon: '💧', label: 'TS messen', action: 'new-dm' }] : [];
  if (state.tab === 'feed') return [...bales, ...manual, ...dm, ...stockActions];
  if (state.tab === 'history') return [...manual, { icon: '💾', label: 'Sicherung speichern', action: 'backup-save' }, { icon: '📥', label: 'Sicherung einlesen', action: 'backup-load' }];
  if (state.tab === 'master') {
    const group = state.setup.groupId ?? activeEntities(state.master.feedGroup)[0]?.id;
    return [
      { icon: '🌾', label: 'Futtermittel anlegen', action: 'new-feed' },
      { icon: '🐄', label: 'Gruppe anlegen', action: 'new-group' },
      { icon: '🏚', label: 'Lagerort anlegen', action: 'new-storage' },
      ...(group ? [{ icon: '📝', label: 'Ration anlegen', action: 'new-ration', data: { group } }] : []),
    ];
  }
  return [];
}

// ---------- Ansichten und Zurück ----------
// Unterseiten liegen auf einem Stapel. Jede geöffnete Unterseite bekommt einen Eintrag im Browserverlauf,
// damit die Zurück-Taste von Android sie schließt, statt die App zu verlassen.

/** @type {View[]} */
const viewStack = [];

/** @param {View} v */
function openView(v) {
  if (state.view) viewStack.push(state.view);
  state.view = v;
  state.fabOpen = false;
  history.pushState({ omr: viewStack.length + 1 }, '');
  window.scrollTo(0, 0);
}

function goBack() {
  if (state.view) history.back();
}

/** Mehrere Unterseiten auf einmal schließen (z. B. Nachfrage und Formular) @param {number} n */
function goBackTimes(n) {
  const steps = Math.min(n, viewStack.length + (state.view ? 1 : 0));
  for (let i = 1; i < steps; i++) viewStack.pop();
  if (steps) history.go(-steps);
}

window.addEventListener('popstate', () => {
  if (state.fabOpen) state.fabOpen = false;
  else if (state.view) state.view = viewStack.pop() ?? null;
  render();
  window.scrollTo(0, 0);
});

/** @param {import('./shell.js').TabKey} tab */
function switchTab(tab) {
  state.tab = tab;
  state.fabOpen = false;
  window.scrollTo(0, 0);
}

let storageText = '';

/** Updatesuche; manuell immer mit Rückmeldung @param {boolean} manual */
let lastUpdateCheck = 0;
async function runUpdateCheck(manual) {
  lastUpdateCheck = Date.now();
  if (manual) { state.update = null; state.updateText = 'Suche nach Updates …'; render(); }
  try {
    state.update = await checkForUpdate();
    state.updateText = state.update.newer ? `Version ${state.update.version} ist verfügbar. Oben auf „Aktualisieren“ tippen.` : `Du hast die neueste Version (${state.update.version}).`;
  } catch (err) {
    if (!manual) return;
    state.updateText = `Updatesuche fehlgeschlagen: ${err instanceof Error ? err.message : err}`;
  }

  render();
}

app.addEventListener('click', (ev) => {
  const el = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-action]'));
  if (el && !el.hasAttribute('disabled')) handle(el);
});

// Freie Stundeneingabe: erst beim Verlassen des Felds oder mit Enter übernehmen, damit die Tastatur offen bleibt
app.addEventListener('change', (ev) => {
  const input = /** @type {HTMLInputElement} */ (ev.target);
  if (input.dataset.input !== 'hours') return;
  const h = parseInput(input.value);
  if (!(h > 0 && h <= 240)) {
    state.message = 'Bitte eine Stundenzahl zwischen 0 und 240 eingeben';
    render();
    return;
  }
  update(() => { state.setup.hours = h; });
});

// ---------- Zeichnen ----------

/** @type {ReturnType<typeof setInterval>|undefined} */
let ticker;

const topbarActions = /** @type {HTMLElement} */ (document.getElementById('topbar-actions'));
document.getElementById('title')?.addEventListener('click', (ev) => {
  const el = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-action]'));
  if (el) handle(el);
});
topbarActions.addEventListener('click', (ev) => {
  const el = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-action]'));
  if (el) handle(el);
});

const titleEl = /** @type {HTMLElement} */ (document.getElementById('title'));
const navEl = /** @type {HTMLElement} */ (document.getElementById('navbar'));
const fabEl = /** @type {HTMLElement} */ (document.getElementById('fab-root'));
for (const el of [navEl, fabEl]) {
  el.addEventListener('click', (ev) => {
    const target = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-action]'));
    if (!target) return;
    // Eine Aktion aus dem Menü schließt das Menü, damit Meldungen und Ergebnisse sichtbar sind
    if (el === fabEl && target.dataset.action !== 'fab-toggle' && state.fabOpen) { state.fabOpen = false; render(); }
    handle(target);
  });
}

function render() {
  if (!state.active) document.body.classList.remove('with-dock');
  const loading = !!state.active;
  // Während der Beladung ist nur der Verwurf als Unterseite möglich; die Beladung bleibt offen
  const sub = !!state.view && (!loading || state.view.kind === 'discard');
  if (sub) document.body.classList.remove('with-dock');
  document.body.classList.toggle('loading', loading);
  document.body.classList.toggle('subpage', sub);
  syncContext();

  // Obere Leiste: Zurück auf Unterseiten, Abbrechen während der Beladung, sonst Einstellungen
  const tabInfo = TABS.find((t) => t.key === state.tab);
  titleEl.innerHTML = sub
    ? `<button class="topbar-icon" data-action="back" aria-label="Zurück">‹</button><span>${esc(VIEW_TITLES[/** @type {keyof typeof VIEW_TITLES} */ (state.view?.kind)] ?? '')}</span>`
    : `<span>${loading ? (state.active?.phase === 'unload' || state.active?.phase === 'unloadDone' ? 'Entladen' : 'Beladung') : esc(tabInfo?.title ?? '')}</span>`;
  if (DATA_MODE === 'demo') titleEl.insertAdjacentHTML('beforeend', '<span class="demo-badge" title="Demo-Daten, getrennt von den echten Daten">DEMO</span>');
 topbarActions.innerHTML = sub ? '' : loading
    ? `${activeEntities(state.master.storage).length ? '<button class="topbar-icon" data-action="new-discard" aria-label="Verwurf erfassen" title="Verwurf erfassen">🗑</button>' : ''}<button class="topbar-btn" data-action="cancel">Abbrechen</button>`
    : '<button class="topbar-icon" data-action="open-settings" aria-label="Einstellungen" title="Einstellungen">⚙</button>';

  // Navigationsleiste und ＋-Knopf nur in den Hauptbereichen
  navEl.hidden = loading || sub;
  navEl.innerHTML = loading || sub ? '' : renderNav(state.tab);
  fabEl.innerHTML = loading || sub ? '' : renderFab(fabActions(), state.fabOpen);

  app.innerHTML = sub ? messageHtml() + renderView() : loading ? renderLoading() : messageHtml() + renderTab();
  // Feste Knopfleiste unten (z. B. „Fütterung speichern“): Platz am Seitenende freihalten
  document.body.classList.toggle('with-actionbar', !!app.querySelector('.action-bar'));
  // Aktuellen Schritt in der Chipleiste mittig zeigen, nur waagerecht (die Seite selbst nicht verschieben)
  const chip = /** @type {HTMLElement|null} */ (document.querySelector('.chip.current'));
  const bar = chip?.parentElement;
  if (chip && bar) bar.scrollLeft = chip.offsetLeft - bar.offsetLeft - (bar.clientWidth - chip.clientWidth) / 2;

  // Laufende Zeitschritte jede Sekunde aktualisieren
  const running = state.active && Object.values(state.active.session.steps).some((x) => x.startedAt && !x.stoppedAt);
  if (running && !ticker) ticker = setInterval(() => render(), 1000);
  if (!running && ticker) { clearInterval(ticker); ticker = undefined; }
}

/** Ältere gespeicherte Stände an das aktuelle Format anpassen @param {any} setup */
function migrateSetup(setup) {
  if (!setup) return setup;
  const { feedingsPerDay, ...rest } = setup;
  if (rest.hours === undefined) rest.hours = feedingsPerDay ? 24 / feedingsPerDay : 24;
  return rest;
}

/** Alle echten Daten dieses Geräts löschen (nach Bestätigung im Formular) */
async function wipeAllData() {
  const v = state.view;
  if (v?.kind !== 'wipe') return;
  if ((v.draft.confirm ?? '').trim().toUpperCase() !== 'LÖSCHEN') return update(() => { v.problems = ['Bitte zur Bestätigung LÖSCHEN eintippen.']; });
  try {
    // Ordnerabgleich trennen, sonst kämen die Daten aus dem Ordner sofort zurück
    folder.handle = null;
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith('omr-') && !k.startsWith('omr-demo-') && k !== 'omr-theme' && k !== 'omr-dataMode') localStorage.removeItem(k);
      }
    } catch { /* egal */ }
    await store.deleteThisDatabase({ allData: true });
    location.replace(location.pathname);
  } catch (err) {
    update(() => { v.problems = [`Löschen fehlgeschlagen: ${err}`]; });
  }
}

/** Belegter Speicher: App-Dateien (eigene Caches), Daten (Einträge), gesamt für die Adresse */
let sizeInfo = /** @type {{at:number, appBytes:number|null, dataBytes:number, originBytes:number|null}|null} */ (null);
async function refreshSizes() {
  if (sizeInfo && Date.now() - sizeInfo.at < 30_000) return;
  let appBytes = /** @type {number|null} */ (0);
  try {
    for (const name of await caches.keys()) {
      if (!name.startsWith('omr-') || name === 'omr-share-inbox') continue;
      const c = await caches.open(name);
      for (const req of await c.keys()) { const r = await c.match(req); if (r) appBytes += (await r.clone().blob()).size; }
    }
  } catch { appBytes = null; }
  const dataBytes = new Blob([JSON.stringify(state.events)]).size;
  let originBytes = null;
  try { originBytes = (await navigator.storage?.estimate?.())?.usage ?? null; } catch { /* egal */ }
  sizeInfo = { at: Date.now(), appBytes, dataBytes, originBytes };
  if (state.view?.kind === 'settings') render();
}

/** @param {number} b */
const formatBytes = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} kB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

async function resetDemo() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('omr-demo-')) localStorage.removeItem(k); } catch { /* egal */ }
  await store.deleteThisDatabase();
  location.replace(location.pathname);
}

/** Demo-Datenbank beim ersten Öffnen füllen */
async function seedDemoDatabase() {
  for (const e of buildDemoEvents({ today: todayLocal(), newId: uuidv7, deviceId: state.deviceId })) await store.addEvent(e);
  await reloadEvents();
  state.lastBackupAt = now(); // keine Sicherungserinnerung im Demo-Modus
  try { localStorage.setItem(BACKUP_KEY, state.lastBackupAt); } catch { /* egal */ }
}

async function init() {
  applyTheme();
  document.body.classList.toggle('demo-mode', DATA_MODE === 'demo');
  /** @type {{rev:number, active:Active|null}[]} */
  const candidates = [];
  try {
    // Geräte-ID: in IndexedDB und zusätzlich in localStorage, damit sie nicht verloren geht, wenn eines fehlt
    const mirrorKey = localKey('deviceId');
    state.deviceId = (await store.get(DEVICE_KEY)) ?? readLocalString(mirrorKey) ?? '';
    if (!state.deviceId) state.deviceId = uuidv7();
    if ((await store.get(DEVICE_KEY)) !== state.deviceId) await store.set(DEVICE_KEY, state.deviceId);
    try { localStorage.setItem(mirrorKey, state.deviceId); } catch { /* egal */ }
    await reloadEvents();
    if (DATA_MODE === 'demo' && !state.events.length) await seedDemoDatabase();
    state.lastBackupAt = readLocalString(BACKUP_KEY) ?? (await store.get(BACKUP_KEY));
  } catch (err) {
    state.message = `Gespeicherte Daten konnten nicht gelesen werden: ${err}`;
  }
  let setup = readLocal(SETUP_KEY);
  state.setupByGroup = readLocal(SETUP_BY_GROUP_KEY) ?? {};
  const local = readLocal(ACTIVE_KEY);
  if (local?.rev) candidates.push(local);
  try {
    const [stored, storedSetup] = await Promise.all([store.get(ACTIVE_KEY), store.get(SETUP_KEY)]);
    if (stored?.rev) candidates.push(stored);
    setup ??= storedSetup;
  } catch (err) {
    state.message = `Gespeicherte Daten konnten nicht gelesen werden: ${err}`;
  }
  const newest = candidates.sort((x, y) => y.rev - x.rev)[0];
  if (setup) state.setup = { ...state.setup, ...migrateSetup(setup) };
  if (newest) {
    revision = newest.rev;
    state.active = newest.active;
    if (state.active) {
      state.active.setup = migrateSetup(state.active.setup);
      state.active.startedAt ??= now();
      state.active.feedingId ??= uuidv7();
      keepScreenOn(true);
    }
  }
  render();
  await processShareInbox().catch((err) => update(() => { state.message = `Geteilte Datei konnte nicht gelesen werden: ${err}`; }));
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  navigator.storage?.persisted?.().then((p) => {
    storageText = p ? 'Der Browser hält die Daten dauerhaft vor.' : 'Der Browser hat dauerhaften Speicher noch nicht bestätigt. Installieren hilft, und regelmäßig sichern.';
  }).catch(() => {});
  initInstall(() => render());
  initFolderSync();
  setTimeout(() => runUpdateCheck(false), 3000);
  window.addEventListener('online', () => runUpdateCheck(false));
  // Bleibt die App lange offen oder im Hintergrund: beim Zurückkommen höchstens stündlich nachsehen
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastUpdateCheck > 3600_000) runUpdateCheck(false); });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => console.warn('Service Worker:', err));
}

init();

// iOS ignoriert user-scalable=no; Zwei-Finger-Zoom dort unterbinden
document.addEventListener('gesturestart', (ev) => ev.preventDefault());
