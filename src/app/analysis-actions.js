// Freie Analyse: Zustand, Rechnung über den Kern, CSV-Download

import { ANALYSIS_METRICS, analysisSeries, analysisCsv, validateAnalysis, loadingStats, activeEntities, periodPreset, effectiveFeedings } from '../core/index.js';
import { renderAnalysis } from './analysis-view.js';
import { state, todayLocal, allFeeds } from './runtime.js';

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
  const problems = validateAnalysis(a.series);
  const feeds = allFeeds();
  const result = problems.length ? null : analysisSeries(state.events, { from: a.from, to: a.to, groupId: a.groupId || undefined, granularity: a.granularity, series: a.series, feeds, storages: state.master.storage });
  lastResult = result;
  return renderAnalysis(a, {
    result, problems, metrics: ANALYSIS_METRICS, groups,
    feeds: activeEntities(state.master.feed).sort((x, y) => x.name.localeCompare(y.name, 'de')),
    stats: loadingStats(state.events, { from: a.from, to: a.to, groupId: a.groupId || undefined }),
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
