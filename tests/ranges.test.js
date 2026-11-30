// Reichweite je Futtermittel aus aktiven und künftigen Rationen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, computeStock, feedRanges, combineRanges } from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0193b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const day = (d, h = 6) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;

const groups = { 'g-lakt': { id: 'g-lakt', name: 'Laktierende', animalCount: 60 } };
const storages = { fs1: { id: 'fs1', name: 'Fahrsilo 1' } };

function master(extraRations = {}) {
  return { feed: feeds, feedGroup: groups, storage: storages, feedCategory: {}, device: {}, ration: { 'r-lakt': lactatingRation(), ...extraRations } };
}

/** Fahrsilo mit Gras und Pressschnitzeln, sieben Tage gefüttert */
function events() {
  const list = [
    ev(EVENT_TYPES.batchStored, day(1, 10), { feedId: 'gras2', storageId: 'fs1', fmKg: 50000 }),
    ev(EVENT_TYPES.batchStored, day(1, 10), { feedId: 'ps', storageId: 'fs1', fmKg: 9000 }),
  ];
  for (let d = 2; d <= 8; d++) {
    list.push(ev(EVENT_TYPES.feedingCompleted, day(d), {
      items: [{ itemId: 'i-gras', feedId: 'gras2' }, { itemId: 'i-ps', feedId: 'ps' }],
      steps: [{ kind: 'load', itemId: 'i-gras', readings: [{ fmKg: 2500 }] }, { kind: 'load', itemId: 'i-ps', readings: [{ fmKg: 900 }] }],
    }));
  }
  return list;
}

test('Reichweite je Futtermittel statt je Silo: Gras und Pressschnitzel im selben Fahrsilo getrennt', () => {
  const m = master();
  const stock = computeStock(events(), { feeds, storages, asOf: day(8, 12) });
  const r = Object.fromEntries(feedRanges({ stock, master: m, today: '2026-11-08', asOf: day(8, 12) }).map((x) => [x.feedId, x]));
  close(r.gras2.remainingFmKg, 50000 - 7 * 2500);
  close(r.gras2.perDayFmKg, 2500);
  assert.equal(r.gras2.basis, 'actual');
  close(r.gras2.daysLeft, 32500 / 2500);
  close(r.ps.daysLeft, (9000 - 6300) / 900);
  assert.equal(r.ps.emptyOn, '2026-11-11');
  // Futtermittel ohne Bestand und ohne Verbrauch: nach Ration geplant, Reichweite 0
  assert.equal(r.af.basis, 'plan');
  close(r.af.perDayFmKg, 218 * 1.06);
  close(r.af.daysLeft, 0);
  // Sortiert: kürzeste Reichweite zuerst
  const order = feedRanges({ stock, master: m, today: '2026-11-08', asOf: day(8, 12) }).map((x) => x.feedId);
  assert.equal(order[0], 'af');
});

test('Futtermittel nur in einer künftigen Ration: Verbrauch ab deren Start nach Plan', () => {
  const future = {
    ...lactatingRation(), id: 'r-neu', name: 'ab Dezember', validFrom: '2026-12-01',
    items: [{ kind: 'feed', id: 'i-stroh', feedId: 'stroh', amount: { value: 1, basis: 'fm', per: 'animal' } }],
    sequence: { free: false, timing: false, steps: [{ kind: 'load', id: 'x1', itemId: 'i-stroh', quantity: { type: 'fixed' } }] },
  };
  const list = [...events(), ev(EVENT_TYPES.batchStored, day(5, 10), { feedId: 'stroh', storageId: 'fs1', fmKg: 1500 })];
  const stock = computeStock(list, { feeds, storages, asOf: day(8, 12) });
  const r = feedRanges({ stock, master: master({ 'r-neu': future }), today: '2026-11-08', asOf: day(8, 12) }).find((x) => x.feedId === 'stroh');
  assert.equal(r.basis, 'plan');
  assert.equal(r.startsOn, '2026-12-01');
  close(r.perDayFmKg, 60 * 1 * 1.06);
  close(r.daysLeft, 1500 / 63.6);
  // leer am = Start + Reichweite
  assert.equal(r.emptyOn, '2026-12-24');
});

