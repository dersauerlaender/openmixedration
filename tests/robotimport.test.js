// Roboter-Tabelle: lesen, Plan für den Import, Vorrang Milchwagen (alle Zahlen erfunden)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, parseRobotTable, planRobotImport, robotTankerDeviation, planRobotFeed, robotCowChange, suggestRobotFeeds, supplementSummary, supplementUse, milkByDay, iofcByDay, parseMilkContents, validateMilk, ROBOT_TEMPLATE } from '../src/core/index.js';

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

// ---------- Kraftfutter ----------

const feedTable = (rows) => parseRobotTable(`Roboter Adresse;Datum;Milchertrag gesamt;Separierte Milch;Futteraufnahme 2;Futteraufnahme 1\n${rows.join('\n')}\n`);
const consumed = (payload, id) => ev(EVENT_TYPES.supplementConsumed, '2026-12-13T06:00:00.000Z', payload, id);

test('Kraftfutter je Spalte und Tag, leere Spalten fallen weg, zwei Roboter werden addiert', () => {
  const r = feedTable(['101;2026-12-10;1000;50;;200.5', '102;2026-12-10;900;40;;100,25', '101;2026-12-11;1000;50;;']);
  assert.deepEqual(r.feedColumns, ['Futteraufnahme 1']);
  assert.deepEqual(r.days.map((d) => d.feeds), [{ 'Futteraufnahme 1': 300.75 }, undefined]);
  assert.deepEqual(parseRobotTable(`${ROBOT_TEMPLATE}10.12.2026;1000;50;40;180\n`).days[0].feeds, { Kraftfutter: 180 });
});

test('Unlesbares Kraftfutter: Tag bleibt für die Milch, mit Hinweis', () => {
  const r = feedTable(['101;2026-12-10;1000;50;;abc']);
  assert.equal(r.days.length, 1);
  assert.equal(r.days[0].feeds, undefined);
  assert.match(r.notes[0], /Kraftfutter nicht lesbar/);
});

test('Zuordnung: wie zuletzt, sonst das einzige Futtermittel an einer Station', () => {
  assert.deepEqual(suggestRobotFeeds(['F1'], [], ['mlf']), { F1: 'mlf' });
  assert.deepEqual(suggestRobotFeeds(['F1'], [], ['mlf', 'mais']), { F1: '' });
  assert.deepEqual(suggestRobotFeeds(['F1', 'F2'], [], ['mlf']), { F1: '', F2: '' });
  const last = consumed({ feedId: 'mais', from: '2026-12-10', to: '2026-12-10', fmKg: 1, source: 'robot', columns: ['F1'] });
  assert.deepEqual(suggestRobotFeeds(['F1', 'F2'], [last], ['mlf', 'mais']), { F1: 'mais', F2: 'mlf' });
});

test('Plan Kraftfutter: Tage von Hand bleiben, gleiche bleiben, geänderte und neu zugeordnete werden ersetzt', () => {
  const day = (d, kg) => ({ date: `2026-12-${d}`, totalKg: 1000, separatedKg: 50, cows: 50, feeds: { F1: kg } });
  const o = { today, feedOfColumn: { F1: 'mlf' } };
  const hand = consumed({ feedId: 'mlf', from: '2026-12-09', to: '2026-12-10', fmKg: 500 });
  const first = planRobotFeed([day('08', 250), day('10', 250), day('11', 260), day('12', 270), day('14', 50)], [feeding('09'), hand], o);
  assert.deepEqual(first.covered, ['2026-12-10']);
  assert.deepEqual(first.create.map((x) => x.payload), [
    { feedId: 'mlf', from: '2026-12-11', to: '2026-12-11', fmKg: 260, source: 'robot', columns: ['F1'] },
    { feedId: 'mlf', from: '2026-12-12', to: '2026-12-12', fmKg: 270, source: 'robot', columns: ['F1'] },
  ]);
  const events = [feeding('09'), hand, ...first.create.map((c, i) => consumed(c.payload, `k${i}`))];
  const again = planRobotFeed([day('11', 260), day('12', 275)], events, o);
  assert.deepEqual([again.create.length, again.same, again.replace.map((x) => x.eventIds)], [0, 1, [['k1']]]);
  const moved = planRobotFeed([day('11', 260)], events, { today, feedOfColumn: { F1: 'mais' } });
  assert.deepEqual(moved.replace.map((x) => [x.payload.feedId, x.eventIds]), [['mais', ['k0']]]);
  assert.equal(planRobotFeed([day('11', 260)], events, { today, feedOfColumn: { F1: '' } }).create.length, 0);
});

