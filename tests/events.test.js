import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  startLoading,
  addReading,
  completeStep,
  startTimer,
  stopTimer,
  makeEvent,
  validateEvent,
  buildFeedingCompletedPayload,
  feedingHistory,
  EVENT_TYPES,
  createBackup,
  assertUsable,
  parseBackup,
  mergeEvents,
  backupStatus,
  BACKUP_VERSION,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);

const setup = { animalCount: 60, refusalAllowance: 0.06, hours: 24, scaleMode: /** @type {const} */ ('cumulative') };

/** Komplette Beladung des Referenzfalls (einfache Waage) */
function completedSession() {
  const ration = lactatingRation();
  let s = startLoading({ scaleMode: 'cumulative' });
  let t = Date.parse('2026-10-09T06:00:00Z');
  const at = () => new Date((t += 60_000)).toISOString();
  const add = (id, value, kind = 'scale') => { s = addReading(s, ration, { id, value, at: at(), kind }); };
  add('a', 640); s = completeStep(s, ration, 's1', at());
  add('b', 3.55, 'direct'); s = completeStep(s, ration, 's2', at());
  add('c', 2514.55); s = completeStep(s, ration, 's3', at());
  add('d', 3399.55); s = completeStep(s, ration, 's4', at());
  add('e', 3634.55); s = completeStep(s, ration, 's5', at());
  s = completeStep(s, ration, 's6', at());
  s = startTimer(s, ration, 's7', at());
  s = stopTimer(s, ration, 's7', at());
  return { ration, session: s };
}

function feedingEvent(id = '0192d3a0-0000-7000-8000-000000000001', occurredAt = '2026-10-09T06:20:00Z') {
  const { ration, session } = completedSession();
  const payload = buildFeedingCompletedPayload({ ration, feedsById: feeds, setup, session, startedAt: '2026-10-09T06:00:00Z', completedAt: occurredAt });
  return makeEvent({ id, type: EVENT_TYPES.feedingCompleted, deviceId: 'dev-1', occurredAt, recordedAt: occurredAt, payload });
}

test('Fütterung abgeschlossen: Momentaufnahme mit Soll, Ist, Waagenständen und TS-Gehalten', () => {
  const e = feedingEvent();
  assert.equal(e.schemaVersion, 1);
  const p = e.payload;
  assert.equal(p.animalCount, 60);
  assert.equal(p.hours, 24);
  close(p.totals.actualFmKg, 3634.55);
  close(p.totals.targetFmKg, 3419.3 * 1.06);
  assert.equal(p.feeds.gras2.dmFraction, 0.285);
  const gras = p.items.find((i) => i.itemId === 'i-gras');
  close(gras.actualFmKg, 640 + 1871);
  assert.equal(gras.feedId, 'gras2');
  const s3 = p.steps.find((s) => s.stepId === 's3');
  assert.equal(s3.readings.length, 1);
  close(s3.readings[0].fmKg, 1871);
  close(s3.readings[0].dmKg, 1871 * 0.285);
  assert.ok(p.steps.find((s) => s.stepId === 's7').stoppedAt);
  // Die Momentaufnahme ist reine Daten
  assert.deepEqual(JSON.parse(JSON.stringify(p)), p);
});

test('Spätere Änderungen am TS-Gehalt ändern eine gespeicherte Fütterung nicht', () => {
  const e = feedingEvent();
  const before = JSON.stringify(e);
  feeds.gras2.dmFraction = 0.3;
  try {
    assert.equal(JSON.stringify(e), before);
  } finally {
    feeds.gras2.dmFraction = 0.285;
  }
});

test('Eine Beladung mit offenen Schritten kann nicht abgeschlossen werden', () => {
  const ration = lactatingRation();
  const session = addReading(startLoading({ scaleMode: 'cumulative' }), ration, { id: 'x', value: 600, at: '2026-10-09T06:01:00Z' });
  assert.throws(() => buildFeedingCompletedPayload({ ration, feedsById: feeds, setup, session, startedAt: '2026-10-09T06:00:00Z', completedAt: '2026-10-09T06:10:00Z' }), /offene Schritte/);
});

test('Ereignisse werden geprüft', () => {
  assert.throws(() => makeEvent({ id: 'x', type: 'unbekannt', deviceId: 'd', occurredAt: '2026-10-09T06:00:00Z', recordedAt: '2026-10-09T06:00:00Z', payload: {} }));
  assert.match(validateEvent({ id: 'x', type: 'feeding.voided', schemaVersion: 1, deviceId: 'd', occurredAt: '9.10.2026', recordedAt: '2026-10-09T06:00:00Z', payload: {} }) ?? '', /ISO/);
});

test('Historie: neueste zuerst, Storno markiert die Fütterung', () => {
  const a = feedingEvent('id-a', '2026-10-08T06:00:00Z');
  const b = feedingEvent('id-b', '2026-10-09T06:00:00Z');
  const voidB = makeEvent({ id: 'id-v', type: EVENT_TYPES.feedingVoided, deviceId: 'dev-1', occurredAt: '2026-10-09T07:00:00Z', recordedAt: '2026-10-09T07:00:00Z', payload: { feedingId: 'id-b', reason: 'Testeingabe' } });
  const history = feedingHistory([a, b, voidB]);
  assert.deepEqual(history.map((h) => h.event.id), ['id-b', 'id-a']);
  assert.equal(history[0].voided?.payload.reason, 'Testeingabe');
  assert.equal(history[1].voided, undefined);
});

