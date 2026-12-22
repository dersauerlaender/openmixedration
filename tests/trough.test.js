// Futterreste im Trog: beim Start der nächsten Beladung geschätzt oder gewogen; im Trog lassen kürzt das Soll
// anteilig, entnehmen geht ins Zwischenlager oder wird verworfen; die TM-Aufnahme rechnet die Reste um.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeEvent, EVENT_TYPES, buildManualFeedingPayload, troughQuestion, troughEntry, validateTroughEntry, reduceTargets,
  groupTargets, restLots, restFeeds, feedingIntake, restComposition,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let n = 0;
const id = () => `0195a000-0000-7000-8000-${String(++n).padStart(12, '0')}`;
const at = (d, h) => `2026-11-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const amounts = { s1: 640, s2: 3.55, s3: 1871, s4: 885, s5: 235 };

/** Fütterung der Laktierenden (Referenzration, 3634,55 kg FM), optional mit Futterresten von der vorigen */
function feeding(d, trough) {
  const p = buildManualFeedingPayload({ ration: lactatingRation(), feedsById: feeds, groupName: 'Laktierende', setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24 }, amounts, completedAt: at(d, 6), newId: id });
  p.groupId = 'g-lakt';
  if (trough) p.trough = trough;
  return makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: at(d, 6), recordedAt: at(d, 6), payload: p });
}
const storages = { zw: { id: 'zw', name: 'Futtertisch Ende', kind: 'temporary' } };

test('troughQuestion: nach einer Fütterung der Gruppe fragen, mit TS-Gehalt der Mischung', () => {
  assert.equal(troughQuestion([], 'g-lakt'), null);
  const f1 = feeding(27);
  const q = troughQuestion([f1], 'g-lakt');
  assert.equal(q.previousFeedingId, f1.id);
  close(q.dmFraction, restComposition(f1.payload).dmFraction);
  assert.equal(q.leftLastTime, false);
  assert.equal(troughQuestion([f1], 'andere'), null);
});

test('Warnung: zweimal hintereinander im Trog gelassen', () => {
  const f1 = feeding(27);
  const q1 = troughQuestion([f1], 'g-lakt');
  const f2 = feeding(28, troughEntry(q1, { fmKg: 120, weighed: false, action: 'leave' }));
  assert.equal(troughQuestion([f1, f2], 'g-lakt').leftLastTime, true);
  // Entnommen statt gelassen: keine Warnung beim nächsten Mal
  const f2b = feeding(28, troughEntry(q1, { fmKg: 120, weighed: true, action: 'discard' }));
  assert.equal(troughQuestion([f1, f2b], 'g-lakt').leftLastTime, false);
});

test('troughEntry und Prüfung: Menge, Entscheidung, Zwischenlager', () => {
  const q = troughQuestion([feeding(27)], 'g-lakt');
  const e = troughEntry(q, { fmKg: 100, weighed: false, action: 'leave' });
  close(e.dmKg, 100 * q.dmFraction);
  assert.equal(e.previousFeedingId, q.previousFeedingId);
  assert.deepEqual(validateTroughEntry(e, { storages }), []);
  assert.match(validateTroughEntry({ ...e, fmKg: -5 }, { storages }).join(), /Menge/);
  assert.match(validateTroughEntry({ ...e, action: 'store' }, { storages }).join(), /Zwischenlager/);
  assert.deepEqual(validateTroughEntry({ ...e, action: 'store', storageId: 'zw' }, { storages }), []);
  assert.match(validateTroughEntry({ ...e, action: 'weg' }, { storages }).join(), /Futterresten/);
});

test('reduceTargets: im Trog gelassene Reste kürzen alle Futtermittel anteilig in TM', () => {
  const ration = lactatingRation();
  const g = [{ groupId: 'g-lakt', animalCount: 60, refusalAllowance: 0.06 }];
  const full = groupTargets(ration, feeds, g, 24).total;
  const cut = reduceTargets(full, 200);
  close(cut.totalDmKg, full.totalDmKg - 200);
  const k = (full.totalDmKg - 200) / full.totalDmKg;
  for (const it of cut.items) close(it.fmKg, full.items.find((x) => x.itemId === it.itemId).fmKg * k);
  // Gruppe mit Trog-Rest in groupTargets: nur ihr Anteil wird gekürzt, mitgefütterte Gruppen nicht
  const withCo = [{ ...g[0], troughDmKg: 200 }, { groupId: 'g-kalb', animalCount: 10, refusalAllowance: 0 }];
  const a = groupTargets(ration, feeds, withCo, 24);
  const b = groupTargets(ration, feeds, [g[0], withCo[1]], 24);
  close(a.total.totalDmKg, b.total.totalDmKg - 200);
  close(a.groups[1].targetDmKg, b.groups[1].targetDmKg);
  // Rest bei der mitgefütterten Gruppe: nur deren Anteil wird gekürzt
  const c = groupTargets(ration, feeds, [g[0], { ...withCo[1], troughDmKg: 30 }], 24);
  close(c.groups[1].targetDmKg, b.groups[1].targetDmKg - 30);
  close(c.groups[0].targetDmKg, b.groups[0].targetDmKg);
  // Mehr Rest als Soll: Soll 0, nie negativ
  close(reduceTargets(full, full.totalDmKg * 2).totalDmKg, 0);
});

test('Entnommene Futterreste ins Zwischenlager: Posten „Futterreste Laktierende“, verwendbar in Rationen', () => {
  const f1 = feeding(27);
  const q = troughQuestion([f1], 'g-lakt');
  const f2 = feeding(28, troughEntry(q, { fmKg: 150, weighed: true, action: 'store', storageId: 'zw' }));
  const lots = restLots([f1, f2]);
  assert.equal(lots.length, 1);
  assert.equal(lots[0].kind, 'refusal');
  assert.equal(lots[0].location, 'storage');
  close(lots[0].fmKg, 150);
  const rf = restFeeds([f1, f2], { feedGroup: { 'g-lakt': { id: 'g-lakt', name: 'Laktierende' } }, ration: {} });
  assert.equal(rf['@refusal:g-lakt'].name, 'Futterreste Laktierende');
  close(rf['@refusal:g-lakt'].availableFmKg, 150);
  // Verwerfen erzeugt keinen Posten
  const f2b = feeding(28, troughEntry(q, { fmKg: 150, weighed: true, action: 'discard' }));
  assert.equal(restLots([f1, f2b]).length, 0);
});

test('Teilmischung im Wagen heißt wie ihre Ration', () => {
  const f1 = feeding(27);
  f1.payload.wagonRemainderFmKg = 40;
  const rf = restFeeds([f1], { feedGroup: { 'g-lakt': { id: 'g-lakt', name: 'Laktierende' } }, ration: {} });
  assert.equal(rf['@rest:g-lakt'].name, f1.payload.rationName);
});

test('feedingIntake: Reste von der vorigen Fütterung abziehen, im Trog gelassene der nächsten zurechnen', () => {
  const f1 = feeding(27);
  const q = troughQuestion([f1], 'g-lakt');
  const f2 = feeding(28, troughEntry(q, { fmKg: 100, weighed: false, action: 'leave' }));
  const leftDm = f2.payload.trough.dmKg;
  const r = feedingIntake([f1, f2]);
  const fed = (p) => p.totals.actualDmKg;
  close(r[f1.id].refusedDmKg, leftDm);
  close(r[f1.id].intakeDmKg, fed(f1.payload) - leftDm);
  close(r[f2.id].troughInDmKg, leftDm);
  close(r[f2.id].intakeDmKg, fed(f2.payload) + leftDm);
  assert.equal(r[f2.id].refusedDmKg, 0);
  // Entnommen: nur abgezogen, der nächsten nicht zugerechnet
  const f2b = feeding(28, troughEntry(q, { fmKg: 100, weighed: false, action: 'discard' }));
  close(feedingIntake([f1, f2b])[f2b.id].intakeDmKg, fed(f2b.payload));
});

test('Auswertung: TM-Aufnahme je Gruppe mit Futterresten, verworfene Reste als Verlust', async () => {
  const { feedingReport } = await import('../src/core/index.js');
  const f1 = feeding(27);
  const q = troughQuestion([f1], 'g-lakt');
  const f2 = feeding(28, troughEntry(q, { fmKg: 100, weighed: false, action: 'discard' }));
  const r = feedingReport([f1, f2], { from: '2026-11-27', to: '2026-11-28', feeds });
  const g = r.byGroup['g-lakt'];
  const refusedDm = f2.payload.trough.dmKg;
  close(g.intakeDmPerAnimalDay, (g.dmPerAnimalDay * g.animalDays - refusedDm) / g.animalDays);
  close(r.intake.refusedDmKg, refusedDm);
  close(r.losses.byReason['Futterreste verworfen'], 100);
  // Ohne Futterreste keine eigene Aufnahme (gleich der Vorlage)
  const plain = feedingReport([f1], { from: '2026-11-27', to: '2026-11-28', feeds });
  assert.equal(plain.byGroup['g-lakt'].intakeDmPerAnimalDay, null);
});

// Weitergabe an eine andere Gruppe (z. B. Reste der Laktierenden an den Bullen), letzte Wahl als Vorgabe,
// Reste bei Ballen-Vorlagen
import { baleRestQuestion, buildBaleFeedingPayload } from '../src/core/index.js';

/** Fütterung des Bullen (eigene Vorlage) zur Stunde h am Tag d */
function bullFeeding(d, h = 5, trough) {
  const p = buildBaleFeedingPayload({ groups: [{ groupId: 'g-bulle', groupName: 'Bulle', animalCount: 1 }], completedAt: at(d, h), newId: id,
    lines: [{ batchId: 'b1', feedId: 'heu', name: 'Heu', dmFraction: 0.85, count: 1, kgPerBale: 300 }] });
  if (trough) p.trough = trough;
  return makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: at(d, h), recordedAt: at(d, h), payload: p });
}

test('Futterreste an eine andere Gruppe: Ziel-Gruppe nötig; zählt als gefressen bei der Ziel-Gruppe, nicht als Verlust', async () => {
  const { feedingReport } = await import('../src/core/index.js');
  const groups = { 'g-lakt': { id: 'g-lakt', name: 'Laktierende' }, 'g-bulle': { id: 'g-bulle', name: 'Bulle' } };
  const f1 = feeding(27);
  const q = troughQuestion([f1], 'g-lakt');
  const e = troughEntry(q, { fmKg: 100, weighed: false, action: 'transfer', targetGroupId: 'g-bulle' });
  assert.equal(e.targetGroupId, 'g-bulle');
  assert.deepEqual(validateTroughEntry(e, { storages, groups, groupId: 'g-lakt' }), []);
  assert.match(validateTroughEntry({ ...e, targetGroupId: undefined }, { storages, groups, groupId: 'g-lakt' }).join(), /Gruppe/);
  assert.match(validateTroughEntry({ ...e, targetGroupId: 'g-lakt' }, { storages, groups, groupId: 'g-lakt' }).join(), /andere Gruppe/);
  const bull = bullFeeding(28, 5);
  const f2 = feeding(28, e);
  const r = feedingIntake([f1, bull, f2]);
  close(r[f1.id].refusedDmKg, e.dmKg); // bei den Laktierenden abgezogen
  close(r[bull.id].transferInDmKg, e.dmKg); // der laufenden Vorlage des Bullen zugerechnet
  close(r[bull.id].intakeDmKg, bull.payload.totals.actualDmKg + e.dmKg);
  const rep = feedingReport([f1, bull, f2], { from: '2026-11-27', to: '2026-11-28', feeds });
  assert.equal(rep.losses.byReason['Futterreste verworfen'], undefined);
  close(rep.intake.transferredDmKg, e.dmKg);
});

test('troughQuestion: letzte Entscheidung und Ziel-Gruppe dieser Gruppe als Vorgabe', () => {
  const f1 = feeding(27);
  const q1 = troughQuestion([f1], 'g-lakt');
  assert.equal(q1.lastAction, undefined);
  const f2 = feeding(28, troughEntry(q1, { fmKg: 80, weighed: false, action: 'transfer', targetGroupId: 'g-bulle' }));
  const f3 = feeding(29, null); // keine Reste: ändert die Vorgabe nicht
  const q = troughQuestion([f1, f2, f3], 'g-lakt');
  assert.equal(q.lastAction, 'transfer');
  assert.equal(q.lastTargetGroupId, 'g-bulle');
});

test('baleRestQuestion: letzte Ballen-Vorlage einer der Gruppen, ohne Warnung bei zweimal gelassen', () => {
  assert.equal(baleRestQuestion([feeding(27)], ['g-bulle']), null);
  const b1 = bullFeeding(27);
  const q = baleRestQuestion([feeding(27), b1], ['g-bulle', 'g-rinder']);
  assert.equal(q.previousFeedingId, b1.id);
  close(q.dmFraction, 0.85);
  const b2 = bullFeeding(28, 5, troughEntry(q, { fmKg: 40, weighed: false, action: 'leave' }));
  const q2 = baleRestQuestion([b1, b2], ['g-bulle']);
  assert.equal(q2.leftLastTime, false); // Reste in der Raufe sind bei Ballen normal
  assert.equal(q2.lastAction, 'leave');
  // Bei Ballen: im Trog gelassen zählt zur neuen Vorlage, abgezogen von der vorigen
  const r = feedingIntake([b1, b2]);
  close(r[b1.id].refusedDmKg, 40 * 0.85);
  close(r[b2.id].troughInDmKg, 40 * 0.85);
});

// Futterreste auch bei mitgefütterten Gruppen: eigene Angabe je Gruppe (payload.coTroughs)
import { troughEntries } from '../src/core/index.js';

/** Fütterung der Laktierenden mit 10 mitgefütterten Jungrindern (je nach Tierzahl aufgeteilt) */
function coFeeding(d, { trough, coTroughs } = {}) {
  const e = feeding(d, trough);
  e.payload.groups = [{ groupId: 'g-lakt', groupName: 'Laktierende', animalCount: 60, targetFmKg: 3000 }, { groupId: 'g-jung', groupName: 'Jungrinder', animalCount: 10, targetFmKg: 500 }];
  if (coTroughs) e.payload.coTroughs = coTroughs;
  return e;
}

test('troughQuestion für eine mitgefütterte Gruppe: letzte Fütterung, bei der sie dabei war', () => {
  const f1 = coFeeding(27);
  const q = troughQuestion([f1], 'g-jung');
  assert.equal(q.previousFeedingId, f1.id);
  const f2 = coFeeding(28, { coTroughs: [{ groupId: 'g-jung', ...troughEntry(q, { fmKg: 30, weighed: false, action: 'leave' }) }] });
  const q2 = troughQuestion([f1, f2], 'g-jung');
  assert.equal(q2.leftLastTime, true); // Warnung je Gruppe
  assert.equal(q2.lastAction, 'leave');
  assert.equal(troughQuestion([f1, f2], 'g-lakt').leftLastTime, false);
  assert.deepEqual(troughEntries(f2.payload).map((x) => [x.groupId, x.fmKg]), [['g-jung', 30]]);
});

test('feedingIntake je Gruppe: Reste der Mitgefütterten werden ihrem Anteil abgezogen bzw. zugerechnet', () => {
  const f1 = coFeeding(27);
  const qL = troughQuestion([f1], 'g-lakt');
  const qJ = troughQuestion([f1], 'g-jung');
  const f2 = coFeeding(28, { trough: troughEntry(qL, { fmKg: 100, weighed: false, action: 'discard' }), coTroughs: [{ groupId: 'g-jung', ...troughEntry(qJ, { fmKg: 20, weighed: false, action: 'leave' }) }] });
  const r = feedingIntake([f1, f2]);
  const shares = { lakt: 3000 / 3500, jung: 500 / 3500 };
  const fed = f1.payload.totals.actualDmKg;
  close(r[f1.id].byGroup['g-lakt'].intakeDmKg, fed * shares.lakt - 100 * qL.dmFraction);
  close(r[f1.id].byGroup['g-jung'].intakeDmKg, fed * shares.jung - 20 * qJ.dmFraction);
  close(r[f2.id].byGroup['g-jung'].troughInDmKg, 20 * qJ.dmFraction);
  // Oben: weiterhin die Hauptgruppe
  close(r[f1.id].intakeDmKg, r[f1.id].byGroup['g-lakt'].intakeDmKg);
});

test('Auswertung: Aufnahme auch für mitgefütterte Gruppen mit Resten, verworfene Reste aller Gruppen als Verlust', async () => {
  const { feedingReport } = await import('../src/core/index.js');
  const f1 = coFeeding(27);
  const qJ = troughQuestion([f1], 'g-jung');
  const f2 = coFeeding(28, { trough: null, coTroughs: [{ groupId: 'g-jung', ...troughEntry(qJ, { fmKg: 20, weighed: false, action: 'discard' }) }] });
  const r = feedingReport([f1, f2], { from: '2026-11-27', to: '2026-11-28', feeds });
  assert.notEqual(r.byGroup['g-jung'].intakeDmPerAnimalDay, null);
  close(r.losses.byReason['Futterreste verworfen'], 20);
});

test('Mitgefütterte Reste ins Zwischenlager: Posten „Futterreste Jungrinder“', () => {
  const f1 = coFeeding(27);
  const qJ = troughQuestion([f1], 'g-jung');
  const f2 = coFeeding(28, { coTroughs: [{ groupId: 'g-jung', groupName: 'Jungrinder', ...troughEntry(qJ, { fmKg: 40, weighed: false, action: 'store', storageId: 'zw' }) }] });
  const lots = restLots([f1, f2]);
  const lot = lots.find((l) => l.kind === 'refusal');
  assert.equal(lot?.groupId, 'g-jung');
  assert.equal(lot?.fmKg, 40);
  assert.ok(Object.values(restFeeds([f1, f2], { feedGroup: { 'g-jung': { id: 'g-jung', name: 'Jungrinder' }, 'g-lakt': { id: 'g-lakt', name: 'Laktierende' } }, ration: {} })).some((f) => f.name === 'Futterreste Jungrinder'));
});

import { negligibleRest, REST_PERCENT_STEPS } from '../src/core/index.js';

test('Reste in % des Gefütterten: Grundlage je Gruppe, unter 1 % zählt als keine Reste', () => {
  const f1 = coFeeding(27);
  const fm = f1.payload.totals.actualFmKg;
  close(troughQuestion([f1], 'g-lakt').fedFmKg, fm * 3000 / 3500);
  close(troughQuestion([f1], 'g-jung').fedFmKg, fm * 500 / 3500);
  const q = troughQuestion([feeding(27)], 'g-lakt');
  close(q.fedFmKg, fm);
  assert.equal(negligibleRest(q, fm * 0.009), true);
  assert.equal(negligibleRest(q, fm * 0.01), false);
  assert.equal(negligibleRest({ fedFmKg: 0 }, 5), false);
  assert.deepEqual(REST_PERCENT_STEPS, [0.01, 0.02, 0.03, 0.05]);
  const b = baleRestQuestion([bullFeeding(27)], ['g-bulle']);
  close(b.fedFmKg, 300);
});

// Ballen-Vorlagen mit wechselnden Gruppen: V1 A+B+C, V2 nur A+B, V3 nur C
const dec = (d, h) => `2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
const baleGroups = [['g-a', 'A', 10], ['g-b', 'B', 10], ['g-c', 'C', 20]].map(([groupId, groupName, animalCount]) => ({ groupId, groupName, animalCount }));

