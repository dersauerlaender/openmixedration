// Ballen: je Charge gezählt (verfüttert, verworfen, übrig), Ballengewicht aus gewogenen Beladungen, Ballen direkt
// bei einer Gruppe verbuchen (ohne gewogene Mischration)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEvent, EVENT_TYPES, baleBatchStats, buildBaleFeedingPayload, validateBaleFeeding, computeStock, feedingReport, defaultBaleHours, freeFeedOptions, storageFeedId, baleBatchesOfFeeding, onDemandClusters, stepBaleCount,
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

// ---------- Ballen nach Bedarf: mehrere Gruppen, halbe Ballen, Verwurf je Charge, Dauer bis zur nächsten Vorlage ----------

test('Vorlage nach Bedarf: Ballen auf Gruppen nach Tierzahl, Verwurf je Charge abgezogen, Dauer offen', () => {
  const p = buildBaleFeedingPayload({
    groups: [{ groupId: 'bulle', groupName: 'Bulle', animalCount: 1 }, { groupId: 'tro', groupName: 'Trockensteher', animalCount: 9 }],
    completedAt: at(28, 9), newId: id,
    lines: [
      { batchId: 'b5', feedId: 'g5', name: '5. Schnitt', dmFraction: 0.4, count: 1, kgPerBale: 1000, discardFmKg: 100 },
      { batchId: 'b4', feedId: 'g4', name: '4. Schnitt', dmFraction: 0.55, count: 1.5, kgPerBale: 750, discardFmKg: 0 },
    ],
  });
  assert.equal(p.openEnded, true);
  assert.equal(p.hours, null);
  close(p.totals.actualFmKg, 900 + 1125);
  close(p.totals.actualDmKg, 900 * 0.4 + 1125 * 0.55);
  assert.deepEqual(p.bales.map((b) => [b.batchId, b.count]), [['b5', 1], ['b4', 1.5]]);
  assert.deepEqual(p.discards, [{ batchId: 'b5', feedId: 'g5', fmKg: 100 }]);
  assert.deepEqual(p.groups.map((g) => [g.groupId, g.animalCount]), [['bulle', 1], ['tro', 9]]);
  close(p.groups[1].targetFmKg / p.totals.actualFmKg, 0.9);
});

test('Vorlage nach Bedarf: Prüfung (halbe Ballen ja, Viertel nein, Verwurf höchstens die Menge)', () => {
  const ok = { groups: [{ groupId: 'g', animalCount: 5 }], lines: [{ batchId: 'b', feedId: 'f', count: 0.5, kgPerBale: 800, discardFmKg: 50 }] };
  assert.deepEqual(validateBaleFeeding(ok), []);
  assert.match(validateBaleFeeding({ ...ok, groups: [] }).join(), /Gruppe/);
  assert.match(validateBaleFeeding({ ...ok, lines: [{ ...ok.lines[0], count: 0.25 }] }).join(), /halbe/);
  assert.match(validateBaleFeeding({ ...ok, lines: [{ ...ok.lines[0], discardFmKg: 500 }] }).join(), /Verwurf/);
});

test('Dauer ergibt sich aus der nächsten Vorlage je Gruppe; die letzte bleibt offen', async () => {
  const { onDemandHours } = await import('../src/core/index.js');
  const mk = (h, groups) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groups, completedAt: at(28, h), newId: id,
    lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.5, count: 1, kgPerBale: 700 }] }), at(28, h));
  const a = mk(8, [{ groupId: 'tro', animalCount: 9 }, { groupId: 'alt', animalCount: 12 }]);
  const b = mk(20, [{ groupId: 'tro', animalCount: 9 }]);
  const h = onDemandHours([a, b]);
  assert.equal(h.get(a.id).get('tro'), 12);
  assert.equal(h.get(a.id).get('alt'), null);
  assert.equal(h.get(b.id).get('tro'), null);
});

