// Einstieg der Oberfläche: Aktionsverteiler, Eingaben in Formularen, Ansichten und Zeichnen. Rechnet nichts selbst, sondern ruft den Rechenkern auf.
// Der Zustand einer laufenden Beladung liegt in localStorage und IndexedDB und übersteht Neuladen und Neustart.
// Vor der Beladung: feeding-start.js, Beladen und Entladen: loading-screen.js (Anzeige) und loading-actions.js (Aktionen).

import {
  openDraftHint,
  stepBaleCount,
  feedingHistory,
  EVENT_TYPES,
  backupStatus,
  activeEntities,
  rationsUsingFeed,
  farmSetupOf,
  syncSequence,
  splitStep,
  moveStep,
  removeStep,
  rationStatus,
  suggestBatchPrice,
  categorySuggestions,
  feedsInCategory,
  chooseBatch,
  feedingReport,
  loadingStats,
  scoopStats,
  periodPreset,
  groupFeedingStatus,
  troughLevels,
  combineRanges,
  simulateRange,
  mixDmFraction,
  mixDmMeasurements,
  requiredUse,
  normalizeThresholds,
  validateThresholds,
  isBaleRation,
  baleRestQuestion,
  negligibleRest,
  troughNoneEntry,
  validateEmptyAt,
  masterDataConflicts,
  feedRanges,
  troughEntry,
  validateTroughEntry,
  weatherExposedFeeds,
  dmStatus,
  dmHistory,
  dmReminders,
  journalEntries,
  rationCoGroups,
  withEffectiveGroups,
  baleHoldEstimate,
  feedingCost,
  canVoidEntry,
  wagonContents,
  restLots,
  restFeedId,
  carriedOverEntry,
  completeBaleFields,
  rationSupplements,
  sectionsForKind,
} from '../core/index.js';
import { renderSupplementReadingForm } from './supplement-view.js';
import { toggleBarLabel } from './bar.js';
import { renderBaleFeedingForm, renderBaleCountForm } from './bale-view.js';

import { renderWagonCard, renderWagonStartQuestion, renderWagonForm, renderStoredRests } from './wagon-view.js';
import { renderEntry } from './journal-view.js';

import { renderTroughQuestion, renderBaleRest } from './trough-view.js';
import { renderSiloCheck, renderSiloResult, renderSiloDims } from './silo-view.js';
import { renderRangeDetail, renderSimResult } from './range-view.js';
import { clockHintHtml, dismissClockHint, openClockChange, saveClockChange, setClockChange, stepClockDays } from './clock-actions.js';
import { renderClockCard, renderClockSettings } from './clock-view.js';
import { pickComponent, readLabelText, refreshComposition, setComponent, analysisFormInfo, currentNutrientsOf, entryListHtml, feedNutrientsInfo, feedOf, pastureOn, voidPastureEntry, feedsWithNutrients, feedTable, loadFeedTable, nutrientsOf, openAnalysis, openFeedNutrients, openNewAnalysis, removeFeedNutrients, saveAnalysis, saveFeedNutrients, setAnalysisSource, voidAnalysis } from './nutrient-actions.js';
import { renderAnalysisForm, renderEntryPicker, renderEntryPreview, renderFeedNutrients, renderPastureNutrients, renderNutrientRow, renderNutrients, renderTableHelp } from './nutrient-view.js';
import { openFoodLimits, resetFoodLimits, saveFoodLimits } from './food-limits-actions.js';
import { renderFoodLimitsCard, renderFoodLimits } from './food-limits-view.js';
import { SETTINGS_SEARCH } from './settings-search.js';
import { renderSettings, renderSettingsList, settingsTitle } from './settings-view.js';
import { renderThresholds, sliderText, RAW_UNITS, THRESHOLD_PARTS } from './thresholds-view.js';
import { openNutrientGuide, resetNutrientGuide, saveNutrientGuide, nutrientGuide } from './nutrient-guide-actions.js';
import { renderGuideCard, renderNutrientGuide } from './nutrient-guide-view.js';
import { renderDmForm, dmResultText, renderDmHistory } from './dm-view.js';
import { renderManualForm } from './manual-view.js';
import { renderSyncCard, renderConflicts, renderDuplicateHint, deviceName } from './sync-view.js';
import { appointmentState, lastRefills, clockChangeOf, nextClockChange, dmWithWeather, weatherDays, weatherSummary, duplicateFeedings, rationOverview, changeItemUnit, entryAnimalCount, withEntryAnimals, replacedRation, suggestedPastureIntake, previousRation, transitionState, milkEntries, milkPrices, iofc, planRobotFeed, planRobotImport, robotTankerDeviation } from '../core/index.js';
import { renderCowHint, renderMilk, renderRobotImport } from './milk-view.js';
import { confirmCows, cowChange, downloadRobotTemplate, loadRobotFile, openMilk, saveMilk, saveMilkPrice, saveRobotImport, voidMilk } from './milk-actions.js';
import { renderLevelForm, renderWithdrawalQuestion, batchName, renderStockBlock, renderStockTab, renderBatchForm, renderBatchDetail, renderDiscardForm, renderStorageList, renderStorageForm } from './stock-view.js';
import { renderPastureForm, renderPastureNote } from './pasture-view.js';
import { transitionText } from './transition-view.js';
import { renderRationOverview } from './ration-overview.js';
import { renderFeedLimits } from './limits-view.js';
import { rationFigures, rationNutritionHtml, rationParts } from './ration-assess.js';
import { renderPlan } from './plan-view.js';
import { openStockGoals, rangesWithGoals, saveStockGoals, stockGoalsInfo } from './stock-goals-actions.js';
import { renderStockGoals } from './stock-goals-view.js';
import { forgetAppointment, saveAppointment } from './calendar-actions.js';
import { renderAppointmentHints } from './calendar-view.js';
import { applyOpenMix, confirmPrices, copyCurrentMix, mixFormInfo, mixResultInfo, openMix, removeMixRow, runMix, setMixGoal, setMixIntake, shareMix, toggleReplaced } from './mix-actions.js';
import { applyNew, checkOptions, newFeedsInfo, openFeedCheck, openNewFeed, openNewFeeds, refreshNewFeed, setFeedCheck, setNewFeeds } from './newfeed-actions.js';
import { renderCheckList, renderFeedCheck, renderNewFeed, renderNewFeeds } from './newfeed-view.js';
import { renderMixForm, renderMixResult } from './mix-view.js';
import { applyOpenPlan, openPlan, planInfo, setPlan } from './plan-actions.js';
import { addLimitFeed, limitsInfo, openFeedLimits, saveFeedLimits, setLimitUnit } from './limits-actions.js';
import { PASTURE_ID, milkContentEntries, milkFromIntake, planMilkContents } from '../core/index.js';
import { renderIntakeMilk } from './intake-milk-view.js';
import { renderRationList, renderRationForm, renderRationPreview, amountText, AMOUNT_UNITS, rationTopbarActions } from './ration-view.js';
import { rationRowTexts, renderRationFigures, renderRationTabs, setupDifference } from './ration-tabs.js';
import { renderHistory, renderFeedingDetail } from './home.js';
import { renderQuickStart, renderRangeOverview, renderIntakeSpark, renderTroughLevels } from './home-view.js';
import { troughLevelText } from './hold-text.js';
import { renderTranslation, renderTranslationEdit, renderTranslationList, renderTranslationTile } from './translation-view.js';
import { hideTranslationTile, openTranslationEdit, saveTranslationEdit, shareTranslation, toggleTranslationOk, translationCheck, translationHidden } from './translation-actions.js';
import { renderChangelogTile, renderChangelog, markChangelogSeen } from './changelog-view.js';
import { TABS, renderNav, renderFab, renderWipe, renderUpdateBar, initInstall, promptInstall, checkForUpdate, applyUpdate } from './shell.js';
import { rememberMore, openStorageKeys } from './form.js';
import { HOME_TILES, arrangeButton, intakeGroup, moveTile, renderArrange, renderTiles, stockTiles, toggleTile } from './tiles.js';
import { initUsageLog, usageView, usageEnabled, setUsageEnabled, usageCount, usageEntries, clearUsage, usageExport, flushUsage, viewKeyOf } from './usage-log.js';
import { isWide, onWideChange, renderWideNav, wideKey, wideLabel } from './wide.js';
import { APP_VERSION } from './version.js';
import { renderArchive, renderCategoryList, renderCategoryForm, renderMasterMenu, renderFeedList, renderFeedForm, renderGroupList, renderGroupForm } from './masterdata-view.js';
import { renderFarmSetup, renderSetupStart } from './farm-setup-view.js';
import { initStepDrag } from './step-drag.js';
import {
  addSetupRow, changeSetupStore, editSetupStep, hideStockReminder, leaveSetup, nextSetupStep, pickSetupEntry, pickTemplate, refreshSetupFeeds, removeSetupRow, setSetupEntry, setSetupStore, setTechnique, setupInfo, skipSetupStock, startFarmSetup, toggleSetupGroup,
} from './farm-setup-actions.js';
import { buildDemoEvents } from './demo-data.js';
import { currentWeatherHints, weatherStatus, weatherSettings, saveWeatherSettings, locateForWeather, testWeather } from './weather-actions.js';
import { syncUseNotice } from './use-notice.js';
import { renderWeatherReport, renderWeatherCard, renderWeatherSettings, renderWeatherHints } from './weather-view.js';
import { currentLanguage, currentTexts, dateLocale, loadLanguage, setLanguage, isTextOf, tr, trMessage } from './i18n.js';
import { DATA_MODE, DB_NAME, localKey, themePref, setThemePref, applyTheme, setDataMode, simpleViewPref, setSimpleViewPref, iofcEcmPref, setIofcEcm } from './settings.js';
import { confirmDialog } from './dialog.js';
import { formatKg, formatPercent, parseInput, formatStock, setSeverityGrades } from './format.js';
import { renderReport } from './report-view.js';
import { allowancePageHtml, askNextTrough, coGroupValues, discardAllAndStart, moveUnloadGroup, renderSetup, startAfterTrough, startGroups, startNewLoading, syncContext, syncMainAllowance } from './feeding-start.js';
import { renderLoading } from './loading-screen.js';
import { checkTimerAlarms, currentLoadingBatch, handleLoading } from './loading-actions.js';
import { uuidv7 } from './ids.js';
import * as store from './store.js';
import { renderEstimateCard } from './feed-menu-view.js';
import { saveMasterData, saveFeed, saveGroup, setArchived, voidEntry, archive, startPendingSelect, takePendingSelect } from './masterdata-actions.js';
import {
  state,
  ration,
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
  rationOfGroup,
  BACKUP_KEY, masterAtOpen,
  limits,
  setupState,
  isPressed,
  renderQuietly,
} from './runtime.js';
import { journalListHtml, renderJournalTab } from './journal-actions.js';
import { renderAnalysisTab, downloadAnalysisCsv, openAnalysisView, saveAnalysisView, removeAnalysisView } from './analysis-actions.js';
import { temporaryStorages, saveWagonAction, createTemporaryStorage } from './wagon-actions.js';
import { baleStats, onDemandRows, onDemandGroups, baleBatchesFor, freeFeedsFor, newBaleDraft, baleViewForBatch, baleDraftAt, baleRestDraft, emptyAtOf, baleLivePlan, saveBaleFeeding, saveBaleCount } from './bale-actions.js';
import { voidFeeding } from './feeding-actions.js';
import { saveDeviceName, resolveConflict, keepBothFeedings, saveBackup, loadBackup } from './sync-actions.js';
import { assignReport, loadReportFile, processShareInbox, reportFeeds, useShared } from './shared-actions.js';
import { renderReportFeed, renderShared } from './shared-view.js';
import { relay, scheduleRelaySync, runRelay, searchRelay, scanRelayCode, showJoinQr, openRelaySetup, connectRelay, disconnectRelay, renewFarmCode, deleteRelayData, copyFarmCode, farmCode, initRelaySync, relayInfo } from './relay-actions.js';
import { renderFarmCode, renderRelayCard, renderRelayNotice, renderRelaySetup } from './relay-view.js';
import { folder, scheduleFolderSync, runFolderSync, chooseSyncFolder, disconnectSyncFolder, initFolderSync, folderInfo } from './folder-actions.js';
import { shareRationPdf } from './ration-pdf-actions.js';
import { stationInItems, newRationDraft, copyRationDraft, editDraft, endTransition, openFullPasture, openPasture, savePasture, stopPasture, setPastureMode, suggestPastureFactors, pasturePreview, saveRation, archiveRation, exclusionCandidates, chooseRationSource, rationBaseChanged, nextRationStep, openRationStep, rationAsForm, rationAsWizard, holdRationWizard, rationWizardTouched } from './ration-actions.js';
import { renderRationWizard, renderPerAnimal, renderUpcoming, rationSourceField } from './ration-wizard.js';
import { applyGroupDefaults, rememberGroupSetup, coGroupAllowanceFor, setScaleMode } from './start-setup.js';
import { applyCategorySuggestions, archiveCategory, saveCategory } from './category-actions.js';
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

