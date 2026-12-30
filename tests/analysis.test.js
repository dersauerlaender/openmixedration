// Freie Analyse: Werte je Fütterung oder je Tag, Achsen nach Einheit, CSV; Beladestatistik je Futtermittel
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, ANALYSIS_METRICS, analysisSeries, validateAnalysis, analysisCsv, loadingStats, scoopStats, feedingReport } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0190c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'd', occurredAt, recordedAt: occurredAt, payload });

/** Fütterung der Kühe (40 Tiere, 24 h): Gras und Schnitzel mit Soll und Ist */
function feeding(at, { gras = [2500, 2525], ps = [800, 792], group = 'kuehe', animals = 40, minutes = 20, trough } = {}) {
  const items = [
    { itemId: 'i-gras', feedId: 'gras', basis: 'fm', targetFmKg: gras[0], actualFmKg: gras[1], deviation: gras[1] / gras[0] - 1, targetDmKg: gras[0] * 0.3, actualDmKg: gras[1] * 0.3 },
    { itemId: 'i-ps', feedId: 'ps', basis: 'fm', targetFmKg: ps[0], actualFmKg: ps[1], deviation: ps[1] / ps[0] - 1, targetDmKg: ps[0] * 0.25, actualDmKg: ps[1] * 0.25 },
  ];
  const sum = (k) => items.reduce((s, i) => s + i[k], 0);
  const startedAt = new Date(Date.parse(at) - (minutes + 10) * 60e3).toISOString();
  const lastReading = new Date(Date.parse(startedAt) + minutes * 60e3).toISOString();
  return ev(EVENT_TYPES.feedingCompleted, at, {
    groupId: group, rationName: 'Winter', animalCount: animals, hours: 24, startedAt, completedAt: at,
    feeds: { gras: { name: 'Gras', dmFraction: 0.3 }, ps: { name: 'Schnitzel', dmFraction: 0.25 } },
    items,
    steps: [{ stepId: 's1', kind: 'load', itemId: 'i-gras', readings: [{ id: id(), at: startedAt, fmKg: gras[1] }] }, { stepId: 's2', kind: 'load', itemId: 'i-ps', readings: [{ id: id(), at: lastReading, fmKg: ps[1] }] }],
    groups: [{ groupId: group, animalCount: animals, targetFmKg: gras[0] + ps[0] }],
    totals: { targetFmKg: sum('targetFmKg'), actualFmKg: sum('actualFmKg'), deviationFm: sum('actualFmKg') / sum('targetFmKg') - 1, targetDmKg: sum('targetDmKg'), actualDmKg: sum('actualDmKg'), deviationDm: sum('actualDmKg') / sum('targetDmKg') - 1 },
    ...(trough ? { trough } : {}),
  });
}

const events = [
  feeding('2026-11-20T07:00:00.000Z'),
  feeding('2026-11-21T07:00:00.000Z', { gras: [2500, 2450], minutes: 30 }),
  feeding('2026-11-21T17:00:00.000Z', { group: 'jung', animals: 20, gras: [1000, 1000], ps: [0, 0] }),
  feeding('2026-11-22T07:00:00.000Z', { trough: { previousFeedingId: 'x', fmKg: 100, dmKg: 30, action: 'discard' } }),
];

test('ANALYSIS_METRICS: Schlüssel, Bezeichnung und Einheit; Werte je Futtermittel brauchen ein Futtermittel', () => {
  const keys = ANALYSIS_METRICS.map((m) => m.key);
  for (const k of ['dmPerAnimalDay', 'fmTotal', 'deviationDm', 'loadAccuracy', 'feedFm', 'feedDeviation', 'feedDmFraction', 'loadMinutes', 'troughFm', 'stockFm']) assert.ok(keys.includes(k), k);
  assert.ok(ANALYSIS_METRICS.every((m) => m.label && m.unit));
  assert.equal(ANALYSIS_METRICS.find((m) => m.key === 'feedFm')?.needsFeed, true);
});