test('Plan Kraftfutter: Handeinträge auf Wunsch ersetzen, aber nur mit allen ihren Tagen in der Tabelle', () => {
  const day = (d, kg) => ({ date: `2026-12-${d}`, totalKg: 1000, separatedKg: 50, cows: 50, feeds: { F1: kg } });
  const o = { today, feedOfColumn: { F1: 'mlf' } };
  const events = [feeding('08'), consumed({ feedId: 'mlf', from: '2026-12-09', to: '2026-12-10', fmKg: 500 }, 'voll'), consumed({ feedId: 'mlf', from: '2026-12-11', to: '2026-12-13', fmKg: 700 }, 'luecke'),
    consumed({ feedId: 'mais', from: '2026-12-09', to: '2026-12-09', fmKg: 9 }, 'anderes')];
  const days = [day('08', 240), day('09', 255), day('10', 265), day('11', 260), day('12', 270)];
  const keep = planRobotFeed(days, events, o);
  assert.deepEqual([keep.create.map((x) => x.date), keep.replace, keep.covered.length], [['2026-12-08'], [], 4]);
  assert.deepEqual(keep.manual, { dates: ['2026-12-09', '2026-12-10'], handKg: 500, robotKg: 520 });
  const swap = planRobotFeed(days, events, { ...o, replaceManual: true });
  assert.deepEqual(swap.replace.map((x) => [x.date, x.payload.fmKg, x.payload.source, x.eventIds]), [['2026-12-09', 255, 'robot', ['voll']], ['2026-12-10', 265, 'robot', ['voll']]]);
  assert.deepEqual(swap.covered, ['2026-12-11', '2026-12-12'], 'Der 13. fehlt in der Tabelle, der Eintrag bleibt');
});

test('Eingelesenes Kraftfutter ersetzt die Schätzung des Tags', () => {
  const master = (entity, entityId, obj) => ev(EVENT_TYPES.masterDataChanged, '2026-12-08T06:00:00.000Z', { entity, entityId, changes: Object.entries(obj).map(([field, to]) => ({ field, to })) });
  const events = [master('feed', 'mlf', { name: 'MLF', dmFraction: 0.88 }), master('feedGroup', 'a', { name: 'Kühe', animalCount: 50 }),
    master('ration', 'r', { groupId: 'a', validFrom: '2026-12-01', items: [], supplements: [{ id: 's', groupId: 'a', feedId: 'mlf', mode: 'station', amount: { value: 5, basis: 'fm', per: 'animal' } }] }),
    consumed({ feedId: 'mlf', from: '2026-12-10', to: '2026-12-10', fmKg: 280, source: 'robot', columns: ['F1'] })];
  const s = (d) => supplementSummary(supplementUse(events, { asOf: '2026-12-13T12:00:00.000Z' }), { from: d, to: d, groupId: 'a' }).feeds[0];
  close(s('2026-12-10').fmKg, 280); close(s('2026-12-11').fmKg, 250);
  assert.equal(s('2026-12-10').source, 'actual');
});

// ---------- Hinweis zur Kuhzahl ----------

