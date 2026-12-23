// Auswertungen über einen Zeitraum
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startLoading, addReading, completeStep, startTimer, stopTimer, buildFeedingCompletedPayload,
  makeEvent, EVENT_TYPES, feedingReport, deviationSeverity, mainGroupDmPerAnimalDay,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0190d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });

/** Referenzfall vom 09.10.26 (Ist 3634,55 kg FM) als gespeicherte Fütterung */
function referenceFeeding(occurredAt, { animalCount = 60, hours = 24, ps = 885 } = {}) {
  const ration = lactatingRation();
  const t = (s) => occurredAt.replace(/:00\.000Z$/, `:${String(s).padStart(2, '0')}.000Z`);
  let s = startLoading({ scaleMode: 'perStep' });
  s = completeStep(addReading(s, ration, { id: id(), value: 640, at: t(1) }), ration, 's1', t(2));
  s = completeStep(addReading(s, ration, { id: id(), kind: 'direct', value: 3.55, at: t(3) }), ration, 's2', t(4));
  s = completeStep(addReading(s, ration, { id: id(), value: 1871, at: t(5) }), ration, 's3', t(6));
  s = completeStep(addReading(s, ration, { id: id(), value: ps, at: t(7) }), ration, 's4', t(8));
  s = completeStep(addReading(s, ration, { id: id(), value: 235, at: t(9) }), ration, 's5', t(10));
  s = completeStep(s, ration, 's6', t(11));
  s = stopTimer(startTimer(s, ration, 's7', t(12)), ration, 's7', t(13));
  const payload = buildFeedingCompletedPayload({ ration, feedsById: feeds, groupName: 'Laktierende', session: s, startedAt: t(0), completedAt: t(14),
    setup: { animalCount, refusalAllowance: 0.06, hours, scaleMode: 'perStep', startReading: 0 } });
  return ev(EVENT_TYPES.feedingCompleted, occurredAt, payload);
}

const DM_REF = 3.55 * 0.9 + 2511 * 0.285 + 885 * 0.22 + 235 * 0.88;

test('deviationSeverity: Farbstufen der Abweichung nach Betrag', () => {
  assert.equal(deviationSeverity(0), 'excellent');
  assert.equal(deviationSeverity(-0.0099), 'excellent');
  assert.equal(deviationSeverity(0.01), 'good');
  assert.equal(deviationSeverity(-0.03), 'good');
  assert.equal(deviationSeverity(0.0301), 'fair');
  assert.equal(deviationSeverity(0.05), 'fair');
  assert.equal(deviationSeverity(-0.06), 'poor');
  assert.equal(deviationSeverity(0.07), 'poor');
  assert.equal(deviationSeverity(0.0701), 'bad');
  assert.equal(deviationSeverity(null), 'none');
});

test('feedingReport: Mengen je Futtermittel in FM und TM mit dem TS-Gehalt der Fütterung', () => {
  const events = [referenceFeeding('2026-10-09T05:00:00.000Z'), referenceFeeding('2026-10-10T05:00:00.000Z')];
  const r = feedingReport(events, { from: '2026-10-09', to: '2026-10-10' });
  assert.equal(r.feedingCount, 2);
  close(r.totals.fmKg, 2 * 3634.55);
  close(r.totals.dmKg, 2 * DM_REF);
  close(r.byFeed.gras2.fmKg, 2 * 2511);
  close(r.byFeed.gras2.dmKg, 2 * 2511 * 0.285);
  assert.equal(r.byFeed.gras2.name, 'Gras 2. Schnitt');
  close(r.byFeed.fhk.fmKg, 7.1);
  // Anteil an der TM
  close(r.byFeed.gras2.dmShare, (2511 * 0.285) / DM_REF);
});

test('feedingReport: Zeitraum nach Tag in Europe/Berlin, stornierte Fütterungen zählen nicht', () => {
  const late = referenceFeeding('2026-10-09T22:30:00.000Z'); // in Berlin schon der 10.10.
  const voided = referenceFeeding('2026-10-10T05:00:00.000Z');
  const events = [referenceFeeding('2026-10-08T05:00:00.000Z'), late, voided, ev(EVENT_TYPES.feedingVoided, '2026-10-10T06:00:00.000Z', { feedingId: voided.id })];
  const r = feedingReport(events, { from: '2026-10-10', to: '2026-10-10' });
  assert.equal(r.feedingCount, 1);
  assert.deepEqual(r.days.map((d) => d.date), ['2026-10-10']);
  close(r.days[0].fmKg, 3634.55);
});

test('feedingReport: Tage ohne Fütterung erscheinen mit 0 in der Tagesreihe', () => {
  const r = feedingReport([referenceFeeding('2026-10-09T05:00:00.000Z')], { from: '2026-10-08', to: '2026-10-10' });
  assert.deepEqual(r.days.map((d) => [d.date, Math.round(d.fmKg)]), [['2026-10-08', 0], ['2026-10-09', 3635], ['2026-10-10', 0]]);
});

