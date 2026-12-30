// Mischindex: knappstes ÷ reichlichstes Futtermittel, höchstens möglicher Index durch die Rundung der Waage
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addReading, analysisSeries, buildFeedingCompletedPayload, buildManualFeedingPayload, carryOverGroups, completeStep, evaluateLoading, feedingMixIndex, feedingReport, feedingTargets,
  loadingTargets, loadItemIds, makeEvent, mixIndex, possibleMixIndex, startLoading, summarizeLoading, withPossible,
} from '../src/core/index.js';
import { feeds, lactatingRation, heiferRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
const AT = '2026-12-30T06:00:00.000Z';
let n = 0;
const id = () => `0194c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const items = (/** @type {number[]} */ ratios) => ratios.map((r, i) => ({ itemId: `i${i}`, basis: /** @type {const} */ ('fm'), targetFmKg: 100 * (i + 1), targetDmKg: 40, actualFmKg: 100 * (i + 1) * r, actualDmKg: 40 * r }));
const index = (/** @type {number[]} */ ...r) => mixIndex(items(r))?.index;

test('mixIndex: nur das Verhältnis zählt, die Gesamtmenge nicht', () => {
  close(index(1, 1, 1), 100);
  close(index(1.01, 1.01, 1.01), 100);
  close(index(1.02, 1.02, 1.01), 100 * 1.01 / 1.02);
  close(index(1, 0.9, 1), 90);
  close(index(1, 2, 1), 50); // zu viel zählt so streng wie zu wenig
  assert.equal(index(1, 0, 1), 0);
  assert.equal(index(0, 0), undefined); // nichts geladen
  assert.equal(index(1.1), undefined); // ein Futtermittel ist keine Mischung
});

test('mixIndex nennt das knappste und das reichlichste Futtermittel', () => {
  const m = mixIndex(items([1, 0.95, 1.03]));
  assert.equal(m.low.itemId, 'i1');
  close(m.low.deviation, -0.05);
  assert.equal(m.high.itemId, 'i2');
});

test('mixIndex: freie Kategorie zählt in TM, Positionen ohne Soll und Ballen ohne Abweichung nicht', () => {
  const [a, b, c] = items([1, 1, 1]);
  close(mixIndex([a, { ...b, basis: 'dm', actualFmKg: 1, actualDmKg: 36 }]).index, 90);
  close(mixIndex([a, b, { ...c, targetFmKg: 0 }]).index, 100);
  assert.equal(mixIndex([a, b].map((x) => ({ ...x, deviation: null }))), null);
});

test('mixIndex: angenommener Ausgleich misst am ursprünglichen Plan', () => {
  // Alles um 10 % mehr geladen und das Soll mit angehoben: dieselbe Mischung
  const all = items([1, 1, 1]);
  close(mixIndex(all, { factor: 1.1, itemIds: ['i0', 'i1', 'i2'] }).index, 100);
  // Das vorher geladene Futtermittel bleibt zurück
  close(mixIndex(all, { factor: 1.1, itemIds: ['i1', 'i2'] }).index, 100 / 1.1);
});

test('possibleMixIndex: Referenzration mit 5-kg-Stufen, Feinwaage genau', () => {
  const t = [{ itemId: 'fhk', fmKg: 3.498 }, { itemId: 'gras', fmKg: 2499.48 }, { itemId: 'ps', fmKg: 890.4 }, { itemId: 'af', fmKg: 231.08 }];
  const order = ['gras', 'fhk', 'gras', 'ps', 'af'];
  // Additionswaage: 2500, 890, 230
  close(possibleMixIndex(t, order, { scaleMode: 'perStep', scaleStepKg: 5 }).index, 100 * (230 / 231.08) / (2500 / 2499.48));
  // Gesamtgewicht: die Feinwaage-Menge verschiebt die Stände; gerundet wird der Stand, nicht die Menge
  const m = possibleMixIndex(t, order, { scaleMode: 'cumulative', startReading: 0, scaleStepKg: 5 });
  assert.ok(m.index > 98 && m.index < 100);
  // Kleiner Posten: 10 statt 12 kg
  close(possibleMixIndex([{ itemId: 'a', fmKg: 1000 }, { itemId: 'b', fmKg: 12 }], ['a', 'b'], { scaleMode: 'perStep', scaleStepKg: 5 }).index, 100 * 10 / 12);
});

test('possibleMixIndex stimmt mit einer Beladung genau nach der Anzeige überein', () => {
  const ration = lactatingRation();
  const targets = feedingTargets(ration, feeds, { animalCount: 57, refusalAllowance: 0.03 });
  for (const scaleMode of /** @type {const} */ (['cumulative', 'perStep'])) {
    let s = startLoading({ scaleMode, scaleStep: 5 });
    for (const step of ration.sequence.steps.filter((x) => x.kind === 'load')) {
      const e = /** @type {any} */ (evaluateLoading(s, ration, feeds, targets).steps.find((x) => x.stepId === step.id));
      const kg = e.loadUntil.fmKg ?? e.loadUntil.maxFmKg;
      s = completeStep(addReading(s, ration, e.fineScale ? { id: id(), stepId: step.id, kind: 'direct', value: e.target.fmKg, at: AT } : { id: id(), stepId: step.id, value: Math.round(kg / 5) * 5, at: AT }), ration, step.id, AT);
    }
    const sum = summarizeLoading(evaluateLoading(s, ration, feeds, targets), targets);
    close(possibleMixIndex(targets.items, loadItemIds(ration), { scaleMode, scaleStepKg: 5 }).index, mixIndex(/** @type {any} */ (sum.items)).index, scaleMode === 'cumulative' ? 1e-6 : 0.3);
  }
});

test('withPossible: der mögliche Index ist nie kleiner als der erreichte', () => {
  const reached = mixIndex(items([1, 1]));
  assert.equal(withPossible(reached, mixIndex(items([1, 0.9]))).possible, 100);
  assert.equal(withPossible(reached, null).possible, undefined);
});

/** Gespeicherte Fütterung: jedes Futtermittel mit Faktor geladen @param {any} ration @param {number} factor @param {Record<string, number>} [other] @param {any} [adjust] */
function saved(ration, factor, other = {}, adjust) {
  const setup = { animalCount: 60, refusalAllowance: 0, hours: 24, scaleMode: /** @type {const} */ ('perStep') };
  const targets = feedingTargets(ration, feeds, setup);
  let s = startLoading({ scaleMode: 'perStep', scaleStep: 5 });
  for (const step of ration.sequence.steps) s = completeStep(addReading(s, ration, { id: id(), stepId: step.id, value: targets.items.find((i) => i.itemId === step.itemId).fmKg * (other[step.itemId] ?? factor), at: AT }), ration, step.id, AT);
  if (adjust) s = /** @type {any} */ ({ ...s, adjust });
  return { payload: buildFeedingCompletedPayload({ ration, feedsById: feeds, setup, session: s, startedAt: AT, completedAt: AT }), session: s, targets };
}
const plain = () => {
  const r = /** @type {any} */ (lactatingRation());
  return { ...r, sequence: { steps: ['i-gras', 'i-ps', 'i-af', 'i-fhk'].map((x) => ({ id: `s-${x}`, kind: 'load', itemId: x, quantity: { type: 'fixed' } })) } };
};

test('feedingMixIndex: gespeicherte Fütterung mit Waagenstufe, ältere ohne möglichen Index', () => {
  const { payload } = saved(plain(), 1.02, { 'i-ps': 1.01 });
  const m = feedingMixIndex(payload);
  close(m.index, 100 * 1.01 / 1.02);
  assert.equal(payload.scaleStepKg, 5);
  assert.ok(m.possible >= m.index);
  const { scaleStepKg: _x, ...old } = payload;
  assert.equal(feedingMixIndex(old).possible, undefined);
  close(feedingMixIndex(old).index, m.index);
});

test('feedingMixIndex mit Ausgleich: gespeichert wie in der Übersicht vor dem Speichern', () => {
  const ration = plain();
  const { payload, session, targets } = saved(ration, 1.1, {}, { stepId: 's-i-gras', at: AT });
  close(feedingMixIndex(payload).index, 100);
  const lt = loadingTargets(session, ration, feeds, targets);
  close(mixIndex(/** @type {any} */ (summarizeLoading(evaluateLoading(session, ration, feeds, lt), lt).items), lt.adjustment).index, 100);
});

test('Nachgetragen: ohne Waagenstufe kein möglicher Index; eine Korrektur behält die des Originals', () => {
  const ration = heiferRation();
  const p = buildManualFeedingPayload({ ration, feedsById: feeds, setup: { animalCount: 30, refusalAllowance: 0, hours: 24 }, amounts: { r1: { ballen: 750 }, r2: 20 }, completedAt: AT, newId: id });
  const m = feedingMixIndex(p);
  close(m.index, 80); // 750 kg × 40 % = 300 kg TM wie geplant, Stroh 20 statt 25 kg
  assert.equal(m.possible, undefined);
  assert.ok(feedingMixIndex(carryOverGroups({ scaleStepKg: 5, fineScaleLimitKg: 10 }, p)).possible > 90);
});

test('Auswertung und Diagramm: Mittel der Mischindizes', () => {
  const events = [saved(plain(), 1).payload, saved(plain(), 1, { 'i-ps': 0.9 }).payload].map((payload, i) => makeEvent({ id: id(), type: 'feeding.completed', deviceId: 'd', occurredAt: `2026-12-30T0${6 + i}:00:00.000Z`, recordedAt: AT, payload }));
  close(feedingReport(events, { from: '2026-12-30', to: '2026-12-30', feeds }).accuracy.meanMixIndex, 95);
  assert.equal(feedingReport([], { from: '2026-12-30', to: '2026-12-30', feeds }).accuracy.meanMixIndex, null);
  const r = analysisSeries(events, { from: '2026-12-30', to: '2026-12-30', granularity: 'day', series: [{ metric: 'mixIndex' }], feeds, storages: {} });
  close(r.series[0].values[0], 95);
});