test('Auswertung: offene Vorlage zählt in der Menge, aber nicht in TM je Tier und Tag', async () => {
  const [b4] = stored();
  const mk = (d, h) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groups: [{ groupId: 'jv', groupName: 'Jungvieh', animalCount: 10 }], completedAt: at(d, h), newId: id,
    lines: [{ batchId: b4.id, feedId: 'g4', name: '', dmFraction: 0.5, count: 1, kgPerBale: 800 }] }), at(d, h));
  const f1 = mk(10, 8);
  const f2 = mk(12, 8); // 48 Stunden später
  const rep = feedingReport([b4, f1, f2], { from: '2026-11-10', to: '2026-11-12' });
  close(rep.byGroup.jv.fmKg, 1600);
  // nur f1 ist abgeschlossen: 400 kg TM für 10 Tiere über 2 Tage
  close(rep.byGroup.jv.dmPerAnimalDay, 400 / 20);
});

test('Ballengewicht je Charge von Hand: gilt, bis gewogene Ballen da sind', () => {
  const [b4] = stored();
  const set = ev(EVENT_TYPES.batchBaleWeightSet, { batchId: b4.id, kgPerBale: 750 }, at(2));
  let s = baleBatchStats([b4, set]);
  close(s[b4.id].kgPerBale, 750);
  assert.equal(s[b4.id].basis, 'set');
  const counted = ev(EVENT_TYPES.balesCounted, { feedingId: 'f', batchId: b4.id, fedCount: 2, fmKg: 1700 }, at(3));
  s = baleBatchStats([b4, set, counted]);
  close(s[b4.id].kgPerBale, 850);
  // halbe Ballen zählen halb
  const half = ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groups: [{ groupId: 'g', animalCount: 1 }], completedAt: at(4), newId: id,
    lines: [{ batchId: b4.id, feedId: 'g4', name: '', dmFraction: 0.45, count: 0.5, kgPerBale: 850 }] }), at(4));
  assert.equal(baleBatchStats([b4, set, counted, half])[b4.id].remainingCount, 37.5);
});

test('Einlagern: aus zwei von Anzahl, Menge und Gewicht je Ballen ergibt sich der dritte Wert', async () => {
  const { completeBaleFields } = await import('../src/core/index.js');
  assert.deepEqual(completeBaleFields({ count: 40, kgPerBale: 520 }, ['count', 'kgPerBale']), { field: 'fmKg', value: 20800 });
  assert.deepEqual(completeBaleFields({ count: 40, fmKg: 20000 }, ['fmKg', 'count']), { field: 'kgPerBale', value: 500 });
  // Anzahl wird auf ganze Ballen gerundet
  assert.deepEqual(completeBaleFields({ fmKg: 20000, kgPerBale: 510 }, ['fmKg', 'kgPerBale']), { field: 'count', value: 39 });
  // Alle drei ausgefüllt: das am längsten nicht geänderte Feld wird neu berechnet
  assert.deepEqual(completeBaleFields({ count: 40, fmKg: 20000, kgPerBale: 550 }, ['count', 'fmKg', 'kgPerBale', 'count']), { field: 'fmKg', value: 22000 });
  // Stückzahl steht: Menge geändert → Gewicht je Ballen neu, nicht die Stückzahl
  assert.deepEqual(completeBaleFields({ count: 40, fmKg: 19500, kgPerBale: 520 }, ['count', 'kgPerBale', 'fmKg']), { field: 'kgPerBale', value: 487.5 });
  assert.equal(completeBaleFields({ count: 40 }, ['count']), null);
  assert.equal(completeBaleFields({ count: 40, fmKg: 0 }, ['count', 'fmKg']), null);
});

test('Beim Einlagern gewogene Ballen: Gewicht gilt als gewogen', () => {
  const b = ev(EVENT_TYPES.batchStored, { feedId: 'g4', storageId: 'ballen', fmKg: 20000, count: 40, balesWeighed: true }, at(1));
  const s = baleBatchStats([b])[b.id];
  assert.equal(s.basis, 'weighed');
  close(s.kgPerBale, 500);
  assert.equal(baleBatchStats(stored())[stored()[0].id]?.basis ?? 'stored', 'stored');
});

