// Kalendertermin „Futter leer“: Abweichung vom gemerkten Termin und Kalenderdatei
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appointmentState, calendarFile, nextAppointment } from '../src/core/index.js';

const today = '2026-12-27';
const feeds = (/** @type {string} */ date) => ({ af: { emptyAppointment: { date, uid: 'u1', sequence: 0 } }, b: {} });
const state = (/** @type {string|null} */ emptyOn, date = '2027-01-15') => appointmentState({ feedId: 'af', emptyOn }, feeds(date), today);

test('Termin: Hinweis ab 2 Tagen Abweichung, früher wie später', () => {
  assert.equal(state('2027-01-15')?.moved, false);
  assert.equal(state('2027-01-14')?.moved, false);
  assert.deepEqual([state('2027-01-13')?.moved, state('2027-01-13')?.shiftDays], [true, -2]);
  // Nach einer Lieferung reicht es viel länger
  assert.deepEqual([state('2027-03-01')?.moved, state('2027-03-01')?.shiftDays], [true, 45]);
});

test('Termin: Bei langer Restzeit erst ab 10 %', () => {
  // 100 Tage bis zum Termin
  assert.equal(state('2027-03-30', '2027-04-06')?.moved, false);
  assert.equal(state('2027-03-27', '2027-04-06')?.moved, true);
});

test('Termin: ohne, vergangen und ohne Verbrauch; bei austauschbaren zählt der späteste', () => {
  assert.equal(appointmentState({ feedId: 'b', emptyOn: '2027-01-15' }, feeds('2027-01-15'), today), null);
  assert.equal(state('2027-01-15', '2026-12-26'), null);
  assert.deepEqual([state(null)?.moved, state(null)?.shiftDays], [false, null]);
  const pooled = { feedId: '@range:x', emptyOn: '2027-02-01', members: [{ feedId: 'af' }, { feedId: 'b' }] };
  assert.equal(appointmentState(pooled, { ...feeds('2027-01-15'), b: { emptyAppointment: { date: '2027-02-01', uid: 'u2', sequence: 3 } } }, today)?.uid, 'u2');
});

test('Verschieben behält die Kennung und zählt hoch, ein neuer Termin bekommt eine neue', () => {
  assert.deepEqual(nextAppointment(null, '2027-01-15', 'neu'), { date: '2027-01-15', uid: 'neu', sequence: 0 });
  assert.deepEqual(nextAppointment({ date: '2027-01-15', uid: 'u1', sequence: 1 }, '2027-01-12', 'neu'), { date: '2027-01-12', uid: 'u1', sequence: 2 });
});

test('Kalenderdatei: ganztägig, Erinnerungen, Sonderzeichen und Zeilenlänge', () => {
  const text = calendarFile({ appointment: { date: '2027-01-31', uid: 'u1', sequence: 2 }, title: 'Futter leer: Milch; 19/4, neu', description: 'Grünfutter '.repeat(20).trim(), createdAt: '2026-12-27T17:30:05.123Z' });
  const lines = text.split('\r\n');
  for (const l of ['UID:u1@openmixedration', 'SEQUENCE:2', 'DTSTAMP:20261227T173005Z', 'DTSTART;VALUE=DATE:20270131', 'DTEND;VALUE=DATE:20270201', 'SUMMARY:Futter leer: Milch\\; 19/4\\, neu']) assert.ok(lines.includes(l), l);
  assert.deepEqual(lines.filter((l) => l.startsWith('TRIGGER')), ['TRIGGER:-P6DT12H', 'TRIGGER:-P3DT18H', 'TRIGGER:-P2DT18H']);
  assert.ok(lines.every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(text.replaceAll('\r\n ', '').includes('Grünfutter '.repeat(20).trim()));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
});