test('Kuhzahl: Hinweis nur bei Änderung seit der letzten Anpassung der Gruppe', () => {
  const cows = (d, n2, id) => ev(EVENT_TYPES.milkRecorded, '2026-12-13T06:00:00.000Z', { from: `2026-12-${d}`, to: `2026-12-${d}`, source: 'robot', totalKg: 900, robot: { totalKg: 950, separatedKg: 50, ...(n2 ? { cows: n2 } : {}) } }, id);
  const count = (d, to) => ev(EVENT_TYPES.masterDataChanged, `2026-12-${d}T06:00:00.000Z`, { entity: 'feedGroup', entityId: 'a', changes: [{ field: 'animalCount', to }] });
  const g = { a: { id: 'a', name: 'Kühe', animalCount: 53, lactating: true } };
  // Gruppe am 02. angepasst, der Roboter zieht am 03. nach: 50 ist der Bezug. 3 Tiere ohne Milch laufen mit
  const base = [count('02', 53), cows('01', 52), cows('02', 52), cows('03', 50), cows('04', 50)];
  assert.equal(robotCowChange(base, g), null);
  const events = [...base, cows('05', 47), cows('06', 47)];
  assert.deepEqual(robotCowChange(events, g), { cows: 47, before: 50, since: '2026-12-05', date: '2026-12-06', groups: [{ id: 'a', name: 'Kühe', animalCount: 53 }] });
  // „Passt so“ gilt bis zur nächsten Änderung, Anpassen der Gruppe beendet den Hinweis ebenso
  const ok = { date: '2026-12-06', cows: 47 };
  assert.equal(robotCowChange(events, g, ok), null);
  assert.deepEqual([robotCowChange([...events, cows('07', 48)], g, ok).before, robotCowChange([...events, cows('07', 48)], g, ok).since], [47, '2026-12-07']);
  assert.equal(robotCowChange([...events, count('07', 50)], g), null);
  // wieder wie vorher: kein Hinweis; ohne laktierende Gruppe oder ohne Kuhzahl auch nicht
  assert.equal(robotCowChange([...events, cows('07', 50)], g), null);
  assert.equal(robotCowChange(events, { a: { ...g.a, lactating: false } }), null);
  assert.equal(robotCowChange([count('02', 53), cows('03', 0), cows('04', 0)], g), null);
});

test('Lely „Herde gesamt“: eine Datei für Milch, Kühe, Kraftfutter, Fett und Eiweiß', () => {
  const head = '"Name Herde","Datum","Anzahl Kühe","Milchproduktion","Tagesmilchproduktion","Aufnahme gesamt","Milchmenge separiert","Fett","Eiweiß"\r\n';
  const text = `\ufeff${head}"AVG","","","1.500,0","30,0","","20,0","4,40","3,60"\r\n"Hof","2026-12-11","51","1520.5","29.8","210.00","","4.42","3.61"\r\n"Hof","2026-12-10","50","1500.0","30.0","205.00","25.0","4.40","3.60"\r\n`;
  const r = parseRobotTable(text);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.feedColumns, ['Aufnahme gesamt']);
  assert.deepEqual(r.days, [
    { date: '2026-12-10', totalKg: 1500, separatedKg: 25, cows: 50, feeds: { 'Aufnahme gesamt': 205 } },
    { date: '2026-12-11', totalKg: 1520.5, separatedKg: 0, cows: 51, feeds: { 'Aufnahme gesamt': 210 } },
  ]);
  assert.deepEqual(parseMilkContents(text).days[1], { date: '2026-12-11', fatPercent: 4.42, proteinPercent: 3.61 });
});

test('Herdenübersicht je Gruppe: keine Milchmenge, dort fehlen Kühe; „Aufnahme gesamt“ zählt nicht neben den einzelnen Spalten', () => {
  const groupsOnly = parseRobotTable('Gruppenname;Datum;Anzahl Kühe;Milchproduktion;Milchmenge separiert;Fett;Eiweiß\nJung;2026-12-10;20;500;5;4,4;3,6\nAlt;2026-12-10;30;1000;9;4,4;3,6\n');
  assert.equal(groupsOnly.days.length, 0);
  assert.match(groupsOnly.problems[0], /Milchertrag gesamt/);
  const both = parseRobotTable('Datum;Milch gesamt;Milch separiert;Futteraufnahme 1;Aufnahme gesamt\n2026-12-10;1000;50;200;200\n');
  assert.deepEqual(both.feedColumns, ['Futteraufnahme 1']);
});