test('Reichweite für Ballen ohne Ration: aus dem Verbrauch, in Tagen und Ballen', async () => {
  const { feedRanges, balesByFeed } = await import('../src/core/index.js');
  const [b4, b5] = stored();
  const list = [b4, b5];
  // alle zwei Tage 2 Ballen 4. Schnitt (je 500 kg) an das Jungvieh
  for (const d of [2, 4, 6, 8]) {
    list.push(ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({
      groupId: 'g-jung', groupName: 'Jungvieh', animalCount: 25, hours: 48, completedAt: at(d), newId: id,
      lines: [{ batchId: b4.id, feedId: 'g4', name: '4. Schnitt 2024', dmFraction: 0.45, count: 2, kgPerBale: 500 }],
    }), at(d)));
  }
  const asOf = at(8, 12);
  const stock = computeStock(list, { feeds, storages: { ballen: { id: 'ballen', name: 'Ballen' } }, asOf });
  const stats = baleBatchStats(list);
  assert.deepEqual(balesByFeed(stats).g4, { remainingCount: 32, kgPerBale: 500 });
  const master = { feed: feeds, feedGroup: {}, ration: {}, storage: {}, feedCategory: {}, device: {} };
  const r = feedRanges({ stock, master, today: '2026-11-08', asOf, bales: stats });
  const g4 = r.find((x) => x.feedId === 'g4');
  assert.ok(g4);
  assert.equal(g4.basis, 'actual');
  assert.equal(g4.bales?.remainingCount, 32);
  close(g4.bales?.perDay ?? 0, g4.perDayFmKg / 500);
  // ohne Verbrauch: kein Eintrag
  assert.equal(r.find((x) => x.feedId === 'g5'), undefined);
});

test('Inventur in Stück: gezählte Ballen ersetzen die berechnete Anzahl, spätere Fütterungen zählen weiter', () => {
  const [b4] = stored();
  const fed = (d, count) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({
    groupId: 'g-jung', groupName: 'Jungvieh', animalCount: 25, hours: 72, completedAt: at(d), newId: id,
    lines: [{ batchId: b4.id, feedId: 'g4', name: '4. Schnitt 2024', dmFraction: 0.45, count, kgPerBale: 500 }],
  }), at(d));
  const events = [b4, fed(3, 4), fed(5, 2)];
  close(baleBatchStats(events)[b4.id].remainingCount, 34);
  // Am 6. gezählt: 31 statt 34 Ballen (3 fehlen), danach noch 2 gefüttert
  const inv = ev(EVENT_TYPES.inventoryCounted, { batchId: b4.id, fmKg: 31 * 500, count: 31 }, at(6));
  const s = baleBatchStats([...events, inv, fed(8, 2)])[b4.id];
  assert.equal(s.remainingCount, 29);
  assert.equal(s.inventoryCountDiff, -3);
  // Reihenfolge der Ereignisse in der Liste spielt keine Rolle, nur der Zeitpunkt
  assert.equal(baleBatchStats([fed(8, 2), inv, ...events])[b4.id].remainingCount, 29);
  // Zweite Inventur bezieht sich auf den Stand nach der ersten
  const inv2 = ev(EVENT_TYPES.inventoryCounted, { batchId: b4.id, fmKg: 29 * 500, count: 29 }, at(9));
  const s2 = baleBatchStats([...events, inv, fed(8, 2), inv2])[b4.id];
  assert.equal(s2.remainingCount, 29);
  assert.equal(s2.inventoryCountDiff, -3);
  // Bestand in kg folgt der Inventur wie gewohnt
  const st = computeStock([...events, inv], { feeds, storages: { ballen: { id: 'ballen', name: 'Ballen' } }, asOf: at(7) });
  close(st.batches[b4.id].remainingFmKg, 15500);
});

