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
  loadingEndedAt,
  decreasedScaleReading,
  openDraftHint,
  feedingHistory,
  EVENT_TYPES,
  backupStatus,
  activeEntities,
  rationsUsingFeed,
  percentToFraction,
  changeDmFraction,
  sessionFeeds,
  feedsInOpenSteps,
  syncSequence,
  splitStep,
  moveStep,
  removeStep,
  rationStatus,
  suggestBatchPrice,
  feedsInCategory,
  chooseBatch,
  openBatches,
  fifoBatch,
  feedingReport,
  periodPreset,
  groupFeedingStatus,
  troughLevels,
  thresholdsOf,
  allowanceSuggestion,
  largeManualChange,
  combineRanges,
  simulateRange,
  mixDmFraction,
  mixDmMeasurements,
  requiredUse,
  toleranceAbove,
  normalizeThresholds,
  validateThresholds,
  isBaleRation,
  baleRestQuestion,
  negligibleRest,
  troughNoneEntry,
  validateEmptyAt,
  stepTargets,
  masterDataConflicts,
  feedRanges,
  perAnimalDay,
  troughQuestion,
  troughEntry,
  validateTroughEntry,
  weatherExposedFeeds,
  dmStatus,
  dmEstimate,
  mainGroupDmPerAnimalDay,
  dmHistory,
  dmReminders,
  journalEntries,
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
  evaluateUnloading,
  unloadAmounts,
  wrongWayUnloadReading,
  withEffectiveGroups,
  baleHoldEstimate,
  feedingCost,
  canVoidEntry,
  restConsumers,
  baleBatchesOfFeeding,
  reserveTarget,
  wagonContents,
  restLots,
  restFeedId,
  restGroupOf,
  carriedOverEntry,
  completeBaleFields,
  loadingTargets,
  compensationOffer,
  compensatedGroupTargets,
  rationSupplements,
  sectionsForKind,
  timerProgress,
} from '../core/index.js';
import { renderSupplementReadingForm } from './supplement-view.js';
import { renderUnload, renderUnloadSummary, renderCoGroups, renderReserves, wrongWayOverlay } from './unload-view.js';
import { bar, toggleBarLabel } from './bar.js';
import { renderBaleFeedingForm, renderBaleCountForm } from './bale-view.js';

import { renderWagonCard, renderWagonStartQuestion, renderWagonForm, renderStoredRests } from './wagon-view.js';
import { renderEntry } from './journal-view.js';

import { renderTroughQuestion, renderBaleRest, renderAllowancePage, LARGE_CHANGE_HINT } from './trough-view.js';
import { renderSiloCheck, renderSiloResult, renderSiloDims } from './silo-view.js';
import { renderRangeDetail, renderSimResult } from './range-view.js';
import { renderThresholds, sliderText, RAW_UNITS } from './thresholds-view.js';
import { renderDmForm, dmResultText, renderDmHistory } from './dm-view.js';
import { renderManualForm } from './manual-view.js';
import { renderSyncCard, renderConflicts, renderDuplicateHint, deviceName } from './sync-view.js';
import { dmWithWeather, weatherDays, weatherSummary, duplicateFeedings, planningPrices, rationOverview, changeItemUnit, entryAnimalCount, withEntryAnimals, replacedRation, suggestedPastureIntake, previousRation, transitionState, milkEntries, milkPrices, iofc, planRobotFeed, planRobotImport, robotTankerDeviation } from '../core/index.js';
import { renderCowHint, renderMilk, renderRobotImport } from './milk-view.js';
import { confirmCows, cowChange, downloadRobotTemplate, loadRobotFile, openMilk, saveMilk, saveMilkPrice, saveRobotImport, voidMilk } from './milk-actions.js';
import { renderLevelForm, renderWithdrawalQuestion, batchName, renderStockBlock, renderStockTab, renderBatchForm, renderBatchDetail, renderDiscardForm, renderStorageList, renderStorageForm } from './stock-view.js';
import { renderPastureForm, renderPastureNote } from './pasture-view.js';
import { renderTransition, transitionText } from './transition-view.js';
import { renderRationOverview } from './ration-overview.js';
import { renderRationList, renderRationForm, renderRationPreview, amountText, AMOUNT_UNITS } from './ration-view.js';
import { renderHistory, renderFeedingDetail } from './home.js';
import { renderQuickStart, renderRangeOverview, renderIntakeSpark, renderTroughLevels } from './home-view.js';
import { troughLevelText } from './hold-text.js';
import { renderChangelogTile, renderChangelog, markChangelogSeen } from './changelog-view.js';
import { TABS, renderNav, renderFab, renderSettings, renderWipe, renderUpdateBar, initInstall, promptInstall, checkForUpdate, applyUpdate } from './shell.js';
import { rememberMore, openStorageKeys, actionBar } from './form.js';
import { HOME_TILES, arrangeButton, intakeGroup, moveTile, renderArrange, renderTiles, stockTiles, toggleTile } from './tiles.js';
import { initUsageLog, usageView, usageEnabled, setUsageEnabled, usageCount, usageEntries, clearUsage, usageExport, flushUsage, viewKeyOf } from './usage-log.js';
import { isWide, onWideChange, renderWideNav, wideKey, wideLabel } from './wide.js';
import { APP_VERSION } from './version.js';
import { renderArchive, renderCategoryList, renderCategoryForm, renderMasterMenu, renderEmptyStart, renderFeedList, renderFeedForm, renderGroupList, renderGroupForm } from './masterdata-view.js';
import { demoFeeds, demoRation, buildDemoEvents } from './demo-data.js';
import { currentWeatherHints, weatherStatus, weatherSettings, saveWeatherSettings, locateForWeather, testWeather } from './weather-actions.js';
import { renderWeatherReport, renderWeatherCard, renderWeatherSettings, renderWeatherHints } from './weather-view.js';
import { DATA_MODE, DB_NAME, localKey, themePref, setThemePref, applyTheme, setDataMode, simpleViewPref, setSimpleViewPref } from './settings.js';
import { confirmDialog } from './dialog.js';
import { formatKg, formatPercent, formatTarget, formatReading, parseInput, formatDate, formatStock, devBadge, fmDevBadge, setSeverityGrades } from './format.js';
import { renderReport } from './report-view.js';
import { uuidv7 } from './ids.js';
import * as store from './store.js';
import { feedMenuButton, percentInput, renderEstimateCard, renderFeedMenu } from './feed-menu-view.js';
import { keepDmInMasterData, saveMasterData, saveFeed, saveGroup, setArchived, voidEntry, archive, startPendingSelect, takePendingSelect } from './masterdata-actions.js';
import {
  state,
  ration,
  feeds,
  setWorking,
  setHooks,
  now,
  todayLocal,
  reloadEvents,
  update,
  openView,
  goBack,
  hasUnsavedInput,
  openViews,
  afterPop,
  noteTyping,
  isWizardView,
  userBack,
  closeViews,
  allFeeds,
  masterForRations,
  currentStock,
  derived,
  stockNow,
  recordEvent,
  rationOfGroup,
  feedingRationOf,
  BACKUP_KEY, masterAtOpen,
} from './runtime.js';
import { journalListHtml, renderJournalTab } from './journal-actions.js';
import { renderAnalysisTab, downloadAnalysisCsv, openAnalysisView, saveAnalysisView, removeAnalysisView } from './analysis-actions.js';
import { temporaryStorages, saveWagonAction, createTemporaryStorage } from './wagon-actions.js';
import { baleStats, baleBatchInfos, onDemandSummary, onDemandGroups, baleBatchesFor, freeFeedsFor, newBaleDraft, baleViewForBatch, baleDraftAt, baleRestDraft, emptyAtOf, baleLivePlan, saveBaleFeeding, saveBaleCount } from './bale-actions.js';
import { voidFeeding } from './feeding-actions.js';
import { saveDeviceName, resolveConflict, keepBothFeedings, processShareInbox, saveBackup, loadBackup } from './sync-actions.js';
import { relay, scheduleRelaySync, runRelay, searchRelay, scanRelayCode, showJoinQr, openRelaySetup, connectRelay, disconnectRelay, renewFarmCode, deleteRelayData, copyFarmCode, farmCode, initRelaySync, relayInfo } from './relay-actions.js';
import { renderFarmCode, renderRelayCard, renderRelayNotice, renderRelaySetup } from './relay-view.js';
import { folder, scheduleFolderSync, runFolderSync, chooseSyncFolder, disconnectSyncFolder, initFolderSync, folderInfo } from './folder-actions.js';
import { newRationDraft, copyRationDraft, editDraft, endTransition, openFullPasture, openPasture, savePasture, stopPasture, setPastureMode, suggestPastureFactors, pasturePreview, saveRation, archiveRation, exclusionCandidates, chooseRationSource, rationBaseChanged, nextRationStep, openRationStep, rationAsForm, rationAsWizard, holdRationWizard, rationWizardTouched } from './ration-actions.js';
import { renderRationWizard, renderPerAnimal, rationSourceField } from './ration-wizard.js';
import { animalCountFor, applyGroupDefaults, rememberGroupSetup, lastFeedingOf, allowanceFor, allowanceDetails, coGroupAllowanceFor, forgetCoGroupAllowances } from './start-setup.js';
import { archiveCategory, saveCategory } from './category-actions.js';
import { correctionDraft, ensureCategoryAmounts, manualContext, manualPreview, newManualDraft, refreshManual, saveManual } from './manual-actions.js';
import { draftDm, estimatedFeeds, feedsInActiveRations, resetDm, stationFeedIds, lastSupplementReading, newDmDraft, mixFeedingOptions, computedMixDm, newSupplementReadingDraft, saveDm, saveSupplementReading, supplementEstimate, supplementFeedIds, supplementFromStock } from './dm-actions.js';
import { renderBatchWizard } from './batch-wizard.js';
import { renderSiloWizard } from './silo-wizard.js';
import { formAsWizard, nextWizard, startSiloDims, openWithWizard, openWizardStep, wizardAsForm } from './wizard-actions.js';
import { consumptionItems, batchMixesWith, newLevelDraft, saveLevel, adoptEstimate, newBatchDraft, syncBatchPriceFields, suggestedPriceFields, saveBatch, confirmWithdrawal, recordInventory, saveStoredDate, saveMove, saveInventory, savePrice, voidBatch, saveDiscard, saveStorage, archiveStorage, siloStatuses, setSiloSection, saveSiloDims, siloDimsVolume, saveSiloInventory, saveSiloMeasurement, siloInfo, siloCheckOf } from './stock-actions.js';

/** @typedef {import('./runtime.js').Setup} Setup */
/** @typedef {import('./runtime.js').Active} Active */
/** @typedef {import('./runtime.js').View} View */
import { keepScreenOn } from './wakelock.js';
import { armAlarm, ringAlarm } from './alarm.js';

// Schlüssel in localStorage sind im Demo-Modus getrennt (omr-demo-…), siehe settings.js
const ACTIVE_KEY = localKey('activeLoading');
const SETUP_KEY = localKey('lastSetup');
const DEVICE_KEY = 'omr-deviceId';
const SETUP_BY_GROUP_KEY = localKey('setupByGroup');
/** Aufgeklappte Lagerorte, je Gerät */
const OPEN_STORAGES_KEY = localKey('openStorages');
/** Reihenfolge und ausgeblendete Kacheln, je Gerät */
const TILES_KEY = localKey('tiles');
/** @type {{feed?:import('./tiles.js').TileLayout, stock?:import('./tiles.js').TileLayout}} */
let tileLayouts = {};
/** Grenzwerte (Einstellungen, für alle Geräte) */
const limits = () => thresholdsOf(state.master);
/** Waagenschritt: in einer laufenden Beladung der beim Start gültige, sonst aus den Einstellungen */
const scaleStep = () => state.active?.session?.scaleStep ?? limits().scaleStepKg;
const QUICK_HOURS = [24, 36, 48];

const app = /** @type {HTMLElement} */ (document.getElementById('app'));


/** @param {unknown} text */
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const clockText = (date) =>
  new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(date);



// Ordnerabgleich: folder-actions.js, Abgleich über einen Server: relay-actions.js

/** Arbeitsstand (ration, feeds) festlegen; vor jedem Zeichnen und jeder Aktion */
function syncContext() {
  const a = state.active;
  if (a) {
    // Ältere laufende Beladungen ohne gesicherten Stand liefen mit den Beispieldaten
    setWorking(a.ration ?? demoRation, sessionFeeds(a.session, a.feeds ?? demoFeeds));
    return;
  }
  setWorking(ration, allFeeds());
  // Gruppen mit Ballen-Ration haben keine Beladung
  const groups = activeEntities(state.master.feedGroup).filter((g) => !isBaleRation(rationOfGroup(g.id)));
  const sel = state.setup.groupId ? rationOfGroup(state.setup.groupId) : undefined;
  if (!groups.some((g) => g.id === state.setup.groupId) || (sel && !canFeedAlone(sel, /** @type {string} */ (state.setup.groupId)))) {
    // Bevorzugt die Hauptgruppe einer Ration, nicht eine mitgefütterte Gruppe
    const alone = (/** @type {any} */ g) => { const r = rationOfGroup(g.id); return !!r && canFeedAlone(r, g.id); };
    const first = groups.find((g) => alone(g) && rationOfGroup(g.id)?.groupId === g.id) ?? groups.find(alone) ?? groups.find((g) => !rationOfGroup(g.id));
    if (first) applyGroupDefaults(first.id);
    else state.setup.groupId = undefined;
  }
  // Tierzahl inzwischen in der Gruppe geändert (hier oder auf einem anderen Gerät): die neuere gilt
  if (state.setup.groupId) state.setup.animalCount = animalCountFor(state.setup.groupId, state.setup);
  setWorking(/** @type {any} */ (state.setup.groupId ? feedingRationOf(state.setup.groupId) : undefined), feeds);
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

/** Nach der Frage nach Futterresten: noch ein Rest im Wagen? Erst fragen, was damit passiert, sonst starten */
/**
 * Futterreste vor dem Start abfragen: erst die Hauptgruppe, dann jede mitgefütterte Gruppe mit voriger Fütterung,
 * je einmal pro Start. Jede Frage ersetzt die vorige Seite (kein weiterer Schritt im Verlauf).
 */
function askNextTrough() {
  const s = state.setup;
  const ids = [s.groupId ?? '', ...setupGroups().slice(1).filter((g) => !g.reserve).map((g) => g.groupId)];
  for (const id of ids) {
    const asked = id === s.groupId ? s.trough !== undefined : s.coTroughs?.[id] !== undefined;
    if (asked) continue;
    const q = troughQuestion(state.events, id);
    if (!q) continue;
    // Vorgabe: was beim letzten Mal mit den Resten dieser Gruppe passiert ist
    const view = { kind: 'trough', groupId: id, question: q, draft: { weighed: false, action: q.lastAction, targetGroupId: q.lastTargetGroupId }, problems: [] };
    return update(() => { if (state.view?.kind === 'trough') state.view = /** @type {any} */ (view); else openView(/** @type {any} */ (view)); window.scrollTo(0, 0); });
  }
  return showAllowance();
}

/** Zuschlag der Hauptgruppe nach Restfutter-Regelung bestimmen (gerade erfasste Reste + Änderung von Hand); true, wenn angepasst wird */
function syncMainAllowance() {
  const s = state.setup;
  const adjust = !!(ration?.adjustAllowance && s.groupId);
  if (adjust) s.refusalAllowance = allowanceFor(/** @type {string} */ (s.groupId), /** @type {any} */ (ration).refusalAllowance, s.trough ? [s.trough] : [], s.refusalOffset ?? 0);
  return adjust;
}

/**
 * Nach den Futterresten: Zuschläge aller Gruppen gesammelt zeigen, wenn mindestens eine nach Resten angepasst wird
 * (sonst gleich weiter). Ersetzt wie die Reste-Fragen die vorige Seite.
 */
function showAllowance() {
  const coAdjusted = setupGroups().slice(1).filter((g) => !(/** @type {any} */ (g).reserve)).some((g) => coGroupAllowanceFor(ration, g.groupId).adjusted);
  if (!ration?.adjustAllowance && !coAdjusted) return startAfterTrough();
  return update(() => {
    syncMainAllowance();
    if (state.view?.kind === 'trough') state.view = { kind: 'allowance' }; else openView({ kind: 'allowance' });
    window.scrollTo(0, 0);
  });
}

function startAfterTrough() {
  if (wagonContents(state.events).length && state.view?.kind !== 'wagon-start') {
    // Die Frage nach Futterresten bzw. die Zuschlag-Seite durch die Frage zum Wagen ersetzen (kein weiterer Schritt im Verlauf)
    return update(() => { if (state.view?.kind === 'trough' || state.view?.kind === 'allowance') state.view = { kind: 'wagon-start' }; else openView({ kind: 'wagon-start' }); });
  }
  return update(() => { startNewLoading([]); closeViews(); });
}

/**
 * Neue Beladung beginnen. Ein übernommener Rest liegt schon im Wagen: Bei der einfachen Waage beginnt die Beladung
 * bei seinem Gewicht.
 * @param {ReturnType<typeof carriedOverEntry>[]} carriedOver
 */
function startNewLoading(carriedOver, asRestLoad = false) {
  // Es gilt der Tag, an dem die Beladung startet (Seite kann über Mitternacht offen gewesen sein)
  syncContext();
  const s = state.setup;
  if (!ration) throw new Error('Keine gültige Ration');
  window.scrollTo(0, 0);
  // Restfutter-Regelung: Zuschlag jetzt mit den gerade erfassten Resten bestimmen (außer von Hand geändert)
  const adjust = syncMainAllowance();
  const groups = setupGroups();
  const carried = carriedOver.reduce((x, c) => x + c.fmKg, 0);
  const startReading = s.scaleMode === 'cumulative' && carried > 0 ? Math.round(carried * 10) / 10 : s.startReading;
  state.active = { setup: { ...s, startReading }, groups, phase: 'load', ration: structuredClone(ration), feeds: structuredClone(feeds), groupName: state.master.feedGroup[s.groupId ?? '']?.name, startedAt: now(), feedingId: uuidv7(),
    session: startLoading({ scaleMode: s.scaleMode, startReading, scaleStep: limits().scaleStepKg, tolerance: limits().load, fineScaleLimitKg: limits().fineScaleLimitKg }), ui: { input: '' }, ...(carriedOver.length ? { carriedOver } : {}), ...(s.trough ? { trough: s.trough } : {}),
    ...(adjust ? { allowanceAdjusted: { target: ration.refusalAllowance + (s.refusalOffset ?? 0) } } : {}) };
  // Futterreste der mitgefütterten Gruppen (nur die jetzt dabei sind)
  const coTroughs = groups.slice(1).map((g) => s.coTroughs?.[g.groupId]).filter(Boolean);
  if (coTroughs.length) state.active.coTroughs = coTroughs;
  // Die Frage nach Futterresten gilt nur für diesen Start
  delete s.trough;
  delete s.coTroughs;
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
    update(() => { startNewLoading([]); closeViews(); });
  } catch (err) {
    update(() => { state.message = `Verwerfen fehlgeschlagen: ${err}`; });
  }
}













