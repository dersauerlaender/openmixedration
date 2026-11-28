// Entnahme je Lager: zusammen (Mischlager), nacheinander (FIFO für das Lager), einzeln
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, computeStock, storageMixFeeds, storageFeedId, withdrawalMode, needsWithdrawalChoice } from '../src/core/index.js';
import { feeds as baseFeeds } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0193e000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const feeds = { ...baseFeeds, mais: { id: 'mais', name: 'Mais', dmFraction: 0.35 } };
const asOf = '2026-11-28T12:00:00.000Z';
const feeding = (at, byFeed) => ev(EVENT_TYPES.feedingCompleted, at, {
  items: Object.keys(byFeed).map((f) => ({ itemId: `i-${f}`, feedId: f })),
  steps: Object.entries(byFeed).map(([f, kg]) => ({ kind: 'load', itemId: `i-${f}`, readings: [{ fmKg: kg }] })),
});
const silo = () => [
  ev(EVENT_TYPES.batchStored, '2026-06-01T10:00:00.000Z', { feedId: 'gras2', storageId: 's', fmKg: 1000 }, 'gras'),
  ev(EVENT_TYPES.batchStored, '2026-09-01T10:00:00.000Z', { feedId: 'mais', storageId: 's', fmKg: 1000 }, 'mais'),
];

test('withdrawalMode: Standard einzeln, altes „mixed“ heißt zusammen', () => {
  assert.equal(withdrawalMode({ id: 's', name: 'x' }), 'separate');
  assert.equal(withdrawalMode({ id: 's', name: 'x', mixed: true }), 'together');
  assert.equal(withdrawalMode({ id: 's', name: 'x', withdrawal: 'sequential' }), 'sequential');
});

test('Einzeln und zusammen: beide Futtermittel lassen sich jederzeit einzeln füttern', () => {
  for (const withdrawal of ['separate', 'together']) {
    const storages = { s: { id: 's', name: 'Fahrsilo', withdrawal } };
    const stock = computeStock([...silo(), feeding('2026-11-10T06:00:00.000Z', { mais: 300 })], { feeds, storages, asOf });
    close(stock.batches.mais.fedFmKg, 300);
    assert.equal(stock.warnings.length, 0);
  }
});

test('Nacheinander (FIFO für das Lager): erst das zuerst Eingelagerte, das spätere ist bis dahin nicht entnehmbar', () => {
  const storages = { s: { id: 's', name: 'Fahrsilo', withdrawal: 'sequential' } };
  const stock = computeStock([...silo(), feeding('2026-11-10T06:00:00.000Z', { mais: 300 })], { feeds, storages, asOf });
  close(stock.batches.mais.fedFmKg, 0);
  close(stock.feeds.mais.unbookedFmKg, 300);
  assert.ok(stock.warnings.some((w) => w.feedId === 'mais' && w.code === 'blockedBySequence'));
  // Ist das Gras aufgebraucht, kommt der Mais dran
  const later = computeStock([...silo(), feeding('2026-11-10T06:00:00.000Z', { gras2: 1000 }), feeding('2026-11-11T06:00:00.000Z', { mais: 300 })], { feeds, storages, asOf });
  close(later.batches.mais.fedFmKg, 300);
  // Mais aus einem anderen Lager bleibt möglich
  const other = computeStock([...silo(), ev(EVENT_TYPES.batchStored, '2026-10-01T10:00:00.000Z', { feedId: 'mais', storageId: 'x', fmKg: 500 }, 'mais-x'),
    feeding('2026-11-10T06:00:00.000Z', { mais: 300 })], { feeds, storages: { ...storages, x: { id: 'x', name: 'Halle' } }, asOf });
  close(other.batches['mais-x'].fedFmKg, 300);
});

test('Nur Lager mit „zusammen“ stehen als Mischung in der Ration', () => {
  for (const [withdrawal, expected] of [['together', true], ['sequential', false], ['separate', false]]) {
    const storages = { s: { id: 's', name: 'Fahrsilo', withdrawal } };
    const stock = computeStock(silo(), { feeds, storages, asOf });
    assert.equal(!!storageMixFeeds(stock, { feed: feeds, storage: storages })[storageFeedId('s')], expected, withdrawal);
  }
});

test('needsWithdrawalChoice: nachfragen, wenn ein anderes Futtermittel in ein Lager mit Bestand kommt', () => {
  const storages = { s: { id: 's', name: 'Fahrsilo' } };
  const stock = computeStock(silo().slice(0, 1), { feeds, storages, asOf });
  assert.equal(needsWithdrawalChoice(stock, 's', 'mais'), true);
  assert.equal(needsWithdrawalChoice(stock, 's', 'gras2'), false); // gleiches Futtermittel
  assert.equal(needsWithdrawalChoice(stock, 'leer', 'mais'), false); // leeres Lager
});