// Schätzung: wie lange hält die laufende Vorlage (ab der zweiten Vorlage derselben Gruppen)
test('Haltedauer: Verbrauch der letzten abgeschlossenen Vorlage rechnet die laufende hoch', async () => {
  const { baleHoldEstimate } = await import('../src/core/index.js');
  const mk = (d, h, kgPerBale, groups = [{ groupId: 'jv', groupName: 'Jungvieh', animalCount: 10 }], extra = {}) => {
    const p = buildBaleFeedingPayload({ groups, completedAt: at(d, h), newId: id,
      lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.5, count: 1, kgPerBale }] });
    return ev(EVENT_TYPES.feedingCompleted, { ...p, ...extra }, at(d, h));
  };
  const f1 = mk(10, 8, 800);
  const f2 = mk(12, 8, 800); // f1 hielt 48 Stunden: 400 kg TM, 10 Tiere
  const f3 = mk(14, 8, 600); // 300 kg TM
  // erste Vorlage: keine Grundlage
  assert.equal(baleHoldEstimate([f1], f1.id, at(10, 9)), null);
  // zweite Vorlage, läuft noch: 400 kg TM in 48 h gefressen, die neue hat auch 400 kg TM
  const e = baleHoldEstimate([f1, f2], f2.id, at(12, 20));
  assert.equal(e.basedOnFeedingId, f1.id);
  close(e.dmPerAnimalHour, 400 / 10 / 48);
  close(e.dmPerAnimalDay, 400 / 10 / 2);
  close(e.availableDmKg, 400);
  close(e.hours, 48);
  assert.equal(e.emptyAt, at(14, 8));
  close(e.remainingHours, 36);
  assert.equal(e.overdue, false);
  // andere Menge: 300 kg TM halten 36 Stunden, Grundlage ist die letzte abgeschlossene (f2: 48 h, 400 kg TM)
  const e3 = baleHoldEstimate([f1, f2, f3], f3.id, at(14, 9));
  assert.equal(e3.basedOnFeedingId, f2.id);
  close(e3.hours, 36);
  assert.equal(e3.emptyAt, at(15, 20));
  // eine abgeschlossene Vorlage hat keine Schätzung mehr
  assert.equal(baleHoldEstimate([f1, f2, f3], f2.id, at(14, 9)), null);
  // überfällig: die Zeit ist vorbei
  const late = baleHoldEstimate([f1, f2], f2.id, at(14, 12));
  assert.equal(late.overdue, true);
  close(late.remainingHours, -4);
});

test('Haltedauer: nur gleiche Gruppen zählen, Tierzahl wird umgerechnet, Reste im Trog zählen mit', async () => {
  const { baleHoldEstimate } = await import('../src/core/index.js');
  const jv = (n) => [{ groupId: 'jv', groupName: 'Jungvieh', animalCount: n }];
  const mk = (d, h, groups, extra = {}) => {
    const p = buildBaleFeedingPayload({ groups, completedAt: at(d, h), newId: id,
      lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.5, count: 1, kgPerBale: 800 }] });
    return ev(EVENT_TYPES.feedingCompleted, { ...p, ...extra }, at(d, h));
  };
  // andere Gruppe zuvor: keine Grundlage
  const other = mk(10, 8, [{ groupId: 'tro', animalCount: 10 }]);
  const a = mk(11, 8, jv(10));
  assert.equal(baleHoldEstimate([other, a], a.id, at(11, 9)), null);
  // weniger Tiere: je Tier gerechnet, 5 Tiere statt 10 halten doppelt so lange
  const first = mk(10, 8, jv(10));
  const fewer = mk(12, 8, jv(5));
  close(baleHoldEstimate([first, fewer], fewer.id, at(12, 9)).hours, 96);
  // Reste im Trog: 100 kg TM blieben liegen und zählen zur neuen Vorlage, nicht zur alten
  const rest = mk(12, 8, jv(10), { trough: { action: 'leave', fmKg: 200, dmKg: 100, previousFeedingId: first.id } });
  const e = baleHoldEstimate([first, rest], rest.id, at(12, 9));
  close(e.availableDmKg, 500);
  close(e.dmPerAnimalHour, 300 / 10 / 48);
  close(e.hours, 80);
});

test('Haltedauer: zu kurze Vorlage ist keine Grundlage, die davor gilt', async () => {
  const { baleHoldEstimate } = await import('../src/core/index.js');
  const mk = (d, h, m = 0) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groups: [{ groupId: 'jv', animalCount: 10 }], completedAt: `2026-11-${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`, newId: id,
    lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.5, count: 1, kgPerBale: 800 }] }), `2026-11-${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`);
  const a = mk(10, 8);
  const b = mk(12, 8); // a: 48 h
  const c = mk(12, 8, 20); // b: 20 Minuten, keine Grundlage
  const e = baleHoldEstimate([a, b, c], c.id, at(12, 9));
  assert.equal(e.basedOnFeedingId, a.id);
});