test('feedingReport: vorgelegte TM je Tier und Tag über Tiertage (Tierzahl × Stunden / 24)', () => {
  const events = [referenceFeeding('2026-10-09T05:00:00.000Z'), referenceFeeding('2026-10-10T05:00:00.000Z', { animalCount: 60, hours: 36 })];
  const r = feedingReport(events, { from: '2026-10-09', to: '2026-10-10' });
  const g = r.byGroup['g-lakt'];
  assert.equal(g.name, 'Laktierende');
  assert.equal(g.feedingCount, 2);
  close(g.animalDays, 60 + 90);
  close(g.dmPerAnimalDay, (2 * DM_REF) / 150);
  close(g.fmPerAnimalDay, (2 * 3634.55) / 150);
});

test('feedingReport: Mischgenauigkeit als mittlere absolute Abweichung, gesamt und je Futtermittel', () => {
  const a = referenceFeeding('2026-10-09T05:00:00.000Z'); // PS 885 statt 890,4
  const b = referenceFeeding('2026-10-10T05:00:00.000Z', { ps: 935 }); // PS deutlich darüber
  const r = feedingReport([a, b], { from: '2026-10-09', to: '2026-10-10' });
  const devA = a.payload.totals.deviationFm;
  const devB = b.payload.totals.deviationFm;
  close(r.accuracy.meanAbsDeviationFm, (Math.abs(devA) + Math.abs(devB)) / 2);
  close(r.accuracy.maxAbsDeviationFm, Math.max(Math.abs(devA), Math.abs(devB)));
  const target = 840 * 1.06;
  close(r.accuracy.byFeed.ps.meanAbsDeviation, (Math.abs(885 / target - 1) + Math.abs(935 / target - 1)) / 2);
  // Verteilung nach Farbstufen (je Fütterung, gesamt FM)
  const counts = Object.values(r.accuracy.severityCounts).reduce((s, x) => s + x, 0);
  assert.equal(counts, 2);
});

test('feedingReport: Fütterung mit freier Kategorie wird in TM bewertet, ihre FM-Abweichung zählt nicht', () => {
  const a = referenceFeeding('2026-10-09T05:00:00.000Z');
  const free = referenceFeeding('2026-10-10T05:00:00.000Z');
  const p = free.payload;
  const b = { ...free, payload: { ...p, items: [{ ...p.items[0], basis: 'dm' }, ...p.items.slice(1)], totals: { ...p.totals, deviationFm: 0.175, deviationDm: 0.028 } } };
  const r = feedingReport([a, b], { from: '2026-10-09', to: '2026-10-10' });
  close(r.accuracy.meanAbsDeviationFm, Math.abs(a.payload.totals.deviationFm));
  close(r.accuracy.maxAbsDeviationFm, Math.abs(a.payload.totals.deviationFm));
  close(r.accuracy.meanAbsDeviationDm, (Math.abs(a.payload.totals.deviationDm) + 0.028) / 2);
  assert.equal(r.accuracy.severityCounts.bad, 0);
  assert.equal(r.accuracy.severityCounts.good, 1);
});

test('feedingReport: Filter nach Gruppe', () => {
  const r = feedingReport([referenceFeeding('2026-10-09T05:00:00.000Z')], { from: '2026-10-09', to: '2026-10-09', groupId: 'andere' });
  assert.equal(r.feedingCount, 0);
  assert.equal(r.accuracy.meanAbsDeviationFm, null);
  assert.equal(r.totals.fmKg, 0);
});

test('feedingReport: Verluste aus Verwurf und Inventurdifferenzen im Zeitraum', () => {
  const batch = ev(EVENT_TYPES.batchStored, '2026-06-01T10:00:00.000Z', { feedId: 'gras2', storageId: 'fs1', fmKg: 100000 });
  const voidedDiscard = ev(EVENT_TYPES.discardRecorded, '2026-10-09T08:00:00.000Z', { batchId: batch.id, feedId: 'gras2', fmKg: 999, reason: 'Schimmel' });
  const events = [
    batch,
    ev(EVENT_TYPES.discardRecorded, '2026-10-09T08:00:00.000Z', { batchId: batch.id, feedId: 'gras2', fmKg: 50, reason: 'Schimmel' }),
    ev(EVENT_TYPES.discardRecorded, '2026-10-10T08:00:00.000Z', { batchId: batch.id, feedId: 'gras2', fmKg: 25, reason: 'Nacherwärmung' }),
    ev(EVENT_TYPES.discardRecorded, '2026-09-01T08:00:00.000Z', { batchId: batch.id, feedId: 'gras2', fmKg: 10, reason: 'Schimmel' }),
    voidedDiscard,
    ev(EVENT_TYPES.entryVoided, '2026-10-09T09:00:00.000Z', { eventId: voidedDiscard.id }),
    ev(EVENT_TYPES.inventoryCounted, '2026-10-10T12:00:00.000Z', { batchId: batch.id, fmKg: 99000 }),
  ];
  const r = feedingReport(events, { from: '2026-10-09', to: '2026-10-10' });
  close(r.losses.discardFmKg, 75);
  close(r.losses.byFeed.gras2.discardFmKg, 75);
  assert.deepEqual(r.losses.byReason, { Schimmel: 50, Nacherwärmung: 25 });
  // Inventur: berechnet 100000 − 10 − 50 − 25 = 99915, gezählt 99000
  close(r.losses.inventoryDiffFmKg, 99000 - 99915);
  close(r.losses.byFeed.gras2.inventoryDiffFmKg, -915);
});

