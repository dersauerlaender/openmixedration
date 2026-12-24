// Weide wirkt auf die Mischration: gleichmäßig, je Futtermittel, zwischen zwei Rationen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPasture, buildManualFeedingPayload, feedingRation, feedingTargets, groupTargets, itemFeedType, pastureFactorSum, rationOfFeeding, rationPerAnimal, rationsInUse, rationsUsingFeed,
  stepTargets, suggestedPastureFactors, suggestedPastureIntake, validateFeed, validatePastureEffect,
} from '../src/core/index.js';
import { feeds as base } from './fixtures.js';
import { renderPastureEffect, renderPastureNote } from '../src/app/pasture-view.js';

const close = (actual, expected, eps = 1e-9) => assert.ok(Math.abs(actual - expected) <= eps, `erwartet ${expected}, erhalten ${actual}`);
const feeds = { ...base, gras2: { ...base.gras2, feedType: 'grass' }, gras3: { ...base.gras3, feedType: 'grass' }, af: { ...base.af, feedType: 'protein' }, ps: { ...base.ps, feedType: 'maize' }, fhk: { ...base.fhk, feedType: 'mineral' } };
const dm = (value) => ({ value, basis: 'dm', per: 'animal' });
const feed = (id, feedId, amount) => ({ kind: 'feed', id, feedId, amount });
const load = (itemId, quantity = { type: 'fixed' }) => ({ kind: 'load', id: `s-${itemId}`, itemId, quantity });
/** Gras 12, Pressschnitzel 3, Eiweiß 3, Mineral 0,2 kg TM je Tier = 18,2 */
const ration = (effect, intake = 6, extra = {}) => ({
  id: 'r', groupId: 'g', name: 'R', validFrom: '2026-01-01', refusalAllowance: 0,
  items: [feed('g', 'gras2', dm(12)), feed('p', 'ps', dm(3)), feed('k', 'af', dm(3)), feed('m', 'fhk', dm(0.2))],
  sequence: { free: false, timing: false, steps: ['g', 'p', 'k', 'm'].map((i) => load(i)) },
  pasture: intake ? [{ groupId: 'g', hoursPerDay: intake, quality: 'medium', dmKgPerAnimal: intake }] : undefined, pastureEffect: effect, ...extra,
});
const byItem = (r) => Object.fromEntries(rationPerAnimal(r, feeds).map((x) => [x.itemId, x.dmKg]));

test('Ohne Weide, ohne Wirkung oder ausgeschaltet bleibt die Ration unverändert', () => {
  for (const r of [ration(undefined), ration({ mode: 'off' }), ration({ mode: 'even' }, 0)]) assert.equal(applyPasture(r, feeds), r);
});

test('Gleichmäßig: Mineralfutter behält seine Menge, alles andere wird im gleichen Verhältnis kleiner', () => {
  const r = applyPasture(ration({ mode: 'even' }), feeds);
  const x = byItem(r);
  close(x.g, 12 * (12 / 18));
  close(x.p, 2);
  close(x.k, 2);
  close(x.m, 0.2);
  close(r.pastureApplied.beforeDmKg, 18.2);
  close(r.pastureApplied.afterDmKg, 12.2);
  close(byItem(applyPasture(ration({ mode: 'even', perKg: 0.5 }), feeds)).p, 2.5);
});

test('Mineralfutter „je 1000 kg Mischung“ behält ebenfalls seine Menge', () => {
  const r = ration({ mode: 'even' });
  r.items[3] = feed('m', 'fhk', { value: 5, basis: 'fm', per: 'mix1000' });
  close(byItem(applyPasture(r, feeds)).m, byItem(r).m);
});

test('Je Futtermittel: jede Position um Faktor × Aufnahme, was auf 0 fällt, entfällt samt Ladeschritt', () => {
  const r = applyPasture(ration({ mode: 'feeds', factors: { g: 0.7, k: 0.5 } }), feeds);
  const x = byItem(r);
  close(x.g, 12 - 4.2);
  close(x.p, 3);
  assert.equal(x.k, undefined);
  assert.deepEqual(r.sequence.steps.map((s) => s.itemId), ['g', 'p', 'm']);
  assert.doesNotThrow(() => stepTargets(r, feedingTargets(r, feeds, { animalCount: 60 })));
});

