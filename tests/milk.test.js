// Milch: Tierzahl je Tag, Verteilung der Milchmengen, Vorrang bei Überschneidung, Fortschreibung
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, groupAnimalsOn, milkByDay, milkEntries, validateMilk, validateMilkPrice, milkPrices, milkPriceFor } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0195c000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const at = (d, h = 6) => `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const ev = (type, occurredAt, payload, eventId = id(), recordedAt = occurredAt) => makeEvent({ id: eventId, type, deviceId: 'dev', occurredAt, recordedAt, payload });
const animals = (groupId, d, count, eventId, h = 6) => ev(EVENT_TYPES.masterDataChanged, at(d, h), { entity: 'feedGroup', entityId: groupId, changes: [{ field: 'animalCount', from: undefined, to: count }] }, eventId);
const milk = (payload, d = 20, eventId = id()) => ev(EVENT_TYPES.milkRecorded, at(d, 8), { source: 'tanker', ...payload }, eventId);
const day = (d) => `2026-12-${String(d).padStart(2, '0')}`;

const groups = { a: { id: 'a', lactating: true }, b: { id: 'b', lactating: true }, j: { id: 'j' } };
const base = [animals('a', 1, 40, 'a1'), animals('b', 1, 20, 'b1'), animals('j', 1, 15, 'j1')];
const range = { from: day(10), to: day(14), today: day(14), groups };

test('Tierzahl am Tag: letzte Änderung bis zum Tag, am Tag selbst die letzte', () => {
  const events = [...base, animals('a', 5, 42, 'a2', 6), animals('a', 5, 43, 'a3', 12), animals('a', 9, 38, 'a4')];
  assert.equal(groupAnimalsOn(events, 'a', day(4)), 40);
  assert.equal(groupAnimalsOn(events, 'a', day(5)), 43);
  assert.equal(groupAnimalsOn(events, 'a', day(8)), 43);
  assert.equal(groupAnimalsOn(events, 'a', day(9)), 38);
  assert.equal(groupAnimalsOn(events, 'x', day(9)), 0);
  // vor der ersten bekannten Zahl gilt die erste
  assert.equal(groupAnimalsOn([animals('a', 5, 40, 'a1')], 'a', day(2)), 40);
});

test('Tierzahl: stornierte Änderung zählt nicht', () => {
  const events = [...base, animals('a', 5, 50, 'bad'), ev(EVENT_TYPES.entryVoided, at(6), { eventId: 'bad' })];
  assert.equal(groupAnimalsOn(events, 'a', day(7)), 40);
});

test('Mehrtägige Gesamtmenge wird gleichmäßig verteilt, „alle“ nach Tierzahl', () => {
  const events = [...base, milk({ from: day(10), to: day(11), totalKg: 3000 })];
  const m = milkByDay(events, { ...range, to: day(11), today: day(11) });
  // je Tag 1500 kg, a:b = 40:20
  close(m[day(10)].a.kg, 1000);
  close(m[day(10)].b.kg, 500);
  close(m[day(11)].a.kg, 1000);
  assert.equal(m[day(10)].a.carried, false);
  assert.equal(m[day(10)].j, undefined); // Jungvieh hat keine Milch
});

test('Je Kuh und Tag × Tierzahl am Tag, auch bei Änderung mitten im Zeitraum', () => {
  const events = [...base, animals('a', 12, 30, 'a2'), milk({ from: day(11), to: day(13), perCowKg: 30 })];
  const m = milkByDay(events, { ...range, today: day(13) });
  close(m[day(11)].a.kg, 30 * 40);
  close(m[day(11)].b.kg, 30 * 20);
  close(m[day(12)].a.kg, 30 * 30);
  close(m[day(13)].a.kg, 30 * 30);
});

test('Eintrag für eine Gruppe: wird von „alle“ abgezogen, der Rest geht an die übrigen', () => {
  const events = [...base, milk({ from: day(10), to: day(10), totalKg: 1200 }), milk({ from: day(10), to: day(10), groupId: 'a', totalKg: 900 })];
  const m = milkByDay(events, { ...range, to: day(10), today: day(10) });
  close(m[day(10)].a.kg, 900);
  close(m[day(10)].b.kg, 300);
  close(m[day(10)].a.kg + m[day(10)].b.kg, 1200);
});

test('Rest von „alle“ nach Tierzahl auf mehrere übrige Gruppen, nie unter 0', () => {
  const three = { ...groups, c: { id: 'c', lactating: true } };
  const events = [...base, animals('c', 1, 40, 'c1'), milk({ from: day(10), to: day(10), totalKg: 2000 }), milk({ from: day(10), to: day(10), groupId: 'a', totalKg: 800 })];
  const m = milkByDay(events, { ...range, groups: three, to: day(10), today: day(10) });
  close(m[day(10)].a.kg, 800);
  close(m[day(10)].b.kg, 400); // 1200 Rest, b:c = 20:40
  close(m[day(10)].c.kg, 800);
  const over = milkByDay([...base, milk({ from: day(10), to: day(10), totalKg: 500 }), milk({ from: day(10), to: day(10), groupId: 'a', totalKg: 900 })], { ...range, to: day(10), today: day(10) });
  close(over[day(10)].a.kg, 900);
  close(over[day(10)].b.kg, 0);
});

test('„Alle“ je Kuh und Tag: Gruppen mit eigenem Eintrag behalten ihren, die anderen bekommen die Menge je Kuh', () => {
  const events = [...base, milk({ from: day(10), to: day(10), perCowKg: 30 }), milk({ from: day(10), to: day(10), groupId: 'a', totalKg: 900 })];
  const m = milkByDay(events, { ...range, to: day(10), today: day(10) });
  close(m[day(10)].a.kg, 900);
  close(m[day(10)].b.kg, 600);
});

test('Vorrang: Milchwagen vor anderer Quelle, sonst der zuletzt erfasste', () => {
  const events = [
    ...base,
    ev(EVENT_TYPES.milkRecorded, at(20, 8), { from: day(10), to: day(10), groupId: 'a', totalKg: 800, source: 'other' }, 'o1'),
    ev(EVENT_TYPES.milkRecorded, at(19, 8), { from: day(10), to: day(10), groupId: 'a', totalKg: 900, source: 'tanker' }, 't1'),
    ev(EVENT_TYPES.milkRecorded, at(21, 8), { from: day(11), to: day(11), groupId: 'a', totalKg: 700, source: 'tanker' }, 't2'),
    ev(EVENT_TYPES.milkRecorded, at(22, 8), { from: day(11), to: day(11), groupId: 'a', totalKg: 750, source: 'tanker' }, 't3'),
  ];
  const m = milkByDay(events, { ...range, to: day(11), today: day(11) });
  close(m[day(10)].a.kg, 900);
  close(m[day(11)].a.kg, 750);
});

test('Fortschreibung: Tage nach dem letzten Eintrag bis heute, markiert; davor keine Lücken füllen', () => {
  const events = [...base, milk({ from: day(10), to: day(10), totalKg: 900, groupId: 'a' }), milk({ from: day(12), to: day(12), totalKg: 1000, groupId: 'a' })];
  const m = milkByDay(events, range);
  close(m[day(10)].a.kg, 900);
  assert.equal(m[day(11)], undefined);
  close(m[day(12)].a.kg, 1000);
  assert.equal(m[day(12)].a.carried, false);
  close(m[day(13)].a.kg, 1000);
  assert.equal(m[day(13)].a.carried, true);
  assert.equal(m[day(14)].a.carried, true);
  assert.equal(m[day(13)].b, undefined); // Gruppe ohne Eintrag: nichts
  // nicht über heute hinaus
  const early = milkByDay(events, { ...range, today: day(12) });
  assert.equal(early[day(13)], undefined);
});

test('Storno: stornierter Milch-Eintrag zählt nicht', () => {
  const events = [...base, milk({ from: day(10), to: day(10), totalKg: 900, groupId: 'a' }, 20, 'm1'), ev(EVENT_TYPES.entryVoided, at(21), { eventId: 'm1' })];
  assert.deepEqual(milkByDay(events, range), {});
});

test('validateMilk', () => {
  const ctx = { groups, today: day(14) };
  const ok = { from: day(13), to: day(14), totalKg: 1800, source: 'tanker' };
  assert.deepEqual(validateMilk(ok, ctx), []);
  assert.deepEqual(validateMilk({ ...ok, totalKg: undefined, perCowKg: 28 }, ctx), []);
  assert.match(validateMilk({ ...ok, from: '' }, ctx).join(), /Zeitraum/);
  assert.match(validateMilk({ ...ok, from: day(14), to: day(13) }, ctx).join(), /Ende/);
  assert.match(validateMilk({ ...ok, to: day(15) }, ctx).join(), /Zukunft/);
  assert.match(validateMilk({ ...ok, groupId: 'j' }, ctx).join(), /laktierende Gruppe/);
  assert.match(validateMilk({ ...ok, perCowKg: 28 }, ctx).join(), /entweder/);
  assert.match(validateMilk({ ...ok, totalKg: undefined }, ctx).join(), /entweder/);
  assert.match(validateMilk({ ...ok, totalKg: 0 }, ctx).join(), /größer als 0/);
  assert.match(validateMilk({ ...ok, source: 'x' }, ctx).join(), /Quelle/);
});

test('milkEntries: ohne Stornierte, zuletzt erfasste zuerst', () => {
  const events = [milk({ from: day(10), to: day(10), totalKg: 1 }, 20, 'm1'), milk({ from: day(11), to: day(11), totalKg: 2 }, 21, 'm2'), milk({ from: day(12), to: day(12), totalKg: 3 }, 22, 'm3'), ev(EVENT_TYPES.entryVoided, at(23), { eventId: 'm2' })];
  assert.deepEqual(milkEntries(events).map((e) => e.id), ['m3', 'm1']);
});

const price = (month, ctPerKg, d = 20, eventId = id()) => ev(EVENT_TYPES.milkPriceSet, at(d, 9), { month, ctPerKg }, eventId);

test('validateMilkPrice', () => {
  const ctx = { today: day(15) };
  assert.deepEqual(validateMilkPrice({ month: '2026-11', ctPerKg: 52.4 }, ctx), []);
  assert.deepEqual(validateMilkPrice({ month: '2026-12', ctPerKg: 50 }, ctx), []);
  assert.match(validateMilkPrice({ month: '', ctPerKg: 50 }, ctx).join(), /Monat/);
  assert.match(validateMilkPrice({ month: '2026-13', ctPerKg: 50 }, ctx).join(), /Monat/);
  assert.match(validateMilkPrice({ month: '2027-01', ctPerKg: 50 }, ctx).join(), /Zukunft/);
  assert.match(validateMilkPrice({ month: '2026-11', ctPerKg: 0 }, ctx).join(), /größer als 0/);
  assert.match(validateMilkPrice({ month: '2026-11', ctPerKg: undefined }, ctx).join(), /größer als 0/);
});

test('Milchpreis: späterer Eintrag ersetzt den früheren, Storno zählt nicht', () => {
  const events = [price('2026-11', 50, 20, 'p1'), price('2026-11', 52, 21, 'p2'), price('2026-10', 48, 19, 'p3')];
  assert.deepEqual(milkPrices(events).map((p) => [p.month, p.ctPerKg]), [['2026-11', 52], ['2026-10', 48]]);
  const voided = [...events, ev(EVENT_TYPES.entryVoided, at(22), { eventId: 'p2' })];
  assert.equal(milkPriceFor(voided, '2026-11').ctPerKg, 50);
});

test('Milchpreis: Monat ohne Preis nimmt den letzten früheren, vorläufig; ohne jeden Preis null', () => {
  const events = [price('2026-10', 48, 19), price('2026-11', 52, 20)];
  assert.deepEqual(milkPriceFor(events, '2026-11'), { ctPerKg: 52, provisional: false, fromMonth: '2026-11' });
  assert.deepEqual(milkPriceFor(events, '2026-12'), { ctPerKg: 52, provisional: true, fromMonth: '2026-11' });
  assert.deepEqual(milkPriceFor(events, '2026-09'), { ctPerKg: null, provisional: false, fromMonth: null });
  assert.deepEqual(milkPriceFor([], '2026-12'), { ctPerKg: null, provisional: false, fromMonth: null });
});
