// Ballen: je Charge gezählt (verfüttert, verworfen, übrig), Ballengewicht aus gewogenen Beladungen, Ballen direkt
// bei einer Gruppe verbuchen (ohne gewogene Mischration)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEvent, EVENT_TYPES, baleBatchStats, buildBaleFeedingPayload, validateBaleFeeding, computeStock, feedingReport, defaultBaleHours,
} from '../src/core/index.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0194b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const at = (d, h = 8) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const ev = (type, payload, occurredAt) => makeEvent({ id: id(), type, deviceId: 'd', occurredAt, recordedAt: occurredAt, payload });

const feeds = {
  g4: { id: 'g4', name: '4. Schnitt 2024', dmFraction: 0.45 },
  g5: { id: 'g5', name: '5. Schnitt 2024', dmFraction: 0.5 },
};

function stored() {
  return [
    ev(EVENT_TYPES.batchStored, { feedId: 'g4', storageId: 'ballen', fmKg: 20000, count: 40 }, at(1)),
    ev(EVENT_TYPES.batchStored, { feedId: 'g5', storageId: 'ballen', fmKg: 9000, count: 20 }, at(1)),
  ];
}

test('Ballen direkt verbuchen: Menge = Anzahl × geschätztes Ballengewicht, als Fütterung der Gruppe', () => {
  const [b4] = stored();
  const p = buildBaleFeedingPayload({
    groupId: 'g-jung', groupName: 'Jungvieh', animalCount: 25, hours: 72, completedAt: at(10), newId: id,
    lines: [{ batchId: b4.id, feedId: 'g4', name: '4. Schnitt 2024', dmFraction: 0.45, count: 2, kgPerBale: 500 }],
  });
  assert.equal(p.baleFeeding, true);
  assert.equal(p.groupId, 'g-jung');
  close(p.totals.actualFmKg, 1000);
  close(p.totals.actualDmKg, 450);
  assert.equal(p.totals.deviationFm, null);
  assert.deepEqual(p.bales, [{ batchId: b4.id, feedId: 'g4', count: 2, kgPerBale: 500 }]);
  assert.equal(p.batches.g4, b4.id);
});

test('Ballen direkt: Prüfung', () => {
  const ok = { groupId: 'g', animalCount: 10, hours: 24, lines: [{ batchId: 'b', feedId: 'g4', count: 1, kgPerBale: 500 }] };
  assert.deepEqual(validateBaleFeeding(ok), []);
  assert.match(validateBaleFeeding({ ...ok, groupId: '' }).join(), /Gruppe/);
  assert.match(validateBaleFeeding({ ...ok, lines: [] }).join(), /Ballen/);
  assert.match(validateBaleFeeding({ ...ok, lines: [{ ...ok.lines[0], count: 0 }] }).join(), /Ballen/);
  assert.match(validateBaleFeeding({ ...ok, hours: 0 }).join(), /Stunden/);
  assert.match(validateBaleFeeding({ ...ok, lines: [ok.lines[0], { ...ok.lines[0], batchId: 'c' }] }).join(), /zweimal/);
});

