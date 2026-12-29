// Rationsübergang: neue Ration über N Tage anteilig aus der vorherigen und der neuen mischen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManualFeedingPayload, copyRation, dmReminders, computeStock, feedRanges, makeEvent, masterDataChange, rampDays, feedingRation, feedingTargets, groupTargets, mixRations, previousRation, rationOfFeeding, rationOnDay, rationPerAnimal,
  rationProblems, rationsInUse, stepTargets, transitionState, validateCategoryItem,
} from '../src/core/index.js';
import { feeds, lactatingRation } from './fixtures.js';
import { renderTransition } from '../src/app/transition-view.js';

const close = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
const dm = (value) => ({ value, basis: 'dm', per: 'animal' });
const feed = (id, feedId, amount) => ({ kind: 'feed', id, feedId, amount });
const load = (itemId, quantity = { type: 'fixed' }) => ({ kind: 'load', id: `s-${itemId}`, itemId, quantity });
const ration = (id, validFrom, items, extra = {}) => ({
  id, groupId: 'g', name: id.toUpperCase(), validFrom, refusalAllowance: 0, items, sequence: { free: false, timing: false, steps: items.map((i) => load(i.id)) }, ...extra,
});
/** A: Gras 10, Pressschnitzel 4, Ausgleichsfutter 3 → B: Gras 12, Ausgleichsfutter 3, Frischhaltekonzentrat 0,05 */
const A = () => ration('a', '2026-10-01', [feed('g1', 'gras2', dm(10)), feed('p1', 'ps', dm(4)), feed('k1', 'af', dm(3))]);
const B = (extra = {}) => ration('b', '2026-12-01', [feed('g2', 'gras2', dm(12)), feed('k2', 'af', dm(3)), feed('f2', 'fhk', dm(0.05))], { transitionDays: 4, ...extra });
const all = (...rs) => Object.fromEntries(rs.map((r) => [r.id, r]));
const byFeed = (r) => Object.fromEntries(rationPerAnimal(r, feeds).map((x) => [x.feedId, x.dmKg]));

test('Anteil in Stufen je Kalendertag: 4 Tage = 20, 40, 60, 80 %, dann voll', () => {
  const rations = all(A(), B());
  const shares = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((d) => transitionState(rations, rations.b, d)?.share ?? null);
  assert.deepEqual(shares, [null, 0.2, 0.4, 0.6, 0.8, null]);
  const t = transitionState(rations, rations.b, '2026-12-02');
  assert.deepEqual([t.day, t.days, t.fullFrom, t.from.id], [2, 4, '2026-12-05', 'a']);
});

test('Ohne Tage, ohne vorherige Ration oder nach „Ballen frei“ gilt die neue Ration sofort', () => {
  assert.equal(transitionState(all(A(), B({ transitionDays: 0 })), B({ transitionDays: 0 }), '2026-12-01'), null);
  assert.equal(transitionState(all(B()), B(), '2026-12-01'), null);
  assert.equal(previousRation(all({ ...A(), mode: 'bales' }), B()), undefined);
  assert.equal(previousRation(all({ ...A(), validTo: '2026-11-15' }), B()), undefined, 'schon vorher beendet');
  const b = B();
  assert.equal(rationOnDay(all(b), b, '2026-12-01', feeds), b);
});

test('Mischung in kg TM je Tier: geänderte, weggefallene und neue Positionen; gleiche bleiben wie in B', () => {
  const rations = all(A(), B());
  const r = rationOnDay(rations, rations.b, '2026-12-02', feeds);
  const x = byFeed(r);
  close(x.gras2, 0.6 * 10 + 0.4 * 12);
  close(x.ps, 0.6 * 4);
  close(x.fhk, 0.4 * 0.05);
  assert.equal(r.items.find((i) => i.id === 'k2'), rations.b.items[1]);
  assert.equal(r.id, 'b');
  assert.deepEqual(r.transition, { day: 2, days: 4, share: 0.4, fromRationId: 'a', fromRationName: 'A' });
  assert.equal(rationOnDay(rations, rations.b, '2026-12-05', feeds), rations.b);
});

