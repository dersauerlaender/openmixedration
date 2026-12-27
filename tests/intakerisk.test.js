// Mehr oder weniger Futteraufnahme (erfundene Futterwerte)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveNutrients, intakeRisk, rationNutrition, rationPerAnimal, withIntake } from '../src/core/index.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const eff = (values) => effectiveNutrients(/** @type {any} */ ({ source: 'table', table: 'T', entryId: '1', name: 'X', values }), []);
const part = (key, dmKg, values) => /** @type {any} */ ({ key, name: key, dmKg, nutrients: values && eff(values) });
const gras = { ash: 95, cp: 150, ge: 18.6, omd: 74, me: 10.5, sidP: 82, rmd: 3, andfom: 470, passageRate: 2.6, starch: 0, sugar: 40 };
const schrot = { ash: 80, cp: 200, ge: 18.4, omd: 84, me: 12.6, sidP: 125, rmd: 1, andfom: 220, passageRate: 3.5, starch: 330, sugar: 60 };
const cow = { bodyMassKg: 650, fatPercent: 4.4, proteinPercent: 3.6, assumed: false };
const mix = () => [part('gras', 15, gras), part('schrot', 3, schrot)];
const station = () => [part('mlf', 4, schrot)];

test('Nur der Trog ändert sich, in gleicher Mischung; mehr Futter gibt mehr Milch, je kg etwas weniger', () => {
  const r = /** @type {any} */ (intakeRisk(mix(), station(), cow));
  near(r.dmKg, 22);
  assert.deepEqual(r.cases.map((c) => c.deltaKg), [-2, -1, 1, 2]);
  const plus = /** @type {any} */ (rationNutrition([part('gras', (15 * 19) / 18, gras), part('schrot', (3 * 19) / 18, schrot), ...station()], { cow, lactating: true }));
  near(plus.dmKg, 23);
  near(r.cases[2].milkKg, plus.milk.kg);
  const milk = [r.cases[0], r.cases[1], r, r.cases[2], r.cases[3]].map((c) => c.milkKg);
  for (let i = 1; i < 5; i++) assert.ok(milk[i] > milk[i - 1]);
  assert.ok(milk[4] - milk[3] < milk[1] - milk[0]);
});

test('Dasselbe Futter am Trog und an der Station: nur der Teil am Trog ändert sich', () => {
  const same = /** @type {any} */ (intakeRisk([part('gras', 15, gras), part('mlf', 3, schrot)], station(), cow));
  near(same.cases[0].milkKg, /** @type {any} */ (intakeRisk(mix(), station(), cow)).cases[0].milkKg);
});

test('Ohne Futter am Trog oder ohne Milchschätzung nichts; weniger als nichts wird nicht gerechnet', () => {
  assert.equal(intakeRisk([], station(), cow), null);
  assert.equal(intakeRisk([part('gras', 15, undefined)], station(), cow), null);
  assert.deepEqual(intakeRisk([part('gras', 1.5, gras)], [part('mlf', 14, schrot)], cow)?.cases.map((c) => c.deltaKg), [-1, 1, 2]);
});

test('Mengen für eine andere Futteraufnahme: gleiche Mischung, gerundet, Kategorie und Teilmengen gehen mit, Zufütterung bleibt', () => {
  const feeds = /** @type {any} */ ({ gras: { id: 'gras', dmFraction: 0.3 }, heu: { id: 'heu', dmFraction: 0.86 }, min: { id: 'min', dmFraction: 1 }, salz: { id: 'salz', dmFraction: 1 } });
  const ration = /** @type {any} */ ({ id: 'r', groupId: 'a', items: [
    { id: 'i1', kind: 'feed', feedId: 'gras', amount: { value: 3000, basis: 'fm', per: 'group', referenceAnimalCount: 60 } },
    { id: 'i2', kind: 'category', categoryId: 'k', target: { value: 4.85, basis: 'dm', per: 'animal' }, feeds: [{ feedId: 'heu', min: { value: 1, basis: 'dm', per: 'animal' } }] },
    { id: 'i3', kind: 'feed', feedId: 'min', amount: { value: 0.15, basis: 'fm', per: 'animal' } },
    { id: 'i4', kind: 'feed', feedId: 'salz', amount: { value: 1, basis: 'fm', per: 'mix1000' } }],
  sequence: { steps: [{ id: 's1', kind: 'load', itemId: 'i1', quantity: { type: 'fixed', fmKg: 1000 } }] },
  supplements: [{ id: 'z', groupId: 'a', feedId: 'min', mode: 'station', amount: { value: 4, basis: 'fm', per: 'animal' } }] });
  const total = (r) => rationPerAnimal(r, feeds).reduce((s, x) => s + x.dmKg, 0);
  const next = withIntake(ration, total(ration), 1);
  near(total(next), total(ration) + 1, 0.02);
  const k = (total(ration) + 1) / total(ration);
  assert.equal(next.items[0].amount.value, Math.round(3000 * k));
  assert.equal(next.items[2].amount.value, Math.round(150 * k) / 1000);
  near(next.items[1].feeds[0].min.value, k, 0.005);
  assert.equal(next.items[3], ration.items[3]);
  near(next.sequence.steps[0].quantity.fmKg, 1000 * k, 1e-9);
  assert.equal(next.supplements, ration.supplements);
  assert.equal(ration.items[0].amount.value, 3000);
  assert.equal(withIntake(ration, total(ration), 0), ration);
  assert.equal(withIntake(ration, 1, -2), ration);
});
