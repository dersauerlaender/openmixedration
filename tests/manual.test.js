// Nachtragen und Korrigieren von Fütterungen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManualFeedingPayload, validateManualFeeding, effectiveFeedings, feedingHistory, makeEvent, EVENT_TYPES,
  computeStock, feedingReport, feedingTargets, stepTargets,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const newId = () => `0192a000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, recordedAt = occurredAt, id = newId()) => makeEvent({ id, type, deviceId: 'dev', occurredAt, recordedAt, payload });
const setup = { animalCount: 60, refusalAllowance: 0.06, hours: 24 };
/** Referenzfall vom 09.10.26 je Ladeschritt */
const reference = { s1: 640, s2: 3.55, s3: 1871, s4: 885, s5: 235 };

test('buildManualFeedingPayload: Ist je Schritt ergibt dieselbe Bilanz wie die Erfassung je Schaufel', () => {
  const at = '2026-10-09T05:00:00.000Z';
  const p = buildManualFeedingPayload({ ration: lactatingRation(), feedsById: feeds, groupName: 'Laktierende', setup, amounts: reference, completedAt: at, newId });
  close(p.totals.actualFmKg, 3634.55);
  close(p.totals.targetFmKg, 3419.3 * 1.06);
  close(p.items.find((i) => i.feedId === 'gras2').actualFmKg, 2511);
  assert.equal(p.manual, true);
  assert.equal(p.completedAt, at);
  assert.equal(p.scaleMode, 'perStep');
  // Anweisung und Zeitschritt gelten als erledigt
  assert.equal(p.steps.filter((s) => s.kind !== 'load').length, 2);
  // Ein Schritt ohne Menge zählt als 0 kg
  const missing = buildManualFeedingPayload({ ration: lactatingRation(), feedsById: feeds, setup, amounts: { ...reference, s5: undefined }, completedAt: at, newId });
  close(missing.items.find((i) => i.feedId === 'af').actualFmKg, 0);
});

test('stepTargets im Formular: der Rest-Schritt richtet sich nach dem eingetragenen ersten Teil', () => {
  const ration = lactatingRation();
  const t = feedingTargets(ration, feeds, setup);
  const s3 = stepTargets(ration, t, { s1: 640 }).find((x) => x.stepId === 's3');
  close(s3.fmKg, 2358 * 1.06 - 640);
});

test('validateManualFeeding: keine Zukunft, Mengen nicht negativ, mindestens eine Menge', () => {
  const ration = lactatingRation();
  const now = '2026-11-28T14:00:00.000Z';
  assert.deepEqual(validateManualFeeding({ ration, amounts: reference, completedAt: '2026-11-27T05:00:00.000Z', now, setup }), []);
  assert.match(validateManualFeeding({ ration, amounts: reference, completedAt: '2026-11-28T15:00:00.000Z', now, setup }).join(), /Zukunft/);
  assert.match(validateManualFeeding({ ration, amounts: { ...reference, s4: -5 }, completedAt: '2026-11-27T05:00:00.000Z', now, setup }).join(), /Schritt 4/);
  assert.match(validateManualFeeding({ ration, amounts: {}, completedAt: '2026-11-27T05:00:00.000Z', now, setup }).join(), /mindestens/);
  assert.match(validateManualFeeding({ ration, amounts: reference, completedAt: 'gestern', now, setup }).join(), /Zeitpunkt/);
  assert.match(validateManualFeeding({ ration, amounts: reference, completedAt: '2026-11-27T05:00:00.000Z', now, setup: { ...setup, animalCount: 0 } }).join(), /Tierzahl/);
  assert.match(validateManualFeeding({ ration, amounts: reference, completedAt: '2026-11-27T05:00:00.000Z', now, setup: { ...setup, hours: 0 } }).join(), /Stunden/);
});

function scenario() {
  const original = ev(EVENT_TYPES.feedingCompleted, '2026-10-09T05:00:00.000Z',
    buildManualFeedingPayload({ ration: lactatingRation(), feedsById: feeds, groupName: 'Laktierende', setup, amounts: reference, completedAt: '2026-10-09T05:00:00.000Z', newId }));
  const replacement = buildManualFeedingPayload({ ration: lactatingRation(), feedsById: feeds, groupName: 'Laktierende', setup, amounts: { ...reference, s4: 1885 }, completedAt: '2026-10-09T05:30:00.000Z', newId });
  const correction = ev(EVENT_TYPES.feedingCorrected, '2026-10-09T05:30:00.000Z', { feedingId: original.id, reason: 'Pressschnitzel doppelt geladen', replacement }, '2026-10-10T08:00:00.000Z');
  return { original, correction };
}

test('effectiveFeedings: die letzte Korrektur gilt, das Original bleibt erhalten', () => {
  const { original, correction } = scenario();
  const later = ev(EVENT_TYPES.feedingCorrected, '2026-10-09T05:30:00.000Z',
    { feedingId: original.id, reason: 'doch 985', replacement: { ...correction.payload.replacement, marker: 2 } }, '2026-10-11T08:00:00.000Z');
  const list = effectiveFeedings([later, original, correction]);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, original.id);
  assert.equal(list[0].payload.marker, 2);
  assert.equal(list[0].occurredAt, '2026-10-09T05:30:00.000Z');
  assert.equal(list[0].original, original);
  assert.deepEqual(list[0].corrections.map((c) => c.payload.reason), ['Pressschnitzel doppelt geladen', 'doch 985']);
});

test('Historie zeigt die korrigierte Fassung, stornierte Fütterungen bleiben storniert', () => {
  const { original, correction } = scenario();
  const h = feedingHistory([original, correction]);
  assert.equal(h.length, 1);
  assert.equal(h[0].event.id, original.id);
  close(h[0].payload.totals.actualFmKg, 3634.55 + 1000);
  assert.equal(h[0].corrections.length, 1);
  const voided = feedingHistory([original, correction, ev(EVENT_TYPES.feedingVoided, '2026-10-12T08:00:00.000Z', { feedingId: original.id })]);
  assert.ok(voided[0].voided);
});

test('Lager und Auswertung rechnen mit der korrigierten Fassung', () => {
  const { original, correction } = scenario();
  const batch = ev(EVENT_TYPES.batchStored, '2026-09-01T10:00:00.000Z', { feedId: 'ps', storageId: 'fs1', fmKg: 10000 });
  const stock = computeStock([batch, original, correction], { feeds, storages: {}, asOf: '2026-10-20T00:00:00.000Z' });
  close(stock.batches[batch.id].fedFmKg, 1885);
  const r = feedingReport([original, correction], { from: '2026-10-09', to: '2026-10-09' });
  assert.equal(r.feedingCount, 1);
  close(r.byFeed.ps.fmKg, 1885);
});

test('validateManualFeeding: eine Korrektur braucht einen Grund', () => {
  const base = { ration: lactatingRation(), amounts: reference, completedAt: '2026-11-27T05:00:00.000Z', now: '2026-11-28T14:00:00.000Z', setup };
  assert.match(validateManualFeeding({ ...base, correction: true, reason: '  ' }).join(), /Grund/);
  assert.deepEqual(validateManualFeeding({ ...base, correction: true, reason: 'falsch eingetippt' }), []);
});