function baleMix(d, h, groupIds, feedId, count, kgPerBale, trough) {
  const p = buildBaleFeedingPayload({ groups: baleGroups.filter((g) => groupIds.includes(g.groupId)), completedAt: dec(d, h), newId: id,
    lines: [{ batchId: `b-${feedId}`, feedId, name: feedId, dmFraction: 0.5, count, kgPerBale }] });
  if (trough) p.trough = trough;
  return makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: dec(d, h), recordedAt: dec(d, h), payload: p });
}

function changingGroups() {
  const v1 = baleMix(3, 7, ['g-a', 'g-b', 'g-c'], 'silage', 2, 500);
  const v2 = baleMix(4, 7, ['g-a', 'g-b'], 'silage', 2, 500, troughEntry(baleRestQuestion([v1], ['g-a', 'g-b']), { fmKg: 100, weighed: false, action: 'leave' }));
  const v3 = baleMix(4, 13, ['g-c'], 'heu', 1, 450, troughEntry(baleRestQuestion([v1, v2], ['g-c']), { fmKg: 80, weighed: false, action: 'discard' }));
  assert.equal(v2.payload.trough.previousFeedingId, v1.id);
  assert.equal(v3.payload.trough.previousFeedingId, v1.id);
  return [v1, v2, v3];
}

