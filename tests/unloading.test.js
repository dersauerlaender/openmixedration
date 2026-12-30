// Mitfüttern mehrerer Gruppen mit derselben Ration und Entladen je Gruppe
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  groupTargets, startUnloading, addUnloadReading, undoLastUnload, evaluateUnloading, unloadedShare, feedingGroupShares,
  activeRation, rationGroupIds, wrongWayUnloadReading, makeEvent, EVENT_TYPES, feedingReport, buildManualFeedingPayload, validateRation,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
const at = (s) => `2026-11-28T06:30:${String(s).padStart(2, '0')}.000Z`;
let n = 0;
const id = () => `0194b000-0000-7000-8000-${String(++n).padStart(12, '0')}`;

const groups = [
  { groupId: 'g-lakt', animalCount: 60, refusalAllowance: 0.06 },
  { groupId: 'g-kalb', animalCount: 2, refusalAllowance: 0 },
  { groupId: 'g-jung', animalCount: 3, refusalAllowance: 0.1 },
];

test('Eine Ration für mehrere Gruppen: aktiv für jede ihrer Gruppen', () => {
  const r = { ...lactatingRation(), groupIds: ['g-lakt', 'g-kalb', 'g-jung'] };
  assert.deepEqual(rationGroupIds(r), ['g-lakt', 'g-kalb', 'g-jung']);
  assert.deepEqual(rationGroupIds(lactatingRation()), ['g-lakt']);
  for (const g of ['g-lakt', 'g-kalb', 'g-jung']) assert.equal(activeRation({ r }, g, '2026-11-28')?.id, 'r-lakt');
  const gs = { 'g-lakt': { id: 'g-lakt', name: 'L' }, 'g-kalb': { id: 'g-kalb', name: 'K' } };
  assert.match(validateRation({ ...r, groupIds: ['g-lakt', 'weg'] }, feeds, gs).join(), /Gruppe/);
  assert.deepEqual(validateRation({ ...r, groupIds: ['g-lakt', 'g-kalb'] }, feeds, gs), []);
});

test('groupTargets: Soll je Gruppe mit eigener Tierzahl und eigenem Restfutter, Summe = Beladung', () => {
  const t = groupTargets(lactatingRation(), feeds, groups, 24);
  const perAnimalFm = 3419.3 / 60;
  close(t.groups[0].targetFmKg, perAnimalFm * 60 * 1.06);
  close(t.groups[1].targetFmKg, perAnimalFm * 2);
  close(t.groups[2].targetFmKg, perAnimalFm * 3 * 1.1);
  close(t.total.totalFmKg, t.groups.reduce((s, g) => s + g.targetFmKg, 0));
  // je Futtermittel aufsummiert
  close(t.total.items.find((i) => i.itemId === 'i-gras').fmKg, (2358 / 60) * (60 * 1.06 + 2 + 3 * 1.1));
});

/** Beladung fertig mit 3700 kg auf der Waage (einfache Waage), Soll je Gruppe aus groupTargets */
function unloadSession() {
  const t = groupTargets(lactatingRation(), feeds, groups, 24);
  return startUnloading({ scaleMode: 'cumulative', startReading: 3700, loadedFmKg: 3700, groups: t.groups.map((g) => ({ groupId: g.groupId, targetFmKg: g.targetFmKg })) });
}

test('Entladen: Waagenstand in die falsche Richtung wird vor dem Eintragen erkannt', () => {
  let s = unloadSession();
  assert.equal(wrongWayUnloadReading(s, { groupId: 'g-kalb', value: 3800 }), 3700);
  assert.equal(wrongWayUnloadReading(s, { groupId: 'g-kalb', value: 3585 }), undefined);
  s = addUnloadReading(s, { id: id(), groupId: 'g-kalb', value: 3585, at: at(1) });
  assert.equal(wrongWayUnloadReading(s, { groupId: 'g-lakt', value: 3600 }), 3585);
  // Additionswaage je Gruppe: Anzeige muss steigen
  let p = { ...unloadSession(), scaleMode: /** @type {const} */ ('perStep'), startReading: 0 };
  p = addUnloadReading(p, { id: id(), groupId: 'g-lakt', value: 900, at: at(2) });
  assert.equal(wrongWayUnloadReading(p, { groupId: 'g-lakt', value: 800 }), 900);
  assert.equal(wrongWayUnloadReading(p, { groupId: 'g-kalb', value: 50 }), undefined);
});

