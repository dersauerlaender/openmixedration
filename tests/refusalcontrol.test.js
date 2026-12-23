// Restfutter-Regelung: Zuschlag beim Start aus den Resten der letzten Mischfütterungen der Gruppe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent, EVENT_TYPES, adjustedAllowance, allowanceSuggestion, residueRecords, feedingBaseDmKg, feedingAllowance, troughNoneEntry, coGroupAllowance, lastFeedingAllowance, largeManualChange, weightedEatenShare } from '../src/core/index.js';

const close = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0195b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const at = (d) => `2026-11-${String(d).padStart(2, '0')}T06:00:00.000Z`;
const settings = { feedings: 3, maxStep: 0.02, suggestAbove: 0.05, suggestAfter: 3 };

/**
 * Mischfütterung der Gruppe g-lakt mit Basis-Soll 1000 kg TM (TS 40 %), genau nach Soll geladen.
 * @param {number} d Tag @param {number} allowance @param {any} [extra] weitere Angaben im payload
 */
function feeding(d, allowance, extra = {}) {
  const dm = 1000 * (1 + allowance) - (extra.leftDmKg ?? 0);
  const p = { groupId: 'g-lakt', groupName: 'Laktierende', refusalAllowance: allowance, animalCount: 60, hours: 24, completedAt: at(d),
    totals: { targetFmKg: dm / 0.4, targetDmKg: dm, actualFmKg: dm / 0.4, actualDmKg: dm }, ...extra.payload };
  return makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: at(d), recordedAt: at(d), payload: p });
}
/** Angabe zu den Resten der vorigen Fütterung (entnommen und verworfen, oder „Keine Reste“) */
const rest = (prev, dmKg) => (dmKg > 0 ? { previousFeedingId: prev.id, fmKg: dmKg / 0.4, dmKg, action: 'discard', weighed: false, dmFraction: 0.4 } : troughNoneEntry({ previousFeedingId: prev.id }));

test('troughNoneEntry: „Keine Reste“ mit Bezug zur vorigen Fütterung, ohne Menge', () => {
  assert.deepEqual(troughNoneEntry({ previousFeedingId: 'f1' }), { previousFeedingId: 'f1', fmKg: 0, dmKg: 0, none: true });
});

test('ohne Fütterung mit Reste-Angabe gilt das Ziel', () => {
  assert.deepEqual(adjustedAllowance([], { groupId: 'g-lakt', target: 0.02, settings }), { allowance: 0.02, target: 0.02, adjusted: false, feedings: 0 });
  // Fütterung ohne Folgefütterung bzw. Folgefütterung ohne Angabe (vor der Reste-Abfrage): zählt nicht
  const f1 = feeding(1, 0.06);
  const f2 = feeding(2, 0.06);
  assert.equal(adjustedAllowance([f1, f2], { groupId: 'g-lakt', target: 0.02, settings }).allowance, 0.02);
});

test('Beispiel aus dem Konzept: Ziel 2 %, tatsächlich 4 % Rest → Zuschlag 0 %', () => {
  const f1 = feeding(1, 0.02);
  const f2 = feeding(2, 0.02, { payload: { trough: rest(f1, 40) } });
  const r = residueRecords([f1, f2], 'g-lakt');
  assert.equal(r.length, 1);
  close(r[0].eatenShare, 0.98); // (1020 − 40) ÷ 1000
  const a = adjustedAllowance([f1, f2], { groupId: 'g-lakt', target: 0.02, settings });
  assert.equal(a.adjusted, true);
  close(a.allowance, 0); // 0,98 × 1,02 − 1 = −0,0004, höchstens 2 Punkte unter dem letzten Zuschlag 2 % → 0 %
});

test('„Keine Reste“ zählt als 0: der Zuschlag steigt, höchstens um den Schritt', () => {
  const f1 = feeding(1, 0.02);
  const f2 = feeding(2, 0.02, { payload: { trough: rest(f1, 0) } });
  close(residueRecords([f1, f2], 'g-lakt')[0].eatenShare, 1.02);
  close(adjustedAllowance([f1, f2], { groupId: 'g-lakt', target: 0.02, settings }).allowance, 0.04); // 1,02 × 1,02 − 1 = 4,04 % → 4 %
  // Ohne Begrenzung nach Formel, auf ganze Punkte gerundet: 4,04 % → 4 %
  close(adjustedAllowance([f1, f2], { groupId: 'g-lakt', target: 0.02, settings: { ...settings, maxStep: 0.2 } }).allowance, 0.04);
});