const app = /** @type {HTMLElement} */ (document.getElementById('app'));

/** @param {unknown} text */
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

// Ordnerabgleich: folder-actions.js, Abgleich über einen Server: relay-actions.js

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
    state.message = tr('Speichern fehlgeschlagen: {value}', { value: err });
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
    case 'setup-start': return startFarmSetup();
    case 'setup-pick': return pickTemplate(el.dataset.list, el.dataset.key);
    case 'setup-add': return addSetupRow(el.dataset.list);
    case 'setup-remove': return removeSetupRow(el.dataset.list, Number(el.dataset.index));
    case 'setup-set': return setTechnique(el.dataset.field, el.dataset.value);
    case 'setup-next': return nextSetupStep();
    case 'setup-withdrawal': return changeSetupStore(el.dataset.store, { withdrawal: el.dataset.value });
    case 'setup-first': return changeSetupStore(el.dataset.store, { firstFeedId: el.dataset.value });
    case 'setup-stock-skip': return skipSetupStock();
    case 'setup-stock-later': return hideStockReminder();
    case 'setup-edit': return editSetupStep(el.dataset.step);
    case 'setup-nutrient-pick': return pickSetupEntry(el.dataset.id ?? '');
    case 'setup-nutrient-none': return setSetupEntry(null);
    case 'setup-home': return leaveSetup(false);
    case 'setup-feed': return leaveSetup(true);
    case 'fab-toggle': return update(() => { state.fabOpen = !state.fabOpen; });
    case 'usage-toggle': return update(() => { setUsageEnabled(el.dataset.value === '1'); state.message = el.dataset.value === '1' ? tr('Nutzungsprotokoll eingeschaltet. Es bleibt auf diesem Gerät.') : tr('Nutzungsprotokoll ausgeschaltet.'); });
    case 'usage-export': return exportUsage();
    case 'usage-clear': return confirmDialog(tr('Nutzungsprotokoll löschen? Die Fütterungsdaten bleiben unverändert.'), { ok: tr('Protokoll löschen'), danger: true })
      .then(async (ok) => { if (!ok) return; await clearUsage(); usageCountShown = 0; update(() => { state.message = tr('Nutzungsprotokoll gelöscht.'); }); });
    case 'toggle-help': return update(() => { const k = `${helpKey()}#${el.dataset.help}`; if (helpOpen.has(k)) helpOpen.delete(k); else helpOpen.add(k); });
    case 'fab-close': return update(() => { state.fabOpen = false; });
    case 'open-settings': return update(() => openView({ kind: 'settings', ...(el.dataset.section ? { section: el.dataset.section } : {}) }));
    case 'settings-section': return el.dataset.value === 'feeding' ? openThresholds('feeding') : update(() => openView({ kind: 'settings', section: el.dataset.value }));
    case 'clock-hint-seen': return dismissClockHint(el.dataset.value);
    case 'clock-open': return openClockChange();
    case 'clock-set': return setClockChange(el.dataset.field, el.dataset.value);
    case 'clock-days': return stepClockDays(Number(el.dataset.value));
    case 'clock-save': return saveClockChange();
    case 'settings-hit': return openSettingsHit(el.dataset.id);
    case 'thresholds-open': return openThresholds(el.dataset.value === 'farm' ? 'farm' : 'feeding');
    case 'threshold-scale': return update(() => { if (state.view?.kind === 'thresholds') state.view.draft.scaleMode = el.dataset.value; });
    case 'threshold-step': return update(() => { if (state.view?.kind === 'thresholds') state.view.draft.scaleStepKg = Number(el.dataset.value); });
    case 'threshold-defaults': return confirmDialog(tr('Die Werte dieser Seite auf die Vorgaben zurücksetzen? Gilt erst nach „Speichern“.'), { ok: tr('Zurücksetzen') })
      .then((ok) => { if (ok) update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'thresholds') Object.assign(v.draft, thresholdDefaults(v.part)); }); });
    case 'threshold-save': return saveThresholds();
    case 'nutrient-guide-open': return openNutrientGuide();
    case 'nutrient-guide-reset': return resetNutrientGuide(el.dataset.id);
    case 'nutrient-guide-defaults': return resetNutrientGuide();
    case 'nutrient-guide-save': return saveNutrientGuide();
    case 'food-limits-open': return openFoodLimits();
    case 'food-limit-reset': return resetFoodLimits(el.dataset.id);
    case 'food-limits-defaults': return resetFoodLimits();
    case 'food-limits-save': return saveFoodLimits();
    case 'transition-end': return endTransition();
    case 'range-detail': return update(() => openView({ kind: 'range-detail', feedId: el.dataset.feed, group: el.dataset.group, sim: { mode: 'change', percent: 0, kg: '', date: '' } }));
    case 'sim-mode': return update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'range-detail') v.sim.mode = el.dataset.value; });
    case 'translation-hide': return hideTranslationTile();
    case 'translation-ok': return toggleTranslationOk(el.dataset.text ?? '');
    case 'translation-edit': return openTranslationEdit(el.dataset.text ?? '');
    case 'translation-save': return saveTranslationEdit();
    case 'translation-share': return shareTranslation();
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
      if (state.active) return update(() => { state.message = tr('Das Update geht erst, wenn keine Fütterung läuft.'); });
      return applyUpdate(state.update?.assets ?? []).catch((err) => {
        document.getElementById('update-overlay')?.remove();
        update(() => { state.message = tr('Update fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err }); });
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
      const draft = newDmDraft(el.dataset.feed, el.dataset.storage, el.dataset.feeding, el.dataset.reason);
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
    case 'new-category': return update(() => openView({ kind: 'category', draft: { parentId: el.dataset.parent || undefined }, problems: [] }));
    case 'edit-category': return update(() => { const c = state.master.feedCategory[el.dataset.id ?? '']; openView({ kind: 'category', id: c.id, draft: { ...c }, problems: [] }); });
    case 'save-category': return saveCategory();
    case 'assign-categories': return applyCategorySuggestions();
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
    case 'start-bales': return update(() => openView({ kind: 'bales', draft: newBaleDraft(el.dataset.groups?.split(',')), problems: [] }));
    case 'bale-inc': case 'bale-dec': return update(() => {
      const v = state.view;
      const id = el.dataset.batch ?? '';
      const d = action === 'bale-inc' ? 1 : -1;
      if (v?.kind === 'bales') v.draft.counts[id] = stepBaleCount(v.draft.counts[id] ?? 0, d, baleStats()[id]?.remainingCount);
      if (v?.kind === 'bale-count') { const l = v.draft.lines.find((/** @type {any} */ x) => x.batchId === id); if (l) { const k = el.dataset.kind === 'disc' ? 'disc' : 'fed'; l[k] = Math.max(0, l[k] + d); } }
    });
    case 'bale-open': return update(() => { if (state.view?.kind === 'bales') state.view.draft.open = { ...state.view.draft.open, [el.dataset.value ?? '']: true }; });
    case 'bale-save': return saveBaleFeeding();
    case 'bale-count-save': return saveBaleCount();
    case 'new-manual': return update(() => openView({ kind: 'manual', draft: newManualDraft(), problems: [] }));
    case 'correct-feeding': return update(() => { const d = correctionDraft(el.dataset.id ?? ''); if (d) openView({ kind: 'manual', draft: d, problems: [] }); });
    case 'save-manual': return saveManual();
    case 'toggle-original': return update(() => { const v = state.view; if (v?.kind === 'feeding') v.showOriginal = !v.showOriginal; });
    case 'language': setLanguage(el.dataset.value ?? 'de').then(render); return;
    case 'theme': return update(() => setThemePref(/** @type {any} */ (el.dataset.value)));
    case 'data-mode': {
      const mode = /** @type {'real'|'demo'} */ (el.dataset.value);
      if (mode === DATA_MODE) return;
      if (state.active) return update(() => { state.message = tr('Bitte zuerst die laufende Beladung beenden oder abbrechen.'); });
      setDataMode(mode);
      location.replace(location.pathname);
      return;
    }
    case 'wipe-open': return update(() => openView({ kind: 'wipe', draft: { confirm: '' }, problems: [] }));
    case 'wipe-confirm': return wipeAllData();
    case 'demo-reset':
      return confirmDialog(tr('Demo-Daten zurücksetzen? Alle Änderungen im Demo-Modus gehen verloren. Echte Daten bleiben unberührt.'), { ok: tr('Zurücksetzen'), danger: true })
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
    case 'report-iofc-ecm': return update(() => setIofcEcm(el.dataset.value === '1'));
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
    case 'batch-empty': return confirmDialog(tr('Charge als leer melden? Der Bestand wird auf 0 gesetzt, die Differenz als Inventurdifferenz geführt.'), { ok: tr('Als leer melden'), danger: true })
      .then((ok) => (ok ? recordInventory(0) : undefined));
    case 'open-milk': return openMilk();
    case 'milk-mode': return update(() => { const v = state.view; if (v?.kind === 'milk') v.draft.mode = el.dataset.value; });
    case 'milk-source': return update(() => { const v = state.view; if (v?.kind === 'milk') v.draft.source = el.dataset.value; });
    case 'save-milk': return saveMilk();
    case 'save-milk-price': return saveMilkPrice();
    case 'confirm-cows': return confirmCows();
    case 'robot-load': return document.getElementById('robot-file')?.click();
    case 'robot-template': return downloadRobotTemplate();
    case 'robot-replace-manual': return update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'robot-import') v.replaceManual = !v.replaceManual; });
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
    case 'report-load': return document.getElementById('report-file')?.click();
    case 'report-feed': return assignReport(el.dataset.id ?? '');
    case 'shared-use': return useShared(Number(el.dataset.index), /** @type {any} */ (el.dataset.kind));
    case 'feed-table-load': return document.getElementById('feed-table-file')?.click();
    case 'nutrient-feed': return openFeedNutrients(el.dataset.id ?? '', el.dataset.batch);
    case 'nutrient-own': return openNewAnalysis();
    case 'nutrient-own-edit': return openAnalysis(el.dataset.id ?? '');
    case 'pasture-entry-void': return voidPastureEntry(el.dataset.id ?? '');
    case 'nutrient-own-save': return saveAnalysis();
    case 'nutrient-own-void': return voidAnalysis();
    case 'nutrient-source': return setAnalysisSource(el.dataset.value);
    case 'nutrient-pick': return update(() => openView({ kind: 'nutrient-pick', id: el.dataset.id ?? '', q: '' }));
    case 'label-read': return readLabelText();
    case 'component-add': return pickComponent();
    case 'component-pick': return pickComponent(Number(el.dataset.index));
    case 'component-none': return setComponent(undefined);
    case 'nutrient-entry': if (state.view?.kind === 'nutrient-pick' && state.view.setup) return setSetupEntry(el.dataset.id ?? null);
      if (state.view?.kind === 'nutrient-pick' && state.view.component) return setComponent(el.dataset.id);
      return update(() => { const v = state.view; if (v?.kind === 'nutrient-pick') openView({ kind: 'nutrient-entry', id: v.id, entryId: el.dataset.id ?? '', ...(v.id === PASTURE_ID ? { draft: { date: todayLocal() } } : {}) }); });
    case 'nutrient-save': return saveFeedNutrients();
    case 'nutrient-remove': return removeFeedNutrients();
    case 'new-group': return update(() => openView({ kind: 'group', draft: {}, problems: [] }));
    case 'edit-group': return update(() => { const g = state.master.feedGroup[el.dataset.id ?? '']; openView({ kind: 'group', id: g.id, draft: { ...g }, problems: [] }); });
    case 'save-group': return saveGroup();
    case 'feed-limits': return openFeedLimits(el.dataset.id ?? '', rationParts(state.view?.kind === 'ration' ? /** @type {any} */ (state.view).draft : rationOfGroup(el.dataset.id ?? ''))?.parts ?? []);
    case 'appointment-save': return saveAppointment(rangeForView(/** @type {any} */ (state.view)));
    case 'appointment-forget': return forgetAppointment(rangeForView(/** @type {any} */ (state.view)));
    case 'stock-goals': return openStockGoals();
    case 'stock-goals-save': return saveStockGoals();
    case 'new-feeds': return openNewFeeds();
    case 'new-feeds-replace': return setNewFeeds({ replaces: el.dataset.id });
    case 'new-feeds-amount': return setNewFeeds(el.dataset.kind === 'percent' ? { percent: Number(el.dataset.value) } : { dmKg: Number(el.dataset.value) });
    case 'new-feeds-sort': return setNewFeeds({ sort: el.dataset.value });
    case 'new-feeds-mode': return setNewFeeds({ mode: el.dataset.value });
    case 'feed-check': return openFeedCheck(el.dataset.id ?? '');
    case 'feed-check-step': return setFeedCheck({ step: Number(el.dataset.value) });
    case 'feed-check-row': return setFeedCheck({ row: Number(el.dataset.value) });
    case 'table-feed': return openNewFeed(el.dataset.id ?? '');
    case 'new-feed-apply': return applyNew();
    case 'mix-open': return openMix();
    case 'mix-replace': return toggleReplaced(el.dataset.id ?? '');
    case 'mix-remove': return removeMixRow(Number(el.dataset.index));
    case 'mix-copy': return copyCurrentMix();
    case 'mix-prices-ok': return confirmPrices();
    case 'mix-run': return runMix();
    case 'mix-goal': return setMixGoal(el.dataset.value);
    case 'mix-share': return shareMix();
    case 'mix-apply': return applyOpenMix();
    case 'plan-open': return openPlan(el.dataset.value ?? '');
    case 'plan-goal': return setPlan({ goal: el.dataset.value });
    case 'plan-apply': return applyOpenPlan();
    case 'feed-limits-save': return saveFeedLimits();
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
    case 'ration-tab': return update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'ration') { v.tab = el.dataset.value; v.openRow = ''; window.scrollTo(0, 0); } });
    case 'ration-row': return update(() => { const v = /** @type {any} */ (state.view); if (v?.kind === 'ration') v.openRow = el.dataset.key; });
    case 'save-ration': return saveRation();
    case 'ration-next': return nextRationStep();
    case 'ration-to-review': return nextRationStep('review');
    case 'ration-edit-step': return openRationStep(/** @type {any} */ (el.dataset.step), true);
    case 'ration-as-form': return rationAsForm();
    case 'ration-as-wizard': return rationAsWizard();
    // Ballen frei: vorbelegte, noch leere Zufütterung (Station) entfällt, sie wäre dort nicht zu sehen
    case 'ration-mode': return editDraft((d) => ({ ...d, ...(el.dataset.value === 'bales' ? { supplements: rationSupplements(d).filter((s) => s.amount?.value > 0) } : {}), mode: el.dataset.value === 'bales' ? 'bales' : undefined, baleFeeds: /** @type {any} */ (d).baleFeeds ?? [] }));
    case 'ration-add-bale-feed': return editDraft((d) => ({ ...d, baleFeeds: [.../** @type {any} */ (d).baleFeeds ?? [], {}] }));
    case 'ration-remove-bale-feed': return editDraft((d) => ({ ...d, baleFeeds: /** @type {any} */ (d).baleFeeds.filter((/** @type {any} */ _, /** @type {number} */ i) => i !== Number(el.dataset.index)) }));
    case 'ration-pdf': return shareRationPdf();
    case 'copy-ration': return update(() => copyRationDraft());
    case 'archive-ration': return archiveRation(Number(el.dataset.value) === 1);
    case 'ration-add-item': return editDraft((d) => {
      const prev = /** @type {any} */ (d.items.filter((i) => i.kind === 'feed').at(-1))?.amount;
      const amount = prev ? { basis: prev.basis, per: prev.per } : { basis: 'fm', per: 'animal' };
      d.items.push(/** @type {any} */ ({ kind: 'feed', id: uuidv7(), feedId: '', amount: { ...amount, value: NaN, ...(amount.per === 'group' ? { referenceAnimalCount: entryAnimals(d) } : {}) } }));
      openRationRow(d.items.at(-1)?.id);
      return syncSequence(d, uuidv7);
    });
    case 'ration-add-category': return editDraft((d) => {
      d.items.push(/** @type {any} */ ({ kind: 'category', id: uuidv7(), categoryId: '', target: { value: NaN, basis: 'dm', per: 'animal' }, feeds: [] }));
      openRationRow(d.items.at(-1)?.id);
      return syncSequence(d, uuidv7);
    });
    case 'ration-remove-item': return editDraft((d) => { d.items.splice(Number(el.dataset.index), 1); return syncSequence(d, uuidv7); });
    case 'ration-add-supplement': return editDraft((d) => {
      const x = /** @type {any} */ (d);
      const prev = rationSupplements(x).at(-1);
      x.supplements = [...rationSupplements(x), { id: uuidv7(), groupId: d.groupId, feedId: '', mode: prev?.mode ?? 'station', stationName: prev?.stationName ?? '', storageId: '', amount: { value: NaN, basis: prev?.amount?.basis ?? 'fm', per: 'animal' } }];
      openRationRow(x.supplements.at(-1).id);
      return d;
    });
    case 'ration-take-measured': return editDraft((d) => {
      const x = /** @type {any} */ (d);
      x.supplements = rationSupplements(x).map((s) => (s.groupId === d.groupId && s.feedId === el.dataset.id ? { ...s, amount: { value: Number(el.dataset.value), basis: 'fm', per: 'animal' } } : s));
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
    case 'hours': return update(() => { s.hours = Number(el.dataset.value); delete s.hoursExact; });
    case 'hours-exact': return update(() => { s.hoursExact = true; });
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

  return handleLoading(action, el);
}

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

// Tippt man nach einer Eingabe gleich auf einen Knopf oder in ein anderes Feld, meldet das erste Feld seine Änderung mitten im Antippen.
// Würde die Seite dann schon neu gezeichnet, wäre das Angetippte ein anderes und der Tipp ginge ins Leere: erst nach dem Tipp zeichnen.
let pressing = false;
let redrawPending = false;
/** Neu zeichnen und das Feld aktiv lassen, in dem man gerade steht */
function redrawKeepingFocus() {
  redrawPending = false;
  const bind = /** @type {HTMLElement|null} */ (document.activeElement)?.dataset.bind;
  update(() => {});
  if (bind) /** @type {HTMLElement|null} */ (document.querySelector(`[data-bind="${CSS.escape(bind)}"]`))?.focus({ preventScroll: true });
}
document.addEventListener('mousedown', () => { pressing = true; }, true);
document.addEventListener('mouseup', () => setTimeout(() => {
  pressing = false;
  if (redrawPending) redrawKeepingFocus();
}, 0), true);
/** Nach einer Änderung in einem Feld neu zeichnen, während eines Tipps erst danach */
function redrawAfterInput() {
  if (pressing) redrawPending = true; else update(() => {});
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

// Nährstoffe: allgemein oder für eine Charge
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  const v = state.view;
  if (el.dataset.nutrientBatch !== undefined && v?.kind === 'nutrient-feed') update(() => { v.batchId = el.value || undefined; });
});

