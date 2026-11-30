// TS-Gehalt der gefütterten Mischung: berechnet, gemessen, Abweichung und Messerinnerung für die Futtermittel
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, mixDmFraction, validateMixDmMeasurement, mixDmMeasurements, mixDmAlerts, dmReminders, DEFAULT_THRESHOLDS, journalEntries } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0195a000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, at, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'd', occurredAt: at, recordedAt: at, payload });

/** Mischung: Gras 2500 kg (TS 30 %), Schnitzel 900 kg (TS 25 %), Kraftfutter 230 kg (TS 88 %) */
function feeding(at, eventId) {
  const items = [['gras', 2500, 0.3], ['ps', 900, 0.25], ['kf', 230, 0.88]].map(([feedId, fm, dm]) => ({ itemId: `i-${feedId}`, feedId, actualFmKg: fm, actualDmKg: fm * dm }));
  const fm = items.reduce((s, i) => s + i.actualFmKg, 0);
  const dm = items.reduce((s, i) => s + i.actualDmKg, 0);
  return ev(EVENT_TYPES.feedingCompleted, at, {
    groupId: 'kuehe', groupName: 'Laktierende', rationName: 'Winter', hours: 24, animalCount: 60,
    feeds: { gras: { name: 'Gras', dmFraction: 0.3 }, ps: { name: 'Schnitzel', dmFraction: 0.25 }, kf: { name: 'Kraftfutter', dmFraction: 0.88 } },
    items, steps: [], totals: { actualFmKg: fm, actualDmKg: dm },
  }, eventId);
}
const master = {
  feedGroup: { kuehe: { id: 'kuehe', name: 'Laktierende', animalCount: 60 } },
  ration: { r: { id: 'r', groupId: 'kuehe', name: 'Winter', validFrom: '2026-11-01', items: [{ id: 'a', kind: 'feed', feedId: 'gras' }, { id: 'b', kind: 'feed', feedId: 'ps' }, { id: 'c', kind: 'feed', feedId: 'kf' }] } },
  feed: { gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 }, ps: { id: 'ps', name: 'Schnitzel', dmFraction: 0.25 }, kf: { id: 'kf', name: 'Kraftfutter', dmFraction: 0.88 } },
};
const computed = (2500 * 0.3 + 900 * 0.25 + 230 * 0.88) / 3630;

test('mixDmFraction: TS der Mischung aus TM ÷ FM, mit Rest aus dem Wagen', () => {
  const f = feeding('2026-11-30T07:00:00.000Z');
  close(mixDmFraction(f.payload), computed);
  const withRest = { ...f.payload, carriedOver: [{ fmKg: 370, dmFraction: 0.4 }] };
  close(mixDmFraction(withRest), (f.payload.totals.actualDmKg + 148) / 4000);
  assert.equal(mixDmFraction({ totals: { actualFmKg: 0, actualDmKg: 0 } }), null);
});

test('validateMixDmMeasurement: Fütterung, Verfahren, Gewichte wie bei Futtermitteln', () => {
  const f = feeding('2026-11-30T07:00:00.000Z', 'f1');
  const ok = { feedingId: 'f1', method: 'microwave', wetG: 200, dryG: 74, measuredAt: '2026-11-30T09:00:00.000Z' };
  assert.deepEqual(validateMixDmMeasurement(ok, { events: [f], now: '2026-11-30T10:00:00.000Z' }), []);
  assert.ok(validateMixDmMeasurement({ ...ok, feedingId: 'x' }, { events: [f], now: '2026-11-30T10:00:00.000Z' }).length);
  assert.ok(validateMixDmMeasurement({ ...ok, method: 'estimate' }, { events: [f], now: '2026-11-30T10:00:00.000Z' }).length);
  assert.ok(validateMixDmMeasurement({ ...ok, dryG: 250 }, { events: [f], now: '2026-11-30T10:00:00.000Z' }).length);
  assert.deepEqual(validateMixDmMeasurement({ feedingId: 'f1', method: 'lab', dmFraction: 0.37, measuredAt: '2026-11-30T09:00:00.000Z' }, { events: [f], now: '2026-11-30T10:00:00.000Z' }), []);
});