test('Haltedauer: Mittel der letzten drei Vorlagen über Tier-Stunden, ältere zählen nicht', async () => {
  const { baleHoldEstimate } = await import('../src/core/index.js');
  const mk = (d, kgPerBale) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groups: [{ groupId: 'jv', animalCount: 10 }], completedAt: at(d, 8), newId: id,
    lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.5, count: 1, kgPerBale }] }), at(d, 8));
  // je 24 Stunden Abstand: gefressen 1000, 400, 200, 600 kg TM (FM 2000, 800, 400, 1200), dann die laufende
  const list = [mk(1, 2000), mk(2, 800), mk(3, 400), mk(4, 1200), mk(5, 800)];
  // letzte drei abgeschlossene (Tag 2 bis 4 gefüttert): (400 + 200 + 600) / (3 × 10 Tiere × 24 h); die erste (1000 kg) zählt nicht
  const e = baleHoldEstimate(list, list[4].id, at(5, 9));
  assert.equal(e.basisCount, 3);
  close(e.dmPerAnimalHour, 1200 / (3 * 10 * 24));
  assert.equal(e.basedOnFeedingId, list[3].id);
  // 400 kg TM der laufenden: 400 / (1200 / 720 × 10) = 24 Stunden
  close(e.hours, 24);
});

test('Haltedauer live beim Planen: laufende Vorlage zählt mit den jetzt gefundenen Resten, ohne Angabe nicht', async () => {
  const { baleHoldPlan } = await import('../src/core/index.js');
  const mk = (d, h) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groups: [{ groupId: 'jv', animalCount: 10 }], completedAt: at(d, h), newId: id,
    lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.5, count: 1, kgPerBale: 800 }] }), at(d, h));
  const a = mk(10, 8); // läuft noch, 400 kg TM
  const plan = { groups: [{ groupId: 'jv', animalCount: 10 }], fedDmKg: 400, at: at(12, 8) };
  // ohne weitere abgeschlossene Vorlage und ohne Angabe zu den Resten: keine Schätzung
  assert.equal(baleHoldPlan([a], plan, at(12, 8)), null);
  // keine Reste: 400 kg TM in 48 h von 10 Tieren, die neue hat wieder 400 kg TM: 48 Stunden
  const e = baleHoldPlan([a], { ...plan, trough: null }, at(12, 8));
  close(e.hours, 48);
  assert.equal(e.emptyAt, at(14, 8));
  assert.equal(e.basedOnFeedingId, a.id);
  // 100 kg TM Reste entnommen: gefressen 300 kg, die neue Vorlage hat 400 kg TM: 64 Stunden
  close(baleHoldPlan([a], { ...plan, trough: { dmKg: 100, action: 'discard' } }, at(12, 8)).hours, 64);
  // 100 kg TM bleiben im Trog: sie zählen zur neuen Vorlage, 500 kg TM bei 300/48 h: 80 Stunden
  close(baleHoldPlan([a], { ...plan, trough: { dmKg: 100, action: 'leave' } }, at(12, 8)).hours, 80);
  // Angaben je Gruppe: nur die gelassenen Reste zählen zur neuen Vorlage
  close(baleHoldPlan([a], { ...plan, trough: { dmKg: 100, leaveDmKg: 40 } }, at(12, 8)).hours, (80 - 64) * 0.4 + 64);
  // andere Gruppen: keine Grundlage
  assert.equal(baleHoldPlan([a], { ...plan, groups: [{ groupId: 'x', animalCount: 10 }], trough: null }, at(12, 8)), null);
  // früher geplant als die Vorlage: nur Vorlagen davor zählen
  assert.equal(baleHoldPlan([a], { ...plan, at: at(10, 8), trough: null }, at(12, 8)), null);
  // mehr Reste als vorgelegt gibt keine Schätzung
  assert.equal(baleHoldPlan([a], { ...plan, trough: { dmKg: 400, action: 'discard' } }, at(12, 8)), null);
});

