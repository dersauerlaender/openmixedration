// Mitgefütterte Gruppen mit eigener Menge je Tier, „auch allein füttern“ und Entladereihenfolge
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rationCoGroups, rationGroupIds, canFeedAlone, coGroupDmPerAnimal, coGroupFmForGroup, groupFeedingFactor, groupTargets,
  feedingTargets, orderGroups, moveInOrder, startUnloading, addUnloadReading, completeUnloadGroup, reopenUnloadGroup,
  currentUnloadGroupId, evaluateUnloading, validateRation, buildFeedingCompletedPayload,
  startLoading, addReading, completeStep, startTimer, stopTimer,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
const at = (s) => `2026-11-28T06:30:${String(s).padStart(2, '0')}.000Z`;

/** TM-Anteil der Mischung der Referenzration */
function mixDm(r) {
  const t = feedingTargets(r, feeds, { animalCount: 1, refusalAllowance: 0, hours: 24 });
  return t.totalDmKg / t.totalFmKg;
}

/** Laktierende mit Kälbern (11 Tiere, 120 kg FM) und Rindern jung (9 Tiere, 200 kg FM) */
function withCoGroups() {
  const r = lactatingRation();
  const d = mixDm(r);
  return {
    ...r,
    coGroups: [
      { groupId: 'g-kalb', dmKgPerAnimal: (120 * d) / 11, referenceAnimalCount: 11, canFeedAlone: false },
      { groupId: 'g-jung', dmKgPerAnimal: (200 * d) / 9, referenceAnimalCount: 9 },
    ],
  };
}

test('Menge je Gruppe in kg FM Mischung wird in kg TM je Tier umgerechnet und zurück', () => {
  const r = lactatingRation();
  const dm = coGroupDmPerAnimal(r, feeds, { fmKg: 120, animalCount: 11 });
  close(dm, (120 * mixDm(r)) / 11);
  close(coGroupFmForGroup(r, feeds, { dmKgPerAnimal: dm, animalCount: 11 }), 120);
  assert.throws(() => coGroupDmPerAnimal(r, feeds, { fmKg: 120, animalCount: 0 }), /Tierzahl/);
});

test('Gruppen einer Ration: Hauptgruppe, mitgefütterte Gruppen, ältere groupIds', () => {
  const r = withCoGroups();
  assert.deepEqual(rationGroupIds(r), ['g-lakt', 'g-kalb', 'g-jung']);
  assert.deepEqual(rationCoGroups(r).map((g) => [g.groupId, g.canFeedAlone]), [['g-kalb', false], ['g-jung', true]]);
  // Fassung 0.18.0: groupIds ohne Menge → gleiche Menge je Tier wie die Hauptgruppe, auch allein fütterbar
  const old = { ...lactatingRation(), groupIds: ['g-lakt', 'g-kalb'] };
  assert.deepEqual(rationCoGroups(old), [{ groupId: 'g-kalb', canFeedAlone: true }]);
  assert.equal(canFeedAlone(r, 'g-kalb'), false);
  assert.equal(canFeedAlone(r, 'g-jung'), true);
  assert.equal(canFeedAlone(r, 'g-lakt'), true);
});

test('Soll je Gruppe aus der eigenen Menge je Tier; Tierzahl ändert das Soll anteilig', () => {
  const r = withCoGroups();
  close(groupFeedingFactor(r, feeds, 'g-lakt'), 1);
  const perCow = feedingTargets(r, feeds, { animalCount: 1, refusalAllowance: 0, hours: 24 }).totalFmKg;
  close(groupFeedingFactor(r, feeds, 'g-kalb'), 120 / 11 / perCow);
  const t = groupTargets(r, feeds, [
    { groupId: 'g-lakt', animalCount: 60, refusalAllowance: 0.06 },
    { groupId: 'g-kalb', animalCount: 11, refusalAllowance: 0 },
    { groupId: 'g-jung', animalCount: 12, refusalAllowance: 0 },
  ], 24);
  close(t.groups[0].targetFmKg, 3419.3 * 1.06, 1e-6);
  close(t.groups[1].targetFmKg, 120);
  close(t.groups[2].targetFmKg, (200 / 9) * 12);
  close(t.total.totalFmKg, 3419.3 * 1.06 + 120 + (200 / 9) * 12);
  // TM bleibt: nassere Mischung → mehr FM für die Kälber, gleiche TM je Tier
  const wet = { ...feeds, gras2: { ...feeds.gras2, dmFraction: 0.25 } };
  const tw = groupTargets(r, wet, [{ groupId: 'g-kalb', animalCount: 11, refusalAllowance: 0 }], 24);
  close(tw.groups[0].targetDmKg, (120 * mixDm(r)));
  assert.ok(tw.groups[0].targetFmKg > 120);
});