// Futterwerttabelle: Suche zeichnet nur die Liste neu (Tastatur bleibt offen)
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = state.view;
  const list = document.getElementById('nutrient-list');
  if (el.dataset.nutrientSearch === undefined || v?.kind !== 'nutrient-pick' || !list) return;
  v.q = el.value;
  list.innerHTML = entryListHtml(v);
});
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  const list = document.getElementById('check-list');
  if (el.dataset.checkSearch === undefined || v?.kind !== 'new-feeds' || !list) return;
  v.q = el.value;
  list.innerHTML = renderCheckList(checkOptions(v));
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
  if (hint && g.inputFmKg !== undefined && animals > 0) hint.textContent = tr('≈ {kg} FM je Tier und Tag', { kg: formatKg(g.inputFmKg / animals) });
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
    setTimeout(redrawAfterInput, 0);
  }
});

// Einrichtung: Gruppen mit Kraftfutterstation oder Weidegang anhaken
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  if (el.dataset.setupGroup !== undefined) toggleSetupGroup(el.dataset.setupGroup, el.value, el.checked);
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

// Ration: mit welcher anderen verglichen wird
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  if (v?.kind === 'ration' && el.dataset.compareRation !== undefined) update(() => { v.compareId = el.value; });
});

// Vorschlag: größte Änderung je Futtermittel; Futteraufnahme auch bei Mischfutter und Ersatz
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  if (state.view?.kind === 'ration-plan' && el.dataset.planStep !== undefined) setPlan({ step: Number(el.value) });
  if (state.view?.kind === 'ration-plan' && el.dataset.planIntake !== undefined) setPlan({ intake: el.value });
  if (state.view?.kind === 'ration-mix' && el.dataset.planIntake !== undefined) setMixIntake(el.value);
  if (state.view?.kind === 'new-feeds' && el.dataset.planIntake !== undefined) setNewFeeds({ intake: el.value });
});

