// Richtwerte für Trockensteher (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dryCalciumMax, dryGuide, dryHints, validateFeedGroup } from '../src/core/index.js';
import { renderGroupForm } from '../src/app/masterdata-view.js';
import { renderRationNutrition } from '../src/app/ration-nutrition.js';

const good = { me: 10, sidP: 98, rmd: 0.5, cp: 135, andfom: 450, fibreFeedNdf: 400, rumenStarchSugar: 130, sugar: 50, fat: 30, ca: 5, p: 3.5, mg: 3, na: 1.5, k: 13, dcab: 120 };
const ration = (more = {}, dmKg = 13, missing = {}) => /** @type {any} */ ({ dmKg, fan: 2, perKg: { ...good, ...more }, rmdMin: -1.5, missing, unknown: [], uncorrected: [], meMj: 130, sidPG: 1200 });
const keys = (r, phase = 'single', kg = 650) => dryHints(r, /** @type {any} */ (phase), kg).map((h) => `${h.key}:${h.kind}`);

test('Passende Ration ohne Hinweis, laktierende Ration ist zu energiereich', () => {
  assert.deepEqual(keys(ration()), []);
  assert.deepEqual(keys(ration({ me: 11.3, andfom: 360, k: 18, fat: 42 })), ['fat:high', 'k:high', 'me:high', 'andfom:low']);
});

test('Phasen unterscheiden sich', () => {
  assert.deepEqual(keys(ration(), 'early'), ['me:high']);
  assert.deepEqual(keys(ration({ me: 9.5, sidP: 90 }), 'early'), []);
  assert.deepEqual(keys(ration({ me: 9.5, sidP: 90 }), 'close'), ['me:low', 'sidP:low']);
  assert.deepEqual(keys(ration({ me: 9.5, dcab: 300, ca: 8 }), 'early'), [], 'DCAB und Kalzium erst in der Vorbereitung begrenzt');
  assert.deepEqual(keys(ration({ dcab: 300, ca: 8 }), 'close'), ['ca:high', 'dcab:high']);
});

test('Kalzium-Obergrenze nach der DCAB, Futteraufnahme nach dem Gewicht, fehlende Mineralstoffwerte', () => {
  assert.deepEqual([undefined, 300, 200, 150, 50, 0, -1, -100, -150].map(dryCalciumMax), [6, 6, 6, 7, 9, 9, 12, 12, 14]);
  assert.deepEqual(keys(ration({ ca: 6.5 })), []);
  assert.deepEqual(keys(ration({ ca: 6.5, dcab: undefined })), ['ca:high']);
  assert.deepEqual(keys(ration({}, 11)), ['dm:low']);
  assert.deepEqual(keys(ration({}, 11), 'single', 600), []);
  assert.deepEqual(keys(ration({ mg: 1.5 }, 13, { mg: ['Mineral'] })), []);
  assert.deepEqual(dryGuide(ration(), 'close', 700).rmd, { min: -1.5, max: 1 });
});

test('Gruppe: Trockensteher oder laktierend, Auswahl im Formular', () => {
  const g = /** @type {any} */ ({ id: 'a', name: 'T', animalCount: 5 });
  assert.deepEqual(validateFeedGroup({ ...g, dryPhase: 'close' }, {}), []);
  assert.equal(validateFeedGroup({ ...g, dryPhase: 'close', lactating: true }, {}).length, 1);
  assert.equal(validateFeedGroup({ ...g, dryPhase: 'x' }, {}).length, 1);
  assert.match(renderGroupForm({ ...g, dryPhase: 'close' }, { isNew: false, problems: [] }), /value="close" selected/);
});

test('Anzeige: Richtwerte der Phase, ohne Phase keine', () => {
  const cow = { bodyMassKg: 650, fatPercent: 4, proteinPercent: 3.4, assumed: false };
  const info = { cow, lactating: false, groupId: 'g', groupName: 'Trockene', bodyMassKnown: true };
  const html = renderRationNutrition(ration({ k: 20 }), { ...info, dryPhase: 'close' });
  assert.match(html, /Energie \(ME\)<br><span class="muted small">Richtwert 9,7 bis 10,4 MJ/);
  assert.match(html, /Außerhalb der Richtwerte: Kalium zu hoch\./);
  assert.match(renderRationNutrition(ration(), { ...info, dryPhase: 'single' }), /Alle bekannten Werte liegen darin/);
  assert.ok(!renderRationNutrition(ration(), info).includes('Richtwert'));
});
