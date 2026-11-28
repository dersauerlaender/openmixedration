import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedingTargets, stepTargets, validateSequence } from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);

test('Beladereihenfolge der Laktierenden ist gültig', () => {
  const r = validateSequence(lactatingRation());
  assert.equal(r.valid, true, r.errors.join('; '));
});

test('Aufgeteilte Grassilage: Rest richtet sich nach dem Ist des ersten Schritts', () => {
  const ration = lactatingRation();
  const targets = feedingTargets(ration, feeds, { animalCount: 60 });
  const steps = stepTargets(ration, targets, { s1: 640 });
  const s1 = steps.find((s) => s.stepId === 's1');
  const s3 = steps.find((s) => s.stepId === 's3');
  assert.equal(s1?.type, 'range');
  assert.equal(s1?.minFmKg, 500);
  assert.equal(s1?.maxFmKg, 700);
  assert.equal(s3?.type, 'remainder');
  close(s3?.fmKg ?? NaN, 2358 * 1.06 - 640, 1e-9); // 1859,48 kg
});

test('Ohne Ist im ersten Schritt rechnet der Rest mit der Mitte des Bereichs', () => {
  const ration = lactatingRation();
  const targets = feedingTargets(ration, feeds, { animalCount: 60 });
  const s3 = stepTargets(ration, targets).find((s) => s.stepId === 's3');
  close(s3?.fmKg ?? NaN, 2358 * 1.06 - 600, 1e-9);
});

test('Nur Ladeschritte bekommen ein Soll; feste Schritte ohne Menge erhalten die ganze Position', () => {
  const ration = lactatingRation();
  const targets = feedingTargets(ration, feeds, { animalCount: 60 });
  const steps = stepTargets(ration, targets, { s1: 640 });
  assert.deepEqual(steps.map((s) => s.stepId), ['s1', 's2', 's3', 's4', 's5']);
  close(steps[3].fmKg ?? NaN, 840 * 1.06);
});

test('"Rest" an erster Stelle ist ungültig', () => {
  const ration = lactatingRation();
  ration.sequence.steps[0] = { kind: 'load', id: 's1', itemId: 'i-gras', quantity: { type: 'remainder' } };
  ration.sequence.steps[2] = { kind: 'load', id: 's3', itemId: 'i-gras', quantity: { type: 'fixed', fmKg: 800 } };
  const r = validateSequence(ration);
  assert.equal(r.valid, false);
  assert.match(r.errors.join(' '), /Rest/);
});

test('Eine Position ohne Ladeschritt ist ungültig', () => {
  const ration = lactatingRation();
  ration.sequence.steps = ration.sequence.steps.filter((s) => s.id !== 's4');
  const r = validateSequence(ration);
  assert.equal(r.valid, false);
  assert.match(r.errors.join(' '), /i-ps/);
});
