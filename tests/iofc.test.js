// IOFC: Milcherlös − Futterkosten je laktierender Gruppe und für die ganze Herde
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, iofc, iofcByDay, analysisSeries, validateAnalysis } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0195c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const day = (d, h = 6) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const ev = (type, occurredAt, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const ymd = (d) => `2026-11-${String(d).padStart(2, '0')}`;

const feeds = { gras: { id: 'gras', name: 'Gras', dmFraction: 0.3 }, lock: { id: 'lock', name: 'Lockfutter', dmFraction: 0.88, consumption: { input: 'amount' } } };
const storages = { fs1: { id: 'fs1', name: 'Fahrsilo 1' } };
const groups = { a: { id: 'a', lactating: true }, b: { id: 'b', lactating: true }, j: { id: 'j' } };
const animals = (g, count) => ev(EVENT_TYPES.masterDataChanged, '2026-10-01T08:00:00.000Z', { entity: 'feedGroup', entityId: g, changes: [{ field: 'animalCount', from: undefined, to: count }] });
const stored = (batchId, d, feedId, fmKg, pricePerT) => ev(EVENT_TYPES.batchStored, day(d), { feedId, storageId: 'fs1', fmKg, pricePerT }, batchId);
function feeding(d, groupId, count, byFeed) {
  const items = Object.keys(byFeed).map((feedId) => ({ itemId: `i-${feedId}`, feedId }));
  const steps = Object.entries(byFeed).map(([feedId, fmKg]) => ({ stepId: `s-${feedId}`, kind: 'load', itemId: `i-${feedId}`, readings: [{ id: id(), fmKg }] }));
  const total = Object.values(byFeed).reduce((s, x) => s + x, 0);
  return ev(EVENT_TYPES.feedingCompleted, day(d, 7), { groupId, groupName: groupId, animalCount: count, hours: 24, items, steps, totals: { actualFmKg: total } });
}
const level = (d, h, fmKg) => ev(EVENT_TYPES.feedLevelRecorded, day(d, h), { feedId: 'lock', fmKg });
const milk = (from, to, payload) => ev(EVENT_TYPES.milkRecorded, day(to, 8), { from: ymd(from), to: ymd(to), source: 'tanker', ...payload });
const price = (month, ctPerKg) => ev(EVENT_TYPES.milkPriceSet, '2026-11-01T09:00:00.000Z', { month, ctPerKg });

const opts = { from: ymd(1), to: ymd(5), feeds, storages, groups, asOf: day(5, 8), today: ymd(5) };
const base = [animals('a', 40), animals('b', 20), animals('j', 15), stored('b1', 1, 'gras', 20000, 40), stored('b2', 1, 'lock', 1000, 100), level(1, 8, 1000),
  feeding(3, 'a', 40, { gras: 1000 }), feeding(3, 'b', 20, { gras: 500 }), feeding(3, 'j', 15, { gras: 300 }), feeding(3, 'a', 40, { lock: 100 }), level(5, 8, 400),
  ev(EVENT_TYPES.discardRecorded, day(2), { feedId: 'gras', batchId: 'b1', fmKg: 100, reason: 'Schimmel' })];

test('IOFC je Gruppe und Herde von Hand nachgerechnet, mit Fortschreibung und vorläufigem Preis', () => {
  // Milch 3000 kg am 3.–4. = je Tag 1500 (a 1000, b 500); 5. fortgeschrieben; Preis nur für Oktober (50 ct) → vorläufig
  const r = iofc([...base, milk(3, 4, { totalKg: 3000 }), price('2026-10', 50)], opts);
  close(r.groups.a.milkKg, 3000);
  close(r.groups.a.revenueEur, 1500);
  close(r.groups.a.feedEur, 40 + 10);
  close(r.groups.a.iofcEur, 1450);
  assert.equal(r.groups.a.cowDays, 5 * 40);
  close(r.groups.a.perCowDayEur, 1450 / 200);
  close(r.groups.b.revenueEur, 750);
  close(r.groups.b.iofcEur, 730);
  close(r.groups.b.perCowDayEur, 7.3);
  assert.equal(r.groups.j, undefined);
  assert.equal(r.groups.a.milkDays, 3);
  assert.equal(r.groups.a.days, 5);
  // Herde: Futter 82 (inkl. Jungvieh) + Verbrauch ohne Futteraufnahme 50 + Verwurf 4
  close(r.herd.milkKg, 4500);
  close(r.herd.revenueEur, 2250);
  close(r.herd.consumptionEur, 50);
  close(r.herd.lossEur, 4);
  close(r.herd.feedEur, 82 + 50 + 4);
  close(r.herd.iofcEur, 2250 - 136);
  assert.equal(r.carried, true);
  assert.equal(r.priceProvisional, true);
  assert.equal(r.provisional, true);
  assert.equal(r.groups.a.provisional, true);
  assert.equal(r.noPrice, false);
});

test('Milchpreis des Monats gilt ohne Markierung „vorläufig“', () => {
  const r = iofc([...base, milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)], opts);
  close(r.groups.a.revenueEur, 3000 * 0.4);
  assert.equal(r.groups.a.priceProvisional, false);
  assert.equal(r.priceProvisional, false);
  // Tag 5 ist fortgeschrieben, die Gruppe damit vorläufig
  assert.equal(r.groups.a.provisional, true);
  // Milch bis heute eingetragen: nichts vorläufig
  const full = iofc([...base, milk(3, 5, { totalKg: 4500 }), price('2026-11', 40)], opts);
  assert.equal(full.groups.a.carried, false);
  assert.equal(full.groups.a.provisional, false);
  assert.equal(full.provisional, false);
});