test('validateAnalysis: höchstens drei Werte, zwei Einheiten, Futtermittel wo nötig', () => {
  assert.deepEqual(validateAnalysis([{ metric: 'fmTotal' }, { metric: 'dmPerAnimalDay' }]), []);
  assert.equal(validateAnalysis([]).length, 1);
  assert.equal(validateAnalysis([{ metric: 'fmTotal' }, { metric: 'fmTotal' }, { metric: 'fmTotal' }, { metric: 'fmTotal' }]).length, 1);
  assert.match(validateAnalysis([{ metric: 'fmTotal' }, { metric: 'deviationDm' }, { metric: 'loadMinutes' }]).join(), /zwei Einheiten/);
  assert.match(validateAnalysis([{ metric: 'feedFm' }]).join(), /Futtermittel/);
});

test('analysisSeries je Fütterung: Werte der Hauptgruppe, Achsen nach Einheit', () => {
  const r = analysisSeries(events, { from: '2026-11-20', to: '2026-11-22', groupId: 'kuehe', granularity: 'feeding', series: [{ metric: 'fmTotal' }, { metric: 'dmPerAnimalDay' }, { metric: 'loadMinutes' }].slice(0, 2), feeds: {}, storages: {} });
  assert.deepEqual(r.x.map((p) => p.at), ['2026-11-20T07:00:00.000Z', '2026-11-21T07:00:00.000Z', '2026-11-22T07:00:00.000Z']);
  assert.deepEqual(r.series[0].values, [3317, 3242, 3317]);
  close(/** @type {number} */ (r.series[1].values[0]), (2525 * 0.3 + 792 * 0.25) / 40);
  assert.equal(r.series[0].axis, 'left');
  assert.equal(r.series[1].axis, 'left'); // gleiche Einheit kg
  const m = analysisSeries(events, { from: '2026-11-20', to: '2026-11-22', groupId: 'kuehe', granularity: 'feeding', series: [{ metric: 'loadMinutes' }, { metric: 'feedDeviation', feedId: 'gras' }], feeds: {}, storages: {} });
  assert.deepEqual(m.series[0].values, [20, 30, 20]);
  close(/** @type {number} */ (m.series[1].values[1]), -0.02);
  assert.equal(m.series[1].axis, 'right');
  assert.equal(m.series[1].label, 'Abweichung je Futtermittel: Gras');
  // Futterreste nur, wo sie erfasst wurden
  const t = analysisSeries(events, { from: '2026-11-20', to: '2026-11-22', groupId: 'kuehe', granularity: 'feeding', series: [{ metric: 'troughFm' }], feeds: {}, storages: {} });
  assert.deepEqual(t.series[0].values, [null, null, 100]);
});

test('analysisSeries je Tag: Summen, gewichtete Abweichung, Mittel; leere Tage ohne Wert', () => {
  const r = analysisSeries(events, { from: '2026-11-19', to: '2026-11-22', granularity: 'day', series: [{ metric: 'fmTotal' }, { metric: 'deviationFm' }], feeds: {}, storages: {} });
  assert.deepEqual(r.x.map((p) => p.date), ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22']);
  assert.deepEqual(r.series[0].values, [null, 3317, 3242 + 1000, 3317]);
  close(/** @type {number} */ (r.series[1].values[2]), (3242 + 1000) / (3300 + 1000) - 1);
});

test('analysisSeries: Bestand je Futtermittel am Tagesende aus der Lagerrechnung', () => {
  const store = ev(EVENT_TYPES.batchStored, '2026-11-19T10:00:00.000Z', { feedId: 'gras', storageId: 's1', fmKg: 100000 });
  const feeds = { gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 }, ps: { id: 'ps', name: 'Schnitzel', dmFraction: 0.25, stockTracked: false } };
  const r = analysisSeries([store, ...events], { from: '2026-11-19', to: '2026-11-21', granularity: 'day', series: [{ metric: 'stockFm', feedId: 'gras' }], feeds, storages: { s1: { id: 's1', name: 'Silo' } } });
  assert.deepEqual(r.series[0].values, [100000, 100000 - 2525, 100000 - 2525 - 2450 - 1000]);
});

test('analysisCsv: Semikolon, Dezimalkomma, Anteile in Prozent', () => {
  const r = analysisSeries(events, { from: '2026-11-20', to: '2026-11-21', groupId: 'kuehe', granularity: 'day', series: [{ metric: 'fmTotal' }, { metric: 'deviationFm' }], feeds: {}, storages: {} });
  const lines = analysisCsv(r).trim().split('\n');
  assert.equal(lines[0], 'Datum;FM geladen gesamt (kg);Abweichung FM gesamt (%)');
  assert.equal(lines[1], `20.11.2026;3317;${(3317 / 3300 * 100 - 100).toFixed(2).replace('.', ',')}`);
});

