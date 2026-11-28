// Mischsilo: Silo als Position in der Ration, Abbuchung nach dem Verhältnis der eingelagerten Mengen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEvent, EVENT_TYPES, computeStock, storageMixFeeds, storageFeedId, feedingTargets, feedingReport, feedRanges,
  buildManualFeedingPayload, validateRation,
} from '../src/core/index.js';
import { feeds as baseFeeds } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0193d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const feeds = { ...baseFeeds, mais: { id: 'mais', name: 'Mais 26', dmFraction: 0.35 } };
const storages = { fs2: { id: 'fs2', name: 'Fahrsilo 2', mixed: true }, fs1: { id: 'fs1', name: 'Fahrsilo 1' } };
const master = (rations = {}) => ({ feed: feeds, storage: storages, feedGroup: { g: { id: 'g', name: 'Laktierende', animalCount: 60 } }, ration: rations, feedCategory: {}, device: {} });

/** Fahrsilo 2: 300 t Gras unten, 150 t Mais obendrauf (Verhältnis 2 : 1) */
const stored = () => [
  ev(EVENT_TYPES.batchStored, '2026-06-01T10:00:00.000Z', { feedId: 'gras2', storageId: 'fs2', fmKg: 300000, dmFraction: 0.3 }, 'b-gras'),
  ev(EVENT_TYPES.batchStored, '2026-10-01T10:00:00.000Z', { feedId: 'mais', storageId: 'fs2', fmKg: 150000 }, 'b-mais'),
  ev(EVENT_TYPES.batchStored, '2026-06-01T10:00:00.000Z', { feedId: 'gras2', storageId: 'fs1', fmKg: 1000 }, 'b-gras-fs1'),
];
const asOf = '2026-11-28T12:00:00.000Z';

test('storageMixFeeds: Silo mit Anteilen nach eingelagerter Menge und gemitteltem TS-Gehalt', () => {
  const stock = computeStock(stored(), { feeds, storages, asOf });
  const mix = storageMixFeeds(stock, master());
  const f = mix[storageFeedId('fs2')];
  assert.equal(f.name, 'Fahrsilo 2 (Gras 2. Schnitt + Mais 26)');
  assert.equal(f.storageId, 'fs2');
  assert.deepEqual(f.components.map((c) => [c.feedId, Math.round(c.share * 1000) / 1000]), [['gras2', 0.667], ['mais', 0.333]]);
  close(f.dmFraction, (2 / 3) * 0.3 + (1 / 3) * 0.35);
  // Nur ausdrücklich als Mischlager markierte Lagerorte stehen als Position zur Wahl
  assert.equal(mix[storageFeedId('fs1')], undefined);
});

function rationWithSilo() {
  return {
    id: 'r', groupId: 'g', name: 'Laktierende', validFrom: '2026-11-01', refusalAllowance: 0, defaultIntervalHours: 24,
    items: [{ kind: 'feed', id: 'i-silo', feedId: storageFeedId('fs2'), amount: { value: 30, basis: 'fm', per: 'animal' } }],
    sequence: { free: false, timing: false, steps: [{ kind: 'load', id: 's1', itemId: 'i-silo', quantity: { type: 'fixed' } }] },
  };
}

test('Ration mit Silo-Position: rechnet und prüft wie ein Futtermittel', () => {
  const stock = computeStock(stored(), { feeds, storages, asOf });
  const all = { ...feeds, ...storageMixFeeds(stock, master()) };
  assert.deepEqual(validateRation(rationWithSilo(), all, master().feedGroup), []);
  const t = feedingTargets(rationWithSilo(), all, { animalCount: 60 });
  close(t.totalFmKg, 1800);
  close(t.totalDmKg, 1800 * ((2 / 3) * 0.3 + (1 / 3) * 0.35));
});

test('Fütterung aus dem Mischsilo bucht beide Futtermittel im Verhältnis ab, nur aus diesem Silo', () => {
  const stock0 = computeStock(stored(), { feeds, storages, asOf });
  const all = { ...feeds, ...storageMixFeeds(stock0, master()) };
  const payload = buildManualFeedingPayload({ ration: rationWithSilo(), feedsById: all, setup: { animalCount: 60, refusalAllowance: 0, hours: 24 }, amounts: { s1: 1800 }, completedAt: '2026-11-28T06:00:00.000Z', newId: id });
  // Anteile werden mit der Fütterung gespeichert
  assert.equal(payload.feeds[storageFeedId('fs2')].components.length, 2);
  const events = [...stored(), ev(EVENT_TYPES.feedingCompleted, '2026-11-28T06:00:00.000Z', payload)];
  const stock = computeStock(events, { feeds, storages, asOf });
  close(stock.batches['b-gras'].fedFmKg, 1200);
  close(stock.batches['b-mais'].fedFmKg, 600);
  close(stock.batches['b-gras-fs1'].fedFmKg, 0); // FIFO wäre das ältere Fahrsilo 1 gewesen, gebucht wird aber Fahrsilo 2
  // Auswertung: aufgeteilt auf die echten Futtermittel, TM mit deren TS-Gehalt
  const r = feedingReport(events, { from: '2026-11-28', to: '2026-11-28' });
  close(r.byFeed.gras2.fmKg, 1200);
  close(r.byFeed.mais.fmKg, 600);
  close(r.byFeed.gras2.dmKg, 1200 * 0.3);
  close(r.byFeed.mais.dmKg, 600 * 0.35);
  assert.equal(r.byFeed[storageFeedId('fs2')], undefined);
});

test('Reichweite: Silo-Position verteilt den geplanten Verbrauch auf die Futtermittel des Silos', () => {
  const stock = computeStock(stored(), { feeds, storages, asOf });
  const all = { ...feeds, ...storageMixFeeds(stock, master()) };
  const ranges = feedRanges({ stock, master: master({ r: rationWithSilo() }), feeds: all, today: '2026-11-28', asOf });
  const byId = Object.fromEntries(ranges.map((x) => [x.feedId, x]));
  close(byId.gras2.perDayFmKg, 1200);
  close(byId.mais.perDayFmKg, 600);
  assert.equal(byId[storageFeedId('fs2')], undefined);
});

test('Reichweite: Futtermittel direkt und im Mischsilo in derselben Ration wird nicht doppelt gezählt', () => {
  const stock = computeStock(stored(), { feeds, storages, asOf });
  const all = { ...feeds, ...storageMixFeeds(stock, master()) };
  const r = rationWithSilo();
  r.items.push({ kind: 'feed', id: 'i-gras', feedId: 'gras2', amount: { value: 5, basis: 'fm', per: 'animal' } });
  r.sequence.steps.push({ kind: 'load', id: 's2', itemId: 'i-gras', quantity: { type: 'fixed' } });
  const byId = Object.fromEntries(feedRanges({ stock, master: master({ r }), feeds: all, today: '2026-11-28', asOf }).map((x) => [x.feedId, x]));
  close(byId.gras2.perDayFmKg, 1200 + 300);
});