/** Entladereihenfolge auf dem Startbildschirm: eingeklappt eine Zeile, aufgeklappt mit Pfeilen @param {{groupId:string, groupName:string}[]} sg */
function unloadOrderHtml(sg) {
  const ordered = inUnloadOrder(sg).filter((g) => !g.reserve);
  const open = /** @type {any} */ (state).unloadOrderOpen;
  const summary = ordered.map((g) => esc(g.groupName)).join(' → ');
  if (!open) return `<button class="link unload-order" data-action="toggle-unload-order">Entladen: ${summary} <span aria-hidden="true">▾</span></button>`;
  return `<div class="field unload-order"><button class="link" data-action="toggle-unload-order">Entladereihenfolge <span aria-hidden="true">▴</span></button>
    <ol class="order-list">${unloadOrderRows(ordered)}</ol><p class="muted small">Gilt als Standard für ${esc(sg[0].groupName)}. Beim Entladen kann man jederzeit eine andere Gruppe antippen.</p></div>`;
}

/** Zeilen der Entladereihenfolge mit Pfeilen @param {{groupId:string, groupName:string}[]} ordered */
function unloadOrderRows(ordered) {
  return ordered.map((g, i) => `<li><span>${i + 1}. ${esc(g.groupName)}</span>
      <span class="order-btns"><button data-action="unload-move" data-group="${esc(g.groupId)}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="${esc(g.groupName)} früher">↑</button>
      <button data-action="unload-move" data-group="${esc(g.groupId)}" data-dir="1" ${i === ordered.length - 1 ? 'disabled' : ''} aria-label="${esc(g.groupName)} später">↓</button></span></li>`).join('');
}

/** Neue Entladereihenfolge bei der Hauptgruppe speichern @param {string} groupId @param {-1|1} dir */
function moveUnloadGroup(groupId, dir) {
  // Vor dem Entladen („Jetzt entladen?“) gelten die Gruppen der laufenden Fütterung, sonst die des Startbildschirms
  const sg = (state.active?.groups?.length ? state.active.groups : setupGroups()).filter((g) => !(/** @type {any} */ (g).reserve));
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
  return activeEntities(state.master.feedGroup).filter((g) => !isBaleRation(rationOfGroup(g.id)))
    .filter((g) => { const r = rationOfGroup(g.id); return !r || canFeedAlone(r, g.id) || g.id === state.setup.groupId; });
}

/** Gruppen, die dieselbe (heute gültige) Ration wie die gewählte Gruppe bekommen */
function coGroupCandidates() {
  if (!ration) return [];
  return activeEntities(state.master.feedGroup).filter((g) => g.id !== state.setup.groupId && rationOfGroup(g.id)?.id === ration.id);
}

/** Einstellungen einer mitgefütterten Gruppe (gemerkt oder aus Gruppe und Ration) @param {string} groupId */
function coGroupValues(groupId) {
  return {
    animalCount: animalCountFor(groupId),
    // Eigenes Ziel aus der Ration (Vorgabe 0, die Menge ist schon die vorgelegte), mitgeschleift oder nach Resten angepasst
    refusalAllowance: coGroupAllowanceFor(ration, groupId).allowance,
  };
}

/** Änderung von Hand am Zuschlag einer Gruppe (verschiebt das Ziel) @param {string} groupId @param {boolean} main */
function manualOffset(groupId, main) {
  return main ? state.setup.refusalOffset : state.setupByGroup[groupId]?.refusalOffset;
}

/** Hinweis auf dem Startbildschirm, wenn eine Gruppe mit Restfutter-Regelung von Hand stark geändert wurde */
function largeChangeHintHtml() {
  const rc = thresholdsOf(state.master).refusalControl;
  const mainLarge = !!ration?.adjustAllowance && largeManualChange(state.setup.refusalOffset, rc);
  const coLarge = setupGroups().slice(1).filter((g) => !(/** @type {any} */ (g).reserve))
    .some((g) => coGroupAllowanceFor(ration, g.groupId).adjusted && largeManualChange(manualOffset(g.groupId, false), rc));
  return mainLarge || coLarge ? LARGE_CHANGE_HINT : '';
}

/** Seite „Zuschlag“ nach den Futterresten: je Gruppe der Zuschlag, wie ihn die Beladung gleich übernimmt */
function allowancePageHtml() {
  const s = state.setup;
  syncMainAllowance(); // nach jeder Änderung neu, damit Seite und Beladung dieselben Eingaben nutzen
  const groups = setupGroups();
  const rows = groups.filter((g) => !(/** @type {any} */ (g).reserve)).map((g, i) => {
    const main = i === 0;
    const info = main
      ? (ration?.adjustAllowance ? allowanceDetails(g.groupId, ration?.refusalAllowance ?? 0, s.trough ? [s.trough] : [], s.refusalOffset ?? 0) : { adjusted: false, target: g.refusalAllowance, feedings: 0 })
      : coGroupAllowanceFor(ration, g.groupId);
    const adjusted = main ? !!ration?.adjustAllowance : info.adjusted;
    return { groupId: g.groupId, groupName: g.groupName, main, allowance: g.refusalAllowance, adjusted, target: info.target, feedings: /** @type {any} */ (info).feedings ?? 0,
      trough: main ? s.trough : s.coTroughs?.[g.groupId], largeChange: adjusted && largeManualChange(manualOffset(g.groupId, main), thresholdsOf(state.master).refusalControl) };
  });
  return renderAllowancePage(rows, targetsFor(s, groups).totalFmKg);
}

/** Hauptgruppe und eingeschaltete mitgefütterte Gruppen für die nächste Beladung */
function setupGroups() {
  const s = state.setup;
  // Im Trog gelassene Futterreste kürzen das Soll der Gruppe (anteilig, im Kern), auch bei Mitgefütterten
  const left = s.trough?.action === 'leave' ? { troughDmKg: s.trough.dmKg } : {};
  const coLeft = (/** @type {string} */ id) => (s.coTroughs?.[id]?.action === 'leave' ? { troughDmKg: s.coTroughs[id].dmKg } : {});
  const main = { groupId: s.groupId ?? '', groupName: state.master.feedGroup[s.groupId ?? '']?.name ?? '', animalCount: s.animalCount, refusalAllowance: s.refusalAllowance, ...left };
  const ids = coGroupCandidates().map((g) => g.id).filter((id) => (s.coGroups ?? []).includes(id));
  const reserves = reserveCandidates().filter((r) => (s.reserves ?? []).includes(r.groupId))
    .map((r) => ({ groupId: r.groupId, groupName: r.groupName, reserveDmKg: r.dmKg, reserve: true }));
  return [main, ...ids.map((id) => ({ groupId: id, groupName: state.master.feedGroup[id]?.name ?? '', ...coGroupValues(id), ...coLeft(id) })), ...reserves];
}

/**
 * Gruppen, die den Rest dieser Mischung als Restbeladung bekommen (z. B. Trockensteher), mit ihrer geplanten Menge
 * für die nächste Fütterung (Tierzahl aus den Stammdaten).
 */
function reserveCandidates() {
  const main = state.setup.groupId;
  if (!main) return [];
  const all = allFeeds();
  return restConsumers(state.master.ration, state.master.feedGroup, main, todayLocal(), feedingRationOf).map((c) => {
    const g = state.master.feedGroup[c.groupId];
    let t = { fmKg: 0, dmKg: 0 };
    try { t = reserveTarget(c.ration, all, c.itemId, { animalCount: g?.animalCount ?? 0 }); } catch { /* ohne TS-Gehalt keine Menge */ }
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
  } else {
    // Zurück zur Beladung und die Reihenfolge geändert: die begonnene Entladung folgt ihr (Eingaben bleiben)
    const ids = orderGroups(a.unload.groups.filter((g) => !g.reserve).map((g) => g.groupId), state.master.feedGroup[a.groups?.[0]?.groupId ?? '']?.unloadOrder);
    const byId = new Map(a.unload.groups.map((g) => [g.groupId, g]));
    a.unload = { ...a.unload, groups: [...ids.map((id) => /** @type {any} */ (byId.get(id))), ...a.unload.groups.filter((g) => g.reserve)] };
  }
  a.phase = 'unload';
  a.ui = { input: '' };
  window.scrollTo(0, 0);
}

/** Entladen anzeigen: Chips je Gruppe wie die Ladeschritte, danach Σ */
function renderUnloadPhase() {
  const a = /** @type {Active} */ (state.active);
  const u = /** @type {import('../core/unloading.js').UnloadSession} */ (a.unload);
  const evAll = evaluateUnloading(u, limits().unload, scaleStep());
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
    scaleMode: u.scaleMode, readings: u.readings, amounts: unloadAmounts(u), bar, reserves: reserves.map((g) => ({ name: names[g.groupId] ?? '', fmKg: g.targetFmKg })), lastOpen: !!shownId && isLastOpenUnloadGroup(u, shownId), simple: simpleViewPref(), wrongWay: a.ui.wrongWay });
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


// ---------- Start ----------