test('Gewichtetes Mittel: letzte Fütterung zählt am meisten, jede ältere halb so viel', () => {
  close(weightedEatenShare([{ eatenShare: 0.9 }]), 0.9);
  close(weightedEatenShare([{ eatenShare: 1 }, { eatenShare: 1 }, { eatenShare: 1 }]), 1);
  close(weightedEatenShare([{ eatenShare: 1 }, { eatenShare: 1 }, { eatenShare: 0.93 }]), 0.96); // (1 + 2 + 4 × 0,93) ÷ 7
  close(weightedEatenShare([{ eatenShare: 0.93 }, { eatenShare: 1 }, { eatenShare: 1 }]), 0.99);
});

test('Mittel über die letzten N Fütterungen mit Reste-Angabe', () => {
  const f1 = feeding(1, 0.02);
  const f2 = feeding(2, 0.02, { payload: { trough: rest(f1, 120) } }); // gefressen 0,90 – fällt bei N = 3 heraus
  const f3 = feeding(3, 0.02, { payload: { trough: rest(f2, 20) } }); // 1,00
  const f4 = feeding(4, 0.02, { payload: { trough: rest(f3, 40) } }); // 0,98
  const f5 = feeding(5, 0.02, { payload: { trough: rest(f4, 0) } }); // 1,02
  const a = adjustedAllowance([f1, f2, f3, f4, f5], { groupId: 'g-lakt', target: 0.02, settings: { ...settings, maxStep: 0.2 } });
  assert.equal(a.feedings, 3);
  close(a.allowance, 0.03); // (1,00 + 2 × 0,98 + 4 × 1,02) ÷ 7 = 1,0057 → × 1,02 − 1 = 2,58 % → 3 %
  const one = adjustedAllowance([f1, f2, f3, f4, f5], { groupId: 'g-lakt', target: 0.02, settings: { ...settings, feedings: 1, maxStep: 0.2 } });
  close(one.allowance, 0.04); // 1,02 × 1,02 − 1 = 4,04 % → 4 %
});

test('Gerade erfasste, noch nicht gespeicherte Angaben zählen mit', () => {
  const f1 = feeding(1, 0.02);
  const f2 = feeding(2, 0.02, { payload: { trough: rest(f1, 40) } });
  // Beim Start der dritten Beladung: Reste von f2 gerade erfasst (60 kg TM entnommen)
  const pending = [rest(f2, 60)];
  const r = residueRecords([f1, f2], 'g-lakt', pending);
  assert.equal(r.length, 2);
  close(r[1].eatenShare, 0.96);
  const a = adjustedAllowance([f1, f2], { groupId: 'g-lakt', target: 0.02, settings: { ...settings, maxStep: 0.2 }, pending });
  close(a.allowance, -0.01); // (0,98 + 2 × 0,96) ÷ 3 × 1,02 − 1 = −1,4 % → −1 %
  // „Keine Reste“ gerade erfasst
  close(residueRecords([f1, f2], 'g-lakt', [rest(f2, 0)])[1].eatenShare, 1.02);
});

test('Schritt bezieht sich auf den Zuschlag der letzten Fütterung', () => {
  const f1 = feeding(1, 0.02);
  const f2 = feeding(2, 0.02, { payload: { trough: rest(f1, 120) } });
  const f3 = feeding(3, -0.01);
  // gefressen 0,90 → 0,90 × 1,02 − 1 = −8,2 %, höchstens 2 Punkte unter −1 % → −3 %
  close(adjustedAllowance([f1, f2, f3], { groupId: 'g-lakt', target: 0.02, settings }).allowance, -0.03);
});

test('Basis-Soll: ohne Zuschlag, im Trog gelassene Reste und Ausgleich herausgerechnet', () => {
  const f1 = feeding(1, 0.02);
  // 60 kg TM im Trog gelassen: Soll um 60 gekürzt, gefressen = 960 + 60 − Rest
  const f2 = feeding(2, 0.06, { leftDmKg: 60, payload: { trough: { previousFeedingId: f1.id, fmKg: 150, dmKg: 60, action: 'leave', dmFraction: 0.4 } } });
  close(feedingBaseDmKg(f2.payload, 'g-lakt'), 1000);
  assert.equal(feedingAllowance(f2.payload, 'g-lakt'), 0.06);
  // Fehlbeladung ausgeglichen: Mehr von 50 kg TM gehört nicht zum Basis-Soll
  const f3 = feeding(3, 0.02, { payload: { adjustment: { stepId: 's', factor: 1.1, extraFmKg: 125, extraDmKg: 50, unloadMode: 'main' } } });
  f3.payload.totals.targetDmKg += 50; f3.payload.totals.targetFmKg += 125;
  close(feedingBaseDmKg(f3.payload, 'g-lakt'), 1000);
  // Bei f2 zählen die im Trog gelassenen Reste zur Aufnahme: (1000 + 60) ÷ 1000
  const f4 = feeding(4, 0.06, { payload: { trough: rest(f2, 0) } });
  close(residueRecords([f1, f2, f4], 'g-lakt').find((r) => r.feedingId === f2.id).eatenShare, 1.06);
});