test('loadingStats: je Futtermittel Anzahl, mittlere Abweichung, Betrag und Anteil bis 3 %', () => {
  const s = loadingStats(events, { from: '2026-11-20', to: '2026-11-22', groupId: 'kuehe' });
  const gras = s.feeds.find((f) => f.feedId === 'gras');
  assert.equal(gras?.count, 3);
  close(gras?.meanDeviation ?? 0, (0.01 - 0.02 + 0.01) / 3);
  close(gras?.meanAbsDeviation ?? 0, (0.01 + 0.02 + 0.01) / 3);
  close(gras?.withinShare ?? 0, 1);
  assert.equal(s.feedings, 3);
  close(s.meanLoadMinutes ?? 0, (20 + 30 + 20) / 3);
});

test('loadingStats und scoopStats: Gruppe zählt auch, wenn sie nur mitgefüttert wurde, wie in der Auswertung', () => {
  const both = feeding('2026-11-24T07:00:00.000Z');
  both.payload.groups = [{ groupId: 'kuehe', animalCount: 40, targetFmKg: 3000 }, { groupId: 'rinder', animalCount: 10, targetFmKg: 300 }];
  const span = { from: '2026-11-24', to: '2026-11-24' };
  for (const groupId of ['kuehe', 'rinder']) {
    assert.equal(loadingStats([both], { ...span, groupId }).feedings, 1, groupId);
    assert.equal(scoopStats([both], { ...span, groupId }).feedings, 1, groupId);
    assert.equal(feedingReport([both], { ...span, groupId }).feedingCount, 1, groupId);
  }
  assert.equal(loadingStats([both], { ...span, groupId: 'jung' }).feedings, 0);
});

import { analysisViewConfig, validateAnalysisView, applyAnalysisView } from '../src/core/index.js';

test('Gespeicherte Ansicht: relativer Zeitraum bleibt relativ, feste Daten bleiben fest', () => {
  const rel = analysisViewConfig({ preset: '30d', from: '2026-10-31', to: '2026-11-29', groupId: 'kuehe', granularity: 'day', chart: 'line', dualAxis: true, series: [{ metric: 'fmTotal' }], selected: 3 });
  assert.deepEqual(rel, { preset: '30d', groupId: 'kuehe', granularity: 'day', chart: 'line', dualAxis: true, series: [{ metric: 'fmTotal' }] });
  const fixed = analysisViewConfig({ from: '2026-10-01', to: '2026-10-31', groupId: '', granularity: 'feeding', chart: 'bar', series: [{ metric: 'feedFm', feedId: 'gras' }] });
  assert.deepEqual(fixed, { from: '2026-10-01', to: '2026-10-31', groupId: '', granularity: 'feeding', chart: 'bar', dualAxis: false, series: [{ metric: 'feedFm', feedId: 'gras' }] });
  // Anwenden: Zeitraum aus der Schnellwahl zum heutigen Tag
  assert.deepEqual(applyAnalysisView(rel, '2026-12-10'), { preset: '30d', from: '2026-11-11', to: '2026-12-10', groupId: 'kuehe', granularity: 'day', chart: 'line', dualAxis: true, series: [{ metric: 'fmTotal' }], selected: undefined });
  assert.equal(applyAnalysisView(fixed, '2026-12-10').from, '2026-10-01');
  assert.deepEqual(validateAnalysisView({ name: 'Genauigkeit', config: rel }), []);
  assert.equal(validateAnalysisView({ name: ' ', config: rel }).length, 1);
  assert.equal(validateAnalysisView({ name: 'x', config: { ...rel, series: [] } }).length, 1);
});