// Mindest- und Höchstmengen: Einheit wechseln, Futtermittel ergänzen
app.addEventListener('change', (ev) => {
  const el = /** @type {HTMLSelectElement} */ (ev.target);
  if (state.view?.kind !== 'feed-limits') return;
  if (el.dataset.limitUnit !== undefined) setLimitUnit(Number(el.dataset.limitUnit), el.value);
  else if (el.dataset.limitAdd !== undefined && el.value) addLimitFeed(el.value);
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
/** Neue Zeile am Handy gleich öffnen @param {string|undefined} id */
const openRationRow = (id) => { /** @type {any} */ (state.view).openRow = id; };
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
  const saved = v.id ? state.master.ration[v.id] : rationOfGroup(v.draft.groupId);
  // Zufütterung wie bei Vergleich und Nährstoffen: gemessen statt geplant, solange sie nicht geändert ist
  const now = rationParts(v.draft);
  return renderRationOverview(now?.overview ?? null, (saved && rationParts(saved)?.overview) ?? null, master, saved?.name, now?.used.map((m) => ({ ...m, name: master.feed[m.feedId]?.name ?? '' })));
}

/** Milch aus dem gefressenen Futter im Zeitraum der Auswertung, je laktierender Gruppe @param {any} rp */
function intakeMilkHtml(rp) {
  const today = todayLocal();
  const { stock, asOf } = stockNow();
  const groups = activeEntities(state.master.feedGroup).filter((g) => g.lactating && (!rp.groupId || g.id === rp.groupId));
  const list = derived('intakeMilk', `${rp.from}|${rp.to}|${rp.groupId}|${today}|${asOf}`, () => groups.map((g) => ({ groupId: g.id, name: g.name,
    result: milkFromIntake(state.events, g.id, { from: rp.from, to: rp.to, today, asOf, stock, feeds: state.master.feed, groups: state.master.feedGroup, nutrientsOf, pastureOn }) })));
  return renderIntakeMilk(list, { wide: isWide() });
}

/** Kraftfutterstation und Weidegang der Gruppe im Formular; nach einer Meldung die eben gemachten Angaben @param {any} v */
const groupTechnique = (v) => v.technique ?? { station: farmSetupOf(state.master).stationGroupIds.includes(v.id), pasture: farmSetupOf(state.master).pastureGroupIds.includes(v.id) };

/** Geht die Gruppe der Ration laut Einrichtung in der Weidezeit raus? @param {any} draft */
const hasPasture = (draft) => farmSetupOf(state.master).pastureGroupIds.includes(draft.groupId);

/** Zielgewichte (Maske) bzw. Menge je Tier (Eingabehilfe) beim Tippen aktualisieren @param {any} draft */
function refreshRationPreview(draft) {
  // Während eines Tipps nicht: Verschiebt sich die Seite unter dem Finger, trifft er den falschen Knopf
  if (isPressed()) { setTimeout(() => { if (/** @type {any} */ (state.view)?.draft === draft) refreshRationPreview(draft); }, 150); return; }
  const targets = document.getElementById('ration-preview');
  if (targets) targets.innerHTML = renderRationPreview(draft, masterForRations());
  const overview = document.getElementById('ration-overview');
  if (overview && state.view?.kind === 'ration') overview.innerHTML = rationOverviewHtml(state.view);
  const lines = document.querySelectorAll('[data-row-text]');
  if (lines.length) { const texts = rationRowTexts(draft, masterForRations()); lines.forEach((x) => { x.textContent = texts[/** @type {HTMLElement} */ (x).dataset.rowText ?? ''] ?? ''; }); }
  const figures = document.getElementById('ration-figures');
  if (figures) figures.innerHTML = renderRationFigures(rationFigures(draft));
  const nutrition = document.getElementById('ration-nutrition');
  if (nutrition) nutrition.innerHTML = rationNutritionHtml(draft, !!figures);
  const animal = document.getElementById('ration-animal');
  if (animal) animal.innerHTML = renderPerAnimal(draft, masterForRations());
  const upcoming = document.getElementById('ration-upcoming');
  if (upcoming) upcoming.innerHTML = renderUpcoming(draft, 'items', { master: masterForRations(), pastureGroup: hasPasture(draft) });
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
    if (v.kind === 'nutrient-own') refreshComposition();
    if (v.kind === 'dm') {
      const box = document.getElementById('dm-result');
      if (box) box.innerHTML = v.draft.target === 'mix' ? dmResultText(draftDm(v.draft), computedMixDm(v.draft.feedingId), true) : dmResultText(draftDm(v.draft), state.master.feed[v.draft.feedId]?.dmFraction);
    }
    if (v.kind === 'silo-dims') {
      const box = document.getElementById('silo-dims-result');
      const volume = siloDimsVolume(v);
      if (box) box.textContent = volume === null ? '' : tr('Volumen des ganzen Silostocks ca. {value} m³.', { value: Math.round(volume).toLocaleString('de-DE') });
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
  if (el.dataset.setupStore !== undefined) return setSetupStore(Number(el.dataset.setupStore), el.value);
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
    if ((v.kind === 'new-feed' || v.kind === 'feed-check') && el.dataset.bind === 'priceDt') refreshNewFeed();
    if (el.dataset.rerender !== undefined) return redrawAfterInput();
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

document.getElementById('backup-file')?.addEventListener('change', (ev) => {
  const input = /** @type {HTMLInputElement} */ (ev.target);
  if (input.id !== 'backup-file' || !input.files?.[0]) return;
  loadBackup(input.files[0]);
  input.value = '';
});

document.getElementById('feed-table-file')?.addEventListener('change', (ev) => {
  const input = /** @type {HTMLInputElement} */ (ev.target);
  if (!input.files?.[0]) return;
  loadFeedTable(input.files[0]).then(refreshSetupFeeds);
  input.value = '';
});

document.getElementById('report-file')?.addEventListener('change', (ev) => {
  const input = /** @type {HTMLInputElement} */ (ev.target);
  if (!input.files?.[0]) return;
  loadReportFile(input.files[0]);
  input.value = '';
});

document.getElementById('robot-file')?.addEventListener('change', (ev) => {
  const input = /** @type {HTMLInputElement} */ (ev.target);
  if (!input.files?.[0]) return;
  loadRobotFile(input.files[0]);
  input.value = '';
});

/** Titel der aktuellen Ansicht für die obere Leiste */
/** Titel oben; bei einer Ration ihr Name, weil er in den Bereichen sonst fehlt */
const viewTitle = () => (state.view?.kind === 'manual' && /** @type {any} */ (state.view).draft.correctionOf ? tr('Korrigieren') : '') || (state.view?.kind === 'ration' && !isWide() && !(/** @type {any} */ (state.view).step) && /** @type {any} */ (state.view).draft.name) || settingsPage() || (feedingTitles()[state.view?.kind ?? ''] ?? VIEW_TITLES[/** @type {keyof typeof VIEW_TITLES} */ (state.view?.kind)] ?? '');
/** Titel der Seiten rund um das Füttern, schon übersetzbar; die übrigen stehen fest in VIEW_TITLES @returns {Record<string, string>} */
const feedingTitles = () => ({ setup: tr('Neue Beladung'), trough: tr('Futterreste'), allowance: tr('Zuschlag'), 'wagon-start': tr('Rest im Wagen'), wagon: tr('Rest im Wagen'), bales: tr('Futter vorlegen'), 'bale-count': tr('Ballen'), discard: tr('Verwurf'), dm: tr('TS-Messung'), translation: tr('Übersetzung prüfen'), 'translation-edit': tr('Verbessern'), entry: tr('Eintrag'), 'stock-goals': tr('Vorratsziele'), level: tr('Stand'), 'silo-dims': tr('Silomaße'), 'silo-check': tr('Restlänge'), withdrawal: tr('Entnahme'), storages: tr('Lagerorte'), storage: tr('Lagerort'), 'batch-new': tr('Einlagern'), batch: tr('Charge'), 'range-detail': tr('Reichweite'), milk: tr('Milch'), 'robot-import': tr('Roboter-Tabelle'), weather: tr('Wetter'), 'supplement-reading': tr('Verbrauch'), manual: tr('Nachtragen'), feeding: tr('Fütterung') });
/** Titel des Bereichs in den Einstellungen */
const settingsPage = () => { const v = /** @type {any} */ (state.view); return v?.kind === 'thresholds' ? (v.part === 'farm' ? tr('Zuschlag, TS, Lagerdichte') : settingsTitle('feeding')) : v?.kind === 'settings' && v.section ? settingsTitle(v.section) : ''; };
const VIEW_TITLES = { get 'farm-setup'() { return tr('Einrichtung'); }, get 'ration-plan'() { return tr('Vorschlag'); }, get 'new-feeds'() { return tr('Futter ersetzen oder prüfen'); }, get 'new-feed'() { return tr('Ersatz'); }, get 'feed-check'() { return tr('Futter prüfen'); }, get 'ration-mix'() { return tr('Mischfutter'); }, get 'ration-mix-result'() { return tr('Rezept'); }, get 'feed-limits'() { return tr('Mindest- und Höchstmengen'); }, get relay() { return tr('Abgleich'); }, get 'relay-code'() { return tr('Betriebscode'); }, get pasture() { return tr('Weide'); }, get arrange() { return tr('Kacheln anordnen'); }, get shared() { return tr('Geteilte Datei'); }, get 'report-feed'() { return tr('Bericht zuordnen'); }, get archive() { return tr('Archiv'); }, get wipe() { return tr('Alle Daten löschen'); }, get conflicts() { return tr('Konflikte'); }, get categories() { return tr('Kategorien'); }, get category() { return tr('Kategorie'); }, get feeds() { return tr('Futtermittel'); }, get feed() { return tr('Futtermittel'); }, get nutrients() { return tr('Nährstoffe'); }, get 'nutrient-feed'() { return tr('Nährstoffe'); }, get 'nutrient-pick'() { return tr('Eintrag wählen'); }, get 'nutrient-entry'() { return tr('Futterwerte'); }, get 'nutrient-own'() { return tr('Eigene Werte'); }, get groups() { return tr('Gruppen'); }, get group() { return tr('Gruppe'); }, get rations() { return tr('Rationen'); }, get ration() { return tr('Ration'); }, get settings() { return tr('Einstellungen'); }, get 'clock-change'() { return tr('Zeitumstellung'); }, get changelog() { return tr('Versionshinweise'); }, get thresholds() { return tr('Grenzwerte'); }, get 'food-limits'() { return tr('Höchstmengen je Futter'); }, get 'nutrient-guide'() { return tr('Nährstoff-Richtwerte'); } };

/** Meldungen, die einen Erfolg melden (grün) */
const OK_MESSAGE = /^(Fütterung gespeichert|Fütterung storniert|Sicherung|Beispieldaten übernommen|Installiert|Du hast die neueste|Verwurf von|Charge als leer|Inventur gespeichert|Preis gespeichert|Einlagerung storniert|Korrektur gespeichert|Fütterung nachgetragen|Stand empfangen|Gerätename|Alle Konflikte erledigt|Futterwerttabelle gespeichert|Nährstoffe von .+ entfernt|TS-Messung gespeichert|Ordnerabgleich: |Ballen gezählt|Ordnerabgleich beendet|Abgleich fertig|Automatischer Abgleich beendet|Betriebscode kopiert)|(gespeichert|archiviert|wiederhergestellt|eingelagert)\.$/;

function messageHtml() {
  if (!state.message) return '';
  // Schon übersetzte Meldungen: gilt als Erfolg, wenn ihr deutscher Ausgangstext einer ist
  const ok = OK_MESSAGE.test(state.message) || state.message === state.okMessage || isTextOf(state.message, OK_MESSAGE);
  return `<p class="message ${ok ? 'ok' : ''}">${esc(trMessage(state.message))}</p>`;
}

/** Hinweis, wenn eine Beladung/Entladung schon länger ohne Eingabe offen und noch nicht gespeichert ist */
function openDraftHtml() {
  const a = state.active;
  if (!a) return '';
  const hint = openDraftHint({ session: a.session, unloadReadings: a.unload?.readings ?? [], startedAt: a.startedAt, now: now() });
  if (!hint) return '';
  const fmt = new Intl.DateTimeFormat(dateLocale(), { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
  return `<p class="message">${tr('Fütterung von {time} Uhr noch nicht gespeichert.', { time: esc(fmt.format(new Date(hint.feedingAt))) })}</p>`;
}

/** Daten der Restmengen-Prüfung @param {any} v */
function siloCheckInfo(v) {
  const { st, stock, measurements, density, geometry, status } = siloInfo(v.id);
  const check = siloCheckOf(v);
  return { storageName: st.name, lengthM: geometry?.lengthM, check, status, face: status?.face, enteredLengthM: v.draft.remainingLengthM, stockFmKg: stock.storages[st.id]?.remainingFmKg ?? 0,
    canInventory: !!check && check.estimatedFmKg !== null && check.batchIds.length === 1, problems: v.problems, measurements, density, densitySince: status?.densitySince ?? null, today: todayLocal() };
}

/** Entwurf der Reste in der offenen Ansicht (Trog-Seite oder, je Gruppe, Ballenformular) @param {HTMLElement} el */
function restDraft(el) {
  const v = /** @type {any} */ (state.view);
  if (v?.kind === 'trough') return v.draft;
  if (v?.kind === 'bales' && el.dataset.group) return baleRestDraft(v.draft, el.dataset.group);
  return null;
}

/** Stand für die Einstellungen @param {any} v @returns {import('./settings-view.js').SettingsInfo} */
function settingsInfo(v) {
  const conflicts = masterDataConflicts(state.events).length;
  const weather = weatherStatus();
  const syncCard = renderSyncCard({ master: state.master, deviceId: state.deviceId, backup: backupInfo(), eventCount: state.events.length, conflicts, storageText, folder: folderInfo(), relayCard: renderRelayCard(relayInfo()) });
  if (v.section === 'app') { refreshSizes(); refreshUsageCount(); }
  const sizeText = sizeInfo
    ? `${tr('App-Dateien {value}', { value: sizeInfo.appBytes === null ? '–' : formatBytes(sizeInfo.appBytes) })} · ${tr('Daten {value} ({count} Einträge)', { value: formatBytes(sizeInfo.dataBytes), count: state.events.length })}${sizeInfo.originBytes ? ` · ${tr('belegt insgesamt {value} für alle Apps unter dieser Adresse', { value: formatBytes(sizeInfo.originBytes) })}` : ''}`
    : tr('Wird berechnet …');
  return { sizeText, backup: backupInfo(), eventCount: state.events.length, update: state.update, updateText: state.updateText, theme: themePref(), dataMode: DATA_MODE, syncCard, weatherCard: renderWeatherCard(weather), weatherOn: !!weather.settings.enabled,
    foodCard: renderFoodLimitsCard(), guideCard: renderGuideCard(), clockCard: renderClockCard(clockChangeOf(state.master), nextClockChange(todayLocal())), limits: limits(), conflicts, relay: relayInfo(), loading: !!state.active, usage: { enabled: usageEnabled(), count: usageCountShown } };
}

// Suche in den Einstellungen: nur die Liste neu zeichnen, die Tastatur bleibt offen
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  const list = document.getElementById('settings-list');
  if (el.dataset.settingsSearch === undefined || v?.kind !== 'settings' || !list) return;
  v.q = el.value;
  list.innerHTML = renderSettingsList(settingsInfo(v), v.q);
});

// Suche beim Prüfen der Übersetzung: nur die Liste neu zeichnen
app.addEventListener('input', (ev) => {
  const el = /** @type {HTMLInputElement} */ (ev.target);
  const v = /** @type {any} */ (state.view);
  const list = document.getElementById('translation-list');
  if (el.dataset.translationSearch === undefined || v?.kind !== 'translation' || !list) return;
  v.q = el.value;
  list.innerHTML = renderTranslationList(currentTexts(), translationCheck(), v.q);
});

/** Treffer der Suche öffnen, zur Stelle scrollen und sie kurz hervorheben @param {string|undefined} id */
function openSettingsHit(id) {
  const to = SETTINGS_SEARCH.find((e) => e.id === id)?.to;
  if (!to) return;
  if (to.action) return /** @type {any} */ ({ 'food-limits-open': openFoodLimits, 'nutrient-guide-open': openNutrientGuide, 'clock-open': openClockChange })[to.action]();
  if (to.view) return update(() => openView({ kind: /** @type {'groups'} */ (to.view) }));
  if (to.more) rememberMore(to.more, true);
  if (to.part) openThresholds(to.part); else update(() => openView({ kind: 'settings', section: to.section }));
  const opened = state.view;
  const until = Date.now() + 2000;
  let scrolled = false;
  // Angaben, die nachgeladen werden (Speicher, Protokoll), zeichnen die Seite neu; die Markierung kommt dann wieder dazu
  const mark = () => {
    if (state.view !== opened) return;
    if (Date.now() < until) setTimeout(mark, 100);
    const place = to.path ? document.querySelector(`[data-threshold="${to.path}"]`)?.closest('label') : to.more ? document.querySelector(`[data-more="${to.more}"]`)
      : [...document.querySelectorAll('.card h2')].find((h) => h.firstChild?.textContent?.trim() === trMessage(to.h2 ?? ''))?.closest('.card');
    if (!place || place.classList.contains('found')) return;
    place.classList.add('found');
    if (!scrolled) place.scrollIntoView({ block: 'center' });
    scrolled = true;
  };
  setTimeout(mark, 50);
}

/** Seite mit den Schiebern; die Anzeige der Waage gehört zum Gerät, der Zuschlag zu den Angaben des Betriebs @param {import('./thresholds-view.js').ThresholdPart} part */
const openThresholds = (part) => update(() => openView({ kind: 'thresholds', part, problems: [],
  draft: { ...structuredClone(limits()), ...(part === 'farm' ? { refusalAllowance: farmSetupOf(state.master).refusalAllowance ?? 0 } : { scaleMode: state.setup.scaleMode }) } }));

/** Vorgaben der Werte einer Seite @param {import('./thresholds-view.js').ThresholdPart} part */
function thresholdDefaults(part) {
  const d = /** @type {any} */ (normalizeThresholds(undefined));
  return { ...Object.fromEntries(THRESHOLD_PARTS[part].map((k) => [k, d[k]])), ...(part === 'farm' ? { refusalAllowance: 0 } : {}) };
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
  if (v.part === 'farm' && v.draft.refusalAllowance !== (farmSetupOf(state.master).refusalAllowance ?? 0)) {
    const setup = masterAtOpen(v, 'setting', 'farmSetup');
    await saveMasterData('setting', setup, { ...(setup ?? {}), id: 'farmSetup', name: 'Einrichtung', refusalAllowance: v.draft.refusalAllowance });
  }
  if (v.part === 'feeding') setScaleMode(v.draft.scaleMode);
  await reloadEvents();
  update(() => { state.message = tr('Gespeichert.'); goBack(); });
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
    return entry ? renderFeedingDetail(entry, { categoryNames: Object.fromEntries((state.master.ration[entry.payload.rationId]?.items ?? []).filter((i) => i.kind === 'category').map((i) => [i.id, state.master.feedCategory[/** @type {any} */ (i).categoryId]?.name ?? ''])), showOriginal: v.showOriginal, canCorrect: !!state.master.ration[entry.payload.rationId], device: deviceName(state.master, entry.event.deviceId, state.deviceId), mixDm, holdEstimate: holdEstimate ?? undefined,
      cost: entry && !entry.voided ? feedingCost(state.events, entry.event.id, { feeds: state.master.feed, storages: state.master.storage, ...stockNow() }) : null }) : `<p class="muted">${tr('Nicht gefunden.')}</p>`;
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
    return renderFeedForm(v.draft, { isNew: !v.id, problems: v.problems, usedIn, stockBlock: renderStockBlock(withStock, state.master, tr('Das Futtermittel')), categories: state.master.feedCategory, rangeGroups: [...new Set(Object.values(state.master.feed).map((f) => String(/** @type {any} */ (f).rangeGroup ?? '').trim()).filter(Boolean))].sort(), dmHistory: v.id ? renderDmHistory(dmHistory(state.events, v.id), v.id) : undefined, nutrientRow: v.id ? renderNutrientRow(v.id, currentNutrientsOf(v.id)) : undefined });
  }
  if (v?.kind === 'nutrients') {
    const usedIds = new Set(Object.keys(state.master.feed).filter((id) => rationsUsingFeed(state.master.ration, id, state.master.feedGroup).length));
    if (activeEntities(state.master.feedGroup).some((g) => rationOfGroup(g.id)?.pasture?.length)) usedIds.add(PASTURE_ID);
    return renderNutrients({ table: feedTable(), master: state.master, usedIds, effectiveOf: currentNutrientsOf });
  }
  if (v?.kind === 'shared') return renderShared(v);
  if (v?.kind === 'report-feed') return renderReportFeed(v, reportFeeds(v.report));
  if (v?.kind === 'nutrient-feed') return v.id === PASTURE_ID ? renderPastureNutrients(feedNutrientsInfo(v)) : renderFeedNutrients(feedOf(v.id), feedNutrientsInfo(v));
  if (v?.kind === 'nutrient-own') return renderAnalysisForm(v.draft, analysisFormInfo(v));
  if (v?.kind === 'nutrient-pick' || v?.kind === 'nutrient-entry') {
    const table = feedTable();
    if (table === undefined) return `<p class="muted">${tr('Lädt …')}</p>`;
    const entry = v.kind === 'nutrient-entry' ? table?.entries.find((e) => e.id === v.entryId) : undefined;
    if (entry) return renderEntryPreview(feedOf(v.id), entry, v.draft);
    const component = v.kind === 'nutrient-pick' ? v.component : undefined;
    return table && v.kind === 'nutrient-pick' ? renderEntryPicker(component ? component.name || (component.mix ? tr('Futtermittel wählen') : tr('Neuer Bestandteil')) : feedOf(v.id).name, v.q, entryListHtml(v), !!component, v.setup, component?.mix) : renderTableHelp();
  }
  if (v?.kind === 'archive') return renderArchive(state.master);
  if (v?.kind === 'entry') {
    const event = state.events.find((e) => e.id === v.id);
    if (!event) return `<p class="muted">${tr('Nicht gefunden.')}</p>`;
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
      : `<section class="card"><h2>${tr('Der Wagen ist leer.')}</h2><button class="primary big" data-action="start">${tr('Beladung starten')}</button></section>`;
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
  if (v?.kind === 'categories') return renderCategoryList(state.master, categorySuggestions(state.master, todayLocal()));
  if (v?.kind === 'category') {
    return renderCategoryForm(v.draft, { isNew: !v.id, problems: v.problems, master: state.master });
  }
  const allMilk = v?.kind === 'milk' ? [...milkEntries(state.events), ...milkContentEntries(state.events)] : [];
  if (v?.kind === 'milk') return renderMilk(v.draft, { groups: activeEntities(state.master.feedGroup).filter((g) => g.lactating), entries: allMilk.filter((e) => e.payload.source !== 'robot').sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : -1)).slice(0, 10), robotEntries: allMilk.filter((e) => e.payload.source === 'robot').sort((a, b) => (a.payload.from < b.payload.from ? 1 : -1)).slice(0, 60), deviation: robotTankerDeviation(state.events, state.master.feedGroup), prices: milkPrices(state.events).slice(0, 12), master: state.master, problems: v.problems });
  if (v?.kind === 'robot-import') {
    const today = todayLocal();
    const station = stationFeedIds();
    const feeds = [...station.map((id) => state.master.feed[id]), ...activeEntities(state.master.feed).filter((f) => !station.includes(f.id))];
    return renderRobotImport(v, planRobotImport(v.table.days, state.events, { today }), planRobotFeed(v.table.days, state.events, { today, feedOfColumn: v.feedOfColumn, replaceManual: v.replaceManual }), planMilkContents(v.contents.days, state.events, { today, perCow: v.contents.perCow }), feeds);
  }
  if (v?.kind === 'groups') {
    const names = Object.fromEntries(activeEntities(state.master.feedGroup).map((g) => [g.id, rationOfGroup(g.id)?.name ?? '']));
    return renderGroupList(state.master, names);
  }
  if (v?.kind === 'stock-goals') return renderStockGoals(v.draft, stockGoalsInfo(v));
  if (v?.kind === 'new-feeds') return renderNewFeeds(newFeedsInfo(v), v.mode === 'check' ? renderCheckList(checkOptions(v)) : '');
  if (v?.kind === 'new-feed') return renderNewFeed(v);
  if (v?.kind === 'feed-check') return renderFeedCheck(v);
  if (v?.kind === 'ration-mix') return renderMixForm(v.draft, mixFormInfo(v));
  if (v?.kind === 'ration-mix-result') return renderMixResult(v.result, mixResultInfo(v));
  if (v?.kind === 'ration-plan') return renderPlan(v.plan, planInfo(v));
  if (v?.kind === 'feed-limits') return renderFeedLimits(v.draft, limitsInfo(v));
  if (v?.kind === 'group') return renderGroupForm(v.draft, { isNew: !v.id, problems: v.problems, ...groupTechnique(v) });
  if (v?.kind === 'rations') {
    const { feed } = masterForRations();
    // Am PC steht je Ration gleich dabei, was sie bringt
    return renderRationList(state.master, todayLocal(), isWide() ? (r) => { const o = isBaleRation(r) ? null : rationOverview(r, feed, {}); return o ? `${tr('{kg} TM je Tier', { kg: formatKg(o.dmKg + o.supplementDmKg) })} · ` : ''; } : undefined);
  }
  if (v?.kind === 'ration') {
    const saved = v.id ? state.master.ration[v.id] : undefined;
    const t = saved && !saved.archived ? transitionState(state.master.ration, saved, todayLocal()) : null;
    const status = saved ? { active: tr('Gilt heute.'), future: tr('Gilt ab dem Startdatum.'), past: tr('Abgelöst durch eine neuere Ration.'), archived: tr('Archiviert.') }[rationStatus(state.master.ration, saved, todayLocal())] + (t ? ` ${transitionText(t)}.` : '') : undefined;
    if (v.step) {
      return renderRationWizard(v.draft, { step: v.step, fromReview: v.fromReview, sourceId: v.flow?.sourceId ?? '', problems: v.problems, master: masterForRations(),
        batches: exclusionCandidates(v.draft), entryAnimals: v.entryAnimals, replaced: replacedRation(state.master.ration, v.draft), transitionFrom: previousRation(state.master.ration, v.draft)?.name, nutritionHtml: ['items', 'review'].includes(v.step) ? rationNutritionHtml(v.draft) : undefined,
        station: stationInItems(v.draft), pastureGroup: hasPasture(v.draft) });
    }
    const sourceHtml = v.flow ? `<div class="form">${rationSourceField(v.draft, state.master, v.flow.sourceId)}</div><button class="link" data-action="ration-as-wizard">${tr('Schritt für Schritt anlegen')}</button>` : '';
    // Handy: Bereiche statt einer langen Seite; eine neue Ration beginnt mit Name und Gruppe
    const tab = isWide() || v.fullPasture || isBaleRation(v.draft) ? undefined : v.tab ?? (v.id ? 'feed' : 'base');
    if (tab) return renderRationTabs(v.draft, { tab, openRow: v.openRow, figuresHtml: renderRationFigures(rationFigures(v.draft)), transitionFrom: previousRation(state.master.ration, v.draft)?.name, isNew: !v.id, problems: v.problems, master: masterForRations(), status, batches: exclusionCandidates(v.draft), sourceHtml, entryAnimals: v.entryAnimals, nutritionHtml: tab === 'rating' ? rationNutritionHtml(v.draft, true) : undefined, setupNote: openViews().some((x) => x.kind === 'setup') ? setupDifference(state.setup) : '' });
    return renderRationForm(v.draft, { fullPasture: v.fullPasture, transitionFrom: previousRation(state.master.ration, v.draft)?.name, isNew: !v.id, problems: v.problems, master: masterForRations(), status, batches: exclusionCandidates(v.draft), sourceHtml, entryAnimals: v.entryAnimals, overviewHtml: isWide() ? rationOverviewHtml(v) : undefined, nutritionHtml: v.fullPasture ? undefined : rationNutritionHtml(v.draft) });
  }
  if (v?.kind === 'pasture') return renderPastureForm(v.draft, { rationName: state.master.ration[v.id]?.name ?? '', master: state.master, applied: pasturePreview(v), problems: v.problems });
  if (v?.kind === 'storages') return renderStorageList(state.master, currentStock());
  if (v?.kind === 'storage') {
    const hasStock = !!v.id && (currentStock().storages[v.id]?.remainingFmKg ?? 0) > 0.5;
    const stockBlock = hasStock ? renderStockBlock(Object.values(currentStock().batches).filter((b) => b.storageId === v.id && b.remainingFmKg > 0.5), state.master, tr('Der Lagerort')) : '';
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
    return b ? renderBatchDetail(b, state.master, { ...v, bales: baleStats()[b.id], storages: activeEntities(state.master.storage).filter((st) => st.kind !== 'temporary'), nutrientRow: renderNutrientRow(b.feedId, nutrientsOf(b.feedId, b.id), b.id) }) : `<p class="muted">${tr('Die Charge gibt es nicht mehr (storniert).')}</p>`;
  }
  if (v?.kind === 'discard') return renderDiscardForm(v.draft, { stock: currentStock(), master: state.master, problems: v.problems });
  if (v?.kind === 'level') {
    const stock = currentStock();
    const batches = Object.values(baleStats()).filter((b) => b.feedId === v.draft.feedId && b.remainingCount > 0).map((b) => ({ batchId: b.batchId, name: batchName(stock.batches[b.batchId], state.master), remainingCount: b.remainingCount, kgPerBale: b.kgPerBale }));
    return renderLevelForm(v.draft, { master: state.master, problems: v.problems, batches, hasRange: !!rangeForView({ feedId: v.draft.feedId }) });
  }
  if (v?.kind === 'settings') return renderSettings(settingsInfo(v), v.section, v.q);
  if (v?.kind === 'setup') return renderSetup();
  if (v?.kind === 'farm-setup') return renderFarmSetup(v, setupInfo(v));
  if (v?.kind === 'clock-change') return renderClockSettings(v.draft, nextClockChange(todayLocal()));
  if (v?.kind === 'thresholds') return renderThresholds(v.draft, v.problems, v.part);
  if (v?.kind === 'nutrient-guide') return renderNutrientGuide(v.draft, v.problems, nutrientGuide());
  if (v?.kind === 'food-limits') return renderFoodLimits(v.draft, v.problems);
  if (v?.kind === 'range-detail') {
    const r = rangeForView(v);
    if (!r) return `<section class="card"><p class="muted">${tr('Für dieses Futtermittel gibt es gerade keine Reichweite.')}</p></section>`;
    const simResult = simResultHtml(v, r);
    // Einzelne austauschbare Futtermittel: Der Termin gehört zur gemeinsamen Reichweite
    const calendar = r.alone ? undefined : { emptyOn: r.emptyOn, today: todayLocal(), appointment: appointmentState(r, state.master.feed, todayLocal()) };
    if (r.members) {
      return renderRangeDetail(r, { name: r.name, usage: null, members: r.members.map((/** @type {any} */ m) => ({ name: allFeeds()[m.feedId]?.name ?? m.feedId, r: m })), sim: v.sim, simResult, calendar });
    }
    return renderRangeDetail(r, { name: allFeeds()[v.feedId]?.name ?? v.feedId, usage: /** @type {any} */ (r).usage, refills: lastRefills(currentStock(), r.feedId).map((x) => ({ ...x, storage: state.master.storage[x.storageId]?.name ?? '' })), plannedText: r.rationNames.join(', '), sim: v.sim, simResult, calendar });
  }
  if (v?.kind === 'translation') return renderTranslation({ lang: currentLanguage(), texts: currentTexts(), check: translationCheck(), q: v.q ?? '', version: APP_VERSION });
  if (v?.kind === 'translation-edit') return renderTranslationEdit(v.draft, currentTexts()[v.draft.german] ?? '', v.problems);
  if (v?.kind === 'changelog') return renderChangelog();
  if (v?.kind === 'arrange') return renderArrange(tilesOf(v.area), tileLayouts[v.area] ?? {}, v, activeEntities(state.master.feedGroup));
  if (v?.kind === 'weather') return renderWeatherSettings(v.draft, v.problems);
  if (v?.kind === 'conflicts') return renderConflicts(masterDataConflicts(state.events), state.master, state.deviceId);
  return '';
}

/** Reichweite für die Ansicht „Reichweite“: ein Futtermittel oder eine zusammengefasste Gruppe @param {any} v */
function rangeForView(v) {
  const ranges = feedRanges({ stock: currentStock(), master: state.master, feeds: allFeeds(), today: todayLocal(), asOf: now(), bales: baleStats(), events: state.events });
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
  const onDemand = onDemandRows();
  const setup = setupState();
  if (!groups.length && !onDemand.length) return (setup.empty ? '' : renderChangelogTile()) + renderSetupStart(setup);
  const rows = groups.map((g) => ({ id: g.id, name: g.name, rationName: rationOfGroup(g.id)?.name, status: groupFeedingStatus(state.events, g.id) }));
  return renderSetupStart(setup) + renderTiles(HOME_TILES, tileLayouts.feed, {
    quick: () => renderQuickStart({ groups: rows, onDemand, nowMs: Date.now() }),
    // Virtueller Trog je Gruppe
    troughs: () => {
      const active = activeEntities(state.master.feedGroup);
      return renderTroughLevels(troughLevels(state.events, new Date().toISOString(), active.map((g) => g.id))
        .map((l) => ({ name: active.find((g) => g.id === l.groupId)?.name ?? l.groupId, text: troughLevelText(l, Date.now(), formatStock), empty: l.empty })));
    },
    news: () => renderTranslationTile(currentLanguage(), translationHidden()) + renderChangelogTile(),
    history: () => renderHistory(history, { limit: 3, compact: true, link: true }),
    intake: () => {
      const main = intakeGroup(activeEntities(state.master.feedGroup), groups, Object.fromEntries(rows.map((r) => [r.id, r.status?.at])), tileLayouts.feed?.intakeGroupId);
      const today = todayLocal();
      return main ? renderIntakeSpark(derived('intake', `${today}|${main.id}`, () => feedingReport(state.events, { ...periodPreset('14d', today), groupId: main.id, feeds: state.master.feed, grades: limits().grades }).days), main.name, main.id) : '';
    },
    ranges: () => renderRangeOverview(combineRanges(feedRanges({ stock: currentStock(), master: state.master, feeds: allFeeds(), today: todayLocal(), asOf: now(), bales: baleStats(), events: state.events }), state.master.feed, now()), state.master.feed),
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
      <button role="tab" data-action="history-mode" data-value="list" class="${state.historyMode === 'list' ? 'on' : ''}" aria-selected="${state.historyMode === 'list'}">${tr('Fütterungen')}</button>
      <button role="tab" data-action="history-mode" data-value="report" class="${state.historyMode === 'report' ? 'on' : ''}" aria-selected="${state.historyMode === 'report'}">${tr('Auswertung')}</button>
      <button role="tab" data-action="history-mode" data-value="analysis" class="${state.historyMode === 'analysis' ? 'on' : ''}" aria-selected="${state.historyMode === 'analysis'}">${tr('Diagramme')}</button>
      <button role="tab" data-action="history-mode" data-value="journal" class="${state.historyMode === 'journal' ? 'on' : ''}" aria-selected="${state.historyMode === 'journal'}">${tr('Protokoll')}</button></div>`;
    if (state.historyMode === 'list') return updateBar + tabs + renderHistory(history, { title: tr('Fütterungen') });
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
    const span = { from: rp.from, to: rp.to, groupId: rp.groupId || undefined };
    const loading = derived('loadingStats', `${rp.from}|${rp.to}|${rp.groupId}`, () => loadingStats(state.events, { ...span, grades: limits().grades }));
    const scoops = derived('scoopStats', `${rp.from}|${rp.to}|${rp.groupId}`, () => scoopStats(state.events, span));
    return updateBar + tabs + renderReport(report, { loading, scoops, preset: rp.preset, groups: activeEntities(state.master.feedGroup), selectedDay: rp.selectedDay, feedNames, iofc: iofcResult, iofcEcm: iofcEcmPref(), iofcGroup: rp.iofcGroup, iofcFeeds: rp.iofcFeeds, wide: isWide(), weatherHtml: weatherReportHtml(rp), intakeMilkHtml: intakeMilkHtml(rp) });
  }
  if (state.tab === 'stock') {
    const stock = currentStock();
    const ranges = rangesWithGoals();
    return updateBar + renderStoredRests(restLots(state.events).filter((l) => l.location === 'storage'), state.master) + renderStockTab(stock, state.master, state.showEmptyBatches, ranges, baleStats(), new Set(supplementFeedIds()),
      Object.fromEntries(activeEntities(state.master.feed).map((f) => [f.id, dmStatus(state.events, f, todayLocal())])),
      siloStatuses(), consumptionItems(), tileLayouts.stock, isWide());
  }
  if (state.tab === 'master') {
    const empty = !activeEntities(state.master.feedGroup).length && !activeEntities(state.master.feed).length;
    return updateBar + (empty ? renderSetupStart(setupState()) : '') + renderMasterMenu(state.master, feedsWithNutrients());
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
    ? `<div class="message reminder"><span>${status.days === null ? tr('Es gibt noch keine Datensicherung.') : tr('Die letzte Sicherung ist {count} Tage alt.', { count: status.days })}</span>
        <button class="secondary" data-action="backup-save">${tr('Jetzt sichern')}</button></div>`
    : '';
  const conflicts = masterDataConflicts(state.events).length;
  const conflictBar = conflicts
    ? `<div class="message reminder"><span>${conflicts === 1 ? tr('Nach dem Abgleich: 1 Konflikt bei Stammdaten.') : tr('Nach dem Abgleich: {count} Konflikte bei Stammdaten.', { count: conflicts })}</span><button class="secondary" data-action="open-view" data-view="conflicts">${tr('Prüfen')}</button></div>`
    : '';
  const dmDue = dmReminders({ events: state.events, master: state.master, today: todayLocal(), thresholds: limits() });
  const dmBar = dmDue.length
    ? `<div class="message reminder"><span>${tr('TS messen')}: ${dmDue.map((d) => `${esc(state.master.feed[d.feedId]?.name ?? '')} (${d.reason === 'mix' && d.mix ? tr('Mischung gemessen {percent} statt {computed}', { percent: formatPercent(d.mix.measured), computed: formatPercent(d.mix.computed) }) : d.days === null ? tr('noch nie') : tr('vor {count} Tagen', { count: d.days })})`).join(', ')}</span>
        <button class="secondary" data-action="new-dm" data-feed="${esc(dmDue[0].feedId)}">${tr('Messen')}</button></div>`
    : '';
  const folderBar = folder.handle && folder.permission && folder.permission !== 'granted'
    ? `<div class="message reminder"><span>${tr('Ordnerabgleich mit „{name}“ braucht nach dem Neustart einmal die Erlaubnis.', { name: esc(folder.handle.name ?? '') })}</span>
        <button class="primary" data-action="folder-sync">${tr('Zugriff erlauben')}</button></div>`
    : '';
  const moved = (Object.values(state.master.feed).some((f) => /** @type {any} */ (f).emptyAppointment) ? rangesWithGoals() : []).filter((r) => r.appointment?.moved).map((/** @type {any} */ r) => ({ name: r.name ?? state.master.feed[r.feedId]?.name ?? '', feedId: r.feedId, group: r.members ? r.name : undefined, appointment: r.appointment }));
  return folderBar + renderRelayNotice(relayInfo()) + conflictBar
    + renderDuplicateHint(duplicateFeedings(state.events, now()), state.master, state.deviceId) + reminder + clockHintHtml() + dmBar + renderAppointmentHints(moved) + renderWeatherHints(currentWeatherHints(), state.master, weatherSettings().provider) + renderCowHint(cowChange()) + renderEstimateCard(estimatedFeeds()) + renderWagonCard(wagonContents(state.events));
}

/** Aktionen des ＋-Knopfs je Bereich; der letzte Eintrag steht direkt über dem Knopf, also das Häufigste zuletzt @returns {import('./shell.js').FabAction[]} */
function fabActions() {
  const hasStorage = activeEntities(state.master.storage).length > 0;
  const stockActions = hasStorage
    ? [{ icon: '📦', label: tr('Charge einlagern'), action: 'new-batch' }, { icon: '🗑', label: tr('Verwurf erfassen'), action: 'new-discard' }]
    : [];
  const manual = activeEntities(state.master.feedGroup).length ? [{ icon: '✍️', label: tr('Fütterung nachtragen'), action: 'new-manual' }] : [];
  const bales = activeEntities(state.master.feedGroup).length && Object.values(baleStats()).some((s) => s.remainingCount > 0) ? [{ icon: '🟫', label: tr('Futter vorlegen'), action: 'new-bales' }] : [];
  const supplement = supplementFeedIds().length ? [{ icon: '🤖', label: tr('Verbrauch Zufütterung'), action: 'new-supplement-reading' }] : [];
  const backup = { icon: '💾', label: tr('Sicherung speichern'), action: 'backup-save' };
  const dm = activeEntities(state.master.feed).length ? [{ icon: '💧', label: tr('TS messen'), action: 'new-dm' }] : [];
  if (state.tab === 'stock') {
    // Silos mit Maßen direkt messen; bei vielen bliebe vom Menü nichts übrig, dann führt die Karte „Silos“ hin
    const measured = state.fabOpen ? Object.keys(siloStatuses()) : [];
    const silos = measured.length <= 2 ? measured.map((id) => ({ icon: '📏', label: tr('Restlänge {name}', { name: state.master.storage[id].name }), action: 'silo-check', data: { id } })) : [];
    return [backup, { icon: '🏚', label: tr('Lagerort anlegen'), action: 'new-storage' }, ...stockActions, ...supplement, ...bales, ...silos, ...dm];
  }
  if (state.tab === 'feed') return [backup, ...stockActions, ...manual, ...dm, ...bales];
  if (state.tab === 'history') return [{ icon: '📥', label: tr('Sicherung einlesen'), action: 'backup-load' }, backup, ...manual];
  if (state.tab === 'master') {
    const group = state.setup.groupId ?? activeEntities(state.master.feedGroup)[0]?.id;
    return [
      { icon: '🌾', label: tr('Futtermittel anlegen'), action: 'new-feed' },
      { icon: '🐄', label: tr('Gruppe anlegen'), action: 'new-group' },
      { icon: '🏚', label: tr('Lagerort anlegen'), action: 'new-storage' },
      ...(group ? [{ icon: '📝', label: tr('Ration anlegen'), action: 'new-ration', data: { group } }] : []),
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
      anchor.insertAdjacentHTML('beforeend', `<button type="button" class="help-toggle${open ? ' on' : ''}" ${attrs} aria-label="${tr('Erklärung')}">?</button>`);
      // Text gleich unter die Beschriftung bzw. Überschrift, nicht erst unter das Eingabefeld
      if (!anchor.matches('label.check')) anchor.after(t);
    }
    else t.insertAdjacentHTML('beforebegin', `<div class="help-row"><button type="button" class="help-toggle labeled${open ? ' on' : ''}" ${attrs}>? ${tr('Erklärung')}</button></div>`);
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
  if (unsaved && !(await confirmDialog(tr('Eingaben verwerfen? Sie sind noch nicht gespeichert.'), { ok: tr('Verwerfen'), cancel: tr('Weiter bearbeiten'), danger: true }))) return;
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
  if (manual) { state.update = null; state.updateText = tr('Suche nach Updates …'); render(); }
  try {
    state.update = await checkForUpdate();
    state.updateText = state.update.newer ? tr('Version {date} ist verfügbar. Oben auf „Aktualisieren“ tippen.', { date: state.update.version }) : tr('Du hast die neueste Version ({date}).', { date: state.update.version });
  } catch (err) {
    if (!manual) return;
    state.updateText = tr('Updatesuche fehlgeschlagen: {value}', { value: err instanceof Error ? err.message : err });
  }
  if (manual) render(); else renderQuietly();
}

initStepDrag(app, (from, to) => editDraft((d) => moveStep(d, d.sequence.steps[from].id, to - from)));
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
    state.message = tr('Bitte eine Stundenzahl zwischen 0 und 240 eingeben');
    return redrawAfterInput();
  }
  Object.assign(state.setup, { hours: h, hoursExact: true });
  redrawAfterInput();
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
  redrawPending = false;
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
  syncUseNotice(loading);

  // Obere Leiste: Zurück auf Unterseiten (in der Ration auch Teilen), Abbrechen während der Beladung, sonst Einstellungen
  const tabInfo = TABS.find((t) => t.key === state.tab);
  titleEl.innerHTML = sub
    ? `<button class="topbar-icon" data-action="back" aria-label="${tr('Zurück')}">‹</button><span>${esc(viewTitle())}</span>`
    : `<span>${loading ? (state.active?.phase === 'unload' || state.active?.phase === 'unloadDone' ? tr('Entladen') : tr('Beladung')) : esc(wide ? wideLabel(wideKey(state)) : trMessage(tabInfo?.title ?? ''))}</span>`;
  if (DATA_MODE === 'demo') titleEl.insertAdjacentHTML('beforeend', `<span class="demo-badge" title="${tr('Demo-Daten, getrennt von den echten Daten')}">DEMO</span>`);
 topbarActions.innerHTML = sub ? rationTopbarActions(state.view) : loading
    ? `${activeEntities(state.master.storage).length ? `<button class="topbar-btn" data-action="new-discard" aria-label="${tr('Verwurf erfassen')}">${tr('Verwurf')}</button>` : ''}<button class="topbar-btn" data-action="cancel">${tr('Abbrechen')}</button>`
    : `<button class="topbar-icon" data-action="open-settings" aria-label="${tr('Einstellungen')}" title="${tr('Einstellungen')}">⚙</button>`;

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
  if (running && !ticker) ticker = setInterval(() => { if (!isPressed()) render(); }, 1000);
  if (running) checkTimerAlarms(/** @type {Active} */ (state.active));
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
  const plain = (/** @type {string} */ s) => s.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!['LÖSCHEN', tr('LÖSCHEN')].map(plain).includes(plain(v.draft.confirm ?? ''))) return update(() => { v.problems = [tr('Bitte zur Bestätigung {word} eintippen.', { word: tr('LÖSCHEN') })]; });
  try {
    // Ordnerabgleich trennen, sonst kämen die Daten aus dem Ordner sofort zurück
    folder.handle = null;
    relay.config = null;
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith('omr-') && !k.startsWith('omr-demo-') && k !== 'omr-theme' && k !== 'omr-language' && k !== 'omr-dataMode') localStorage.removeItem(k);
      }
    } catch { /* egal */ }
    await store.deleteThisDatabase({ allData: true });
    location.replace(location.pathname);
  } catch (err) {
    update(() => { v.problems = [tr('Löschen fehlgeschlagen: {value}', { value: err })]; });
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
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: tr('OpenMixedRation Nutzungsprotokoll') }); return; }
  } catch (err) { if (err instanceof DOMException && err.name === 'AbortError') return; }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  update(() => { state.message = tr('Nutzungsprotokoll unter Downloads gespeichert.'); });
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
  confirmDialog(tr('Eingaben verwerfen? Sie sind noch nicht gespeichert.'), { ok: tr('Verwerfen'), cancel: tr('Weiter bearbeiten'), danger: true }).then((ok) => {
    if (ok && state.view === v) goBack();
  });
  return true;
}
setHooks({ render, persist, afterReload: () => { scheduleFolderSync(); scheduleRelaySync(); }, holdView });

async function init() {
  const startScreen = /** @type {any} */ (window).omrStart; // Startanzeige aus index.html, das erste Zeichnen ersetzt sie
  startScreen?.data();
  applyTheme();
  // Nutzungsprotokoll: zeichnet erst auf, wenn es in den Einstellungen eingeschaltet ist; nur lokal
  initUsageLog({ dbName: `${DB_NAME}-usage`, enabledKey: localKey('usage-log'), viewKey: () => helpKey(), appVersion: APP_VERSION });
  document.body.classList.toggle('demo-mode', DATA_MODE === 'demo');
  const languageLoaded = loadLanguage();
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
    state.message = tr('Gespeicherte Daten konnten nicht gelesen werden: {value}', { value: err });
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
    state.message = tr('Gespeicherte Daten konnten nicht gelesen werden: {value}', { value: err });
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
  await languageLoaded;
  startScreen?.done();
  render();
  await processShareInbox().catch((err) => update(() => { state.message = tr('Geteilte Datei konnte nicht gelesen werden: {value}', { value: err }); }));
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  navigator.storage?.persisted?.().then((p) => {
    storageText = p ? tr('Der Browser hält die Daten dauerhaft vor.') : tr('Der Browser hat dauerhaften Speicher noch nicht bestätigt. Installieren hilft, und regelmäßig sichern.');
  }).catch(() => {});
  initInstall(() => renderQuietly());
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