test('Gleiche Menge in anderem Bezug zählt als gleich; ohne Unterschied gibt es keinen Übergang', () => {
  const a = ration('a', '2026-10-01', [feed('g1', 'gras2', { value: 600, basis: 'dm', per: 'group', referenceAnimalCount: 60 })]);
  const b = ration('b', '2026-12-01', [feed('g2', 'gras2', dm(10))], { transitionDays: 4 });
  assert.equal(rationOnDay(all(a, b), b, '2026-12-01', feeds), b);
});

test('Beladereihenfolge aus B; Futter nur aus A folgt seinem Vorgänger aus A, sonst am Ende vor abschließenden Schritten', () => {
  const b = B();
  b.sequence.steps.push({ kind: 'timer', id: 't', label: 'Nachmischen', targetSeconds: 300 });
  const order = (a) => mixRations(a, b, 0.4, feeds).ration.sequence.steps.map((s) => s.itemId ?? s.id);
  assert.deepEqual(order(A()), ['g2', 'from:p1', 'k2', 'f2', 't']);
  const first = A();
  first.sequence.steps = [load('p1'), load('g1'), load('k1')];
  assert.deepEqual(order(first), ['g2', 'k2', 'f2', 'from:p1', 't']);
  // Zwei hintereinander nur in A bleiben zusammen und in ihrer Reihenfolge
  const two = A();
  two.items.push(feed('x1', 'stroh', dm(1)));
  two.sequence.steps = [load('g1'), load('p1'), load('x1'), load('k1')];
  assert.deepEqual(order(two), ['g2', 'from:p1', 'from:x1', 'k2', 'f2', 't']);
});

test('Kopierte Ration mit denselben Kennungen: keine doppelten Positionen', () => {
  const a = A();
  const b = { ...copyRation(a, { id: 'b', name: 'B', validFrom: '2026-12-01' }), transitionDays: 1 };
  // In der Kopie ist aus der Pressschnitzel-Position eine andere geworden
  b.items[1] = { ...b.items[1], feedId: 'fhk' };
  const r = rationOnDay(all(a, b), b, '2026-12-01', feeds);
  assert.equal(new Set(r.items.map((i) => i.id)).size, 4);
  assert.equal(new Set(r.sequence.steps.map((s) => s.id)).size, 4);
  assert.doesNotThrow(() => stepTargets(r, feedingTargets(r, feeds, { animalCount: 60 })));
});

test('„je 1000 kg Mischung“ wird im Übergang zur festen Menge zwischen A und B', () => {
  const mix = (id, v) => feed(id, 'fhk', { value: v, basis: 'fm', per: 'mix1000' });
  const a = ration('a', '2026-10-01', [feed('g1', 'gras2', dm(10)), mix('m1', 1)]);
  const b = ration('b', '2026-12-01', [feed('g2', 'gras2', dm(14)), mix('m2', 2)], { transitionDays: 1 });
  close(byFeed(rationOnDay(all(a, b), b, '2026-12-01', feeds)).fhk, (byFeed(a).fhk + byFeed(b).fhk) / 2);
});

test('Kategorie-Position: gleiche mischt das Ziel, eine wegfallende verkleinert auch ihre Grenzen', () => {
  const cat = (id, target, min) => ({ kind: 'category', id, categoryId: 'gs', target: dm(target), feeds: [{ feedId: 'gras2', min: dm(min) }, { feedId: 'ps' }] });
  const a = ration('a', '2026-10-01', [cat('c1', 10, 6)]);
  const same = ration('b', '2026-12-01', [cat('c2', 14, 6)], { transitionDays: 1 });
  const m = rationOnDay(all(a, same), same, '2026-12-01', feeds);
  assert.equal(m.items.length, 1);
  close(rationPerAnimal(m, feeds)[0].dmKg, 12);
  assert.equal(m.items[0].feeds[0].min.value, 6);
  const other = ration('b', '2026-12-01', [feed('g2', 'af', dm(8))], { transitionDays: 3 });
  const late = rationOnDay(all(a, other), other, '2026-12-03', feeds).items.find((i) => i.kind === 'category');
  close(late.target.value, 2.5);
  close(late.feeds[0].min.value, 1.5);
  assert.equal(validateCategoryItem(late, feeds).valid, true);
});