function renderSetup() {
  const s = state.setup;
  const groups = startGroups();
  if (!groups.length) return renderEmptyStart();
  const groupPicker = groups.length > 1
    ? `<div class="segmented groups">${groups.map((g) => `<button data-action="select-group" data-id="${esc(g.id)}" class="${g.id === s.groupId ? 'on' : ''}">${esc(g.name)}</button>`).join('')}</div>`
    : `<p class="muted">${esc(groups[0].name)}</p>`;
  if (!ration) {
    return `<section class="card">${groupPicker}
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
    return x ? `<br><span class="hint">zuletzt ${formatTarget(x.actualFmKg, scaleStep())}</span>` : '';
  };
  // TM je Tier der Hauptgruppe (bei Mitfüttern: Anteil der Hauptgruppe am Soll)
  const mainShare = perGroup ? perGroup.groups[0].targetFmKg / perGroup.total.totalFmKg : 1;
  const perAnimal = (kg) => { const x = perAnimalDay(kg * mainShare, s); return x === null ? '–' : `${formatKg(x).replace(' kg', '')} kg`; };
  const rows = t.items
    .map((it) => `<tr><td>${esc(itemLabel(it.itemId))}</td><td class="num">${formatTarget(it.fmKg, scaleStep())}${lastActual(it)}</td><td class="num">${perAnimal(it.dmKg)}</td></tr>`)
    .join('');
  const lastDm = last ? mainGroupDmPerAnimalDay(last) : null;
  return `
    <section class="card">
      ${groupPicker}
      <p class="muted">Ration: ${esc(ration.name)}</p>
      ${renderTransition(/** @type {any} */ (ration).transition, true)}
      ${/** @type {any} */ (ration).pasture?.length ? renderPastureNote(/** @type {any} */ (ration).pastureApplied, ration.id) : ''}
      ${stepper('Tierzahl', String(s.animalCount), 'animals', last ? `zuletzt ${last.animalCount}` : '')}
      ${ration.adjustAllowance
    ? stepper('Restfutter-Ziel', formatPercent(ration.refusalAllowance + (s.refusalOffset ?? 0)), 'refusal', `Zuschlag ${formatPercent(s.refusalAllowance)}, nach Resten angepasst`)
    : stepper('Restfutter', formatPercent(s.refusalAllowance), 'refusal', last ? `zuletzt ${formatPercent(last.refusalAllowance)}` : '')}
      ${allowanceSuggestionHtml()}
      ${coHtml}
      ${largeChangeHintHtml()}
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
          <tr class="total"><td>Gesamt</td><td class="num">${formatTarget(t.totalFmKg, scaleStep())}${last?.totals ? `<br><span class="hint">zuletzt ${formatTarget(last.totals.actualFmKg, scaleStep())}</span>` : ''}</td>
            <td class="num">${perAnimal(t.totalDmKg)}${lastDm !== null ? `<br><span class="hint">zuletzt ${formatKg(lastDm)}</span>` : ''}</td></tr>
        </tbody>
      </table>
      <p class="muted small">TM je Tier und Tag${perGroup ? ` für ${esc(sg[0].groupName)}` : ''}, wie vorgelegt (mit Restfutter-Zuschlag).${perGroup ? ` FM gesamt für alle Gruppen: ${perGroup.groups.map((g) => `${esc(state.master.feedGroup[g.groupId]?.name ?? '')} ${formatTarget(g.targetFmKg, scaleStep())}`).join(', ')}.` : ''}</p>
      ${actionBar({ ok: 'Beladung starten', okAction: 'start', fixed: true })}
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

/** Angebot, die Fehlbeladung dieses Schritts auszugleichen (nicht, wenn „Ohne Ausgleich“ gewählt) @param {Active} a @param {string} stepId */
function stepCompensationOffer(a, stepId) {
  if (a.ui.dismissedCompensation === stepId) return null;
  return compensationOffer(a.session, ration, feeds, targetsFor(a.setup, a.groups), stepId);
}

/** Name eines Schritts der Beladereihenfolge @param {string} stepId */
const stepName = (stepId) => itemLabel(/** @type {any} */ (ration.sequence.steps.find((x) => x.id === stepId)).itemId);

/**
 * Angenommener Ausgleich mit „Zurücknehmen“; nur in der Übersicht und im Ausgleich-Schritt
 * @param {any} targets @param {string} [stepId] gezeigter Schritt, ohne: Übersicht
 */
function compensationBox(targets, stepId) {
  const adj = targets.adjustment;
  if (!adj || (stepId !== undefined && stepId !== adj.stepId)) return '';
  return `<div class="message small compensation"><span>Ausgleich nach ${esc(stepName(adj.stepId))}: folgende Futtermittel ${formatPercent(adj.factor - 1, true)} (${adj.extraFmKg >= 0 ? '+' : ''}${formatKg(adj.extraFmKg)} gesamt).</span>
      <button class="link small" data-action="undo-compensation">Zurücknehmen</button></div>`;
}

/** Frage beim Abschließen: Fehlbeladung ausgleichen? Überlagerung über dem Ziffernblock @param {any} offer */
function compensationOverlay(offer) {
  const more = offer.deviation > 0;
  const pct = formatPercent(Math.abs(offer.deviation));
  return `<div class="overlay compensation"><p>${esc(stepName(offer.stepId))}: ${pct} zu ${more ? 'viel' : 'wenig'} geladen</p>
      <p class="next-preview">Folgende Futtermittel um ${pct} ${more ? 'erhöhen' : 'verringern'}? Dann entsteht dieselbe Mischung mit ${formatKg(Math.abs(offer.extraFmKg))} ${more ? 'mehr' : 'weniger'}.</p>
      <button class="primary" data-action="accept-compensation-next" data-step="${esc(offer.stepId)}">Ausgleichen und weiter</button>
      <button class="secondary" data-action="complete-without-compensation" data-step="${esc(offer.stepId)}">Ohne Ausgleich weiter</button>
      <button class="secondary" data-action="back-to-loading">Zurück zum Laden</button></div>`;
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
/** Seit wann der gezeigte Schritt offen ist (Einfachansicht: Name nur am Anfang groß) */
let stepShownAt = 0;
/** Wie lange der Name in der Einfachansicht groß steht */
const NAME_INTRO_MS = 4000;

function renderLoading() {
  const a = /** @type {Active} */ (state.active);
  if (a.phase === 'unload' || a.phase === 'unloadDone') return renderUnloadPhase();
  const { targets, e, summary, shown } = evaluate(a);
  document.body.classList.toggle('with-dock', !!shown);
  // Neuer Schritt: oben anfangen, damit Chips und Ziel nicht unter der Kopfleiste liegen
  const shownKey = shown?.stepId ?? 'Σ';
  if (shownKey !== lastShownStep) { lastShownStep = shownKey; stepShownAt = Date.now(); window.scrollTo(0, 0); }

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

/** Umschalter Einfach/Details beim Beladen und Entladen @param {boolean} simple */
function viewToggle(simple) {
  return `<button class="link view-toggle" data-action="toggle-simple-view">${simple ? 'Details' : 'Einfach'}</button>`;
}

/**
 * Einfachansicht: Name zu Beginn des Schritts groß, dann klappt er weg (bleibt klein in der Kopfzeile).
 * Die Animation läuft über Neuzeichnen hinweg weiter (negative Verzögerung = schon vergangene Zeit).
 * @param {string} name
 */
function nameIntro(name) {
  const elapsed = Date.now() - stepShownAt;
  if (elapsed >= NAME_INTRO_MS) return '';
  return `<h2 class="feed name-intro" style="animation-delay:-${elapsed}ms">${esc(name)}</h2>`;
}

/**
 * Einfachansicht: Fehlmenge bis zum Soll in kg FM, darüber „Zu viel“.
 * @param {any} s Schritt @param {boolean} isCategory @param {string|undefined} selectedFeedId
 */
function shortfallRow(s, isCategory, selectedFeedId) {
  const fmt = (/** @type {number} */ kg) => (s.fineScale ? formatKg(kg) : formatReading(kg, scaleStep()));
  let label = 'Fehlt:';
  let value;
  let warn = false;
  if (isCategory) {
    const over = s.category.overFmByFeed[/** @type {string} */ (selectedFeedId)] ?? 0;
    if (over > 0.5) { label = 'Zu viel'; value = `+${fmt(over)}`; warn = true; }
    else value = s.category.remainingDmKg > 0 ? fmt(s.category.remainingFmByFeed[/** @type {string} */ (selectedFeedId)] ?? 0) : 'erreicht';
  } else {
    const limit = s.target.type === 'range' ? s.target.maxFmKg : s.target.fmKg ?? 0;
    const over = s.actualFmKg - limit;
    if (over > 0.5) { label = 'Zu viel'; value = `+${fmt(over)}`; warn = true; }
    else if (s.target.type === 'range' && !(s.remaining.toMinFmKg > 0)) { label = 'Noch möglich'; value = fmt(s.remaining.toMaxFmKg); }
    else value = fmt(s.target.type === 'range' ? s.remaining.toMinFmKg : s.remaining.fmKg);
  }
  return `<div class="goal shortfall ${warn ? 'warn' : ''}" style="--label:${label.length}"><span class="label">${label}</span><span class="goal-value" style="--chars:${goalChars(value)}">${value}</span></div>`;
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
  const simple = simpleViewPref();

  // Ziel
  let goalLabel = cumulative ? 'Laden bis' : 'Waage bis';
  let goal;
  let barHtml;
  if (fine) {
    goalLabel = 'Feinwaage';
    goal = formatKg(s.target.fmKg ?? 0);
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.fmKg ?? 0, rest: s.remaining.fmKg, unit: 'FM', fine: true });
  } else if (isCategory) {
    goal = formatReading(s.loadUntil.byFeed[/** @type {string} */ (selectedFeedId)], scaleStep());
    barHtml = bar({ ist: s.actualDmKg, soll: s.category.targetDmKg, rest: s.category.remainingDmKg, unit: 'TM' });
  } else if (s.target.type === 'range') {
    goalLabel += simple ? ' max.' : ' höchstens';
    goal = formatReading(s.loadUntil.maxFmKg, scaleStep());
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.maxFmKg, rest: s.remaining.toMinFmKg > 0 ? s.remaining.toMinFmKg : s.remaining.toMaxFmKg, min: s.target.minFmKg, max: s.target.maxFmKg, unit: 'FM' });
  } else {
    goal = formatReading(s.loadUntil.fmKg, scaleStep());
    barHtml = bar({ ist: s.actualFmKg, soll: s.target.fmKg ?? 0, rest: s.remaining.fmKg, unit: 'FM' });
  }

  const feedPicker = isCategory
    ? `<div class="segmented feeds">${item.feeds
        .map((f) => `<button data-action="select-feed" data-feed="${f.feedId}" class="${f.feedId === selectedFeedId ? 'on' : ''}">${esc(feeds[f.feedId].name)}<small>${formatTarget(s.category.remainingFmByFeed[f.feedId], scaleStep())}${simple ? categoryLimitText(s, f.feedId) : ''}</small></button>`)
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
  const dmFeed = dmFeedId ? feeds[dmFeedId] : undefined;
  // Schätzung nur für echte Futtermittel, nicht für Reste oder Mischsilos
  const estimate = dmFeed && dmFeedId && state.master.feed[dmFeedId] ? dmEstimate(state.events, dmFeed, loadingBatch(dmFeedId, a)) : null;
  const dmButton = dmFeed && dmFeedId ? feedMenuButton({ feedId: dmFeedId, dmFraction: dmFeed.dmFraction, estimate, editable: dmEditable, short: simple }) : '';
  const menu = a.ui.feedMenu;
  const menuHtml = menu && dmFeedId === menu.feedId && dmEditable
    ? renderFeedMenu({ name: itemLabel(s.itemId, selectedFeedId), input: menu.input, problem: menu.problem, estimate, batchHtml: batchLine(dmFeedId, a) })
    : '';

  const warning = e.warnings.find((w) => ids.includes(w.readingId)) ? '<p class="message">Die Waage zeigt weniger als vorher. Bitte die Eingabe prüfen.</p>' : '';

  const body = `
    <section class="step ${simple ? 'simple' : ''}">
      <div class="step-head">
        <span class="step-no">${simple ? `<span class="feed">${esc(isCategory ? itemLabel(s.itemId) : itemLabel(s.itemId, selectedFeedId))}</span>${s.done ? ' · abgeschlossen' : ''}` : `Schritt ${index}/${e.steps.length}${s.done ? ' · abgeschlossen' : ''}`}</span>
        ${simple ? '' : `<span class="step-next">${esc(nextStepText(e, s.stepId))}</span>`}
        ${simple ? dmButton : ''}
        ${viewToggle(simple)}
      </div>
      ${simple ? (isCategory || ids.length ? '' : nameIntro(itemLabel(s.itemId, selectedFeedId))) : `<div class="feed-row">
        <h2 class="feed">${esc(itemLabel(s.itemId, selectedFeedId))}</h2>
        ${dmButton}
      </div>`}
      ${feedPicker}
      ${simple ? shortfallRow(s, isCategory, selectedFeedId) : ''}
      <div class="goal" style="--label:${goalLabel.length}"><span class="label">${goalLabel}</span><span class="goal-value" style="--chars:${goalChars(goal)}">${goal}</span></div>
      ${simple ? '' : barHtml}
      ${warning}
      ${simple ? '' : compensationBox(loadTargets(a), s.stepId)}
      ${simple ? '' : categoryNotes(s)}
      ${lastHtml}
      ${simple ? '' : olderHtml}
    </section>
    ${menuHtml}`;

  // Dock
  const input = a.ui.input;
  const base = s.scaleBase;
  const displayLabel = a.ui.editingReadingId ? 'Korrektur' : fine ? 'Menge Feinwaage' : 'Waage';
  const displayValue = input
    ? `<span class="display-value">${esc(input)}</span>`
    : `<span class="display-value placeholder">${fine ? '0' : esc(formatKg(base).replace(' kg', ''))}</span>`;
  const lastId = ids.at(-1);
  const overlayOpen = !s.done && lastId && lastId !== a.ui.dismissedReadingId && !a.ui.editingReadingId
    && ['completeOrTopUp', 'nextOrCorrect', 'overload'].includes(s.suggestion);
  const confirmOffer = !s.done && a.ui.confirmCompensation === s.stepId ? stepCompensationOffer(a, s.stepId) : null;

  const dock = s.done
    ? `<div class="dock"><div class="dock-actions"><button class="primary big" data-action="reopen-step">Schritt wieder öffnen</button>
        <button class="secondary big" data-action="view-step" data-step="__current">Zum aktuellen Schritt</button></div></div>`
    : `<div class="dock">
      <div class="display"><span class="label">${displayLabel}</span>${displayValue}<span class="unit">kg</span></div>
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
        ${a.ui.wrongWay !== undefined ? wrongWayOverlay('weniger', a.ui.input, a.ui.wrongWay) : confirmOffer ? compensationOverlay(confirmOffer) : overlayOpen ? overlay(s, e) : ''}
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
  const open = openBatches(stock, feedId, /** @type {any} */ (ration).excludedBatchIds);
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

/** Einfachansicht: Höchst- oder Mindestmenge kurz am Auswahlknopf des Futtermittels @param {any} s @param {string} feedId */
function categoryLimitText(s, feedId) {
  const code = s.category.notes.find((/** @type {any} */ n) => n.feedId === feedId)?.code;
  return code ? ` <span class="limit ${code}">${{ maxExceeded: 'über max.', maxReached: 'max. erreicht', minMissing: 'min. fehlt' }[/** @type {'maxExceeded'|'maxReached'|'minMissing'} */ (code)]}</span>` : '';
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
    : n.loadUntil?.fmKg !== undefined ? `${cumulative ? 'Laden bis' : 'Waage bis'} ${formatReading(n.loadUntil.fmKg, scaleStep())}`
      : n.loadUntil?.maxFmKg !== undefined ? `${cumulative ? 'Laden bis' : 'Waage bis'} höchstens ${formatReading(n.loadUntil.maxFmKg, scaleStep())}` : '';
  return `<p class="next-preview">Danach: <strong>${esc(itemLabel(n.itemId))}</strong>${goal ? `<br>${goal}` : ''}</p>`;
}

/** Vorschlag als Überlagerung genau über dem Ziffernblock @param {any} s @param {any} e Auswertung der Beladung */
function overlay(s, e) {
  const dev = s.deviation !== null ? ` (${formatPercent(s.deviation, true)})` : '';
  let title = '';
  let buttons = '';
  if (s.suggestion === 'completeOrTopUp') {
    title = s.inRange ? 'Im Zielbereich' : `Fast am Ziel${dev}`;
    buttons = `${nextPreview(e, s)}<button class="primary" data-action="complete-step">Schritt abschließen</button>
      <button class="secondary" data-action="dismiss">Nachladen</button>`;
  } else if (s.suggestion === 'nextOrCorrect') {
    title = `Ziel erreicht${dev}`;
    buttons = `${nextPreview(e, s)}<button class="primary" data-action="complete-step">Weiter</button>
      <button class="secondary" data-action="edit-last">Eingabe korrigieren</button>`;
  } else {
    title = `Mehr als ${formatPercent(toleranceAbove(state.active?.session?.tolerance ?? limits().load))} über Soll${dev}`;
    // Mit Ausgleich fragt „Übernehmen und weiter“ wie beim Zu-wenig erst nach (Überlagerung zum Ausgleich)
    buttons = `${s.canReassign ? '<button class="primary" data-action="reassign">Letzte Schaufel zum nächsten Schritt</button>' : ''}
      <button class="secondary" data-action="edit-last">Eingabe korrigieren</button>
      <button class="secondary" data-action="complete-step">Übernehmen und weiter</button>`;
  }
  return `<div class="overlay ${s.suggestion}"><p>${title}</p>${buttons}</div>`;
}

/** Zeichenzahl der großen Zahl, damit lange Werte (z. B. „+1.746,5 kg“) kleiner gesetzt werden und in die Karte passen @param {string} html */
const goalChars = (html) => String(html).replace(/<[^>]*>/g, '').replace(/&[a-z]+;/g, ' ').trim().length;

/** @param {any} s */
function renderInstruction(s) {
  return {
    body: `<section class="step"><span class="step-no">Anweisung</span><h2 class="instruction">${esc(s.text)}</h2>
      ${s.done ? '<p class="muted">Bestätigt.</p>' : ''}</section>`,
    dock: s.done ? '' : `<div class="dock"><div class="dock-actions"><button class="primary huge" data-action="confirm-instruction">Erledigt</button></div></div>`,
  };
}

/** @param {number} sec */
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Zeitschritt: mit Ziel als Countdown mit Balken, danach „+m:ss drüber“; ohne Ziel als Stoppuhr @param {any} s */
function renderTimer(s) {
  const st = /** @type {Active} */ (state.active).session.steps[s.stepId] ?? {};
  const running = st.startedAt && !st.stoppedAt;
  const p = timerProgress(st, s.targetSeconds, now());
  const timingText = { ok: 'Zeit eingehalten.', tooShort: 'Kürzer als die Mindestzeit.', tooLong: 'Länger als die Höchstzeit.' };
  const countdown = running && p.remainingSeconds !== undefined;
  const value = !countdown ? mmss(p.elapsedSeconds) : p.reached ? `+${mmss(p.overSeconds)}` : mmss(Math.ceil(/** @type {number} */ (p.remainingSeconds)));
  const label = !countdown ? 'Zeit' : p.reached ? 'Ziel erreicht' : 'Noch';
  const sub = s.targetSeconds ? `Ziel ${mmss(s.targetSeconds)} min${countdown ? ` · läuft ${mmss(p.elapsedSeconds)}` : ''}` : '';
  const body = `
    <section class="step${countdown && p.reached ? ' timer-reached' : ''}">
      <h2 class="feed">${esc(s.label)}</h2>
      <div class="goal"><span class="label">${label}</span><span class="goal-value">${value}</span></div>
      ${p.share !== undefined && st.startedAt ? `<div class="bar"><div class="bar-fill" style="width:${(p.share * 100).toFixed(1)}%"></div></div>` : ''}
      ${sub ? `<p class="muted small">${sub}</p>` : ''}
      ${s.done ? `<p class="muted">${timingText[s.timing] ?? ''}</p>` : ''}
    </section>`;
  // Vor dem Ziel „Fertig“ getippt: erst nachfragen
  const early = running && /** @type {Active} */ (state.active).ui.confirmTimerStop === s.stepId && !p.reached;
  const action = !st.startedAt ? '<button class="primary huge" data-action="timer-start">Start</button>'
    : early ? `<p class="timer-early">Erst ${mmss(p.elapsedSeconds)} von ${mmss(s.targetSeconds)} min – trotzdem fertig?</p>
        <button class="primary huge" data-action="timer-continue">Weiter mischen</button>
        <button class="secondary big" data-action="timer-stop-anyway">Trotzdem fertig</button>`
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
      <p>Im Wagen: <strong>${formatKg(sum.total.actualFmKg + (a.carriedOver ?? []).reduce((x, c) => x + c.fmKg, 0))}</strong> ${fmDevBadge(sum.total.deviationFm, sum.items)}</p>
      ${(/** @type {any} */ (targets).adjustment?.extraFmKg ?? 0) > 0.5 ? `<p>Ausgeglichen: <strong>+${formatKg(/** @type {any} */ (targets).adjustment.extraFmKg)}</strong> mehr als geplant. Wohin damit?</p>
        <div class="segmented"><button data-action="compensation-mode" data-value="main" class="${/** @type {any} */ (a.session).adjust?.unloadMode !== 'rest' ? 'on' : ''}">an ${esc(groups[0]?.groupName ?? a.groupName ?? 'Hauptgruppe')}</button>
        <button data-action="compensation-mode" data-value="rest" class="${/** @type {any} */ (a.session).adjust?.unloadMode === 'rest' ? 'on' : ''}">als Rest im Wagen</button></div>` : ''}
      <p class="muted">Jetzt entladen? Danach kommt die Übersicht von Beladen und Entladen.</p>
      ${multi ? `<div class="field unload-order"><span class="label">Entladereihenfolge</span>
        <ol class="order-list">${unloadOrderRows(inUnloadOrder(groups))}</ol>
        <p class="muted small help-text">Gilt auch als Standard für ${esc(groups[0].groupName)}. Beim Entladen kann man jederzeit eine andere Gruppe antippen. Weicht eine Gruppe vom Soll ab, passt sich das Soll der folgenden Gruppen anteilig an.</p></div>` : ''}
      ${actionBar({ ok: 'Entladen', okAction: 'start-unload', cancel: 'Nicht entladen', cancelAction: 'decline-unload', fixed: true })}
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
      ${renderTransition(/** @type {any} */ (ration).transition)}
      ${renderPastureNote(/** @type {any} */ (ration).pastureApplied)}
      <table class="summary">
        <thead><tr><th>Futtermittel</th><th class="num">Ist FM</th><th class="num">Abweichung</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${opts.buttons !== false ? compensationBox(targets) : ''}
      ${act?.carriedOver?.length ? `<p class="muted small">Dazu ${act.carriedOver.map((c) => `${formatKg(c.fmKg)} Rest aus dem Wagen (${esc(c.rationName ?? 'Mischung')})`).join(', ')}, nicht in den Zahlen oben.</p>` : ''}
      ${[...(act?.trough ? [{ ...act.trough, groupName: act.groupName }] : []), ...(act?.coTroughs ?? [])].filter((/** @type {any} */ t) => t.fmKg > 0).map((/** @type {any} */ t) => `<p class="muted small">Futterreste ${esc(t.groupName ?? '')}: ${formatKg(t.fmKg)} ${t.weighed ? 'gewogen' : 'geschätzt'}, ${t.action === 'leave' ? 'im Trog gelassen; das Soll ist anteilig gekürzt' : t.action === 'store' ? 'ins Zwischenlager' : t.action === 'transfer' ? `an ${esc(state.master.feedGroup[t.targetGroupId]?.name ?? 'andere Gruppe')}` : 'verworfen'}.</p>`).join('')}
      <div class="hero"><span class="label">TM je Tier und Tag</span><strong>${formatKg(perAnimalDay(t.actualDmKg * share, state.active?.setup ?? state.setup) ?? 0)}</strong>
        <span class="muted small">Soll ${formatKg(perAnimalDay(t.targetDmKg * share, state.active?.setup ?? state.setup) ?? 0)}${shareNote}</span></div>
      <div class="totals">
        <div class="totals-row"><span class="label">Gesamt FM</span><span class="num">${formatKg(t.actualFmKg)}</span><strong>${fmDevBadge(t.deviationFm, sum.items)}</strong>
          <span class="sub">Soll ${formatKg(t.targetFmKg)} · ${signedKg(t.deviationFmKg)}</span></div>
        <div class="totals-row"><span class="label">Gesamt TM</span><span class="num">${formatKg(t.actualDmKg)}</span><strong>${devBadge(t.deviationDm)}</strong>
          <span class="sub">Soll ${formatKg(t.targetDmKg)} · ${signedKg(t.deviationDmKg)}</span></div>
      </div>
      ${opts.buttons !== false && open ? '<p class="message">Es sind noch Schritte offen.</p>' : ''}
    </section>
    ${opts.buttons === false ? '' : `<div class="action-bar">${open
      ? '<button class="primary big" data-action="view-step" data-step="__current">Zum offenen Schritt</button>'
      : '<button class="secondary big" data-action="start-unload">Doch entladen</button><button class="primary big" data-action="finish">Fütterung speichern</button>'}</div>`}`;
}

// ---------- Aktionen ----------

/** @param {HTMLElement} el */
function handle(el) {
  const action = el.dataset.action;
  const s = state.setup;
  state.message = '';
  syncContext();

  switch (action) {
    case 'wide-nav': return wideNav(/** @type {any} */ (el.dataset.value));
    case 'tab': return update(() => switchTab(/** @type {any} */ (el.dataset.tab)));
    case 'open-history': return update(() => { switchTab('history'); state.historyMode = /** @type {any} */ (el.dataset.mode ?? 'list'); });
    // Von der Kurve auf der Startseite: Analyse mit TM je Tier vorgelegt und gefressen für die Gruppe, 30 Tage
    case 'open-intake-analysis': return update(() => {
      switchTab('history');
      state.historyMode = 'analysis';
      Object.assign(state.analysis, { preset: '30d', ...periodPreset('30d', todayLocal()), groupId: el.dataset.group ?? '', granularity: 'day', chart: 'line', dualAxis: false,
        series: [{ metric: 'dmPerAnimalDay' }, { metric: 'intakePerAnimalDay' }], selected: undefined, viewId: undefined });
    });
    // Aus der Auswertung: Regen, Verdunstung und Temperatur im selben Zeitraum
    case 'open-weather-analysis': return update(() => {
      const { preset, from, to } = state.report;
      switchTab('history');
      state.historyMode = 'analysis';
      Object.assign(state.analysis, { preset, from, to, granularity: 'day', chart: 'line', dualAxis: false,
        series: [{ metric: 'rainMm' }, { metric: 'et0Mm' }, { metric: 'tempMeanC' }], selected: undefined, viewId: undefined });
    });
    case 'fab-toggle': return update(() => { state.fabOpen = !state.fabOpen; });
    case 'usage-toggle': return update(() => { setUsageEnabled(el.dataset.value === '1'); state.message = el.dataset.value === '1' ? 'Nutzungsprotokoll eingeschaltet. Es bleibt auf diesem Gerät.' : 'Nutzungsprotokoll ausgeschaltet.'; });
    case 'usage-export': return exportUsage();
    case 'usage-clear': return confirmDialog('Nutzungsprotokoll löschen? Die Fütterungsdaten bleiben unverändert.', { ok: 'Protokoll löschen', danger: true })
      .then(async (ok) => { if (!ok) return; await clearUsage(); usageCountShown = 0; update(() => { state.message = 'Nutzungsprotokoll gelöscht.'; }); });
    case 'toggle-help': return update(() => { const k = `${helpKey()}#${el.dataset.help}`; if (helpOpen.has(k)) helpOpen.delete(k); else helpOpen.add(k); });
    case 'fab-close': return update(() => { state.fabOpen = false; });
    case 'open-settings': return update(() => openView({ kind: 'settings' }));
    case 'thresholds-open': return update(() => openView({ kind: 'thresholds', draft: structuredClone(limits()), problems: [] }));
    case 'threshold-step': return update(() => { if (state.view?.kind === 'thresholds') state.view.draft.scaleStepKg = Number(el.dataset.value); });
    case 'threshold-defaults': return confirmDialog('Alle Grenzwerte auf die Vorgaben zurücksetzen? Gilt erst nach „Speichern“.', { ok: 'Zurücksetzen' })
      .then((ok) => { if (ok) update(() => { if (state.view?.kind === 'thresholds') state.view.draft = normalizeThresholds(undefined); }); });
    case 'threshold-save': return saveThresholds();
    case 'transition-end': return endTransition();
    case 'range-detail': return update(() => openView({ kind: 'range-detail', feedId: el.dataset.feed, group: el.dataset.group, sim: { mode: 'change', percent: 0, kg: '', date: '' } }));
    case 'sim-mode': return update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'range-detail') v.sim.mode = el.dataset.value; });
    case 'changelog-seen': return update(() => markChangelogSeen());
    case 'weather-provider': return update(() => { if (state.view?.kind === 'weather') state.view.draft.provider = el.dataset.value; });
    case 'weather-open': return update(() => openView({ kind: 'weather', draft: { provider: 'open-meteo', ...weatherSettings() }, problems: [] }));
    case 'weather-show-keys': return update(() => { if (state.view?.kind === 'weather') state.view.draft.showKeys = !state.view.draft.showKeys; });
    case 'weather-locate': return locateForWeather();
    case 'weather-test': return testWeather();
    case 'weather-save': return update(saveWeatherSettings);
    case 'install': return promptInstall().then((text) => update(() => { state.message = text; }));
    case 'check-update': return runUpdateCheck(true);
    case 'apply-update':
      if (state.active) return update(() => { state.message = 'Das Update geht erst, wenn keine Fütterung läuft.'; });
      return applyUpdate(state.update?.assets ?? []).catch((err) => {
        document.getElementById('update-overlay')?.remove();
        update(() => { state.message = `Update fehlgeschlagen: ${err instanceof Error ? err.message : err}`; });
      });
    case 'back': return userBack();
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
    case 'dm-reset': return resetDm(el.dataset.feed ?? '');
    case 'new-dm': return update(() => {
      const draft = newDmDraft(el.dataset.feed, el.dataset.storage, el.dataset.feeding);
      openView({ kind: 'dm', draft, problems: [] });
    });
    case 'dm-target': return update(() => {
      const v = /** @type {any} */ (state.view);
      if (v?.kind !== 'dm') return;
      v.draft.target = el.dataset.value;
      if (v.draft.target === 'mix') {
        if (v.draft.method === 'estimate') v.draft.method = 'microwave';
        if (!v.draft.feedingId) v.draft.feedingId = mixFeedingOptions()[0]?.id ?? '';
      }
    });
    case 'dm-method': return update(() => {
      const v = state.view;
      if (v?.kind !== 'dm') return;
      v.draft.method = el.dataset.value;
      // Schätzung beginnt beim bisherigen Wert
      const cur = state.master.feed[v.draft.feedId]?.dmFraction;
      if (v.draft.method === 'estimate' && !Number.isFinite(v.draft.dmPercent) && cur !== undefined) v.draft.dmPercent = Math.round(cur * 1000) / 10;
    });
    case 'dm-step': return update(() => {
      const v = state.view;
      if (v?.kind === 'dm' && Number.isFinite(v.draft.dmPercent)) v.draft.dmPercent = Math.round((v.draft.dmPercent + Number(el.dataset.value)) * 10) / 10;
    });
    case 'dm-reason': return update(() => { const v = state.view; if (v?.kind === 'dm') v.draft.reason = el.dataset.value; });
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
    case 'batch-feed': return update(() => openView({ kind: 'bales', ...baleViewForBatch(el.dataset.batch ?? '') }));
    case 'bale-show-all': return update(() => { if (state.view?.kind === 'bales') state.view.draft.showAll = true; });
    case 'start-bales': return update(() => openView({ kind: 'bales', draft: newBaleDraft(), problems: [] }));
    case 'bale-inc': case 'bale-dec': return update(() => {
      const v = state.view;
      const id = el.dataset.batch ?? '';
      const d = action === 'bale-inc' ? 1 : -1;
      // Ballen in halben Schritten
      if (v?.kind === 'bales') v.draft.counts[id] = Math.max(0, (v.draft.counts[id] ?? 0) + d / 2);
      if (v?.kind === 'bale-count') { const l = v.draft.lines.find((/** @type {any} */ x) => x.batchId === id); if (l) { const k = el.dataset.kind === 'disc' ? 'disc' : 'fed'; l[k] = Math.max(0, l[k] + d); } }
    });
    case 'bale-open': return update(() => { if (state.view?.kind === 'bales') state.view.draft.open = { ...state.view.draft.open, [el.dataset.value ?? '']: true }; });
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
    case 'analysis-preset': return update(() => { Object.assign(state.analysis, { preset: el.dataset.value, selected: undefined }, periodPreset(/** @type {any} */ (el.dataset.value), todayLocal())); });
    case 'analysis-gran': return update(() => { state.analysis.granularity = /** @type {any} */ (el.dataset.value); state.analysis.selected = undefined; });
    case 'analysis-chart': return update(() => { state.analysis.chart = /** @type {any} */ (el.dataset.value); });
    case 'analysis-add': return update(() => { if (state.analysis.series.length < 3) state.analysis.series.push({ metric: 'fmTotal' }); });
    case 'analysis-remove': return update(() => { state.analysis.series.splice(Number(el.dataset.index), 1); });
    case 'analysis-pick': return update(() => { const i = Number(el.dataset.index); state.analysis.selected = state.analysis.selected === i ? undefined : i; });
    case 'analysis-csv': return downloadAnalysisCsv();
    case 'analysis-view': return state.analysis.viewId === el.dataset.value ? update(() => { state.analysis.viewId = undefined; }) : openAnalysisView(el.dataset.value ?? '');
    case 'analysis-view-save': return saveAnalysisView(false);
    case 'analysis-view-save-new': return saveAnalysisView(true);
    case 'analysis-view-remove': return removeAnalysisView();
    case 'history-mode': return update(() => { state.historyMode = /** @type {any} */ (el.dataset.value); });
    case 'report-preset': return update(() => { Object.assign(state.report, { preset: el.dataset.value, selectedDay: undefined }, periodPreset(/** @type {any} */ (el.dataset.value), todayLocal())); });
    case 'report-iofc-group': return update(() => { state.report.iofcGroup = el.dataset.value || undefined; });
    case 'report-iofc-feeds': return update(() => { state.report.iofcFeeds = !state.report.iofcFeeds; });
    case 'report-day': return update(() => { state.report.selectedDay = state.report.selectedDay === el.dataset.value ? undefined : el.dataset.value; });
    case 'open-arrange': return update(() => openView({ kind: 'arrange', area: el.dataset.value === 'stock' ? 'stock' : 'feed' }));
    case 'tile-select': return update(() => { if (state.view?.kind === 'arrange') state.view.selected = state.view.selected === el.dataset.tile ? undefined : el.dataset.tile; });
    case 'tile-toggle': case 'tile-move': case 'tiles-reset': {
      const v = state.view;
      if (v?.kind !== 'arrange') return;
      const layout = tileLayouts[v.area] ?? {};
      update(() => setTileLayout(v.area, action === 'tiles-reset' ? {}
        : action === 'tile-toggle' ? toggleTile(tilesOf(v.area), layout, el.dataset.tile ?? '')
          : moveTile(tilesOf(v.area), layout, v.selected ?? '', /** @type {any} */ (el.dataset.value))));
      // Verschobene Zeile im Bild halten (lange Listen)
      if (action === 'tile-move') document.querySelector('.tile-row.on')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    case 'toggle-empty': return update(() => { state.showEmptyBatches = !state.showEmptyBatches; });
    case 'new-storage': return update(() => openView({ kind: 'storage', draft: { kind: 'bunker' }, problems: [] }));
    case 'edit-storage': return update(() => {
      const st = state.master.storage[el.dataset.id ?? ''];
      // Tief kopieren: der Entwurf darf die Stammdaten nicht mitändern
      const draft = structuredClone(st);
      openView({ kind: 'storage', id: st.id, draft, problems: [] });
    });
    case 'silo-dims': return startSiloDims(el.dataset.id ?? '');
    case 'silo-section': return setSiloSection(el.dataset.value ?? '');
    case 'save-silo-dims': return saveSiloDims();
    case 'silo-add-height': return update(() => {
      const g = /** @type {any} */ (state.view)?.draft?.geometry;
      if (!g) return;
      const last = g.heights.at(-1);
      g.heights.push(g.mode === 'points' ? {} : { fromM: last?.toM });
    });
    case 'silo-remove-height': return update(() => { const g = /** @type {any} */ (state.view)?.draft?.geometry; g?.heights.splice(Number(el.dataset.index), 1); });
    case 'silo-height-mode': return update(() => {
      const g = /** @type {any} */ (state.view)?.draft?.geometry;
      if (!g || g.mode === el.dataset.value) return;
      g.mode = el.dataset.value;
      // Abschnitt → Messpunkt in der Mitte und zurück (Abschnitte um die Punkte)
      g.heights = g.mode === 'points'
        ? g.heights.map((/** @type {any} */ h) => ({ atM: Number.isFinite(h.fromM) && Number.isFinite(h.toM) ? (h.fromM + h.toM) / 2 : undefined, heightM: h.heightM }))
        : g.heights.map((/** @type {any} */ h) => ({ heightM: h.heightM }));
    });
    case 'silo-face': return update(() => { const g = /** @type {any} */ (state.view)?.draft?.geometry; if (g) g.faceAt = el.dataset.value; });
    case 'silo-check': return update(() => openView({ kind: 'silo-check', id: el.dataset.id, draft: { date: todayLocal() }, problems: [] }));
    case 'silo-measure': return saveSiloMeasurement();
    case 'silo-inventory': return saveSiloInventory();
    case 'save-storage': return saveStorage();
    case 'archive-storage': return archiveStorage(Number(el.dataset.value) === 1);
    case 'new-batch': return update(() => openWithWizard({ kind: 'batch-new', draft: newBatchDraft(el.dataset.feed), problems: [] }));
    case 'wizard-next': return nextWizard();
    case 'wizard-edit': return openWizardStep(el.dataset.step ?? '', true);
    case 'wizard-as-form': return wizardAsForm();
    case 'form-as-wizard': return formAsWizard();
    case 'save-batch': return saveBatch();
    case 'batch-weighed': return update(() => { const v = state.view; if (v?.kind === 'batch-new') v.draft.balesWeighed = el.dataset.value === '1'; });
    case 'open-batch': return update(() => openView({ kind: 'batch', id: el.dataset.id ?? '', problems: [] }));
    case 'batch-mode': return update(() => { const v = state.view; if (v?.kind === 'batch') { v.mode = /** @type {any} */ (el.dataset.mode); v.problems = []; } });
    case 'save-inventory': return saveInventory();
    case 'move-to': return update(() => { const v = state.view; if (v?.kind === 'batch') /** @type {any} */ (v).moveTo = el.dataset.id; });
    case 'save-move': return saveMove();
    case 'save-stored-date': return saveStoredDate();
    case 'batch-empty': return confirmDialog('Charge als leer melden? Der Bestand wird auf 0 gesetzt, die Differenz als Inventurdifferenz geführt.', { ok: 'Als leer melden', danger: true })
      .then((ok) => (ok ? recordInventory(0) : undefined));
    case 'open-milk': return openMilk();
    case 'milk-mode': return update(() => { const v = state.view; if (v?.kind === 'milk') v.draft.mode = el.dataset.value; });
    case 'milk-source': return update(() => { const v = state.view; if (v?.kind === 'milk') v.draft.source = el.dataset.value; });
    case 'save-milk': return saveMilk();
    case 'save-milk-price': return saveMilkPrice();
    case 'confirm-cows': return confirmCows();
    case 'robot-load': return document.getElementById('robot-file')?.click();
    case 'robot-template': return downloadRobotTemplate();
    case 'save-robot-import': return saveRobotImport();
    case 'void-milk': return voidMilk(el.dataset.id ?? '');
    case 'save-price': return savePrice();
    case 'price-basis': return update(() => { const v = state.view; if (v?.kind === 'batch') v.priceBasis = /** @type {any} */ (el.dataset.value); });
    case 'void-batch': return voidBatch();
    case 'new-discard': return update(() => openView({ kind: 'discard', draft: { batchId: el.dataset.batch ?? currentLoadingBatch() ?? '', reason: '' }, problems: [] }));
    case 'discard-kg': return update(() => { const v = state.view; if (v?.kind === 'discard') v.draft.fmKg = Number(el.dataset.value); });
    case 'discard-reason': return update(() => { const v = state.view; if (v?.kind === 'discard') v.draft.reason = el.dataset.value; });
    case 'save-discard': return saveDiscard();
    case 'new-level': return update(() => { const draft = newLevelDraft(el.dataset.feed ?? '', /** @type {any} */ (el.dataset.mode)); if (el.dataset.empty) draft.fmKg = 0; openView({ kind: 'level', draft, problems: [] }); });
    case 'level-mode': return update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'level') { v.draft.mode = el.dataset.value; v.problems = []; } });
    case 'level-fraction': return update(() => { const v = state.view; if (v?.kind !== 'level') return; if (el.dataset.value === 'empty') v.draft.fmKg = 0; else v.draft.fraction = Number(el.dataset.value); });
    case 'save-level': return saveLevel();
    case 'level-adopt': return adoptEstimate(el.dataset.feed ?? '');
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
    case 'relay-setup': return openRelaySetup(el.dataset.mode === 'join' ? 'join' : 'create');
    case 'relay-connect': return connectRelay();
    case 'relay-sync': return runRelay(true);
    case 'relay-scan': return scanRelayCode();
    case 'relay-qr': return showJoinQr();
    case 'relay-search': return searchRelay(true);
    case 'relay-code': return update(() => openView(/** @type {any} */ ({ kind: 'relay-code' })));
    case 'relay-copy': return copyFarmCode();
    case 'relay-disconnect': return disconnectRelay();
    case 'relay-renew': return renewFarmCode();
    case 'relay-delete': return deleteRelayData();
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
    case 'toggle-simple-view': return update(() => setSimpleViewPref(!simpleViewPref()));
    case 'toggle-unload-order': return update(() => { /** @type {any} */ (state).unloadOrderOpen = !(/** @type {any} */ (state).unloadOrderOpen); });
    case 'unload-move': return moveUnloadGroup(el.dataset.group ?? '', /** @type {-1|1} */ (Number(el.dataset.dir)));
    case 'new-ration': return update(() => newRationDraft(el.dataset.group ?? '', el.dataset.mode === 'bales' ? 'bales' : undefined));
    case 'ration-apply-allowance': return update(() => openView({ kind: 'ration', id: el.dataset.id, draft: { ...structuredClone(state.master.ration[el.dataset.id ?? '']), refusalAllowance: Number(el.dataset.value) }, problems: [] }));
    case 'edit-ration': return update(() => openView({ kind: 'ration', id: el.dataset.id, draft: structuredClone(state.master.ration[el.dataset.id ?? '']), problems: [] }));
    case 'save-ration': return saveRation();
    case 'ration-next': return nextRationStep();
    case 'ration-to-review': return openRationStep('review');
    case 'ration-edit-step': return openRationStep(/** @type {any} */ (el.dataset.step), true);
    case 'ration-as-form': return rationAsForm();
    case 'ration-as-wizard': return rationAsWizard();
    case 'ration-mode': return editDraft((d) => ({ ...d, mode: el.dataset.value === 'bales' ? 'bales' : undefined, baleFeeds: /** @type {any} */ (d).baleFeeds ?? [] }));
    case 'ration-add-bale-feed': return editDraft((d) => ({ ...d, baleFeeds: [.../** @type {any} */ (d).baleFeeds ?? [], {}] }));
    case 'ration-remove-bale-feed': return editDraft((d) => ({ ...d, baleFeeds: /** @type {any} */ (d).baleFeeds.filter((/** @type {any} */ _, /** @type {number} */ i) => i !== Number(el.dataset.index)) }));
    case 'copy-ration': return update(() => copyRationDraft());
    case 'archive-ration': return archiveRation(Number(el.dataset.value) === 1);
    case 'ration-add-item': return editDraft((d) => {
      const prev = /** @type {any} */ (d.items.filter((i) => i.kind === 'feed').at(-1))?.amount;
      const amount = prev ? { basis: prev.basis, per: prev.per } : { basis: 'fm', per: 'group' };
      d.items.push(/** @type {any} */ ({ kind: 'feed', id: uuidv7(), feedId: '', amount: { ...amount, value: NaN, ...(amount.per === 'group' ? { referenceAnimalCount: entryAnimals(d) } : {}) } }));
      return syncSequence(d, uuidv7);
    });
    case 'ration-add-category': return editDraft((d) => {
      d.items.push(/** @type {any} */ ({ kind: 'category', id: uuidv7(), categoryId: '', target: { value: NaN, basis: 'dm', per: 'group', referenceAnimalCount: entryAnimals(d) }, feeds: [] }));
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
    case 'ration-add-pasture': return editDraft((d) => { const x = /** @type {any} */ (d); x.pasture = [...(x.pasture ?? []), { groupId: el.dataset.group ?? d.groupId, hoursPerDay: NaN, quality: 'medium', dmKgPerAnimal: NaN }]; x.pastureEffect ??= { mode: 'even', perKg: 1 }; return d; });
    case 'pasture-full': return openFullPasture();
    case 'pasture-edit': return openPasture(el.dataset.id ?? '');
    case 'pasture-save': return savePasture();
    case 'pasture-stop': return stopPasture();
    case 'pasture-suggest': return suggestPastureFactors();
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
    case 'open-setup': return update(() => { const id = el.dataset.id ?? ''; if (id && id !== state.setup.groupId) applyGroupDefaults(id); openView({ kind: 'setup' }); });
    case 'open-feeding': return update(() => openView({ kind: 'feeding', id: /** @type {string} */ (el.dataset.id) }));
    case 'close-view': return userBack();
    case 'keep-both': return keepBothFeedings([el.dataset.id ?? '', el.dataset.other ?? '']);
    case 'void-feeding': return voidFeeding(/** @type {string} */ (el.dataset.id));
    case 'backup-save': return saveBackup();
    case 'backup-load': return document.getElementById('backup-file')?.click();
    case 'animals-dec': return update(() => { s.animalCount = Math.max(0, s.animalCount - 1); s.animalCountAt = now(); });
    case 'animals-inc': return update(() => { s.animalCount += 1; s.animalCountAt = now(); });
    case 'refusal-dec': case 'refusal-inc': return update(() => {
      const before = s.refusalAllowance;
      const step = action === 'refusal-dec' ? -0.01 : 0.01;
      // Restfutter-Regelung: die Änderung verschiebt das Ziel um genau einen Punkt, die Anpassung bleibt an
      if (ration?.adjustAllowance && s.groupId) {
        if (step < 0 && before <= -0.5) return;
        s.refusalOffset = Math.round(((s.refusalOffset ?? 0) + step) * 100) / 100;
        syncMainAllowance();
      } else s.refusalAllowance = step < 0 ? Math.max(-0.5, Math.round((before - 0.01) * 100) / 100) : Math.round((before + 0.01) * 100) / 100;
    });
    case 'hours': return update(() => { s.hours = Number(el.dataset.value); });
    case 'co-animals-dec': case 'co-animals-inc': case 'co-refusal-dec': case 'co-refusal-inc': return update(() => {
      const g = el.dataset.group ?? '';
      const v = coGroupValues(g);
      if (action === 'co-animals-dec') v.animalCount = Math.max(0, v.animalCount - 1);
      if (action === 'co-animals-inc') v.animalCount += 1;
      const step = action === 'co-refusal-dec' ? -0.01 : action === 'co-refusal-inc' ? 0.01 : 0;
      const atFloor = step < 0 && v.refusalAllowance <= -0.5;
      const saved = { ...(state.setupByGroup[g] ?? { hours: s.hours, scaleMode: s.scaleMode }), animalCount: v.animalCount };
      if (action.startsWith('co-animals')) saved.animalCountAt = now();
      // Mit Restfutter-Regelung verschiebt die Änderung das Ziel um genau einen Punkt, sonst gilt der Wert (und wird mitgeschleift)
      if (coGroupAllowanceFor(ration, g).adjusted) { if (step && !atFloor) saved.refusalOffset = Math.round(((saved.refusalOffset ?? 0) + step) * 100) / 100; }
      else saved.refusalAllowance = step ? Math.max(-0.5, Math.round((v.refusalAllowance + step) * 100) / 100) : v.refusalAllowance;
      state.setupByGroup[g] = saved;
    });
    case 'mode': return update(() => { s.scaleMode = /** @type {any} */ (el.dataset.value); });
    case 'start': return askNextTrough();
    case 'allowance-start': return startAfterTrough();
    case 'wagon-start-restload':
      return update(() => { startNewLoading([], true); closeViews(); });
    case 'wagon-start-carry':
      return update(() => { startNewLoading(wagonContents(state.events).map((w) => carriedOverEntry(w))); closeViews(); });
    case 'wagon-start-discard':
      return discardAllAndStart();
    case 'trough-none':
    case 'trough-confirm': {
      const v = /** @type {any} */ (state.view);
      if (v?.kind !== 'trough') return;
      // „Keine Reste“ wird mitgespeichert (Restfutter-Regelung zählt es als 0)
      /** @type {any} */
      const nowIso = new Date().toISOString();
      const emptyAt = emptyAtOf(v.draft, nowIso);
      let result = troughNoneEntry(v.question, { emptyAt });
      if (!(action === 'trough-none' || (v.draft.fmKg === 0 && !v.draft.action))) {
        const entry = troughEntry(v.question, { fmKg: v.draft.fmKg, weighed: !!v.draft.weighed, action: v.draft.action, storageId: v.draft.storageId, targetGroupId: v.draft.targetGroupId });
        // Unter 1 % des Gefütterten: nichts Essbares mehr, zählt als keine Reste
        if (!negligibleRest(v.question, v.draft.fmKg)) {
          const problems = validateTroughEntry(entry, { storages: state.master.storage, groups: state.master.feedGroup, groupId: v.groupId });
          if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
          if (entry.fmKg > 0) result = entry;
        }
      }
      if (result.none) {
        const problems = validateEmptyAt(result.emptyAt, { previousAt: v.question.previousAt, at: nowIso });
        if (problems.length) return update(() => { v.problems = problems; window.scrollTo(0, 0); });
      }
      if (v.groupId === state.setup.groupId) state.setup.trough = result;
      else (state.setup.coTroughs ??= {})[v.groupId] = { groupId: v.groupId, groupName: state.master.feedGroup[v.groupId]?.name, ...result };
      return askNextTrough();
    }
    // Reste: auf der Trog-Seite im Entwurf selbst, im Ballenformular je Gruppe unter draft.rests
    case 'rest-kg': return update(() => { const r = restDraft(el); if (r) r.fmKg = Number(el.dataset.value); });
    case 'rest-action': return update(() => { const r = restDraft(el); if (r) r.action = el.dataset.value; });
    case 'rest-target': return update(() => { const r = restDraft(el); if (r) r.targetGroupId = el.dataset.value; });
    case 'rest-none': return update(() => { const r = restDraft(el); if (r) r.none = true; });
    case 'rest-some': return update(() => { const r = restDraft(el); if (r) r.none = false; });
    case 'rest-empty': return update(() => { const r = restDraft(el); if (r) { r.emptyHours = Number(el.dataset.value); delete r.emptyTime; } });
    case 'rest-none-all': return update(() => {
      const v = /** @type {any} */ (state.view);
      const q = v?.kind === 'bales' ? baleRestQuestion(state.events, v.draft.groupIds, baleDraftAt(v.draft)) : null;
      for (const g of q?.groups ?? []) baleRestDraft(v.draft, g.groupId).none = true;
    });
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
      case 'ok-anyway':
        return update(() => {
          const value = parseInput(a.ui.input);
          if (!Number.isFinite(value)) throw new Error('Bitte eine Zahl eingeben');
          if (a.ui.editingUnloadId) { a.unload = correctUnloadReading(u, a.ui.editingUnloadId, value); a.ui.editingUnloadId = undefined; a.ui.dismissedUnloadId = undefined; }
          else {
            if (!shownId) throw new Error('Keine Gruppe offen');
            // Falsche Richtung: erst nachfragen, nicht schon eintragen
            const previous = action === 'ok-anyway' ? undefined : wrongWayUnloadReading(u, { groupId: shownId, value });
            if (previous !== undefined) { a.ui.wrongWay = previous; return; }
            a.unload = addUnloadReading(u, { id: uuidv7(), groupId: shownId, value, at: now() });
          }
          a.ui.wrongWay = undefined;
          a.ui.input = '';
        });
      case 'fix-input': return update(() => { a.ui.wrongWay = undefined; a.ui.input = ''; });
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
    case 'accept-compensation-next': return update(() => {
      /** @type {any} */ (a.session).adjust = { stepId: el.dataset.step, at: now() };
      a.session = completeStep(a.session, ration, /** @type {string} */ (el.dataset.step), now());
      a.ui = { input: '' };
    });
    case 'complete-without-compensation': return update(() => {
      const stepId = /** @type {string} */ (el.dataset.step);
      a.session = completeStep(a.session, ration, stepId, now());
      a.ui = { input: '', dismissedCompensation: stepId };
    });
    case 'back-to-loading': return update(() => { a.ui.confirmCompensation = undefined; a.ui.dismissedReadingId = lastId; });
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
    case 'ok-anyway':
      return update(() => {
        const value = parseInput(a.ui.input);
        if (!Number.isFinite(value)) throw new Error('Bitte eine Zahl eingeben');
        if (a.ui.editingReadingId) {
          a.session = correctReading(a.session, a.ui.editingReadingId, value);
          a.ui.editingReadingId = undefined;
          a.ui.dismissedReadingId = undefined;
        } else {
          if (!shown || shown.kind !== 'load') throw new Error('Kein Ladeschritt ausgewählt');
          const item = ration.items.find((i) => i.id === shown.itemId);
          const feedId = item?.kind === 'category' ? a.ui.selectedFeedId : undefined;
          const kind = shown.fineScale ? 'direct' : 'scale';
          // Waage zeigt weniger als vorher: erst nachfragen, nicht schon eintragen
          const previous = action === 'ok-anyway' ? undefined : decreasedScaleReading(a.session, { stepId: shown.stepId, value, kind });
          if (previous !== undefined) { a.ui.wrongWay = previous; return; }
          a.session = addReading(a.session, ration, {
            id: uuidv7(), value, at: now(), stepId: shown.stepId, kind, ...(feedId ? { feedId } : {}),
          });
        }
        a.ui.wrongWay = undefined;
        a.ui.input = '';
      });
    case 'fix-input': return update(() => { a.ui.wrongWay = undefined; a.ui.input = ''; });
    case 'view-step':
      return update(() => {
        const target = el.dataset.step;
        a.ui.viewStepId = target === '__current' || target === e.currentStepId ? undefined : target;
        a.ui.wrongWay = undefined;
        window.scrollTo(0, 0);
        a.ui.editingReadingId = undefined;
        a.ui.feedMenu = undefined;
        a.ui.input = '';
      });
    case 'select-feed': return update(() => { a.ui.selectedFeedId = el.dataset.feed; if (!a.ui.editingReadingId) a.ui.input = ''; });
    case 'dismiss': return update(() => { a.ui.dismissedReadingId = lastId; });
    case 'complete-step':
      return update(() => {
        if (!shown) return;
        // Außerhalb der Toleranz mit Ausgleich: erst fragen (Überlagerung), noch nicht abschließen
        if (stepCompensationOffer(a, shown.stepId)) {
          a.ui.confirmCompensation = shown.stepId;
          a.ui.input = '';
          return;
        }
        a.session = completeStep(a.session, ration, shown.stepId, now());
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
        a.ui.input = String(r.value).replace('.', ',');
      });
    case 'feed-menu': return update(() => { const feedId = el.dataset.feed ?? ''; a.ui.feedMenu = { feedId, input: percentInput(feeds[feedId].dmFraction) }; });
    case 'feed-menu-close': return update(() => { a.ui.feedMenu = undefined; });
    case 'feed-menu-step': return update(() => {
      const m = a.ui.feedMenu;
      if (!m) return;
      const value = parseInput(m.input);
      const from = Number.isFinite(value) ? value : feeds[m.feedId].dmFraction * 100;
      m.input = percentInput(Math.min(100, Math.max(1, from + Number(el.dataset.value))) / 100);
      m.problem = undefined;
    });
    case 'feed-menu-reset':
    case 'feed-menu-save': return update(() => {
      const m = a.ui.feedMenu;
      if (!m) return;
      const batch = loadingBatch(m.feedId, a);
      const base = action === 'feed-menu-reset' ? dmEstimate(state.events, feeds[m.feedId], batch)?.base : undefined;
      let dmFraction;
      try { dmFraction = base ?? percentToFraction(parseInput(m.input)); } catch { m.problem = 'Der TS-Gehalt muss über 0 % und höchstens 100 % sein.'; return; }
      a.ui.feedMenu = undefined;
      if (Math.abs(dmFraction - feeds[m.feedId].dmFraction) < 1e-6) return;
      a.session = changeDmFraction(a.session, ration, m.feedId, dmFraction, now());
      keepDmInMasterData(m.feedId, dmFraction, batch);
    });
    case 'undo': return update(() => { a.session = undoLastReading(a.session); a.ui.editingReadingId = undefined; a.ui.input = ''; });
    case 'confirm-instruction': return update(() => { if (shown) a.session = completeStep(a.session, ration, shown.stepId, now()); a.ui = { input: '' }; });
    case 'timer-start': armAlarm(); return update(() => { if (shown) a.session = startTimer(a.session, ration, shown.stepId, now()); });
    case 'timer-stop':
      if (shown) {
        const step = ration.sequence.steps.find((x) => x.id === shown.stepId);
        const p = timerProgress(a.session.steps[shown.stepId], step?.kind === 'timer' ? step.targetSeconds : undefined, now());
        if (p.remainingSeconds !== undefined && !p.reached) return update(() => { a.ui.confirmTimerStop = shown.stepId; });
      }
    // falls through
    case 'timer-stop-anyway': return update(() => { if (shown) a.session = stopTimer(a.session, ration, shown.stepId, now()); a.ui = { input: '' }; });
    case 'timer-continue': return update(() => { a.ui.confirmTimerStop = undefined; });
    case 'cancel':
      return confirmDialog('Beladung abbrechen? Die Eingaben dieser Beladung gehen verloren.', { ok: 'Beladung abbrechen', cancel: 'Weiter beladen', danger: true })
        .then((ok) => { if (ok) update(() => { state.active = null; keepScreenOn(false); }); });
    case 'finish':
      return finishFeeding();
  }
}