test('Zwischen zwei Rationen: linear nach der Aufnahme, ab voller Weide gilt die zweite', () => {
  const full = { items: [feed('g', 'gras2', dm(4)), feed('p', 'ps', dm(3)), feed('m', 'fhk', dm(0.2)), feed('h', 'stroh', dm(1))], sequence: { free: false, timing: false, steps: ['h', 'g', 'p', 'm'].map((i) => load(i)) } };
  const at = (intake) => applyPasture(ration({ mode: 'between', fullDmKg: 12, full }, intake), feeds);
  const half = at(6);
  const sum = Object.values(byItem(half)).reduce((s, x) => s + x, 0);
  close(byItem(half).g, 8);
  close(byItem(half).h, 0.5);
  close(byItem(half)['from:k'], 1.5);
  close(half.pastureApplied.share, 0.5);
  close(sum, (18.2 + 8.2) / 2);
  close(byItem(at(3)).g, 10);
  for (const w of [12, 15]) assert.deepEqual(at(w).items, full.items);
  assert.equal(at(12).refusalAllowance, 0);
  assert.equal(applyPasture(ration({ mode: 'between', fullDmKg: 12 }), feeds).pastureApplied.failed, true);
});

test('Ersetzt die Weide die ganze Mischung, bleibt die Ration stehen und ist als nicht gerechnet markiert', () => {
  const r = ration({ mode: 'even' }, 20);
  r.items = r.items.slice(0, 3);
  r.sequence.steps = r.sequence.steps.slice(0, 3);
  const x = applyPasture(r, feeds);
  assert.equal(x.pastureApplied.failed, true);
  assert.deepEqual(x.items, r.items);
});

test('Mitgefütterte Gruppe: gleiche Zusammensetzung, eigene Menge, gekürzt nur durch ihre eigene Weide', () => {
  const co = { coGroups: [{ groupId: 'k', dmKgPerAnimal: 5, canFeedAlone: true }] };
  const target = (r) => groupTargets(applyPasture(r, feeds), feeds, [{ groupId: 'g', animalCount: 1, refusalAllowance: 0 }, { groupId: 'k', animalCount: 1, refusalAllowance: 0 }], 24).groups.map((g) => g.targetDmKg);
  const a = target(ration({ mode: 'even' }, 6, co));
  close(a[0], 12.2, 1e-6);
  close(a[1], 5, 1e-6);
  const own = ration({ mode: 'even' }, 6, co);
  own.pasture.push({ groupId: 'k', hoursPerDay: 2, quality: 'medium', dmKgPerAnimal: 2 });
  close(target(own)[1], 3, 1e-6);
  own.pasture.shift();
  close(target(own)[0], 18.2, 1e-6);
  // Ältere Rationen ohne eigene Menge: weiter so viel wie die Hauptgruppe ohne Weide
  close(target(ration({ mode: 'even' }, 6, { groupIds: ['g', 'k'] }))[1], 18.2, 1e-6);
});

test('Bereiche der Beladereihenfolge werden mitverkleinert', () => {
  const r = ration({ mode: 'feeds', factors: { g: 1 } });
  r.sequence.steps = [load('g', { type: 'range', minFmKg: 400, maxFmKg: 600 }), load('p'), { ...load('g', { type: 'remainder' }), id: 'rest' }, load('k'), load('m')];
  assert.deepEqual(applyPasture(r, feeds).sequence.steps[0].quantity, { type: 'range', minFmKg: 200, maxFmKg: 300 });
});

test('Vorschlagswerte nach Futterart; mehrere Grassilagen teilen sich den Wert nach Menge', () => {
  const r = ration({ mode: 'feeds' });
  r.items.push(feed('g3', 'gras3', dm(4)), feed('s', 'stroh', dm(1)));
  const s = suggestedPastureFactors(r, feeds);
  assert.deepEqual(s.factors, { g: 0.6, p: 0, k: 0.2, m: 0, g3: 0.2, s: 0 });
  assert.deepEqual(s.unknown, ['s']);
  close(pastureFactorSum({ ...r, pastureEffect: { mode: 'feeds', factors: s.factors } }), 1);
  assert.equal(itemFeedType({ kind: 'category', feeds: [{ feedId: 'gras2' }, { feedId: 'gras3' }] }, feeds), 'grass');
  assert.equal(itemFeedType({ kind: 'category', feeds: [{ feedId: 'gras2' }, { feedId: 'ps' }] }, feeds), undefined);
});

test('Vorschlag der Aufnahme: Stunden × Aufwuchs, höchstens 16 kg', () => {
  assert.deepEqual([suggestedPastureIntake(6, 'low'), suggestedPastureIntake(6, 'medium'), suggestedPastureIntake(6, 'high'), suggestedPastureIntake(20, 'medium'), suggestedPastureIntake(NaN, 'low')], [3, 6, 9, 16, null]);
});

test('Weide und Übergang: beide Rationen mit ihrer eigenen Weide, dann gemischt', () => {
  const a = { ...ration(undefined, 0), id: 'a' };
  const b = { ...ration({ mode: 'even' }), id: 'b', validFrom: '2026-12-01', transitionDays: 1 };
  const r = feedingRation({ a, b }, 'g', '2026-12-01', feeds);
  close(Object.values(byItem(r)).reduce((s, x) => s + x, 0), (18.2 + 12.2) / 2);
  assert.equal(r.pastureApplied.dmKg, 6);
});

