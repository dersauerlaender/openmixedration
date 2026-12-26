// Zufütterung (Kraftfutterstation, von Hand) und Weide als Teil der Ration
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEvent, EVENT_TYPES, masterDataChange, computeStock, feedRanges, projectMasterData,
  supplementUse, supplementSummary, validateRationExtras, validateSupplementReading, plannedSupplementUse, berlinDayStart, rationsUsingFeed, supplementUseFromStock,
} from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0193c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload) => makeEvent({ id: id(), type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const md = (entity, before, after, at) => ev(EVENT_TYPES.masterDataChanged, at, masterDataChange({ entity, before, after }));

const kf = { id: 'kf194', name: '19/4er', dmFraction: 0.88 };
const kf183 = { id: 'kf183', name: '18/3er', dmFraction: 0.88 };
const gras = { id: 'gras', name: 'Gras', dmFraction: 0.3 };
const lakt = { id: 'g-lakt', name: 'Laktierende', animalCount: 60 };
const kaelber = { id: 'g-kalb', name: 'Kälber', animalCount: 10 };
const robot = { id: 's-robot', name: 'Roboter', kind: 'tank' };
const rohr = { id: 's-rohr', name: 'Kraftfutterrohr 2t', kind: 'tank' };

const ration = (extra = {}) => ({
  id: 'r-lakt', groupId: 'g-lakt', name: 'Laktierende', validFrom: '2026-10-01', refusalAllowance: 0,
  coGroups: [{ groupId: 'g-kalb', canFeedAlone: true }],
  items: [{ kind: 'feed', id: 'i-gras', feedId: 'gras', amount: { value: 40, basis: 'fm', per: 'animal' } }],
  sequence: { free: false, timing: false, steps: [{ kind: 'load', id: 's1', itemId: 'i-gras', quantity: { type: 'fixed' } }] },
  ...extra,
});
const station = { id: 'z1', groupId: 'g-lakt', feedId: 'kf194', mode: 'station', stationName: 'Melkroboter', storageId: 's-robot', amount: { value: 4, basis: 'fm', per: 'animal' } };
const hand = { id: 'z2', groupId: 'g-kalb', feedId: 'kf183', mode: 'manual', amount: { value: 1.5, basis: 'fm', per: 'animal' } };

// 1. November, 12:00 Uhr in Berlin (11:00 UTC)
const T0 = '2026-11-01T11:00:00.000Z';
function base(extra = {}) {
  return [
    md('feed', undefined, kf, '2026-10-01T08:00:00.000Z'),
    md('feed', undefined, kf183, '2026-10-01T08:00:00.000Z'),
    md('feed', undefined, gras, '2026-10-01T08:00:00.000Z'),
    md('feedGroup', undefined, lakt, '2026-10-01T08:00:00.000Z'),
    md('feedGroup', undefined, kaelber, '2026-10-01T08:00:00.000Z'),
    md('storage', undefined, robot, '2026-10-01T08:00:00.000Z'),
    md('storage', undefined, rohr, '2026-10-01T08:00:00.000Z'),
    md('ration', undefined, ration(), '2026-10-01T08:00:00.000Z'),
    md('ration', ration(), ration({ supplements: [station, hand], ...extra }), T0),
  ];
}

test('Schätzung ab dem Speichern: Menge je Tier × Tierzahl × Zeit, Abschnitte enden um Mitternacht', () => {
  // bis 4. November 00:00 Uhr Berlin = 2,5 Tage
  const asOf = '2026-11-03T23:00:00.000Z';
  const { supplements } = supplementUse(base(), { asOf });
  const robotUse = supplements.filter((c) => c.feedId === 'kf194');
  close(robotUse.reduce((s, c) => s + c.fmKg, 0), 4 * 60 * 2.5);
  close(robotUse.reduce((s, c) => s + c.dmKg, 0), 4 * 0.88 * 60 * 2.5);
  assert.equal(robotUse.length, 3);
  assert.equal(robotUse[0].at, new Date(berlinDayStart('2026-11-02')).toISOString());
  assert.ok(robotUse.every((c) => c.source === 'estimate' && c.storageId === 's-robot' && c.groupId === 'g-lakt'));
  // Kälber von Hand mit ihrer eigenen Tierzahl
  close(supplements.filter((c) => c.feedId === 'kf183').reduce((s, c) => s + c.fmKg, 0), 1.5 * 10 * 2.5);
});

test('Änderung der Tierzahl gilt ab dem Zeitpunkt der Änderung, nicht rückwirkend', () => {
  const list = [...base(), md('feedGroup', lakt, { ...lakt, animalCount: 63 }, '2026-11-02T11:00:00.000Z')];
  const { supplements } = supplementUse(list, { asOf: '2026-11-03T11:00:00.000Z' });
  const kg = supplements.filter((c) => c.feedId === 'kf194').reduce((s, c) => s + c.fmKg, 0);
  close(kg, 4 * 60 * 1 + 4 * 63 * 1);
});

test('Vor dem Speichern der Zufütterung wird nichts geschätzt', () => {
  const { supplements } = supplementUse(base(), { asOf: '2026-11-01T10:00:00.000Z' });
  assert.equal(supplements.length, 0);
});

test('Ist-Verbrauch ersetzt die Schätzung im Zeitraum und wird auf die Tage verteilt', () => {
  const list = [...base(), ev(EVENT_TYPES.supplementConsumed, '2026-11-05T08:00:00.000Z', { feedId: 'kf194', from: '2026-11-02', to: '2026-11-04', fmKg: 780 })];
  const asOf = '2026-11-05T23:00:00.000Z'; // bis 6.11. 00:00
  const { supplements } = supplementUse(list, { asOf });
  const robotUse = supplements.filter((c) => c.feedId === 'kf194');
  const actual = robotUse.filter((c) => c.source === 'actual');
  assert.equal(actual.length, 3);
  close(actual.reduce((s, c) => s + c.fmKg, 0), 780);
  assert.ok(actual.every((c) => c.groupId === 'g-lakt' && c.storageId === 's-robot'));
  // Geschätzt bleiben der halbe 1.11. und der 5.11.
  close(robotUse.filter((c) => c.source === 'estimate').reduce((s, c) => s + c.fmKg, 0), 4 * 60 * 1.5);
  // Das Futter der Kälber bleibt unberührt
  close(supplements.filter((c) => c.feedId === 'kf183').reduce((s, c) => s + c.fmKg, 0), 1.5 * 10 * 4.5);
});

test('Stornierter Ist-Verbrauch: wieder die Schätzung', () => {
  const reading = ev(EVENT_TYPES.supplementConsumed, '2026-11-05T08:00:00.000Z', { feedId: 'kf194', from: '2026-11-02', to: '2026-11-04', fmKg: 780 });
  const list = [...base(), reading, ev(EVENT_TYPES.entryVoided, '2026-11-05T09:00:00.000Z', { eventId: reading.id, reason: 'falsch' })];
  const { supplements } = supplementUse(list, { asOf: '2026-11-05T23:00:00.000Z' });
  assert.ok(supplements.every((c) => c.source === 'estimate'));
  close(supplements.filter((c) => c.feedId === 'kf194').reduce((s, c) => s + c.fmKg, 0), 4 * 60 * 4.5);
});

test('Lager: Zufütterung wird aus dem gewählten Lager abgebucht und zählt in die Reichweite', () => {
  const list = [
    ...base(),
    ev(EVENT_TYPES.batchStored, '2026-10-20T10:00:00.000Z', { feedId: 'kf194', storageId: 's-robot', fmKg: 12000 }),
    ev(EVENT_TYPES.batchStored, '2026-10-20T10:00:00.000Z', { feedId: 'kf183', storageId: 's-rohr', fmKg: 2000 }),
  ];
  const asOf = '2026-11-08T23:00:00.000Z'; // 7,5 Tage
  const master = projectMasterData(list);
  const stock = computeStock(list, { feeds: master.feed, storages: master.storage, asOf });
  close(stock.storages['s-robot'].remainingFmKg, 12000 - 4 * 60 * 7.5);
  close(stock.storages['s-rohr'].remainingFmKg, 2000 - 1.5 * 10 * 7.5);
  close(stock.feeds.kf194.usePerDayFmKg, 240);
  const r = Object.fromEntries(feedRanges({ stock, master, today: '2026-11-08', asOf }).map((x) => [x.feedId, x]));
  assert.ok(r.kf194, 'Stationsfutter hat eine Reichweite');
  close(r.kf194.daysLeft, (12000 - 1800) / 240);
  assert.ok(r.kf183);
  close(r.kf183.daysLeft, (2000 - 112.5) / 15);
});

test('Reichweite nach Plan, solange noch nichts verbraucht ist', () => {
  const list = [...base(), ev(EVENT_TYPES.batchStored, '2026-10-20T10:00:00.000Z', { feedId: 'kf194', storageId: 's-robot', fmKg: 12000 })];
  const master = projectMasterData(list);
  const asOf = '2026-11-01T10:00:00.000Z';
  const stock = computeStock(list, { feeds: master.feed, storages: master.storage, asOf });
  const r = feedRanges({ stock, master: { ...master, ration: { 'r-lakt': ration({ supplements: [station, hand] }) } }, today: '2026-11-01', asOf }).find((x) => x.feedId === 'kf194');
  assert.equal(r?.basis, 'plan');
  close(r?.perDayFmKg ?? 0, 240);
  assert.ok(r?.rationNames.includes('Laktierende'));
});

test('Geplanter Tagesverbrauch je Gruppe', () => {
  const feeds = { kf194: kf, kf183: kf183 };
  const r = ration({ supplements: [station, hand] });
  assert.deepEqual(Object.keys(plannedSupplementUse(r, feeds, 'g-lakt', 63)), ['kf194']);
  close(plannedSupplementUse(r, feeds, 'g-lakt', 63).kf194, 252);
  close(plannedSupplementUse(r, feeds, 'g-kalb', 11).kf183, 16.5);
  // in TM eingegeben: FM über den TS-Gehalt
  const dm = { ...station, amount: { value: 3.52, basis: 'dm', per: 'animal' } };
  close(plannedSupplementUse(ration({ supplements: [dm] }), feeds, 'g-lakt', 10).kf194, 40);
});

test('Weide: geschätzte Aufnahme im Verlauf und in der Zusammenfassung', () => {
  const pasture = [{ groupId: 'g-lakt', hoursPerDay: 6, quality: 'medium', dmKgPerAnimal: 5 }];
  const use = supplementUse(base({ pasture }), { asOf: '2026-11-03T23:00:00.000Z' });
  close(use.pasture.reduce((s, c) => s + c.dmKg, 0), 5 * 60 * 2.5);
  const sum = supplementSummary(use, { from: '2026-11-02', to: '2026-11-03' });
  close(sum.pastureDmKg, 5 * 60 * 2);
  close(sum.pastureAnimalDays, 120);
  const robotFeed = sum.feeds.find((f) => f.feedId === 'kf194');
  close(robotFeed?.fmKg ?? 0, 480);
  assert.equal(robotFeed?.source, 'estimate');
  assert.deepEqual(robotFeed?.stations, ['Melkroboter']);
  // nur Kälber
  const calves = supplementSummary(use, { from: '2026-11-02', to: '2026-11-03', groupId: 'g-kalb' });
  assert.deepEqual(calves.feeds.map((f) => f.feedId), ['kf183']);
  assert.equal(calves.pastureDmKg, 0);
});

test('Zufütterung nur, solange die Ration für die Gruppe gilt', () => {
  // Kälber bekommen ab 3.11. eine eigene Ration ohne Zufütterung
  const own = { ...ration(), id: 'r-kalb', groupId: 'g-kalb', name: 'Kälber', coGroups: [], validFrom: '2026-11-03' };
  const list = [...base(), md('ration', undefined, own, '2026-11-02T10:00:00.000Z')];
  const { supplements } = supplementUse(list, { asOf: '2026-11-04T23:00:00.000Z' });
  // 1.11. halb + 2.11. ganz
  close(supplements.filter((c) => c.feedId === 'kf183').reduce((s, c) => s + c.fmKg, 0), 1.5 * 10 * 1.5);
});

test('Prüfung von Zufütterung und Weide in der Ration', () => {
  const feeds = { kf194: kf, kf183: kf183 };
  const storages = { 's-robot': robot };
  assert.deepEqual(validateRationExtras(ration({ supplements: [station] }), feeds, storages), []);
  // Verbrauch ohne Futteraufnahme darf als Zufütterung geplant werden
  assert.deepEqual(validateRationExtras(ration({ supplements: [station] }), { ...feeds, kf194: { ...kf, consumption: { input: 'amount' } } }, storages), []);
  const bad = ration({
    supplements: [{ ...station, groupId: 'g-fremd' }, { ...station, id: 'z3', amount: { value: 0, basis: 'fm', per: 'animal' } }, { ...station, id: 'z4', storageId: 'weg' }],
    pasture: [{ groupId: 'g-lakt', hoursPerDay: 30, quality: 'medium', dmKgPerAnimal: 4 }, { groupId: 'g-lakt', hoursPerDay: 4, quality: 'x', dmKgPerAnimal: -1 }],
  });
  const p = validateRationExtras(bad, feeds, storages);
  assert.ok(p.some((x) => x.includes('gehört nicht')));
  assert.ok(p.some((x) => x.includes('größer als 0')));
  assert.ok(p.some((x) => x.includes('Lagerort')));
  assert.ok(p.some((x) => x.includes('24 Stunden')));
  assert.ok(p.some((x) => x.includes('nur eine')));
  assert.ok(p.some((x) => x.includes('Aufwuchs')));
  assert.ok(p.some((x) => x.includes('negativ')));
});

test('Prüfung des Ist-Verbrauchs: Zeitraum, Menge, keine Überschneidung', () => {
  const feeds = { kf194: kf };
  const events = [ev(EVENT_TYPES.supplementConsumed, '2026-11-05T08:00:00.000Z', { feedId: 'kf194', from: '2026-11-02', to: '2026-11-04', fmKg: 780 })];
  const ok = { feedId: 'kf194', from: '2026-11-05', to: '2026-11-07', fmKg: 700 };
  assert.deepEqual(validateSupplementReading(ok, { feeds, today: '2026-11-08', events }), []);
  assert.ok(validateSupplementReading({ ...ok, from: '2026-11-04' }, { feeds, today: '2026-11-08', events })[0].includes('schon ein Verbrauch'));
  assert.ok(validateSupplementReading({ ...ok, to: '2026-11-09' }, { feeds, today: '2026-11-08', events }).some((x) => x.includes('Zukunft')));
  assert.ok(validateSupplementReading({ ...ok, from: '2026-11-07', to: '2026-11-05' }, { feeds, today: '2026-11-08', events }).some((x) => x.includes('Anfang')));
  assert.ok(validateSupplementReading({ ...ok, fmKg: 0 }, { feeds, today: '2026-11-08', events }).some((x) => x.includes('größer als 0')));
});

test('Futtermittel einer Zufütterung kann nicht archiviert werden', () => {
  const rations = { 'r-lakt': ration({ supplements: [station] }) };
  assert.deepEqual(rationsUsingFeed(rations, 'kf194').map((r) => r.id), ['r-lakt']);
});

test('Auswertung: Zufütterung und Weide je Tier und Tag neben der Mischration', async () => {
  const { feedingReport } = await import('../src/core/index.js');
  const pasture = [{ groupId: 'g-lakt', hoursPerDay: 6, quality: 'medium', dmKgPerAnimal: 5 }];
  const list = [...base({ supplements: [station], pasture })];
  // Eine Fütterung am 2.11. für 60 Tiere, 24 Stunden
  list.push(ev(EVENT_TYPES.feedingCompleted, '2026-11-02T06:00:00.000Z', {
    groupId: 'g-lakt', animalCount: 60, hours: 24, items: [{ itemId: 'i-gras', feedId: 'gras' }],
    feeds: { gras: { name: 'Gras', dmFraction: 0.3 } },
    steps: [{ kind: 'load', itemId: 'i-gras', readings: [{ fmKg: 2400 }] }], totals: { actualFmKg: 2400 },
  }));
  const master = projectMasterData(list);
  const r = feedingReport(list, { from: '2026-11-02', to: '2026-11-02', feeds: master.feed });
  close(r.animalDays, 60);
  close(r.extras.supplementDmKg, 4 * 0.88 * 60);
  close(r.extras.supplementDmPerAnimalDay ?? 0, 3.52);
  assert.equal(r.extras.feeds[0].name, '19/4er');
  close(r.extras.pastureDmPerAnimalDay ?? 0, 5);
  close(r.extras.troughDmPerAnimalDay ?? 0, 12);
  close(r.extras.totalDmPerAnimalDay ?? 0, 12 + 3.52 + 5);
});

test('Verbrauch aus dem Lagerbestand zu einem Zeitpunkt: seit dem letzten Eintrag, Schätzung plus Bestand laut App minus eingegebener Bestand', () => {
  const list = [
    ...base(),
    ev(EVENT_TYPES.batchStored, '2026-10-20T10:00:00.000Z', { feedId: 'kf194', storageId: 's-robot', fmKg: 12000 }),
    ev(EVENT_TYPES.supplementConsumed, '2026-11-02T08:00:00.000Z', { feedId: 'kf194', from: '2026-11-01', to: '2026-11-01', fmKg: 100 }),
    // Zugang im Zeitraum zählt nicht als Verbrauch
    ev(EVENT_TYPES.batchStored, '2026-11-03T10:00:00.000Z', { feedId: 'kf194', storageId: 's-robot', fmKg: 3000 }),
  ];
  const master = projectMasterData(list);
  const opts = { feeds: master.feed, storages: master.storage, feedId: 'kf194' };
  // Stand am Ende des 4.11.: Zeitraum 2.–4.11.; laut App 12000 − 100 + 3000 − 4·60·3 = 14180
  const r = supplementUseFromStock(list, { ...opts, date: '2026-11-04', now: '2026-11-05T08:00:00.000Z', stockFmKg: 14000 });
  assert.equal(r.from, '2026-11-02');
  assert.equal(r.to, '2026-11-04');
  assert.equal(r.asOf, new Date(berlinDayStart('2026-11-05')).toISOString());
  close(r.estimateFmKg, 720);
  close(r.bookStockFmKg, 14180);
  close(r.fmKg, 900);
  // Gespeichert stimmt der Bestand laut App danach mit dem eingegebenen überein
  const saved = [...list, ev(EVENT_TYPES.supplementConsumed, '2026-11-04T22:30:00.000Z', { feedId: 'kf194', from: r.from, to: r.to, fmKg: r.fmKg })];
  close(computeStock(saved, { feeds: master.feed, storages: master.storage, asOf: r.asOf }).feeds.kf194.remainingFmKg, 14000);
  // Stand heute: gilt jetzt
  const today = supplementUseFromStock(list, { ...opts, date: '2026-11-05', now: '2026-11-05T11:00:00.000Z', stockFmKg: 14000 });
  assert.equal(today.asOf, '2026-11-05T11:00:00.000Z');
  close(today.estimateFmKg, 4 * 60 * 3.5);
  // Ohne früheren Eintrag: die 7 Tage bis zum Stand
  assert.equal(supplementUseFromStock(list.filter((e) => e.type !== EVENT_TYPES.supplementConsumed), { ...opts, date: '2026-11-08', now: '2026-11-09T08:00:00.000Z', stockFmKg: 0 }).from, '2026-11-02');
});

test('Rechnung zur Reichweite: Zufütterung steht je Tag einmal, auch wenn Stammdaten mehrmals am Tag gespeichert wurden', () => {
  // Am 3. November mehrmals gespeichert (z. B. Futtermittel angekreuzt), dazu eine Einlagerung am selben Tag
  const saves = ['15:46:00', '15:46:05', '15:46:09', '20:15:00'].map((t, i) => md('feed', { ...gras, name: `Gras ${i}` }, { ...gras, name: `Gras ${i + 1}` }, `2026-11-03T${t}.000Z`));
  const stored = ev(EVENT_TYPES.batchStored, '2026-11-03T06:00:00.000Z', { feedId: 'kf194', storageId: 's-robot', fmKg: 9000 });
  const at = '2026-11-04T16:32:00.000Z';
  const run = (list) => { const m = projectMasterData(list); return computeStock(list, { feeds: m.feed, storages: m.storage, asOf: at }).feeds.kf194; };
  const plain = run(base());
  const s = run([...base(), ...saves, stored]);
  // 1. bis 4. November: vier Zeilen, voller Tag 240 kg (60 Tiere × 4 kg)
  assert.equal(s.usage.entries.length, 4);
  const day3 = s.usage.entries[2];
  assert.equal(day3.at, '2026-11-02T23:00:00.000Z');
  assert.equal(day3.until, '2026-11-03T23:00:00.000Z');
  close(day3.fmKg, 240);
  // Summe, Zeitraum und Verbrauch je Tag bleiben gleich
  close(s.usage.totalFmKg, plain.usage.totalFmKg);
  close(s.usage.days, plain.usage.days);
  close(s.usage.entries.reduce((x, e) => x + e.fmKg, 0), s.usage.totalFmKg);
});

test('Zufütterung: erste Charge gerade eingelagert – kein Absturz, Reichweite nach Plan statt aus Sekunden (Nutzertest 26.12.2026)', () => {
  const events = [
    ...[kf, gras].map((f) => md('feed', undefined, f, '2026-10-01T08:00:00.000Z')),
    md('feedGroup', undefined, lakt, '2026-10-01T08:00:00.000Z'),
    md('storage', undefined, robot, '2026-10-01T08:00:00.000Z'),
    md('ration', undefined, ration({ coGroups: [], supplements: [station] }), T0),
  ];
  const stored = ev(EVENT_TYPES.batchStored, '2026-11-01T11:10:00.000Z', { feedId: 'kf194', storageId: 's-robot', fmKg: 11000 });
  const master = projectMasterData([...events, stored]);
  const at = (asOf) => {
    const stock = computeStock([...events, stored], { feeds: master.feed, storages: master.storage, asOf });
    return { stock, r: feedRanges({ master, stock, asOf, today: '2026-11-01' }).find((x) => x.feedId === 'kf194') };
  };
  for (const asOf of ['2026-11-01T11:10:00.001Z', '2026-11-01T11:10:00.020Z', '2026-11-01T11:12:00.000Z', '2026-11-01T17:00:00.000Z']) {
    const { stock, r } = at(asOf);
    assert.equal(stock.feeds.kf194.usePerDayFmKg, 0, asOf);
    assert.equal(r.basis, 'plan', asOf);
    close(r.perDayFmKg, 240);
    assert.ok(r.daysLeft > 44 && r.daysLeft < 46, `${asOf}: ${r.daysLeft} Tage`);
  }
  // Nach einem vollen Tag zählt der Verbrauch selbst
  const next = at('2026-11-02T12:00:00.000Z');
  assert.equal(next.r.basis, 'actual');
  close(next.r.perDayFmKg, 240, 0.5);
});