/** Charge, von der ein Futtermittel in dieser Beladung abgebucht wird (gewählt oder FIFO) @param {string} feedId @param {Active} a */
function loadingBatch(feedId, a) {
  const stock = currentStock();
  return stock.batches[a.session.batchChoice?.[feedId] ?? ''] ?? fifoBatch(stock, feedId, /** @type {any} */ (ration).excludedBatchIds);
}

/** Charge des aktuellen Ladeschritts (gewählt oder FIFO), als Vorschlag für einen Verwurf während der Beladung */
function currentLoadingBatch() {
  const a = state.active;
  if (!a) return undefined;
  const { shown } = evaluate(a);
  const item = shown ? ration.items.find((i) => i.id === shown.itemId) : undefined;
  const feedId = item?.kind === 'feed' ? item.feedId : item?.kind === 'category' ? a.ui.selectedFeedId ?? item.feeds[0]?.feedId : undefined;
  if (!feedId) return undefined;
  return a.session.batchChoice?.[feedId] ?? fifoBatch(currentStock(), feedId, /** @type {any} */ (ration).excludedBatchIds)?.id;
}




















// ---------- Abgleich ----------




// ---------- Rationen ----------






/** Wert eines Eingabefelds lesen @param {HTMLInputElement|HTMLSelectElement} el */
function boundValue(el) {
  const type = el.dataset.type;
  if (!type) return el.value;
  if (type === 'check') return /** @type {HTMLInputElement} */ (el).checked;
  const n = parseInput(el.value);
  if (type === 'percent') return n / 100;
  if (type === 'cm') return n / 100;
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
// Für die Rückfrage bei „Zurück“ mit ungespeicherten Eingaben
app.addEventListener('input', noteTyping);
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




// Reichweitensimulation: Ergebnis sofort, ohne Neuzeichnen (Schieber und Eingabe behalten den Fokus)
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'range-detail' || !el.dataset.sim) return;
  if (el.dataset.sim === 'percent') {
    v.sim.percent = Number(el.value);
    const out = document.getElementById('sim-percent-out');
    if (out) out.textContent = `${v.sim.percent > 0 ? '+' : v.sim.percent < 0 ? '−' : '±'}${Math.abs(v.sim.percent)} %`;
  } else v.sim[el.dataset.sim] = el.value;
  const r = rangeForView(v);
  const box = document.getElementById('sim-result');
  if (r && box) box.innerHTML = simResultHtml(v, r);
});