test('Haltedauer live: die Reste gelten nur für die Vorlage, nach der gefragt wurde', async () => {
  const { baleHoldPlan } = await import('../src/core/index.js');
  const mk = (d, h, groups) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groups, completedAt: at(d, h), newId: id,
    lines: [{ batchId: 'b', feedId: 'g4', name: '', dmFraction: 0.5, count: 1, kgPerBale: 800 }] }), at(d, h));
  // a: Jungvieh und Rinder, noch offen für Rinder; b: später nur Jungvieh, die Restfrage bezieht sich auf b
  const both = [{ groupId: 'jv', animalCount: 10 }, { groupId: 'r', animalCount: 10 }];
  const a = mk(10, 8, both);
  const b = mk(11, 8, [{ groupId: 'r', animalCount: 10 }]);
  // geplant für beide Gruppen, Reste von b angegeben: a ist nicht die gefragte Vorlage, ihre Reste gelten nicht für a.
  // Je Gruppe (Stand 12.12.2026): Jungvieh hat dann keine Grundlage; Rinder haben a (bis b abgeschlossen, 24 h)
  const p = baleHoldPlan([a, b], { groups: both, fedDmKg: 400, at: at(12, 8), trough: null, previousFeedingId: b.id }, at(12, 8));
  assert.deepEqual(p.groups.map((g) => g.groupId), ['r']);
  // gilt die Frage a, zählt a mit
  assert.ok(baleHoldPlan([a], { groups: both, fedDmKg: 400, at: at(12, 8), trough: null, previousFeedingId: a.id }, at(12, 8)));
});

test('Weiteres Futter: Chargen ohne gezählte Ballen; zusammen als Lager, nacheinander nur die vorderste', () => {
  const master = { feed: feeds, storage: {
    ballen: { id: 'ballen', name: 'Ballenlager', kind: 'bales' }, silo: { id: 'silo', name: 'Silo', kind: 'bunker' },
    mix: { id: 'mix', name: 'Mischsilo', withdrawal: 'together' }, seq: { id: 'seq', name: 'Reihe', withdrawal: 'sequential' },
    lifo: { id: 'lifo', name: 'Oben', withdrawal: 'sequential', order: 'lifo' },
  } };
  const put = (feedId, storageId, fmKg, d, extra = {}) => ev(EVENT_TYPES.batchStored, { feedId, storageId, fmKg, ...extra }, at(d));
  const counted = put('g4', 'ballen', 5000, 1, { count: 10 });
  const sep1 = put('g4', 'silo', 1000, 1, { dmFraction: 0.4 });
  const sep2 = put('g5', 'silo', 2000, 2);
  const empty = put('g5', 'silo', 100, 3);
  const m1 = put('g4', 'mix', 3000, 1);
  const m2 = put('g5', 'mix', 1000, 2);
  const s1 = put('g4', 'seq', 700, 1);
  const s2 = put('g5', 'seq', 700, 2);
  const l1 = put('g4', 'lifo', 800, 1);
  const l2 = put('g5', 'lifo', 800, 2);
  const events = [counted, sep1, sep2, empty, m1, m2, s1, s2, l1, l2, ev(EVENT_TYPES.inventoryCounted, { batchId: empty.id, fmKg: 0 }, at(4))];
  const stock = computeStock(events, { feeds, storages: master.storage, asOf: at(5) });
  const options = freeFeedOptions(stock, master, baleBatchStats(events));
  assert.deepEqual(options.map((o) => o.key).sort(), [sep1.id, sep2.id, s1.id, l2.id, storageFeedId('mix')].sort());
  const one = options.find((o) => o.key === sep1.id);
  assert.equal(one.batchId, sep1.id);
  assert.equal(one.storageName, 'Silo');
  close(one.dmFraction, 0.4);
  const mix = options.find((o) => o.kind === 'storage');
  assert.equal(mix.batchId, undefined);
  close(mix.remainingFmKg, 4000);
  assert.deepEqual(mix.components.map((c) => c.feedId), ['g4', 'g5']);
  assert.deepEqual(options.map((o) => o.name), [...options.map((o) => o.name)].sort((a, b) => a.localeCompare(b, 'de')));
});

