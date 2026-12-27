// Einstellbare Grenzwerte: Toleranzen beim Beladen und Entladen (unten/oben getrennt), Bewertung der Abweichung,
// Waagenschritt, Feinwaage
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THRESHOLDS, normalizeThresholds, validateThresholds, classify, deviationSeverity, startLoading, makeEvent, EVENT_TYPES, projectMasterData, thresholdsOf,
} from '../src/core/index.js';
import { renderThresholds } from '../src/app/thresholds-view.js';

test('Vorgaben: Beladen 2 % unter und 5 % über Soll, Entladen je 5 %, Bewertung 1/3/5/7 %, Waage 5 kg, Feinwaage unter 10 kg; TS der Mischung 2 Prozentpunkte, Futtermittel unter 60 %', () => {
  assert.deepEqual(DEFAULT_THRESHOLDS, {
    load: { below: 0.02, above: 0.05 }, unload: { below: 0.05, above: 0.05 },
    grades: { excellent: 0.01, good: 0.03, fair: 0.05, poor: 0.07 }, scaleStepKg: 5, fineScaleLimitKg: 10,
    mixDm: { diff: 0.02, feedLimit: 0.6 },
    refusalControl: { feedings: 3, maxStep: 0.02, suggestAbove: 0.05, suggestAfter: 3 },
    silo: { minAdvanceM: 3, minVolumeShare: 0.1, minDensity: 120, maxDensity: 320 },
  });
  // Fehlende Angaben aus den Vorgaben
  assert.deepEqual(normalizeThresholds({ load: { above: 0.08 } }).load, { below: 0.02, above: 0.08 });
  assert.deepEqual(normalizeThresholds(undefined), DEFAULT_THRESHOLDS);
});

test('validateThresholds: Bereiche und aufsteigende Bewertungsstufen', () => {
  assert.deepEqual(validateThresholds(DEFAULT_THRESHOLDS), []);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, load: { below: -0.01, above: 0.05 } }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, unload: { below: 0.05, above: 0.31 } }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, grades: { excellent: 0.03, good: 0.02, fair: 0.05, poor: 0.07 } }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, scaleStepKg: 0 }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, fineScaleLimitKg: -1 }).length, 1);
  const rc = DEFAULT_THRESHOLDS.refusalControl;
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, refusalControl: { ...rc, feedings: 0 } }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, refusalControl: { ...rc, feedings: 2.5 } }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, silo: { ...DEFAULT_THRESHOLDS.silo, minDensity: 400 } }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, refusalControl: { ...rc, maxStep: 0 } }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, refusalControl: { ...rc, suggestAbove: 0.6 } }).length, 1);
  assert.equal(validateThresholds({ ...DEFAULT_THRESHOLDS, refusalControl: { ...rc, suggestAfter: 0 } }).length, 1);
});

test('classify mit getrennter unterer und oberer Grenze', () => {
  const fixed = { min: 1000, max: 1000 };
  const t = { below: 0.02, above: 0.08 };
  assert.equal(classify(970, fixed, t), 'continue'); // mehr als 2 % darunter
  assert.equal(classify(985, fixed, t), 'completeOrTopUp');
  assert.equal(classify(1070, fixed, t), 'nextOrCorrect'); // bis 8 % darüber
  assert.equal(classify(1090, fixed, t), 'overload');
  // Zahl wie bisher: beide gleich
  assert.equal(classify(1060, fixed, 0.05), 'overload');
});

test('startLoading übernimmt Toleranz, Waagenschritt und Feinwaage-Grenze', () => {
  const s = startLoading({ scaleMode: 'cumulative', tolerance: { below: 0.02, above: 0.08 }, scaleStep: 10, fineScaleLimitKg: 20 });
  assert.deepEqual(s.tolerance, { below: 0.02, above: 0.08 });
  assert.equal(s.scaleStep, 10);
  assert.equal(s.fineScaleLimitKg, 20);
  assert.throws(() => startLoading({ scaleMode: 'cumulative', tolerance: { below: 1.2, above: 0.05 } }));
});

test('deviationSeverity mit eigenen Stufen', () => {
  const grades = { excellent: 0.02, good: 0.04, fair: 0.06, poor: 0.1 };
  assert.equal(deviationSeverity(0.015, grades), 'excellent');
  assert.equal(deviationSeverity(0.05, grades), 'fair');
  assert.equal(deviationSeverity(0.09, grades), 'poor');
  assert.equal(deviationSeverity(0.015), 'good'); // Vorgabe 1 %
});

test('thresholdsOf: aus den Stammdaten (Einstellung „thresholds“), sonst Vorgaben', () => {
  assert.deepEqual(thresholdsOf(projectMasterData([])), DEFAULT_THRESHOLDS);
  const e = makeEvent({ id: '0190e000-0000-7000-8000-000000000001', type: EVENT_TYPES.masterDataChanged, deviceId: 'd', occurredAt: '2026-11-30T08:00:00.000Z', recordedAt: '2026-11-30T08:00:00.000Z',
    payload: { entity: 'setting', entityId: 'thresholds', changes: [{ field: 'load', to: { below: 0.03, above: 0.07 } }, { field: 'scaleStepKg', to: 10 }] } });
  const t = thresholdsOf(projectMasterData([e]));
  assert.deepEqual(t.load, { below: 0.03, above: 0.07 });
  assert.equal(t.scaleStepKg, 10);
  assert.deepEqual(t.unload, DEFAULT_THRESHOLDS.unload);
});

test('Formular: neben „Speichern“ steht „Abbrechen“, die Vorgaben sind ein eigener Knopf', () => {
  const html = renderThresholds(normalizeThresholds(undefined), []);
  const bar = html.slice(html.indexOf('class="form-actions'));
  assert.match(bar, /data-action="back"[^>]*>Abbrechen/);
  assert.ok(!bar.includes('threshold-defaults'));
  assert.match(html, /data-action="threshold-defaults">Vorgaben wiederherstellen/);
});