test('mixDmMeasurements: berechnet und gemessen nebeneinander, Abweichung in Prozentpunkten, stornierte zählen nicht', () => {
  const f = feeding('2026-11-30T07:00:00.000Z', 'f1');
  // berechnet ≈ 32,4 %, gemessen 33,5 %: gut 1 Prozentpunkt darüber, im Rahmen
  const m = ev(EVENT_TYPES.mixDmMeasured, '2026-11-30T09:00:00.000Z', { feedingId: 'f1', method: 'lab', dmFraction: 0.335 }, 'm1');
  const [x] = mixDmMeasurements([f, m], DEFAULT_THRESHOLDS);
  assert.equal(x.feedingId, 'f1');
  close(x.computed, computed);
  close(x.measured, 0.335);
  close(x.diff, 0.335 - computed);
  assert.equal(x.exceeds, false);
  const voided = ev(EVENT_TYPES.entryVoided, '2026-11-30T09:30:00.000Z', { eventId: 'm1', reason: 'falsch' });
  assert.equal(mixDmMeasurements([f, m, voided], DEFAULT_THRESHOLDS).length, 0);
});

test('Starke Abweichung: Messerinnerung für die Futtermittel der Fütterung unter 60 % TS, bis sie gemessen sind', () => {
  const f = feeding('2026-11-30T07:00:00.000Z', 'f1');
  // berechnet ≈ 32,4 %, gemessen 36 %: 3,6 Prozentpunkte darüber
  const m = ev(EVENT_TYPES.mixDmMeasured, '2026-11-30T09:00:00.000Z', { feedingId: 'f1', method: 'lab', dmFraction: 0.36 }, 'm1');
  const alerts = mixDmAlerts([f, m], DEFAULT_THRESHOLDS);
  assert.deepEqual(alerts.map((a) => a.feedId).sort(), ['gras', 'ps']);
  close(alerts[0].measured, 0.36);
  const due = dmReminders({ events: [f, m], master, today: '2026-11-30', thresholds: DEFAULT_THRESHOLDS });
  assert.deepEqual(due.map((d) => d.feedId).sort(), ['gras', 'ps']);
  assert.equal(due[0].reason, 'mix');
  // Gras gemessen: Erinnerung nur noch für Schnitzel
  const g = ev(EVENT_TYPES.dmMeasured, '2026-11-30T11:00:00.000Z', { feedId: 'gras', method: 'lab', dmFraction: 0.34, validFrom: '2026-11-30T11:00:00.000Z' });
  assert.deepEqual(mixDmAlerts([f, m, g], DEFAULT_THRESHOLDS).map((a) => a.feedId), ['ps']);
  // Eine spätere Mischungsmessung im Rahmen hebt die Erinnerung auf
  const f2 = feeding('2026-12-01T07:00:00.000Z', 'f2');
  const ok = ev(EVENT_TYPES.mixDmMeasured, '2026-12-01T09:00:00.000Z', { feedingId: 'f2', method: 'lab', dmFraction: computed + 0.01 });
  assert.deepEqual(mixDmAlerts([f, m, f2, ok], DEFAULT_THRESHOLDS), []);
  // Einstellbar: Schwelle 5 Prozentpunkte → keine Erinnerung; Grenze 90 % TS → auch Kraftfutter
  assert.deepEqual(mixDmAlerts([f, m], { ...DEFAULT_THRESHOLDS, mixDm: { diff: 0.05, feedLimit: 0.6 } }), []);
  assert.equal(mixDmAlerts([f, m], { ...DEFAULT_THRESHOLDS, mixDm: { diff: 0.02, feedLimit: 0.9 } }).length, 3);
});

test('Protokoll: Messung der Mischung steht bei den TS-Messungen', () => {
  const m = ev(EVENT_TYPES.mixDmMeasured, '2026-11-30T09:00:00.000Z', { feedingId: 'f1', method: 'lab', dmFraction: 0.33 });
  assert.equal(journalEntries([m])[0].category, 'dm');
});