test('Entladen: Soll je Gruppe als Anteil an der tatsächlich geladenen Menge, „Entladen bis“ vom Waagenstand', () => {
  let s = unloadSession();
  const e0 = evaluateUnloading(s);
  const share = (gi) => e0.groups[gi].targetFmKg / 3700;
  close(e0.groups.reduce((x, g) => x + g.targetFmKg, 0), 3700);
  close(e0.groups[1].unloadUntil, 3700 - e0.groups[1].targetFmKg);
  // Kälber: Waage zeigt danach 3585
  s = addUnloadReading(s, { id: id(), groupId: 'g-kalb', value: 3585, at: at(1) });
  let e = evaluateUnloading(s);
  close(e.groups[1].unloadedFmKg, 115);
  close(e.wagonFmKg, 3585);
  // Laktierende in zwei Teilen
  s = addUnloadReading(s, { id: id(), groupId: 'g-lakt', value: 2000, at: at(2) });
  s = addUnloadReading(s, { id: id(), groupId: 'g-lakt', value: 150, at: at(3) });
  e = evaluateUnloading(s);
  close(e.groups[0].unloadedFmKg, 3585 - 150);
  // Rinder jung: Soll ist der Anteil, „Entladen bis“ vom aktuellen Stand
  close(e.groups[2].unloadUntil, 150 - share(2) * 3700);
  s = addUnloadReading(s, { id: id(), groupId: 'g-jung', value: 0, at: at(4) });
  e = evaluateUnloading(s);
  close(e.wagonFmKg, 0);
  close(e.unloadedFmKg, 3700);
  assert.equal(e.groups[2].suggestion !== undefined, true);
  // Rückgängig
  s = undoLastUnload(s);
  close(evaluateUnloading(s).wagonFmKg, 150);
  assert.throws(() => addUnloadReading(s, { id: id(), groupId: 'weg', value: 10, at: at(5) }), /Gruppe/);
});

test('undoLastUnload mit Gruppe löscht nur deren letzte Eingabe', () => {
  let s = startUnloading({ scaleMode: 'cumulative', startReading: 1000, loadedFmKg: 1000, groups: [{ groupId: 'a', targetFmKg: 600 }, { groupId: 'b', targetFmKg: 400 }] });
  const a1 = id(); const a2 = id(); const b1 = id();
  s = addUnloadReading(s, { id: a1, groupId: 'a', value: 700, at: at(1) });
  s = addUnloadReading(s, { id: a2, groupId: 'a', value: 400, at: at(2) });
  s = addUnloadReading(s, { id: b1, groupId: 'b', value: 0, at: at(3) });
  assert.deepEqual(undoLastUnload(s, 'a').readings.map((r) => r.id), [a1, b1]);
  assert.deepEqual(undoLastUnload(s).readings.map((r) => r.id), [a1, a2]);
  assert.equal(undoLastUnload(s, 'c'), s); // nichts zu löschen: gleicher Stand
});

