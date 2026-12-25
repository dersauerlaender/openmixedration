// Fett und Eiweiß der Milch: Prüfung, Vorrang, Mittelwerte, Einlesen aus der Robotersoftware (alle Zahlen erfunden)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cowOf, EVENT_TYPES, makeEvent, milkContentsByDay, milkContentsLookup, parseMilkContents, parseRobotTable, planMilkContents, recentMilkContents, ROBOT_TEMPLATE, validateMilkContents } from '../src/core/index.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
let n = 0;
const ev = (type, occurredAt, payload, id = `0195e000-0000-7000-8000-${String(++n).padStart(12, '0')}`) => makeEvent({ id, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const day = (d) => `2026-12-${String(d).padStart(2, '0')}`;
const entry = (from, to, fatPercent, proteinPercent, source = 'tanker', more = {}) => ev(EVENT_TYPES.milkAnalysed, `${day(20)}T08:00:00.000Z`, { from: day(from), to: day(to), fatPercent, proteinPercent, source, ...more });
const groups = { a: { id: 'a', lactating: true }, j: { id: 'j' } };
const today = day(20);

test('Prüfung: beide Werte, sinnvoller Bereich, Zeitraum', () => {
  const ok = { from: day(1), to: day(2), fatPercent: 4.4, proteinPercent: 3.6, source: 'tanker' };
  assert.deepEqual(validateMilkContents(ok, { groups, today }), []);
  assert.match(validateMilkContents({ ...ok, proteinPercent: undefined }, { groups, today }).join(), /zusammen/);
  assert.match(validateMilkContents({ ...ok, fatPercent: 44 }, { groups, today }).join(), /Fettgehalt/);
  assert.match(validateMilkContents({ ...ok, proteinPercent: NaN }, { groups, today }).join(), /Eiweißgehalt/);
  assert.match(validateMilkContents({ ...ok, to: day(21), groupId: 'j' }, { groups, today }).join(), /Zukunft.*laktierende/);
});

test('Vorrang: Gruppe vor allen, von Hand vor Roboter; Storno zählt nicht', () => {
  const hand = entry(10, 11, 4.4, 3.6, 'other');
  const list = [hand, entry(10, 12, 4.6, 3.7, 'robot'), entry(11, 11, 4.2, 3.5, 'tanker'), entry(12, 12, 5, 4, 'robot', { groupId: 'a' })];
  const range = { from: day(9), to: day(13) };
  assert.deepEqual(Object.entries(milkContentsByDay(list, 'a', range)).map(([d, x]) => [d, x.fatPercent]).sort(), [[day(10), 4.4], [day(11), 4.2], [day(12), 5]]);
  assert.equal(milkContentsByDay(list, 'b', range)[day(12)].fatPercent, 4.6);
  const voided = [...list, ev(EVENT_TYPES.entryVoided, `${day(20)}T09:00:00.000Z`, { eventId: hand.id })];
  assert.equal(milkContentsByDay(voided, 'a', range)[day(10)].fatPercent, 4.6);
});

test('Tag ohne Eintrag: der letzte davor, sonst der nächste, höchstens 30 Tage entfernt', () => {
  const of = milkContentsLookup([entry(5, 5, 4, 3.4), entry(10, 10, 4.4, 3.6)], 'a', { from: '2026-10-01', to: day(20) });
  assert.equal(of(day(9))?.fatPercent, 4);
  assert.equal(of(day(12))?.fatPercent, 4.4);
  assert.equal(of(day(1))?.fatPercent, 4);
  assert.equal(of('2026-10-20'), undefined);
});

test('Aktuelle Werte: Mittel der letzten 7 Tage mit Eintrag, gehen vor den Werten der Gruppe', () => {
  const list = [entry(1, 10, 4, 3.4), entry(18, 18, 4.7, 3.75)];
  const r = recentMilkContents(list, 'a', { today });
  assert.equal(r?.days, 7);
  near(r?.fatPercent ?? 0, (4.7 + 6 * 4) / 7);
  assert.equal(recentMilkContents(list, 'a', { today: '2027-03-01' }), undefined);
  const group = { bodyMassKg: 650, milkFatPercent: 4.1, milkProteinPercent: 3.3 };
  assert.deepEqual(cowOf(group), { bodyMassKg: 650, fatPercent: 4.1, proteinPercent: 3.3, assumed: false });
  assert.deepEqual(cowOf({ bodyMassKg: 650 }, { fatPercent: 4.5, proteinPercent: 3.6 }), { bodyMassKg: 650, fatPercent: 4.5, proteinPercent: 3.6, assumed: false, recorded: true });
});

test('Herdenübersicht: Gruppen nach Milchmenge gemittelt, Summenzeilen außen vor', () => {
  const r = parseMilkContents('\ufeff"Gruppenname","Datum","Milchproduktion","Tagesmilchproduktion","Fett","Eiweiß"\r\n"AVG","","900,5","30","4,40","3,60"\r\n"Jung","2026-12-11","500.0","25.0","4.00","3.40"\r\n"Alt","2026-12-11","1.500,0","37.5","4.80","3.80"\r\n"Alt","2026-12-10","1500.0","37.5","4.512","3.60"\r\n');
  assert.equal(r.perCow, false);
  assert.deepEqual(r.days.map((d) => d.date), ['2026-12-10', '2026-12-11']);
  near(r.days[1].fatPercent, 4.6); near(r.days[1].proteinPercent, 3.7); near(r.days[0].fatPercent, 4.512);
});

test('Kuh täglich: leere und unmögliche Werte zählen nicht; andere Tabellen geben nichts', () => {
  const r = parseMilkContents('Kuhnummer;Produktionsdatum;Tagesmilchproduktion;Fett;Eiweiß\n1;2026-12-10;30;4,0;3,4\n2;2026-12-10;10;5,0;3,8\n3;2026-12-10;;;\n4;2026-12-10;0;4;3\n5;2026-12-10;30;0;0\n');
  assert.equal(r.perCow, true);
  assert.equal(r.days.length, 1);
  near(r.days[0].fatPercent, 4.25); near(r.days[0].proteinPercent, 3.5);
  assert.deepEqual(parseMilkContents('Datum;Milchertrag gesamt;Separierte Milch\n2026-12-10;1000;50\n').days, []);
  const own = `${ROBOT_TEMPLATE}10.12.2026;1000;50;40;180;4,3;3,5\n`;
  assert.deepEqual(parseMilkContents(own).days, [{ date: '2026-12-10', fatPercent: 4.3, proteinPercent: 3.5 }]);
  assert.equal(parseRobotTable(own).days[0].totalKg, 1000);
});

test('Erneut einlesen: kleine Unterschiede gelten als gleich, größere ersetzen, von Hand bleibt', () => {
  const feeding = ev(EVENT_TYPES.feedingCompleted, `${day(5)}T06:00:00.000Z`, {});
  const d = (x, fatPercent) => ({ date: day(x), fatPercent, proteinPercent: 3.6 });
  const old = entry(10, 10, 4.4, 3.6, 'robot'), same = entry(11, 11, 4.4, 3.6, 'robot');
  const plan = planMilkContents([d(1, 4), d(10, 4.5), d(11, 4.42), d(12, 4.4), d(20, 4)], [feeding, old, same, entry(12, 12, 4.1, 3.4)], { today });
  assert.deepEqual([plan.beforeFeeding, plan.same, plan.incomplete], [1, 1, 1]);
  assert.deepEqual(plan.replace.map((x) => x.eventIds), [[old.id]]);
  assert.equal(planMilkContents([d(10, 4.5)], [feeding, old], { today, perCow: true }).same, 1, 'Tabelle je Kuh füllt nur Lücken');
  assert.deepEqual(plan.create.map((x) => x.payload), [{ from: day(12), to: day(12), source: 'robot', fatPercent: 4.4, proteinPercent: 3.6 }]);
});