test('Mitgefütterte Gruppen rechnen je eigenem Trog', () => {
  // Hauptgruppe 1000 kg TM Basis mit 2 %, Kälber 100 kg TM Basis mit 0 % (je 40 % TS)
  const groups = [{ groupId: 'g-lakt', groupName: 'Laktierende', animalCount: 60, refusalAllowance: 0.02, targetFmKg: 1020 / 0.4 }, { groupId: 'g-kalb', groupName: 'Kälber', animalCount: 10, refusalAllowance: 0, targetFmKg: 100 / 0.4 }];
  const mk = (d, extra) => makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: at(d), recordedAt: at(d), payload: {
    groupId: 'g-lakt', refusalAllowance: 0.02, groups, totals: { targetFmKg: 1120 / 0.4, targetDmKg: 1120, actualFmKg: 1120 / 0.4, actualDmKg: 1120 }, ...extra } });
  const f1 = mk(1, {});
  const f2 = mk(2, { trough: rest(f1, 0), coTroughs: [{ groupId: 'g-kalb', ...rest(f1, 10) }] });
  close(residueRecords([f1, f2], 'g-kalb')[0].eatenShare, 0.9);
  close(residueRecords([f1, f2], 'g-lakt')[0].eatenShare, 1.02);
  close(adjustedAllowance([f1, f2], { groupId: 'g-kalb', target: 0, settings }).allowance, -0.02);
});

test('Vorschlag zur Rationsanpassung: M Fütterungen in Folge mehr als X Punkte in dieselbe Richtung', () => {
  const q = (evs) => allowanceSuggestion(evs, { groupId: 'g-lakt', target: 0.02, settings });
  // 6, 8 und 9 Punkte unter dem Ziel → zuletzt verwendeter Zuschlag −7 % vorgeschlagen
  const r = q([feeding(1, -0.04), feeding(2, -0.06), feeding(3, -0.07)]);
  close(r.allowance, -0.07);
  close(r.deviation, -0.09);
  // Nur 2 Fütterungen, eine nur 5 Punkte daneben, oder wechselnde Richtung: kein Vorschlag
  assert.equal(q([feeding(4, -0.06), feeding(5, -0.07)]), null);
  assert.equal(q([feeding(6, -0.04), feeding(7, -0.03), feeding(8, -0.07)]), null);
  assert.equal(q([feeding(9, 0.09), feeding(10, -0.06), feeding(11, 0.09)]), null);
  close(q([feeding(12, 0.08), feeding(13, 0.09), feeding(14, 0.10)]).allowance, 0.10);
});

test('Änderung von Hand verschiebt das Ziel, die Regelung bleibt an', () => {
  const f1 = feeding(1, 0.02);
  const f2 = feeding(2, 0.02, { payload: { trough: rest(f1, 40) } });
  // angepasst 0 %, von Hand +5 Punkte → 5 %, Ziel 7 %
  const a = adjustedAllowance([f1, f2], { groupId: 'g-lakt', target: 0.02, settings, offset: 0.05 });
  close(a.allowance, 0.05);
  close(a.target, 0.07);
  assert.equal(a.adjusted, true);
  // Ohne Reste-Angabe: Ziel plus Verschiebung
  close(adjustedAllowance([], { groupId: 'g-lakt', target: 0.02, settings, offset: -0.01 }).allowance, 0.01);
});

test('Mitgefütterte Gruppe: eigenes Ziel, ohne Regelung wird der Zuschlag mitgeschleift', () => {
  const groups = [{ groupId: 'g-lakt', animalCount: 60, refusalAllowance: 0.02, targetFmKg: 1020 / 0.4 }, { groupId: 'g-kalb', animalCount: 10, refusalAllowance: 0.05, targetFmKg: 105 / 0.4 }];
  const f1 = makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: at(1), recordedAt: at(1), payload: {
    groupId: 'g-lakt', refusalAllowance: 0.02, groups, totals: { targetFmKg: 1125 / 0.4, targetDmKg: 1125, actualFmKg: 1125 / 0.4, actualDmKg: 1125 } } });
  assert.equal(lastFeedingAllowance([f1], 'g-kalb'), 0.05);
  assert.equal(lastFeedingAllowance([], 'g-kalb'), undefined);
  // Ohne Fütterung: Ziel aus der Ration (Vorgabe 0)
  assert.deepEqual(coGroupAllowance([], { groupId: 'g-kalb', coGroup: {}, settings }), { allowance: 0, target: 0, adjusted: false, feedings: 0 });
  assert.equal(coGroupAllowance([], { groupId: 'g-kalb', coGroup: { refusalAllowance: 0.03 }, settings }).allowance, 0.03);
  // Gestern um 5 % erhöht: steht heute wieder; von Hand geändert gilt das
  assert.equal(coGroupAllowance([f1], { groupId: 'g-kalb', coGroup: { refusalAllowance: 0 }, settings }).allowance, 0.05);
  assert.equal(coGroupAllowance([f1], { groupId: 'g-kalb', coGroup: { refusalAllowance: 0 }, saved: { refusalAllowance: 0.01 }, settings }).allowance, 0.01);
  // Mit Regelung: „Keine Reste“ gerade erfasst → gefressen 1,05 je Basis 100 → 1,05 × 1,00 − 1 = 5 %, Schritt um 5 % ±2 → 5 %
  const r = coGroupAllowance([f1], { groupId: 'g-kalb', coGroup: { refusalAllowance: 0, adjustAllowance: true }, settings, pending: [rest(f1, 0)] });
  assert.equal(r.adjusted, true);
  close(r.allowance, 0.05);
  close(coGroupAllowance([f1], { groupId: 'g-kalb', coGroup: { refusalAllowance: 0, adjustAllowance: true }, saved: { refusalOffset: 0.01 }, settings, pending: [rest(f1, 0)] }).allowance, 0.06);
});