test('Futtermittel, die in keiner aktiven oder künftigen Ration stehen, erscheinen nicht', () => {
  const stock = computeStock([ev(EVENT_TYPES.batchStored, day(1, 10), { feedId: 'stroh', storageId: 'fs1', fmKg: 1000 })], { feeds, storages, asOf: day(8) });
  const ids = feedRanges({ stock, master: master(), today: '2026-11-08', asOf: day(8) }).map((x) => x.feedId);
  assert.ok(!ids.includes('stroh'));
  assert.deepEqual([...ids].sort(), ['af', 'fhk', 'gras2', 'ps']);
});

test('Futtermittel ohne Lagerführung stehen nicht in der Reichweite', () => {
  const untracked = { ...feeds, fhk: { ...feeds.fhk, stockTracked: false } };
  const m = { ...master(), feed: untracked };
  const stock = computeStock(events(), { feeds: untracked, storages, asOf: day(8, 12) });
  const ids = feedRanges({ stock, master: m, feeds: untracked, today: '2026-11-08', asOf: day(8, 12) }).map((x) => x.feedId);
  assert.ok(!ids.includes('fhk'), 'Frischhaltekonzentrat ohne Lagerführung');
  assert.ok(ids.includes('gras2'));
});

test('Reichweite zusammenfassen: austauschbare Futtermittel (gleiche Reichweiten-Gruppe) als eine Zeile', () => {
  const fs = {
    b4: { id: 'b4', name: '4. Schnitt', rangeGroup: 'Ballen 4./5.' },
    b5: { id: 'b5', name: '5. Schnitt', rangeGroup: ' Ballen 4./5. ' },
    gs: { id: 'gs', name: 'Grassilage' },
  };
  const asOf = '2026-11-30T12:00:00.000Z';
  const r = (feedId, remainingFmKg, perDayFmKg, basis, extra = {}) => ({ feedId, remainingFmKg, remainingDmKg: remainingFmKg / 2, perDayFmKg, basis, daysLeft: perDayFmKg ? remainingFmKg / perDayFmKg : null, emptyOn: null, rationNames: [], ...extra });
  const ranges = [
    r('b4', 3000, 300, 'actual', { useDays: 7, bales: { remainingCount: 10, perDay: 1, daysPerBale: 1 } }),
    r('b5', 1500, 200, 'actual', { useDays: 4, bales: { remainingCount: 5, perDay: 2 / 3, daysPerBale: 1.5 } }),
    r('gs', 50000, 2500, 'actual'),
  ];
  const out = combineRanges(ranges, fs, asOf);
  assert.equal(out.length, 2);
  const c = out.find((x) => x.name === 'Ballen 4./5.');
  assert.deepEqual(c.members.map((m) => m.feedId), ['b4', 'b5']);
  // Verbrauch addiert sich: was vom einen nicht gefüttert wird, kommt vom anderen
  close(c.remainingFmKg, 4500);
  close(c.perDayFmKg, 500);
  close(c.daysLeft, 9);
  assert.equal(c.emptyOn, '2026-12-09');
  assert.equal(c.basis, 'actual');
  assert.equal(c.bales.remainingCount, 15);
  close(c.bales.perDay, 5 / 3);
  // Kürzeste Reichweite zuerst
  assert.equal(out[0], c);
  // Nur Plan: die Futtermittel ersetzen sich, der größte Plan zählt (nicht die Summe)
  const plan = combineRanges([r('b4', 3000, 300, 'plan'), r('b5', 1500, 200, 'plan')], fs, asOf);
  close(plan[0].perDayFmKg, 300);
  // Ein einzelnes Futtermittel einer Gruppe bleibt eine normale Zeile
  assert.deepEqual(combineRanges([ranges[0], ranges[2]], fs, asOf).map((x) => x.feedId), ['b4', 'gs']);
});