// Grenzwerte: Schieber setzen den Wert sofort (ohne Neuzeichnen, damit der Schieber beim Ziehen bleibt)
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'thresholds' || !el.dataset.threshold) return;
  const raw = Number(el.value);
  const [a, b] = el.dataset.threshold.split('.');
  const value = RAW_UNITS.includes(el.dataset.unit ?? '') ? raw : Math.round(raw * 10) / 1000;
  if (b) v.draft[a][b] = value; else v.draft[a] = value;
  const out = document.querySelector(`[data-threshold-out="${el.dataset.threshold}"]`);
  if (out) out.textContent = sliderText(el.dataset.unit ?? '', raw);
});

// Ration: erlaubte Ballen und ausgeschlossene Chargen
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'ration') return;
  if (el.dataset.baleFeed !== undefined) {
    const [kind, id] = el.value.split(':');
    v.draft.baleFeeds[Number(el.dataset.baleFeed)] = kind === 'cat' ? { categoryId: id } : kind === 'feed' ? { feedId: id } : {};
    return update(() => {});
  }
  if (el.dataset.rationExclude !== undefined) {
    const set = new Set(v.draft.excludedBatchIds ?? []);
    if (el.checked) set.add(el.dataset.rationExclude); else set.delete(el.dataset.rationExclude);
    v.draft.excludedBatchIds = [...set];
  }
});

// Kacheln anordnen: Gruppe der Futteraufnahme (leer = zuletzt gefütterte)
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  if (el.dataset.intakeGroup === undefined) return;
  update(() => setTileLayout('feed', { ...tileLayouts.feed, intakeGroupId: el.value || undefined }));
});

// Freie Analyse: Zeitraum, Gruppe und Werte
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  const a = state.analysis;
  if (el.dataset.analysis) {
    return update(() => {
      if (el.dataset.analysis === 'dualAxis') { a.dualAxis = /** @type {HTMLInputElement} */ (/** @type {unknown} */ (el)).checked; return; }
      if (el.dataset.analysis === 'groupId') a.groupId = el.value;
      else { a[/** @type {'from'|'to'} */ (el.dataset.analysis)] = el.value; a.preset = undefined; }
      if (a.from && a.to && a.from > a.to) [a.from, a.to] = [a.to, a.from];
      a.selected = undefined;
    });
  }
  if (el.dataset.analysisSeries !== undefined) {
    return update(() => {
      const s = a.series[Number(el.dataset.analysisSeries)];
      if (!s) return;
      if (el.dataset.field === 'metric') { s.metric = el.value; } else s.feedId = el.value || undefined;
    });
  }
});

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
  const id = el.dataset.cgAlone ?? el.dataset.cgAdjust;
  if (id === undefined) return;
  const field = el.dataset.cgAlone !== undefined ? 'canFeedAlone' : 'adjustAllowance';
  editDraft((d) => /** @type {any} */ ({ ...d, coGroups: rationCoGroups(d).map((g) => (g.groupId === id ? { ...g, [field]: el.checked || (field === 'canFeedAlone' ? false : undefined) } : g)) }));
});
// Menge einer mitgefütterten Gruppe: ohne Neuzeichnen übernehmen, nur den Hinweis aktualisieren
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const key = el.dataset.cg;
  const v = state.view;
  if (!key || v?.kind !== 'ration') return;
  const [id, field] = key.split(':');
  const raw = parseInput(el.value);
  // Zuschlag in % eingegeben, gespeichert als Anteil
  const value = field === 'refusalAllowance' ? raw / 100 : raw;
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
  startPendingSelect(field);
  update(() => openView(el.dataset.new === 'feed' ? { kind: 'feed', draft: { stockTracked: true }, problems: [] } : { kind: 'storage', draft: { kind: 'bunker' }, problems: [] }));
}, true);

// Futter vorlegen: Gruppen an/aus, Gewicht und Verwurf je Charge, Menge bei weiterem Futter
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = state.view;
  if (v?.kind !== 'bales') return;
  if (el.dataset.baleGroup !== undefined) {
    update(() => {
      const set = new Set(v.draft.groupIds);
      if (el.checked) set.add(el.dataset.baleGroup); else set.delete(el.dataset.baleGroup);
      // Beim Auswählen offen bleiben, auch wenn anfangs keine Gruppe gewählt war
      v.draft.open = { ...v.draft.open, groups: true };
      v.draft.groupIds = [...set];
    });
  }
  const w = el.dataset.baleWeight;
  const dsc = el.dataset.baleDiscard;
  const free = el.dataset.freeAmount;
  if (w !== undefined || dsc !== undefined || free !== undefined) {
    const x = parseInput(el.value);
    const m = w !== undefined ? v.draft.weights : dsc !== undefined ? v.draft.discards : (v.draft.amounts ??= {});
    m[/** @type {string} */ (w ?? dsc ?? free)] = Number.isFinite(x) ? x : undefined;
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

// Roboter-Tabelle: Futtermittel einer Kraftfutter-Spalte zuordnen
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (v?.kind === 'robot-import' && el.dataset.robotFeed !== undefined) update(() => { v.feedOfColumn = { ...v.feedOfColumn, [el.dataset.robotFeed ?? '']: el.value }; });
});

// TS-Gehalt im Menü beim Laden: Eingabe merken, ohne neu zu zeichnen (das Feld behält den Fokus)
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const m = state.active?.ui.feedMenu;
  if (m && el.dataset.feedDm !== undefined) m.input = el.value;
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
/** Tierzahl, auf die sich Mengen „Gruppe“ in der Ration gerade beziehen @param {any} draft @returns {number|undefined} */
const entryAnimals = (draft) => /** @type {any} */ (state.view)?.entryAnimals ?? entryAnimalCount(draft, state.master.feedGroup[draft.groupId]?.animalCount);

// Tierzahl zum Umrechnen: Mengen „Gruppe“ gleich beim Tippen anpassen, ohne neu zu zeichnen (Tastatur bleibt offen)
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (el.dataset.entryAnimals === undefined || v?.kind !== 'ration') return;
  const n = parseInput(el.value);
  if (!Number.isInteger(n) || n < 1) return;
  v.entryAnimals = n;
  v.draft = withEntryAnimals(v.draft, n);
  const show = (/** @type {string} */ sel, /** @type {number|undefined} */ x) => { const field = /** @type {HTMLInputElement|null} */ (document.querySelector(sel)); if (field) field.value = amountText(x); };
  v.draft.items.forEach((/** @type {any} */ item, /** @type {number} */ i) => {
    if (item.kind !== 'category') return show(`[data-bind="items.${i}.amount.value"]`, item.amount?.value);
    show(`[data-bind="items.${i}.target.value"]`, item.target.value);
    for (const f of item.feeds) for (const k of ['min', 'max']) if (f[k]) show(`[data-limit="${i}:${f.feedId}:${k}"]`, f[k].value);
  });
  document.querySelectorAll('.item-row > .ref').forEach((x) => x.remove());
  refreshRationPreview(v.draft);
});
// Leeres oder ungültiges Feld beim Verlassen: wieder die geltende Tierzahl zeigen
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (el.dataset.entryAnimals !== undefined && v?.kind === 'ration') el.value = String(entryAnimals(v.draft) ?? '');
});

