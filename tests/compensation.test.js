// Fehlbeladung ausgleichen: Folgende Futtermittel im gleichen Verhältnis anpassen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  feedingTargets, startLoading, addReading, completeStep, evaluateLoading, groupTargets, buildFeedingCompletedPayload,
  canCompensateAt, compensatedItemIds, compensationOffer, loadingTargets, compensatedGroupTargets, validateRation,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';

const close = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
let clock = Date.parse('2026-11-29T06:00:00Z');
const at = () => new Date((clock += 60_000)).toISOString();
let n = 0;
const id = () => `c${++n}`;

/** Gras zuerst als ganze Menge mit Ausgleich, dann FHK, Pressschnitzel, Ausgleichsfutter */
function ration() {
  const r = lactatingRation();
  r.sequence.steps = [
    { kind: 'load', id: 's1', itemId: 'i-gras', quantity: { type: 'fixed' }, compensate: true },
    { kind: 'load', id: 's2', itemId: 'i-fhk', quantity: { type: 'fixed' } },
    { kind: 'load', id: 's3', itemId: 'i-ps', quantity: { type: 'fixed' } },
    { kind: 'load', id: 's4', itemId: 'i-af', quantity: { type: 'fixed' } },
  ];
  return /** @type {any} */ (r);
}
const setup = { animalCount: 60, refusalAllowance: 0.06, hours: 24 };

test('Ausgleich nur an festen Schritten einer Futtermittel-Position, nicht am letzten', () => {
  const r = ration();
  assert.equal(canCompensateAt(r, 's1'), true);
  assert.equal(canCompensateAt(r, 's4'), false);
  const l = lactatingRation();
  assert.equal(canCompensateAt(l, 's1'), false, 'Bereich');
  assert.equal(canCompensateAt(l, 's2'), true);
  assert.deepEqual(compensatedItemIds(l, 's2'), ['i-fhk', 'i-gras', 'i-ps', 'i-af']);
  assert.deepEqual(compensatedItemIds(l, 's4'), ['i-ps', 'i-af']);
});

test('10 % zu viel Gras: Angebot, danach alle folgenden Futtermittel × 1,1', () => {
  const r = ration();
  const base = feedingTargets(r, feeds, setup);
  const gras = base.items.find((i) => i.itemId === 'i-gras')?.fmKg ?? 0;
  let s = startLoading({ scaleMode: 'perStep' });
  s = addReading(s, r, { id: id(), kind: 'direct', value: gras * 1.1, at: at() });
  const offer = compensationOffer(s, r, feeds, base, 's1');
  assert.ok(offer);
  close(offer.factor, 1.1);
  // innerhalb der Toleranz: kein Angebot
  const small = addReading(startLoading({ scaleMode: 'perStep' }), r, { id: id(), kind: 'direct', value: gras * 1.03, at: at() });
  assert.equal(compensationOffer(small, r, feeds, base, 's1'), null);

  const adjusted = { ...completeStep(s, r, 's1', at()), adjust: { stepId: 's1', at: at() } };
  const t = loadingTargets(adjusted, r, feeds, base);
  close(t.totalFmKg, base.totalFmKg * 1.1);
  close(t.items.find((i) => i.itemId === 'i-ps')?.fmKg ?? 0, 890.4 * 1.1, 1e-3);
  close(t.adjustment?.extraFmKg ?? 0, base.totalFmKg * 0.1);
  // Gras ist jetzt im Soll
  const e = evaluateLoading(adjusted, r, feeds, t);
  close(/** @type {any} */ (e.steps[0]).deviation, 0);
  // Mit angenommenem Ausgleich kein weiteres Angebot
  assert.equal(compensationOffer(adjusted, r, feeds, base, 's1'), null);
});

