// Lager: Bestände aus Ereignissen (Einlagerung, Fütterung nach FIFO, Verwurf, Inventur, Storno)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, computeStock, lastRefills, stockHistory, feedCosts, feedingConsumption, suggestBatchPrice, batchPrices, batchPricePerTDm, validateStorage, validateBatch, buildBaleFeedingPayload, onDemandHours } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);

const feeds = {
  gras: { id: 'gras', name: 'Gras 2. Schnitt', dmFraction: 0.3 },
  ps: { id: 'ps', name: 'Pressschnitzel', dmFraction: 0.22 },
  min: { id: 'min', name: 'Mineralfutter', dmFraction: 0.95, stockTracked: false },
};
const storages = { fs1: { id: 'fs1', name: 'Fahrsilo 1' }, fs2: { id: 'fs2', name: 'Fahrsilo 2' } };

let n = 0;
const id = () => `0190b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
/** Tag im November 2026, 06:00 UTC */
const day = (d, h = 6) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const ev = (type, occurredAt, payload, eventId = id()) =>
  makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });

const stored = (batchId, d, feedId, storageId, fmKg, extra = {}) => ev(EVENT_TYPES.batchStored, day(d), { feedId, storageId, fmKg, ...extra }, batchId);
/** Minimale Fütterung: kg FM je Futtermittel */
function feeding(d, byFeed, eventId = id()) {
  const items = Object.keys(byFeed).map((feedId) => ({ itemId: `i-${feedId}`, feedId }));
  const steps = Object.entries(byFeed).map(([feedId, fmKg]) => ({ stepId: `s-${feedId}`, kind: 'load', itemId: `i-${feedId}`, readings: [{ id: id(), fmKg }] }));
  return ev(EVENT_TYPES.feedingCompleted, day(d, 7), { items, steps, totals: {} }, eventId);
}

test('feedingConsumption summiert je Futtermittel, auch aus Kategorie-Positionen und geteilten Schritten', () => {
  const payload = {
    items: [{ itemId: 'i-gras', feedId: 'gras' }, { itemId: 'i-kat' }],
    steps: [
      { kind: 'load', itemId: 'i-gras', readings: [{ fmKg: 320 }, { fmKg: 320 }] },
      { kind: 'instruction' },
      { kind: 'load', itemId: 'i-gras', readings: [{ fmKg: 1871 }] },
      { kind: 'load', itemId: 'i-kat', readings: [{ fmKg: 400, feedId: 'ecken' }, { fmKg: 300, feedId: 'ballen' }, { fmKg: 100, feedId: 'ecken' }] },
    ],
  };
  assert.deepEqual(feedingConsumption(payload), { gras: 2511, ecken: 500, ballen: 300 });
});

test('Bestand einer Charge: Einlagerung minus Fütterung, in FM und TM', () => {
  const s = computeStock([stored('b1', 1, 'gras', 'fs1', 500000), feeding(2, { gras: 2500 }), feeding(3, { gras: 2511 })], { feeds, storages, asOf: day(3, 12) });
  const b = s.batches.b1;
  close(b.storedFmKg, 500000);
  close(b.fedFmKg, 5011);
  close(b.remainingFmKg, 500000 - 5011);
  close(b.remainingDmKg, (500000 - 5011) * 0.3);
  close(s.storages.fs1.remainingFmKg, 500000 - 5011);
  close(s.feeds.gras.remainingFmKg, 500000 - 5011);
});

test('FIFO: erst die älteste Charge leeren, dann die nächste', () => {
  const events = [stored('alt', 1, 'gras', 'fs1', 3000), stored('neu', 2, 'gras', 'fs2', 10000), feeding(3, { gras: 2000 }), feeding(4, { gras: 2000 })];
  const s = computeStock(events, { feeds, storages, asOf: day(5) });
  close(s.batches.alt.remainingFmKg, 0);
  assert.equal(s.batches.alt.empty, true);
  close(s.batches.neu.remainingFmKg, 9000);
  close(s.batches.neu.fedFmKg, 1000);
  // Die Ereignisreihenfolge im Speicher spielt keine Rolle, nur der Zeitpunkt
  const shuffled = computeStock([...events].reverse(), { feeds, storages, asOf: day(5) });
  close(shuffled.batches.neu.remainingFmKg, 9000);
});

test('Eine nachträglich mit älterem Datum eingelagerte Charge wird zuerst verbraucht', () => {
  const events = [stored('b2', 5, 'gras', 'fs2', 10000), feeding(6, { gras: 1000 }), stored('b1', 1, 'gras', 'fs1', 3000)];
  const s = computeStock(events, { feeds, storages, asOf: day(7) });
  close(s.batches.b1.remainingFmKg, 2000);
  close(s.batches.b2.remainingFmKg, 10000);
});

test('Verbrauch ohne Bestand wird als „ohne Charge“ geführt, nicht als negativer Bestand', () => {
  const s = computeStock([stored('b1', 1, 'gras', 'fs1', 1000), feeding(2, { gras: 1500, ps: 800 })], { feeds, storages, asOf: day(3) });
  close(s.batches.b1.remainingFmKg, 0);
  close(s.feeds.gras.unbookedFmKg, 500);
  // Pressschnitzel hatten noch nie eine Charge: Altbestand vor Beginn der Lagerführung, ohne Warnung
  close(s.feeds.ps.unbookedFmKg, 0);
  close(s.feeds.ps.preStockFmKg, 800);
  assert.ok(!s.warnings.some((w) => w.feedId === 'ps'));
  assert.ok(s.warnings.some((w) => w.feedId === 'gras' && w.code === 'noStock'));
  close(s.feeds.gras.recentUnbookedFmKg, 500);
  // Ältere Fütterungen ohne Charge (z. B. vor Beginn der Lagerführung) zählen nicht mehr als „aktuell“
  const later = computeStock([stored('b1', 1, 'gras', 'fs1', 1000), feeding(2, { gras: 1500 })], { feeds, storages, asOf: day(20) });
  close(later.feeds.gras.unbookedFmKg, 500);
  close(later.feeds.gras.recentUnbookedFmKg, 0);
});

test('Futtermittel ohne Lagerführung werden nicht gebucht', () => {
  const s = computeStock([feeding(2, { min: 5 })], { feeds, storages, asOf: day(3) });
  assert.equal(s.feeds.min, undefined);
  assert.equal(s.warnings.length, 0);
});

test('Stornierte Fütterungen und stornierte Chargen zählen nicht', () => {
  const f = feeding(2, { gras: 1000 });
  const events = [
    stored('b1', 1, 'gras', 'fs1', 5000),
    stored('falsch', 1, 'gras', 'fs1', 99999),
    f,
    ev(EVENT_TYPES.feedingVoided, day(2, 9), { feedingId: f.id }),
    ev(EVENT_TYPES.entryVoided, day(2, 9), { eventId: 'falsch', reason: 'doppelt erfasst' }),
  ];
  const s = computeStock(events, { feeds, storages, asOf: day(3) });
  close(s.batches.b1.remainingFmKg, 5000);
  assert.equal(s.batches.falsch, undefined);
  close(s.storages.fs1.remainingFmKg, 5000);
});

test('Verwurf mindert den Bestand der Charge, zählt aber nicht als gefüttert', () => {
  const events = [stored('b1', 1, 'gras', 'fs1', 5000), ev(EVENT_TYPES.discardRecorded, day(2), { batchId: 'b1', feedId: 'gras', fmKg: 50, reason: 'Schimmel Anschnitt' }), feeding(3, { gras: 1000 })];
  const s = computeStock(events, { feeds, storages, asOf: day(4) });
  close(s.batches.b1.discardedFmKg, 50);
  close(s.batches.b1.fedFmKg, 1000);
  close(s.batches.b1.remainingFmKg, 3950);
});

test('Verwurf ohne Charge geht nach FIFO auf das Futtermittel im gewählten Silo', () => {
  const events = [stored('a', 1, 'gras', 'fs1', 100), stored('b', 2, 'gras', 'fs2', 1000), stored('c', 3, 'gras', 'fs2', 1000),
    ev(EVENT_TYPES.discardRecorded, day(4), { feedId: 'gras', storageId: 'fs2', fmKg: 25, reason: 'Nacherwärmung' })];
  const s = computeStock(events, { feeds, storages, asOf: day(5) });
  close(s.batches.a.remainingFmKg, 100);
  close(s.batches.b.discardedFmKg, 25);
  close(s.batches.c.remainingFmKg, 1000);
});

test('Inventur setzt den gezählten Bestand und hält die Differenz fest', () => {
  const events = [stored('b1', 1, 'gras', 'fs1', 5000), feeding(2, { gras: 1000 }), ev(EVENT_TYPES.inventoryCounted, day(3), { batchId: 'b1', fmKg: 3700 }), feeding(4, { gras: 1000 })];
  const s = computeStock(events, { feeds, storages, asOf: day(5) });
  close(s.batches.b1.inventoryDiffFmKg, -300);
  close(s.batches.b1.remainingFmKg, 2700);
  // Silo leer melden = Inventur mit 0
  const empty = computeStock([...events, ev(EVENT_TYPES.inventoryCounted, day(5), { batchId: 'b1', fmKg: 0 })], { feeds, storages, asOf: day(6) });
  assert.equal(empty.batches.b1.empty, true);
  close(empty.batches.b1.inventoryDiffFmKg, -3000);
});

test('Ereignisse nach dem Stichtag zählen nicht', () => {
  const s = computeStock([stored('b1', 1, 'gras', 'fs1', 5000), feeding(10, { gras: 1000 })], { feeds, storages, asOf: day(5) });
  close(s.batches.b1.remainingFmKg, 5000);
});

test('Reichweite aus dem Verbrauch der letzten 7 Tage', () => {
  const events = [stored('b1', 1, 'gras', 'fs1', 30000)];
  for (let d = 2; d <= 8; d++) events.push(feeding(d, { gras: 2500 }));
  const s = computeStock(events, { feeds, storages, asOf: day(8, 12) });
  close(s.storages.fs1.usePerDayFmKg, 2500);
  close(s.storages.fs1.usePerDayDmKg, 2500 * feeds.gras.dmFraction);
  close(s.storages.fs1.remainingFmKg, 30000 - 7 * 2500);
  close(s.storages.fs1.daysLeft, (30000 - 7 * 2500) / 2500);
  assert.equal(s.storages.fs1.emptyOn, '2026-11-13');
  close(s.feeds.gras.usePerDayFmKg, 2500);
  // ohne Verbrauch keine Reichweite
  const idle = computeStock([stored('b1', 1, 'gras', 'fs1', 30000)], { feeds, storages, asOf: day(8) });
  assert.equal(idle.storages.fs1.daysLeft, null);
  assert.equal(idle.storages.fs1.emptyOn, null);
});

test('Preis: Vorgängercharge desselben Futtermittels wird vorgeschlagen, Preisänderung gilt', () => {
  const events = [
    stored('b1', 1, 'ps', 'fs2', 20000, { pricePerT: 38, priceProvisional: false }),
    stored('b2', 10, 'ps', 'fs2', 20000, { pricePerT: 40, priceProvisional: true }),
    stored('g', 12, 'gras', 'fs1', 1000),
  ];
  assert.deepEqual(suggestBatchPrice(events, 'ps'), { value: 40, basis: 'fm' });
  assert.equal(suggestBatchPrice(events, 'gras'), undefined);
  assert.equal(suggestBatchPrice(events, 'af'), undefined);
  const changed = [...events, ev(EVENT_TYPES.batchPriceChanged, day(15), { batchId: 'b2', pricePerT: 41.5, provisional: false })];
  const s = computeStock(changed, { feeds, storages, asOf: day(16) });
  assert.equal(s.batches.b2.pricePerT, 41.5);
  assert.equal(s.batches.b2.priceProvisional, false);
  assert.deepEqual(suggestBatchPrice(changed, 'ps'), { value: 41.5, basis: 'fm' });
});

test('TM einer Charge: eigener TS-Gehalt der Charge vor dem des Futtermittels', () => {
  const s = computeStock([stored('b1', 1, 'gras', 'fs1', 1000, { dmFraction: 0.35 }), stored('b2', 2, 'gras', 'fs1', 1000)], { feeds, storages, asOf: day(3) });
  close(s.batches.b1.remainingDmKg, 350);
  close(s.batches.b2.remainingDmKg, 300);
  close(s.storages.fs1.remainingDmKg, 650);
});

test('validateStorage und validateBatch', () => {
  assert.deepEqual(validateStorage({ id: 's', name: 'Fahrsilo 3', kind: 'bunker' }, storages), []);
  assert.deepEqual(validateStorage({ id: 'fs1', name: 'Fahrsilo 1', kind: 'bunker' }, storages), []); // eigener Name
  assert.match(validateStorage({ id: 's', name: ' ', kind: 'bunker' }, storages).join(), /Namen/);
  assert.match(validateStorage({ id: 's', name: 'fahrsilo 1', kind: 'bunker' }, storages).join(), /gibt es schon/);
  assert.match(validateStorage({ id: 's', name: 'X', kind: 'bunker', capacityFmKg: -1 }, storages).join(), /Kapazität/);
  const ok = { feedId: 'gras', storageId: 'fs1', fmKg: 1000, date: '2026-11-01' };
  assert.deepEqual(validateBatch(ok, { feeds, storages, today: '2026-11-28' }), []);
  assert.match(validateBatch({ ...ok, feedId: '' }, { feeds, storages, today: '2026-11-28' }).join(), /Futtermittel/);
  assert.match(validateBatch({ ...ok, storageId: 'weg' }, { feeds, storages, today: '2026-11-28' }).join(), /Lagerort/);
  assert.match(validateBatch({ ...ok, fmKg: 0 }, { feeds, storages, today: '2026-11-28' }).join(), /Menge/);
  assert.match(validateBatch({ ...ok, date: '2026-12-01' }, { feeds, storages, today: '2026-11-28' }).join(), /Zukunft/);
  assert.match(validateBatch({ ...ok, dmFraction: 1.4 }, { feeds, storages, today: '2026-11-28' }).join(), /TS-Gehalt/);
  assert.match(validateBatch({ ...ok, pricePerT: -5 }, { feeds, storages, today: '2026-11-28' }).join(), /Preis/);
  assert.match(validateBatch({ ...ok, pricePerTDm: -5 }, { feeds, storages, today: '2026-11-28' }).join(), /Preis/);
  assert.match(validateBatch({ ...ok, pricePerT: 40, pricePerTDm: 180 }, { feeds, storages, today: '2026-11-28' }).join(), /entweder/);
  assert.deepEqual(validateBatch({ ...ok, pricePerTDm: 180 }, { feeds, storages, today: '2026-11-28' }), []);
  assert.match(validateBatch({ ...ok, count: 2.5 }, { feeds, storages, today: '2026-11-28' }).join(), /Stückzahl/);
});

test('validateDiscard: Charge, Menge und Grund', async () => {
  const { validateDiscard } = await import('../src/core/index.js');
  const s = computeStock([stored('b1', 1, 'gras', 'fs1', 1000)], { feeds, storages, asOf: day(2) });
  assert.deepEqual(validateDiscard({ batchId: 'b1', fmKg: 25, reason: 'Schimmel' }, s), []);
  assert.match(validateDiscard({ batchId: '', fmKg: 25, reason: 'Schimmel' }, s).join(), /Charge/);
  assert.match(validateDiscard({ batchId: 'b1', fmKg: 0, reason: 'Schimmel' }, s).join(), /Menge/);
  assert.match(validateDiscard({ batchId: 'b1', fmKg: 25, reason: ' ' }, s).join(), /Grund/);
  assert.match(validateDiscard({ batchId: 'b1', fmKg: 1500, reason: 'Schimmel' }, s).join(), /mehr als der Bestand/);
});

test('Reichweite in den ersten Tagen: geteilt durch die Tage seit der ersten Entnahme, nicht durch 7', () => {
  const s = computeStock([stored('b1', 1, 'gras', 'fs1', 30000), feeding(5, { gras: 2500 })], { feeds, storages, asOf: day(5, 12) });
  close(s.storages.fs1.usePerDayFmKg, 2500);
  close(s.storages.fs1.daysLeft, 27500 / 2500);
  const three = computeStock([stored('b1', 1, 'gras', 'fs1', 30000), feeding(3, { gras: 2500 }), feeding(4, { gras: 2500 }), feeding(5, { gras: 2500 })], { feeds, storages, asOf: day(5, 12) });
  close(three.storages.fs1.usePerDayFmKg, 2500);
  // Für die Anzeige: über wie viele Tage gemittelt wurde
  assert.equal(s.feeds.gras.useDays, 1);
  assert.equal(three.feeds.gras.useDays, 3);
  assert.equal(computeStock([stored('b1', 1, 'gras', 'fs1', 30000)], { feeds, storages, asOf: day(5, 12) }).feeds.gras.useDays, 0);
});

test('Umlagern: Menge verlässt die Charge, liegt als neue Charge im anderen Lager, Alter und Preis bleiben', async () => {
  const { computeStock, makeEvent, EVENT_TYPES } = await import('../src/core/index.js');
  const mk = (id, type, payload, at) => makeEvent({ id, type, deviceId: 'd', occurredAt: at, recordedAt: at, payload });
  const b = mk('b1', EVENT_TYPES.batchStored, { feedId: 'ps', storageId: 'alt', fmKg: 10000, pricePerT: 47, dmFraction: 0.25 }, '2026-10-01T08:00:00.000Z');
  const m = mk('m1', EVENT_TYPES.batchMoved, { batchId: 'b1', toStorageId: 'neu', fmKg: 4000 }, '2026-11-29T08:00:00.000Z');
  const s = computeStock([b, m], { feeds: { ps: { id: 'ps', name: 'PS', dmFraction: 0.25 } }, storages: {}, asOf: '2026-11-30T00:00:00.000Z' });
  assert.equal(s.batches.b1.remainingFmKg, 6000);
  assert.equal(s.batches.b1.movedFmKg, 4000);
  const moved = s.batches.m1;
  assert.equal(moved.storageId, 'neu');
  assert.equal(moved.remainingFmKg, 4000);
  assert.equal(moved.storedAt, '2026-10-01T08:00:00.000Z');
  assert.equal(moved.pricePerT, 47);
  assert.equal(moved.movedFrom, 'b1');
  // Mehr als vorhanden: nur der Bestand wird umgelagert
  const big = mk('m2', EVENT_TYPES.batchMoved, { batchId: 'b1', toStorageId: 'neu', fmKg: 99999 }, '2026-11-29T09:00:00.000Z');
  const s2 = computeStock([b, big], { feeds: { ps: { id: 'ps', name: 'PS', dmFraction: 0.25 } }, storages: {}, asOf: '2026-11-30T00:00:00.000Z' });
  assert.equal(s2.batches.m2.remainingFmKg, 10000);
  assert.equal(s2.batches.b1.remainingFmKg, 0);
});

test('Einlagerung zurückdatieren: frühere Fütterungen buchen dann von der Charge ab', async () => {
  const { computeStock, makeEvent, EVENT_TYPES, correctedStoredAt } = await import('../src/core/index.js');
  const mk = (id, type, payload, at) => makeEvent({ id, type, deviceId: 'd', occurredAt: at, recordedAt: '2026-11-29T10:00:00.000Z', payload });
  const b = mk('b1', EVENT_TYPES.batchStored, { feedId: 'g5', storageId: 'ballen', fmKg: 9000, count: 9 }, '2026-11-29T10:00:00.000Z');
  const f = mk('f1', EVENT_TYPES.feedingCompleted, { steps: [{ kind: 'load', readings: [{ feedId: 'g5', fmKg: 1000 }] }], items: [] }, '2026-11-28T09:00:00.000Z');
  const feeds = { g5: { id: 'g5', name: '5. Schnitt', dmFraction: 0.5 } };
  const asOf = '2026-11-30T00:00:00.000Z';
  let s = computeStock([b, f], { feeds, storages: {}, asOf });
  assert.equal(s.batches.b1.remainingFmKg, 9000);
  close(s.feeds.g5.preStockFmKg, 1000);
  const c = mk('c1', EVENT_TYPES.batchCorrected, { batchId: 'b1', storedAt: '2026-11-01T08:00:00.000Z' }, '2026-11-29T11:00:00.000Z');
  s = computeStock([b, f, c], { feeds, storages: {}, asOf });
  assert.equal(s.batches.b1.remainingFmKg, 8000);
  assert.equal(s.batches.b1.storedAt, '2026-11-01T08:00:00.000Z');
  assert.equal(s.warnings.length, 0);
  assert.equal(correctedStoredAt([b, c]).get('b1'), '2026-11-01T08:00:00.000Z');
  // Storno der Korrektur: wieder der ursprüngliche Zeitpunkt
  const v = mk('v1', EVENT_TYPES.entryVoided, { eventId: 'c1' }, '2026-11-29T12:00:00.000Z');
  assert.equal(computeStock([b, f, c, v], { feeds, storages: {}, asOf }).batches.b1.remainingFmKg, 9000);
});

test('Entnahmen je Lagerort mit TM: TS der Fütterung, sonst der Charge oder des Futtermittels', () => {
  const f = feeding(2, { gras: 1000 });
  f.payload.feeds = { gras: { name: 'Gras', dmFraction: 0.35 } };
  const s = computeStock([stored('b1', 1, 'gras', 'fs1', 500000), f, feeding(3, { gras: 1000 }),
    ev(EVENT_TYPES.discardRecorded, day(4), { feedId: 'gras', storageId: 'fs1', fmKg: 100, reason: 'Schimmel' })], { feeds, storages, asOf: day(5) });
  assert.deepEqual(s.withdrawals.fs1.map((w) => [w.at, w.fmKg, Math.round(w.dmKg)]), [[day(2, 7), 1000, 350], [day(3, 7), 1000, 300], [day(4), 100, 30]]);
});

test('Reichweite: eine Fütterung reicht für ihre Stunden – die heutige zählt nicht als schon verbrauchter Tag', () => {
  const f = (at, hours, kg) => ev(EVENT_TYPES.feedingCompleted, at, { hours, items: [{ itemId: 'i', feedId: 'gras' }], steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), fmKg: kg }] }], totals: {} });
  // Wie bei Christian: 29.11. 07:43 für 23 h, 30.11. 07:24 für 24 h, Stand 30.11. 07:27
  const events = [stored('b1', 1, 'gras', 'fs1', 5000), f('2026-11-29T07:43:00.000Z', 23, 235), f('2026-11-30T07:24:00.000Z', 24, 245)];
  const s = computeStock(events, { feeds, storages, asOf: '2026-11-30T07:27:00.000Z' });
  const span = (Date.parse('2026-12-01T07:24:00.000Z') - Date.parse('2026-11-29T07:43:00.000Z')) / 86_400_000;
  close(s.feeds.gras.usePerDayFmKg, 480 / span);
  close(s.feeds.gras.useDays, span);
  close(s.storages.fs1.usePerDayFmKg, 480 / span);
  // Ballen nach Bedarf (ohne Stunden): reicht bis zum Stichtag
  const bale = ev(EVENT_TYPES.feedingCompleted, '2026-11-28T10:36:00.000Z', { hours: null, openEnded: true, items: [{ itemId: 'i', feedId: 'gras' }], steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), fmKg: 950 }] }], totals: {} });
  const b = computeStock([stored('b1', 1, 'gras', 'fs1', 5000), bale], { feeds, storages, asOf: '2026-11-30T07:27:00.000Z' });
  close(b.feeds.gras.usePerDayFmKg, 950 / ((Date.parse('2026-11-30T07:27:00.000Z') - Date.parse('2026-11-28T10:36:00.000Z')) / 86_400_000));
});

test('Verbrauch je Tag: Jede Gruppe hat ihren eigenen Zeitraum, auch bei anderem Takt und anderer Uhrzeit', () => {
  const f = (groupId, at, hours, kg) => ev(EVENT_TYPES.feedingCompleted, at, { groupId, groupName: groupId, hours, ...(hours === null ? { openEnded: true } : {}), items: [{ itemId: 'i', feedId: 'gras' }], steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), fmKg: kg }] }], totals: { actualFmKg: kg } });
  const dec = (d, h) => `2026-12-${String(d).padStart(2, '0')}T${h}:00:00.000Z`;
  // Kühe täglich um 6 Uhr 1.000 kg, Rinder abends alle 2 Tage 600 kg: zusammen 1.300 kg je Tag
  const cows = Array.from({ length: 14 }, (_, i) => f('kuehe', dec(10 + i, '06'), 24, 1000));
  const heifers = Array.from({ length: 7 }, (_, i) => f('rinder', dec(10 + 2 * i, '18'), 48, 600));
  const at = (events, asOf) => computeStock([stored('b1', 1, 'gras', 'fs1', 500000), ...events], { feeds, storages, asOf });
  const s = at([...cows, ...heifers], dec(23, '08'));
  close(s.feeds.gras.usePerDayFmKg, 1300);
  close(s.storages.fs1.usePerDayFmKg, 1300);
  assert.deepEqual(s.feeds.gras.usage.groups.map((g) => [g.groupId, Math.round(g.totalFmKg / g.days)]).sort(), [['kuehe', 1000], ['rinder', 300]]);
  // Verwurf zählt beim Lager über denselben Zeitraum, nicht beim Verbrauch
  const lost = at([...cows, ...heifers, ev(EVENT_TYPES.discardRecorded, dec(22, '07'), { feedId: 'gras', storageId: 'fs1', fmKg: 800 })], dec(23, '08'));
  close(lost.feeds.gras.usePerDayFmKg, 1300);
  close(lost.storages.fs1.usePerDayFmKg, 1300 + 800 / lost.feeds.gras.useDays);
  // Ballen nach Bedarf alle 5 Tage: Nur der neue, seit einem Tag laufende liegt im Zeitraum, der davor zählt mit
  const onDemand = [f('rinder', dec(12, '08'), null, 500), f('rinder', dec(17, '08'), null, 500), f('rinder', dec(22, '08'), null, 500)];
  close(at(onDemand, dec(23, '08')).feeds.gras.usePerDayFmKg, 100);
  close(at(onDemand, dec(24, '20')).feeds.gras.usePerDayFmKg, 100);
});

test('Reichweite: Heute früher gefüttert als vor einer Woche – 8 Fütterungen reichen 8 Tage, nicht 7', () => {
  const f = (at) => ev(EVENT_TYPES.feedingCompleted, at, { hours: 24, items: [{ itemId: 'i', feedId: 'gras' }], steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), fmKg: 220 }] }], totals: {} });
  // 21.–27.12. um 07:42, am 28.12. schon um 06:28. Die Fütterung vom 21.12. liegt um 06:50 noch im Zeitraum
  const events = [stored('b1', 1, 'gras', 'fs1', 50000), ...[21, 22, 23, 24, 25, 26, 27].map((d) => f(`2026-12-${d}T07:42:00.000Z`)), f('2026-12-28T06:28:00.000Z')];
  const at = (asOf) => computeStock(events, { feeds, storages, asOf });
  const s = at('2026-12-28T06:50:00.000Z');
  const span = (Date.parse('2026-12-29T06:28:00.000Z') - Date.parse('2026-12-21T07:42:00.000Z')) / 86_400_000;
  assert.equal(s.feeds.gras.usage.entries.length, 8);
  close(s.feeds.gras.useDays, span);
  close(s.feeds.gras.usePerDayFmKg, (8 * 220) / span);
  close(s.storages.fs1.usePerDayFmKg, (8 * 220) / span);
  assert.equal(s.feeds.gras.usage.from, '2026-12-21T07:42:00.000Z');
  // Kein Sprung, wenn die Fütterung vom 21.12. aus dem Zeitraum fällt
  const later = at('2026-12-28T07:45:00.000Z').feeds.gras;
  assert.equal(later.usage.entries.length, 7);
  assert.ok(Math.abs(later.usePerDayFmKg / s.feeds.gras.usePerDayFmKg - 1) < 0.01);
});

test('Rechnung zur Reichweite: Entnahmen im Zeitraum mit Art, Menge und wie lange sie reichen', () => {
  const f = (at, hours, kg, eid) => ev(EVENT_TYPES.feedingCompleted, at, { hours, groupName: 'Kühe', items: [{ itemId: 'i', feedId: 'gras' }], steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), fmKg: kg }] }], totals: {} }, eid);
  const events = [stored('b1', 1, 'gras', 'fs1', 5000), f('2026-11-29T07:43:00.000Z', 23, 235, 'f1'), f('2026-11-30T07:24:00.000Z', 24, 245, 'f2')];
  const s = computeStock(events, { feeds, storages, asOf: '2026-11-30T07:27:00.000Z' });
  const u = s.feeds.gras.usage;
  assert.deepEqual(u.entries.map((x) => [x.kind, x.eventId, x.fmKg, x.until]), [['feeding', 'f1', 235, '2026-11-30T06:43:00.000Z'], ['feeding', 'f2', 245, '2026-12-01T07:24:00.000Z']]);
  assert.equal(u.from, '2026-11-29T07:43:00.000Z');
  assert.equal(u.to, '2026-12-01T07:24:00.000Z');
  close(u.totalFmKg, 480);
  close(u.days, s.feeds.gras.useDays);
});

test('Verbrauch vor der ersten Charge ist Altbestand: zählt für den Verbrauch je Tag, wird aber nicht abgebucht', () => {
  const events = [feeding(2, { gras: 400 }), stored('b1', 3, 'gras', 'fs1', 5000), feeding(3, { gras: 600 })];
  const s = computeStock(events, { feeds, storages, asOf: day(4) });
  close(s.batches.b1.remainingFmKg, 4400);
  close(s.feeds.gras.preStockFmKg, 400);
  close(s.feeds.gras.recentPreStockFmKg, 400);
  close(s.feeds.gras.unbookedFmKg, 0);
  assert.equal(s.warnings.length, 0);
  assert.ok(s.feeds.gras.usage.totalFmKg > 999);
  // Ist das Silo später leer, fehlt wirklich eine Einlagerung: dann bleibt es eine Warnung
  const empty = computeStock([...events, feeding(4, { gras: 5000 })], { feeds, storages, asOf: day(5) });
  close(empty.feeds.gras.unbookedFmKg, 600);
  assert.ok(empty.warnings.some((w) => w.code === 'noStock'));
});

test('Tagesverbrauch der Zufütterung wird anteilig über den Tag gebucht (Einlagerung und Inventur mitten am Tag)', () => {
  const mk = (eid, type, at, payload) => makeEvent({ id: eid, type, deviceId: 'd', occurredAt: at, recordedAt: at, payload });
  const mlf = { mlf: { id: 'mlf', name: 'MLF', dmFraction: 0.88 } };
  // 29.11. in Berlin: 28.11. 23:00 bis 29.11. 23:00 UTC. Charge um 05:00 UTC (6 h nach Tagesbeginn), Inventur um 17:00 UTC
  const events = [
    mk('b1', EVENT_TYPES.batchStored, '2026-11-29T05:00:00.000Z', { feedId: 'mlf', storageId: 'fs1', fmKg: 9000 }),
    mk('u1', EVENT_TYPES.supplementConsumed, '2026-11-30T07:00:00.000Z', { feedId: 'mlf', from: '2026-11-29', to: '2026-11-29', fmKg: 240 }),
    mk('i1', EVENT_TYPES.inventoryCounted, '2026-11-29T17:00:00.000Z', { batchId: 'b1', fmKg: 8880 }),
  ];
  // Zum Stand der Inventur sind 12 von 24 Stunden mit Charge vergangen: 120 kg, Inventur passt genau
  const s = computeStock(events, { feeds: mlf, storages, asOf: '2026-11-30T08:00:00.000Z' });
  close(s.inventoryLog[0].diffFmKg, 0);
  // 6 h vor der Charge: Altbestand; 6 h nach der Inventur: von der Charge
  close(s.feeds.mlf.preStockFmKg, 60);
  close(s.batches.b1.remainingFmKg, 8880 - 60);
  close(s.feeds.mlf.usage.totalFmKg, 240);
});

test('Ballen nach Bedarf: eine Vorlage reicht bis zur nächsten derselben Gruppe; die gerade laufende zählt noch nicht', () => {
  const bale = (at, kg, eid, groups = ['bulle', 'rinder']) => ev(EVENT_TYPES.feedingCompleted, at, { hours: null, openEnded: true, baleFeeding: true, groupId: groups[0], groups: groups.map((groupId) => ({ groupId })),
    items: [{ itemId: 'i', feedId: 'gras' }], steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), fmKg: kg }] }], totals: {} }, eid);
  // Samstag Mittag ein Ballen, Montag Nachmittag der nächste: der erste hat 52 Stunden gereicht
  const events = [stored('b1', 1, 'gras', 'fs1', 50000), bale('2026-11-28T11:00:00.000Z', 700, 'v1'), bale('2026-11-30T15:00:00.000Z', 700, 'v2')];
  const s = computeStock(events, { feeds, storages, asOf: '2026-11-30T16:00:00.000Z' });
  close(s.feeds.gras.useDays, 52 / 24);
  close(s.feeds.gras.usePerDayFmKg, 700 / (52 / 24));
  const u = s.feeds.gras.usage;
  assert.equal(u.entries.find((x) => x.eventId === 'v1').until, '2026-11-30T15:00:00.000Z');
  assert.equal(u.entries.find((x) => x.eventId === 'v2').running, true);
  close(u.totalFmKg, 700);
  // Vom Bestand ist der laufende Ballen natürlich schon abgebucht
  close(s.batches.b1.remainingFmKg, 48600);
  // Mehrere Gruppen: reicht bis die letzte Gruppe wieder etwas bekommt
  const split = computeStock([...events.slice(0, 2), bale('2026-11-29T11:00:00.000Z', 300, 'v3', ['bulle']), events[2]], { feeds, storages, asOf: '2026-11-30T16:00:00.000Z' });
  assert.equal(split.feeds.gras.usage.entries.find((x) => x.eventId === 'v1').until, '2026-11-30T15:00:00.000Z');
});

/** Vorlage nach Bedarf am Tag d um h Uhr */
function onDemand(d, h, lines) {
  const when = day(d, h);
  const p = buildBaleFeedingPayload({ groups: [{ groupId: 'g', groupName: 'Rinder', animalCount: 10 }], lines, completedAt: when, newId: id });
  return ev(EVENT_TYPES.feedingCompleted, when, p);
}

test('Vorlage nach Bedarf in kg: bucht von der gewählten Charge und läuft bis zur nächsten Fütterung', () => {
  const base = [stored('alt', 1, 'gras', 'fs1', 3000), stored('neu', 2, 'gras', 'fs2', 3000)];
  const silo = onDemand(3, 17, [{ batchId: 'neu', feedId: 'gras', name: 'Gras', dmFraction: 0.3, fmKg: 400 }]);
  let s = computeStock([...base, silo], { feeds, storages, asOf: day(4, 12) });
  close(s.batches.neu.remainingFmKg, 2600);
  close(s.batches.alt.remainingFmKg, 3000);
  assert.equal(s.feeds.gras.usage.entries.at(-1).running, true);
  const next = onDemand(4, 7, [{ batchId: 'alt', feedId: 'gras', name: 'Gras', dmFraction: 0.3, fmKg: 100 }]);
  s = computeStock([...base, silo, next], { feeds, storages, asOf: day(4, 12) });
  const use = s.feeds.gras.usage.entries.find((x) => x.eventId === silo.id);
  assert.equal(use.until, next.occurredAt);
  assert.ok(!use.running);
});

test('Vorlage aus dem Mischlager: nach Anteilen je Futtermittel, zuerst aus diesem Lager', () => {
  const mixed = { ...storages, mix: { id: 'mix', name: 'Mischsilo', withdrawal: 'together' } };
  const components = [{ feedId: 'gras', name: 'Gras', share: 0.75, dmFraction: 0.3 }, { feedId: 'ps', name: 'PS', share: 0.25, dmFraction: 0.22 }];
  const events = [stored('alt', 1, 'gras', 'fs1', 3000), stored('m-gras', 2, 'gras', 'mix', 3000), stored('m-ps', 2, 'ps', 'mix', 1000),
    onDemand(3, 17, [{ feedId: '@storage:mix', name: 'Mischsilo', dmFraction: 0.28, fmKg: 400, components }])];
  const s = computeStock(events, { feeds, storages: mixed, asOf: day(4) });
  close(s.batches['m-gras'].remainingFmKg, 2700);
  close(s.batches['m-ps'].remainingFmKg, 900);
  close(s.batches.alt.remainingFmKg, 3000);
});

test('Silo-Vorlage am Abend beendet die offene Ballen-Vorlage vom Morgen', () => {
  const bales = onDemand(3, 7, [{ batchId: 'b', feedId: 'gras', name: 'Gras', dmFraction: 0.3, count: 1, kgPerBale: 500 }]);
  const silo = onDemand(3, 19, [{ batchId: 's', feedId: 'ps', name: 'PS', dmFraction: 0.22, fmKg: 200 }]);
  assert.equal(onDemandHours([bales, silo]).get(bales.id).get('g'), 12);
});

test('Verbrauch ohne Futteraufnahme: Fütterungen buchen solche Futtermittel (vor dem ersten Stand) normal ab, auch im Mischlager', () => {
  const withStraw = { ...feeds, stroh: { id: 'stroh', name: 'Stroh', dmFraction: 0.86, consumption: { input: 'bales' } } };
  const s = computeStock([stored('st', 1, 'stroh', 'fs1', 3000), stored('g1', 1, 'gras', 'fs2', 10000), feeding(2, { stroh: 200, gras: 2000 })],
    { feeds: withStraw, storages, asOf: day(3) });
  close(s.batches.st.remainingFmKg, 2800);
  close(s.batches.g1.remainingFmKg, 8000);
  assert.equal(s.feeds.stroh.unbookedFmKg, 0);
  assert.ok(s.costLog.some((c) => c.feedId === 'stroh'));
  // als Komponente eines Mischlagers
  const mixStorages = { ...storages, mix: { id: 'mix', name: 'Misch', withdrawalMode: 'together' } };
  const components = [{ feedId: 'gras', name: 'Gras', share: 0.5, dmFraction: 0.3 }, { feedId: 'stroh', name: 'Stroh', share: 0.5, dmFraction: 0.86 }];
  const m = computeStock([stored('mg', 1, 'gras', 'mix', 1000), stored('ms', 1, 'stroh', 'mix', 1000),
    ev(EVENT_TYPES.feedingCompleted, day(2, 7), { items: [{ itemId: 'i', feedId: '@storage:mix' }], steps: [{ kind: 'load', itemId: 'i', readings: [{ fmKg: 200 }] }], totals: {}, feeds: { '@storage:mix': { name: 'Misch', dmFraction: 0.5, components } } })],
  { feeds: withStraw, storages: mixStorages, asOf: day(3) });
  close(m.batches.mg.remainingFmKg, 900);
  close(m.batches.ms.remainingFmKg, 900);
});

test('TM-Preis: Vorschlag übernimmt den Bezug, Preisänderung ersetzt die Eingabe', () => {
  const events = [stored('b1', 1, 'ps', 'fs2', 20000, { pricePerTDm: 180 })];
  assert.deepEqual(suggestBatchPrice(events, 'ps'), { value: 180, basis: 'dm' });
  const changed = [...events, ev(EVENT_TYPES.batchPriceChanged, day(15), { batchId: 'b1', pricePerT: 45, provisional: false })];
  assert.deepEqual(suggestBatchPrice(changed, 'ps'), { value: 45, basis: 'fm' });
  const b = computeStock(changed, { feeds, storages, asOf: day(16) }).batches.b1;
  assert.equal(b.pricePerT, 45);
  assert.equal(b.pricePerTDm, undefined);
});

test('batchPrices: eingegebener Preis bleibt, der andere folgt dem aktuellen TS-Gehalt', () => {
  close(batchPrices({ pricePerTDm: 200 }, { dmFraction: 0.35 }).fm, 70);
  close(batchPrices({ pricePerTDm: 200, dmFraction: 0.4 }, { dmFraction: 0.35 }).fm, 80);
  assert.equal(batchPrices({ pricePerTDm: 200 }, { dmFraction: 0.35 }).dm, 200);
  close(batchPrices({ pricePerT: 70 }, { dmFraction: 0.35 }).dm, 200);
  assert.equal(batchPrices({ pricePerT: 70 }, { dmFraction: 0.35 }).basis, 'fm');
  assert.equal(batchPrices({ pricePerTDm: 200 }, undefined).fm, undefined);
  assert.deepEqual(batchPrices({}, { dmFraction: 0.3 }), {});
  // Charge aus der Bestandsrechnung: Umrechnung mit dem TS bei der Einlagerung, nicht dem aktuellen
  close(batchPrices({ pricePerT: 58, refDmFraction: 0.29 }, { dmFraction: 0.27 }).dm ?? 0, 200);
});

// Bestand in TM: TS-Änderungen am Futtermittel ändern die TM im Lager nicht, Entnahmen gehen mit ihrem TS ab
const dmChange = (at, feedId, from, to) => ev(EVENT_TYPES.masterDataChanged, at, { entity: 'feed', entityId: feedId, changes: [{ field: 'dmFraction', from, to }] });
/** Fütterung mit gespeichertem TS je Futtermittel, TM je Waageneingabe */
function feedingDm(d, feedId, fmKg, dmFraction, eventId = id()) {
  return ev(EVENT_TYPES.feedingCompleted, day(d, 7), {
    items: [{ itemId: `i-${feedId}`, feedId }], feeds: { [feedId]: { name: feedId, dmFraction } },
    steps: [{ stepId: `s-${feedId}`, kind: 'load', itemId: `i-${feedId}`, readings: [{ id: id(), feedId, fmKg, dmKg: fmKg * dmFraction }] }], totals: {},
  }, eventId);
}

test('Bestand in TM: Senkung des TS (Regen) mindert nicht die TM im Silo, Entnahmen mit ihrem TS (Außensilo 07.–16.12.)', () => {
  const silage = { gras: { id: 'gras', name: 'Grassilage', dmFraction: 0.27 } };
  const events = [
    dmChange(day(1, 5), 'gras', undefined, 0.29),
    stored('b1', 1, 'gras', 'fs1', 380000),
    ev(EVENT_TYPES.inventoryCounted, day(7, 6), { batchId: 'b1', fmKg: 312303 }),
    feedingDm(7, 'gras', 2585, 0.29),
    dmChange(day(9, 6), 'gras', 0.29, 0.28),
    feedingDm(9, 'gras', 2555, 0.28),
    dmChange(day(12, 6), 'gras', 0.28, 0.27),
    feedingDm(12, 'gras', 2780, 0.27),
  ];
  const s = computeStock(events, { feeds: silage, storages, asOf: day(13) });
  const b = s.batches.b1;
  const dm = 312303 * 0.29 - 2585 * 0.29 - 2555 * 0.28 - 2780 * 0.27;
  close(b.refDmFraction, 0.29);
  close(b.storedDmKg, 380000 * 0.29, 1e-6);
  close(b.remainingDmKg, dm, 1e-6);
  close(b.fedFmKg, 2585 + 2555 + 2780);
  close(b.fedDmKg, 2585 * 0.29 + 2555 * 0.28 + 2780 * 0.27, 1e-6);
  // FM zur Anzeige mit dem aktuellen TS
  close(b.remainingFmKg, dm / 0.27, 1e-6);
  close(s.storages.fs1.remainingDmKg, dm, 1e-6);
  close(s.feeds.gras.remainingDmKg, dm, 1e-6);
  // Entnahmen für Lagerdichte und Reichweite mit dem TS der Fütterung
  close(s.withdrawals.fs1.reduce((x, w) => x + w.dmKg, 0), 2585 * 0.29 + 2555 * 0.28 + 2780 * 0.27, 1e-6);
});

test('Bestand in TM: Inventur mit dmKg gilt in TM, ohne dmKg mit dem TS zum Zeitpunkt der Inventur', () => {
  const silage = { gras: { id: 'gras', name: 'Grassilage', dmFraction: 0.25 } };
  const base = [dmChange(day(1, 5), 'gras', undefined, 0.3), stored('b1', 1, 'gras', 'fs1', 100000), dmChange(day(5, 6), 'gras', 0.3, 0.25)];
  const a = computeStock([...base, ev(EVENT_TYPES.inventoryCounted, day(6), { batchId: 'b1', fmKg: 80000 })], { feeds: silage, storages, asOf: day(7) });
  close(a.batches.b1.remainingDmKg, 80000 * 0.25, 1e-6);
  close(a.batches.b1.inventoryDiffDmKg, 80000 * 0.25 - 100000 * 0.3, 1e-6);
  const c = computeStock([...base, ev(EVENT_TYPES.inventoryCounted, day(6), { batchId: 'b1', fmKg: 90000, dmKg: 27000 })], { feeds: silage, storages, asOf: day(7) });
  close(c.batches.b1.remainingDmKg, 27000, 1e-6);
  close(c.batches.b1.remainingFmKg, 27000 / 0.25, 1e-6);
});

test('Bestand in TM: Charge mit eigenem TS und Verwurf mit dem TS zum Zeitpunkt des Verwurfs', () => {
  const silage = { gras: { id: 'gras', name: 'Grassilage', dmFraction: 0.25 } };
  const events = [
    dmChange(day(1, 5), 'gras', undefined, 0.3),
    stored('b1', 1, 'gras', 'fs1', 10000),
    stored('b2', 2, 'gras', 'fs2', 10000, { dmFraction: 0.4 }),
    dmChange(day(3, 6), 'gras', 0.3, 0.25),
    ev(EVENT_TYPES.discardRecorded, day(4), { batchId: 'b1', feedId: 'gras', fmKg: 400, reason: 'Schimmel' }),
  ];
  const s = computeStock(events, { feeds: silage, storages, asOf: day(5) });
  close(s.batches.b1.remainingDmKg, 10000 * 0.3 - 400 * 0.25, 1e-6);
  close(s.batches.b1.discardedDmKg, 100, 1e-6);
  close(s.batches.b2.refDmFraction, 0.4);
  close(s.batches.b2.remainingDmKg, 4000, 1e-6);
  close(s.batches.b2.remainingFmKg, 10000);
});

test('Bestandsverlauf rechnet wie der Bestand je Zeitpunkt, auch bei Lagern „nacheinander“, Ständen und Zufütterung', () => {
  const master = {
    gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 }, mais: { id: 'mais', name: 'Mais', dmFraction: 0.35 }, ps: { id: 'ps', name: 'Pressschnitzel', dmFraction: 0.22 },
    heu: { id: 'heu', name: 'Heu', dmFraction: 0.86, consumption: { input: 'amount', perDayFmKg: 20 } }, kf: { id: 'kf', name: 'Kraftfutter', dmFraction: 0.88 },
  };
  const places = { fs1: { id: 'fs1', name: 'Fahrsilo 1', withdrawal: 'sequential' }, fs2: { id: 'fs2', name: 'Fahrsilo 2' } };
  const md = (entity, entityId, fields) => ev(EVENT_TYPES.masterDataChanged, day(1, 1), { entity, entityId, changes: Object.entries(fields).map(([field, to]) => ({ field, to })) });
  const events = [
    ...Object.values(master).map((f) => md('feed', f.id, { name: f.name, dmFraction: f.dmFraction })),
    md('feedGroup', 'kuehe', { name: 'Kühe', animalCount: 10 }),
    md('ration', 'r', { groupId: 'kuehe', name: 'R', validFrom: '2026-11-01', items: [], sequence: { steps: [] }, supplements: [{ id: 'z', groupId: 'kuehe', feedId: 'kf', mode: 'station', amount: { value: 2, basis: 'fm', per: 'animal' } }] }),
    stored('m1', 1, 'mais', 'fs1', 3000), stored('g1', 2, 'gras', 'fs1', 9000), stored('g2', 3, 'gras', 'fs2', 1500),
    stored('p1', 1, 'ps', 'fs2', 4000), stored('h1', 1, 'heu', 'fs2', 2000), stored('k1', 1, 'kf', 'fs2', 500),
    ...[3, 4, 5, 6, 7, 8].map((d) => feeding(d, { gras: 700, mais: 600, ps: 300 })),
    ev(EVENT_TYPES.feedLevelRecorded, day(4), { feedId: 'heu', fmKg: 1800 }), ev(EVENT_TYPES.feedLevelRecorded, day(7), { feedId: 'heu', fmKg: 1500 }),
    ev(EVENT_TYPES.batchMoved, day(5, 9), { batchId: 'p1', toStorageId: 'fs1', fmKg: 1000 }),
    ev(EVENT_TYPES.discardRecorded, day(6, 9), { batchId: 'g1', feedId: 'gras', fmKg: 200, reason: 'Schimmel' }),
    ev(EVENT_TYPES.inventoryCounted, day(7, 9), { batchId: 'g1', fmKg: 6000 }),
    ev(EVENT_TYPES.supplementConsumed, day(6, 8), { feedId: 'kf', from: '2026-11-03', to: '2026-11-05', fmKg: 75 }),
  ];
  const at = [2, 3, 4, 5, 6, 7, 8, 9].flatMap((d) => [day(d, 7), day(d, 20)]);
  for (const feedIds of [['gras'], ['mais'], ['ps', 'heu'], ['kf']]) {
    const history = stockHistory(events, { feeds: master, storages: places, feedIds, at });
    at.forEach((asOf, i) => {
      const full = computeStock(events, { feeds: master, storages: places, asOf });
      for (const f of feedIds) {
        close(history[i][f]?.remainingFmKg ?? 0, full.feeds[f]?.remainingFmKg ?? 0);
        close(history[i][f]?.remainingDmKg ?? 0, full.feeds[f]?.remainingDmKg ?? 0);
      }
    });
  }
  // Gras war bis zum Ende des Maises gesperrt: Der Verlauf muss den Mais mitrechnen, obwohl er nicht gefragt ist
  assert.ok(computeStock(events, { feeds: master, storages: places, asOf: day(4, 20) }).batches.g1.remainingFmKg === 9000);
});

test('Futterkosten mit schon gerechnetem Lager sind dieselben wie ohne', () => {
  const events = [stored('b1', 1, 'gras', 'fs1', 10000, { pricePerT: 60 }), feeding(2, { gras: 2500 }), feeding(3, { gras: 2600 })];
  const o = { feeds, storages, asOf: day(4) };
  const period = { ...o, from: '2026-11-01', to: '2026-11-04' };
  assert.deepEqual(feedCosts(events, { ...period, stock: computeStock(events, o) }), feedCosts(events, period));
});

test('Leere Chargen sperren nichts und kommen nach einer Inventur wieder dazu', () => {
  const lager = { fs1: { id: 'fs1', name: 'Fahrsilo 1', withdrawal: 'sequential' } };
  const events = [stored('a', 1, 'gras', 'fs1', 1000), stored('b', 2, 'gras', 'fs1', 5000), feeding(3, { gras: 1000 }),
    ev(EVENT_TYPES.inventoryCounted, day(4), { batchId: 'a', fmKg: 300 }), feeding(5, { gras: 200 })];
  const s = computeStock(events, { feeds, storages: lager, asOf: day(6) });
  close(s.batches.a.remainingFmKg, 100);
  close(s.batches.b.remainingFmKg, 5000);
  assert.deepEqual(s.nextOrder.gras, ['a']);
});

test('Lager „nacheinander“: Wird die erste Charge in einer Fütterung leer, kommt der Rest aus der nächsten desselben Futtermittels', () => {
  const lager = { fs1: { id: 'fs1', name: 'Fahrsilo 1', withdrawal: 'sequential' } };
  const s = computeStock([stored('a', 1, 'gras', 'fs1', 1000), stored('b', 2, 'gras', 'fs1', 5000), feeding(3, { gras: 1500 })], { feeds, storages: lager, asOf: day(4) });
  close(s.batches.a.remainingFmKg, 0);
  close(s.batches.b.remainingFmKg, 4500);
  assert.deepEqual(s.warnings, []);
  // Liegt ein anderes Futtermittel dazwischen, bleibt es gesperrt
  const other = computeStock([stored('a', 1, 'gras', 'fs1', 1000), stored('p', 2, 'ps', 'fs1', 800), stored('b', 3, 'gras', 'fs1', 5000), feeding(4, { gras: 1500 })], { feeds, storages: lager, asOf: day(5) });
  close(other.batches.b.remainingFmKg, 5000);
  assert.equal(other.warnings[0].code, 'blockedBySequence');
});

// Charge ohne bekannten TS-Gehalt: Futtermittel ohne TS, etwa weil seine Stammdaten auf diesem Gerät fehlen
const noDmFeeds = /** @type {any} */ ({ alt: { id: 'alt', name: 'Alt' } });
/** Fütterung mit bekanntem TS der Beladung */
const fedWithDm = (d, fmKg, dm) => { const e = feeding(d, { alt: fmKg }); e.payload.steps[0].readings[0].dmKg = fmKg * dm; e.payload.feeds = { alt: { dmFraction: dm } }; return e; };
const unknownStock = (/** @type {any[]} */ events, d = 9) => computeStock([stored('u', 1, 'alt', 'fs1', 1000, { pricePerT: 50 }), ...events], { feeds: noDmFeeds, storages, asOf: day(d) });

test('Charge ohne TS: Fütterung mit bekanntem TS bucht die FM ab, die gefressene TM bleibt erhalten', () => {
  const s = unknownStock([fedWithDm(2, 100, 0.3)]);
  close(s.batches.u.remainingFmKg, 900);
  close(s.batches.u.fedFmKg, 100);
  close(s.batches.u.fedDmKg, 30);
  assert.equal(s.batches.u.remainingDmKg, 0);
  assert.equal(s.batches.u.dmUnknown, true);
  assert.deepEqual(s.costLog.map((c) => [c.fmKg, c.dmKg]), [[100, 30]]);
  // Reichweite in FM: 100 kg am Tag, nicht „0 Tage“ wegen unbekannter TM
  assert.ok(Number(unknownStock([fedWithDm(2, 100, 0.3)], 3).feeds.alt.daysLeft) > 5);
  assert.ok(Number(unknownStock([fedWithDm(2, 100, 0.3)], 3).storages.fs1.daysLeft) > 5);
  // Ganz leer gefüttert: Der Überschuss fehlt als Bestand
  const over = unknownStock([fedWithDm(2, 1200, 0.3)]);
  close(over.batches.u.remainingFmKg, 0);
  close(over.feeds.alt.unbookedFmKg, 200);
});

test('Charge ohne TS: Umlagerung, Verwurf und Inventur zählen in FM, TM bleibt unbekannt', () => {
  const fed = fedWithDm(5, 100, 0.3);
  fed.payload.batches = { alt: 'u' };
  const s = unknownStock([
    ev(EVENT_TYPES.batchMoved, day(2), { batchId: 'u', toStorageId: 'fs2', fmKg: 400, dmKg: 120 }, 'm'),
    ev(EVENT_TYPES.discardRecorded, day(3), { feedId: 'alt', batchId: 'u', fmKg: 50 }),
    ev(EVENT_TYPES.inventoryCounted, day(4), { batchId: 'm', fmKg: 380, dmKg: 114 }),
    fed,
  ]);
  close(s.batches.u.remainingFmKg, 450);
  close(s.batches.u.movedFmKg, 400);
  close(s.batches.u.discardedFmKg, 50);
  close(s.batches.m.storedFmKg, 400);
  close(s.batches.m.remainingFmKg, 380);
  close(s.batches.m.inventoryDiffFmKg, -20);
  for (const b of [s.batches.u, s.batches.m]) assert.deepEqual([b.remainingDmKg, b.storedDmKg, b.discardedDmKg, b.movedDmKg ?? 0, b.inventoryDiffDmKg, b.dmUnknown], [0, 0, 0, 0, 0, true]);
  assert.deepEqual(s.inventoryLog.map((x) => x.diffDmKg), [0]);
});

test('Charge ohne TS: Preis wird nicht zwischen FM und TM umgerechnet, Kosten nur mit passender Menge', () => {
  const b = unknownStock([]).batches.u;
  assert.deepEqual(batchPrices(b, undefined), { fm: 50, basis: 'fm' });
  assert.equal(batchPricePerTDm(b, undefined), undefined);
  assert.deepEqual(batchPrices({ dmUnknown: true, refDmFraction: 1, pricePerTDm: 200 }, undefined), { dm: 200, basis: 'dm' });
  const cost = (/** @type {any} */ price, /** @type {any} */ feed) => feedCosts([stored('u', 1, 'alt', 'fs1', 1000, price), feed], { from: '2026-11-01', to: '2026-11-09', feeds: noDmFeeds, storages, asOf: day(9) });
  close(cost({ pricePerT: 50 }, fedWithDm(2, 100, 0.3)).totalEur, 5);
  close(cost({ pricePerTDm: 200 }, fedWithDm(2, 100, 0.3)).totalEur, 6);
  // TM der Fütterung auch unbekannt: ohne Preis statt mit 100 % TS gerechnet
  const open = cost({ pricePerTDm: 200 }, feeding(2, { alt: 100 }));
  assert.equal(open.totalEur, 0);
  assert.ok(open.unpriced.alt);
});

test('Einlagerung vor das Anlegen des Futtermittels zurückdatiert: Spätere TS-Änderungen ändern die TM im Lager nicht', () => {
  const dm = (/** @type {number} */ d, /** @type {number|undefined} */ from, /** @type {number} */ to) => ev(EVENT_TYPES.masterDataChanged, day(d), { entity: 'feed', entityId: 'gras', changes: [{ field: 'dmFraction', ...(from ? { from } : {}), to }] });
  const events = [stored('alt', 1, 'gras', 'fs1', 100000), dm(5, undefined, 0.3)];
  const at = (/** @type {any[]} */ list, /** @type {number} */ now) => computeStock(list, { feeds: { gras: { ...feeds.gras, dmFraction: now } }, storages, asOf: day(20) }).batches.alt;
  close(at(events, 0.3).remainingDmKg, 30000);
  const later = at([...events, dm(10, 0.3, 0.27)], 0.27);
  close(later.remainingDmKg, 30000);
  close(later.refDmFraction, 0.3);
});

test('Gefüttert ohne Bestand oder ohne Lagerführung: Die TM der Fütterung steht auch in den Buchungen', () => {
  const feed = (/** @type {string} */ feedId) => { const e = feeding(3, { [feedId]: 100 }); e.payload.steps[0].readings[0].dmKg = 35; return e; };
  const log = (/** @type {any[]} */ events) => computeStock(events, { feeds, storages, asOf: day(5) }).costLog.map((c) => [c.batchId, c.fmKg, Math.round(Number(c.dmKg) * 1e6) / 1e6]);
  assert.deepEqual(log([feed('gras')]), [[null, 100, 35]], 'Altbestand');
  assert.deepEqual(log([stored('b', 1, 'gras', 'fs1', 40, { dmFraction: 0.35 }), feed('gras')]), [['b', 40, 14], [null, 60, 21]], 'mehr gefüttert als da war');
  assert.deepEqual(log([feed('min')]), [[null, 100, 35]], 'ohne Lagerführung');
});

test('Letzte Füllungen: neueste zuerst, auch leere, ohne Umgelagertes und Stornos, höchstens so viele wie gewünscht', () => {
  const events = [
    stored('b1', 1, 'gras', 'fs1', 1000), stored('b2', 5, 'gras', 'fs2', 3000, { count: 10 }), stored('b3', 6, 'gras', 'fs1', 9000), stored('p1', 7, 'ps', 'fs1', 500),
    feeding(2, { gras: 1000 }), ev(EVENT_TYPES.batchMoved, day(8), { batchId: 'b2', toStorageId: 'fs1', fmKg: 1500 }, 'm1'), ev(EVENT_TYPES.entryVoided, day(9), { eventId: 'b3' }),
  ];
  const s = computeStock(events, { feeds, storages, asOf: day(10) });
  assert.deepEqual(lastRefills(s, 'gras'), [
    { batchId: 'b2', at: day(5), fmKg: 3000, count: 10, storageId: 'fs2' },
    { batchId: 'b1', at: day(1), fmKg: 1000, storageId: 'fs1' },
  ]);
  assert.equal(lastRefills(s, 'gras', 1).length, 1);
  assert.deepEqual(lastRefills(s, 'min'), []);
});
