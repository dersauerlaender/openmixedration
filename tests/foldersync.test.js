// Ordnerabgleich: eigene Datei je Gerät, Dateien der anderen werden zusammengeführt
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, createBackup, planFolderSync, syncFileName, isSyncFileName, masterDataChange } from '../src/core/index.js';

let n = 0;
const id = () => `0194b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const at = (m) => `2026-11-28T10:${String(m).padStart(2, '0')}:00.000Z`;
const md = (deviceId, name, m) => makeEvent({ id: id(), type: EVENT_TYPES.masterDataChanged, deviceId, occurredAt: at(m), recordedAt: at(m), payload: masterDataChange({ entity: 'feedGroup', after: { id: `g-${name}`, name, animalCount: 10 } }) });
const file = (deviceId, events) => ({ name: syncFileName(deviceId), text: JSON.stringify(createBackup({ events, deviceId, createdAt: at(59) })) });

test('Dateiname je Gerät und Erkennung', () => {
  assert.equal(syncFileName('abc'), 'openmixedration-sync-abc.omr.json');
  assert.equal(isSyncFileName('openmixedration-sync-abc.omr.json'), true);
  assert.equal(isSyncFileName('openmixedration-stand-2026.omr.json'), false);
});

test('Leerer Ordner: eigene Datei mit allem schreiben', () => {
  const own = [md('pc', 'A', 1)];
  const p = planFolderSync({ ownDeviceId: 'pc', events: own, files: [], now: at(30) });
  assert.deepEqual(p.toAdd, []);
  assert.equal(p.write?.name, syncFileName('pc'));
  assert.equal(JSON.parse(p.write.content).events.length, 1);
});

test('Dateien der anderen Geräte werden übernommen; eigene Datei enthält danach alles', () => {
  const mine = md('pc', 'A', 1);
  const phone = md('handy', 'B', 2);
  const p = planFolderSync({ ownDeviceId: 'pc', events: [mine], files: [file('handy', [phone]), file('pc', [mine])], now: at(30) });
  assert.deepEqual(p.toAdd.map((e) => e.id), [phone.id]);
  assert.equal(p.files.find((f) => f.deviceId === 'handy').added, 1);
  assert.deepEqual(JSON.parse(p.write.content).events.map((e) => e.id).sort(), [mine.id, phone.id].sort());
  // Zweiter Lauf: nichts Neues, eigene Datei ist aktuell
  const p2 = planFolderSync({ ownDeviceId: 'pc', events: [mine, phone], files: [file('handy', [phone]), file('pc', [mine, phone])], now: at(31) });
  assert.deepEqual(p2.toAdd, []);
  assert.equal(p2.write, null);
});

test('Datei einer neueren App-Version wird mit Meldung übersprungen, der Rest läuft weiter', () => {
  const mine = md('pc', 'A', 1);
  const phone = md('handy', 'B', 2);
  const newer = { name: syncFileName('tablet'), text: JSON.stringify({ format: 'openmixedration-backup', formatVersion: 99, events: [] }) };
  const broken = { name: syncFileName('kaputt'), text: '{' };
  const other = { name: 'notizen.txt', text: 'x' };
  const p = planFolderSync({ ownDeviceId: 'pc', events: [mine], files: [newer, broken, other, file('handy', [phone])], now: at(30) });
  assert.equal(p.toAdd.length, 1);
  assert.match(p.files.find((f) => f.name === newer.name).error, /neueren App-Version/);
  assert.ok(p.files.find((f) => f.name === broken.name).error);
  assert.equal(p.files.some((f) => f.name === 'notizen.txt'), false);
});

test('Gleiche ID mit anderem Inhalt zählt als Konflikt und überschreibt nichts', () => {
  const mine = md('pc', 'A', 1);
  const changed = { ...mine, payload: { ...mine.payload, changes: [{ field: 'name', to: 'X' }] } };
  const p = planFolderSync({ ownDeviceId: 'pc', events: [mine], files: [file('handy', [changed])], now: at(30) });
  assert.equal(p.conflicts, 1);
  assert.deepEqual(p.toAdd, []);
});