test('Entladen mit Additionswaage: Wert = entladene Menge seit dem Nullstellen je Gruppe', () => {
  let s = startUnloading({ scaleMode: 'perStep', startReading: 0, loadedFmKg: 1000, groups: [{ groupId: 'a', targetFmKg: 600 }, { groupId: 'b', targetFmKg: 400 }] });
  s = addUnloadReading(s, { id: id(), groupId: 'a', value: 300, at: at(1) });
  s = addUnloadReading(s, { id: id(), groupId: 'a', value: 590, at: at(2) });
  s = addUnloadReading(s, { id: id(), groupId: 'b', value: 380, at: at(3) });
  const e = evaluateUnloading(s);
  close(e.groups[0].unloadedFmKg, 590);
  close(e.groups[1].unloadedFmKg, 380);
  close(e.wagonFmKg, 30); // bleibt im Wagen
  close(e.groups[1].unloadUntil, 400); // Additionswaage: Ziel = Soll der Gruppe
});

test('feedingGroupShares: Anteile aus den Entladungen; alte Fütterungen ohne Entladen gehen ganz an die Gruppe', () => {
  assert.deepEqual(feedingGroupShares({ groupId: 'g', groupName: 'L', animalCount: 60, hours: 24, totals: { actualFmKg: 1000 } }).map((x) => [x.groupId, x.share]), [['g', 1]]);
  const p = {
    groupId: 'g-lakt', hours: 24, totals: { actualFmKg: 1000 },
    groups: [{ groupId: 'g-lakt', groupName: 'L', animalCount: 60 }, { groupId: 'g-kalb', groupName: 'K', animalCount: 2 }],
    unloads: [{ groupId: 'g-kalb', fmKg: 100 }, { groupId: 'g-lakt', fmKg: 880 }],
  };
  const s = feedingGroupShares(p);
  assert.deepEqual(s.map((x) => [x.groupId, x.share, x.animalCount]), [['g-lakt', 0.88, 60], ['g-kalb', 0.1, 2]]);
});

test('Auswertung: jede Gruppe bekommt ihre entladene Menge mit der Zusammensetzung der Mischung', () => {
  const r = lactatingRation();
  const p = buildManualFeedingPayload({ ration: r, feedsById: feeds, groupName: 'Laktierende', setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24 }, amounts: { s1: 640, s2: 3.55, s3: 1871, s4: 885, s5: 235 }, completedAt: at(0), newId: id });
  // 3634,55 kg geladen: 120 kg an die Kälber, 200 kg an Rinder jung, Rest an die Laktierenden, 14,55 kg bleiben im Wagen
  p.groups = [{ groupId: 'g-lakt', groupName: 'Laktierende', animalCount: 60, refusalAllowance: 0.06 }, { groupId: 'g-kalb', groupName: 'Kälber', animalCount: 2, refusalAllowance: 0 }, { groupId: 'g-jung', groupName: 'Rinder jung', animalCount: 3, refusalAllowance: 0.1 }];
  p.unloads = [{ groupId: 'g-kalb', fmKg: 120 }, { groupId: 'g-lakt', fmKg: 3300 }, { groupId: 'g-jung', fmKg: 200 }];
  const e = makeEvent({ id: id(), type: EVENT_TYPES.feedingCompleted, deviceId: 'd', occurredAt: at(0), recordedAt: at(0), payload: p });
  const rep = feedingReport([e], { from: '2026-11-28', to: '2026-11-28' });
  const dmTotal = p.totals.actualDmKg;
  close(rep.byGroup['g-kalb'].dmKg, dmTotal * (120 / 3634.55));
  close(rep.byGroup['g-kalb'].dmPerAnimalDay, (dmTotal * (120 / 3634.55)) / 2);
  close(rep.byGroup['g-lakt'].fmPerAnimalDay, 3300 / 60);
  close(rep.byGroup['g-jung'].animalDays, 3);
  // Filter auf eine mitgefütterte Gruppe
  const kalb = feedingReport([e], { from: '2026-11-28', to: '2026-11-28', groupId: 'g-kalb' });
  assert.equal(kalb.feedingCount, 1);
  close(kalb.totals.fmKg, 120);
  close(kalb.byFeed.gras2.fmKg, 2511 * (120 / 3634.55));
});