test('Sicherung: schreiben und wieder einlesen ergibt dieselben Ereignisse', () => {
  const events = [feedingEvent('id-a', '2026-10-08T06:00:00Z'), feedingEvent('id-b', '2026-10-09T06:00:00Z')];
  const backup = createBackup({ events, deviceId: 'dev-1', createdAt: '2026-10-09T08:00:00Z' });
  assert.equal(backup.formatVersion, BACKUP_VERSION);
  const read = parseBackup(JSON.stringify(backup));
  assert.deepEqual(read.events, events);
});

test('Sicherung einer neueren App-Version wird mit klarer Meldung abgelehnt', () => {
  const text = JSON.stringify({ format: 'openmixedration-backup', formatVersion: BACKUP_VERSION + 1, events: [] });
  assert.throws(() => parseBackup(text), /neueren App-Version/);
  assert.throws(() => parseBackup('{"hallo":1}'), /keine Sicherung/);
  assert.throws(() => parseBackup('kein json'), /kein JSON/);
  const broken = JSON.stringify({ format: 'openmixedration-backup', formatVersion: 1, events: [{ id: 'x' }] });
  assert.throws(() => parseBackup(broken), /beschädigt/);
});

test('Zusammenführen überschreibt nichts: neue kommen dazu, Duplikate und Konflikte werden gezählt', () => {
  const a = feedingEvent('id-a', '2026-10-08T06:00:00Z');
  const b = feedingEvent('id-b', '2026-10-09T06:00:00Z');
  const c = feedingEvent('id-c', '2026-10-10T06:00:00Z');
  const changedB = { ...b, payload: { ...b.payload, animalCount: 59 } };
  const result = mergeEvents([a, b], [JSON.parse(JSON.stringify(b)), changedB, c]);
  assert.deepEqual(result.added.map((e) => e.id), ['id-c']);
  assert.equal(result.duplicates, 1);
  assert.deepEqual(result.conflicts, ['id-b']);
  assert.equal(result.events.find((e) => e.id === 'id-b')?.payload.animalCount, 60);
  assert.deepEqual(result.events.map((e) => e.id), ['id-a', 'id-b', 'id-c']);
  // Zweimal einlesen ändert nichts mehr
  const again = mergeEvents(result.events, [a, b, c]);
  assert.equal(again.added.length, 0);
  assert.equal(again.duplicates, 3);
});

test('Erinnerung an die Sicherung nach 7 Tagen oder wenn noch nie gesichert', () => {
  assert.deepEqual(backupStatus({ now: '2026-11-28T10:00:00Z', eventCount: 0 }), { days: null, remind: false });
  assert.deepEqual(backupStatus({ now: '2026-11-28T10:00:00Z', eventCount: 3 }), { days: null, remind: true });
  assert.deepEqual(backupStatus({ lastBackupAt: '2026-11-25T10:00:00Z', now: '2026-11-28T10:00:00Z', eventCount: 3 }), { days: 3, remind: false });
  assert.deepEqual(backupStatus({ lastBackupAt: '2026-11-21T09:00:00Z', now: '2026-11-28T10:00:00Z', eventCount: 3 }), { days: 7, remind: true });
});

test('Sicherung: Einträge mit beschädigtem Inhalt werden vor dem Speichern abgelehnt', () => {
  const at = '2026-10-09T06:00:00Z';
  const ev = (/** @type {string} */ id, /** @type {any} */ type, /** @type {any} */ payload) => makeEvent({ id, type, deviceId: 'dev-1', occurredAt: at, recordedAt: at, payload });
  const feed = ev('f', EVENT_TYPES.masterDataChanged, { entity: 'feed', entityId: 'gras', changes: [{ field: 'name', to: 'Gras' }, { field: 'dmFraction', to: 0.3 }] });
  const good = ev('b', EVENT_TYPES.batchStored, { feedId: 'gras', storageId: 's', fmKg: 1000 });
  const check = (/** @type {any[]} */ added) => assertUsable([feed, ...added], added, '2026-10-10T06:00:00Z');
  check([]);
  check([good, feedingEvent('id-a', at)]);
  // Unbekannte Ereignisart aus einer neueren Version stört nicht
  check([{ ...good, id: 'n', type: 'future.thing', payload: { x: 1 } }]);
  for (const bad of [ev('x', EVENT_TYPES.masterDataChanged, {  entity: 'feed', entityId: 'gras' }), ev('x', EVENT_TYPES.batchStored, { feedId: 'gras', storageId: 's' }), ev('x', EVENT_TYPES.batchStored, { feedId: 'gras', storageId: 's', fmKg: 'viel' }),
    ev('x', EVENT_TYPES.feedingCompleted, { steps: 5 }), ev('x', EVENT_TYPES.batchStored, { feedId: 'gras', storageId: 's', fmKg: -500 }),
    // Ohne Prüfung der Menge stünde die gültige Charge danach still auf 0
    ev('x', EVENT_TYPES.discardRecorded, { batchId: 'b', feedId: 'gras' }), ev('x', EVENT_TYPES.inventoryCounted, { batchId: 'b', fmKg: null })]) assert.throws(() => check([good, bad]), /beschädigt.*nichts übernommen/);
});
