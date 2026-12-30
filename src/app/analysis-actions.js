// Freie Analyse: Zustand, Rechnung über den Kern, CSV-Download

import { tr } from './i18n.js';
import { weatherDays, weatherSummary, ANALYSIS_METRICS, analysisSeries, analysisCsv, validateAnalysis, loadingStats, scoopStats, activeEntities, periodPreset, effectiveFeedings, thresholdsOf, analysisViewConfig, applyAnalysisView, validateAnalysisView } from '../core/index.js';
import { saveMasterData } from './masterdata-actions.js';
import { textDialog, confirmDialog } from './dialog.js';
import { uuidv7 } from './ids.js';
import { renderAnalysis } from './analysis-view.js';
import { isWide } from './wide.js';
import { feedsWithNutrients, nutrientsOf, pastureOn } from './nutrient-actions.js';
import { state, stockNow, todayLocal, allFeeds, update, reloadEvents, now, derived } from './runtime.js';

/** Analyse-Tab zeichnen */
export function renderAnalysisTab() {
  const a = state.analysis;
  if (!a.from || !a.to) Object.assign(a, periodPreset(/** @type {any} */ (a.preset ?? '30d'), todayLocal()));
  const groups = activeEntities(state.master.feedGroup);
  // Vorauswahl: Hauptgruppe der letzten Fütterung mit Mischwagen
  if (a.groupId === undefined) {
    const last = effectiveFeedings(state.events).filter((f) => !f.payload.openEnded).sort((x, y) => (x.occurredAt < y.occurredAt ? 1 : -1))[0];
    a.groupId = last?.payload.groupId ?? state.setup.groupId ?? '';
  }
  const problems = validateAnalysis(a.series, a.granularity);
  const feeds = allFeeds();
  // Antippen eines Punkts zeichnet neu: dann nicht noch einmal rechnen. Neu gerechnet wird höchstens einmal je Minute
  const at = now();
  const result = problems.length ? null : derived('analysis', JSON.stringify([a.from, a.to, a.groupId, a.granularity, a.series, at.slice(0, 16)]),
    () => analysisSeries(state.events, { from: a.from, to: a.to, groupId: a.groupId || undefined, granularity: a.granularity, series: a.series, feeds, storages: state.master.storage, asOf: at, groups: state.master.feedGroup, today: todayLocal(), intake: { ...stockNow(), nutrientsOf, pastureOn } }));
  lastResult = result;
  // Wetter nur anbieten, wenn Tageswerte da sind
  const weather = derived('weatherDays', '', () => weatherDays(state.events));
  const hasWeather = weather.size > 0;
  const showsWeather = a.series.some((s) => ANALYSIS_METRICS.find((m) => m.key === s.metric)?.weather);
  return renderAnalysis(a, {
    result, problems, metrics: ANALYSIS_METRICS.filter((m) => (!m.weather || hasWeather) && (!m.needsNutrients || feedsWithNutrients() > 0) || a.series.some((s) => s.metric === m.key)), groups, wide: isWide(),
    feeds: activeEntities(state.master.feed).sort((x, y) => x.name.localeCompare(y.name, 'de')),
    scoops: scoopStats(state.events, { from: a.from, to: a.to, groupId: a.groupId || undefined }),
    stats: loadingStats(state.events, { from: a.from, to: a.to, groupId: a.groupId || undefined, grades: thresholdsOf(state.master).grades }),
    weatherSources: showsWeather ? weatherSummary(weather, a.from, a.to)?.sources ?? [] : [],
    views: activeEntities(/** @type {any} */ (state.master).analysisView ?? {}),
  });
}

/** @type {ReturnType<typeof analysisSeries>|null} */
let lastResult = null;

/** Zuletzt angezeigte Werte als CSV herunterladen (mit BOM, damit Tabellenprogramme Umlaute richtig lesen) */
export function downloadAnalysisCsv() {
  if (!lastResult) return;
  const blob = new Blob(['﻿', analysisCsv(lastResult)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: `omr-analyse-${state.analysis.from}-bis-${state.analysis.to}.csv` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Gespeicherte Ansicht öffnen @param {string} id */
export function openAnalysisView(id) {
  const v = /** @type {any} */ (state.master).analysisView?.[id];
  if (!v) return;
  update(() => { Object.assign(state.analysis, applyAnalysisView(v.config, todayLocal()), { viewId: id }); });
}

/** Aktuelle Einstellungen als neue Ansicht speichern, oder die geöffnete Ansicht aktualisieren @param {boolean} asNew */
export async function saveAnalysisView(asNew) {
  const a = state.analysis;
  const config = analysisViewConfig(a);
  const views = /** @type {any} */ (state.master).analysisView ?? {};
  const before = !asNew && a.viewId ? views[a.viewId] : undefined;
  const name = before ? before.name : await textDialog(tr('Ansicht speichern'), { label: tr('Name'), placeholder: tr('z. B. Genauigkeit Laktierende') });
  if (name === null) return;
  const after = { ...(before ?? { id: uuidv7() }), name: name.trim(), config };
  const problems = validateAnalysisView(after);
  if (problems.length) return update(() => { state.message = problems.join(' '); });
  await saveMasterData('analysisView', before, after);
  await reloadEvents();
  update(() => { a.viewId = after.id; state.message = before ? tr('Ansicht „{name}“ aktualisiert.', { name: after.name }) : tr('Ansicht „{name}“ gespeichert.', { name: after.name }); });
}

/** Geöffnete Ansicht entfernen (archiviert, im Protokoll stornierbar) */
export async function removeAnalysisView() {
  const a = state.analysis;
  const before = /** @type {any} */ (state.master).analysisView?.[a.viewId ?? ''];
  if (!before || !(await confirmDialog(tr('Ansicht „{name}“ entfernen?', { name: before.name }), { ok: tr('Entfernen'), cancel: tr('Abbrechen'), danger: true }))) return;
  await saveMasterData('analysisView', before, { ...before, archived: true });
  await reloadEvents();
  update(() => { a.viewId = undefined; state.message = tr('Ansicht „{name}“ entfernt.', { name: before.name }); });
}