test('Ration prüfen: mitgefütterte Gruppe braucht eine Menge und muss existieren', () => {
  const gs = { 'g-lakt': { id: 'g-lakt', name: 'L' }, 'g-kalb': { id: 'g-kalb', name: 'K' }, 'g-jung': { id: 'g-jung', name: 'J' } };
  assert.deepEqual(validateRation(withCoGroups(), feeds, gs), []);
  const bad = { ...withCoGroups(), coGroups: [{ groupId: 'g-kalb', dmKgPerAnimal: 0 }] };
  assert.match(validateRation(bad, feeds, gs).join(), /K: Bitte die Menge/);
  const missing = { ...withCoGroups(), coGroups: [{ groupId: 'weg', dmKgPerAnimal: 1 }] };
  assert.match(validateRation(missing, feeds, gs).join(), /Gruppe/);
  const twice = { ...withCoGroups(), coGroups: [{ groupId: 'g-lakt', dmKgPerAnimal: 1 }] };
  assert.match(validateRation(twice, feeds, gs).join(), /Hauptgruppe/);
  const allowance = (x) => ({ ...withCoGroups(), coGroups: withCoGroups().coGroups.map((g, i) => (i === 0 ? { ...g, refusalAllowance: x } : g)) });
  assert.deepEqual(validateRation(allowance(0.05), feeds, gs), []);
  assert.match(validateRation(allowance(-0.01), feeds, gs).join(), /Restfutter-Zuschlag/);
});