test('Teilmengen einer kleineren Position werden mitverkleinert und passen in die Menge', () => {
  const b = ration('b', '2026-12-01', [feed('g2', 'gras2', dm(12)), feed('n2', 'af', dm(4))], { transitionDays: 4 });
  b.sequence.steps = [load('n2', { type: 'range', minFmKg: 100, maxFmKg: 200 }), load('g2'), { ...load('n2', { type: 'remainder' }), id: 'rest' }];
  const a = ration('a', '2026-10-01', [feed('g1', 'gras2', dm(12))]);
  const r = rationOnDay(all(a, b), b, '2026-12-01', feeds);
  assert.deepEqual(r.sequence.steps[0].quantity, { type: 'range', minFmKg: 20, maxFmKg: 40 });
  assert.deepEqual(b.sequence.steps[0].quantity, { type: 'range', minFmKg: 100, maxFmKg: 200 }, 'B bleibt unverändert');
});

test('Mitgefütterte Gruppe behält ihre Menge aus B; war die Hauptgruppe in A nur mitgefüttert, zählt ihre eigene Menge', () => {
  const b = B({ coGroups: [{ groupId: 'k', dmKgPerAnimal: 5, canFeedAlone: true }] });
  const r = feedingRation(all(A(), b), 'k', '2026-12-02', feeds);
  const t = groupTargets(r, feeds, [{ groupId: 'g', animalCount: 60, refusalAllowance: 0 }, { groupId: 'k', animalCount: 10, refusalAllowance: 0 }], 24);
  close(t.groups[1].targetDmKg, 50, 1e-6);
  const shared = { ...A(), groupId: 'other', coGroups: [{ groupId: 'g', dmKgPerAnimal: 8.5, canFeedAlone: true }] };
  close(byFeed(rationOnDay(all(shared, B()), B(), '2026-12-02', feeds)).ps, 0.6 * 2);
});

test('Beginnt B mitten im Übergang von A, geht es von der zuletzt gefütterten Mischung aus', () => {
  const zero = ration('z', '2026-09-01', [feed('g0', 'gras2', dm(6))]);
  const a = ration('a', '2026-11-30', [feed('g1', 'gras2', dm(10))], { transitionDays: 3 });
  const b = ration('b', '2026-12-01', [feed('g2', 'gras2', dm(12))], { transitionDays: 1 });
  // A am 30.11.: 25 % → 7 kg; B am 01.12.: Mitte zwischen 7 und 12
  close(byFeed(rationOnDay(all(zero, a, b), b, '2026-12-01', feeds)).gras2, 9.5);
});

test('Lässt sich die vorherige Ration nicht rechnen, gilt B voll und der Übergang ist als fehlgeschlagen markiert', () => {
  const a = ration('a', '2026-10-01', [feed('x', '@mix:leer', dm(10))]);
  const r = rationOnDay(all(a, B()), B(), '2026-12-01', feeds);
  assert.deepEqual(r.items, B().items);
  assert.equal(r.transition.failed, true);
});

test('Fütterung speichert Anteil und beide Rationen; zum Korrigieren entsteht dieselbe Mischung, auch nach Ende des Übergangs', () => {
  const rations = all(A(), B());
  const r = rationOnDay(rations, rations.b, '2026-12-02', feeds);
  let n = 0;
  const payload = buildManualFeedingPayload({ ration: r, feedsById: feeds, setup: { animalCount: 60, refusalAllowance: 0, hours: 24 }, amounts: { 's-g2': 2000, 'step:from:p1': 500 }, completedAt: '2026-12-02T06:00:00.000Z', newId: () => `id${++n}` });
  assert.equal(payload.rationId, 'b');
  assert.deepEqual(payload.transition, { day: 2, days: 4, share: 0.4, fromRationId: 'a', fromRationName: 'A' });
  const stopped = all({ ...A(), archived: true }, B({ transitionDays: undefined }));
  const again = rationOfFeeding(stopped, payload, feeds);
  assert.deepEqual(again.items, r.items);
  assert.deepEqual(again.sequence, r.sequence);
  // Fütterungen aus 0.111 bis 0.113 ohne gespeicherte Mischung: neu gemischt, ohne die vorherige Ration nicht möglich
  const { fed, ...old } = payload;
  assert.deepEqual(rationOfFeeding(stopped, old, feeds).items, r.items);
  assert.equal(rationOfFeeding(all(B()), old, feeds), undefined);
  assert.equal(rationOfFeeding(rations, { rationId: 'b' }, feeds), rations.b);
});