test('periodPreset: Zeiträume zum Datum', async () => {
  const { periodPreset } = await import('../src/core/index.js');
  assert.deepEqual(periodPreset('7d', '2026-11-28'), { from: '2026-11-22', to: '2026-11-28' });
  assert.deepEqual(periodPreset('14d', '2026-11-28'), { from: '2026-11-15', to: '2026-11-28' });
  assert.deepEqual(periodPreset('30d', '2026-11-28'), { from: '2026-10-30', to: '2026-11-28' });
  assert.deepEqual(periodPreset('month', '2026-11-28'), { from: '2026-11-01', to: '2026-11-28' });
  assert.deepEqual(periodPreset('lastMonth', '2026-11-28'), { from: '2026-10-01', to: '2026-10-31' });
  assert.deepEqual(periodPreset('lastMonth', '2026-03-15'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(periodPreset('lastMonth', '2026-01-10'), { from: '2025-12-01', to: '2025-12-31' });
  assert.deepEqual(periodPreset('year', '2026-11-28'), { from: '2026-01-01', to: '2026-11-28' });
  assert.throws(() => periodPreset('x', '2026-11-28'), /Zeitraum/);
});

test('perAnimalDay: Menge je Tier und Tag aus Tierzahl und Stunden', async () => {
  const { perAnimalDay } = await import('../src/core/index.js');
  close(perAnimalDay(1115, { animalCount: 60, hours: 24 }), 1115 / 60);
  close(perAnimalDay(1672.5, { animalCount: 60, hours: 36 }), 1115 / 60);
  assert.equal(perAnimalDay(100, { animalCount: 0, hours: 24 }), null);
});

test('feedingReport: Tagesreihe mit Tiertagen und TM je Tier und Tag', () => {
  const r = feedingReport([referenceFeeding('2026-10-09T05:00:00.000Z'), referenceFeeding('2026-10-10T05:00:00.000Z', { animalCount: 60, hours: 36 })], { from: '2026-10-09', to: '2026-10-11', groupId: 'g-lakt' });
  close(r.days[0].animalDays, 60);
  close(r.days[0].dmPerAnimalDay, DM_REF / 60);
  close(r.days[1].animalDays, 90);
  assert.equal(r.days[2].dmPerAnimalDay, null);
  // je Futtermittel TM je Tier und Tag über alle Tiertage
  close(r.byFeed.gras2.dmPerAnimalDay, (2 * 2511 * 0.285) / 150);
});

test('mainGroupDmPerAnimalDay: nur der Anteil der Hauptgruppe zählt (Mitfüttern mit Entladen)', () => {
  // Mengen wie bei einer Fütterung mit Kälbern und Rindern jung: 3650 kg FM, 1163,95 kg TM, 63 Tiere, 23 h
  const p = {
    groupId: 'lakt', animalCount: 63, hours: 23,
    totals: { actualFmKg: 3650, actualDmKg: 1163.95 },
    groups: [{ groupId: 'lakt', animalCount: 63, targetFmKg: 3386.5 }, { groupId: 'kalb', animalCount: 10, targetFmKg: 104.5 }, { groupId: 'jung', animalCount: 7, targetFmKg: 149.1 }],
    unloads: [{ groupId: 'kalb', fmKg: 105 }, { groupId: 'lakt', fmKg: 3395 }, { groupId: 'jung', fmKg: 150 }],
  };
  // 1163,95 × 3395/3650 ÷ (63 × 23/24) = 17,93 kg, nicht 19,28 kg (die ganze Mischung)
  close(mainGroupDmPerAnimalDay(p), (1163.95 * 3395 / 3650) / (63 * 23 / 24));
  // Ohne mitgefütterte Gruppen: die ganze Mischung, ein übernommener Rest zählt mit
  close(mainGroupDmPerAnimalDay({ groupId: 'lakt', animalCount: 60, hours: 24, totals: { actualFmKg: 3000, actualDmKg: 900 }, carriedOver: [{ fmKg: 100, dmFraction: 0.3 }] }), 930 / 60);
  // Offene Vorlage nach Bedarf und Fütterung ohne Tiere
  assert.equal(mainGroupDmPerAnimalDay({ groupId: 'x', animalCount: 5, hours: null, totals: { actualFmKg: 100, actualDmKg: 30 } }), null);
  assert.equal(mainGroupDmPerAnimalDay({ groupId: 'x', animalCount: 0, hours: 24, totals: { actualFmKg: 100, actualDmKg: 30 } }), null);
});