test('scoopStats: je Futtermittel Schaufeln, Gewicht (Ø, volle, höchstes) und Zeit je Schaufel', () => {
  const t = (min, sec = 0) => new Date(Date.parse('2026-11-25T06:00:00.000Z') + (min * 60 + sec) * 1000).toISOString();
  const r = (at, fmKg, kind = 'scale') => ({ id: id(), at, kind, fmKg });
  const f = ev(EVENT_TYPES.feedingCompleted, t(40), {
    groupId: 'kuehe', startedAt: t(0), completedAt: t(40), hours: 24,
    feeds: { gras: { name: 'Gras' }, ps: { name: 'Schnitzel' }, min: { name: 'Mineral' } },
    items: [{ itemId: 'i-gras', feedId: 'gras' }, { itemId: 'i-ps', feedId: 'ps' }, { itemId: 'i-min', feedId: 'min' }],
    steps: [
      // Anweisung zuerst: die erste Schaufel zählt ab der Bestätigung
      { stepId: 'a', kind: 'instruction', confirmedAt: t(2) },
      // Gras: 3 volle Schaufeln und ein Nachlegen (unter der Hälfte der größten)
      { stepId: 's1', kind: 'load', itemId: 'i-gras', readings: [r(t(5), 860), r(t(8, 20), 925), r(t(11, 25), 860), r(t(12, 25), 35)] },
      // Feinwaage zählt nicht als Schaufel
      { stepId: 's2', kind: 'load', itemId: 'i-min', readings: [r(t(14), 3.5, 'direct')] },
      // Schnitzel: Pause über 20 Minuten zählt nicht als Schaufelzeit
      { stepId: 's3', kind: 'load', itemId: 'i-ps', readings: [r(t(38), 450), r(t(40), 420)] },
    ],
  });
  const ballen = ev(EVENT_TYPES.feedingCompleted, t(50), { groupId: 'kuehe', baleFeeding: true, openEnded: true, steps: [{ stepId: 'b', kind: 'load', itemId: 'x', readings: [r(t(50), 900, 'direct')] }] });
  const s = scoopStats([f, ballen], { from: '2026-11-25', to: '2026-11-25' });
  assert.equal(s.feedings, 1);
  assert.equal(s.scoops, 6);
  const gras = s.feeds.find((x) => x.feedId === 'gras');
  assert.equal(gras.name, 'Gras');
  assert.equal(gras.scoops, 4);
  assert.equal(gras.loadings, 1);
  close(gras.meanKg, (860 + 925 + 860 + 35) / 4);
  close(gras.meanFullKg, (860 + 925 + 860) / 3);
  assert.equal(gras.maxKg, 925);
  assert.equal(gras.topUps, 1);
  // Zeiten: 3:00 (ab Bestätigung), 3:20, 3:05, 1:00
  close(gras.meanSeconds, (180 + 200 + 185 + 60) / 4);
  close(gras.kgPerMinute, 2680 / ((180 + 200 + 185 + 60) / 60));
  const ps = s.feeds.find((x) => x.feedId === 'ps');
  assert.equal(ps.scoops, 2);
  close(ps.meanSeconds, 120); // die erste Schaufel nach der Pause hat keine Zeit
  assert.equal(ps.timedScoops, 1);
  assert.ok(!s.feeds.some((x) => x.feedId === 'min'));
});

test('Freie Analyse: Schaufelwerte je Futtermittel (volle Schaufel, schwerste, Zeit, Anzahl), je Fütterung und je Tag', () => {
  const t = (d, min, sec = 0) => new Date(Date.parse(`2026-11-${d}T06:00:00.000Z`) + (min * 60 + sec) * 1000).toISOString();
  const r = (at, fmKg) => ({ id: id(), at, kind: 'scale', fmKg });
  const f = (d, start, kgs) => ev(EVENT_TYPES.feedingCompleted, t(d, start + 30), {
    groupId: 'kuehe', startedAt: t(d, start), completedAt: t(d, start + 30), hours: 24, feeds: { gras: { name: 'Gras' } },
    items: [{ itemId: 'i', feedId: 'gras' }],
    steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: kgs.map((kg, i) => r(t(d, start, (i + 1) * 120), kg)) }],
  });
  const events = [f(25, 0, [800, 900, 100]), f(25, 600, [700, 700]), f(26, 0, [1000])];
  const series = [{ metric: 'scoopFullKg', feedId: 'gras' }, { metric: 'scoopMaxKg', feedId: 'gras' }, { metric: 'scoopMinutes', feedId: 'gras' }, { metric: 'scoopCount', feedId: 'gras' }];
  assert.deepEqual(validateAnalysis(series.slice(0, 3)), []);
  const per = analysisSeries(events, { from: '2026-11-25', to: '2026-11-26', granularity: 'feeding', series, feeds: {}, storages: {} });
  assert.deepEqual(per.series[0].values, [850, 700, 1000]);
  assert.deepEqual(per.series[1].values, [900, 700, 1000]);
  assert.deepEqual(per.series[2].values, [2, 2, 2]);
  assert.deepEqual(per.series[3].values, [3, 2, 1]);
  const day = analysisSeries(events, { from: '2026-11-25', to: '2026-11-26', granularity: 'day', series, feeds: {}, storages: {} });
  // Je Tag: volle Schaufeln gewichtet über alle Schaufeln des Tages, höchste, Anzahl als Summe
  close(day.series[0].values[0], (800 + 900 + 700 + 700) / 4);
  assert.equal(day.series[1].values[0], 900);
  close(day.series[2].values[0], 2);
  assert.equal(day.series[3].values[0], 5);
});