test('Toleranz wie in der App als {below, above}: innerhalb kein Angebot, darüber und darunter Angebot', () => {
  const r = ration();
  const base = feedingTargets(r, feeds, setup);
  const gras = base.items.find((i) => i.itemId === 'i-gras')?.fmKg ?? 0;
  const tolerance = { below: 0.05, above: 0.08 };
  const load = (/** @type {number} */ f) => addReading(startLoading({ scaleMode: 'perStep', tolerance }), r, { id: id(), kind: 'direct', value: gras * f, at: at() });
  assert.equal(compensationOffer(load(1.03), r, feeds, base, 's1'), null, '3 % zu viel');
  assert.equal(compensationOffer(load(1.07), r, feeds, base, 's1'), null, '7 % zu viel, Toleranz darüber 8 %');
  assert.ok(compensationOffer(load(1.1), r, feeds, base, 's1'), '10 % zu viel');
  assert.equal(compensationOffer(load(0.97), r, feeds, base, 's1'), null, '3 % zu wenig');
  assert.ok(compensationOffer(load(0.93), r, feeds, base, 's1'), '7 % zu wenig, Toleranz darunter 5 %');
});

test('Zu wenig geladen: folgende Futtermittel werden weniger', () => {
  const r = ration();
  const base = feedingTargets(r, feeds, setup);
  const gras = base.items.find((i) => i.itemId === 'i-gras')?.fmKg ?? 0;
  const s = { ...addReading(startLoading({ scaleMode: 'perStep' }), r, { id: id(), kind: 'direct', value: gras * 0.9, at: at() }), adjust: { stepId: 's1', at: at() } };
  const t = loadingTargets(s, r, feeds, base);
  close(t.totalFmKg, base.totalFmKg * 0.9);
});

test('Vorher fertig geladene Positionen bleiben unverändert', () => {
  const r = ration();
  r.sequence.steps = [
    { kind: 'load', id: 's0', itemId: 'i-af', quantity: { type: 'fixed' } },
    { kind: 'load', id: 's1', itemId: 'i-gras', quantity: { type: 'fixed' }, compensate: true },
    { kind: 'load', id: 's2', itemId: 'i-fhk', quantity: { type: 'fixed' } },
    { kind: 'load', id: 's3', itemId: 'i-ps', quantity: { type: 'fixed' } },
  ];
  const base = feedingTargets(r, feeds, setup);
  const af = base.items.find((i) => i.itemId === 'i-af')?.fmKg ?? 0;
  const gras = base.items.find((i) => i.itemId === 'i-gras')?.fmKg ?? 0;
  let s = startLoading({ scaleMode: 'perStep' });
  s = completeStep(addReading(s, r, { id: id(), kind: 'direct', value: af, at: at() }), r, 's0', at());
  s = addReading(s, r, { id: id(), kind: 'direct', value: gras * 1.2, at: at() });
  const t = loadingTargets({ ...s, adjust: { stepId: 's1', at: at() } }, r, feeds, base);
  close(t.items.find((i) => i.itemId === 'i-af')?.fmKg ?? 0, af);
  close(t.items.find((i) => i.itemId === 'i-ps')?.fmKg ?? 0, 890.4 * 1.2, 1e-3);
  // Nach dem nächsten geladenen Schritt kein Angebot mehr
  const later = addReading(completeStep(s, r, 's1', at()), r, { id: id(), kind: 'direct', value: 3.5, at: at() });
  assert.equal(compensationOffer(later, r, feeds, base, 's1'), null);
});

test('Entladeziele: Mehr an die Hauptgruppe oder als Rest im Wagen', () => {
  const groups = [{ groupId: 'lakt', targetFmKg: 3600 }, { groupId: 'kalb', targetFmKg: 120 }];
  assert.deepEqual(compensatedGroupTargets(groups, 360, 'main').map((g) => g.targetFmKg), [3960, 120]);
  assert.deepEqual(compensatedGroupTargets(groups, 360, undefined).map((g) => g.targetFmKg), [3960, 120]);
  assert.deepEqual(compensatedGroupTargets(groups, 360, 'rest'), [...groups, { groupId: '@extra', targetFmKg: 360, reserve: true }]);
  // Weniger geladen: immer zu Lasten der Hauptgruppe
  assert.deepEqual(compensatedGroupTargets(groups, -360, 'rest').map((g) => g.targetFmKg), [3240, 120]);
});

