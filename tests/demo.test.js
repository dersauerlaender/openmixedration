// Demo-Daten: gültig, vollständig, reproduzierbar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoEvents } from '../src/app/demo-data.js';
import { validateEvent, projectMasterData, validateRation, computeStock, feedingReport, feedingHistory, activeRation } from '../src/core/index.js';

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

test('Demo-Daten: 21 Fütterungen bis gestern, Lager ohne Warnungen, Verwurf und Inventur', () => {
  const events = build('2026-11-28');
  const history = feedingHistory(events);
  assert.equal(history.length, 42);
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
  assert.equal(later.length, 42);
  assert.ok(later[0].event.occurredAt.startsWith('2027-03-14'));
});