/** Kennzahlen neben dem Formular: der Entwurf im Vergleich zur gespeicherten Ration, bei einer neuen zur jetzt gültigen der Gruppe @param {any} v */
function rationOverviewHtml(v) {
  const master = masterForRations();
  const prices = derived('planningPrices', stockNow().asOf, () => planningPrices(currentStock(), master.feed));
  const saved = v.id ? state.master.ration[v.id] : rationOfGroup(v.draft.groupId);
  const before = saved && !isBaleRation(saved) ? rationOverview(saved, master.feed, prices) : null;
  return renderRationOverview(rationOverview(v.draft, master.feed, prices), before, master, saved?.name);
}

/** Zielgewichte (Maske) bzw. Menge je Tier (Eingabehilfe) beim Tippen aktualisieren @param {any} draft */
function refreshRationPreview(draft) {
  const targets = document.getElementById('ration-preview');
  if (targets) targets.innerHTML = renderRationPreview(draft, masterForRations());
  const overview = document.getElementById('ration-overview');
  if (overview && state.view?.kind === 'ration') overview.innerHTML = rationOverviewHtml(state.view);
  const animal = document.getElementById('ration-animal');
  if (animal) animal.innerHTML = renderPerAnimal(draft, masterForRations());
}

// „Weitere Angaben“: geöffnet lassen, auch wenn das Formular neu gezeichnet wird (toggle steigt nicht auf, daher Capture)
app.addEventListener('toggle', (ev) => {
  const d = /** @type {HTMLDetailsElement} */ (ev.target);
  if (!d?.dataset?.more) return;
  rememberMore(d.dataset.more, d.open);
  if (d.dataset.more.startsWith('storage:')) {
    try { localStorage.setItem(OPEN_STORAGES_KEY, JSON.stringify(openStorageKeys())); } catch { /* privater Modus: nur für diese Sitzung */ }
  }
}, true);

app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (!v?.draft || !el.dataset.bind) return;
  // Weide: Weidezeit oder Aufwuchs geändert, dann folgt die geschätzte Aufnahme, solange sie nicht von Hand geändert ist
  const row = /^pasture\.(\d+)\.(hoursPerDay|quality)$/.exec(el.dataset.bind)?.[1];
  const pasture = row === undefined ? undefined : v.draft.pasture[Number(row)];
  const suggested = pasture && suggestedPastureIntake(pasture.hoursPerDay, pasture.quality);
  setPath(v.draft, el.dataset.bind, boundValue(el));
  if (pasture && (!Number.isFinite(pasture.dmKgPerAnimal) || pasture.dmKgPerAnimal === suggested)) {
    pasture.dmKgPerAnimal = suggestedPastureIntake(pasture.hoursPerDay, pasture.quality) ?? NaN;
    const field = /** @type {HTMLInputElement|null} */ (document.querySelector(`[data-bind="pasture.${row}.dmKgPerAnimal"]`));
    if (field) field.value = amountText(pasture.dmKgPerAnimal);
  }
  // Preis je t FM oder je t TM: das andere Feld folgt berechnet (nicht im Entwurf); gilt auch bei geändertem TS-Gehalt
  if (v.kind === 'batch-new' && (el.dataset.bind === 'pricePerT' || el.dataset.bind === 'pricePerTDm' || el.dataset.bind === 'dmPercent')) {
    const other = el.dataset.bind === 'pricePerT' ? 'pricePerTDm' : 'pricePerT';
    if (el.dataset.bind !== 'dmPercent' && Number.isFinite(v.draft[el.dataset.bind])) v.draft[other] = undefined;
    el.classList.remove('computed'); // das getippte Feld ist jetzt eine Eingabe, kein berechneter Wert mehr
    syncBatchPriceFields(v.draft);
  }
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
      if (box) box.innerHTML = v.draft.target === 'mix' ? dmResultText(draftDm(v.draft), computedMixDm(v.draft.feedingId), true) : dmResultText(draftDm(v.draft), state.master.feed[v.draft.feedId]?.dmFraction);
    }
    if (v.kind === 'silo-dims') {
      const box = document.getElementById('silo-dims-result');
      const volume = siloDimsVolume(v);
      if (box) box.textContent = volume === null ? '' : `Volumen des ganzen Silostocks ca. ${Math.round(volume).toLocaleString('de-DE')} m³.`;
    }
    if (v.kind === 'silo-check') {
      const box = document.getElementById('silo-result');
      if (box) box.innerHTML = renderSiloResult(siloCheckInfo(v));
    }
    if (v.kind === 'ration') {
      refreshRationPreview(v.draft);
    }
    if (v.kind === 'pasture') {
      const box = document.getElementById('pasture-result');
      if (box) box.innerHTML = renderPastureNote(pasturePreview(v));
    }
  }, 150);
});

