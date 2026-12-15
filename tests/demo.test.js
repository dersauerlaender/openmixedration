// Demo-Daten: gültig, vollständig, reproduzierbar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoEvents } from '../src/app/demo-data.js';
import { validateEvent, projectMasterData, validateRation, computeStock, feedingReport, feedingHistory, activeRation, EVENT_TYPES, validateSiloGeometry, validateLevel, iofc } from '../src/core/index.js';

const build = (today) => {
  let n = 0;
  return buildDemoEvents({ today, newId: () => `0191f000-0000-7000-8000-${String(++n).padStart(12, '0')}`, deviceId: 'demo' });
};

test('Demo-Daten sind gültige Ereignisse mit einer gültigen Ration', () => {
  const events = build('2026-11-28');
  for (const e of events) assert.equal(validateEvent(e), null);
  const md = projectMasterData(events);
  const ration = activeRation(md.ration, 'demo-lakt', '2026-11-28');
  assert.ok(ration);
  assert.deepEqual(validateRation(ration, md.feed, md.feedGroup), []);
  const heifers = activeRation(md.ration, 'demo-rinder', '2026-11-28');
  assert.equal(heifers?.items[0].kind, 'category');
  assert.deepEqual(validateRation(heifers, md.feed, md.feedGroup), []);
});

test('Demo-Daten: 21 Mischfütterungen je Gruppe und 7 Ballenvorlagen bis gestern, Lager ohne Warnungen, Verwurf und Inventur', () => {
  const events = build('2026-11-28');
  const history = feedingHistory(events);
  assert.equal(history.length, 49);
  assert.equal(history.filter((h) => h.payload.baleFeeding).length, 7);
  assert.ok(history[0].event.occurredAt < '2026-11-28T00:00:00.000Z');
  assert.equal(history.filter((h) => h.payload.groupId === 'demo-rinder').length, 21);
  const md = projectMasterData(events);
  const stock = computeStock(events, { feeds: md.feed, storages: md.storage, asOf: '2026-11-28T12:00:00.000Z' });
  assert.equal(stock.warnings.length, 0);
  const r = feedingReport(events, { from: '2026-11-01', to: '2026-11-28', feeds: md.feed });
  assert.ok(r.losses.discardFmKg > 0);
  assert.ok(r.losses.inventoryDiffFmKg < 0);
});

test('Demo-Daten sind reproduzierbar und folgen dem Datum', () => {
  assert.deepEqual(build('2026-11-28'), build('2026-11-28'));
  const later = feedingHistory(build('2027-03-15'));
  assert.equal(later.length, 49);
  assert.ok(later[0].event.occurredAt.startsWith('2027-03-14'));
});

test('Demo-Daten nutzen alle Funktionen: Ballen-Ration, Verbrauch ohne Futteraufnahme, Silo, TS, Preis, Milch', () => {
  const events = build('2026-11-28');
  const md = projectMasterData(events);
  const types = new Set(events.map((e) => e.type));
  for (const t of [EVENT_TYPES.feedLevelRecorded, EVENT_TYPES.siloDimensioned, EVENT_TYPES.siloMeasured, EVENT_TYPES.dmMeasured, EVENT_TYPES.mixDmMeasured,
    EVENT_TYPES.batchPriceChanged, EVENT_TYPES.milkRecorded, EVENT_TYPES.milkPriceSet, EVENT_TYPES.supplementConsumed, EVENT_TYPES.discardRecorded, EVENT_TYPES.inventoryCounted]) {
    assert.ok(types.has(t), t);
  }
  const bales = activeRation(md.ration, 'demo-jv', '2026-11-28');
  assert.equal(bales?.mode, 'bales');
  assert.deepEqual(validateRation(bales, md.feed, md.feedGroup), []);
  for (const e of events.filter((x) => x.type === EVENT_TYPES.siloDimensioned)) assert.deepEqual(validateSiloGeometry(e.payload.geometry), []);
  for (const e of events.filter((x) => x.type === EVENT_TYPES.feedLevelRecorded)) assert.deepEqual(validateLevel(e.payload, md.feed[e.payload.feedId]), []);
  assert.equal(md.feedGroup['demo-lakt'].lactating, true);
  const r = iofc(events, { from: '2026-11-10', to: '2026-11-27', feeds: md.feed, storages: md.storage, groups: md.feedGroup, asOf: '2026-11-28T12:00:00.000Z', today: '2026-11-28' });
  assert.ok(r.herd.milkKg > 0 && r.herd.iofcEur > 0);
});
