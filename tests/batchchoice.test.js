// Chargenwahl während der Beladung und ihre Wirkung aufs Lager
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startLoading, addReading, completeStep, startTimer, stopTimer, chooseBatch, buildFeedingCompletedPayload,
  makeEvent, EVENT_TYPES, computeStock, fifoBatch,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
const at = (s = 0) => `2026-11-28T06:00:${String(s).padStart(2, '0')}.000Z`;
let n = 0;
const id = () => `0190c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const storages = { fs1: { id: 'fs1', name: 'Fahrsilo 1' }, fs2: { id: 'fs2', name: 'Fahrsilo 2' } };
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });

function fullLoading(batchChoices = {}) {
  const ration = lactatingRation();
  let s = startLoading({ scaleMode: 'cumulative' });
  for (const [feedId, batchId] of Object.entries(batchChoices)) s = chooseBatch(s, ration, feedId, batchId);
  s = completeStep(addReading(s, ration, { id: 'a', value: 640, at: at(1) }), ration, 's1', at(2));
  s = completeStep(addReading(s, ration, { id: 'b', kind: 'direct', value: 3.55, at: at(3) }), ration, 's2', at(4));
  s = completeStep(addReading(s, ration, { id: 'c', value: 2514.55, at: at(5) }), ration, 's3', at(6));
  s = completeStep(addReading(s, ration, { id: 'd', value: 3399.55, at: at(7) }), ration, 's4', at(8));
  s = completeStep(addReading(s, ration, { id: 'e', value: 3634.55, at: at(9) }), ration, 's5', at(10));
  s = completeStep(s, ration, 's6', at(11));
  s = stopTimer(startTimer(s, ration, 's7', at(12)), ration, 's7', at(13));
  return buildFeedingCompletedPayload({ ration, feedsById: feeds, session: s, startedAt: at(0), completedAt: at(14),
    setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24, scaleMode: 'cumulative', startReading: 0 } });
}

test('chooseBatch merkt die Charge je Futtermittel, leer heißt wieder automatisch (FIFO)', () => {
  const ration = lactatingRation();
  let s = startLoading({ scaleMode: 'cumulative' });
  s = chooseBatch(s, ration, 'gras2', 'b-neu');
  assert.deepEqual(s.batchChoice, { gras2: 'b-neu' });
  s = chooseBatch(s, ration, 'gras2', '');
  assert.deepEqual(s.batchChoice, {});
  assert.throws(() => chooseBatch(s, ration, 'stroh', 'x'), /nicht in dieser Ration/);
});

test('Die gespeicherte Fütterung enthält die gewählten Chargen', () => {
  assert.deepEqual(fullLoading({ gras2: 'b-neu' }).batches, { gras2: 'b-neu' });
  assert.equal(fullLoading().batches, undefined);
});

test('Lager: gewählte Charge zuerst, Rest nach FIFO; ohne Wahl FIFO', () => {
  const stored = [
    ev(EVENT_TYPES.batchStored, '2026-06-01T12:00:00.000Z', { feedId: 'gras2', storageId: 'fs1', fmKg: 100000 }, 'b-alt'),
    ev(EVENT_TYPES.batchStored, '2026-07-01T12:00:00.000Z', { feedId: 'gras2', storageId: 'fs2', fmKg: 2000 }, 'b-neu'),
  ];
  const asOf = '2026-11-29T00:00:00.000Z';
  const chosen = computeStock([...stored, ev(EVENT_TYPES.feedingCompleted, at(14), fullLoading({ gras2: 'b-neu' }))], { feeds, storages, asOf });
  // 2511 kg Gras: 2000 aus der gewählten Charge (dann leer), 511 nach FIFO aus der alten
  close(chosen.batches['b-neu'].fedFmKg, 2000);
  close(chosen.batches['b-alt'].fedFmKg, 511);
  const fifo = computeStock([...stored, ev(EVENT_TYPES.feedingCompleted, at(14), fullLoading())], { feeds, storages, asOf });
  close(fifo.batches['b-alt'].fedFmKg, 2511);
  close(fifo.batches['b-neu'].fedFmKg, 0);
  // Eine stornierte oder unbekannte Charge wird ignoriert, dann gilt FIFO
  const unknown = computeStock([...stored, ev(EVENT_TYPES.feedingCompleted, at(14), fullLoading({ gras2: 'weg' }))], { feeds, storages, asOf });
  close(unknown.batches['b-alt'].fedFmKg, 2511);
});

test('fifoBatch liefert die Charge, von der automatisch abgebucht würde', () => {
  const events = [
    ev(EVENT_TYPES.batchStored, '2026-06-01T12:00:00.000Z', { feedId: 'gras2', storageId: 'fs1', fmKg: 1000 }, 'x1'),
    ev(EVENT_TYPES.batchStored, '2026-07-01T12:00:00.000Z', { feedId: 'gras2', storageId: 'fs2', fmKg: 2000 }, 'x2'),
    ev(EVENT_TYPES.inventoryCounted, '2026-08-01T12:00:00.000Z', { batchId: 'x1', fmKg: 0 }),
  ];
  const stock = computeStock(events, { feeds, storages, asOf: '2026-11-29T00:00:00.000Z' });
  assert.equal(fifoBatch(stock, 'gras2')?.id, 'x2');
  assert.equal(fifoBatch(stock, 'ps'), undefined);
});