test('Ballen: Reste zählen nur bei den Gruppen, für die sie angegeben wurden', () => {
  const [v1, v2, v3] = changingGroups();
  const g = feedingIntake([v1, v2, v3])[v1.id].byGroup;
  close(g['g-a'].refusedDmKg, 25);
  close(g['g-b'].refusedDmKg, 25);
  close(g['g-c'].refusedDmKg, 40);
  close(g['g-a'].intakeDmKg, 100);
  close(g['g-b'].intakeDmKg, 100);
  close(g['g-c'].intakeDmKg, 210);
});

test('Ballen: bei gleichen Gruppen Reste wie bisher nach Anteil', () => {
  const all = ['g-a', 'g-b', 'g-c'];
  const v1 = baleMix(3, 7, all, 'silage', 2, 500);
  const v2 = baleMix(4, 7, all, 'silage', 2, 500, troughEntry(baleRestQuestion([v1], all), { fmKg: 180, weighed: false, action: 'discard' }));
  const g = feedingIntake([v1, v2])[v1.id].byGroup;
  close(g['g-a'].refusedDmKg, 22.5);
  close(g['g-b'].refusedDmKg, 22.5);
  close(g['g-c'].refusedDmKg, 45);
});

test('Auswertung: Reste einer offenen Ballen-Vorlage zählen nicht vorab mit', async () => {
  const { feedingReport } = await import('../src/core/index.js');
  const r = feedingReport(changingGroups(), { from: '2026-12-03', to: '2026-12-04', feeds });
  close(r.byGroup['g-a'].intakeDmPerAnimalDay, 10);
  close(r.byGroup['g-b'].intakeDmPerAnimalDay, 10);
  close(r.byGroup['g-c'].intakeDmPerAnimalDay, 8.4);
});