test('Gespeicherte Fütterung: Soll mit Ausgleich, Angabe des Ausgleichs, Rest im Wagen ohne Entladen', () => {
  const r = ration();
  const base = feedingTargets(r, feeds, setup);
  /** @type {any} */
  let s = startLoading({ scaleMode: 'perStep' });
  const gras = base.items.find((i) => i.itemId === 'i-gras')?.fmKg ?? 0;
  s = completeStep(addReading(s, r, { id: id(), kind: 'direct', value: gras * 1.1, at: at() }), r, 's1', at());
  s = { ...s, adjust: { stepId: 's1', at: at(), unloadMode: 'rest' } };
  const t = loadingTargets(s, r, feeds, base);
  for (const it of t.items.filter((x) => x.itemId !== 'i-gras')) {
    const step = r.sequence.steps.find((x) => x.itemId === it.itemId);
    s = completeStep(addReading(s, r, { id: id(), kind: 'direct', value: it.fmKg, at: at() }), r, step.id, at());
  }
  const p = buildFeedingCompletedPayload({ ration: r, feedsById: feeds, groupName: 'Laktierende', setup: { ...setup, scaleMode: 'perStep' }, session: s, startedAt: at(), completedAt: at() });
  close(p.totals.targetFmKg, base.totalFmKg * 1.1);
  close(p.totals.deviationFm, 0);
  assert.equal(p.adjustment.unloadMode, 'rest');
  close(p.adjustment.factor, 1.1);
  // Das Mehr bleibt als Rest im Wagen
  close(p.wagonRemainderFmKg, base.totalFmKg * 0.1, 1e-6);
  // Mit mitgefütterten Gruppen: Mehr an die Hauptgruppe
  const r2 = { ...r, coGroups: [{ groupId: 'kalb', dmKgPerAnimal: 5, canFeedAlone: false }] };
  const groups = [{ groupId: 'g-lakt', groupName: 'L', animalCount: 60, refusalAllowance: 0.06 }, { groupId: 'kalb', groupName: 'K', animalCount: 10, refusalAllowance: 0 }];
  const gt = groupTargets(r2, feeds, groups, 24);
  let s2 = startLoading({ scaleMode: 'perStep' });
  const gras2 = gt.total.items.find((i) => i.itemId === 'i-gras')?.fmKg ?? 0;
  s2 = completeStep(addReading(s2, r2, { id: id(), kind: 'direct', value: gras2 * 1.1, at: at() }), r2, 's1', at());
  s2 = { ...s2, adjust: { stepId: 's1', at: at() } };
  const t2 = loadingTargets(s2, r2, feeds, gt.total);
  for (const it of t2.items.filter((x) => x.itemId !== 'i-gras')) {
    const step = r2.sequence.steps.find((x) => x.itemId === it.itemId);
    s2 = completeStep(addReading(s2, r2, { id: id(), kind: 'direct', value: it.fmKg, at: at() }), r2, step.id, at());
  }
  const p2 = buildFeedingCompletedPayload({ ration: r2, feedsById: feeds, groupName: 'L', setup: { ...setup, scaleMode: 'perStep' }, session: s2, groups, startedAt: at(), completedAt: at() });
  close(p2.groups[0].targetFmKg, gt.groups[0].targetFmKg + gt.total.totalFmKg * 0.1, 1e-6);
  close(p2.groups[1].targetFmKg, gt.groups[1].targetFmKg);
});

test('Ration: Ausgleich nur an erlaubten Schritten', () => {
  const r = ration();
  const groups = { 'g-lakt': { id: 'g-lakt', name: 'L', animalCount: 60 } };
  assert.ok(!validateRation(r, feeds, groups).some((p) => p.includes('Ausgleich')));
  r.sequence.steps[3].compensate = true;
  assert.ok(validateRation(r, feeds, groups).some((p) => p.includes('Ausgleich')));
});

test('Kein Ausgleich, wenn nur bis zur gerundeten Anzeige der Waage geladen wurde (Nutzertest 26.12.2026)', () => {
  const r = ration();
  r.items = r.items.map((i) => (i.id === 'i-gras' ? { ...i, amount: { value: 0.3, basis: 'fm', per: 'animal' } } : i));
  const base = feedingTargets(r, feeds, { animalCount: 60, refusalAllowance: 0.05, hours: 24 }); // Soll 18,9 kg
  const load = (/** @type {number} */ kg) => addReading(startLoading({ scaleMode: 'perStep', scaleStep: 5 }), r, { id: id(), kind: 'direct', value: kg, at: at() });
  assert.equal(compensationOffer(load(20), r, feeds, base, 's1'), null);
  assert.ok(compensationOffer(load(25), r, feeds, base, 's1'));
});
