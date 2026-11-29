// Ballen-Rationen: Ration der Art „Ballen frei“ mit erlaubten Futtermitteln/Kategorien, Chargen-Ausschluss je
// Ration, Übernahme von Gruppen „Ballen nach Bedarf“
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, projectMasterData, activeRation, isBaleRation, rationAllowsBatch, validateRation, computeStock, BALE_RATION_PREFIX, openBatches, fifoBatch, buildBaleFeedingPayload } from '../src/core/index.js';

let n = 0;
const id = () => `0190d000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, at, payload, eventId = id()) => makeEvent({ id: eventId, type, deviceId: 'd', occurredAt: at, recordedAt: at, payload });
const md = (entity, entityId, obj, at = '2026-11-29T10:00:00.000Z') => ev(EVENT_TYPES.masterDataChanged, at, { entity, entityId, changes: Object.entries(obj).map(([field, to]) => ({ field, to })) });

const feeds = { gs1: { id: 'gs1', name: 'Ballen 1. Schnitt', categoryId: 'ballen', dmFraction: 0.4 }, heu: { id: 'heu', name: 'Heu', categoryId: 'heu', dmFraction: 0.85 }, stroh: { id: 'stroh', name: 'Stroh', dmFraction: 0.88 } };
const categories = { ballen: { id: 'ballen', name: 'Ballensilage' }, heu: { id: 'heu', name: 'Heu', parentId: 'ballen' } };
const master = { feed: feeds, feedCategory: categories };

test('Übernahme: Gruppe „Ballen nach Bedarf“ bekommt eine Ballen-Ration ab dem ersten Ballentag mit den verfütterten Futtermitteln', () => {
  const events = [
    md('feedGroup', 'bulle', { name: 'Bulle', animalCount: 1 }, '2026-11-01T10:00:00.000Z'),
    md('feedGroup', 'bulle', { feedingMode: 'onDemand' }, '2026-11-29T10:16:00.000Z'),
    ev(EVENT_TYPES.feedingCompleted, '2026-11-28T10:36:00.000Z', { baleFeeding: true, openEnded: true, groupId: 'bulle', groups: [{ groupId: 'bulle' }, { groupId: 'rinder' }], bales: [{ batchId: 'b1', feedId: 'gs1', count: 1 }, { batchId: 'b2', feedId: 'heu', count: 1 }] }),
    md('feedGroup', 'rinder', { name: 'Rinder', animalCount: 20, feedingMode: 'onDemand' }, '2026-11-29T10:18:00.000Z'),
    md('feedGroup', 'kuehe', { name: 'Kühe', animalCount: 60 }),
  ];
  const m = projectMasterData(events);
  const r = activeRation(m.ration, 'bulle', '2026-11-29');
  assert.equal(r?.id, `${BALE_RATION_PREFIX}bulle`);
  assert.equal(isBaleRation(r), true);
  assert.equal(r?.virtual, true);
  assert.equal(r?.validFrom, '2026-11-28');
  assert.equal(r?.name, 'Ballen Bulle');
  assert.deepEqual(r?.baleFeeds, [{ feedId: 'gs1' }, { feedId: 'heu' }]);
  // Mitgefüttert bei der Vorlage zählt auch
  assert.deepEqual(activeRation(m.ration, 'rinder', '2026-11-29')?.baleFeeds, [{ feedId: 'gs1' }, { feedId: 'heu' }]);
  assert.equal(activeRation(m.ration, 'kuehe', '2026-11-29'), undefined);
  // Mit einer gespeicherten Ballen-Ration entfällt die übernommene
  const own = md('ration', 'r-bulle', { name: 'Bulle Heu', groupId: 'bulle', mode: 'bales', validFrom: '2026-11-29', baleFeeds: [{ categoryId: 'heu' }], items: [], sequence: { free: false, timing: false, steps: [] }, refusalAllowance: 0 });
  const m2 = projectMasterData([...events, own]);
  assert.equal(m2.ration[`${BALE_RATION_PREFIX}bulle`], undefined);
  assert.equal(activeRation(m2.ration, 'bulle', '2026-11-29')?.id, 'r-bulle');
});

test('rationAllowsBatch: Futtermittel oder Kategorie (mit Unterkategorien), leer = alle Ballen, Ausschluss geht vor', () => {
  const batch = (bid, feedId) => ({ id: bid, feedId });
  const r = { mode: 'bales', baleFeeds: [{ categoryId: 'ballen' }], excludedBatchIds: ['b2'] };
  assert.equal(rationAllowsBatch(r, batch('b1', 'gs1'), master), true);
  assert.equal(rationAllowsBatch(r, batch('b3', 'heu'), master), true); // Unterkategorie
  assert.equal(rationAllowsBatch(r, batch('b2', 'gs1'), master), false);
  assert.equal(rationAllowsBatch(r, batch('b4', 'stroh'), master), false);
  assert.equal(rationAllowsBatch({ mode: 'bales', baleFeeds: [] }, batch('b4', 'stroh'), master), true);
  assert.equal(rationAllowsBatch({ mode: 'bales', baleFeeds: [{ feedId: 'stroh' }] }, batch('b4', 'stroh'), master), true);
  // Mischration: nur der Ausschluss zählt
  assert.equal(rationAllowsBatch({ excludedBatchIds: ['b2'] }, batch('b2', 'gs1'), master), false);
  assert.equal(rationAllowsBatch({}, batch('b2', 'gs1'), master), true);
});

test('validateRation: Ballen-Ration braucht keine Positionen und Beladereihenfolge, aber gültige Futtermittel/Kategorien', () => {
  const groups = { bulle: { id: 'bulle', name: 'Bulle' } };
  const base = { id: 'r', groupId: 'bulle', name: 'Bulle Heu', mode: 'bales', validFrom: '2026-11-29', refusalAllowance: 0, items: [], sequence: { free: false, timing: false, steps: [] } };
  assert.deepEqual(validateRation(/** @type {any} */ ({ ...base, baleFeeds: [{ categoryId: 'heu' }, { feedId: 'stroh' }] }), feeds, groups, categories), []);
  assert.deepEqual(validateRation(/** @type {any} */ ({ ...base, baleFeeds: [] }), feeds, groups, categories), []);
  assert.equal(validateRation(/** @type {any} */ ({ ...base, baleFeeds: [{ feedId: 'x' }] }), feeds, groups, categories).length, 1);
  assert.equal(validateRation(/** @type {any} */ ({ ...base, baleFeeds: [{}] }), feeds, groups, categories).length, 1);
});

test('Chargen-Ausschluss: eine Fütterung mit excludedBatchIds bucht nicht von der ausgeschlossenen Charge ab', () => {
  const stored = (bid, at, fmKg) => ev(EVENT_TYPES.batchStored, at, { feedId: 'gs1', storageId: 's1', fmKg }, bid);
  const feeding = (at, excludedBatchIds) => ev(EVENT_TYPES.feedingCompleted, at, {
    items: [{ itemId: 'i', feedId: 'gs1' }], steps: [{ stepId: 's', kind: 'load', itemId: 'i', readings: [{ id: id(), fmKg: 500 }] }], totals: {}, ...(excludedBatchIds ? { excludedBatchIds } : {}),
  });
  const events = [stored('alt', '2026-11-01T08:00:00.000Z', 10000), stored('neu', '2026-11-02T08:00:00.000Z', 10000), feeding('2026-11-03T08:00:00.000Z', ['alt']), feeding('2026-11-04T08:00:00.000Z')];
  const s = computeStock(events, { feeds, storages: { s1: { id: 's1', name: 'Silo' } }, asOf: '2026-11-05T00:00:00.000Z' });
  assert.equal(s.batches.alt.remainingFmKg, 9500); // nur die zweite Fütterung nach FIFO
  assert.equal(s.batches.neu.remainingFmKg, 9500);
});

test('openBatches/fifoBatch: ausgeschlossene Chargen werden nicht angeboten', () => {
  const st = (bid, at) => ev(EVENT_TYPES.batchStored, at, { feedId: 'gs1', storageId: 's1', fmKg: 1000 }, bid);
  const s = computeStock([st('a', '2026-11-01T08:00:00.000Z'), st('b', '2026-11-02T08:00:00.000Z')], { feeds, storages: { s1: { id: 's1', name: 'Silo' } }, asOf: '2026-11-05T00:00:00.000Z' });
  assert.deepEqual(openBatches(s, 'gs1').map((b) => b.id), ['a', 'b']);
  assert.deepEqual(openBatches(s, 'gs1', ['a']).map((b) => b.id), ['b']);
  assert.equal(fifoBatch(s, 'gs1', ['a'])?.id, 'b');
});

test('buildBaleFeedingPayload: Name und ID der Ballen-Ration', () => {
  const p = buildBaleFeedingPayload({ groups: [{ groupId: 'bulle', groupName: 'Bulle', animalCount: 1 }], completedAt: '2026-11-29T10:00:00.000Z', newId: id, rationId: 'r1', rationName: 'Bulle Heu',
    lines: [{ batchId: 'b', feedId: 'heu', name: 'Heu', dmFraction: 0.85, count: 1, kgPerBale: 300 }] });
  assert.equal(p.rationName, 'Bulle Heu');
  assert.equal(p.rationId, 'r1');
  assert.equal(buildBaleFeedingPayload({ groups: [{ groupId: 'bulle', groupName: 'Bulle', animalCount: 1 }], completedAt: '2026-11-29T10:00:00.000Z', newId: id,
    lines: [{ batchId: 'b', feedId: 'heu', name: 'Heu', dmFraction: 0.85, count: 1, kgPerBale: 300 }] }).rationName, 'Ballen');
});

import { groupsNotAllowing } from '../src/core/index.js';

test('groupsNotAllowing: gewählte Gruppen, deren Ration die Charge nicht zulässt (ohne Ballen-Ration: alle erlaubt)', () => {
  const rations = {
    bulle: { mode: 'bales', baleFeeds: [{ feedId: 'heu' }] },
    rinder: { mode: 'bales', baleFeeds: [{ categoryId: 'ballen' }], excludedBatchIds: ['b2'] },
    kuehe: { items: [] },
  };
  assert.deepEqual(groupsNotAllowing(rations, { id: 'b1', feedId: 'gs1' }, master), ['bulle']);
  assert.deepEqual(groupsNotAllowing(rations, { id: 'b2', feedId: 'gs1' }, master), ['bulle', 'rinder']);
  assert.deepEqual(groupsNotAllowing(rations, { id: 'b3', feedId: 'heu' }, master), []);
});
