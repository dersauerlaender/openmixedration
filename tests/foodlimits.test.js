// Übliche Höchstmengen je Futter: Zuordnung, eigene Werte aus den Einstellungen, Mengen in kg FM und % der TM
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyCaps, FOOD_LIMITS, foodLimitChanges, foodLimitsOf, limitedKg, limitHint, usualMaxPercent, validateFoodLimits } from '../src/core/index.js';

const idsOf = (/** @type {string} */ name) => FOOD_LIMITS.filter((l) => l.re.test(name)).map((l) => l.id);
const rowsOf = (/** @type {readonly any[]} */ list) => Object.fromEntries(list.map((l) => [l.id, { maxFmKg: l.maxFmKg, maxDmPercent: l.maxDmPercent, maxPercent: l.maxPercent }]));

test('Zuordnung nach dem Namen, ohne Verwechslungen', () => {
  const cases = { 'Rübenpressschnitzel': ['pressedPulp'], 'Pressschnitzel 26': ['pressedPulp'], 'Biertreber, gepresst': ['brewersGrains'], 'Kartoffelpülpe': ['potatoPulp'], Kartoffeln: ['potatoes'], 'Futterrrübe': ['beets'], 'Zuckerrüben': ['beets'], 'Zuckerrübenvinasse': [], 'Zuckerrübenblatt-Silage': [],
    'Melasse, Zuckerrohr': ['molasses'], Melasseschnitzel: ['driedPulp'], 'Stroh, Gerste': ['straw'], 'Möhrentrester': ['carrotPulp'], Sojabohne: ['soybeans'], Sojabohnenschalen: ['soyHulls'], 'Sojaextraktionsschrot unbehandelt': ['soyMeal'], Sonnenblumenpresskuchen: ['sunflowerCake'],
    'Getreide-Dünnschlempe': ['rawStillage'], Ackerbohnenschalen: [], Weizenkleberfutter: ['wheatGluten'], 'Maiskolben mit Lieschen': ['wetMaize'], 'Maissilage, Verdaulichkeit hoch': [] };
  for (const [name, ids] of Object.entries(cases)) assert.deepEqual(idsOf(name), ids, name);
});

test('Jede Vorgabe hat eine Quelle, ohne Quelle keine Zahl', () => {
  assert.equal(new Set(FOOD_LIMITS.map((l) => l.id)).size, FOOD_LIMITS.length);
  for (const l of FOOD_LIMITS) assert.equal(!!l.source, [l.maxFmKg, l.maxDmPercent, l.maxPercent].some((x) => x !== undefined), l.id);
});

test('Eigene Werte: nur Abweichungen werden gespeichert, leer heißt keine Grenze, Vorgabe stellt zurück', () => {
  const rows = rowsOf(FOOD_LIMITS);
  assert.ok(Object.values(foodLimitChanges(rows)).every((x) => x === undefined));
  rows.brewersGrains = { ...rows.brewersGrains, maxFmKg: 15 };
  rows.maize = { ...rows.maize, maxPercent: NaN };
  rows.citrusPulp = { ...rows.citrusPulp, maxFmKg: 2 };
  const changes = foodLimitChanges(rows);
  assert.deepEqual(Object.fromEntries(Object.entries(changes).filter(([, x]) => x)), { maize: { maxPercent: null }, brewersGrains: { maxFmKg: 15 }, citrusPulp: { maxFmKg: 2 } });
  const own = foodLimitsOf({ setting: { foodLimits: { id: 'foodLimits', ...changes } } });
  const of = (/** @type {string} */ id) => own.find((l) => l.id === id);
  assert.deepEqual([of('brewersGrains')?.maxFmKg, of('brewersGrains')?.maxDmPercent, of('brewersGrains')?.changed], [15, 15, true]);
  assert.equal(usualMaxPercent('Körnermais', own), undefined);
  assert.equal(limitHint('Biertreber', own), 'bis 15 kg FM oder 15 % der TM');
  assert.deepEqual(own.filter((l) => l.changed).map((l) => l.id), ['maize', 'brewersGrains', 'citrusPulp']);
  assert.deepEqual(foodLimitChanges(rowsOf(own)), changes, 'erneut speichern ändert nichts');
  assert.ok(foodLimitsOf({}).every((l) => !l.changed));
});

test('Prüfen der Eingaben', () => {
  assert.deepEqual(validateFoodLimits(rowsOf(FOOD_LIMITS)), []);
  assert.deepEqual(validateFoodLimits({ maize: { maxFmKg: -1, maxPercent: 120 } }), ['Körnermais: Tagesmenge 0 bis 100 kg FM.', 'Körnermais: Anteil 0 bis 100 %.']);
});

test('Mengen in kg FM und kg TM, Grenze in % gilt für die TM der ganzen Ration', () => {
  const parts = /** @type {any[]} */ ([{ key: 'b', name: 'Biertreber', dmKg: 2 }, { key: 'x', name: 'Gras', dmKg: 10 }]);
  const feeds = { b: { dmFraction: 0.25 } };
  const beer = /** @type {any} */ (FOOD_LIMITS.find((l) => l.id === 'brewersGrains'));
  assert.deepEqual(limitedKg(beer, parts, feeds), { fm: 8, dm: 2 });
  assert.deepEqual(dailyCaps([beer], feeds, 20).map((c) => [c.unit, c.max, c.amount(parts)]), [['fm', 12, 8], ['dm', 3, 2]]);
});