test('Ohne Milch oder ohne Milchpreis kein IOFC, mit Hinweis', () => {
  const noMilk = iofc([...base, price('2026-11', 40)], opts);
  assert.equal(noMilk.groups.a.iofcEur, null);
  assert.equal(noMilk.groups.a.perCowDayEur, null);
  assert.equal(noMilk.herd.iofcEur, null);
  close(noMilk.groups.a.feedEur, 50);
  const noPrice = iofc([...base, milk(3, 4, { totalKg: 3000 })], opts);
  assert.equal(noPrice.groups.a.iofcEur, null);
  assert.equal(noPrice.herd.iofcEur, null);
  assert.equal(noPrice.noPrice, true);
  close(noPrice.herd.milkKg, 4500);
});

test('Zeitraum ab morgen oder ohne laktierende Gruppe: leer', () => {
  const none = iofc(base, { ...opts, groups: { j: { id: 'j' } } });
  assert.deepEqual(none.groups, {});
  assert.equal(none.herd.iofcEur, null);
  const future = iofc([...base, milk(3, 4, { totalKg: 3000 }), price('2026-11', 40)], { ...opts, from: ymd(7), to: ymd(9) });
  assert.equal(future.groups.a.days, 0);
  assert.equal(future.groups.a.iofcEur, null);
});

test('iofcByDay: Summe der Tage passt zum Zeitraum, Futterkosten je Tag', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-10', 50)];
  const { days } = iofcByDay(events, opts);
  assert.equal(days.length, 5);
  close(days[2].groups.a.feedEur, 50); // 3.: Gras 40 + Lockfutter 10
  close(days[2].groups.b.feedEur, 20);
  close(days[1].herd.lossEur, 4); // Verwurf am 2.
  close(days.reduce((s, d) => s + d.herd.feedEur, 0), iofc(events, opts).herd.feedEur);
  close(days.reduce((s, d) => s + d.groups.a.revenueEur, 0), 1500);
});

test('Freie Analyse: Milch und IOFC je Tag, nur je Tag wählbar', () => {
  const events = [...base, milk(3, 4, { totalKg: 3000 }), price('2026-10', 50)];
  const common = { from: ymd(1), to: ymd(5), granularity: 'day', feeds, storages, groups, asOf: day(5, 8), today: ymd(5) };
  const r = analysisSeries(events, { ...common, series: [{ metric: 'milkPerCowDay' }, { metric: 'iofcPerCowDay' }, { metric: 'iofcHerd' }] });
  assert.deepEqual(r.series[0].values.slice(0, 2), [null, null]);
  close(r.series[0].values[2], 1500 / 60);
  close(r.series[0].values[4], 1500 / 60); // 5.: fortgeschrieben
  close(r.series[1].values[2], (750 - 70) / 60); // Futter der laktierenden Gruppen am 3.: 40 + 10 + 20
  close(r.series[1].values[3], 750 / 60);
  const days = iofcByDay(events, opts).days;
  close(r.series[2].values[2], days[2].herd.revenueEur - days[2].herd.feedEur);
  assert.equal(r.series[2].values[0], null);
  assert.equal(r.series[0].axis, 'left');
  assert.equal(r.series[1].axis, 'right'); // € auf der zweiten Achse
  // mit Gruppe: nur diese, Jungvieh ohne Wert
  const a = analysisSeries(events, { ...common, groupId: 'a', series: [{ metric: 'milkPerCowDay' }, { metric: 'iofcPerCowDay' }] });
  close(a.series[0].values[2], 1000 / 40);
  close(a.series[1].values[2], (500 - 50) / 40);
  const j = analysisSeries(events, { ...common, groupId: 'j', series: [{ metric: 'milkPerCowDay' }] });
  assert.ok(j.series[0].values.every((v) => v === null));
  // ohne Milchpreis kein IOFC
  const noPrice = analysisSeries([...base, milk(3, 4, { totalKg: 3000 })], { ...common, series: [{ metric: 'milkPerCowDay' }, { metric: 'iofcPerCowDay' }] });
  close(noPrice.series[0].values[2], 25);
  assert.ok(noPrice.series[1].values.every((v) => v === null));
  // Auswahl
  assert.deepEqual(validateAnalysis([{ metric: 'milkPerCowDay' }], 'day'), []);
  assert.match(validateAnalysis([{ metric: 'iofcHerd' }], 'feeding').join(), /nur je Tag/);
});