test('Auswertung: im Trog gelassene Reste bei offener Vorlage ändern nur die geschlossene um die Reste', async () => {
  const { feedingReport } = await import('../src/core/index.js');
  const v1 = baleMix(3, 7, ['g-a'], 'silage', 2, 500);
  const v2 = baleMix(4, 7, ['g-a'], 'silage', 2, 500, troughEntry(baleRestQuestion([v1], ['g-a']), { fmKg: 100, weighed: false, action: 'leave' }));
  const r = feedingReport([v1, v2], { from: '2026-12-03', to: '2026-12-04', feeds });
  // 500 kg TM vorgelegt, 50 kg TM Reste, 10 Tiere, 24 h
  close(r.byGroup['g-a'].intakeDmPerAnimalDay, 45);
});

test('baleRestQuestion beim Nachtragen: nur Vorlagen vor dem angegebenen Zeitpunkt', () => {
  const v1 = baleMix(3, 7, ['g-a'], 'silage', 2, 500);
  const v2 = baleMix(4, 7, ['g-a'], 'silage', 2, 500, troughEntry(baleRestQuestion([v1], ['g-a']), { fmKg: 100, weighed: false, action: 'leave' }));
  assert.equal(baleRestQuestion([v1, v2], ['g-a'], dec(3, 19)).previousFeedingId, v1.id);
  assert.equal(baleRestQuestion([v1, v2], ['g-a'], dec(3, 19)).lastAction, undefined);
  assert.equal(baleRestQuestion([v1, v2], ['g-a'], dec(3, 7)), null);
  assert.equal(baleRestQuestion([v1, v2], ['g-a']).previousFeedingId, v2.id);
});