test('Prüfung: ganze Tage von 0 bis 60', () => {
  const groups = { g: { id: 'g', name: 'G' } };
  const texts = (days) => rationProblems(B({ transitionDays: days }), feeds, groups).map((p) => `${p.section}: ${p.text}`);
  assert.deepEqual([undefined, 0, 4, 60].flatMap(texts), []);
  for (const bad of [-1, 2.5, 61, NaN]) assert.deepEqual(texts(bad), ['base: Der Übergang muss zwischen 0 und 60 ganzen Tagen liegen.']);
});

test('Eine Kopie übernimmt den Übergang nicht', () => {
  assert.equal('transitionDays' in copyRation(B(), { id: 'c', name: 'C', validFrom: '2027-01-01' }), false);
});

test('Im Übergang werden Futtermittel beider Rationen gefüttert, auch für die TS-Erinnerung', () => {
  const rations = all(A(), B());
  assert.deepEqual(rationsInUse(rations, 'g', '2026-12-04').map((r) => r.id), ['b', 'a']);
  assert.deepEqual(rationsInUse(rations, 'g', '2026-12-05').map((r) => r.id), ['b']);
  const master = /** @type {any} */ ({ ration: rations, feedGroup: { g: { id: 'g', name: 'G', animalCount: 60 } }, feed: { ...feeds, ps: { ...feeds.ps, dmIntervalDays: 7 } } });
  assert.deepEqual(dmReminders({ events: [], master, today: '2026-12-04' }).map((d) => d.feedId), ['ps']);
  assert.deepEqual(dmReminders({ events: [], master, today: '2026-12-05' }), []);
});

test('Übergang im Übergang: Auch die Ration davor wird noch gefüttert und zählt für die TS-Erinnerung', () => {
  const b = B();
  const c = ration('c', '2026-12-03', [feed('g3', 'gras2', dm(9)), feed('k3', 'af', dm(3))], { transitionDays: 3 });
  const rations = all(A(), b, c);
  // Pressschnitzel stehen nur in A, sind am 03.12. aber noch in der Mischung
  assert.ok(byFeed(rationOnDay(rations, c, '2026-12-03', feeds)).ps > 0);
  assert.deepEqual(rationsInUse(rations, 'g', '2026-12-03').map((r) => r.id), ['c', 'b', 'a']);
  assert.deepEqual(rationsInUse(rations, 'g', '2026-12-06').map((r) => r.id), ['c']);
});

test('Referenzration: Summe der Mischung liegt in TM zwischen A und B', () => {
  const a = { ...lactatingRation(), id: 'a', validFrom: '2026-01-01' };
  const b = { ...structuredClone(a), id: 'b', validFrom: '2026-12-01', transitionDays: 4 };
  b.items[1].amount.value *= 1.1;
  const sum = (r) => feedingTargets(r, feeds, { animalCount: 60 }).totalDmKg;
  close(sum(rationOnDay(all(a, b), b, '2026-12-03', feeds)), 0.4 * sum(a) + 0.6 * sum(b), 1e-6);
});

test('Hinweis: Tag und Anteil; Beenden nur, wo es angeboten wird', () => {
  const t = { day: 2, days: 4, share: 0.4, fromRationId: 'a', fromRationName: 'Alt' };
  assert.match(renderTransition(t), /Übergang Tag 2 von 4: 40\u00a0% neue Ration/);
  assert.ok(!renderTransition(t).includes('transition-end'));
  assert.match(renderTransition(t, true), /data-action="transition-end"/);
  assert.match(renderTransition({ ...t, failed: true }, true), /Kein Übergang möglich/);
  assert.equal(renderTransition(undefined), '');
});

test('rampDays: Verbrauch ändert sich je Tag, der letzte Wert gilt weiter', () => {
  close(rampDays(100, [10, 20, 40], 0.5), 0.5 + 1 + (100 - 5 - 20) / 40);
  close(rampDays(3, [10, 20, 40], 0.5), 0.3);
  assert.equal(rampDays(100, [10, 5, 0], 1), null);
  close(rampDays(12, [10, 5, 0], 1), 1.4);
  close(rampDays(40, [0, 0, 20], 1), 4);
});