test('Ballen je Charge: übrig, verfüttert, verworfen; Gewicht aus Einlagerung, dann aus gewogenen Beladungen', () => {
  const [b4, b5] = stored();
  let s = baleBatchStats([b4, b5]);
  assert.equal(s[b4.id].remainingCount, 40);
  close(s[b4.id].kgPerBale, 500);
  assert.equal(s[b4.id].basis, 'stored');
  // Direkt verbucht: 2 Ballen 4. Schnitt
  const direct = ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groupId: 'g', groupName: 'J', animalCount: 25, hours: 48, completedAt: at(10), newId: id,
    lines: [{ batchId: b4.id, feedId: 'g4', name: '', dmFraction: 0.45, count: 2, kgPerBale: 500 }] }), at(10));
  // Gewogene Mischration: 3 ganze Ballen 4. Schnitt mit zusammen 1650 kg, 1 Ballen verworfen
  const counted = ev(EVENT_TYPES.balesCounted, { feedingId: 'f-x', batchId: b4.id, fedCount: 3, discardedCount: 1, fmKg: 1650 }, at(11));
  // Verwurf mit Anzahl (z. B. beim direkten Verbuchen)
  const disc = ev(EVENT_TYPES.discardRecorded, { batchId: b5.id, feedId: 'g5', fmKg: 450, count: 1, reason: 'verschimmelt' }, at(12));
  s = baleBatchStats([b4, b5, direct, counted, disc]);
  assert.equal(s[b4.id].fedCount, 5);
  assert.equal(s[b4.id].discardedCount, 1);
  assert.equal(s[b4.id].remainingCount, 34);
  close(s[b4.id].kgPerBale, 550);
  assert.equal(s[b4.id].basis, 'weighed');
  assert.equal(s[b5.id].remainingCount, 19);
  // Storno der direkten Fütterung gibt die Ballen zurück
  const v = ev(EVENT_TYPES.feedingVoided, { feedingId: direct.id }, at(13));
  assert.equal(baleBatchStats([b4, b5, direct, counted, disc, v])[b4.id].remainingCount, 36);
  // Storno der Zählung
  const vc = ev(EVENT_TYPES.entryVoided, { eventId: counted.id }, at(13));
  assert.equal(baleBatchStats([b4, b5, direct, counted, vc])[b4.id].basis, 'stored');
});

test('Ballen direkt: Lager bucht von der gewählten Charge ab, Auswertung zählt für die Gruppe', () => {
  const [b4, b5] = stored();
  const p = buildBaleFeedingPayload({ groupId: 'g-jung', groupName: 'Jungvieh', animalCount: 25, hours: 48, completedAt: at(10), newId: id,
    lines: [{ batchId: b5.id, feedId: 'g5', name: '5. Schnitt 2024', dmFraction: 0.5, count: 2, kgPerBale: 450 }] });
  const f = ev(EVENT_TYPES.feedingCompleted, p, at(10));
  const stock = computeStock([b4, b5, f], { feeds, storages: {}, asOf: at(12) });
  close(stock.batches[b5.id].remainingFmKg, 9000 - 900);
  const rep = feedingReport([b4, b5, f], { from: '2026-11-10', to: '2026-11-10' });
  close(rep.byGroup['g-jung'].fmKg, 900);
  close(rep.byGroup['g-jung'].dmPerAnimalDay, 450 / (25 * 2));
  assert.equal(rep.accuracy.meanAbsDeviationFm, null);
});

test('Stunden für direkt verbuchte Ballen: seit der letzten Fütterung der Gruppe, sonst 24', () => {
  const p = buildBaleFeedingPayload({ groupId: 'g-jung', groupName: 'J', animalCount: 25, hours: 24, completedAt: at(10, 8), newId: id,
    lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.45, count: 1, kgPerBale: 500 }] });
  const f = ev(EVENT_TYPES.feedingCompleted, p, at(10, 8));
  assert.equal(defaultBaleHours([f], 'g-jung', at(13, 8)), 72);
  assert.equal(defaultBaleHours([f], 'g-other', at(13, 8)), 24);
  assert.equal(defaultBaleHours([f], 'g-jung', at(10, 9)), 24);
});

test('Direkt verfüttern in kg (ohne Ballen): Menge wie eingegeben, keine Ballen gezählt', () => {
  const p = buildBaleFeedingPayload({ groupId: 'g', groupName: 'J', animalCount: 10, hours: 24, completedAt: at(10), newId: id,
    lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.45, fmKg: 350 }] });
  close(p.totals.actualFmKg, 350);
  assert.deepEqual(p.bales, []);
  assert.equal(p.rationName, 'Direkt verfüttert');
  assert.deepEqual(validateBaleFeeding({ groupId: 'g', animalCount: 10, hours: 24, lines: [{ batchId: 'b', feedId: 'g4', fmKg: 350 }] }), []);
});