test('Gespeicherte Fütterung enthält Gruppen, Entladungen mit Menge und den Rest im Wagen', async () => {
  const { startLoading, addReading, completeStep, startTimer, stopTimer, buildFeedingCompletedPayload } = await import('../src/core/index.js');
  const ration = { ...lactatingRation(), groupIds: ['g-lakt', 'g-kalb'] };
  let s = startLoading({ scaleMode: 'cumulative' });
  s = completeStep(addReading(s, ration, { id: 'a', value: 640, at: at(1) }), ration, 's1', at(2));
  s = completeStep(addReading(s, ration, { id: 'b', kind: 'direct', value: 3.55, at: at(3) }), ration, 's2', at(4));
  s = completeStep(addReading(s, ration, { id: 'c', value: 2514.55, at: at(5) }), ration, 's3', at(6));
  s = completeStep(addReading(s, ration, { id: 'd', value: 3399.55, at: at(7) }), ration, 's4', at(8));
  s = completeStep(addReading(s, ration, { id: 'e', value: 3634.55, at: at(9) }), ration, 's5', at(10));
  s = completeStep(s, ration, 's6', at(11));
  s = stopTimer(startTimer(s, ration, 's7', at(12)), ration, 's7', at(13));
  let u = startUnloading({ scaleMode: 'cumulative', startReading: 3634.55, loadedFmKg: 3634.55, groups: [{ groupId: 'g-lakt', targetFmKg: 3500 }, { groupId: 'g-kalb', targetFmKg: 120 }] });
  u = addUnloadReading(u, { id: 'u1', groupId: 'g-kalb', value: 3514.55, at: at(20) });
  u = addUnloadReading(u, { id: 'u2', groupId: 'g-lakt', value: 30, at: at(21) });
  const p = buildFeedingCompletedPayload({
    ration, feedsById: feeds, groupName: 'Laktierende', session: s, startedAt: at(0), completedAt: at(22),
    setup: { animalCount: 60, refusalAllowance: 0.06, hours: 24, scaleMode: 'cumulative', startReading: 0 },
    groups: [{ groupId: 'g-lakt', groupName: 'Laktierende', animalCount: 60, refusalAllowance: 0.06 }, { groupId: 'g-kalb', groupName: 'Kälber', animalCount: 2, refusalAllowance: 0 }],
    unloading: u,
  });
  assert.deepEqual(p.unloads.map((x) => [x.groupId, Math.round(x.fmKg * 100) / 100]), [['g-kalb', 120], ['g-lakt', 3484.55]]);
  close(p.wagonRemainderFmKg, 30);
  // Soll der Beladung = Summe aller Gruppen
  const t = groupTargets(ration, feeds, [{ groupId: 'g-lakt', animalCount: 60, refusalAllowance: 0.06 }, { groupId: 'g-kalb', animalCount: 2, refusalAllowance: 0 }], 24);
  close(p.totals.targetFmKg, t.total.totalFmKg);
  assert.equal(p.groups.length, 2);
  // Anteile daraus
  const shares = feedingGroupShares(p);
  close(shares.find((x) => x.groupId === 'g-kalb').share, 120 / 3634.55);
});

test('feedingGroupShares: mitgefüttert ohne Entladen wird nach dem Soll der Gruppen verteilt', () => {
  const p = {
    groupId: 'g-lakt', hours: 24, totals: { actualFmKg: 1100 },
    groups: [{ groupId: 'g-lakt', groupName: 'L', animalCount: 60, targetFmKg: 900 }, { groupId: 'g-kalb', groupName: 'K', animalCount: 2, targetFmKg: 100 }],
  };
  const s = feedingGroupShares(p);
  assert.deepEqual(s.map((x) => [x.groupId, x.animalCount]), [['g-lakt', 60], ['g-kalb', 2]]);
  close(s[0].share, 0.9); close(s[1].fmKg, 110);
});