test('Reichweite im Übergang: Tag für Tag statt nach dem letzten Verbrauch', () => {
  const master = /** @type {any} */ ({ ration: all(A(), B()), feedGroup: { g: { id: 'g', name: 'G', animalCount: 10 } }, feed: feeds, storage: {}, feedCategory: {}, device: {} });
  const s = (feedId, dmKg, use) => ({ remainingDmKg: dmKg, remainingFmKg: dmKg / feeds[feedId].dmFraction, usePerDayFmKg: use, usePerDayDmKg: use * feeds[feedId].dmFraction });
  const stock = /** @type {any} */ ({ feeds: { gras2: s('gras2', 10000, 350), ps: s('ps', 100, 180), af: s('af', 300, 34), fhk: s('fhk', 5, 0) }, batches: {}, storages: {} });
  // 01.12. 00:00 Uhr Ortszeit; bisher verbraucht: nur A
  const r = Object.fromEntries(feedRanges({ stock, master, today: '2026-12-01', asOf: '2026-11-30T23:00:00.000Z' }).map((x) => [x.feedId, x]));
  // Pressschnitzel: 32, 24, 16, 8 kg TM = 80, dann 0 → 100 kg reichen über den Übergang
  assert.equal(r.ps.daysLeft, null);
  assert.deepEqual([r.ps.transition.fullFrom, r.ps.transition.afterPerDayFmKg], ['2026-12-05', 0]);
  close(r.ps.perDayDmKg, 32, 1e-6);
  // Neu: 0,1 + 0,2 + 0,3 + 0,4 = 1 kg TM in 4 Tagen, dann 0,5 je Tag
  close(r.fhk.daysLeft, 4 + 4 / 0.5, 1e-6);
  // Unverändert: weiter der tatsächliche Verbrauch
  assert.equal(r.af.basis, 'actual');
  assert.equal(r.af.transition, undefined);
  // Nach dem Übergang wieder wie sonst
  const after = feedRanges({ stock, master, today: '2026-12-05', asOf: '2026-12-04T23:00:00.000Z' }).find((x) => x.feedId === 'gras2');
  assert.equal(after?.basis, 'actual');
});

test('Aufgeteilter Vorgänger: Futter nur aus A folgt auf den Schritt, der in A direkt davor steht', () => {
  const split = () => [{ ...load('g', { type: 'range', minFmKg: 500, maxFmKg: 700 }), id: 's1' }, load('f'), { ...load('g', { type: 'remainder' }), id: 's3' }];
  const a = ration('a', '2026-10-01', [feed('g', 'gras2', dm(10)), feed('f', 'fhk', dm(0.05)), feed('p', 'ps', dm(4)), feed('k', 'af', dm(3))]);
  a.sequence.steps = [...split(), load('p'), load('k')];
  const b = ration('b', '2026-12-01', [feed('g', 'gras2', dm(10)), feed('f', 'fhk', dm(0.05)), feed('k', 'af', dm(3))], { transitionDays: 4 });
  b.sequence.steps = [...split(), load('k')];
  assert.deepEqual(mixRations(a, b, 0.2, feeds).ration.sequence.steps.map((s) => s.id), ['s1', 's-f', 's3', 'step:from:p', 's-k']);
});

