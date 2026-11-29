// Startseite: letzte Fütterung je Gruppe mit nächstem Termin
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupFeedingStatus } from '../src/core/index.js';

const feeding = (id, at, payload) => ({ id, type: 'feeding.completed', schemaVersion: 1, deviceId: 'd', occurredAt: at, recordedAt: at, payload });

test('groupFeedingStatus: letzte gültige Fütterung der Gruppe (auch mitgefüttert), nächster Termin aus den Stunden', () => {
  const events = [
    feeding('a', '2026-11-28T06:00:00.000Z', { groupId: 'kuehe', groups: [{ groupId: 'kuehe' }, { groupId: 'jung' }], hours: 24, rationName: 'Winter' }),
    feeding('b', '2026-11-29T06:00:00.000Z', { groupId: 'kuehe', groups: [{ groupId: 'kuehe' }], hours: 12, rationName: 'Winter' }),
    { id: 'v', type: 'feeding.voided', schemaVersion: 1, deviceId: 'd', occurredAt: '2026-11-29T07:00:00.000Z', recordedAt: '2026-11-29T07:00:00.000Z', payload: { feedingId: 'b' } },
  ];
  assert.deepEqual(groupFeedingStatus(events, 'kuehe'), { feedingId: 'a', at: '2026-11-28T06:00:00.000Z', hours: 24, dueAt: '2026-11-29T06:00:00.000Z', rationName: 'Winter' });
  assert.equal(groupFeedingStatus(events, 'jung')?.feedingId, 'a');
  assert.equal(groupFeedingStatus(events, 'andere'), null);
  // Ballen nach Bedarf ohne feste Dauer: kein Termin
  const open = [feeding('c', '2026-11-29T06:00:00.000Z', { groupId: 'bulle', groups: [{ groupId: 'bulle' }], openEnded: true, rationName: 'Ballen' })];
  assert.equal(groupFeedingStatus(open, 'bulle')?.dueAt, null);
});
