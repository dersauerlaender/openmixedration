// Archivieren, Wiederherstellen und Storno von Stammdaten-Änderungen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, masterDataChange, projectMasterData, rationsUsingFeed, archivedEntities, canVoidEntry } from '../src/core/index.js';

let n = 0;
const id = () => `0194b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const at = (m) => `2026-11-29T08:${String(m).padStart(2, '0')}:00.000Z`;
const ev = (type, payload, m) => makeEvent({ id: id(), type, deviceId: 'd', occurredAt: at(m), recordedAt: at(m), payload });
const md = (entity, before, after, m) => ev(EVENT_TYPES.masterDataChanged, masterDataChange({ entity, before, after }), m);

test('Storno einer Stammdaten-Änderung: der vorherige Stand gilt wieder', () => {
  const g = { id: 'g', name: 'Laktierende', animalCount: 60 };
  const create = md('feedGroup', undefined, g, 1);
  const archive = md('feedGroup', g, { ...g, archived: true }, 2);
  assert.equal(projectMasterData([create, archive]).feedGroup.g.archived, true);
  const v = ev(EVENT_TYPES.entryVoided, { eventId: archive.id }, 3);
  assert.equal(projectMasterData([create, archive, v]).feedGroup.g.archived, undefined);
  // Storno der Anlage: das Objekt ist weg
  assert.equal(projectMasterData([create, ev(EVENT_TYPES.entryVoided, { eventId: create.id }, 4)]).feedGroup.g, undefined);
});

test('Stornierbar: Stammdaten-Änderungen, Aktionen am Rest, Ballenzählung; nicht doppelt, nicht Storno selbst', () => {
  const g = md('feedGroup', undefined, { id: 'g', name: 'L', animalCount: 1 }, 1);
  const v = ev(EVENT_TYPES.entryVoided, { eventId: g.id }, 2);
  const dev = md('device', undefined, { id: 'd', name: 'Handy' }, 1);
  assert.equal(canVoidEntry(g, [g]), true);
  assert.equal(canVoidEntry(g, [g, v]), false);
  assert.equal(canVoidEntry(v, [g, v]), false);
  assert.equal(canVoidEntry(dev, [dev]), false);
  assert.equal(canVoidEntry(ev(EVENT_TYPES.wagonDiscarded, { sourceFeedingId: 'x', fmKg: 1 }, 3), []), true);
  assert.equal(canVoidEntry(ev(EVENT_TYPES.balesCounted, { batchId: 'b', fedCount: 1 }, 3), []), true);
});

test('Futtermittel archivierbar, wenn die Ration nur noch archivierte Gruppen hat', () => {
  const rations = { r: { id: 'r', groupId: 'g', name: 'Beispiel', validFrom: '2026-01-01', items: [{ kind: 'feed', id: 'i', feedId: 'f', amount: { value: 1, basis: 'fm', per: 'animal' } }], sequence: { steps: [] } } };
  assert.equal(rationsUsingFeed(rations, 'f').length, 1);
  assert.equal(rationsUsingFeed(rations, 'f', { g: { id: 'g', name: 'L', archived: true } }).length, 0);
  assert.equal(rationsUsingFeed(rations, 'f', { g: { id: 'g', name: 'L' } }).length, 1);
});

test('Archiv: alles Archivierte, Rationen auch, wenn nur ihre Gruppen archiviert sind', () => {
  const master = {
    feed: { f1: { id: 'f1', name: 'Alt', archived: true }, f2: { id: 'f2', name: 'Neu' } },
    feedGroup: { g: { id: 'g', name: 'Weg', archived: true } },
    ration: { r: { id: 'r', groupId: 'g', name: 'Beispiel', items: [] } },
    storage: { s: { id: 's', name: 'Altes Silo', archived: true } },
    feedCategory: {},
  };
  const a = archivedEntities(master);
  assert.deepEqual(a.map((x) => [x.entity, x.id, x.reason]), [
    ['feed', 'f1', 'archived'], ['feedGroup', 'g', 'archived'], ['ration', 'r', 'groupArchived'], ['storage', 's', 'archived'],
  ]);
});