test('Reichweite nach einem Rationswechsel: 7 Tage mit der neuen Ration, nur bei geänderter Menge und nur für diese Gruppe', async () => {
  const at = (/** @type {number} */ d, h = 6) => new Date(Date.UTC(2026, 11, d, h)).toISOString();
  let n = 0;
  const e = (/** @type {any} */ type, /** @type {string} */ when, /** @type {any} */ payload) => makeEvent({ id: `e${String(++n).padStart(3, '0')}`, type, deviceId: 'd', occurredAt: when, recordedAt: when, payload });
  const save = (/** @type {any} */ before, /** @type {any} */ after, /** @type {string} */ when) => e('masterdata.changed', when, masterDataChange({ entity: 'ration', before, after }));
  const a = ration('a', '2026-10-01', [feed('g1', 'gras2', dm(10)), feed('p1', 'ps', dm(4)), feed('k1', 'af', dm(3))]);
  const b = ration('b', '2026-12-10', [feed('g1', 'gras2', dm(14)), feed('k1', 'af', dm(3))]);
  const other = { ...ration('o', '2026-10-01', [feed('g9', 'gras2', dm(5))]), groupId: 'h' };
  const master = (/** @type {any[]} */ ...rs) => /** @type {any} */ ({ ration: all(...rs), feedGroup: { g: { id: 'g', name: 'G', animalCount: 10 }, h: { id: 'h', name: 'H', animalCount: 10 } }, feed: feeds, storage: {}, feedCategory: {}, device: {} });
  const fed = (/** @type {any} */ r, /** @type {number} */ d, factor = 1) => e('feeding.completed', at(d), { groupId: r.groupId, groupName: r.groupId, hours: 24, totals: {}, items: r.items.map((/** @type {any} */ i) => ({ itemId: i.id, feedId: i.feedId })),
    steps: r.items.map((/** @type {any} */ i) => ({ stepId: i.id, itemId: i.id, kind: 'load', readings: [{ id: `r${++n}`, fmKg: (i.amount.value * 10 * factor) / feeds[i.feedId].dmFraction, dmKg: i.amount.value * 10 * factor }] })) });
  const stored = ['gras2', 'ps', 'af'].map((f) => e('batch.stored', '2026-09-01T06:00:00.000Z', { feedId: f, storageId: 's', fmKg: 100000 }));
  const days = (/** @type {number} */ from, /** @type {number} */ to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  // Gruppe h frisst 20 % mehr als geplant: Das bleibt so stehen
  const events = [...stored, save(undefined, a, '2026-09-30T06:00:00.000Z'), save(undefined, other, '2026-09-30T06:00:00.000Z'), save(undefined, b, at(9, 15)),
    ...days(1, 9).map((d) => fed(a, d)), ...days(10, 20).map((d) => fed(b, d)), ...days(1, 20).map((d) => fed(other, d, 1.2))];
  const ranges = (/** @type {any[]} */ list, /** @type {any} */ m, /** @type {number} */ d) => {
    const seen = list.filter((x) => x.recordedAt <= at(d, 8));
    const stock = computeStock(seen, { feeds, storages: {}, asOf: at(d, 8) });
    return Object.fromEntries(feedRanges({ stock, master: m, today: at(d).slice(0, 10), asOf: at(d, 8), events: seen }).map((x) => [x.feedId, x]));
  };
  const m = master(a, b, other);
  assert.equal(ranges(events, m, 9).gras2.basis, 'actual');
  for (const d of [10, 13, 16]) {
    const r = ranges(events, m, d);
    close(r.gras2.perDayDmKg, 140 + 60, 1e-6);
    assert.equal(r.gras2.rationChange?.until, '2026-12-17');
    assert.equal(r.ps, undefined, 'nicht mehr in der Ration');
    assert.equal(r.af.basis, 'actual', 'Menge unverändert');
  }
  const later = ranges(events, m, 17).gras2;
  assert.deepEqual([later.basis, later.rationChange], ['actual', undefined]);
  close(later.perDayDmKg, 200, 1e-6);

  // Menge in derselben Ration geändert
  const more = { ...a, items: [feed('g1', 'gras2', dm(12)), ...a.items.slice(1)] };
  const edited = [...events.filter((x) => x.payload.entityId !== 'b' && x.occurredAt <= at(9, 23)), save(a, more, at(9, 15)), ...days(10, 12).map((d) => fed(more, d)), ...days(10, 12).map((d) => fed(other, d, 1.2))];
  close(ranges(edited, master(more, other), 12).gras2.perDayDmKg, 120 + 60, 1e-6);
  assert.equal(ranges(edited, master(more, other), 12).ps.basis, 'actual');
  // Erste Ration der Gruppe: Es zählt der Verbrauch
  const first = [...stored, save(undefined, { ...b, validFrom: '2026-12-01' }, at(10, 5)), ...days(10, 12).map((d) => fed(b, d))];
  assert.equal(ranges(first, master({ ...b, validFrom: '2026-12-01' }), 12).gras2.basis, 'actual');

  const { renderRangeDetail } = await import('../src/app/range-view.js');
  const html = renderRangeDetail(ranges(events, m, 13).gras2, { name: 'Gras', usage: null, plannedText: 'B' });
  assert.match(html, /Die Ration hat sich in den letzten Tagen geändert.*Ab 17\.12\.\d* zählt wieder der tatsächliche Verbrauch/s);
});
