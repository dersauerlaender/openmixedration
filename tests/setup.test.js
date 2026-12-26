// Startwerte einer neuen Beladung: gemerkt, letzte Fütterung, Gruppe und Ration
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { animalCountChanges, currentAnimalCount, startDefaults } from '../src/core/index.js';

const group = { id: 'lakt', name: 'Laktierende', animalCount: 60 };
const ration = { refusalAllowance: 0.04, defaultIntervalHours: 24 };
const last = {
  groupId: 'lakt', animalCount: 63, refusalAllowance: 0, hours: 23, scaleMode: 'perStep',
  groups: [{ groupId: 'lakt' }, { groupId: 'kalb' }, { groupId: 'jung' }, { groupId: 'tro', reserve: true }],
};

test('startDefaults: Stunden immer aus dem Standardabstand der Ration, nicht aus der letzten Fütterung', () => {
  assert.equal(startDefaults({ group, ration, last, coGroupIds: [] }).hours, 24);
  assert.equal(startDefaults({ group, ration: { ...ration, defaultIntervalHours: 36 }, last, saved: { hours: 25 }, coGroupIds: [] }).hours, 36);
  assert.equal(startDefaults({ group, ration: { refusalAllowance: 0 }, coGroupIds: [] }).hours, 24);
});

test('startDefaults: Vorrang gemerkt vor letzter Fütterung vor Gruppe und Ration; Tierzahl aus der Gruppe', () => {
  const none = startDefaults({ group, ration, coGroupIds: [] });
  assert.deepEqual({ a: none.animalCount, r: none.refusalAllowance }, { a: 60, r: 0.04 });
  const fromLast = startDefaults({ group, ration, last, coGroupIds: [] });
  assert.deepEqual({ a: fromLast.animalCount, r: fromLast.refusalAllowance, m: fromLast.scaleMode }, { a: 60, r: 0, m: 'perStep' });
  const fromSaved = startDefaults({ group, ration, last, saved: { animalCount: 62, animalCountAt: '2026-12-23T10:00:00.000Z', refusalAllowance: 0.02, scaleMode: 'cumulative' }, coGroupIds: [] });
  assert.deepEqual({ a: fromSaved.animalCount, r: fromSaved.refusalAllowance, m: fromSaved.scaleMode }, { a: 62, r: 0.02, m: 'cumulative' });
});

test('startDefaults: mitgefütterte Gruppen aus der letzten Fütterung, nur heute mögliche, ohne Reserve', () => {
  assert.deepEqual(startDefaults({ group, ration, last, coGroupIds: ['kalb', 'jung', 'tro'] }).coGroups, ['kalb', 'jung']);
  // Gruppe heute nicht mehr in der Ration: fällt weg
  assert.deepEqual(startDefaults({ group, ration, last, coGroupIds: ['kalb'] }).coGroups, ['kalb']);
  // Gemerkte Auswahl geht vor, auch eine leere
  assert.deepEqual(startDefaults({ group, ration, last, saved: { coGroups: [] }, coGroupIds: ['kalb', 'jung'] }).coGroups, []);
  assert.deepEqual(startDefaults({ group, ration, coGroupIds: ['kalb'] }).coGroups, []);
});

test('startDefaults: mit Restfutter-Regelung gilt der angepasste Zuschlag statt gemerktem und letztem Wert', () => {
  const r = { refusalAllowance: 0.02, defaultIntervalHours: 24 };
  const saved = { refusalAllowance: 0.05 };
  const last2 = { refusalAllowance: 0.04 };
  assert.equal(startDefaults({ ration: { ...r, adjustAllowance: true }, saved, last: last2, coGroupIds: [], adjusted: 0 }).refusalAllowance, 0);
  // Regelung aus: wie bisher
  assert.equal(startDefaults({ ration: r, saved, last: last2, coGroupIds: [], adjusted: 0 }).refusalAllowance, 0.05);
  assert.equal(startDefaults({ ration: { ...r, adjustAllowance: true }, last: last2, coGroupIds: [] }).refusalAllowance, 0.04);
});

const change = (id, entityId, occurredAt, fields, entity = 'feedGroup') => ({ id, type: 'masterdata.changed', occurredAt, recordedAt: occurredAt,
  payload: { entity, entityId, changes: fields.map((field) => ({ field, to: 6 })) } });

test('currentAnimalCount: die zuletzt geänderte Tierzahl gilt (Praxisfall 23.12.2026: Kälber 6 statt gemerkter 8)', () => {
  const calves = { animalCount: 6 };
  const saved = { animalCount: 8, animalCountAt: '2026-12-20T07:00:00.000Z' };
  assert.equal(currentAnimalCount(calves, saved, '2026-12-22T07:00:00.000Z'), 6);
  assert.equal(currentAnimalCount(calves, saved, '2026-12-19T07:00:00.000Z'), 8);
  assert.equal(currentAnimalCount(calves, saved), 8);
  // Vor dieser Fassung gemerkt, ohne Zeitpunkt: die Gruppe gilt
  assert.equal(currentAnimalCount(calves, { animalCount: 8 }), 6);
  assert.equal(currentAnimalCount(calves, undefined), 6);
  assert.equal(startDefaults({ group: calves, saved, coGroupIds: [], animalCountChangedAt: '2026-12-22T07:00:00.000Z' }).animalCount, 6);
});

test('animalCountChanges: letzte Änderung der Tierzahl je Gruppe, andere Felder und Stornos zählen nicht', () => {
  const events = /** @type {any} */ ([
    change('b', 'kalb', '2026-12-22T07:00:00.000Z', ['animalCount']),
    change('a', 'kalb', '2026-12-20T07:00:00.000Z', ['name', 'animalCount']),
    change('c', 'kalb', '2026-12-23T07:00:00.000Z', ['name']),
    change('d', 'jung', '2026-12-21T07:00:00.000Z', ['animalCount']),
    change('e', 'jung', '2026-12-22T07:00:00.000Z', ['animalCount']),
    change('f', 'r', '2026-12-22T07:00:00.000Z', ['animalCount'], 'ration'),
    { id: 'v', type: 'entry.voided', occurredAt: '2026-12-23T08:00:00.000Z', payload: { eventId: 'e' } },
  ]);
  assert.deepEqual(animalCountChanges(events), { kalb: '2026-12-22T07:00:00.000Z', jung: '2026-12-21T07:00:00.000Z' });
});

test('startDefaults: ohne Ration kein Zuschlag, damit später der der ersten Ration gilt (Nutzertest 26.12.2026)', () => {
  const before = startDefaults({ group, coGroupIds: [] });
  assert.equal(before.refusalAllowance, undefined);
  const saved = { animalCount: 60, refusalAllowance: before.refusalAllowance, scaleMode: 'cumulative' };
  assert.equal(startDefaults({ group, ration: { refusalAllowance: 0.05 }, saved, coGroupIds: [] }).refusalAllowance, 0.05);
});