test('Fütterung speichert die gerechnete Ration: Korrigieren geht auch, wenn die Weide inzwischen anders ist', () => {
  const r = applyPasture(ration({ mode: 'feeds', factors: { k: 0.5 } }), feeds);
  let n = 0;
  const payload = buildManualFeedingPayload({ ration: r, feedsById: feeds, setup: { animalCount: 60, refusalAllowance: 0, hours: 24 }, amounts: { 's-g': 2000 }, completedAt: '2026-05-02T06:00:00.000Z', newId: () => `id${++n}` });
  assert.equal(payload.pasture.dmKg, 6);
  const again = rationOfFeeding({ r: ration({ mode: 'even' }, 9) }, payload, feeds);
  assert.deepEqual(again.items, r.items);
  assert.deepEqual(again.sequence, r.sequence);
});

test('Futter der Ration bei voller Weide gilt als benutzt (Archivieren, TS-Erinnerung)', () => {
  const r = ration({ mode: 'between', fullDmKg: 12, full: { items: [feed('h', 'stroh', dm(1))], sequence: { steps: [load('h')] } } });
  assert.equal(rationsUsingFeed({ r }, 'stroh').length, 1);
  assert.equal(rationsInUse({ r }, 'g', '2026-06-01').length, 2);
  assert.equal(rationsInUse({ r: { ...r, pasture: undefined } }, 'g', '2026-06-01').length, 1);
});

test('Prüfung der Angaben', () => {
  const groups = { g: { id: 'g', name: 'G' } };
  const check = (effect, intake = 6) => validatePastureEffect(ration(effect, intake), feeds, groups);
  for (const good of [undefined, { mode: 'off' }, { mode: 'even' }, { mode: 'even', perKg: 1.2 }, { mode: 'feeds', factors: { g: 0.8 } }]) assert.deepEqual(check(good), []);
  assert.deepEqual(check({ mode: 'between' }, 0), [], 'ohne Weide-Angabe zählt nichts');
  assert.match(check({ mode: 'even', perKg: 0 }).join(), /mehr als 0/);
  assert.match(check({ mode: 'feeds', factors: { g: 3 } }).join(), /zwischen 0 und 2/);
  assert.match(check({ mode: 'feeds', factors: {} }).join(), /mindestens ein/);
  assert.equal(check({ mode: 'between' }).length, 2);
  assert.match(check({ mode: 'between', fullDmKg: 12, full: { items: [feed('g', 'gras2', dm(0))], sequence: { steps: [] } } }).join(), /Ration bei voller Weide: Gras 2\. Schnitt/);
  assert.match(validateFeed({ id: 'x', name: 'X', dmFraction: 0.5, feedType: 'quatsch' }, {}).join(), /Futterart/);
});

test('Hinweis: Mischung vorher und nachher, Warnung bei mehr als der Hälfte, „Weide ändern“ nur mit Ration', () => {
  const a = { mode: 'even', dmKg: 6, beforeDmKg: 18.2, afterDmKg: 12.2 };
  assert.match(renderPastureNote(a), /Weide 6 kg TM je Tier: Mischung 18,2 → 12,2 kg TM \(−33(,0)?\u00a0%\)/);
  assert.ok(!renderPastureNote(a).includes('pasture-edit'));
  assert.match(renderPastureNote(a, 'r'), /data-action="pasture-edit" data-id="r"/);
  assert.match(renderPastureNote({ ...a, afterDmKg: 8 }), /langsam anweiden/);
  assert.match(renderPastureNote({ mode: 'even', dmKg: 6, failed: true }), /ohne Kürzung/);
  assert.match(renderPastureNote(undefined, 'r'), /ändert die Mischung nicht/);
  assert.equal(renderPastureNote(undefined), '');
});

test('Wirkung in der Ration: ohne Weide-Angabe nichts, je Futtermittel mit Summe und Feldern', () => {
  const master = { feed: feeds, feedCategory: {}, feedGroup: {} };
  assert.equal(renderPastureEffect(ration({ mode: 'even' }, 0), master), '');
  const html = renderPastureEffect(ration({ mode: 'feeds', factors: { g: 0.8, k: 0.2 } }), master);
  assert.match(html, /Zusammen 1 kg TM/);
  assert.match(html, /data-bind="pastureEffect\.factors\.g"/);
  assert.match(renderPastureEffect(ration({ mode: 'between', fullDmKg: 12 }), master), /Ration bei voller Weide eintragen/);
  assert.match(renderPastureEffect(ration(undefined), master), /value="off" selected/);
});