test('Gespeicherte Fütterung mit mitgefütterten Gruppen enthält das Soll je Gruppe', async () => {
  const { startLoading, addReading, completeStep, startTimer, stopTimer, buildFeedingCompletedPayload } = await import('../src/core/index.js');
  const ration = lactatingRation();
  let s = startLoading({ scaleMode: 'cumulative' });
  s = completeStep(addReading(s, ration, { id: 'a', value: 640, at: at(1) }), ration, 's1', at(2));
  s = completeStep(addReading(s, ration, { id: 'b', kind: 'direct', value: 3.55, at: at(3) }), ration, 's2', at(4));
  s = completeStep(addReading(s, ration, { id: 'c', value: 2514.55, at: at(5) }), ration, 's3', at(6));
  s = completeStep(addReading(s, ration, { id: 'd', value: 3399.55, at: at(7) }), ration, 's4', at(8));
  s = completeStep(addReading(s, ration, { id: 'e', value: 3634.55, at: at(9) }), ration, 's5', at(10));
  s = completeStep(s, ration, 's6', at(11));
  s = stopTimer(startTimer(s, ration, 's7', at(12)), ration, 's7', at(13));
  const setup = { animalCount: 60, refusalAllowance: 0.06, hours: 24, scaleMode: 'cumulative' };
  const p = buildFeedingCompletedPayload({ ration, feedsById: feeds, groupName: 'Laktierende', setup, session: s, startedAt: at(0), completedAt: at(14), groups });
  const t = groupTargets(ration, feeds, groups, 24);
  close(p.groups[1].targetFmKg, t.groups[1].targetFmKg);
  close(p.totals.targetFmKg, t.total.totalFmKg);
  assert.equal(p.unloads, undefined);
});

test('carryOverGroups: Korrektur behält Gruppen und Entladungen, der Rest im Wagen wird neu berechnet', async () => {
  const { carryOverGroups } = await import('../src/core/index.js');
  const original = { groups: [{ groupId: 'a', targetFmKg: 900 }, { groupId: 'b', targetFmKg: 100 }], unloads: [{ groupId: 'b', fmKg: 100 }, { groupId: 'a', fmKg: 880 }], wagonRemainderFmKg: 20 };
  const r = carryOverGroups(original, { totals: { actualFmKg: 1050 } });
  assert.deepEqual(r.groups, original.groups);
  close(r.wagonRemainderFmKg, 70);
  assert.deepEqual(carryOverGroups({}, { totals: { actualFmKg: 5 } }), { totals: { actualFmKg: 5 } });
});

test('evaluateUnloading: Rest unter dem halben Waagenschritt gilt als erreicht', () => {
  let s = startUnloading({ scaleMode: 'cumulative', startReading: 1000, loadedFmKg: 1000, groups: [{ groupId: 'a', targetFmKg: 600.52 }, { groupId: 'b', targetFmKg: 399.48 }] });
  s = addUnloadReading(s, { id: id(), groupId: 'a', value: 400, at: at(1) });
  assert.equal(evaluateUnloading(s, 0.05, 5).groups[0].suggestion, 'nextOrCorrect');
  assert.equal(evaluateUnloading(s).groups[0].suggestion, 'completeOrTopUp');
});

test('unloadedShare: Anteil einer Gruppe an der geladenen Menge nach dem Entladen', () => {
  let s = startUnloading({ scaleMode: 'cumulative', startReading: 3650, loadedFmKg: 3650, groups: [{ groupId: 'lakt', targetFmKg: 3386.5 }, { groupId: 'kalb', targetFmKg: 104.5 }, { groupId: 'jung', targetFmKg: 149.1 }] });
  s = addUnloadReading(s, { id: id(), groupId: 'kalb', value: 3545, at: at(1) });
  s = addUnloadReading(s, { id: id(), groupId: 'lakt', value: 150, at: at(2) });
  const ev = evaluateUnloading(s);
  close(unloadedShare(ev, 'lakt'), 3395 / 3650); // 150 kg sind noch im Wagen und zählen zur geladenen Menge
  assert.equal(unloadedShare(ev, 'weg'), null);
});