test('Zuschlag-Seite = Beladung: gleiche Eingaben (gerade erfasste Reste + Verschiebung) ergeben denselben Zuschlag', () => {
  const f1 = feeding(1, 0.02);
  const f2 = feeding(2, 0.02, { payload: { trough: rest(f1, 40) } });
  const pending = [rest(f2, 0)];
  const page = (offset) => adjustedAllowance([f1, f2], { groupId: 'g-lakt', target: 0.02, settings, pending, offset });
  const start = (offset) => adjustedAllowance([f1, f2], { groupId: 'g-lakt', target: 0.02, settings, pending, offset });
  assert.deepEqual(page(0), start(0));
  // Jeder Schritt (1 %) auf der Seite verschiebt Zuschlag und Ziel um genau 1 Punkt
  close(page(0.01).allowance - page(0).allowance, 0.01);
  close(page(0.01).target - page(0).target, 0.01);
  assert.deepEqual(page(-0.03), start(-0.03));
  // Untergrenze −50 %
  assert.equal(page(-1).allowance, -0.5);
  assert.equal(page(0).feedings, 2);
});

test('coGroupAllowance meldet die Zahl der Fütterungen hinter der Anpassung', () => {
  const f1 = feeding(1, 0.02);
  assert.equal(coGroupAllowance([f1], { groupId: 'g-lakt', coGroup: { refusalAllowance: 0, adjustAllowance: true }, settings, pending: [rest(f1, 0)] }).feedings, 1);
  assert.equal(coGroupAllowance([f1], { groupId: 'g-lakt', coGroup: { refusalAllowance: 0 }, settings }).feedings, 0);
});

test('Zuschlag auf ganze Punkte gerundet, Änderung von Hand verschiebt um genau einen Punkt', () => {
  const f1 = feeding(1, 0.05);
  // Gerade erfasst: 2 kg TM Rest → gefressen 1,048 → 1,048 × 1,02 − 1 = 6,896 % → 7 %
  const pending = [rest(f1, 2)];
  const a = (offset) => adjustedAllowance([f1], { groupId: 'g-lakt', target: 0.02, settings, pending, offset });
  close(a(0).allowance, 0.07);
  close(a(-0.01).allowance, 0.06);
  close(a(-0.01).target, 0.01);
  close(a(0.02).allowance, 0.09);
  // Mitgefütterte Gruppe mit Regelung ebenso
  close(coGroupAllowance([f1], { groupId: 'g-lakt', coGroup: { refusalAllowance: 0.02, adjustAllowance: true }, settings, pending }).allowance, 0.07);
});

test('Hinweis bei großer Änderung von Hand: mehr als der größte Schritt der Regelung', () => {
  assert.equal(largeManualChange(0, settings), false);
  assert.equal(largeManualChange(0.02, settings), false);
  assert.equal(largeManualChange(-0.02, settings), false);
  assert.equal(largeManualChange(0.03, settings), true);
  assert.equal(largeManualChange(-0.03, settings), true);
  assert.equal(largeManualChange(undefined, settings), false);
});

test('Nachgetragene ältere Fütterung: letzter Zuschlag und Regelung richten sich nach der Fütterungszeit', () => {
  const f20 = feeding(20, 0.06);
  const f21 = feeding(21, 0.05, { payload: { trough: rest(f20, 0) } });
  const late = feeding(18, 0.02);
  const events = [f20, f21, late];
  assert.equal(lastFeedingAllowance(events, 'g-lakt'), 0.05);
  const input = { groupId: 'g-lakt', target: 0.06, settings };
  assert.deepEqual(adjustedAllowance(events, input), adjustedAllowance([late, f20, f21], input));
});