test('Entladereihenfolge: gespeicherte Reihenfolge zuerst, neue Gruppen hinten; verschieben', () => {
  assert.deepEqual(orderGroups(['g-lakt', 'g-kalb', 'g-jung'], ['g-kalb', 'g-lakt', 'g-jung']), ['g-kalb', 'g-lakt', 'g-jung']);
  assert.deepEqual(orderGroups(['g-lakt', 'g-kalb', 'g-jung'], ['g-jung', 'weg']), ['g-jung', 'g-lakt', 'g-kalb']);
  assert.deepEqual(orderGroups(['a', 'b'], undefined), ['a', 'b']);
  assert.deepEqual(moveInOrder(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b']);
  assert.deepEqual(moveInOrder(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(moveInOrder(['a', 'b', 'c'], 'a', 1), ['b', 'a', 'c']);
});

test('Entladen wie Laden: Gruppen der Reihe nach abschließen, wieder öffnen', () => {
  let s = startUnloading({ scaleMode: 'cumulative', startReading: 1000, loadedFmKg: 1000, groups: [{ groupId: 'k', targetFmKg: 100 }, { groupId: 'l', targetFmKg: 900 }] });
  assert.equal(currentUnloadGroupId(s), 'k');
  s = addUnloadReading(s, { id: 'u1', groupId: 'k', value: 898, at: at(1) });
  s = completeUnloadGroup(s, 'k', at(2));
  assert.equal(currentUnloadGroupId(s), 'l');
  const e = evaluateUnloading(s);
  assert.equal(e.groups[0].done, true);
  assert.equal(e.groups[1].done, false);
  s = completeUnloadGroup(s, 'l', at(3));
  assert.equal(currentUnloadGroupId(s), undefined);
  s = reopenUnloadGroup(s, 'k');
  assert.equal(currentUnloadGroupId(s), 'k');
});

test('Gespeicherte Fütterung nur für Rinder jung (allein gefüttert) nutzt deren Menge je Tier', () => {
  const ration = withCoGroups();
  let s = startLoading({ scaleMode: 'cumulative' });
  for (const [i, st] of ['s1', 's2', 's3', 's4', 's5', 's6'].entries()) s = completeStep(s, ration, st, at(i));
  s = stopTimer(startTimer(s, ration, 's7', at(10)), ration, 's7', at(11));
  const groups = [{ groupId: 'g-jung', animalCount: 9, refusalAllowance: 0 }];
  const p = buildFeedingCompletedPayload({ ration, feedsById: feeds, groupName: 'Rinder jung', setup: { animalCount: 9, refusalAllowance: 0, hours: 24, scaleMode: 'cumulative' }, session: s, startedAt: at(0), completedAt: at(12), groups });
  close(p.totals.targetFmKg, 200);
  assert.equal(p.groupId, 'g-jung');
});

test('Ladereihenfolge-Fixture: unveränderte Ration ohne mitgefütterte Gruppen rechnet wie bisher', () => {
  const r = lactatingRation();
  const t = groupTargets(r, feeds, [{ groupId: 'g-lakt', animalCount: 60, refusalAllowance: 0.06 }], 24);
  close(t.total.totalFmKg, feedingTargets(r, feeds, { animalCount: 60, refusalAllowance: 0.06, hours: 24 }).totalFmKg);
});

test('Komplett leer: letzte offene Gruppe bekommt alles, was noch im Wagen ist', async () => {
  const { emptyWagonReading, isLastOpenUnloadGroup } = await import('../src/core/index.js');
  let s = startUnloading({ scaleMode: 'cumulative', startReading: 1000, loadedFmKg: 1000, groups: [{ groupId: 'k', targetFmKg: 100 }, { groupId: 'l', targetFmKg: 900 }] });
  assert.equal(isLastOpenUnloadGroup(s, 'k'), false);
  s = completeUnloadGroup(addUnloadReading(s, { id: 'u1', groupId: 'k', value: 905, at: at(1) }), 'k', at(2));
  assert.equal(isLastOpenUnloadGroup(s, 'l'), true);
  assert.equal(emptyWagonReading(s, 'l'), 0);
  s = addUnloadReading(s, { id: 'u2', groupId: 'l', value: emptyWagonReading(s, 'l'), at: at(3) });
  close(evaluateUnloading(s).wagonFmKg, 0);
  // Additionswaage: Anzeige der Gruppe plus Rest im Wagen
  let p = startUnloading({ scaleMode: 'perStep', startReading: 0, loadedFmKg: 1000, groups: [{ groupId: 'k', targetFmKg: 100 }, { groupId: 'l', targetFmKg: 900 }] });
  p = addUnloadReading(p, { id: 'p1', groupId: 'k', value: 95, at: at(1) });
  p = addUnloadReading(p, { id: 'p2', groupId: 'l', value: 500, at: at(2) });
  close(emptyWagonReading(p, 'l'), 905);
  p = addUnloadReading(p, { id: 'p3', groupId: 'l', value: emptyWagonReading(p, 'l'), at: at(3) });
  close(evaluateUnloading(p).wagonFmKg, 0);
});

test('Nachtragen für eine allein gefütterte mitgefütterte Gruppe nutzt deren Menge je Tier', async () => {
  const { buildManualFeedingPayload } = await import('../src/core/index.js');
  let k = 0;
  const p = buildManualFeedingPayload({ ration: withCoGroups(), feedsById: feeds, groupId: 'g-jung', groupName: 'Rinder jung', setup: { animalCount: 9, refusalAllowance: 0, hours: 24 }, amounts: { s1: 100 }, completedAt: at(0), newId: () => `id-${++k}` });
  close(p.totals.targetFmKg, 200);
  assert.equal(p.groupId, 'g-jung');
});

test('Reichweite: mitgefütterte Gruppen zählen mit ihrer eigenen Menge, nicht als ganze Kühe', async () => {
  const { feedRanges, computeStock, rationGroupIds } = await import('../src/core/index.js');
  const r = withCoGroups();
  const master = {
    feed: feeds, storage: {}, feedCategory: {},
    feedGroup: { 'g-lakt': { id: 'g-lakt', name: 'L', animalCount: 60 }, 'g-kalb': { id: 'g-kalb', name: 'K', animalCount: 11 }, 'g-jung': { id: 'g-jung', name: 'J', animalCount: 9 } },
    ration: { [r.id]: { ...r, validFrom: '2026-01-01' } },
  };
  assert.deepEqual(rationGroupIds(r), ['g-lakt', 'g-kalb', 'g-jung']);
  const stock = computeStock([], { feeds, storages: {}, asOf: '2026-11-29T06:00:00.000Z' });
  const gras = feedRanges({ stock, master, today: '2026-11-29', asOf: '2026-11-29T06:00:00.000Z' }).find((x) => x.feedId === 'gras2');
  const t = groupTargets(r, feeds, [
    { groupId: 'g-lakt', animalCount: 60, refusalAllowance: r.refusalAllowance },
    { groupId: 'g-kalb', animalCount: 11, refusalAllowance: 0 },
    { groupId: 'g-jung', animalCount: 9, refusalAllowance: 0 },
  ], 24);
  close(gras.perDayFmKg, t.total.items.find((i) => i.feedId === 'gras2').fmKg, 1e-6);
});