import { completeUnloadGroup, reopenUnloadGroup } from '../src/core/index.js';
// Soll der noch offenen Gruppen passt sich nach jeder abgeschlossenen Gruppe an das an, was im Wagen ist
const mkUnload = (groups, loadedFmKg = groups.reduce((s, g) => s + g.targetFmKg, 0)) => startUnloading({ scaleMode: 'perStep', startReading: 0, loadedFmKg, groups });
const doUnload = (s, groupId, kg, t, done = true) => {
  const r = addUnloadReading(s, { id: id(), groupId, value: kg, at: at(t) });
  return done ? completeUnloadGroup(r, groupId, at(t + 1)) : r;
};
const tgt = (s, groupId) => evaluateUnloading(s).groups.find((g) => g.groupId === groupId).targetFmKg;

test('Entladen: Mehr bei der ersten Gruppe kürzt alle folgenden anteilig, nicht nur die letzte', () => {
  const base = [{ groupId: 'k', targetFmKg: 110 }, { groupId: 'l', targetFmKg: 3530 }, { groupId: 'j', targetFmKg: 155 }];
  let s = mkUnload(base);
  // vor dem Entladen unverändert
  close(tgt(s, 'l'), 3530);
  s = doUnload(s, 'k', 130, 1); // 20 kg mehr
  // 3665 kg bleiben für 3530 : 155
  close(tgt(s, 'k'), 110);
  close(tgt(s, 'l'), (3665 * 3530) / 3685);
  close(tgt(s, 'j'), (3665 * 155) / 3685);
  close(tgt(s, 'l') + tgt(s, 'j'), 3665);
  // Laktierende bekommen genau ihr angepasstes Soll: die letzte Gruppe bekommt ihres, ohne dass sie alles ausbaden muss
  s = doUnload(s, 'l', (3665 * 3530) / 3685, 3);
  close(tgt(s, 'j'), (3665 * 155) / 3685);
  const ev = evaluateUnloading(s);
  close(ev.groups.find((g) => g.groupId === 'l').deviation, 0);
  close(ev.groups.find((g) => g.groupId === 'k').deviation, 130 / 110 - 1);
});

test('Entladen: weniger als das Soll gibt den folgenden Gruppen mehr; eine begonnene Gruppe ändert nichts', () => {
  const base = [{ groupId: 'a', targetFmKg: 100 }, { groupId: 'b', targetFmKg: 300 }, { groupId: 'c', targetFmKg: 600 }];
  let s = doUnload(mkUnload(base), 'a', 80, 1); // 20 weniger
  close(tgt(s, 'b'), 920 / 3);
  close(tgt(s, 'c'), (920 * 2) / 3);
  // eine begonnene, noch nicht abgeschlossene Gruppe ändert das Soll der anderen nicht
  s = doUnload(s, 'b', 100, 3, false);
  close(tgt(s, 'b'), 920 / 3);
  close(tgt(s, 'c'), (920 * 2) / 3);
  // abgeschlossen mit 250: der Rest geht an die letzte
  s = completeUnloadGroup(addUnloadReading(s, { id: id(), groupId: 'b', value: 250, at: at(5) }), 'b', at(6));
  close(tgt(s, 'c'), 670);
});

test('Entladen: Reihenfolge des Abschließens zählt, Wiederöffnen stellt das Soll zurück', () => {
  const base = [{ groupId: 'a', targetFmKg: 100 }, { groupId: 'b', targetFmKg: 900 }];
  let s = doUnload(mkUnload(base), 'b', 950, 1); // die zweite zuerst
  close(tgt(s, 'a'), 50);
  s = reopenUnloadGroup(s, 'b');
  close(tgt(s, 'a'), 100);
  close(tgt(s, 'b'), 900);
});