// Trog je Gruppe (Stand 12.12.2026): Reste und „leer seit“ je Gruppe einer gemeinsamen Vorlage
import { troughNoneEntry, validateEmptyAt } from '../src/core/index.js';

function baleMixTroughs(d, h, groupIds, troughs) {
  const e = baleMix(d, h, groupIds, 'silage', 1, 500);
  e.payload.troughs = troughs;
  return e;
}

test('baleRestQuestion: je Gruppe der vorigen Vorlage, die auch in der neuen ist, mit ihrem Anteil', () => {
  const v1 = baleMix(3, 7, ['g-a', 'g-b', 'g-c'], 'silage', 2, 500);
  const q = baleRestQuestion([v1], ['g-a']);
  assert.deepEqual(q.groups.map((g) => g.groupId), ['g-a']);
  close(q.groups[0].fedFmKg, 250);
  const q2 = baleRestQuestion([v1], ['g-b', 'g-c']);
  assert.deepEqual(q2.groups.map((g) => g.groupId), ['g-b', 'g-c']);
  close(q2.groups[1].fedFmKg, 500);
  close(q2.fedFmKg, 1000);
});

test('Ballen je Gruppe: Bulle leer, später B und C mit eigenen Resten', () => {
  const v1 = baleMix(3, 7, ['g-a', 'g-b', 'g-c'], 'silage', 2, 500);
  const qa = baleRestQuestion([v1], ['g-a']);
  const v2 = baleMixTroughs(4, 7, ['g-a'], [troughNoneEntry(qa, { groupId: 'g-a', emptyAt: dec(4, 3) })]);
  const qbc = baleRestQuestion([v1, v2], ['g-b', 'g-c']);
  assert.equal(qbc.previousFeedingId, v1.id);
  const v3 = baleMixTroughs(4, 13, ['g-b', 'g-c'], [
    troughEntry(qbc, { groupId: 'g-b', fmKg: 60, weighed: false, action: 'discard' }),
    troughEntry(qbc, { groupId: 'g-c', fmKg: 20, weighed: false, action: 'leave' }),
  ]);
  const ev = [v1, v2, v3];
  const g = feedingIntake(ev)[v1.id].byGroup;
  close(g['g-a'].refusedDmKg, 0);
  close(g['g-b'].refusedDmKg, 30);
  close(g['g-c'].refusedDmKg, 10);
  // Gelassene Reste gehören nur zur neuen Vorlage von C
  const n = feedingIntake(ev)[v3.id].byGroup;
  close(n['g-b'].troughInDmKg, 0);
  close(n['g-c'].troughInDmKg, 10);
  assert.equal(troughEntries(v2.payload)[0].emptyAt, dec(4, 3));
  // Vorgabe für das nächste Mal aus den Angaben je Gruppe
  assert.equal(baleRestQuestion(ev, ['g-b']).lastAction, 'discard');
});

test('Ballen: ältere Angabe für die ganze Vorlage gilt weiter', () => {
  const [v1, v2] = changingGroups();
  assert.equal(troughEntries(v2.payload)[0].groupId, '*');
});

test('validateEmptyAt: zwischen voriger und neuer Fütterung', () => {
  const c = { previousAt: dec(3, 7), at: dec(4, 7) };
  assert.deepEqual(validateEmptyAt(undefined, c), []);
  assert.deepEqual(validateEmptyAt(dec(4, 3), c), []);
  assert.deepEqual(validateEmptyAt(dec(4, 7), c), []);
  assert.equal(validateEmptyAt(dec(3, 6), c).length, 1);
  assert.equal(validateEmptyAt(dec(4, 8), c).length, 1);
  assert.equal(validateEmptyAt('x', c).length, 1);
});

test('Nachgetragene ältere Fütterung ist nicht die letzte: Reste-Frage bezieht sich auf die zuletzt gefütterte', () => {
  const f20 = feeding(20);
  const f21 = feeding(21);
  const late = feeding(18); // später erfasst (höhere ID), aber früher gefüttert
  assert.equal(troughQuestion([f20, f21, late], 'g-lakt').previousFeedingId, f21.id);
});