test('Vorlage mit Ballen und kg: gültig, Mischlager mit Anteilen, Chargen nur wo gewählt', () => {
  const groups = [{ groupId: 'g', groupName: 'J', animalCount: 10 }];
  const components = [{ feedId: 'g4', name: 'G4', share: 1, dmFraction: 0.45 }];
  const lines = [
    { batchId: 'b', feedId: 'g4', name: 'G4', dmFraction: 0.45, count: 1, kgPerBale: 500 },
    { feedId: '@storage:mix', name: 'Mischsilo', dmFraction: 0.4, fmKg: 200, components },
  ];
  assert.deepEqual(validateBaleFeeding({ groups, lines }), []);
  assert.match(validateBaleFeeding({ groups, lines: [{ ...lines[1], fmKg: 0 }] }).join(), /Menge/);
  const p = buildBaleFeedingPayload({ groups, lines, completedAt: at(10), newId: id });
  assert.equal(p.openEnded, true);
  assert.deepEqual(p.feeds['@storage:mix'].components, components);
  assert.deepEqual(p.batches, { g4: 'b' });
  close(p.totals.actualFmKg, 700);
});

test('Verbrauch ohne Futteraufnahme: wählbar in „Weiteres Futter“, aber keine Ballenzahl-Frage nach der Beladung', () => {
  const straw = { ...feeds, stroh: { id: 'stroh', name: 'Stroh', dmFraction: 0.86, consumption: { input: 'bales' } } };
  const master = { feed: straw, storage: { silo: { id: 'silo', name: 'Halle', kind: 'bunker' }, ballen: { id: 'ballen', name: 'Ballenlager', kind: 'bales' } } };
  const events = [
    ev(EVENT_TYPES.batchStored, { feedId: 'stroh', storageId: 'silo', fmKg: 3000 }, at(1)),
    ev(EVENT_TYPES.batchStored, { feedId: 'g4', storageId: 'silo', fmKg: 3000 }, at(1)),
    ev(EVENT_TYPES.batchStored, { feedId: 'stroh', storageId: 'ballen', fmKg: 3000, count: 10 }, at(1)),
  ];
  const stock = computeStock(events, { feeds: straw, storages: master.storage, asOf: at(2) });
  assert.deepEqual(freeFeedOptions(stock, master, baleBatchStats(events)).map((o) => o.feedId).sort(), ['g4', 'stroh']);
  const payload = { items: [{ itemId: 'i', feedId: 'stroh' }], steps: [{ kind: 'load', itemId: 'i', readings: [{ fmKg: 300 }] }] };
  assert.equal(baleBatchesOfFeeding(payload, baleBatchStats(events), stock, straw).length, 0);
  assert.equal(baleBatchesOfFeeding(payload, baleBatchStats(events), stock).length, 1);
});

test('Gruppen nach Bedarf: zusammen nach der letzten Vorlage, dringendste zuerst', () => {
  const feed = (/** @type {string[]} */ ids, /** @type {string} */ when, kg = 500) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({
    groups: ids.map((g) => ({ groupId: g, groupName: g, animalCount: 10 })), completedAt: when, newId: id,
    lines: [{ batchId: 'b', feedId: 'g5', name: '5. Schnitt 2024', dmFraction: 0.5, count: 1, kgPerBale: kg }],
  }), when);
  // Noch nie gefüttert: eine gemeinsame Zeile
  assert.deepEqual(onDemandClusters([], ['bulle', 'rind'], at(9)), [{ groupIds: ['bulle', 'rind'], feedingId: null, fedAt: null, estimate: null }]);

  // Ohne frühere Vorlage keine Schätzung: die älteste zuerst, nie gefütterte davor
  const first = [feed(['bulle'], at(2)), feed(['rind', 'alt'], at(1)), feed(['trocken'], at(3))];
  assert.deepEqual(onDemandClusters(first, ['alt', 'bulle', 'neu', 'rind', 'trocken'], at(3, 12)).map((c) => c.groupIds), [['neu'], ['alt', 'rind'], ['bulle'], ['trocken']]);

  // Mit Schätzung zählt, was zuerst leer ist, nicht was am längsten her ist: Der Bulle frisst schneller
  const known = [feed(['bulle'], at(1)), feed(['trocken'], at(1)), feed(['trocken'], at(5)), feed(['bulle'], at(2)), feed(['bulle'], at(6))];
  const c = onDemandClusters(known, ['trocken', 'bulle'], at(6, 12));
  assert.deepEqual(c.map((x) => x.groupIds), [['bulle'], ['trocken']]);
  assert.ok(c.every((x) => x.estimate) && c[0].estimate.emptyAt < c[1].estimate.emptyAt);
  assert.ok(c[0].fedAt > c[1].fedAt);

  // Eine Gruppe bekommt einzeln neu: die übrigen der alten Vorlage bleiben zusammen
  const split = [feed(['bulle', 'rind', 'alt'], at(1)), feed(['bulle'], at(2))];
  assert.deepEqual(onDemandClusters(split, ['alt', 'bulle', 'rind'], at(3)).map((x) => x.groupIds), [['alt', 'rind'], ['bulle']]);
  // Übergebene Gruppen ohne Vorlage nach Bedarf (z. B. bisher Mischwagen) bekommen keine Schätzung
  assert.equal(onDemandClusters(split, ['alt'], at(3)).length, 1);
});

