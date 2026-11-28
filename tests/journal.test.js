// Protokoll: alle Einträge mit Art, Filter nach Art, Zeitraum und Gerät
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, masterDataChange, journalEntries, filterJournal } from '../src/core/index.js';

let n = 0;
const id = () => `0193f000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const ev = (type, occurredAt, payload, deviceId = 'handy', eventId = id()) => makeEvent({ id: eventId, type, deviceId, occurredAt, recordedAt: occurredAt, payload });

function sample() {
  const feeding = ev(EVENT_TYPES.feedingCompleted, '2026-11-20T05:00:00.000Z', { rationName: 'Laktierende' });
  const batch = ev(EVENT_TYPES.batchStored, '2026-11-01T10:00:00.000Z', { feedId: 'gras', storageId: 'fs1', fmKg: 1000 }, 'pc');
  return [
    ev(EVENT_TYPES.masterDataChanged, '2026-10-30T08:00:00.000Z', masterDataChange({ entity: 'feed', after: { id: 'gras', name: 'Gras', dmFraction: 0.3 } })),
    batch, feeding,
    ev(EVENT_TYPES.dmMeasured, '2026-11-21T08:00:00.000Z', { feedId: 'gras', method: 'microwave', dmFraction: 0.32, validFrom: '2026-11-21T08:00:00.000Z' }),
    ev(EVENT_TYPES.discardRecorded, '2026-11-22T08:00:00.000Z', { batchId: batch.id, feedId: 'gras', fmKg: 25, reason: 'Schimmel' }, 'pc'),
    ev(EVENT_TYPES.feedingVoided, '2026-11-23T08:00:00.000Z', { feedingId: feeding.id }),
    ev(EVENT_TYPES.entryVoided, '2026-11-24T08:00:00.000Z', { eventId: batch.id }, 'pc'),
  ];
}

test('journalEntries: alle Einträge, neueste zuerst, mit Art; Stornos gehören zur Art des Eintrags', () => {
  const events = sample();
  const entries = journalEntries(events);
  assert.equal(entries.length, 7);
  assert.deepEqual(entries.map((e) => e.category), ['stock', 'feeding', 'stock', 'dm', 'feeding', 'stock', 'masterData']);
  assert.ok(entries[0].event.occurredAt > entries[1].event.occurredAt);
  // Verweis auf das betroffene Ereignis
  assert.equal(entries[0].targetId, events[1].id); // Storno der Einlagerung
  assert.equal(entries.find((e) => e.event.type === 'feeding.voided').targetId, events[2].id);
  assert.equal(entries.find((e) => e.event.type === 'discard.recorded').targetId, events[1].id);
});

test('filterJournal nach Art, Zeitraum (Tage in Europe/Berlin) und Gerät', () => {
  const entries = journalEntries(sample());
  assert.equal(filterJournal(entries, { categories: ['dm'] }).length, 1);
  assert.equal(filterJournal(entries, { categories: ['feeding', 'stock'] }).length, 5);
  assert.equal(filterJournal(entries, { from: '2026-11-21', to: '2026-11-22' }).length, 2);
  assert.equal(filterJournal(entries, { deviceId: 'pc' }).length, 3);
  assert.equal(filterJournal(entries, {}).length, 7);
});