app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (!v?.draft) return;
  if (el.dataset.rationSource !== undefined) return void chooseRationSource(el.value);
  if (el.dataset.pastureMode !== undefined) return setPastureMode(el.value);
  if (el.dataset.bind) {
    const before = v.draft[el.dataset.bind];
    setPath(v.draft, el.dataset.bind, boundValue(el));
    // Neue Ration: Gruppe und Start bestimmen Vorlage, vorgeschlagenen Namen und die abgelöste Ration
    if (v.kind === 'ration' && v.flow && ['groupId', 'validFrom'].includes(el.dataset.bind)) {
      const field = el.dataset.bind;
      return update(() => rationBaseChanged(field, before));
    }
    // Neue Charge: beim Wechsel des Futtermittels den Preis der letzten Charge vorschlagen
    if (v.kind === 'level' && el.dataset.bind === 'batchId') {
      const stat = baleStats()[v.draft.batchId];
      if (stat) v.draft.kgPerBale = Math.round(stat.kgPerBale);
    }
    if (v.kind === 'batch-new' && el.dataset.bind === 'feedId' && !Number.isFinite(v.draft.pricePerT)) {
      if (!Number.isFinite(v.draft.pricePerTDm)) {
        const suggested = suggestBatchPrice(state.events, v.draft.feedId);
        Object.assign(v.draft, suggestedPriceFields(suggested));
        v.draft.priceProvisional = suggested !== undefined;
      }
    }
    if (el.dataset.catSelect !== undefined) {
      const item = /** @type {any} */ (v.draft.items[Number(el.dataset.catSelect)]);
      item.feeds = feedsInCategory(item.categoryId, state.master.feed, state.master.feedCategory).map((f) => ({ feedId: f.id }));
    }
    if (el.dataset.rerender !== undefined) return update(() => {});
    if (v.kind === 'manual') return refreshManual(v.draft);
    if (v.kind !== 'ration') return;
    refreshRationPreview(v.draft);
    return;
  }
  if (el.dataset.unit !== undefined) {
    const unit = AMOUNT_UNITS.find((u) => u.key === el.value);
    if (!unit) return;
    // Der Wert wird umgerechnet, die Ration bleibt gleich
    return update(() => { v.draft = changeItemUnit(v.draft, Number(el.dataset.unit), unit, masterForRations().feed, entryAnimals(v.draft)); });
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
    refreshRationPreview(v.draft);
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

// ---------- Speichern, Storno, Sicherung ----------

async function finishFeeding() {
  const a = state.active;
  if (!a) return;
  try {
    const savedAt = now();
    // Uhrzeit der Fütterung = Ende des Beladens, nicht der Zeitpunkt des Speicherns
    const completedAt = loadingEndedAt(a.session) ?? savedAt;
    a.feedingId ??= uuidv7();
    const payload = buildFeedingCompletedPayload({ ration, feedsById: feeds, groupName: a.groupName, setup: a.setup, session: a.session, startedAt: a.startedAt, completedAt,
      ...(a.groups && a.groups.length > 1 ? { groups: a.groups } : {}),
      ...(a.phase !== 'load' && a.unload?.readings.length ? { unloading: a.unload, groups: a.groups } : {}),
      ...(a.carriedOver?.length ? { carriedOver: a.carriedOver } : {}) });
    if (a.trough) payload.trough = a.trough;
    if (a.coTroughs?.length) payload.coTroughs = a.coTroughs;
    const event = makeEvent({ id: a.feedingId, type: EVENT_TYPES.feedingCompleted, deviceId: state.deviceId, occurredAt: completedAt, recordedAt: savedAt, payload });
    // Erst sicher speichern, dann die laufende Beladung beenden. Wird die App dazwischen beendet,
    // bleibt die Beladung offen und das erneute Speichern legt wegen der festen ID kein Duplikat an.
    await store.addEvent(event);
    await reloadEvents();
    update(() => {
      state.active = null; state.message = 'Fütterung gespeichert.'; keepScreenOn(false);
      // Mitgefütterte Gruppen: nächstes Mal gilt der jetzt gefütterte Zuschlag (bzw. die Regelung ohne Verschiebung)
      forgetCoGroupAllowances((a.groups ?? []).slice(1).map((g) => g.groupId));
      // Nächste Beladung: Stunden wieder aus dem Standardabstand der Ration
      if (state.setup.groupId) applyGroupDefaults(state.setup.groupId);
      // Ballen in der Mischung: nachfragen, wie viele ganze Ballen es waren
      const lines = baleBatchesOfFeeding(payload, baleStats(), currentStock(), state.master.feed);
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




document.getElementById('backup-file')?.addEventListener('change', (ev) => {
  const input = /** @type {HTMLInputElement} */ (ev.target);
  if (input.id !== 'backup-file' || !input.files?.[0]) return;
  loadBackup(input.files[0]);
  input.value = '';
});

document.getElementById('robot-file')?.addEventListener('change', (ev) => {
  const input = /** @type {HTMLInputElement} */ (ev.target);
  if (!input.files?.[0]) return;
  loadRobotFile(input.files[0]);
  input.value = '';
});

/** Titel der aktuellen Ansicht für die obere Leiste */
const VIEW_TITLES = { relay: 'Abgleich', 'relay-code': 'Betriebscode', pasture: 'Weide', arrange: 'Kacheln anordnen', 'supplement-reading': 'Verbrauch', milk: 'Milch', 'robot-import': 'Roboter-Tabelle', level: 'Stand', archive: 'Archiv', 'silo-dims': 'Silomaße', entry: 'Eintrag', wipe: 'Alle Daten löschen', bales: 'Futter vorlegen', 'bale-count': 'Ballen', 'wagon-start': 'Rest im Wagen', trough: 'Futterreste', allowance: 'Zuschlag', 'silo-check': 'Restlänge', wagon: 'Rest im Wagen', withdrawal: 'Entnahme', dm: 'TS-Messung', conflicts: 'Konflikte', categories: 'Kategorien', category: 'Kategorie', manual: 'Nachtragen', storages: 'Lagerorte', storage: 'Lagerort', 'batch-new': 'Einlagern', batch: 'Charge', discard: 'Verwurf', feeding: 'Fütterung', feeds: 'Futtermittel', feed: 'Futtermittel', groups: 'Gruppen', group: 'Gruppe', rations: 'Rationen', ration: 'Ration', settings: 'Einstellungen', weather: 'Wetter-Hinweise', setup: 'Neue Beladung', changelog: 'Versionshinweise', thresholds: 'Grenzwerte', 'range-detail': 'Reichweite' };

function messageHtml() {
  if (!state.message) return '';
  const ok = /^(Fütterung gespeichert|Fütterung storniert|Sicherung|Beispieldaten übernommen|Installiert|Du hast die neueste|Verwurf von|Charge als leer|Inventur gespeichert|Preis gespeichert|Einlagerung storniert|Korrektur gespeichert|Fütterung nachgetragen|Stand empfangen|Gerätename|Alle Konflikte erledigt|TS-Messung gespeichert|Ordnerabgleich: |Ballen gezählt|Ordnerabgleich beendet|Abgleich fertig|Automatischer Abgleich beendet|Betriebscode kopiert)|(gespeichert|archiviert|wiederhergestellt|eingelagert)\.$/.test(state.message);
  return `<p class="message ${ok ? 'ok' : ''}">${esc(state.message)}</p>`;
}

/** Restfutter-Regelung: Vorschlag, den Zuschlag der Ration anzupassen (Regeln in allowanceSuggestion im Kern) */
function allowanceSuggestionHtml() {
  const s = state.setup;
  if (!ration?.adjustAllowance || !s.groupId) return '';
  const rc = limits().refusalControl;
  const sug = allowanceSuggestion(state.events, { groupId: s.groupId, target: ration.refusalAllowance, settings: rc });
  if (!sug) return '';
  return `<div class="message small"><span>Der Zuschlag lag ${rc.suggestAfter} Fütterungen in Folge mehr als ${formatPercent(rc.suggestAbove)} ${sug.deviation < 0 ? 'unter' : 'über'} dem Ziel ${formatPercent(ration.refusalAllowance)}.
    Zuschlag der Ration auf ${formatPercent(sug.allowance)} ändern?</span>
    <button class="secondary" data-action="ration-apply-allowance" data-id="${esc(ration.id)}" data-value="${sug.allowance}">Ration anpassen</button></div>`;
}

/** Hinweis, wenn eine Beladung/Entladung schon länger ohne Eingabe offen und noch nicht gespeichert ist */
function openDraftHtml() {
  const a = state.active;
  if (!a) return '';
  const hint = openDraftHint({ session: a.session, unloadReadings: a.unload?.readings ?? [], startedAt: a.startedAt, now: now() });
  if (!hint) return '';
  const fmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
  return `<p class="message">Fütterung von ${esc(fmt.format(new Date(hint.feedingAt)))} Uhr noch nicht gespeichert.</p>`;
}

/** Daten der Restmengen-Prüfung @param {any} v */
function siloCheckInfo(v) {
  const { st, stock, measurements, density, geometry, status } = siloInfo(v.id);
  const check = siloCheckOf(v);
  return { storageName: st.name, lengthM: geometry?.lengthM, check, status, face: status?.face, enteredLengthM: v.draft.remainingLengthM, stockFmKg: stock.storages[st.id]?.remainingFmKg ?? 0,
    canInventory: !!check && check.estimatedFmKg !== null && check.batchIds.length === 1, problems: v.problems, measurements, density, today: todayLocal() };
}

/** Entwurf der Reste in der offenen Ansicht (Trog-Seite oder, je Gruppe, Ballenformular) @param {HTMLElement} el */
function restDraft(el) {
  const v = /** @type {any} */ (state.view);
  if (v?.kind === 'trough') return v.draft;
  if (v?.kind === 'bales' && el.dataset.group) return baleRestDraft(v.draft, el.dataset.group);
  return null;
}

/** Grenzwerte speichern (Stammdaten, Einstellung „thresholds“) */
async function saveThresholds() {
  const v = /** @type {any} */ (state.view);
  if (v?.kind !== 'thresholds') return;
  const t = normalizeThresholds(v.draft);
  v.problems = validateThresholds(t);
  if (v.problems.length) return update(() => window.scrollTo(0, 0));
  const before = masterAtOpen(v, 'setting', 'thresholds');
  await saveMasterData('setting', before, { ...(before ?? {}), id: 'thresholds', ...t });
  await reloadEvents();
  update(() => { state.message = 'Grenzwerte gespeichert.'; goBack(); });
}

/** Fütterungen für Verlauf und Startseite, neueste zuerst */
const effectiveHistory = () => derived('history', '', () => withEffectiveGroups(feedingHistory(state.events), state.events));

function renderView() {
  const v = state.view;
  // Dauer und Anteile je Gruppe, wie sie zählen (Fressstunden, aufgeteilte gemeinsame Vorlagen)
  const history = effectiveHistory();
  if (v?.kind === 'feeding') {
    const entry = history.find((h) => h.event.id === v.id);
    const mixDm = entry && !entry.payload.baleFeeding && !entry.payload.openEnded
      ? { computed: mixDmFraction(entry.payload), measurements: mixDmMeasurements(state.events, limits()).filter((m) => m.feedingId === entry.event.id), limitPp: limits().mixDm.diff }
      : undefined;
    // Laufende Ballen-Vorlage: wie lange hält sie, nach dem Verbrauch der letzten abgeschlossenen
    const holdEstimate = entry && !entry.voided && entry.payload.openEnded && entry.payload.hours === null ? baleHoldEstimate(state.events, entry.event.id, new Date().toISOString()) : null;
    return entry ? renderFeedingDetail(entry, { showOriginal: v.showOriginal, canCorrect: !!state.master.ration[entry.payload.rationId], device: deviceName(state.master, entry.event.deviceId, state.deviceId), mixDm, holdEstimate: holdEstimate ?? undefined,
      cost: entry && !entry.voided ? feedingCost(state.events, entry.event.id, { feeds: state.master.feed, storages: state.master.storage, ...stockNow() }) : null }) : '<p class="muted">Nicht gefunden.</p>';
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
    return renderFeedForm(v.draft, { isNew: !v.id, problems: v.problems, usedIn, stockBlock: renderStockBlock(withStock, state.master, 'Das Futtermittel'), categories: state.master.feedCategory, rangeGroups: [...new Set(Object.values(state.master.feed).map((f) => String(/** @type {any} */ (f).rangeGroup ?? '').trim()).filter(Boolean))].sort(), dmHistory: v.id ? renderDmHistory(dmHistory(state.events, v.id), v.id) : undefined });
  }
  if (v?.kind === 'archive') return renderArchive(state.master);
  if (v?.kind === 'entry') {
    const event = state.events.find((e) => e.id === v.id);
    if (!event) return '<p class="muted">Nicht gefunden.</p>';
    const category = journalEntries(state.events).find((x) => x.event.id === v.id)?.category ?? '';
    const voidedBy = state.events.find((e) => e.type === EVENT_TYPES.entryVoided && e.payload.eventId === v.id);
    return renderEntry(event, { master: state.master, byId: new Map(state.events.map((e) => [e.id, e])), ownDeviceId: state.deviceId, category, canVoid: canVoidEntry(event, state.events), voidedBy });
  }
  if (v?.kind === 'relay') return renderRelaySetup(v, { eventCount: state.events.length });
  if (v?.kind === 'relay-code') return renderFarmCode(farmCode(), v);
  if (v?.kind === 'wipe') return renderWipe(v.draft, { eventCount: state.events.length, backup: backupInfo(), problems: v.problems, folder: !!folder.handle });
  if (v?.kind === 'bales') {
    // Gruppen nach Bedarf zuerst, dann die übrigen
    const bale = new Set(onDemandGroups().map((g) => g.id));
    const groups = [...onDemandGroups(), ...activeEntities(state.master.feedGroup).filter((g) => !bale.has(g.id))]
      .map((g) => ({ id: g.id, name: g.name, animalCount: g.animalCount, onDemand: bale.has(g.id) }));
    const { shown, hidden } = baleBatchesFor(v.draft.groupIds);
    // Schon gezählte Ballen bleiben sichtbar, auch wenn die Gruppenauswahl sie nicht mehr zulässt
    const batches = v.draft.showAll ? [...shown, ...hidden] : [...shown, ...hidden.filter((b) => (v.draft.counts[b.batchId] ?? 0) > 0)];
    const rq = baleRestQuestion(state.events, v.draft.groupIds, baleDraftAt(v.draft));
    for (const g of rq?.groups ?? []) baleRestDraft(v.draft, g.groupId);
    const restHtml = rq ? renderBaleRest(v.draft.rests, { previousAt: rq.previousAt,
      groups: rq.groups.map((g) => ({ ...g, groupName: state.master.feedGroup[g.groupId]?.name ?? g.groupName })),
      targets: activeEntities(state.master.feedGroup).filter((g) => !v.draft.groupIds.includes(g.id)) }) : '';
    return renderBaleFeedingForm(v.draft, { groups, batches, hiddenCount: v.draft.showAll ? 0 : hidden.length - (batches.length - shown.length), free: freeFeedsFor(v.draft.groupIds), problems: v.problems, restHtml, hold: baleLivePlan(v.draft) });
  }
  if (v?.kind === 'bale-count') {
    const stats = baleStats();
    const stock = currentStock();
    const batches = Object.fromEntries(v.draft.lines.map((/** @type {any} */ l) => { const s = stats[l.batchId]; return [l.batchId, { ...s, name: stock.batches[l.batchId] ? batchName(stock.batches[l.batchId], state.master) : '', storageName: '' }]; }));
    return renderBaleCountForm(v.draft, { batches, problems: v.problems });
  }
  if (v?.kind === 'silo-check') {
    return renderSiloCheck(v.draft, siloCheckInfo(v));
  }
  if (v?.kind === 'silo-dims') {
    const st = /** @type {any} */ (state.master.storage[v.id]);
    const info = { storageName: st.name, sections: sectionsForKind(st.kind), problems: v.problems };
    return v.step ? renderSiloWizard(v.draft, { ...info, step: v.step, fromReview: v.fromReview, volumeM3: siloDimsVolume(v) }) : renderSiloDims(v.draft, { ...info, prompt: !!v.prompt, canWizard: !!v.isNew });
  }
  if (v?.kind === 'trough') {
    return renderTroughQuestion(v.draft, { groupName: state.master.feedGroup[v.groupId ?? '']?.name ?? '', previousAt: v.question.previousAt, fedFmKg: v.question.fedFmKg, leftLastTime: v.question.leftLastTime,
      coFed: v.groupId !== state.setup.groupId, temporaryStorages: temporaryStorages(), targets: activeEntities(state.master.feedGroup).filter((g) => g.id !== v.groupId), problems: v.problems });
  }
  if (v?.kind === 'allowance') return allowancePageHtml();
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
    return renderSupplementReadingForm(v.draft, { master: state.master, problems: v.problems, feedIds: supplementFeedIds(), estimateFmKg: supplementEstimate(v.draft), last: v.draft.feedId ? lastSupplementReading(v.draft.feedId) : undefined, today: todayLocal(), fromStock: supplementFromStock(v.draft) });
  }
  if (v?.kind === 'dm' && v.draft.target === 'mix') {
    const computed = computedMixDm(v.draft.feedingId);
    return renderDmForm(v.draft, { master: state.master, problems: v.problems, result: dmResultText(draftDm(v.draft), computed, true), feedOrder: [], mixOptions: mixFeedingOptions(), computed });
  }
  if (v?.kind === 'dm') {
    const current = state.master.feed[v.draft.feedId]?.dmFraction;
    const exposedIn = weatherExposedFeeds(currentStock(), state.master)[v.draft.feedId] ?? [];
    return renderDmForm(v.draft, { master: state.master, problems: v.problems, result: dmResultText(draftDm(v.draft), current), current, feedOrder: feedsInActiveRations(), exposedIn });
  }
  if (v?.kind === 'categories') return renderCategoryList(state.master);
  if (v?.kind === 'category') {
    return renderCategoryForm(v.draft, { isNew: !v.id, problems: v.problems, master: state.master });
  }
  if (v?.kind === 'milk') return renderMilk(v.draft, { groups: activeEntities(state.master.feedGroup).filter((g) => g.lactating), entries: milkEntries(state.events).filter((e) => e.payload.source !== 'robot').slice(0, 10), robotEntries: milkEntries(state.events).filter((e) => e.payload.source === 'robot').sort((a, b) => (a.payload.from < b.payload.from ? 1 : -1)).slice(0, 31), deviation: robotTankerDeviation(state.events, state.master.feedGroup), prices: milkPrices(state.events).slice(0, 12), master: state.master, problems: v.problems });
  if (v?.kind === 'robot-import') {
    const today = todayLocal();
    const station = stationFeedIds();
    const feeds = [...station.map((id) => state.master.feed[id]), ...activeEntities(state.master.feed).filter((f) => !station.includes(f.id))];
    return renderRobotImport(v, planRobotImport(v.table.days, state.events, { today }), planRobotFeed(v.table.days, state.events, { today, feedOfColumn: v.feedOfColumn }), feeds);
  }
  if (v?.kind === 'groups') {
    const names = Object.fromEntries(activeEntities(state.master.feedGroup).map((g) => [g.id, rationOfGroup(g.id)?.name ?? '']));
    return renderGroupList(state.master, names);
  }
  if (v?.kind === 'group') return renderGroupForm(v.draft, { isNew: !v.id, problems: v.problems });
  if (v?.kind === 'rations') {
    const { feed } = masterForRations();
    // Am PC steht je Ration gleich dabei, was sie bringt
    return renderRationList(state.master, todayLocal(), isWide() ? (r) => { const o = isBaleRation(r) ? null : rationOverview(r, feed, {}); return o ? `${formatKg(o.dmKg + o.supplementDmKg)} TM je Tier · ` : ''; } : undefined);
  }
  if (v?.kind === 'ration') {
    const saved = v.id ? state.master.ration[v.id] : undefined;
    const t = saved && !saved.archived ? transitionState(state.master.ration, saved, todayLocal()) : null;
    const status = saved ? { active: 'Gilt heute.', future: 'Gilt ab dem Startdatum.', past: 'Abgelöst durch eine neuere Ration.', archived: 'Archiviert.' }[rationStatus(state.master.ration, saved, todayLocal())] + (t ? ` ${transitionText(t)}.` : '') : undefined;
    if (v.step) {
      return renderRationWizard(v.draft, { step: v.step, fromReview: v.fromReview, sourceId: v.flow?.sourceId ?? '', problems: v.problems, master: masterForRations(),
        batches: exclusionCandidates(v.draft), entryAnimals: v.entryAnimals, replaced: replacedRation(state.master.ration, v.draft), transitionFrom: previousRation(state.master.ration, v.draft)?.name });
    }
    const sourceHtml = v.flow ? `<div class="form">${rationSourceField(v.draft, state.master, v.flow.sourceId)}</div><button class="link" data-action="ration-as-wizard">Schritt für Schritt anlegen</button>` : '';
    return renderRationForm(v.draft, { fullPasture: v.fullPasture, transitionFrom: previousRation(state.master.ration, v.draft)?.name, isNew: !v.id, problems: v.problems, master: masterForRations(), status, batches: exclusionCandidates(v.draft), sourceHtml, entryAnimals: v.entryAnimals, overviewHtml: isWide() ? rationOverviewHtml(v) : undefined });
  }
  if (v?.kind === 'pasture') return renderPastureForm(v.draft, { rationName: state.master.ration[v.id]?.name ?? '', master: state.master, applied: pasturePreview(v), problems: v.problems });
  if (v?.kind === 'storages') return renderStorageList(state.master, currentStock());
  if (v?.kind === 'storage') {
    const hasStock = !!v.id && (currentStock().storages[v.id]?.remainingFmKg ?? 0) > 0.5;
    const stockBlock = hasStock ? renderStockBlock(Object.values(currentStock().batches).filter((b) => b.storageId === v.id && b.remainingFmKg > 0.5), state.master, 'Der Lagerort') : '';
    return renderStorageForm(v.draft, { isNew: !v.id, problems: v.problems, hasStock, stockBlock });
  }
  if (v?.kind === 'batch-new') {
    const sel = takePendingSelect();
    if (sel?.id) v.draft[sel.field] = sel.id;
  }
  if (v?.kind === 'batch-new') {
    const info = { master: state.master, problems: v.problems, suggestedPrice: v.draft.feedId ? suggestBatchPrice(state.events, v.draft.feedId) : undefined };
    return v.step ? renderBatchWizard(v.draft, { ...info, step: v.step, fromReview: v.fromReview, mixesWith: batchMixesWith(v.draft) }) : renderBatchForm(v.draft, info);
  }
  if (v?.kind === 'batch') {
    const b = currentStock().batches[v.id];
    return b ? renderBatchDetail(b, state.master, { ...v, bales: baleStats()[b.id], storages: activeEntities(state.master.storage).filter((st) => st.kind !== 'temporary') }) : '<p class="muted">Die Charge gibt es nicht mehr (storniert).</p>';
  }
  if (v?.kind === 'discard') return renderDiscardForm(v.draft, { stock: currentStock(), master: state.master, problems: v.problems });
  if (v?.kind === 'level') {
    const stock = currentStock();
    const batches = Object.values(baleStats()).filter((b) => b.feedId === v.draft.feedId && b.remainingCount > 0).map((b) => ({ batchId: b.batchId, name: batchName(stock.batches[b.batchId], state.master), remainingCount: b.remainingCount, kgPerBale: b.kgPerBale }));
    return renderLevelForm(v.draft, { master: state.master, problems: v.problems, batches, hasRange: !!rangeForView({ feedId: v.draft.feedId }) });
  }
  if (v?.kind === 'settings') {
    const syncCard = renderSyncCard({ master: state.master, deviceId: state.deviceId, backup: backupInfo(), eventCount: state.events.length, conflicts: masterDataConflicts(state.events).length, storageText, folder: folderInfo(), relayCard: renderRelayCard(relayInfo()) });
    refreshSizes();
    refreshUsageCount();
    const sizeText = sizeInfo
      ? `App-Dateien ${sizeInfo.appBytes === null ? '–' : formatBytes(sizeInfo.appBytes)} · Daten ${formatBytes(sizeInfo.dataBytes)} (${state.events.length} Einträge)${sizeInfo.originBytes ? ` · belegt insgesamt ${formatBytes(sizeInfo.originBytes)} für alle Apps unter dieser Adresse` : ''}`
      : 'Wird berechnet …';
    return renderSettings({ sizeText, backup: backupInfo(), eventCount: state.events.length, update: state.update, updateText: state.updateText, storageText, theme: themePref(), dataMode: DATA_MODE, syncCard, weatherCard: renderWeatherCard(weatherStatus()), loading: !!state.active, usage: { enabled: usageEnabled(), count: usageCountShown } });
  }
  if (v?.kind === 'setup') return renderSetup();
  if (v?.kind === 'thresholds') return renderThresholds(v.draft, v.problems);
  if (v?.kind === 'range-detail') {
    const r = rangeForView(v);
    if (!r) return '<section class="card"><p class="muted">Für dieses Futtermittel gibt es gerade keine Reichweite.</p></section>';
    const simResult = simResultHtml(v, r);
    if (r.members) {
      return renderRangeDetail(r, { name: r.name, usage: null, members: r.members.map((/** @type {any} */ m) => ({ name: allFeeds()[m.feedId]?.name ?? m.feedId, r: m })), sim: v.sim, simResult });
    }
    return renderRangeDetail(r, { name: allFeeds()[v.feedId]?.name ?? v.feedId, usage: /** @type {any} */ (r).usage, plannedText: r.rationNames.join(', '), sim: v.sim, simResult });
  }
  if (v?.kind === 'changelog') return renderChangelog();
  if (v?.kind === 'arrange') return renderArrange(tilesOf(v.area), tileLayouts[v.area] ?? {}, v, activeEntities(state.master.feedGroup));
  if (v?.kind === 'weather') return renderWeatherSettings(v.draft, v.problems);
  if (v?.kind === 'conflicts') return renderConflicts(masterDataConflicts(state.events), state.master, state.deviceId);
  return '';
}

/** Reichweite für die Ansicht „Reichweite“: ein Futtermittel oder eine zusammengefasste Gruppe @param {any} v */
function rangeForView(v) {
  const ranges = feedRanges({ stock: currentStock(), master: state.master, feeds: allFeeds(), today: todayLocal(), asOf: now(), bales: baleStats() });
  const combined = /** @type {any[]} */ (combineRanges(ranges, state.master.feed, now()));
  if (v.group) return combined.find((x) => x.name === v.group);
  // Austauschbare Futtermittel wie in der Übersicht: allein für alle
  return combined.flatMap((x) => x.members ?? [x]).find((x) => x.feedId === v.feedId);
}

/** Ergebnis der Simulation @param {any} v @param {any} r */
function simResultHtml(v, r) {
  const sim = v.sim;
  if (sim.mode === 'change') {
    const kg = sim.kg.trim() ? parseInput(sim.kg) : 0;
    return renderSimResult(sim, simulateRange(r, { percent: sim.percent, kgPerDay: Number.isFinite(kg) ? kg : 0 }, now()), r);
  }
  return renderSimResult(sim, sim.date ? requiredUse(r, sim.date, now()) : null, r, sim.date);
}

const backupInfo = () => backupStatus({ lastBackupAt: state.lastBackupAt, now: now(), eventCount: state.events.length });

/** Startseite: Schnellzugriffe, letzte Fütterungen, Futteraufnahme, Reichweite @param {any[]} history */
function renderHome(history) {
  const groups = startGroups();
  const onDemand = onDemandSummary();
  if (!groups.length && !onDemand) return renderChangelogTile() + renderEmptyStart();
  const rows = groups.map((g) => ({ id: g.id, name: g.name, rationName: rationOfGroup(g.id)?.name, status: groupFeedingStatus(state.events, g.id) }));
  return renderTiles(HOME_TILES, tileLayouts.feed, {
    quick: () => renderQuickStart({ groups: rows, onDemand, nowMs: Date.now() }),
    // Virtueller Trog je Gruppe
    troughs: () => {
      const active = activeEntities(state.master.feedGroup);
      return renderTroughLevels(troughLevels(state.events, new Date().toISOString(), active.map((g) => g.id))
        .map((l) => ({ name: active.find((g) => g.id === l.groupId)?.name ?? l.groupId, text: troughLevelText(l, Date.now(), formatStock), empty: l.empty })));
    },
    news: () => renderChangelogTile(),
    history: () => renderHistory(history, { limit: 3, compact: true, link: true }),
    intake: () => {
      const main = intakeGroup(activeEntities(state.master.feedGroup), groups, Object.fromEntries(rows.map((r) => [r.id, r.status?.at])), tileLayouts.feed?.intakeGroupId);
      const today = todayLocal();
      return main ? renderIntakeSpark(derived('intake', `${today}|${main.id}`, () => feedingReport(state.events, { ...periodPreset('14d', today), groupId: main.id, feeds: state.master.feed, grades: limits().grades }).days), main.name, main.id) : '';
    },
    ranges: () => renderRangeOverview(combineRanges(feedRanges({ stock: currentStock(), master: state.master, feeds: allFeeds(), today: todayLocal(), asOf: now(), bales: baleStats() }), state.master.feed, now()), state.master.feed),
  }, isWide() ? (key) => ['news', 'intake', 'ranges'].includes(key) : undefined) + arrangeButton('feed', HOME_TILES, tileLayouts.feed);
}

/** Kacheln eines Bereichs in der Standard-Reihenfolge @param {'feed'|'stock'} area */
const tilesOf = (area) => (area === 'feed' ? HOME_TILES : stockTiles(activeEntities(state.master.storage)));

/** Anordnung eines Bereichs ändern und auf diesem Gerät merken @param {'feed'|'stock'} area @param {import('./tiles.js').TileLayout} layout */
function setTileLayout(area, layout) {
  tileLayouts = { ...tileLayouts, [area]: layout };
  try { localStorage.setItem(TILES_KEY, JSON.stringify(tileLayouts)); } catch { /* privater Modus: nur für diese Sitzung */ }
}

function renderTab() {
  // Dauer und Anteile je Gruppe, wie sie zählen (Fressstunden, aufgeteilte gemeinsame Vorlagen)
  const history = effectiveHistory();
  const updateBar = state.update?.newer ? renderUpdateBar(state.update, !!state.active) : '';
  if (state.tab === 'history') {
    const tabs = `<div class="tabs" role="tablist">
      <button role="tab" data-action="history-mode" data-value="list" class="${state.historyMode === 'list' ? 'on' : ''}" aria-selected="${state.historyMode === 'list'}">Fütterungen</button>
      <button role="tab" data-action="history-mode" data-value="report" class="${state.historyMode === 'report' ? 'on' : ''}" aria-selected="${state.historyMode === 'report'}">Auswertung</button>
      <button role="tab" data-action="history-mode" data-value="analysis" class="${state.historyMode === 'analysis' ? 'on' : ''}" aria-selected="${state.historyMode === 'analysis'}">Analyse</button>
      <button role="tab" data-action="history-mode" data-value="journal" class="${state.historyMode === 'journal' ? 'on' : ''}" aria-selected="${state.historyMode === 'journal'}">Protokoll</button></div>`;
    if (state.historyMode === 'list') return updateBar + tabs + renderHistory(history, { title: 'Fütterungen' });
    if (state.historyMode === 'journal') return updateBar + tabs + renderJournalTab();
    if (state.historyMode === 'analysis') return updateBar + tabs + renderAnalysisTab();
    const rp = state.report;
    if (!rp.from || !rp.to) Object.assign(rp, periodPreset(/** @type {any} */ (rp.preset ?? '30d'), todayLocal()));
    const { stock, asOf } = stockNow();
    const period = { from: rp.from, to: rp.to, feeds: state.master.feed, storages: state.master.storage, asOf, stock };
    const report = derived('report', `${rp.from}|${rp.to}|${rp.groupId}|${asOf}`, () => feedingReport(state.events, { ...period, groupId: rp.groupId || undefined, grades: limits().grades }));
    const feedNames = Object.fromEntries(Object.values(state.master.feed).map((f) => [f.id, f.name]));
    const today = todayLocal();
    const iofcResult = derived('iofc', `${rp.from}|${rp.to}|${today}|${asOf}`, () => iofc(state.events, { ...period, groups: state.master.feedGroup, today }));
    return updateBar + tabs + renderReport(report, { preset: rp.preset, groups: activeEntities(state.master.feedGroup), selectedDay: rp.selectedDay, feedNames, iofc: iofcResult, iofcGroup: rp.iofcGroup, iofcFeeds: rp.iofcFeeds, wide: isWide(), weatherHtml: weatherReportHtml(rp) });
  }
  if (state.tab === 'stock') {
    const stock = currentStock();
    const ranges = combineRanges(feedRanges({ stock, master: state.master, feeds: allFeeds(), today: todayLocal(), asOf: now(), bales: baleStats() }), state.master.feed, now());
    return updateBar + renderStoredRests(restLots(state.events).filter((l) => l.location === 'storage'), state.master) + renderStockTab(stock, state.master, state.showEmptyBatches, ranges, baleStats(), new Set(supplementFeedIds()),
      Object.fromEntries(activeEntities(state.master.feed).map((f) => [f.id, dmStatus(state.events, f, todayLocal())])),
      siloStatuses(), consumptionItems(), tileLayouts.stock, isWide());
  }
  if (state.tab === 'master') {
    const empty = !activeEntities(state.master.feedGroup).length && !activeEntities(state.master.feed).length;
    return updateBar + (empty ? renderEmptyStart() : '') + renderMasterMenu(state.master);
  }
  return updateBar + homeHints() + renderHome(history);
}

/** Karte „Wetter“ der Auswertung, leer ohne gespeicherte Tageswerte @param {{from:string, to:string}} rp */
function weatherReportHtml(rp) {
  const days = derived('weatherDays', '', () => weatherDays(state.events));
  const summary = weatherSummary(days, rp.from, rp.to);
  if (!summary) return '';
  const today = todayLocal();
  const total = Math.max(0, Math.round((Date.parse(rp.to < today ? rp.to : today) - Date.parse(rp.from)) / 864e5) + (rp.to < today ? 1 : 0));
  const dm = dmWithWeather(state.events, days, { from: rp.from, to: rp.to, storages: state.master.storage, exposedFeedIds: Object.keys(weatherExposedFeeds(currentStock(), state.master)) });
  return renderWeatherReport(summary, dm, { totalDays: total, feedName: (id) => state.master.feed[id]?.name ?? id, storageName: (id) => state.master.storage[id]?.name ?? '' });
}

/** Warnungen und Hinweise oben auf der Startseite, leer = nichts zu tun */
function homeHints() {
  const status = backupInfo();
  const reminder = status.remind
    ? `<div class="message reminder"><span>${status.days === null ? 'Es gibt noch keine Datensicherung.' : `Die letzte Sicherung ist ${status.days} Tage alt.`}</span>
        <button class="secondary" data-action="backup-save">Jetzt sichern</button></div>`
    : '';
  const conflicts = masterDataConflicts(state.events).length;
  const conflictBar = conflicts
    ? `<div class="message reminder"><span>Nach dem Abgleich: ${conflicts} ${conflicts === 1 ? 'Konflikt' : 'Konflikte'} bei Stammdaten.</span><button class="secondary" data-action="open-view" data-view="conflicts">Prüfen</button></div>`
    : '';
  const dmDue = dmReminders({ events: state.events, master: state.master, today: todayLocal(), thresholds: limits() });
  const dmBar = dmDue.length
    ? `<div class="message reminder"><span>TS messen: ${dmDue.map((d) => `${esc(state.master.feed[d.feedId]?.name ?? '')} (${d.reason === 'mix' && d.mix ? `Mischung gemessen ${formatPercent(d.mix.measured)} statt ${formatPercent(d.mix.computed)}` : d.days === null ? 'noch nie' : `vor ${d.days} Tagen`})`).join(', ')}</span>
        <button class="secondary" data-action="new-dm" data-feed="${esc(dmDue[0].feedId)}">Messen</button></div>`
    : '';
  const folderBar = folder.handle && folder.permission && folder.permission !== 'granted'
    ? `<div class="message reminder"><span>Ordnerabgleich mit „${esc(folder.handle.name ?? '')}“ braucht nach dem Neustart einmal die Erlaubnis.</span>
        <button class="primary" data-action="folder-sync">Zugriff erlauben</button></div>`
    : '';
  return folderBar + renderRelayNotice(relayInfo()) + conflictBar
    + renderDuplicateHint(duplicateFeedings(state.events, now()), state.master, state.deviceId) + reminder + dmBar + renderWeatherHints(currentWeatherHints(), state.master) + renderCowHint(cowChange()) + renderEstimateCard(estimatedFeeds()) + renderWagonCard(wagonContents(state.events));
}

/** Aktionen des ＋-Knopfs je Bereich; der letzte Eintrag steht direkt über dem Knopf, also das Häufigste zuletzt @returns {import('./shell.js').FabAction[]} */
function fabActions() {
  const hasStorage = activeEntities(state.master.storage).length > 0;
  const stockActions = hasStorage
    ? [{ icon: '📦', label: 'Charge einlagern', action: 'new-batch' }, { icon: '🗑', label: 'Verwurf erfassen', action: 'new-discard' }]
    : [];
  const manual = activeEntities(state.master.feedGroup).length ? [{ icon: '✍️', label: 'Fütterung nachtragen', action: 'new-manual' }] : [];
  const bales = activeEntities(state.master.feedGroup).length && Object.values(baleStats()).some((s) => s.remainingCount > 0) ? [{ icon: '🟫', label: 'Futter vorlegen', action: 'new-bales' }] : [];
  const supplement = supplementFeedIds().length ? [{ icon: '🤖', label: 'Verbrauch Zufütterung', action: 'new-supplement-reading' }] : [];
  if (state.tab === 'stock') return [{ icon: '🏚', label: 'Lagerort anlegen', action: 'new-storage' }, ...stockActions, ...supplement, ...bales];
  const dm = activeEntities(state.master.feed).length ? [{ icon: '💧', label: 'TS messen', action: 'new-dm' }] : [];
  if (state.tab === 'feed') return [...stockActions, ...manual, ...dm, ...bales];
  if (state.tab === 'history') return [{ icon: '📥', label: 'Sicherung einlesen', action: 'backup-load' }, { icon: '💾', label: 'Sicherung speichern', action: 'backup-save' }, ...manual];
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

// ---------- Erklärungen hinter „?“ ----------

/** Geöffnete Erklärungen je Ansicht und Position (bleiben beim Neuzeichnen offen) */
const helpOpen = new Set();
const helpKey = () => viewKeyOf(state);

/**
 * Wo das „?“ zu einer Erklärung hingehört: an die Beschriftung des Felds bzw. an die Überschrift direkt davor.
 * Ohne passende Stelle null: dann steht das „?“ in einer eigenen kleinen Zeile direkt über dem Text.
 * @param {Element} t
 */
function helpAnchor(t) {
  const field = t.closest('label.input, div.input');
  if (field) return field.querySelector(':scope > .label');
  let p = t.previousElementSibling;
  while (p?.classList.contains('help-text') || p?.classList.contains('help-row')) p = p.previousElementSibling;
  if (!p) return null;
  if (p.matches('h2, h3')) return p;
  if (p.matches('.mini-head')) return p.querySelector('h2, h3');
  if (p.matches('label.input, div.input, .field')) return p.querySelector(':scope > .label');
  if (p.matches('label.check')) return p;
  return null;
}

/** Jede Erklärung (.help-text) bekommt ein eigenes „?“ direkt an ihrer Beschriftung; der Text erscheint gleich darunter */
function addHelpToggles() {
  const view = helpKey();
  app.querySelectorAll('.help-text').forEach((t, i) => {
    const open = helpOpen.has(`${view}#${i}`);
    t.classList.toggle('open', open);
    t.id = `help-${i}`;
    const attrs = `data-action="toggle-help" data-help="${i}" aria-expanded="${open}" aria-controls="help-${i}"`;
    const anchor = helpAnchor(t);
    if (anchor) {
      anchor.insertAdjacentHTML('beforeend', `<button type="button" class="help-toggle${open ? ' on' : ''}" ${attrs} aria-label="Erklärung">?</button>`);
      // Text gleich unter die Beschriftung bzw. Überschrift, nicht erst unter das Eingabefeld
      if (!anchor.matches('label.check')) anchor.after(t);
    }
    else t.insertAdjacentHTML('beforebegin', `<div class="help-row"><button type="button" class="help-toggle labeled${open ? ' on' : ''}" ${attrs}>? Erklärung</button></div>`);
  });
}

// ---------- Ansichten und Zurück ----------
// Unterseiten liegen auf einem Stapel. Jede geöffnete Unterseite bekommt einen Eintrag im Browserverlauf,
// damit die Zurück-Taste von Android sie schließt, statt die App zu verlassen.






/** Eintrag der Seitenleiste am PC: offene Unterseiten schließen (vorher nachfragen, wenn etwas nicht gespeichert ist) und dorthin wechseln @param {import('./wide.js').WideKey} key */
async function wideNav(key) {
  const go = () => update(() => {
    const mode = /** @type {any} */ (['report', 'analysis', 'list', 'journal'].includes(key) ? key : undefined);
    // Rationen gehören zu den Stammdaten und sind dort eine eigene Seite
    switchTab(mode ? 'history' : key === 'rations' ? 'master' : /** @type {any} */ (key));
    if (mode) state.historyMode = mode;
    if (key === 'rations') openView({ kind: 'rations' });
  });
  if (!state.view) return go();
  const unsaved = openViews().some((v) => hasUnsavedInput(v) || (v.kind === 'ration' && rationWizardTouched(v)));
  if (unsaved && !(await confirmDialog('Eingaben verwerfen? Sie sind noch nicht gespeichert.', { ok: 'Verwerfen', cancel: 'Weiter bearbeiten', danger: true }))) return;
  afterPop(go);
  closeViews();
}

/** @param {import('./shell.js').TabKey} tab */
function switchTab(tab) {
  // Die Bereiche außer „Füttern“ liegen einen Schritt im Verlauf über der Startseite: Die Zurück-Geste führt dann
  // zur Startseite statt aus der App. Zwischen den übrigen Bereichen bleibt es bei einem Eintrag.
  if (state.tab === 'feed' && tab !== 'feed' && !state.view) history.pushState({ omrTab: true }, '');
  else if (tab === 'feed' && state.tab !== 'feed' && !state.view && history.state?.omrTab) history.back();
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

/** Zuletzt gezeichnete Ansicht @type {any} */
let drawnView = null;

/**
 * Eingaben in Futtermittel und Gruppe stehen bis zum Speichern nur in den Feldern. Zeichnet die App dieselbe Ansicht neu
 * (z. B. nach einem Abgleich im Hintergrund), bleiben sie samt Cursor stehen. Gibt die Funktion zum Zurückschreiben.
 */
function keepFormInput() {
  const fields = () => [.../** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('#md-form [name]'))];
  if (!state.view || state.view !== drawnView) return () => {};
  const kept = new Map(fields().map((e) => [e.name, { value: e.value, checked: e.checked }]));
  const focused = /** @type {HTMLInputElement|null} */ (document.activeElement?.closest('#md-form [name]') ?? null)?.name;
  return () => {
    for (const e of fields()) {
      const old = kept.get(e.name);
      if (!old) continue;
      e.value = old.value;
      if (e.type === 'checkbox') e.checked = old.checked;
      if (e.name === focused) e.focus({ preventScroll: true });
    }
  };
}

function render() {
  setSeverityGrades(limits().grades);
  if (!state.active) document.body.classList.remove('with-dock');
  const loading = !!state.active;
  // Während der Beladung ist nur der Verwurf als Unterseite möglich; die Beladung bleibt offen
  const sub = !!state.view && (!loading || state.view.kind === 'discard');
  if (sub) document.body.classList.remove('with-dock');
  document.body.classList.toggle('loading', loading);
  document.body.classList.toggle('subpage', sub);
  // Breite Anordnung am PC, nicht beim Beladen
  const wide = isWide() && !loading;
  document.body.classList.toggle('wide', wide);
  document.body.dataset.view = sub ? state.view?.kind ?? '' : '';
  syncContext();

  // Obere Leiste: Zurück auf Unterseiten, Abbrechen während der Beladung, sonst Einstellungen
  const tabInfo = TABS.find((t) => t.key === state.tab);
  titleEl.innerHTML = sub
    ? `<button class="topbar-icon" data-action="back" aria-label="Zurück">‹</button><span>${esc(VIEW_TITLES[/** @type {keyof typeof VIEW_TITLES} */ (state.view?.kind)] ?? '')}</span>`
    : `<span>${loading ? (state.active?.phase === 'unload' || state.active?.phase === 'unloadDone' ? 'Entladen' : 'Beladung') : esc(wide ? wideLabel(wideKey(state)) : tabInfo?.title ?? '')}</span>`;
  if (DATA_MODE === 'demo') titleEl.insertAdjacentHTML('beforeend', '<span class="demo-badge" title="Demo-Daten, getrennt von den echten Daten">DEMO</span>');
 topbarActions.innerHTML = sub ? '' : loading
    ? `${activeEntities(state.master.storage).length ? '<button class="topbar-btn" data-action="new-discard" aria-label="Verwurf erfassen">Verwurf</button>' : ''}<button class="topbar-btn" data-action="cancel">Abbrechen</button>`
    : '<button class="topbar-icon" data-action="open-settings" aria-label="Einstellungen" title="Einstellungen">⚙</button>';

  // Navigationsleiste und ＋-Knopf nur in den Hauptbereichen; die Seitenleiste am PC auch auf Unterseiten
  navEl.hidden = loading || (sub && !wide);
  navEl.innerHTML = navEl.hidden ? '' : wide ? renderWideNav(wideKey(state), { hints: !!homeHints() }) : renderNav(state.tab);
  fabEl.innerHTML = loading || sub ? '' : renderFab(fabActions(), state.fabOpen);

  const restoreInput = keepFormInput();
  app.innerHTML = sub ? messageHtml() + renderView() : loading ? openDraftHtml() + renderLoading() : messageHtml() + renderTab();
  restoreInput();
  drawnView = state.view;
  // Feste Knopfleiste unten (z. B. „Fütterung speichern“): Platz am Seitenende freihalten
  document.body.classList.toggle('with-actionbar', !!app.querySelector('.action-bar'));
  addHelpToggles();
  usageView();
  // Gewählte Gruppe in der waagerecht scrollbaren Gruppenleiste sichtbar machen (z. B. nach dem Sprung von der Startseite)
  const groupBtn = /** @type {HTMLElement|null} */ (document.querySelector('.segmented.groups button.on'));
  const groupBar = groupBtn?.parentElement;
  if (groupBtn && groupBar && groupBar.scrollWidth > groupBar.clientWidth) {
    const want = groupBtn.offsetLeft - groupBar.offsetLeft - (groupBar.clientWidth - groupBtn.clientWidth) / 2;
    if (groupBtn.offsetLeft - groupBar.offsetLeft < groupBar.scrollLeft || groupBtn.offsetLeft - groupBar.offsetLeft + groupBtn.clientWidth > groupBar.scrollLeft + groupBar.clientWidth) groupBar.scrollLeft = want;
  }
  // Aktuellen Schritt in der Chipleiste mittig zeigen, nur waagerecht (die Seite selbst nicht verschieben)
  const chip = /** @type {HTMLElement|null} */ (document.querySelector('.chip.current'));
  const bar = chip?.parentElement;
  if (chip && bar) bar.scrollLeft = chip.offsetLeft - bar.offsetLeft - (bar.clientWidth - chip.clientWidth) / 2;

  // Laufende Zeitschritte jede Sekunde aktualisieren
  const running = state.active && Object.values(state.active.session.steps).some((x) => x.startedAt && !x.stoppedAt);
  if (running && !ticker) ticker = setInterval(() => render(), 1000);
  if (running) checkTimerAlarms(/** @type {Active} */ (state.active));
  if (!running && ticker) { clearInterval(ticker); ticker = undefined; }
}

/** Zeitschritte, die schon Alarm gegeben haben (Fütterung:Schritt) */
const alarmed = new Set();

/** Einmal Alarm geben, sobald ein laufender Zeitschritt sein Ziel erreicht (auch wenn ein anderer Schritt gezeigt wird) @param {Active} a */
function checkTimerAlarms(a) {
  for (const step of a.ration.sequence.steps) {
    if (step.kind !== 'timer') continue;
    const st = a.session.steps[step.id];
    const key = `${a.feedingId}:${step.id}`;
    if (!st?.startedAt || st.stoppedAt || alarmed.has(key)) continue;
    if (timerProgress(st, step.targetSeconds, now()).reached) { alarmed.add(key); ringAlarm(); }
  }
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
    relay.config = null;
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
/** Anzahl Einträge im Nutzungsprotokoll für die Einstellungen (wird nachgeladen) @type {number|null} */
let usageCountShown = null;
async function refreshUsageCount() {
  await flushUsage();
  const n = await usageCount();
  if (n !== usageCountShown) update(() => { usageCountShown = n; });
}

/** Nutzungsprotokoll als Datei speichern (wie eine Sicherung: teilen oder herunterladen) */
async function exportUsage() {
  await flushUsage();
  const createdAt = now();
  const text = JSON.stringify(usageExport(await usageEntries(), { createdAt, appVersion: APP_VERSION }));
  const name = `openmixedration-${DATA_MODE === 'demo' ? 'demo-' : ''}nutzung-${createdAt.slice(0, 10)}.omr-usage.txt`;
  const file = new File([text], name, { type: 'text/plain' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'OpenMixedRation Nutzungsprotokoll' }); return; }
  } catch (err) { if (err instanceof DOMException && err.name === 'AbortError') return; }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  update(() => { state.message = 'Nutzungsprotokoll unter Downloads gespeichert.'; });
}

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

/** Vor dem Verlassen nachfragen? Eingabehilfe für Rationen mit eigener Frage, sonst jedes Formular mit Eingaben @param {any} v @returns {boolean} true = Ansicht bleibt vorerst */
function holdView(v) {
  // Rückfrage steht schon da: „Zurück“ schließt nur sie
  const open = /** @type {HTMLElement|null} */ (document.querySelector('.dialog-scrim [data-dialog="cancel"]'));
  if (open) { open.click(); return true; }
  if (v?.kind === 'ration' && isWizardView(v)) return holdRationWizard(v);
  if (!hasUnsavedInput(v)) return false;
  confirmDialog('Eingaben verwerfen? Sie sind noch nicht gespeichert.', { ok: 'Verwerfen', cancel: 'Weiter bearbeiten', danger: true }).then((ok) => {
    if (ok && state.view === v) goBack();
  });
  return true;
}
setHooks({ render, persist, afterReload: () => { scheduleFolderSync(); scheduleRelaySync(); }, holdView });

async function init() {
  applyTheme();
  // Nutzungsprotokoll: zeichnet erst auf, wenn es in den Einstellungen eingeschaltet ist; nur lokal
  initUsageLog({ dbName: `${DB_NAME}-usage`, enabledKey: localKey('usage-log'), viewKey: () => helpKey() });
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
  for (const key of readLocal(OPEN_STORAGES_KEY) ?? []) rememberMore(key, true);
  tileLayouts = readLocal(TILES_KEY) ?? {};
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
  // Am PC mit der Auswertung beginnen, sobald es etwas auszuwerten gibt
  if (isWide() && !state.active && state.events.some((e) => e.type === EVENT_TYPES.feedingCompleted)) { state.tab = 'history'; state.historyMode = 'report'; }
  onWideChange(() => render());
  render();
  await processShareInbox().catch((err) => update(() => { state.message = `Geteilte Datei konnte nicht gelesen werden: ${err}`; }));
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  navigator.storage?.persisted?.().then((p) => {
    storageText = p ? 'Der Browser hält die Daten dauerhaft vor.' : 'Der Browser hat dauerhaften Speicher noch nicht bestätigt. Installieren hilft, und regelmäßig sichern.';
  }).catch(() => {});
  initInstall(() => render());
  initFolderSync();
  initRelaySync();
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