test('Anzahl beim Vorlegen: erster Tipp ein ganzer Ballen, danach halbe Schritte', () => {
  assert.equal(stepBaleCount(0, 1), 1);
  assert.equal(stepBaleCount(1, 1), 1.5);
  assert.equal(stepBaleCount(1, -1), 0.5);
  assert.equal(stepBaleCount(0.5, -1), 0);
  assert.equal(stepBaleCount(0, -1), 0);
  assert.equal(stepBaleCount(0.5, 1), 1);
  // Nur noch ein halber übrig
  assert.equal(stepBaleCount(0, 1, 0.5), 0.5);
  assert.equal(stepBaleCount(0, 1, 7), 1);
});

test('Geschätztes Ballengewicht nachträglich gesetzt: die eingelagerte Menge folgt dem neuen Gewicht', () => {
  const batch = (extra = {}) => ev(EVENT_TYPES.batchStored, { feedId: 'g4', storageId: 'ballen', fmKg: 6750, count: 9, ...extra }, at(1));
  const feed = (b, d, count, kgPerBale) => ev(EVENT_TYPES.feedingCompleted, buildBaleFeedingPayload({ groups: [{ groupId: 'g', animalCount: 10 }], completedAt: at(d), newId: id,
    lines: [{ batchId: b.id, feedId: 'g4', name: '', dmFraction: 0.45, count, kgPerBale }] }), at(d));
  const weight = (b, d, kgPerBale) => ev(EVENT_TYPES.batchBaleWeightSet, { batchId: b.id, kgPerBale }, at(d));
  const stock = (list) => computeStock(list, { feeds, storages: { ballen: { id: 'ballen', name: 'Ballen', kind: 'bales' } }, asOf: at(20) });

  // Gewicht mit der ersten Vorlage gesetzt: 9 × 600 eingelagert, 7 verfüttert, 2 × 600 übrig
  const b = batch({ balesWeighed: false });
  const list = [b, weight(b, 2, 600), ...[2, 3, 4, 5, 6, 7, 8].map((d) => feed(b, d, 1, 600))];
  close(stock(list).batches[b.id].storedFmKg, 5400);
  close(stock(list).batches[b.id].remainingFmKg, 1200);

  // Erst spät gesetzt: Schon Verfüttertes behält sein Gewicht, die übrigen Ballen zählen mit dem neuen
  const late = batch();
  const s = stock([late, feed(late, 2, 8, 750), weight(late, 3, 600)]);
  close(s.batches[late.id].remainingFmKg, 600);
  assert.equal(s.warnings.length, 0);

  // Beim Einlagern gewogen: die Menge bleibt
  const weighed = batch({ balesWeighed: true });
  close(stock([weighed, weight(weighed, 2, 600)]).batches[weighed.id].storedFmKg, 6750);

  // Eine Inventur nach dem Setzen bleibt, wie sie gezählt wurde
  const counted = batch();
  const inv = ev(EVENT_TYPES.inventoryCounted, { batchId: counted.id, fmKg: 3000, count: 4 }, at(4));
  close(stock([counted, inv, weight(counted, 5, 600)]).batches[counted.id].remainingFmKg, 3000);
});
