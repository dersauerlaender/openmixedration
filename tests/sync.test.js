// Abgleich mehrerer Geräte: Konflikte bei Stammdaten, Zusammenfassung eines Imports
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duplicateFeedings, makeEvent, EVENT_TYPES, masterDataChange, masterDataConflicts, projectMasterData, readableEvents, summarizeImport } from '../src/core/index.js';

let n = 0;
const id = () => `0193a000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const t = (min) => `2026-11-28T10:${String(min).padStart(2, '0')}:00.000Z`;
const change = (entity, before, after, min, deviceId) =>
  makeEvent({ id: id(), type: EVENT_TYPES.masterDataChanged, deviceId, occurredAt: t(min), recordedAt: t(min), payload: masterDataChange({ entity, before, after }) });

const gras = { id: 'gras', name: 'Gras 2. Schnitt', dmFraction: 0.285 };

test('Gleichzeitige Änderung desselben Felds auf zwei Geräten ist ein Konflikt, die spätere gilt', () => {
  const base = change('feed', undefined, gras, 0, 'handy');
  const onHandy = change('feed', gras, { ...gras, dmFraction: 0.3 }, 5, 'handy');
  const onPc = change('feed', gras, { ...gras, dmFraction: 0.31 }, 7, 'pc'); // kannte die Handy-Änderung nicht
  const events = [base, onHandy, onPc];
  const conflicts = masterDataConflicts(events);
  assert.equal(conflicts.length, 1);
  const c = conflicts[0];
  assert.equal(c.entity, 'feed');
  assert.equal(c.entityId, 'gras');
  assert.equal(c.field, 'dmFraction');
  assert.equal(c.current, 0.31);
  assert.deepEqual(c.changes.map((x) => [x.deviceId, x.to]), [['handy', 0.3], ['pc', 0.31]]);
  assert.equal(projectMasterData(events).feed.gras.dmFraction, 0.31);
});

test('Nacheinander geänderte Felder sind kein Konflikt, auch nicht über Geräte hinweg', () => {
  const base = change('feed', undefined, gras, 0, 'handy');
  const a = change('feed', gras, { ...gras, dmFraction: 0.3 }, 5, 'handy');
  const b = change('feed', { ...gras, dmFraction: 0.3 }, { ...gras, dmFraction: 0.31 }, 7, 'pc'); // hat a gesehen
  assert.deepEqual(masterDataConflicts([base, a, b]), []);
  // Verschiedene Felder gleichzeitig: kein Konflikt
  const c = change('feed', gras, { ...gras, name: 'Gras 2. Schnitt 26' }, 5, 'handy');
  const d = change('feed', gras, { ...gras, dmFraction: 0.29 }, 6, 'pc');
  assert.deepEqual(masterDataConflicts([base, c, d]), []);
  // Gleicher neuer Wert auf beiden Geräten: kein Konflikt
  const e = change('feed', gras, { ...gras, dmFraction: 0.3 }, 5, 'handy');
  const f = change('feed', gras, { ...gras, dmFraction: 0.3 }, 6, 'pc');
  assert.deepEqual(masterDataConflicts([base, e, f]), []);
});

test('Ein bestätigter Konflikt wird nicht mehr gemeldet; eine neue Wahl gilt danach', () => {
  const base = change('feed', undefined, gras, 0, 'handy');
  const onHandy = change('feed', gras, { ...gras, dmFraction: 0.3 }, 5, 'handy');
  const onPc = change('feed', gras, { ...gras, dmFraction: 0.31 }, 7, 'pc');
  const [c] = masterDataConflicts([base, onHandy, onPc]);
  // Auf dem Handy: doch 30 % (neue Änderung) und Konflikt bestätigen
  const choose = change('feed', { ...gras, dmFraction: 0.31 }, { ...gras, dmFraction: 0.3 }, 9, 'handy');
  const resolved = makeEvent({ id: id(), type: EVENT_TYPES.conflictResolved, deviceId: 'handy', occurredAt: t(9), recordedAt: t(9), payload: { eventIds: c.changes.map((x) => x.eventId) } });
  const events = [base, onHandy, onPc, choose, resolved];
  assert.deepEqual(masterDataConflicts(events), []);
  assert.equal(projectMasterData(events).feed.gras.dmFraction, 0.3);
});

test('Drei Geräte: alle gleichzeitigen Änderungen landen in einem Konflikt', () => {
  const base = change('feedGroup', undefined, { id: 'g', name: 'Laktierende', animalCount: 60 }, 0, 'a');
  const x = change('feedGroup', { id: 'g', name: 'Laktierende', animalCount: 60 }, { id: 'g', name: 'Laktierende', animalCount: 61 }, 2, 'a');
  const y = change('feedGroup', { id: 'g', name: 'Laktierende', animalCount: 60 }, { id: 'g', name: 'Laktierende', animalCount: 59 }, 3, 'b');
  const z = change('feedGroup', { id: 'g', name: 'Laktierende', animalCount: 60 }, { id: 'g', name: 'Laktierende', animalCount: 62 }, 4, 'c');
  const conflicts = masterDataConflicts([base, x, y, z]);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0].changes.map((c) => c.to), [61, 59, 62]);
  assert.equal(conflicts[0].current, 62);
});

test('summarizeImport zählt neue Einträge nach Art und Gerät', () => {
  const ev = (type, deviceId, payload = {}) => makeEvent({ id: id(), type, deviceId, occurredAt: t(1), recordedAt: t(1), payload });
  const added = [
    ev(EVENT_TYPES.feedingCompleted, 'pc'), ev(EVENT_TYPES.feedingCompleted, 'pc'), ev(EVENT_TYPES.feedingCompleted, 'handy2'),
    ev(EVENT_TYPES.batchStored, 'pc'), ev(EVENT_TYPES.masterDataChanged, 'pc', masterDataChange({ entity: 'feed', after: gras })),
    ev(EVENT_TYPES.discardRecorded, 'pc'),
  ];
  const s = summarizeImport(added);
  assert.equal(s.total, 6);
  assert.deepEqual(s.byKind, { feeding: 3, stock: 2, masterData: 1, other: 0 });
  assert.deepEqual(s.byDevice, { pc: 5, handy2: 1 });
});

test('Zurück auf den alten Wert und Tage später auf dem anderen Gerät geändert ist kein Konflikt', () => {
  const at = (dm) => ({ ...gras, dmFraction: dm });
  const base = change('feed', undefined, at(0.29), 0, 'handy');
  const rain = change('feed', at(0.29), at(0.28), 5, 'handy');
  const back = change('feed', at(0.28), at(0.29), 10, 'handy');
  const onPc = change('feed', at(0.29), at(0.27), 20, 'pc'); // hat alles davor gesehen
  assert.deepEqual(masterDataConflicts([base, rain, back, onPc]), []);
  // Danach wirklich gleichzeitig: nur die Änderungen dieser Runde stehen im Konflikt
  const late = change('feed', at(0.29), at(0.3), 25, 'handy'); // kannte die Änderung am PC nicht
  const [c, ...more] = masterDataConflicts([base, rain, back, onPc, late]);
  assert.equal(more.length, 0);
  assert.deepEqual(c.changes.map((x) => [x.deviceId, x.to]), [['pc', 0.27], ['handy', 0.3]]);
});

test('Doppelt erfasst: Hinweis bei zwei Fütterungen derselben Gruppe von verschiedenen Geräten innerhalb von 2 Stunden', () => {
  const now = '2026-12-01T12:00:00.000Z';
  const fed = (/** @type {string} */ time, /** @type {string} */ deviceId, /** @type {any} */ extra = {}) =>
    makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId, occurredAt: time, recordedAt: time, payload: { groupId: 'kuehe', items: [], steps: [], ...extra } });
  const a = fed('2026-12-01T06:00:00.000Z', 'handy');
  const b = fed('2026-12-01T08:00:00.000Z', 'pc');
  const [hit, ...more] = duplicateFeedings([b, a], now);
  assert.equal(more.length, 0);
  assert.equal(hit.groupId, 'kuehe');
  assert.deepEqual(hit.feedings.map((f) => [f.id, f.deviceId]), [[a.id, 'handy'], [b.id, 'pc']]);

  const none = (/** @type {any[]} */ events, /** @type {string} */ why, at = now) => assert.deepEqual(duplicateFeedings(events, at), [], why);
  none([a, fed('2026-12-01T08:00:01.000Z', 'pc')], 'mehr als 2 Stunden');
  none([a, fed('2026-12-01T07:00:00.000Z', 'handy')], 'dasselbe Gerät');
  none([a, fed('2026-12-01T07:00:00.000Z', 'pc', { groupId: 'rinder' })], 'andere Gruppe');
  none([a, fed('2026-12-01T07:00:00.000Z', 'pc', { openEnded: true, hours: null })], 'Mischwagen und Futter vorlegen');
  none([a, b], 'älter als 14 Tage', '2026-12-16T12:00:00.000Z');
  none([a, b, makeEvent({ id: id(), type: EVENT_TYPES.feedingVoided, deviceId: 'pc', occurredAt: now, recordedAt: now, payload: { feedingId: b.id } })], 'eine storniert');
  const keep = makeEvent({ id: id(), type: EVENT_TYPES.duplicateConfirmed, deviceId: 'pc', occurredAt: now, recordedAt: now, payload: { feedingIds: [b.id, a.id] } });
  none([a, b, keep], 'beide bestätigt');
  // Eine dritte Fütterung wird trotzdem gemeldet
  assert.equal(duplicateFeedings([a, b, keep, fed('2026-12-01T07:00:00.000Z', 'tablet')], now).length, 2);
});

test('Stornierte Änderung macht keinen Konflikt mehr, eine gültige gleichzeitige weiterhin', () => {
  const at = (/** @type {number} */ dm) => ({ ...gras, dmFraction: dm });
  const base = change('feed', undefined, at(0.29), 0, 'handy');
  const wrong = change('feed', at(0.29), at(0.28), 5, 'handy');
  const undo = makeEvent({ ...wrong, id: 'storno', type: EVENT_TYPES.entryVoided, payload: { eventId: wrong.id } });
  const onPc = change('feed', at(0.29), at(0.27), 20, 'pc');
  assert.equal(masterDataConflicts([base, wrong, onPc]).length, 1);
  assert.deepEqual(masterDataConflicts([base, wrong, undo, onPc]), []);
});

test('Beschädigter Eintrag wird übergangen, alle anderen bleiben; ohne eindeutige Ursache bleibt alles', () => {
  const good = change('feed', undefined, gras, 0, 'handy');
  const bad = { ...change('feed', undefined, gras, 1, 'pc'), id: 'kaputt', payload: { entity: 'feed', entityId: gras.id } };
  const probe = (/** @type {any[]} */ list) => { projectMasterData(list); };
  assert.throws(() => probe([good, bad]));
  assert.deepEqual(readableEvents([good, bad], probe), { events: [good], skipped: [bad] });
  const fine = [good];
  assert.equal(readableEvents(fine, probe).events, fine);
  assert.deepEqual(readableEvents([good, bad], () => { throw new Error('immer'); }), { events: [good, bad], skipped: [] });
});

test('Eintrag mit unbrauchbarer Menge wird übergangen, auch wenn die Rechnung daran nicht scheitert', () => {
  const at = '2026-12-05T06:00:00.000Z';
  const ev = (/** @type {string} */ id, /** @type {any} */ type, /** @type {any} */ payload) => ({ id, type, schemaVersion: 1, deviceId: 'pc', occurredAt: at, recordedAt: at, payload });
  const reading = (/** @type {any} */ fmKg) => ({ groupId: 'g', items: [], steps: [{ stepId: 's', kind: 'load', readings: [{ id: 'r', feedId: 'gras', fmKg }] }] });
  const fine = [ev('b', 'batch.stored', { feedId: 'gras', storageId: 's', fmKg: 1000 }), ev('i', 'inventory.counted', { batchId: 'b', fmKg: 0 }), ev('d', 'discard.recorded', { batchId: 'b', feedId: 'gras', fmKg: 5 }),
    ev('m', 'batch.moved', { batchId: 'b', toStorageId: 't', fmKg: 10, dmKg: null }), ev('f', 'feeding.completed', reading(100)), ev('k', 'feeding.completed', reading(-20)), ev('l', 'feeding.completed', reading(undefined)), ev('n', 'future.thing', { fmKg: 'x' })];
  const none = () => {};
  assert.equal(readableEvents(fine, none).events, fine);
  const bad = ['batch.stored', 'inventory.counted', 'discard.recorded', 'batch.moved'].flatMap((type) => [undefined, null, 'viel', '500', NaN, -500].map((fmKg, i) => ev(`${type}${i}`, type, { batchId: 'b', feedId: 'gras', storageId: 's', fmKg })));
  bad.push(ev('dm', 'inventory.counted', { batchId: 'b', fmKg: 5, dmKg: 'viel' }), ev('r', 'feeding.completed', reading('viel')));
  const r = readableEvents([...bad, ...fine], none);
  assert.deepEqual(r.events, fine);
  assert.deepEqual(r.skipped, bad);
});
