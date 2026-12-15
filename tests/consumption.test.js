// Verbrauch ohne Futteraufnahme: Stände, Abschnitte, Rest je Tag, Abbuchung und Reichweite
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, computeStock, feedRanges, baleBatchStats, validateLevel, levelPoints, consumptionSegments, currentUse, lastActualUse, canVoidEntry } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0193c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const day = (d, h = 6) => `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });

const feeds = {
  lock: { id: 'lock', name: 'Lockfutter', dmFraction: 0.88, consumption: { input: 'amount', perDayFmKg: 150 } },
  heu: { id: 'heu', name: 'Heu', dmFraction: 0.86, consumption: { input: 'bales' } },
  gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 },
};
const storages = { halle: { id: 'halle', name: 'Halle', kind: 'hall' }, ballen: { id: 'ballen', name: 'Ballenlager', kind: 'bales' } };

const stored = (batchId, d, h, feedId, storageId, fmKg, extra = {}) => ev(EVENT_TYPES.batchStored, day(d, h), { feedId, storageId, fmKg, ...extra }, batchId);
const level = (d, h, payload) => ev(EVENT_TYPES.feedLevelRecorded, day(d, h), payload);
const feeding = (d, h, byFeed, extra = {}) => ev(EVENT_TYPES.feedingCompleted, day(d, h), {
  items: Object.keys(byFeed).map((feedId) => ({ itemId: `i-${feedId}`, feedId })),
  steps: Object.entries(byFeed).map(([feedId, fmKg]) => ({ kind: 'load', itemId: `i-${feedId}`, readings: [{ fmKg }] })), totals: {}, ...extra,
});

test('validateLevel: genau eine Form, passend zur Eingabeart des Futtermittels', () => {
  assert.deepEqual(validateLevel({ feedId: 'lock', fmKg: 0 }, feeds.lock), []);
  assert.deepEqual(validateLevel({ feedId: 'heu', opened: true, batchId: 'b', kgPerBale: 320 }, feeds.heu), []);
  assert.deepEqual(validateLevel({ feedId: 'heu', openFraction: 0.5 }, feeds.heu), []);
  assert.match(validateLevel({ feedId: 'lock', fmKg: -1 }, feeds.lock).join(), /0 oder größer/);
  assert.match(validateLevel({ feedId: 'heu', fmKg: 100 }, feeds.heu).join(), /Ballen/);
  assert.match(validateLevel({ feedId: 'lock', openFraction: 0.5 }, feeds.lock).join(), /kg geführt/);
  assert.match(validateLevel({ feedId: 'heu', openFraction: 1.5 }, feeds.heu).join(), /zwischen 0 und 1/);
  assert.match(validateLevel({ feedId: 'heu', opened: true, kgPerBale: 0 }, feeds.heu).join(), /Charge/);
  assert.match(validateLevel({ feedId: 'gras', fmKg: 5 }, feeds.gras).join(), /keinen/);
  assert.match(validateLevel({ feedId: 'lock', fmKg: 5, openFraction: 1 }, feeds.lock).join(), /einen Stand/);
});

test('Stand-Ereignis ist stornierbar und steht im Journal als Bestandseintrag', () => {
  const l = level(1, 8, { feedId: 'lock', fmKg: 0 });
  assert.equal(canVoidEntry(l, [l]), true);
});

test('consumptionSegments: Stand vorher + Zugänge − Abgänge − Stand nachher, Fütterungen getrennt', () => {
  const [s] = consumptionSegments([{ at: day(1), fmKg: 500 }, { at: day(7), fmKg: 300 }],
    { inflows: [{ at: day(2), fmKg: 1000 }], feedings: [{ at: day(4), fmKg: 120 }] });
  close(s.totalFmKg, 1200);
  close(s.fedFmKg, 120);
  close(s.restFmKg, 1080);
  assert.equal(s.warning, undefined);
  // Fütterungen höher als laut Stand möglich: Rest 0 mit Hinweis
  const [w] = consumptionSegments([{ at: day(1), fmKg: 500 }, { at: day(3), fmKg: 100 }], { feedings: [{ at: day(2), fmKg: 600 }] });
  assert.equal(w.restFmKg, 0);
  assert.equal(w.warning, 'standHigher');
  assert.deepEqual(consumptionSegments([{ at: day(1), fmKg: 5 }]), []);
});

test('currentUse: Rest je Tag aus den letzten 14 Tagen, sonst Startschätzung, sonst keiner', () => {
  const segs = [{ from: day(1), to: day(3), totalFmKg: 400, fedFmKg: 0, restFmKg: 400 }, { from: day(3), to: day(7), totalFmKg: 800, fedFmKg: 0, restFmKg: 800 }];
  const u = currentUse(segs, { asOf: day(8) });
  assert.equal(u.basis, 'levels');
  close(u.restPerDayFmKg, 1200 / 6);
  // Nur der letzte Abschnitt, wenn alle älter als 14 Tage sind
  const old = currentUse(segs, { asOf: '2027-02-01T06:00:00.000Z' });
  assert.equal(old.basis, 'levels');
  close(old.restPerDayFmKg, 200);
  assert.deepEqual(currentUse([], { asOf: day(8), perDayFmKg: 12 }), { restPerDayFmKg: 12, fedPerDayFmKg: 0, basis: 'estimate', from: null, to: null });
  assert.equal(currentUse([], { asOf: day(8) }).basis, 'none');
  assert.equal(currentUse([], { asOf: day(8) }).restPerDayFmKg, null);
  close(lastActualUse(segs).restPerDayFmKg, 200);
  assert.equal(lastActualUse([]), null);
});

test('Menge: Rest zwischen zwei Ständen, Fütterung bucht zu ihrem Zeitpunkt, Weiterbuchen nie unter 0', () => {
  const events = [
    stored('b1', 1, 6, 'lock', 'halle', 500),
    level(1, 8, { feedId: 'lock', fmKg: 500 }),
    stored('b2', 2, 6, 'lock', 'halle', 1000),
    feeding(4, 7, { lock: 120 }),
    level(7, 8, { feedId: 'lock', fmKg: 300 }),
  ];
  const s = computeStock(events, { feeds, storages, asOf: day(7, 8) });
  const c = s.consumption.lock;
  assert.equal(c.segments.length, 1);
  close(c.segments[0].totalFmKg, 1200);
  close(c.segments[0].restFmKg, 1080);
  close(s.feeds.lock.remainingFmKg, 300);
  // Fütterung gebucht mit Gruppe, Rest ohne Gruppe
  const fed = s.costLog.filter((x) => x.kind === 'feeding' && x.feedId === 'lock').reduce((sum, x) => sum + x.fmKg, 0);
  const rest = s.costLog.filter((x) => x.kind === 'consumption' && x.feedId === 'lock');
  close(fed, 120);
  close(rest.reduce((sum, x) => sum + x.fmKg, 0), 1080);
  assert.ok(rest.every((x) => x.groupId === undefined && x.at > day(1, 8) && x.at < day(7, 8)));
  assert.equal(s.costLog.find((x) => x.kind === 'feeding').at, day(4, 7));
  // Einen Tag später: 180 kg/Tag weitergebucht
  close(computeStock(events, { feeds, storages, asOf: day(8, 8) }).feeds.lock.remainingFmKg, 120);
  // Weiter: höchstens bis leer
  close(computeStock(events, { feeds, storages, asOf: day(12, 8) }).feeds.lock.remainingFmKg, 0);
  assert.ok(Object.values(computeStock(events, { feeds, storages, asOf: day(12, 8) }).batches).every((b) => b.remainingFmKg >= 0));
});

test('Vor dem ersten Stand: normales Abbuchen; ohne Abschnitt gilt die Startschätzung', () => {
  const events = [stored('b1', 1, 6, 'lock', 'halle', 1000), feeding(2, 7, { lock: 100 })];
  const before = computeStock(events, { feeds, storages, asOf: day(3) });
  close(before.batches.b1.remainingFmKg, 900);
  assert.equal(before.consumption.lock, undefined);
  const withLevel = computeStock([...events, level(3, 8, { feedId: 'lock', fmKg: 900 })], { feeds, storages, asOf: day(5, 8) });
  assert.equal(withLevel.consumption.lock.segments.length, 0);
  assert.equal(withLevel.consumption.lock.use.basis, 'estimate');
  // 2 Tage × 150 kg Startschätzung
  close(withLevel.feeds.lock.remainingFmKg, 600);
});

test('Fütterungen höher als der Abschnitt: Hinweis, Rest 0, Bestand am Stand gilt', () => {
  const events = [stored('b1', 1, 6, 'lock', 'halle', 500), level(1, 8, { feedId: 'lock', fmKg: 500 }), feeding(2, 7, { lock: 600 }), level(3, 8, { feedId: 'lock', fmKg: 100 })];
  const s = computeStock(events, { feeds, storages, asOf: day(3, 8) });
  assert.equal(s.consumption.lock.segments[0].warning, 'standHigher');
  close(s.consumption.lock.segments[0].restFmKg, 0);
  close(s.feeds.lock.remainingFmKg, 100);
});

test('Lockfutter leer → befüllt → leer: zuletzt tatsächlich je Tag', () => {
  const events = [stored('b1', 1, 6, 'lock', 'halle', 600), level(1, 7, { feedId: 'lock', fmKg: 0 }), stored('b2', 1, 8, 'lock', 'halle', 1000), level(11, 8, { feedId: 'lock', fmKg: 0 })];
  const s = computeStock(events, { feeds, storages, asOf: day(11, 8) });
  // 600 vor „leer“ zählen nicht (Stand 0 = Bestand 0), danach 1000 kg in 10 Tage + 1 h
  close(s.consumption.lock.segments[0].totalFmKg, 1000);
  close(s.consumption.lock.lastActual.restPerDayFmKg, 1000 / (10 + 1 / 24), 1e-6);
  close(s.feeds.lock.remainingFmKg, 0);
});

test('Ballen (320 kg): eine Öffnung ohne Abschnitt, zweite Öffnung ergibt Rest je Tag; ganze Ballen zählen nicht zum Rest', () => {
  const store = stored('b', 1, 6, 'heu', 'ballen', 3200, { count: 10 });
  const open1 = level(1, 8, { feedId: 'heu', opened: true, batchId: 'b', kgPerBale: 320 });
  const first = computeStock([store, open1], { feeds: { ...feeds, heu: { ...feeds.heu, consumption: { input: 'bales' } } }, storages, asOf: day(2) });
  assert.equal(first.consumption.heu.segments.length, 0);
  assert.equal(first.consumption.heu.use.basis, 'none');
  assert.equal(first.feeds.heu.daysLeft, null);
  assert.equal(baleBatchStats([store, open1]).b.remainingCount, 9);
  // zweiter Ballen nach 4 Tagen, dazwischen 40 kg in der Ration und ein ganzer Ballen vorgelegt
  const whole = ev(EVENT_TYPES.feedingCompleted, day(3, 7), { items: [{ itemId: 'w', feedId: 'heu' }], steps: [{ kind: 'load', itemId: 'w', readings: [{ fmKg: 320 }] }],
    bales: [{ batchId: 'b', feedId: 'heu', count: 1, kgPerBale: 320 }], batches: { heu: 'b' }, baleFeeding: true, totals: {} });
  const events = [store, open1, feeding(2, 7, { heu: 40 }), whole, level(5, 8, { feedId: 'heu', opened: true, batchId: 'b', kgPerBale: 320 })];
  const s = computeStock(events, { feeds, storages, asOf: day(5, 8) });
  const seg = s.consumption.heu.segments[0];
  close(seg.totalFmKg, 3200 - 320 - (7 * 320 + 320));
  close(seg.fedFmKg, 40);
  close(seg.restFmKg, 280);
  close(s.consumption.heu.use.restPerDayFmKg, 70);
  assert.equal(baleBatchStats(events).b.remainingCount, 7);
  assert.equal(baleBatchStats(events).b.openedCount, 2);
  close(s.feeds.heu.remainingFmKg, 7 * 320 + 320);
  // Anteil des offenen Ballens: ½ → Stand = geschlossene + ½ Ballen
  const half = [...events, level(6, 8, { feedId: 'heu', openFraction: 0.5 })];
  const pts = levelPoints(half, 'heu');
  close(pts.at(-1).fmKg, 7 * 320 + 160);
  assert.equal(pts.at(-1).kind, 'fraction');
  close(computeStock(half, { feeds, storages, asOf: day(6, 8) }).consumption.heu.open.fraction, 0.5);
  // Ein Anteil ohne geöffneten Ballen wird übergangen
  assert.equal(levelPoints([store, level(2, 8, { feedId: 'heu', openFraction: 0.5 })], 'heu').length, 0);
});

test('Fütterung nach dem ersten Stand bucht vom offenen Ballen, nicht von einer älteren Charge', () => {
  const events = [stored('alt', 1, 6, 'lock', 'halle', 1000), stored('neu', 2, 6, 'lock', 'halle', 1000),
    level(3, 8, { feedId: 'lock', fmKg: 2000 }), feeding(4, 7, { lock: 100 })];
  // Menge ohne offenen Ballen: FIFO wie sonst
  const s = computeStock(events, { feeds, storages, asOf: day(4, 8) });
  assert.ok(s.batches.alt.fedFmKg + s.batches.neu.fedFmKg > 99.9);
  const bales = [stored('b1', 1, 6, 'heu', 'ballen', 3200, { count: 10 }), stored('b2', 2, 6, 'heu', 'ballen', 3200, { count: 10 }),
    level(3, 8, { feedId: 'heu', opened: true, batchId: 'b2', kgPerBale: 320 }), feeding(4, 7, { heu: 50 })];
  const t = computeStock(bales, { feeds, storages, asOf: day(4, 8) });
  close(t.batches.b2.fedFmKg, 50);
  close(t.batches.b1.fedFmKg, 0);
});

test('Inventur eines Futtermittels mit Stand zählt als Stand, ohne Inventurdifferenz-Hinweis', () => {
  const events = [stored('b1', 1, 6, 'lock', 'halle', 1000), level(1, 8, { feedId: 'lock', fmKg: 1000 }),
    ev(EVENT_TYPES.inventoryCounted, day(5, 8), { batchId: 'b1', fmKg: 400 })];
  const s = computeStock(events, { feeds, storages, asOf: day(5, 8) });
  assert.equal(s.inventoryLog.length, 0);
  assert.equal(s.consumption.lock.points.at(-1).kind, 'inventory');
  close(s.consumption.lock.segments[0].restFmKg, 600);
  close(s.feeds.lock.remainingFmKg, 400);
  // Ohne Stand davor bleibt die Inventur eine normale Inventur
  const plain = computeStock(events.filter((e) => e.type !== EVENT_TYPES.feedLevelRecorded), { feeds, storages, asOf: day(5, 8) });
  assert.equal(plain.inventoryLog.length, 1);
});

test('Storno eines Stands: der Abschnitt entfällt', () => {
  const l2 = level(7, 8, { feedId: 'lock', fmKg: 300 });
  const events = [stored('b1', 1, 6, 'lock', 'halle', 500), level(1, 8, { feedId: 'lock', fmKg: 500 }), l2];
  assert.equal(computeStock(events, { feeds, storages, asOf: day(7, 9) }).consumption.lock.segments.length, 1);
  const voided = [...events, ev(EVENT_TYPES.entryVoided, day(8), { eventId: l2.id, reason: 'Vertippt' })];
  assert.equal(computeStock(voided, { feeds, storages, asOf: day(7, 9) }).consumption.lock.segments.length, 0);
});

test('Futtermittel ohne Lagerführung oder ohne Verbrauch-Einstellung bleiben unverändert', () => {
  const events = [stored('b1', 1, 6, 'gras', 'halle', 1000), feeding(2, 7, { gras: 100 })];
  const s = computeStock(events, { feeds, storages, asOf: day(3) });
  assert.deepEqual(s.consumption, {});
  close(s.batches.gras?.remainingFmKg ?? s.batches.b1.remainingFmKg, 900);
});

test('Reichweite aus Rest + Fütterungen, auch ohne Ration', () => {
  const events = [stored('b1', 1, 6, 'lock', 'halle', 2000), level(1, 8, { feedId: 'lock', fmKg: 2000 }), feeding(3, 7, { lock: 100 }), level(5, 8, { feedId: 'lock', fmKg: 1500 })];
  const asOf = day(5, 8);
  const stock = computeStock(events, { feeds, storages, asOf });
  const master = { feed: feeds, feedGroup: {}, storage: storages, feedCategory: {}, device: {}, ration: {} };
  const r = feedRanges({ stock, master, today: '2026-12-05', asOf }).find((x) => x.feedId === 'lock');
  assert.ok(r);
  assert.equal(r.consumption.basis, 'levels');
  // Rest: (2000 − 1500 − 100) kg in 4 Tagen = 100 kg/Tag, dazu 100 kg gefüttert in 4 Tagen = 25 kg/Tag
  close(r.consumption.restPerDayFmKg, 100);
  close(r.consumption.fedPerDayFmKg, 25);
  close(r.perDayFmKg, 125);
  close(r.daysLeft, 1500 / 125);
});
