// Ursprungswert des TS-Gehalts (letzter Wert, der keine Schätzung ist) und Hinweis auf geschätzten TS
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dmBase, dmEstimate, dmReminders, dmStatus, loadingDmEstimate, computeStock, makeEvent, validateDmMeasurement, EVENT_TYPES } from '../src/core/index.js';

let n = 0;
const at = (day, time = '06:00:00') => `2026-12-${String(day).padStart(2, '0')}T${time}.000Z`;
const ev = (type, occurredAt, payload, id = `0195d000-0000-7000-8000-${String(++n).padStart(12, '0')}`) => makeEvent({ id, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const dm = (t, to, from) => ev(EVENT_TYPES.masterDataChanged, t, { entity: 'feed', entityId: 'g', changes: [{ field: 'dmFraction', from, to }] });
const measured = (t, dmFraction, method = 'microwave', extra = {}) => ev(EVENT_TYPES.dmMeasured, t, { feedId: 'g', method, dmFraction, validFrom: t, ...extra });
const estimate = (day, value, reason = 'rain') => [measured(at(day, '06:41:00'), value, 'estimate', { reason }), dm(at(day, '06:41:37'), value)];
const batch = (day, dmFraction, storageId = 's1') => ({ storedAt: at(day), storageId, dmFraction });
const feed = (dmFraction) => ({ id: 'g', dmFraction });
const start = dm(at(1, '05:00:00'), 0.3);

test('Ursprung ist der TS bei der Einlagerung, auch nach mehreren Schätzungen und unmarkierten Änderungen', () => {
  const events = [start, ...estimate(9, 0.29), dm(at(12), 0.28), dm(at(17), 0.29)];
  assert.deepEqual(dmBase(events, 'g', batch(1)), { dmFraction: 0.3, origin: 'stored' });
  const e = dmEstimate(events, feed(0.29), batch(1));
  assert.deepEqual([e.current, e.base, e.since, e.reason], [0.29, 0.3, at(9, '06:41:37'), 'rain']);
  // zurück auf 30 %, danach neue Schätzung: gilt seit der neuen
  const later = [...events, dm(at(19), 0.3), ...estimate(20, 0.28, 'sun')];
  assert.equal(dmEstimate([...events, dm(at(19), 0.3)], feed(0.3), batch(1)), null);
  assert.deepEqual([dmEstimate(later, feed(0.28), batch(1)).since, dmEstimate(later, feed(0.28), batch(1)).reason], [at(20, '06:41:37'), 'sun']);
});

test('Eigener TS der Charge geht vor; zwei Chargen haben verschiedene Ursprungswerte', () => {
  const events = [start, ...estimate(9, 0.28)];
  assert.equal(dmEstimate(events, feed(0.28), batch(1)).base, 0.3);
  assert.equal(dmEstimate(events, feed(0.28), batch(10, 0.28, 's2')), null);
});

test('Charge und Futtermittel nur von Anfang an verschieden: kein Hinweis, außer das Futtermittel ist geschätzt', () => {
  assert.equal(dmEstimate([start], feed(0.3), batch(2, 0.35)), null);
  assert.equal(dmEstimate([start, ...estimate(9, 0.28)], feed(0.28), batch(10, 0.29)).base, 0.29);
});

test('Einlagerung während einer Schätzung ohne eigenen TS: letzter nicht geschätzter Wert', () => {
  const events = [start, ...estimate(9, 0.28), dm(at(11), 0.27)];
  assert.equal(dmBase(events, 'g', batch(12)).dmFraction, 0.3);
  // Schätzung längst beendet, danach neuer Stammwert für die neue Ernte
  assert.equal(dmBase([...events, dm(at(13), 0.3), dm(at(14), 0.35)], 'g', batch(15)).dmFraction, 0.35);
});

test('Messung oder Labor nach der Einlagerung ersetzt den Wert, die neueste gilt; mit Lager nur dort', () => {
  const events = [start, measured(at(5), 0.32), measured(at(7), 0.33, 'lab'), ...estimate(9, 0.31)];
  assert.deepEqual(dmBase(events, 'g', batch(1)), { dmFraction: 0.33, origin: 'lab' });
  assert.deepEqual(dmBase(events, 'g', batch(6, 0.31)), { dmFraction: 0.33, origin: 'lab' });
  assert.deepEqual(dmBase(events, 'g', batch(8, 0.31)), { dmFraction: 0.31, origin: 'stored' });
  const other = [start, measured(at(5), 0.32, 'microwave', { storageId: 's2' })];
  assert.equal(dmBase(other, 'g', batch(1)).dmFraction, 0.3);
  assert.equal(dmBase(other, 'g', batch(1, undefined, 's2')).dmFraction, 0.32);
});

test('Stornierte Messung zählt nicht; ohne Charge der letzte nicht geschätzte Wert', () => {
  const m = measured(at(5), 0.32);
  const v = ev(EVENT_TYPES.entryVoided, at(6), { eventId: m.id });
  assert.equal(dmBase([start, m, v], 'g', batch(1)).dmFraction, 0.3);
  assert.deepEqual(dmBase([start, ...estimate(9, 0.28)], 'g'), { dmFraction: 0.3, origin: 'masterdata' });
  assert.equal(dmBase([], 'g'), null);
});

test('Umgelagerte Charge behält den Ursprungswert', () => {
  const stored = ev(EVENT_TYPES.batchStored, at(1), { feedId: 'g', storageId: 's1', fmKg: 1000 }, 'b1');
  const events = [start, stored, ...estimate(9, 0.28), ev('batch.moved', at(10), { batchId: 'b1', toStorageId: 's2', fmKg: 500 }, 'b2')];
  const stock = computeStock(events, { feeds: { g: { ...feed(0.28), name: 'Gras' } }, storages: { s1: { id: 's1' }, s2: { id: 's2' } }, asOf: at(11) });
  assert.equal(dmBase(events, 'g', stock.batches.b2).dmFraction, 0.3);
});

test('Änderung beim Laden wird eine Schätzung, der Weg zurück nicht', () => {
  const now = at(12, '07:00:20');
  const first = loadingDmEstimate([start], feed(0.3), 0.29, batch(1), now);
  assert.deepEqual(first, { feedId: 'g', method: 'estimate', dmFraction: 0.29, validFrom: at(12, '07:00:00'), source: 'loading', storageId: 's1', reason: 'other', reasonText: 'beim Laden geändert' });
  assert.deepEqual(validateDmMeasurement(first, { feeds: { g: feed(0.3) }, now }), []);
  const events = [start, ...estimate(9, 0.28)];
  assert.equal(loadingDmEstimate(events, feed(0.28), 0.27, batch(1), now).reason, 'rain');
  assert.equal(loadingDmEstimate(events, feed(0.28), 0.3, batch(1), now), null);
});

test('Lageranzeige und Erinnerung: zurückgestellter Wert gilt nicht als geschätzt, Laden ersetzt keine Messung', () => {
  const events = [start, ...estimate(9, 0.28)];
  assert.equal(dmStatus(events, feed(0.28), '2026-12-10').kind, 'estimated');
  assert.equal(dmStatus([...events, dm(at(10), 0.3)], feed(0.3), '2026-12-10').kind, 'masterdata');
  const master = { feed: { g: { ...feed(0.29), name: 'Gras', dmIntervalDays: 5 } }, feedGroup: { a: { id: 'a' } }, storage: {}, feedCategory: {}, device: {},
    ration: { r: { id: 'r', groupId: 'a', validFrom: '2026-11-01', items: [{ kind: 'feed', id: 'i', feedId: 'g' }] } } };
  const loading = ev(EVENT_TYPES.dmMeasured, at(12), loadingDmEstimate([start], feed(0.3), 0.29, batch(1), at(12)));
  assert.deepEqual(dmReminders({ events: [start, measured(at(2), 0.3), loading], master, today: '2026-12-12' }).map((r) => r.days), [10]);
});

test('Schätzung: Grund bleibt, auch wenn das Formular länger offen war als eine Minute', () => {
  const opened = '2026-12-20T09:20:00.000Z', saved = '2026-12-20T09:23:10.000Z', changed = '2026-12-20T09:23:10.400Z';
  const ev = (/** @type {string} */ type, /** @type {string} */ when, /** @type {any} */ payload) => makeEvent({ id: `x${when}${type}`, type, deviceId: 'd', occurredAt: when, recordedAt: when, payload });
  const list = [ev(EVENT_TYPES.masterDataChanged, '2026-12-10T08:00:00.000Z', { entity: 'feed', entityId: 'g', changes: [{ field: 'dmFraction', from: undefined, to: 0.32 }] }),
    ev(EVENT_TYPES.dmMeasured, '2026-12-11T08:00:00.000Z', { feedId: 'g', method: 'microwave', dmFraction: 0.32, validFrom: '2026-12-11T08:00:00.000Z' }),
    ev(EVENT_TYPES.dmMeasured, saved, { feedId: 'g', method: 'estimate', dmFraction: 0.31, validFrom: opened, reason: 'rain' }),
    ev(EVENT_TYPES.masterDataChanged, changed, { entity: 'feed', entityId: 'g', changes: [{ field: 'dmFraction', from: 0.32, to: 0.31 }] })];
  assert.equal(dmEstimate(list, /** @type {any} */ ({ id: 'g', dmFraction: 0.31 }), undefined)?.reason, 'rain');
});
