// Roboter-Tabelle: lesen, Plan für den Import, Vorrang Milchwagen (alle Zahlen erfunden)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, parseRobotTable, planRobotImport, robotTankerDeviation, milkByDay, iofcByDay, validateMilk, ROBOT_TEMPLATE } from '../src/core/index.js';

let n = 0;
const ev = (type, occurredAt, payload, id = `0195c000-0000-7000-8000-${String(++n).padStart(12, '0')}`) => makeEvent({ id, type, deviceId: 'dev', occurredAt, recordedAt: occurredAt, payload });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `erwartet ${b}, erhalten ${a}`);
const LELY = '\ufeff"Roboter Adresse","Datum","Anz. Kühe gemolken","Milchertrag gesamt","Separierte Milch","Milch/Kuh"\r\n'
  + '"AVG","","","1.000,0","50,5","20"\r\n"SUM","","","2000,0","101,0","40"\r\n';
const feeding = (d) => ev(EVENT_TYPES.feedingCompleted, `2026-12-${d}T06:00:00.000Z`, {});
const animals = (id, count) => ev(EVENT_TYPES.masterDataChanged, '2026-12-01T06:00:00.000Z', { entity: 'feedGroup', entityId: id, changes: [{ field: 'animalCount', to: count }] });
const groups = { a: { id: 'a', lactating: true } };
const today = '2026-12-14';

test('Lely-Tabelle: Summenzeilen außen vor, Punkt und Komma, Reihenfolge nach Tag', () => {
  const r = parseRobotTable(`${LELY}"101","2026-12-11","50","1010.5","40.5","20.2"\r\n"101","2026-12-10","50","1.000,5","50,5","20"\r\n`);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.days, [
    { date: '2026-12-10', totalKg: 1000.5, separatedKg: 50.5, cows: 50 },
    { date: '2026-12-11', totalKg: 1010.5, separatedKg: 40.5, cows: 50 },
  ]);
});

test('Eigene Vorlage: Semikolon, deutsches Datum, Tausenderpunkt, leere separierte Milch = 0', () => {
  const r = parseRobotTable(`${ROBOT_TEMPLATE}10.12.2026;1.200;;40\n1.12.2026;900,5;10;\n31.02.2026;900;10;40\n`);
  assert.deepEqual(r.days, [
    { date: '2026-12-01', totalKg: 900.5, separatedKg: 10, cows: null },
    { date: '2026-12-10', totalKg: 1200, separatedKg: 0, cows: 40 },
  ]);
});

test('Zwei Roboter werden addiert, Kühe nicht; gleiche Zeile zählt einmal', () => {
  const row = '"101","2026-12-10","50","1000.0","50.0",""\n';
  const r = parseRobotTable(`${LELY}${row}${row}"102","2026-12-10","48","900.0","30.0",""\n`);
  assert.deepEqual(r.days, [{ date: '2026-12-10', totalKg: 1900, separatedKg: 80, cows: null }]);
});

test('Fehlende Spalten und fehlerhafte Tage werden gemeldet', () => {
  assert.match(parseRobotTable('Datum;Milch gesamt\n10.12.2026;1000\n').problems[0], /Separierte Milch/);
  assert.equal(parseRobotTable('').problems.length, 1);
  const r = parseRobotTable(`${ROBOT_TEMPLATE}10.12.2026;abc;0;40\n11.12.2026;100;200;40\n12.12.2026;100;1;4\n12.12.2026;110;1;4\n13.12.2026;100;1;4\n`);
  assert.deepEqual(r.days.map((d) => d.date), ['2026-12-13']);
  assert.equal(r.notes.length, 3);
});

test('Plan: neu, gleich, geändert; heute und Tage vor der ersten Fütterung bleiben außen vor', () => {
  const day = (d, totalKg) => ({ date: `2026-12-${d}`, totalKg, separatedKg: 50, cows: 50 });
  const first = planRobotImport([day('08', 1000), day('10', 1000), day('11', 1010), day('14', 300)], [feeding('09')], { today });
  assert.deepEqual([first.create.length, first.replace.length, first.beforeFeeding, first.incomplete], [2, 0, 1, 1]);
  assert.deepEqual(first.create[0].payload, { from: '2026-12-10', to: '2026-12-10', source: 'robot', totalKg: 950, robot: { totalKg: 1000, separatedKg: 50, cows: 50 } });
  assert.deepEqual(validateMilk(first.create[0].payload, { groups, today }), []);
  const events = [feeding('09'), ...first.create.map((c, i) => ev(EVENT_TYPES.milkRecorded, `2026-12-12T0${i}:00:00.000Z`, c.payload, `r${i}`))];
  const again = planRobotImport([day('10', 1000), day('11', 1020)], events, { today });
  assert.deepEqual([again.create.length, again.same], [0, 1]);
  assert.deepEqual(again.replace.map((r) => [r.date, r.eventIds]), [['2026-12-11', ['r1']]]);
});

test('Vorrang: Milchwagen vor Roboter vor anderer Quelle, unabhängig von der Reihenfolge', () => {
  const m = (h, date, source, totalKg, groupId) => ev(EVENT_TYPES.milkRecorded, `2026-12-13T0${h}:00:00.000Z`, { from: date, to: date, source, totalKg, groupId });
  const events = [animals('a', 40), m(1, '2026-12-10', 'tanker', 900, 'a'), m(2, '2026-12-10', 'robot', 950), m(3, '2026-12-11', 'robot', 960), m(4, '2026-12-11', 'other', 500),
    m(5, '2026-12-12', 'robot', 970), m(6, '2026-12-12', 'tanker', 980)];
  const r = milkByDay(events, { from: '2026-12-10', to: '2026-12-13', today: '2026-12-13', groups });
  close(r['2026-12-10'].a.kg, 900); close(r['2026-12-11'].a.kg, 960); close(r['2026-12-12'].a.kg, 980);
  assert.equal(r['2026-12-11'].a.estimated, true);
  assert.ok(!r['2026-12-10'].a.estimated && !r['2026-12-12'].a.estimated);
  assert.equal(r['2026-12-13'].a.carried, true);
  const { days } = iofcByDay(events, { from: '2026-12-10', to: '2026-12-11', today: '2026-12-13', asOf: '2026-12-13T12:00:00.000Z', groups, feeds: {}, storages: {} });
  assert.deepEqual(days.map((d) => d.groups.a.milkEstimated), [false, true]);
});

test('Abweichung zum Milchwagen nur über vollständig abgedeckte Abholungen', () => {
  const m = (from, to, source, totalKg, groupId) => ev(EVENT_TYPES.milkRecorded, '2026-12-13T06:00:00.000Z', { from, to, source, totalKg, groupId });
  const events = [m('2026-12-10', '2026-12-10', 'robot', 1010), m('2026-12-11', '2026-12-11', 'robot', 1010), m('2026-12-10', '2026-12-11', 'tanker', 2000, 'a'), m('2026-12-11', '2026-12-12', 'tanker', 1500)];
  const d = robotTankerDeviation(events, groups);
  assert.equal(d.count, 1); close(d.deviation, 0.01);
  assert.equal(robotTankerDeviation(events.slice(0, 2), groups), null);
  // zwei laktierende Gruppen: der Eintrag nur für „a“ ist nicht vergleichbar
  assert.equal(robotTankerDeviation(events, { ...groups, b: { id: 'b', lactating: true } }), null);
});
