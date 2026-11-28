// Reihenfolge der Chargen je Lager: älteste zuerst (FIFO, Standard) oder neueste zuerst (LIFO)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, computeStock, fifoBatch, batchOrder } from '../src/core/index.js';
import { feeds } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0194a000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const asOf = '2026-11-28T12:00:00.000Z';
const feeding = (at, kg, feedId = 'gras2') => ev(EVENT_TYPES.feedingCompleted, at, { items: [{ itemId: 'i', feedId }], steps: [{ kind: 'load', itemId: 'i', readings: [{ fmKg: kg }] }] });
/** Fahrsilo mit Rest vom Vorjahr, frisch draufsiliert */
const silo = () => [
  ev(EVENT_TYPES.batchStored, '2025-06-01T10:00:00.000Z', { feedId: 'gras2', storageId: 's', fmKg: 8000 }, 'rest'),
  ev(EVENT_TYPES.batchStored, '2026-06-01T10:00:00.000Z', { feedId: 'gras2', storageId: 's', fmKg: 300000 }, 'neu'),
];

test('batchOrder: Standard FIFO', () => {
  assert.equal(batchOrder({ id: 's', name: 'x' }), 'fifo');
  assert.equal(batchOrder({ id: 's', name: 'x', order: 'lifo' }), 'lifo');
});

test('LIFO: die frisch draufsilierte Charge wird zuerst verbraucht, der alte Rest bleibt liegen', () => {
  const stock = computeStock([...silo(), feeding('2026-11-10T06:00:00.000Z', 2500)], { feeds, storages: { s: { id: 's', name: 'Fahrsilo', order: 'lifo' } }, asOf });
  close(stock.batches.neu.fedFmKg, 2500);
  close(stock.batches.rest.fedFmKg, 0);
  assert.equal(fifoBatch(stock, 'gras2')?.id, 'neu');
  // Mit FIFO wie bisher erst der Rest
  const fifo = computeStock([...silo(), feeding('2026-11-10T06:00:00.000Z', 2500)], { feeds, storages: { s: { id: 's', name: 'Fahrsilo' } }, asOf });
  close(fifo.batches.rest.fedFmKg, 2500);
});

test('LIFO mit „nacheinander“: nur die neueste Charge des Lagers ist entnehmbar', () => {
  const list = [
    ev(EVENT_TYPES.batchStored, '2025-06-01T10:00:00.000Z', { feedId: 'gras2', storageId: 's', fmKg: 8000 }, 'rest'),
    ev(EVENT_TYPES.batchStored, '2026-09-01T10:00:00.000Z', { feedId: 'ps', storageId: 's', fmKg: 5000 }, 'ps'),
    feeding('2026-11-10T06:00:00.000Z', 500, 'gras2'),
    feeding('2026-11-10T06:00:00.000Z', 500, 'ps'),
  ];
  const stock = computeStock(list, { feeds, storages: { s: { id: 's', name: 'Fahrsilo', order: 'lifo', withdrawal: 'sequential' } }, asOf });
  close(stock.batches.ps.fedFmKg, 500);
  close(stock.batches.rest.fedFmKg, 0);
});

test('Über mehrere Lager: zuerst das Lager, dessen nächste Charge am ältesten ist', () => {
  const list = [
    ...silo(),
    ev(EVENT_TYPES.batchStored, '2026-03-01T10:00:00.000Z', { feedId: 'gras2', storageId: 'b', fmKg: 1000 }, 'ballen'),
    feeding('2026-11-10T06:00:00.000Z', 1500),
  ];
  // Lager s ist LIFO, seine nächste Charge ist die neue (06/2026); Lager b gibt die Charge vom 03/2026 → b zuerst
  const stock = computeStock(list, { feeds, storages: { s: { id: 's', name: 'Fahrsilo', order: 'lifo' }, b: { id: 'b', name: 'Ballen' } }, asOf });
  close(stock.batches.ballen.fedFmKg, 1000);
  close(stock.batches.neu.fedFmKg, 500);
  close(stock.batches.rest.fedFmKg, 0);
});