test('Futterkosten als Werte: je Fütterung und je Tag, je Tier und Tag über die Tiertage; CSV in €', () => {
  const feeds = { gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 }, ps: { id: 'ps', name: 'Schnitzel', dmFraction: 0.25 } };
  const storages = { fs: { id: 'fs', name: 'Silo' } };
  const priced = [
    ev(EVENT_TYPES.batchStored, '2026-11-01T06:00:00.000Z', { feedId: 'gras', storageId: 'fs', fmKg: 100000, pricePerT: 40 }, 'cg'),
    ev(EVENT_TYPES.batchStored, '2026-11-01T06:00:00.000Z', { feedId: 'ps', storageId: 'fs', fmKg: 100000, pricePerT: 100 }, 'cp'),
    ...events,
  ];
  const series = [{ metric: 'costTotal' }, { metric: 'costPerAnimalDay' }];
  const base = { from: '2026-11-20', to: '2026-11-21', series, feeds, storages, asOf: '2026-12-10T08:00:00.000Z' };
  const byFeeding = analysisSeries(priced, { ...base, granularity: 'feeding' });
  // 20.11.: 2525 kg × 0,04 + 792 kg × 0,10
  close(/** @type {number} */ (byFeeding.series[0].values[0]), 2525 * 0.04 + 792 * 0.1);
  close(/** @type {number} */ (byFeeding.series[1].values[0]), (2525 * 0.04 + 792 * 0.1) / 40);
  const byDay = analysisSeries(priced, { ...base, granularity: 'day' });
  // 21.11.: Kühe 2450 × 0,04 + 792 × 0,10 und Jungvieh 1000 × 0,04; je Tier und Tag über 40 + 20 Tiertage
  const day2 = 2450 * 0.04 + 792 * 0.1 + 1000 * 0.04;
  close(/** @type {number} */ (byDay.series[0].values[1]), day2);
  close(/** @type {number} */ (byDay.series[1].values[1]), day2 / 60);
  assert.match(analysisCsv(byDay).split('\n')[0], /Futterkosten \(€\)/);
  // ohne Preise: kein Wert (nicht 0 €)
  assert.equal(analysisSeries(events, { ...base, granularity: 'feeding' }).series[0].values[0], null);
});

test('analysisSeries: Bestand TM je Futtermittel am Tagesende, unabhängig vom aktuellen TS', () => {
  const store = ev(EVENT_TYPES.batchStored, '2026-11-19T10:00:00.000Z', { feedId: 'gras', storageId: 's1', fmKg: 100000 });
  const dmSet = ev(EVENT_TYPES.masterDataChanged, '2026-11-19T09:00:00.000Z', { entity: 'feed', entityId: 'gras', changes: [{ field: 'dmFraction', to: 0.3 }] });
  // Heute gilt TS 25 %: der TM-Bestand am 19.11. bleibt 30 t, die FM-Reihe zeigt den Bestand beim aktuellen TS
  const feeds = { gras: { id: 'gras', name: 'Gras', dmFraction: 0.25 } };
  const r = analysisSeries([dmSet, store], { from: '2026-11-19', to: '2026-11-19', granularity: 'day', series: [{ metric: 'stockDm', feedId: 'gras' }, { metric: 'stockFm', feedId: 'gras' }], feeds, storages: { s1: { id: 's1', name: 'Silo' } } });
  close(/** @type {number} */ (r.series[0].values[0]), 30000);
  close(/** @type {number} */ (r.series[1].values[0]), 120000);
  assert.ok(ANALYSIS_METRICS.some((m) => m.key === 'stockDm'));
});