test('Entladen: Reserve bleibt im Wagen, geladene Menge weicht vom Plan ab', () => {
  // Plan 1000 (900 für Gruppen, 100 Reserve), geladen 1100: alles Soll × 1,1
  const base = [{ groupId: 'a', targetFmKg: 300 }, { groupId: 'b', targetFmKg: 600 }, { groupId: 'r', targetFmKg: 100, reserve: true }];
  let s = mkUnload(base, 1100);
  close(tgt(s, 'a'), 330);
  close(tgt(s, 'b'), 660);
  close(tgt(s, 'r'), 110);
  s = doUnload(s, 'a', 350, 1); // 20 mehr: Rest 750 minus Reserve 110 = 640 für b
  close(tgt(s, 'b'), 640);
  close(tgt(s, 'r'), 110);
});

test('Entladen: mehr entladen als da ist gibt kein negatives Soll', () => {
  const s = doUnload(mkUnload([{ groupId: 'a', targetFmKg: 100 }, { groupId: 'b', targetFmKg: 100 }], 150), 'a', 200, 1);
  assert.equal(tgt(s, 'b'), 0);
});

test('evaluateUnloading: Abweichung gegen das angezeigte, auf den Waagenschritt gerundete Ziel', () => {
  const run = (scaleMode, startReading, target, value, step = 5) => evaluateUnloading(addUnloadReading(startUnloading({ scaleMode, startReading, loadedFmKg: 1000,
    groups: [{ groupId: 'a', targetFmKg: target }, { groupId: 'b', targetFmKg: 1000 - target }] }), { id: '1', groupId: 'a', value, at: 'T1' }), 0.05, step).groups[0];
  // Soll 72 kg, angezeigt 70 kg: 70 entladen ist genau richtig
  for (const g of [run('cumulative', 1000, 72, 930), run('perStep', 0, 72, 70)]) {
    assert.equal(g.deviation, 0);
    assert.equal(g.suggestion, 'nextOrCorrect');
    assert.equal(g.targetFmKg, 72); // intern bleibt das genaue Soll
  }
  // 75 statt der angezeigten 70 kg: Prozent und Vorschlag passen zusammen
  const over = run('cumulative', 1000, 72, 925);
  close(over.deviation, 75 / 70 - 1);
  assert.equal(over.suggestion, 'overload');
  close(run('perStep', 0, 72, 65).deviation, 65 / 70 - 1);
  // Genau eingegebenes Soll ist keine Abweichung
  assert.equal(run('perStep', 0, 72, 72).deviation, 0);
  // Krummer Anfangsstand: „Entladen bis“ 931 wird als 930 angezeigt, entladen sind 73 kg
  assert.equal(run('cumulative', 1003, 72, 930).deviation, 0);
  // Ziel kleiner als der halbe Schritt: genaues Soll
  close(run('perStep', 0, 2, 5).deviation, 1.5);
  // Ohne Waagenschritt genau
  close(run('perStep', 0, 72, 70, 0).deviation, 70 / 72 - 1);
});

test('evaluateUnloading: letzte Gruppe bekommt den ganzen Rest, komplett leer ist keine Abweichung', () => {
  let s = startUnloading({ scaleMode: 'cumulative', startReading: 143, loadedFmKg: 143, groups: [{ groupId: 'a', targetFmKg: 72 }, { groupId: 'b', targetFmKg: 71 }] });
  s = completeUnloadGroup(addUnloadReading(s, { id: '1', groupId: 'a', value: 70, at: 'T1' }), 'a', 'T2');
  s = addUnloadReading(s, { id: '2', groupId: 'b', value: 0, at: 'T3' });
  assert.deepEqual(evaluateUnloading(s, 0.05, 5).groups.map((g) => g.deviation), [0, 0]);
});
